// The gold texture is black-backed for additive compositing over the live room.
const lettering = { x: 391, y: 147, width: 847, height: 282 }
const restingWand = { x: 1171, y: 335, angle: -.55, scale: .43 }

function makeLettering(art) {
  const title = document.createElement('canvas')
  title.width = lettering.width
  title.height = lettering.height
  const brush = title.getContext('2d')
  brush.drawImage(art, 0, 0, title.width, title.height)
  return title
}

function makeAura(title) {
  const aura = document.createElement('canvas')
  // Limit the glow to the immediate two-pixel neighborhood of each stroke.
  aura.width = title.width
  aura.height = title.height
  const brush = aura.getContext('2d')
  brush.globalCompositeOperation = 'lighten'
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 2; dy++) {
      if (dx * dx + dy * dy <= 4) brush.drawImage(title, dx, dy)
    }
  }
  return aura
}

function miniature(wood) {
  const sprite = document.createElement('canvas')
  sprite.width = 320
  sprite.height = 76
  const brush = sprite.getContext('2d')
  brush.drawImage(wood, 0, -10, 320, 96)
  brush.globalCompositeOperation = 'source-atop'
  const shine = brush.createLinearGradient(0, 28, 0, 47)
  shine.addColorStop(0, '#ffeda7e0')
  shine.addColorStop(.49, '#ffb52d53')
  shine.addColorStop(1, '#ffbf46df')
  brush.fillStyle = shine
  brush.fillRect(0, 0, 320, 76)
  return sprite
}

// Anchor each fork at a serif, with two tiny carved wands at different angles.
const branches = [
  [473, 192, -2.39, 58], [536, 207, -.92, 46],
  [582, 333, .71, 49], [653, 207, -2.14, 44],
  [696, 344, .94, 48], [773, 240, -.92, 58],
  [848, 343, 2.45, 51], [976, 194, -1.95, 54],
  [1040, 347, .78, 48], [1151, 197, -1.13, 48]
]

function drawBranches(wood, opacity, time) {
  if (!opacity) return
  for (const [x, y, angle, length] of branches) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    for (const side of [false, true]) {
      const reach = side ? length * .52 : length
      ctx.save()
      if (side) {
        ctx.translate(length * .43, 0)
        ctx.rotate(-.88)
      }
      ctx.globalAlpha = opacity
      ctx.shadowColor = '#ffb339'
      ctx.shadowBlur = 2
      const thickness = side ? 17 : 26
      ctx.drawImage(wood, -2, -thickness / 2, reach + 4, thickness)
      ctx.shadowBlur = 0
      ctx.globalCompositeOperation = 'lighter'
      const r = (side ? 7 : 12) * (1 + .25 * Math.sin(time * 2.6 + x))
      ctx.drawImage(glint, reach - r, -r, r * 2, r * 2)
      ctx.restore()
    }
    ctx.restore()
  }
}

// Release sparks along the same projected shaft that was held when casting.
function dissolveWand(wood, pose, t, time) {
  const cos = Math.cos(pose.depth), sin = Math.sin(pose.depth)
  const edge = 216 - 432 * easeBetween(.06, 1.04, t)
  const x = edge * cos * perspective(pose.z + edge * sin)
  const light = 1 - easeBetween(.94, 1.18, t)
  ctx.save()
  ctx.translate(pose.x, pose.y)
  ctx.rotate(pose.angle)
  ctx.scale(pose.scale, pose.scale)
  drawDust(time, 1 - easeBetween(0, .8, t), false, cos, sin, pose.z)
  if (t < 1.04) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(-365, -90, 365 + x, 180)
    ctx.clip()
    ctx.globalAlpha = 1 - easeBetween(.76, 1.04, t)
    drawWood(wood, cos, sin, pose.roll, pose.z)
    ctx.restore()
  }
  glow(x, 0, 105, .64 * light)
  glow(x, 0, 28, light)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = light
  ctx.drawImage(glint, x - 29, -29, 58, 58)
  ctx.restore()
}

const tipSparks = Array.from({ length: 68 }, () => ({
  phase: Math.random(), speed: .36 + Math.random() * .76,
  direction: Math.random() * tau, distance: 19 + Math.random() ** 1.4 * 57,
  bend: Math.random() * 2.5 - 1.25, size: 4 + Math.random() ** 2 * 10,
  sprite: Math.random() < .08 ? glint : spark
}))

