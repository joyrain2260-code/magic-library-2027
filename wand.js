const tau = 2 * Math.PI
// The post starts at y=805 in the 941px artwork. Leave half visible.
const standDrop = 68
const home = { x: 827, y: 315 + standDrop, angle: -Math.PI / 2, z: 0, pitch: 0, roll: 0 }
const mix = (a, b, u) => a + (b - a) * u

// Soft points and diffraction spikes are shared by all the gold dust.
function sparkSprite(star) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 96
  const brush = sprite.getContext('2d')
  const ink = brush.createRadialGradient(48, 48, 0, 48, 48, 48)
  ink.addColorStop(0, '#fffdee')
  ink.addColorStop(.1, '#ffeab6')
  ink.addColorStop(.25, '#ffb34b80')
  ink.addColorStop(.55, '#ff851024')
  ink.addColorStop(1, '#ff700000')
  brush.fillStyle = ink
  brush.fillRect(0, 0, 96, 96)
  if (star) {
    brush.translate(48, 48)
    brush.fillStyle = '#fff4d0'
    for (let i = 0; i < 4; i++) {
      brush.beginPath()
      brush.moveTo(-2, 0)
      brush.lineTo(0, 47)
      brush.lineTo(2, 0)
      brush.fill()
      brush.rotate(Math.PI / 2)
    }
  }
  return sprite
}

const spark = sparkSprite(false)
const glint = sparkSprite(true)
// Sparse embers drift away from the tip in uneven pockets. The last three
// pockets taper to just a few sparks near the pommel.
const pockets = [
  // count, position along the wand, lateral offset, spread
  [93, 214, -4, 36], [46, 249, -48, 59], [34, 167, 38, 49],
  [28, 112, -29, 54], [15, 50, 17, 62], [10, -20, -48, 54],
  [10, -84, 21, 54], [7, -136, -39, 50], [5, -184, 23, 36]
]
const dust = pockets.flatMap(([count, x, y, radius]) =>
  Array.from({ length: count }, () => {
    const theta = Math.random() * tau
    const distance = radius * Math.sqrt(Math.random())
    const star = Math.random() < .028
    return {
      x: x + Math.cos(theta) * distance,
      y: y + Math.sin(theta) * distance,
      z: (Math.random() - .5) * radius * 1.5,
      phase: Math.random() * tau,
      speed: .5 + Math.random() * 1.5,
      drift: 6 + Math.random() * 25,
      flicker: 2 + Math.random() * 5,
      size: star ? 22 : 4 + Math.random() ** 2 * 11,
      sprite: star ? glint : spark
    }
  })
)

const perspective = z => 950 / (950 - z)

function drawDust(time, power, front, cos, sin, z) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const grain of dust) {
    const t = time * grain.speed
    const depth = grain.z + grain.drift * Math.sin(t * .85 + grain.phase)
    if ((depth > 0) !== front) continue
    const along = grain.x + grain.drift * (Math.cos(t + grain.phase) + .4 * Math.sin(t * 1.83))
    const scale = perspective(z + along * sin + depth * cos)
    const x = (along * cos - depth * sin) * scale
    const y = (grain.y + grain.drift * (Math.sin(t * .78 + grain.phase) + .36 * Math.cos(t * 2.37))) * scale
    const twinkle = .55 + .45 * Math.sin(time * grain.flicker + grain.phase)
    const size = grain.size * (.75 + .5 * twinkle) * scale
    ctx.globalAlpha = power * twinkle
    ctx.drawImage(grain.sprite, x - size / 2, y - size / 2, size, size)
  }
  ctx.restore()
}

// Cross sections of the wooden grip, brass collar and tapered shaft in
// texture pixels. Project each ring in depth and wrap the carving around it.
const profile = [
  [49, 1], [56, 26], [75, 43], [96, 48], [130, 46], [151, 51],
  [190, 51], [238, 45], [308, 42], [375, 47], [437, 38], [494, 43],
  [570, 44], [630, 43], [696, 37], [760, 44], [812, 40], [822, 41],
  [847, 40], [853, 30], [1024, 28], [1260, 24], [1500, 20], [1740, 15],
  [1950, 10], [2085, 5], [2123, 1]
]

