const button = document.querySelector('#camera')
const hint = document.querySelector('#hint')
const preview = document.querySelector('#tracking')
const pen = preview.getContext('2d')
const video = document.querySelector('#source')
video.muted = true
video.playsInline = true

let detector
let session
let runtime
let frameRequest
let trail = []
let lastDetection = 0
let lastVideoTime = -1

// The model and WebAssembly are packaged as a local script so double-clicking
// index.html works without a server, a CDN or uploading camera frames.
async function loadTracker() {
  if (!runtime) {
    runtime = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'assets/hand-runtime.js'
      script.onload = resolve
      script.onerror = () => {
        runtime = null
        reject(new Error('手部模型文件读取失败'))
      }
      document.head.append(script)
    })
  }
  await runtime
  return window.createHandTracker()
}

function showHand(points) {
  pen.clearRect(0, 0, preview.width, preview.height)
  if (!points) {
    pen.fillStyle = '#c3ac83'
    pen.font = '13px system-ui'
    pen.textAlign = 'center'
    pen.fillText('等待手部轮廓', preview.width / 2, preview.height / 2 + 5)
    return
  }
  pen.strokeStyle = '#d9ae68'
  pen.fillStyle = '#ffebc2'
  pen.lineWidth = 1.6
  // Mirror the skeleton like a mirror, never display the camera image.
  const xy = i => [(1 - points[i].x) * preview.width, points[i].y * preview.height]
  pen.beginPath()
  for (const finger of [[0,1,2,3,4], [5,6,7,8], [9,10,11,12], [13,14,15,16],
                        [17,18,19,20], [0,5,9,13,17,0]]) {
    pen.moveTo(...xy(finger[0]))
    for (const joint of finger.slice(1)) pen.lineTo(...xy(joint))
  }
  pen.stroke()
  for (let i = 0; i < points.length; i++) {
    pen.beginPath()
    pen.arc(...xy(i), 1.7, 0, Math.PI * 2)
    pen.fill()
  }
}

// Measure the palm in camera pixels, including MediaPipe's relative depth
// (expressed in units of image width). Ignore fingers when estimating range.
function palmSize(points, width, height) {
  const length = (a, b) => Math.hypot((points[a].x - points[b].x) * width,
    (points[a].y - points[b].y) * height, ((points[a].z ?? 0) - (points[b].z ?? 0)) * width)
  return (length(0, 5) + length(0, 9) + length(0, 13) + length(0, 17) + length(5, 17)) / 5
}

function fingerHeading(points, width, height) {
  let dx = 0, dy = 0
  for (const base of [5, 9, 13, 17]) {
    const tip = points[base + 3], root = points[base]
    const x = (root.x - tip.x) * width
    const y = (tip.y - root.y) * height
    const length = Math.hypot(x, y)
    const middle = points[base + 1]
    if (length < 12 || length < 1.35 * Math.hypot((middle.x - root.x) * width,
      (middle.y - root.y) * height)) continue
    dx += x / length
    dy += y / length
  }
  if (Math.hypot(dx, dy) < .8) return null
  if (Math.abs(dx) < Math.abs(dy) * .105) return Math.sign(dy) * Math.PI / 2
  return Math.atan2(dy, dx)
}

// A complete loop of the mirrored index tip triggers one axial turn.
function circleDirection(path) {
  const xs = path.map(p => p.x)
  const ys = path.map(p => p.y)
  const left = Math.min(...xs), top = Math.min(...ys)
  const width = Math.max(...xs) - left, height = Math.max(...ys) - top
  if (width < .095 || height < .06) return 0
  const start = path[0], end = path[path.length - 1]
  if (Math.hypot((start.x - end.x) / width, (start.y - end.y) / height) > .26) return 0
  let total = 0
  let previous
  for (const point of path) {
    const x = (point.x - left) / width - .5
    const y = (point.y - top) / height - .5
    if (Math.hypot(x, y) < .21) return 0
    const angle = Math.atan2(y, x)
    if (previous !== undefined) {
      const delta = angle - previous
      const step = Math.atan2(Math.sin(delta), Math.cos(delta))
      if (Math.abs(step) > 1.6) return 0
      total += step
    }
    previous = angle
  }
  return Math.abs(total) > 5.25 ? Math.sign(total) : 0
}

function trackCircle(x, y, now) {
  if (trail.length && now - trail[trail.length - 1].time < 30) return 0
  trail = trail.filter(p => now - p.time < 3100)
  trail.push({ x, y, time: now })
  for (let i = trail.length - 10; i >= 0; i--) {
    if (now - trail[i].time < 380) continue
    if (Math.abs(trail[i].x - x) > .09) continue
    const path = trail.slice(i)
    const direction = circleDirection(path)
    if (direction) {
      trail = []
      return direction
    }
  }
  return 0
}