function drawRestingWand(wood, opacity, time) {
  if (!opacity) return
  const { x, y, angle, scale } = restingWand
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.save()
  ctx.scale(scale, scale)
  ctx.globalAlpha = opacity
  drawWood(wood, 1, 0, 0, 0)
  ctx.restore()
  ctx.translate(216 * scale, 0)
  glow(0, 0, 46, .58 * opacity)
  glow(0, 0, 15, opacity)
  ctx.globalCompositeOperation = 'lighter'
  for (const mote of tipSparks) {
    const cycle = time * mote.speed + mote.phase
    const age = cycle % 1
    const theta = mote.direction + mote.bend * age + Math.floor(cycle) * 2.4
    const radius = mote.distance * age
    const px = Math.cos(theta) * radius + age * age * 12
    const py = Math.sin(theta) * radius
    const size = mote.size * (1 - .45 * age)
    ctx.globalAlpha = opacity * Math.sin(Math.PI * age)
    ctx.drawImage(mote.sprite, px - size / 2, py - size / 2, size, size)
  }
  ctx.globalAlpha = opacity
  ctx.rotate(time * .34)
  ctx.drawImage(glint, -18, -18, 36, 36)
  ctx.restore()
}

function letterTargets(title) {
  const points = []
  // file:// browsers can display local textures but restrict pixel reads.
  // The launcher serves the artwork from the same origin for exact sampling.
  if (location.protocol !== 'file:') {
    const { width, height } = title
    const pixels = title.getContext('2d').getImageData(0, 0, width, height).data
    for (let y = 12; y < height - 8; y += 3) {
      for (let x = 17; x < width - 20; x += 3) {
        const i = 4 * (y * width + x)
        if (pixels[i] > 152 && pixels[i + 1] > 74 && pixels[i] > pixels[i + 2] * 1.12) {
          points.push({ x: x + lettering.x, y: y + lettering.y })
        }
      }
    }
  }
  if (!points.length) {
    for (let i = 0; i < 2200; i++) {
      points.push({ x: 435 + Math.random() * 755, y: 195 + Math.random() * 168 })
    }
  }
  return points
}

// Absolute cue times (seconds since the five-finger cast). The loop leaves
// the book, passes the right shelves and vault, and returns under the title.
const flight = { launch: 5, pass: 9.4, hover: 11.25 }
const route = [
  // end time, two cubic controls, destination
  [5.95, 824, 582, 724, 571, 915, 548],
  [7.15, 1106, 525, 1418, 485, 1418, 323],
  [8.06, 1418, 142, 1150, 80, 850, 80],
  [9.00, 540, 80, 245, 133, 245, 308],
  [flight.pass, 245, 393, 366, 459, 520, 464],
  [flight.hover, 755, 475, 1056, 422, 1070, 459]
]

function snitchPosition(t) {
  let x = spine.x, y = spine.y, start = flight.launch
  for (const [end, ax, ay, bx, by, ex, ey] of route) {
    if (t <= end) {
      const u = clamp((t - start) / (end - start)), v = 1 - u
      const cubic = (a, b, c, d) => v ** 3 * a + 3 * v * v * u * b + 3 * v * u * u * c + u ** 3 * d
      return { x: cubic(x, ax, bx, ex), y: cubic(y, ay, by, ey) }
    }
    start = end
    x = ex
    y = ey
  }
  const beat = t - start
  return { x: x + 5 * Math.sin(beat * 1.5), y: y + 5 * Math.sin(beat * 2.1) }
}

// Re-sample earlier flight positions rather than accumulating frame-based trails.
const fairyDust = Array.from({ length: 156 }, (_, i) => ({
  orbit: i < 57, phase: Math.random(), direction: Math.random() * tau,
  radius: 20 + Math.random() ** 1.45 * 54, rate: .47 + Math.random() * .74,
  size: 3 + Math.random() ** 2 * 8, sprite: Math.random() < .05 ? glint : spark
}))