function drawWood(image, cos, sin, roll, z) {
  const rings = profile.map(([pixel, radius]) => {
    const along = (pixel - 49) * 432 / 2074 - 216
    const scale = perspective(z + along * sin)
    return { pixel, x: along * cos * scale, radius: radius * .208 * scale, radiusPx: radius }
  })
  // Paint far to near. Each visible strip spans a small arc on two adjacent
  // rings, including the rounded end when the handle points at the viewer.
  if (sin < 0) rings.reverse()
  const strips = 32
  for (let j = 0; j < rings.length - 1; j++) {
    const a = rings[j], b = rings[j + 1]
    const w = Math.abs(b.pixel - a.pixel)
    const r = (a.radius + b.radius) / 2
    const srcR = (a.radiusPx + b.radiusPx) / 2
    for (let k = 0; k < strips; k++) {
      const theta = (k + .5) * tau / strips
      const ny = Math.sin(theta), nz = Math.cos(theta)
      const dx = b.x - a.x - sin * (b.radius - a.radius) * nz
      const dy = (b.radius - a.radius) * ny
      const tx = sin * r * ny * tau / strips
      const ty = r * nz * tau / strips
      if ((dx * ty - dy * tx) * Math.sign(b.pixel - a.pixel) <= 0) continue
      const sx = (a.pixel + b.pixel) / 2
      const sy = (sx < 850 ? 362 : 360) + srcR * .83 * Math.sin(theta - roll)
      const textureSlope = Math.cos(theta - roll)
      const height = Math.max(1, srcR * Math.abs(textureSlope) * tau / strips)
      const width = Math.hypot(dx, dy)
      const arc = Math.hypot(tx, ty)
      const padX = 1 + .52 / Math.max(.2, width)
      const padY = (1 + .65 / Math.max(.2, arc)) * Math.sign(textureSlope)
      ctx.save()
      ctx.transform(dx * padX * Math.sign(b.pixel - a.pixel), dy * padX * Math.sign(b.pixel - a.pixel),
        tx * padY, ty * padY, (a.x + b.x) / 2 - sin * r * nz, r * ny)
      ctx.drawImage(image, sx - w / 2, sy - height / 2, w, height, -.5, -.5, 1, 1)
      ctx.restore()
    }
  }
}

const spine = { x: 827, y: 620 + standDrop }
const easeBetween = (start, end, t) => smooth(clamp((t - start) / (end - start)))
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a))

// Lift the tip through the fold at full length. The grip clears the page
// before the carving completes its first full turn about the vertical axis.
function entrancePose(t, pose) {
  const lift = easeBetween(.07, .78, t)
  const settle = easeBetween(.68, 1, t)
  return {
    x: mix(spine.x, pose.x, settle),
    y: mix(spine.y + 228, home.y, lift) - 12 * Math.sin(Math.PI * settle) + (pose.y - home.y) * settle,
    angle: home.angle + wrapAngle(pose.angle - home.angle) * settle,
    depth: pose.pitch * settle,
    z: pose.z * settle,
    roll: pose.roll - tau * (1 - easeBetween(.34, 1, t)),
    scale: 1
  }
}

const looseSparks = Array.from({ length: 92 }, () => ({
  birth: Math.random() * .51,
  duration: .19 + Math.random() * .29,
  height: 60 + Math.random() * 250,
  side: (Math.random() - .5) * 235,
  phase: Math.random() * tau,
  size: 4 + Math.random() ** 2 * 14
}))

function drawSummoning(t) {
  if (t >= 1) return
  const pulse = Math.sin(t * tau * 2.4)
  const charge = easeBetween(0, .15, t) * (1 - easeBetween(.28, .82, t))
  glow(spine.x, spine.y - 13, 245, charge * (.48 + .08 * pulse))
  ctx.save()
  ctx.translate(spine.x, spine.y)
  ctx.scale(1, .19)
  glow(0, 0, 152, charge * (.83 + .12 * pulse))
  ctx.restore()
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const mote of looseSparks) {
    const age = (t - mote.birth) / mote.duration
    if (age <= 0 || age >= 1) continue
    const x = spine.x + mote.side * age + 14 * Math.sin(age * 5 + mote.phase)
    const y = spine.y - mote.height * (1 - (1 - age) ** 2)
    ctx.globalAlpha = Math.sin(Math.PI * age) ** 2
    const radius = mote.size / 2
    ctx.drawImage(spark, x - radius, y - radius, mote.size, mote.size)
  }
  ctx.restore()
}