// Use distances relative to the palm so pose classification also works
// when the hand is tilted or moves toward the camera.
function fingerPose(points) {
  const distance = (a, b) => Math.hypot(points[a].x - points[b].x,
    points[a].y - points[b].y, (points[a].z ?? 0) - (points[b].z ?? 0))
  const palm = distance(0, 9)
  if (!palm) return 'other'
  let bent = 0
  let straight = 0
  for (const base of [5, 9, 13, 17]) {
    const tip = base + 3
    const reach = distance(base, tip)
    const length = distance(base, base + 1) + distance(base + 1, base + 2) + distance(base + 2, tip)
    if (reach < .72 * length || distance(0, tip) < distance(0, base + 1) * .94) bent++
    if (reach > .84 * length && distance(0, tip) > distance(0, base + 1) * 1.1) straight++
  }
  if (bent === 4) return 'fist'
  if (straight === 4 && distance(4, 5) > palm * .53 && distance(4, 17) > palm * .93) return 'open'
  return 'other'
}

const spell = {
  reset() {
    this.since = this.armed = this.opened = null
  },
  update(shape, now) {
    if (this.armed != null && now - this.armed > 2500) this.reset()
    if (this.armed == null) {
      this.since = shape === 'fist' ? this.since ?? now : null
      if (this.since == null) return false
      if (now - this.since >= 160) this.armed = now
    } else {
      this.opened = shape === 'open' ? this.opened ?? now : null
      if (this.opened != null && now - this.opened >= 85) {
        this.reset()
        finale.cast()
        return true
      }
    }
    hint.textContent = this.armed == null ? '保持握拳…' : '现在张开五指'
    return true
  }
}

function detectSwipe(points, now, joints) {
  showHand(points)
  if (finale.active) {
    trail = []
    spell.reset()
    hint.textContent = finale.closing ? '正在合书…' : finale.complete ? '点击书页或按空格合书'
      : finale.elapsed < flight.launch ? '金光正在汇聚…' : '金色飞贼正在飞舞…'
    return
  }
  if (wand.turn) {
    spell.reset()
    trail = []
    hint.textContent = '魔杖正在自转…'
    return
  }
  if (!ready || progress !== target || (target && !wand.floating && !wand.waiting)) {
    spell.reset()
    trail = []
    hint.textContent = !target ? '正在合书…' : progress < 1 ? '正在开书…'
      : wand.rise < .78 ? '魔杖正在升起…' : '魔杖正在自转…'
    return
  }
  if (!points) {
    if (now - lastDetection > 220) {
      spell.reset()
      trail = []
      wand.release(true)
      hint.textContent = wand.waiting ? '↑ 向上挥手，召唤魔杖' : target ? '请举起一只手，掌心朝向镜头' : '← 向左挥手，打开书本'
    }
    return
  }

  lastDetection = now
  // Average the wrist and finger bases so bending fingers alone cannot cast.
  const palm = [0, 5, 9, 13, 17].map(i => points[i])
  const x = palm.reduce((sum, p) => sum + p.x, 0) / palm.length
  const y = palm.reduce((sum, p) => sum + p.y, 0) / palm.length
  if (wand.floating) {
    hint.textContent = '手指指向杖尖 · 手掌前后控远近\n食指画圈自转 · 握拳再张开施法'
    const width = video.videoWidth, height = video.videoHeight
    const size = palmSize(points, width, height)
    if (press || size < 12) {
      spell.reset()
      trail = []
      wand.release(true)
      return
    }
    if (spell.update(fingerPose(joints ?? points), now)) {
      trail = []
      wand.release(true)
      return
    }
    const tip = points[8]
    const direction = trackCircle(1 - tip.x, tip.y, now)
    if (direction) {
      wand.spinOnce(direction)
      return
    }
    const tilt = fingerHeading(points, width, height)
    wand.follow(1 - x, y, tilt, now, size)
    return
  }
  hint.textContent = wand.waiting ? '↑ 向上挥手，召唤魔杖' : '← 向左挥手，打开书本'
  const span = Math.hypot(points[5].x - points[17].x, points[5].y - points[17].y)
  const threshold = Math.min(.16, Math.max(.085, span * .95))
  trail = trail.filter(p => now - p.time <= 750)
  trail.push({ x, y, time: now })
  if (trail.length < 3) return
  for (const start of trail) {
    // The preview is mirrored: camera x increases when the user swipes left.
    const left = x - start.x
    const up = start.y - y
    const travel = wand.waiting ? up : left
    const cross = wand.waiting ? left : up
    if (now - start.time < 55 || travel < threshold || travel < Math.abs(cross) * 1.25) continue
    if (wand.waiting) wand.summon()
    else turnBook()
    trail = []
    hint.textContent = wand.summoned ? '魔杖正在升起…' : '正在开书…'
    return
  }
}