function drawSnitch(art, t, opacity) {
  if (t <= flight.launch || opacity <= 0) return
  const pos = snitchPosition(t)
  const emergence = easeBetween(flight.launch, flight.launch + .38, t)
  const power = opacity * emergence
  const previous = snitchPosition(t - .055)
  const bank = Math.atan((pos.y - previous.y) / 34)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const p of fairyDust) {
    const age = (p.phase + t * p.rate) % 1
    const past = p.orbit ? pos : snitchPosition(t - age * 1.1)
    const theta = p.direction + t * p.rate * 1.7 + .65 * Math.sin(t * 3 + p.phase * tau)
    const distance = p.orbit ? p.radius : 6 + age * p.radius
    const x = past.x + distance * Math.cos(theta)
    const y = past.y + distance * Math.sin(theta) + (p.orbit ? 0 : age * 17)
    const size = p.size * (.88 + .26 * Math.cos(theta))
    ctx.globalAlpha = power * Math.sin(age * Math.PI) * (p.orbit ? .94 : .68)
    ctx.drawImage(p.sprite, x - size / 2, y - size / 2, size, size)
  }
  ctx.restore()

  ctx.save()
  ctx.translate(pos.x, pos.y)
  ctx.rotate(bank)
  ctx.globalAlpha = power
  const scale = .3 + .7 * emergence
  ctx.scale(scale, scale)
  // Draw the two hinged wings from a single detached feathered wing.
  const flap = Math.sin(t * tau * 6.7 + .35 * Math.sin(t * 4))
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.translate(11 * side, -6)
    ctx.scale(side, 1)
    ctx.rotate(.19 + .56 * flap)
    ctx.drawImage(art, 904, 86, 838, 657, -3, -47, 60, 49)
    ctx.restore()
  }
  // Keep the rim three canvas pixels wide even during emergence.
  const radius = 21
  const outer = radius + 3 / scale
  const rim = ctx.createRadialGradient(0, 0, radius - 1, 0, 0, outer)
  rim.addColorStop(0, '#fff4a2')
  rim.addColorStop(.4, '#ffc044aa')
  rim.addColorStop(1, '#ffa11400')
  ctx.fillStyle = rim
  ctx.beginPath()
  ctx.arc(0, 0, outer, 0, tau)
  ctx.fill()
  ctx.rotate(.18 * Math.sin(4 * t))
  ctx.drawImage(art, 146, 145, 596, 593, -21.4, -21.4, 42.8, 42.8)
  ctx.globalCompositeOperation = 'lighter'
  ctx.drawImage(glint, -19, -20, 17, 17)
  ctx.restore()
}

function drawSignature(opacity, sweep) {
  if (!opacity) return
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.beginPath()
  ctx.rect(0, 420, sweep, 110)
  ctx.clip()
  ctx.font = 'italic 28px Georgia, serif'
  const prefix = 'Conjured by '
  const width = ctx.measureText(prefix).width
  ctx.font = '28px Georgia, serif'
  const start = (canvas.width - width - ctx.measureText('Joyrain').width) / 2
  const gold = ctx.createLinearGradient(0, 442, 0, 470)
  gold.addColorStop(0, '#ffdd8c')
  gold.addColorStop(.48, '#fff4ce')
  gold.addColorStop(1, '#d8913e')
  ctx.fillStyle = gold
  ctx.shadowColor = '#ff940a99'
  ctx.shadowBlur = 2
  ctx.fillText('Joyrain', start + width, 464)
  ctx.font = 'italic 28px Georgia, serif'
  ctx.fillText(prefix, start, 464)
  ctx.textAlign = 'center'
  ctx.font = '20px Georgia, serif'
  ctx.fillStyle = '#ffdf9d'
  ctx.fillText('A little magic for the New Year', canvas.width / 2, 499)
  ctx.restore()
}