const wand = {
  ...home,
  cx: home.x,
  cy: home.y,
  rotation: home.angle,
  cz: 0,
  held: false,
  rise: 0,
  summoned: false,
  get waiting() { return progress === 1 && target === 1 && !this.summoned && !finale.active },

  summon() {
    if (this.waiting) this.summoned = true
  },
  hoverTime: 0,
  drift: 0,
  anchor: null,
  depth: 0,
  spin: 0,
  turn: null,
  get floating() { return this.rise === 1 && target === 1 && !finale.active },

  release(hold = false) {
    this.held = hold
    this.anchor = null
  },

  spinOnce(direction) {
    if (this.turn) return
    this.turn = { from: this.spin, delta: direction * tau, elapsed: 0 }
    this.release()
  },

  move(x, y) {
    this.x = Math.max(240, Math.min(1432, x))
    this.y = Math.max(235, Math.min(642, y))
  },

  follow(x, y, tilt, now, size) {
    this.held = false
    if (!this.anchor || now - this.anchor.time > 350) {
      // Bind the palm to the current pose, including after brief tracking loss.
      this.anchor = { x, y, size, originX: this.x, originY: this.y,
        originZ: this.z, time: now, acquired: now }
      this.pitch = 0
      this.roll = this.spin
      return
    }
    const ref = this.anchor
    ref.time = now
    // Dead bands suppress landmark jitter without integrating it as motion.
    const steady = (value, previous, band) => previous +
      Math.sign(value - previous) * Math.max(0, Math.abs(value - previous) - band)
    this.move(steady(ref.originX + (x - ref.x) * 1740, this.x, 8),
      steady(ref.originY + (y - ref.y) * 930, this.y, 6))
    const ratio = size / ref.size
    const z = ref.originZ + 950 * (1 - 1 / ratio)
    this.z = Math.max(-360, Math.min(224, steady(z, this.z, 30)))
    if (tilt != null) {
      const delta = wrapAngle(tilt - this.angle)
      const blend = easeBetween(0, 420, now - ref.acquired)
      if (Math.abs(delta) > .045 || Math.abs(tilt) === Math.PI / 2) this.angle += delta * blend
    }
  },

  pose(dt) {
    const follow = 1 - Math.exp(-dt / 95)
    this.cx = mix(this.cx, this.x, follow)
    this.cy = mix(this.cy, this.y, follow)
    this.cz = mix(this.cz, this.z, 1 - Math.exp(-dt / 155))
    this.rotation = mix(this.rotation, this.angle, follow)
    this.depth = mix(this.depth, this.pitch, follow)

    if (this.turn) {
      this.turn.elapsed += dt
      const t = clamp(this.turn.elapsed / 1200)
      this.spin = this.turn.from + smooth(t) * this.turn.delta
      if (t === 1) {
        this.roll = this.spin
        this.turn = null
      }
    } else {
      this.spin = mix(this.spin, this.roll, follow)
    }

    // Fade the independent hover motion out during direct manipulation and
    // back in after release. Integrate roll so switching control never snaps.
    const idle = !this.held && !this.anchor && !press && !this.turn && this.floating
    this.drift = mix(this.drift, idle ? 1 : 0, 1 - Math.exp(-dt / 360))
    this.hoverTime += dt / 1000
    const t = this.hoverTime
    const speed = .215 + .056 * Math.sin(t * .92)
    if (!this.turn) this.roll += this.drift * speed * dt / 1000
    return entrancePose(this.rise, {
      z: this.cz,
      x: this.cx + this.drift * 3 * Math.sin(t * .83),
      y: this.cy + this.drift * (7 * Math.sin(t * 1.37) + 2 * Math.sin(t * 2.13)),
      angle: this.rotation,
      pitch: this.depth,
      roll: this.spin
    })
  },

  reset() {
    Object.assign(this, home)
    this.cx = home.x
    this.cy = home.y
    this.rotation = home.angle
    this.summoned = false
    this.held = false
    this.cz = this.depth = this.spin = this.hoverTime = this.drift = this.rise = 0
    this.turn = this.anchor = this.currentPose = null
  },

  render(image, time, dt) {
    if (progress !== 1 || !this.summoned) return
    this.rise = clamp(this.rise + (target ? dt / 3800 : -dt / 1850))
    if (!this.rise) {
      this.reset()
      return
    }

    const pose = this.pose(dt)
    this.currentPose = pose
    const cos = Math.cos(pose.depth)
    const sin = Math.sin(pose.depth)
    const power = easeBetween(.055, .23, this.rise)
    const pulse = Math.sin(this.rise * Math.PI * 5) * Math.sin(this.rise * Math.PI)
    const energy = easeBetween(.1, .32, this.rise) * (1 - easeBetween(.55, .97, this.rise))
    drawSummoning(this.rise)
    if (!power) return
    ctx.save()
    // Hide the unexposed part behind the near edge of the illuminated fold.
    if (this.rise < .66) {
      ctx.beginPath()
      ctx.rect(0, 0, canvas.width, spine.y)
      ctx.clip()
    }
    ctx.translate(pose.x, pose.y)
    ctx.rotate(pose.angle)
    ctx.scale(pose.scale, pose.scale)
    drawDust(time, power, false, cos, sin, pose.z)
    drawWood(image, cos, sin, pose.roll, pose.z)
    drawDust(time, power, true, cos, sin, pose.z)
    const tipScale = perspective(pose.z + 216 * sin)
    ctx.translate(216 * cos * tipScale, 0)
    ctx.scale(tipScale, tipScale)
    glow(0, 0, 90 + 65 * energy, power * (.48 + .1 * Math.sin(time * 6) + .18 * pulse))
    glow(0, 0, 30, power)
    ctx.rotate(time * .35)
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = power
    ctx.drawImage(glint, -28, -28, 56, 56)
    ctx.rotate(Math.PI / 4)
    ctx.drawImage(glint, -15, -15, 30, 30)
    ctx.restore()

    // A small foreground bloom dissolves the cut edge into the page light.
    const contact = power * (1 - easeBetween(.53, .66, this.rise))
    if (contact > 0) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = contact
      ctx.translate(spine.x, spine.y)
      ctx.scale(.7, 1)
      ctx.drawImage(spark, -83, -83, 166, 166)
      ctx.drawImage(spark, -54, -54, 108, 108)
      ctx.restore()
    }
  }
}