function track(now) {
  if (!session || !detector) return
  if (touchPlay.paused) {
    session.lastFrame = now
    frameRequest = requestAnimationFrame(track)
    return
  }
  if (!document.hidden && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime
    session.lastFrame = now
    try {
      const result = detector.detectForVideo(video, now)
      detectSwipe(result.landmarks[0], now, result.worldLandmarks?.[0])
    } catch (error) {
      console.error(error)
      stopCamera('手部识别中断，请重新开启')
      return
    }
  }
  if (now - session.lastFrame > 5500 && !document.hidden) {
    stopCamera('摄像头画面停住了，请检查摄像头后重试')
    return
  }
  frameRequest = requestAnimationFrame(track)
}

function stopCamera(message = '') {
  spell.reset()
  clearTimeout(session?.timer)
  session = null
  cancelAnimationFrame(frameRequest)
  video.srcObject?.getTracks().forEach(track => {
    track.onended = null
    track.stop()
  })
  video.srcObject = null
  detector?.close()
  detector = null
  wand.release()
  trail = []
  lastDetection = 0
  lastVideoTime = -1
  preview.hidden = !message
  showHand()
  button.textContent = '开启挥手识别 · C'
  hint.textContent = message
}

// A permission prompt can remain unanswered. Keep the close button available
// and discard any stream returned after a timeout or cancellation.
function stage(attempt, label, message, timeout, failure) {
  clearTimeout(attempt.timer)
  button.textContent = label
  hint.textContent = message
  attempt.timer = setTimeout(() => {
    if (session === attempt) stopCamera(failure)
  }, timeout)
}

const permissionGuide = location.protocol === 'file:'
  ? '请双击项目里的“启动藏书室.cmd”，在独立浏览器中允许摄像头。'
  : '请点地址栏左侧的网站设置，允许摄像头后刷新。'

async function toggleCamera() {
  button.blur()
  if (session) {
    stopCamera()
    notify('摄像头已关闭')
    return
  }
  if (!navigator.mediaDevices?.getUserMedia ||
      document.permissionsPolicy?.allowsFeature('camera') === false) {
    stopCamera('当前窗口无法使用摄像头。' + permissionGuide)
    return
  }
  const attempt = {}
  session = attempt
  preview.hidden = false
  showHand()
  stage(attempt, '取消开启 · C', '请在浏览器弹窗中允许摄像头', 15000,
    '仍未收到摄像头授权或视频流。' + permissionGuide)
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
    if (session !== attempt) {
      stream.getTracks().forEach(track => track.stop())
      return
    }
    video.srcObject = stream
    stream.getVideoTracks()[0].onended = () => stopCamera('摄像头连接已断开')
    stage(attempt, '关闭摄像头 · C', '已连接 · 正在等待首帧画面', 9000,
      '摄像头已连接，但没有画面。请检查隐私挡板或关闭占用摄像头的应用后重试。')
    await video.play()
    if (session !== attempt) return
    stage(attempt, '关闭摄像头 · C', '已收到画面 · 正在加载手部识别', 25000,
      '手部模型加载超时，请重新开启识别')
    const tracker = await loadTracker()
    if (session !== attempt) {
      tracker.close()
      return
    }
    clearTimeout(attempt.timer)
    detector = tracker
    attempt.lastFrame = performance.now()
    button.textContent = '关闭挥手识别 · C'
    hint.textContent = '请举起一只手，掌心朝向镜头'
    frameRequest = requestAnimationFrame(track)
  } catch (error) {
    if (session !== attempt) return
    console.error(error)
    const messages = {
      NotAllowedError: permissionGuide,
      NotFoundError: '未找到摄像头，请检查连接',
      NotReadableError: '摄像头无法读取，请检查是否被占用',
      AbortError: '摄像头启动中断，请重新开启'
    }
    stopCamera(messages[error.name] || (video.srcObject ? '手部模型加载失败，请用新版 Chrome 或 Edge 打开' : permissionGuide))
  }
}

document.addEventListener('visibilitychange', () => {
  spell.reset()
  trail = []
  if (session) session.lastFrame = performance.now()
})
button.onclick = toggleCamera
window.addEventListener('pagehide', () => stopCamera())
window.addEventListener('keydown', event => {
  if (!touchPlay.paused && event.code === 'KeyC' && !event.repeat) toggleCamera()
})
