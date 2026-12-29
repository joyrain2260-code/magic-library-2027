const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d', { alpha: false })
const statusLine = document.querySelector('output')
let messageTimer

function notify(message) {
  clearTimeout(messageTimer)
  statusLine.textContent = message
  messageTimer = setTimeout(() => statusLine.textContent = '', 2600)
}

async function load(name) {
  const image = new Image()
  image.src = 'assets/' + name
  await image.decode()
  return image
}

// Wick positions in the original 1672 × 941 painting.
const candles = [
  [279, 470, 26], [320, 368, 23], [354, 412, 18], [1421, 293, 21],
  [1404, 461, 31], [1363, 654, 24], [1132, 482, 12], [1121, 490, 10]
]

const halo = document.createElement('canvas')
halo.width = halo.height = 256
const light = halo.getContext('2d')
const gradient = light.createRadialGradient(128, 128, 0, 128, 128, 128)
gradient.addColorStop(0, '#ffbe58')
gradient.addColorStop(.19, '#ff912477')
gradient.addColorStop(.55, '#ff7b171f')
gradient.addColorStop(1, '#fc721100')
light.fillStyle = gradient
light.fillRect(0, 0, 256, 256)

function glow(x, y, radius, opacity) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = opacity
  ctx.drawImage(halo, x - radius, y - radius, radius * 2, radius * 2)
  ctx.restore()
}

function illuminate(x, y, size, index, time, flame) {
  const t = time * (1 + index * .031) + index * 47
  const pulse = .46 * Math.sin(t * 5) + .28 * Math.sin(t * 13.4)
    + .17 * Math.sin(t * 22.1) + .09 * Math.sin(t * 34)
  if (flame) {
    ctx.save()
    ctx.translate(x, y)
    ctx.transform(1 - pulse * .13, 0, .11 * Math.sin(t * 6.3) + .045 * Math.sin(t * 15),
      1 + pulse * .22, 0, 0)
    ctx.drawImage(flame, -flame.width / 2, -flame.height)
    ctx.restore()
  }
  glow(x, y - size * .45, size * 1.7, .22 + pulse * .2)
  glow(x, y + size, size * 5, .12 + pulse * .115)
}

let progress = 0
let target = 0
let ready = false

function turnBook() {
  if (finale.active) {
    if (finale.complete) {
      finale.closing = true
      finale.elapsed = 1
    }
    return
  }
  if (!ready || progress !== target || (target && !wand.floating && !wand.waiting)) return
  trail = []
  target = 1 - target
  wand.release()
}

const smooth = x => x * x * (3 - 2 * x)
const clamp = x => Math.min(1, Math.max(0, x))

function stageRoom(room, aisle, shelf) {
  const layer = document.createElement('canvas')
  layer.width = canvas.width
  layer.height = canvas.height
  const paint = layer.getContext('2d')
  paint.drawImage(room, 0, 0)
  // The closed book and stand are baked into the room. Reveal only the
  // background behind them, leaving the windows, shelves and candles intact.
  paint.save()
  paint.globalCompositeOperation = 'destination-out'
  paint.filter = 'blur(11px)'
  paint.fill(new Path2D('M366 716 L487 534 H760 L793 473 H1124 L1254 716 H899 V870 H763 V716 Z'))
  paint.restore()
  paint.save()
  paint.globalCompositeOperation = 'destination-over'
  paint.drawImage(aisle, 0, 0, layer.width, layer.height)
  paint.restore()

  // Fill the area uncovered by the turning cover from the fixed background.
  const backing = document.createElement('canvas')
  backing.width = shelf.width
  backing.height = shelf.height
  const backingCtx = backing.getContext('2d')
  backingCtx.drawImage(layer, -788, -471 - standDrop)
  backingCtx.beginPath()
  backingCtx.rect(0, 93, shelf.width, shelf.height - 93)
  backingCtx.clip()
  backingCtx.drawImage(shelf, 0, 0)
  paint.translate(0, standDrop)
  paint.clip(new Path2D(`
    M412 683 L510 564 H801 Q800 506 831 505 L1114 505 L1172 604
    L1180 622 L1227 685 L1226 691 H1004
    Q1002 706 983 702 C925 703 884 715 864 756
    L863 775 L842 796 L839 833 L831 836 L830 941 H801 V824
    Q794 817 801 804 L800 765 C778 711 745 707 666 703
    Q650 708 649 691 H412 Z
    M676 691 H798 L799 743 Q769 699 687 698 Q678 697 676 691 Z
    M864 691 H980 Q979 697 961 697 Q893 700 864 741 Z
  `), 'evenodd')
  paint.drawImage(room, 0, 0)
  return { layer, backing }
}

function drawBook({ shelf, cover, left, right }, time) {
  if (!progress) return
  const angle = Math.PI * smooth(progress)
  const lift = Math.sin(angle)
  const reach = Math.cos(angle)
  ctx.save()
  ctx.globalAlpha = clamp(progress * 24)
  ctx.clip(new Path2D('M791 561 L797 504 H1118 L1188 631 L1190 683 H790 Z'))
  ctx.drawImage(shelf, 788, 471)
  ctx.restore()
  ctx.save()
  ctx.globalAlpha = clamp(progress * 24)
  ctx.clip(new Path2D('M824 580 Q845 526 977 541 L1106 550 L1126 566 L1153 566 L1230 689 H824 Z'))
  ctx.drawImage(right, 824, 537)
  ctx.restore()

  // Keep the spine fixed while the cover rises, then show its paper side.
  if (reach > 0) {
    ctx.save()
    ctx.translate(826, 0)
    ctx.transform(reach, -lift * .82, 0, 1, 0, 0)
    ctx.drawImage(cover, -25, 506)
    ctx.restore()
  } else {
    ctx.save()
    ctx.translate(826, 0)
    ctx.transform(-reach, lift * .82, 0, 1, 0, 0)
    ctx.drawImage(left, -416, 539)
    ctx.restore()
  }
  const intensity = smooth(clamp((progress - .28) / .72))
  glow(827, 626, 185, intensity * (.32 + .06 * Math.sin(time * 3)))
  glow(827, 608, 390, intensity * .09)
}

