// Pointer Events keep iOS and Android on the same gesture path. Distances
// for taps are CSS pixels, whereas wand geometry uses the painting's units.
let press
const touchPlay = (() => {
  const hint = document.querySelector('#touchHint')
  const fingers = new Map()
  let previousTap = null
  let paused = false
  let stage = '', entered = 0
  const mobile = navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches
  document.body.classList.toggle('touch', mobile)

  function cancel() {
    fingers.clear()
    previousTap = null
    press = null
  }

  function orient() {
    const portrait = mobile && innerHeight > innerWidth
    if (portrait === paused) return
    paused = portrait
    document.body.classList.toggle('portrait', paused)
    cancel()
    wand.release(paused)
    if (typeof spell !== 'undefined') {
      spell.reset()
      trail = []
      if (session) session.lastFrame = performance.now()
    }
    document.dispatchEvent(new Event('libraryorientation'))
  }

  function tipOf(pose) {
    const length = 216 * pose.scale * Math.cos(pose.depth) * perspective(pose.z + 216 * Math.sin(pose.depth))
    return { x: pose.x + length * Math.cos(pose.angle), y: pose.y + length * Math.sin(pose.angle) }
  }

  function hit(point, pose, radius) {
    const tip = tipOf(pose)
    if (Math.hypot(point.x - tip.x, point.y - tip.y) <= radius) return 'tip'
    const dx = Math.cos(pose.angle), dy = Math.sin(pose.angle)
    const length = 216 * pose.scale * Math.cos(pose.depth)
    const handle = -length * perspective(pose.z - 216 * Math.sin(pose.depth))
    const end = length * perspective(pose.z + 216 * Math.sin(pose.depth))
    const along = (point.x - pose.x) * dx + (point.y - pose.y) * dy
    const nearest = Math.max(Math.min(handle, end), Math.min(Math.max(handle, end), along))
    return Math.hypot(point.x - pose.x - nearest * dx, point.y - pose.y - nearest * dy) < radius ? 'shaft' : ''
  }

  function span() {
    const [a, b] = fingers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  function down(e) {
    if (paused || !ready || (press && !press.touch)) return
    canvas.setPointerCapture(e.pointerId)
    const p = scenePoint(e)
    fingers.set(e.pointerId, p)
    const scale = Math.min(canvas.clientWidth / canvas.width, canvas.clientHeight / canvas.height)
    if (fingers.size > 1) {
      previousTap = null
      press = fingers.size === 2 && wand.floating
        ? { touch: true, pinch: true, span: Math.max(10, span()), z: wand.z } : null
      return
    }
    const pose = wand.currentPose
    const mode = wand.floating && pose ? hit(p, pose, 25 / scale) : ''
    if (wand.floating) wand.release()
    press = { touch: true, ...p, mode, scale, id: e.pointerId, began: performance.now(),
      moving: wand.floating, waiting: wand.waiting, closed: !target, end: finale.complete,
      dragged: false, x0: wand.x, y0: wand.y }
  }

  function move(e) {
    if (!fingers.has(e.pointerId) || !press) return
    const p = scenePoint(e)
    fingers.set(e.pointerId, p)
    if (press.pinch) {
      if (wand.floating) wand.z = Math.max(-360, Math.min(224,
        950 - (950 - press.z) * press.span / Math.max(10, span())))
      return
    }
    const dx = p.x - press.x, dy = p.y - press.y
    if (Math.hypot(dx, dy) * press.scale < 10 && !press.dragged) return
    previousTap = null
    press.dragged = true
    if (press.moving && wand.floating) {
      if (press.mode === 'tip') {
        const x = p.x - press.x0, y = p.y - press.y0
        if (Math.hypot(x, y) > 18 / press.scale) wand.angle += wrapAngle(Math.atan2(y, x) - wand.angle)
      } else wand.move(press.x0 + dx, press.y0 + dy)
    } else if (press.waiting && dy < -110 && -dy > 1.4 * Math.abs(dx)) {
      wand.summon()
      press = null
    } else if (press.closed && dx < -185 && -dx > 1.5 * Math.abs(dy)) {
      turnBook()
      press = null
    }
  }

  function charge(now) {
    if (!press?.touch || !press.mode || press.dragged || !wand.floating || wand.turn) return 0
    return clamp((now - press.began - 160) / 540)
  }

  function up(e) {
    if (!fingers.has(e.pointerId)) return
    move(e)
    fingers.delete(e.pointerId)
    if (!press) return
    const tap = press
    const now = performance.now()
    const cast = charge(now) === 1
    press = null
    if (tap.pinch || tap.dragged || fingers.size) return
    if (cast) {
      previousTap = null
      finale.cast()
    } else if (tap.mode && wand.floating) {
      if (now - tap.began > 310) {
        previousTap = null
        notify('等金环合拢后松手')
      } else if (previousTap && now - previousTap.time < 350 &&
                 Math.hypot(tap.x - previousTap.x, tap.y - previousTap.y) * tap.scale < 44) {
        previousTap = null
        wand.spinOnce(1)
      } else previousTap = { x: tap.x, y: tap.y, time: now }
    } else if ((tap.end || tap.moving || tap.waiting) && tap.x > 420 && tap.x < 1225 &&
               tap.y > 541 + standDrop && tap.y < 688 + standDrop) turnBook()
  }

  function render(now) {
    if (!mobile && !press?.touch) return
    const amount = charge(now)
    if (amount && wand.currentPose) {
      const tip = tipOf(wand.currentPose)
      ctx.save()
      ctx.translate(tip.x, tip.y)
      glow(0, 0, 150, .75 * amount)
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = '#ffdb82'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(0, 0, 47, -Math.PI / 2, tau * amount - Math.PI / 2)
      ctx.stroke()
      for (let i = 0; i < 42; i++) {
        const theta = now * .003 + i * 2.4
        const r = (1 - amount) * (70 + i * 2) + 14 + 6 * Math.sin(i + now * .006)
        ctx.drawImage(spark, Math.cos(theta) * r - 7, Math.sin(theta) * r - 7, 14, 14)
      }
      ctx.restore()
    }
    const next = finale.complete ? 'end' : finale.active || !ready ? '' : !target && progress === 0 ? 'open'
      : wand.waiting ? 'rise' : wand.floating && !wand.turn ? 'play' : ''
    if (next !== stage) {
      stage = next
      entered = now
    }
    let label = ''
    if (amount) label = amount === 1 ? '松手施法' : '蓄光中…'
    else if (stage === 'open') label = '← 向左滑动开书'
    else if (stage === 'rise') label = '↑ 向上滑动召唤魔杖'
    else if (stage === 'end') label = '轻点书页合书'
    else if (stage === 'play' && !press && now - entered < 8500) {
      label = now - entered < 4200 ? '拖杖身移动 · 拖杖尖转向 · 双指缩放' : '双击自转 · 长按魔杖蓄光，松手施法'
    }
    if (hint.textContent !== label) hint.textContent = label
  }

  window.addEventListener('resize', orient)
  window.addEventListener('blur', cancel)
  document.addEventListener('visibilitychange', cancel)
  orient()
  return { down, move, up, cancel, render, get paused() { return paused } }
})()
