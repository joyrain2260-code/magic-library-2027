// Each scene owns its voices. The animation clock decides when a cue fires;
// the audio clock handles playback and gain between frames.
const soundtrack = (() => {
  const toggle = document.querySelector('#sound')
  const slider = document.querySelector('#volume')
  const clips = ['stacks', 'ascend', 'levitate', 'reveal', 'parchment',
    'chime', 'shimmer', 'sweep', 'release', 'crackle', 'flit']
  const localFiles = location.protocol === 'file:'
  const buffers = new Map()
  const voices = new Set()
  let context, master, loading, unlocked = false, muted = false
  let bed, wings, stage = '', previous = null, lastSpellTime = -1
  let lastSweep = -Infinity, lastSpark = -Infinity, velocity = 0
  const volume = () => muted ? 0 : Number(slider.value) / 100

  async function preload() {
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = 0
    const limiter = context.createDynamicsCompressor()
    limiter.threshold.value = -9
    limiter.knee.value = 6
    limiter.ratio.value = 8
    master.connect(limiter).connect(context.destination)
    await Promise.all(clips.map(async name => {
      const response = await fetch('assets/' + name + '.mp3')
      if (!response.ok) throw Error('Missing audio: ' + name)
      buffers.set(name, await context.decodeAudioData(await response.arrayBuffer()))
    }))
  }

  function updateVolume() {
    toggle.textContent = muted || !volume() ? '♩×' : '♫'
    toggle.title = !unlocked ? '开启声音' : muted ? '取消静音 · M' : '静音 · M'
    toggle.setAttribute('aria-label', toggle.title)
    toggle.setAttribute('aria-pressed', String(unlocked && !!volume()))
    if (master) master.gain.setTargetAtTime(volume(), context.currentTime, .045)
  }

  async function unlock() {
    if (unlocked || loading || touchPlay.paused) return
    loading = true
    try {
      if (!localFiles) {
        const decoding = preload()
        await Promise.all([context.resume(), decoding])
      }
      unlocked = true
      updateVolume()
    } catch (error) {
      console.warn(error)
      context?.close()
      context = master = null
      toggle.title = '声音加载失败，点击重试'
      notify('无法加载音频，请用启动脚本打开藏书室')
    } finally {
      loading = false
    }
  }

  function changeVolume(level) {
    slider.value = Math.max(0, Math.min(100, level))
    muted = false
    updateVolume()
  }
  function toggleMute() {
    if (!Number(slider.value)) changeVolume(55)
    else {
      muted = !muted
      updateVolume()
    }
  }
  toggle.onclick = () => {
    toggle.blur()
    if (!unlocked) unlock()
    else toggleMute()
  }
  slider.oninput = () => {
    unlock()
    changeVolume(slider.value)
  }
  // Touch activation is granted on release, including on mobile Safari.
  window.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && !e.target.closest('#audioControls')) unlock()
  }, true)
  window.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse' && !e.target.closest('#audioControls')) unlock()
  }, true)
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.target === toggle && ['Enter', 'Space'].includes(e.code)) return
    unlock()
    if (e.code === 'KeyM' && !e.repeat) toggleMute()
    if (e.key === '+' || e.key === '=') changeVolume(+slider.value + 5)
    if (e.key === '-') changeVolume(+slider.value - 5)
  }, true)

  function play(name, level, { rate = 1, pan = 0, loop = false, attack = .012, offset = 0 } = {}) {
    const voice = { level, pan, gain: 0, attack, loop }
    // A direct double-click cannot fetch local files for Web Audio decoding.
    if (localFiles) {
      const media = new Audio('assets/' + name + '.mp3')
      media.volume = 0
      media.loop = loop
      media.playbackRate = rate
      media.preservesPitch = false
      media.currentTime = offset
      media.onended = () => voices.delete(voice)
      media.play().catch(() => voices.delete(voice))
      voice.media = media
    } else {
      const source = context.createBufferSource()
      source.buffer = buffers.get(name)
      if (!loop && offset >= source.buffer.duration) return
      source.playbackRate.value = rate
      source.loop = loop
      const gain = context.createGain()
      const panner = context.createStereoPanner()
      gain.gain.value = 0
      panner.pan.value = pan
      source.connect(gain).connect(panner).connect(master)
      source.onended = () => {
        voices.delete(voice)
        source.disconnect()
        gain.disconnect()
        panner.disconnect()
      }
      source.start(0, offset)
      Object.assign(voice, { source, gainNode: gain, panner })
    }
    voices.add(voice)
    return voice
  }

  function fadeOut(voice, seconds) {
    if (!voice || voice.fading) return
    voice.fading = seconds
    voice.level = 0
  }

  function mixVoices(dt) {
    for (const v of voices) {
      const seconds = v.fading || v.attack
      v.gain = mix(v.gain, v.level, 1 - Math.exp(-dt / (seconds * 300)))
      if (v.fading && v.gain < .001) {
        if (v.media) v.media.pause()
        else v.source.stop()
        voices.delete(v)
      } else if (v.media) {
        v.media.volume = clamp(volume() * v.gain)
      } else {
        v.gainNode.gain.setTargetAtTime(v.gain, context.currentTime, .009)
        v.panner.pan.setTargetAtTime(v.pan, context.currentTime, .035)
      }
    }
  }

  function music(name, level, attack, offset = 0) {
    fadeOut(bed, attack)
    const loop = name === 'stacks' || name === 'levitate'
    bed = play(name, level, { loop, attack, offset })
  }

  function motion(t, dt) {
    const pose = wand.currentPose
    if (!pose || !dt) return
    if (previous) {
      const distance = Math.hypot(pose.x - previous.x, pose.y - previous.y,
        .36 * (pose.z - previous.z), 155 * wrapAngle(pose.angle - previous.angle),
        105 * (pose.depth - previous.depth), 26 * (pose.roll - previous.roll))
      velocity = mix(velocity, distance * 1000 / dt, 1 - Math.exp(-dt / 65))
      const pan = clamp(pose.x / canvas.width) * 2 - 1
      if (velocity > 870 && t - lastSweep > .55) {
        play('sweep', .44 + .34 * clamp((velocity - 870) / 950),
          { rate: .9 + .35 * clamp(velocity / 1850), pan })
        lastSweep = lastSpark = t
      } else if (velocity > 170 && t - lastSpark > .95) {
        play('shimmer', .31, { rate: .67 + Math.random() * .24, pan })
        lastSpark = t
      }
    }
    previous = pose
  }

  function ending(t) {
    // These cues use the same clock as the lettering and the flying Snitch.
    const crossed = at => lastSpellTime < at && t >= at
    if (crossed(.13)) play('crackle', .36)
    if (crossed(1.3)) play('shimmer', .46, { rate: .79 })
    if (crossed(3.62)) play('chime', .32)
    if (crossed(flight.launch)) wings = play('flit', .27, { loop: true, attack: .28 })
    if (wings && t < flight.hover) {
      wings.pan = (snitchPosition(t).x / canvas.width - .5) * 1.8
    }
    if (crossed(flight.pass)) play('shimmer', .29, { rate: 1.22 })
    if (crossed(flight.hover - .42)) fadeOut(wings, .55)
    if (crossed(flight.hover)) play('chime', .75, { rate: .5 })
    lastSpellTime = t
  }

  function update(time, dt) {
    if (!unlocked || document.hidden) return
    const next = finale.active ? (finale.closing ? 'close' : 'cast')
      : !target ? 'library' : !wand.summoned ? 'book' : wand.rise < 1 ? 'rise' : 'hover'
    if (stage !== next) {
      const before = stage
      stage = next
      previous = null
      velocity = 0
      if (stage === 'library' || stage === 'close') {
        for (const voice of voices) fadeOut(voice, .75)
        wings = null
        music('stacks', .61, 1.65)
        if (before && before !== 'close') play('parchment', .42, { rate: .78 })
      } else if (stage === 'book') {
        if (!bed) music('stacks', .61, .75)
        play('parchment', .76, { offset: progress * 1.8 })
        play('shimmer', .48, { rate: .86 })
      } else if (stage === 'rise') {
        music('ascend', .94, 1.25, wand.rise * 3.8)
        play('chime', .45, { rate: 2 })
        play('shimmer', .55)
      } else if (stage === 'hover') {
        music('levitate', .78, .94)
      } else if (stage === 'cast') {
        for (const voice of voices) fadeOut(voice, 1.05)
        lastSpellTime = finale.elapsed - dt / 1000 - .001
        music('reveal', .83, .32, finale.elapsed)
        if (finale.elapsed < .5) play('release', .69)
      }
    }
    if (stage === 'rise' && bed) bed.level = .72 + .28 * smooth(wand.rise)
    if (stage === 'hover') motion(time, dt)
    if (stage === 'cast') ending(finale.elapsed)
    mixVoices(dt)
  }

  function syncPlayback() {
    previous = null
    const paused = document.hidden || touchPlay.paused
    if (paused) context?.suspend()
    else if (unlocked) context?.resume()
    for (const v of voices) {
      if (!v.media) continue
      if (paused) v.media.pause()
      else v.media.play().catch(() => voices.delete(v))
    }
  }
  document.addEventListener('visibilitychange', syncPlayback)
  document.addEventListener('libraryorientation', syncPlayback)
  return { update }
})()