async function start() {
  const [room, aisle, shelf, cover, left, right, wood, greeting, snitch, ...flames] = await Promise.all([
    load('library.webp'), load('aisle.png'), load('shelf.png'), load('cover.png'), load('left.png'),
    load('right.png'), load('wand.png'), load('hello-2027.png'), load('snitch.png'),
    ...candles.map((_, i) => load('flame' + i + '.png'))
  ])
  finale.prepare(greeting, wood, snitch)
  const { layer, backing } = stageRoom(room, aisle, shelf)
  const book = { shelf: backing, cover, left, right }
  let previous = performance.now()
  ready = true
  function render(now) {
    if (touchPlay.paused) {
      previous = now
      requestAnimationFrame(render)
      return
    }
    const dt = Math.min(80, now - previous)
    previous = now
    if (!wand.rise) {
      progress += Math.sign(target - progress) * Math.min(Math.abs(target - progress), dt / 1800)
    }
    const time = now / 1000
    ctx.drawImage(layer, 0, 0)
    candles.forEach(([x, y, size], i) => illuminate(x, y, size, i, time, flames[i]))
    ctx.save()
    ctx.translate(0, standDrop)
    drawBook(book, time)
    ctx.restore()
    if (finale.active) finale.render(wood, time, dt)
    else wand.render(wood, time, dt)
    soundtrack.update(time, dt)
    illuminate(134, 255, 28, 9, time)
    illuminate(1544, 254, 28, 10, time)
    touchPlay.render(now)
    requestAnimationFrame(render)
  }
  requestAnimationFrame(render)
}

function scenePoint(event) {
  const scale = Math.min(canvas.clientWidth / canvas.width, canvas.clientHeight / canvas.height)
  return {
    x: (event.clientX - canvas.clientWidth / 2) / scale + canvas.width / 2,
    y: (event.clientY - canvas.clientHeight / 2) / scale + canvas.height / 2
  }
}
canvas.onpointerdown = event => {
  if (touchPlay.paused) return
  if (event.pointerType !== 'mouse') return touchPlay.down(event)
  if (!event.isPrimary) return
  canvas.setPointerCapture(event.pointerId)
  press = { ...scenePoint(event), moving: wand.floating || finale.complete, waiting: wand.waiting, dragged: false }
  if (press.moving) {
    wand.release()
    press.rotate = event.button === 2 || event.shiftKey
    press.roll = wand.roll
    press.pitch = wand.pitch
  }
}
canvas.onpointermove = event => {
  if (event.pointerType !== 'mouse') return touchPlay.move(event)
  if (!press || !event.isPrimary) return
  const point = scenePoint(event)
  const dx = point.x - press.x
  const dy = point.y - press.y
  if (press.moving) {
    if (Math.hypot(dx, dy) > 6) press.dragged = true
    if (press.dragged && wand.floating) {
      if (press.rotate) {
        wand.roll = press.roll + dx * tau / 440
        wand.pitch = press.pitch - dy * tau / 680
      } else wand.move(point.x, point.y)
    }
  } else if (press.waiting && dy < -110 && -dy > 1.4 * Math.abs(dx)) {
    wand.summon()
    press = null
  } else if (!target && dx < -185 && -dx > 1.5 * Math.abs(dy)) {
    turnBook()
    press = null
  }
}
canvas.onpointerup = event => {
  if (event.pointerType !== 'mouse') return touchPlay.up(event)
  if (!press || !event.isPrimary) return
  const { x, y, moving, dragged } = press
  if ((moving || press.waiting) && !press.rotate && !dragged && x > 420 && x < 1225 &&
      y > 541 + standDrop && y < 688 + standDrop) turnBook()
  press = null
}
canvas.oncontextmenu = event => {
  if (wand.floating) event.preventDefault()
}
canvas.onwheel = event => {
  if (!wand.floating || event.ctrlKey) return
  event.preventDefault()
  wand.release()
  wand.angle += Math.sign(event.deltaY) * Math.PI / 18
}
canvas.onpointercancel = () => touchPlay.cancel()
canvas.onlostpointercapture = event => {
  if (event.pointerType === 'mouse') press = null
  else if (press?.id === event.pointerId) touchPlay.cancel()
}
window.addEventListener('keydown', event => {
  if (touchPlay.paused) return
  if (event.code === 'Space' && (event.target === document.querySelector('#sound') ||
      event.target === document.querySelector('#volume'))) return
  if (event.repeat) return
  if (event.code === 'Space') {
    if (wand.waiting) wand.summon()
    else turnBook()
  }
  if (event.code === 'KeyG') finale.cast()
  if (event.code === 'KeyR' && wand.floating) wand.spinOnce(1)
  if (event.code === 'KeyF') {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen().catch(() => notify('请按 F11 进入全屏'))
  }
})
start().catch(() => notify('场景加载失败，请检查 assets 文件夹'))