const finale = {
  active: false,
  closing: false,
  elapsed: 0,
  get complete() { return this.elapsed >= flight.hover && !this.closing },

  prepare(art, wood, snitch) {
    this.snitch = snitch
    this.twigs = miniature(wood)
    this.title = makeLettering(art)
    this.aura = makeAura(this.title)
    this.grains = letterTargets(this.title).map(point => ({
      ...point, along: Math.random(), phase: Math.random() * tau,
      radius: 45 + Math.random() ** .65 * 335,
      speed: .48 + Math.random() * 1.4,
      size: 4 + Math.random() ** 2 * 9
    }))
  },

  cast() {
    if (!wand.floating || wand.turn || !wand.currentPose) return
    this.active = true
    this.closing = false
    this.elapsed = 0
    this.pose = wand.currentPose
    wand.release()
    press = null
    // Start on the actual projected shaft, including foreshortening.
    const pose = this.pose
    for (const grain of this.grains) {
      const axis = 432 * (grain.along - .5)
      const offset = pose.scale * axis * Math.cos(pose.depth) * perspective(pose.z + axis * Math.sin(pose.depth))
      grain.fromX = pose.x + offset * Math.cos(pose.angle)
      grain.fromY = pose.y + offset * Math.sin(pose.angle)
      // Invert the moving cut so each particle starts as the wood vanishes.
      grain.release = .06 + .98 * Math.acos(2 * grain.along - 1) / Math.PI + .03 * grain.speed
    }
  },

  render(wood, time, dt) {
    if (this.closing) {
      this.elapsed = Math.max(0, this.elapsed - dt / 850)
      if (!this.elapsed) {
        this.active = this.closing = false
        wand.reset()
        target = 0
        return
      }
    } else this.elapsed += dt / 1000

    const t = this.elapsed
    const fade = this.closing ? smooth(t) : 1
    const arrival = this.closing ? 1 : easeBetween(2.65, 3.7, t)
    const opacity = arrival * fade
    if (!this.closing && t < 1.18) dissolveWand(wood, this.pose, t, time)
    drawBranches(this.twigs, opacity, time)
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.translate(473, 286)
    ctx.scale(.62, 1)
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 188)
    shade.addColorStop(0, '#020819c9')
    shade.addColorStop(1, '#02081900')
    ctx.fillStyle = shade
    ctx.fillRect(-188, -188, 376, 376)
    ctx.restore()
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = opacity * (.29 + .035 * Math.sin(time * 1.7))
    ctx.drawImage(this.aura, lettering.x, lettering.y)
    ctx.globalCompositeOperation = 'lighten'
    ctx.globalAlpha = opacity
    ctx.drawImage(this.title, lettering.x, lettering.y)
    ctx.restore()
    glow(spine.x, spine.y - 14, 350, fade * (.15 * arrival + .45 * Math.sin(Math.PI * easeBetween(.1, 2.6, t))))
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < this.grains.length; i++) {
      const p = this.grains[i]
      const ambient = i % 9 === 0
      if (arrival === 1 && !ambient) continue
      const age = t - p.release
      if (!this.closing && age <= 0) continue
      const burst = easeBetween(0, .87, age)
      const gather = this.closing ? 1 : easeBetween(1.32, 2.64 + .35 * p.speed, t)
      const theta = p.phase + burst * .8 + gather * 1.12
      const radius = burst * p.radius
      const drift = ambient ? 42 + 28 * Math.cos(time * .64 + p.phase) : 0
      const x = mix(p.fromX + Math.cos(theta) * radius, p.x, gather) + drift * Math.cos(p.phase + time * .35) * gather
      const y = mix(p.fromY + Math.sin(theta) * radius * .78 - 95 * burst, p.y, gather) + drift * Math.sin(p.phase + time * .51) * gather
      const shine = .55 + .45 * Math.sin(p.phase + time * p.speed * 3)
      const size = p.size * (.7 + .6 * shine)
      ctx.globalAlpha = fade * shine * (ambient ? .87 : (1 - arrival) * .83)
      ctx.drawImage(spark, x - size / 2, y - size / 2, size, size)
    }
    ctx.globalAlpha = arrival * fade
    for (const [x, y, phase] of [[491,169,0], [1209,191,2], [979,191,4], [665,178,1], [923,325,5], [758,227,3]]) {
      const r = 9 + 22 * (.5 + .5 * Math.sin(phase + time * 1.84)) ** 5
      ctx.drawImage(glint, x - r, y - r, r * 2, r * 2)
    }
    ctx.restore()
    const rest = this.closing ? fade : easeBetween(3.55, 4.45, t)
    drawRestingWand(wood, rest, time)

    const flightTime = this.closing ? flight.hover : t
    if (flightTime >= flight.pass) {
      const sweep = snitchPosition(flightTime).x
      drawSignature(fade * easeBetween(660, 800, sweep), sweep - 14)
    }
    if (!this.closing && t > flight.launch - .48 && t < flight.launch + .65) {
      const pulse = Math.sin(Math.PI * easeBetween(flight.launch - .48, flight.launch + .65, t))
      glow(spine.x, spine.y - 12, 228, .62 * pulse)
    }
    drawSnitch(this.snitch, flightTime, fade)
  }
}
