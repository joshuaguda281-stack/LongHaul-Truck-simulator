// Procedural Web Audio API Heavy Truck Synthesizer (Diesel V8, Turbo, Retarder, Air Brakes, Rain, Indicators & Alerts)

export function createTruckAudio() {
  let ctx = null
  let master = null
  let rumbleGain = null
  let bassOsc = null
  let fireOsc = null
  let rumbleFilter = null
  let turboGain = null
  let turboOsc = null
  let retarderGain = null
  let retarderOsc = null
  let rainGain = null
  let rainFilter = null
  let rumbleStripGain = null
  let rumbleStripOsc = null
  let noiseBuffer = null

  let enabled = true
  let driving = false
  let lastSignalState = false
  let lastBlinkPhase = -1
  let prevBraking = false
  let prevPark = false
  let lastAirTime = -10

  function makeNoiseBuffer(audioCtx) {
    const length = audioCtx.sampleRate * 2
    const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1
      last = (last + 0.04 * white) / 1.04
      data[i] = white * 0.55 + last * 1.4
    }
    return buffer
  }

  function ensure() {
    if (!enabled) return false
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return false
    if (!ctx) {
      ctx = new AudioCtx()
      noiseBuffer = makeNoiseBuffer(ctx)

      master = ctx.createGain()
      master.gain.value = 0
      master.connect(ctx.destination)

      // 1. Diesel V8 Dual Oscillator Rumble -> Warm Lowpass
      rumbleFilter = ctx.createBiquadFilter()
      rumbleFilter.type = 'lowpass'
      rumbleFilter.frequency.value = 175
      rumbleFilter.Q.value = 2.1

      rumbleGain = ctx.createGain()
      rumbleGain.gain.value = 0.35

      bassOsc = ctx.createOscillator()
      bassOsc.type = 'sawtooth'
      bassOsc.frequency.value = 34

      fireOsc = ctx.createOscillator()
      fireOsc.type = 'triangle'
      fireOsc.frequency.value = 68

      bassOsc.connect(rumbleFilter)
      fireOsc.connect(rumbleFilter)
      rumbleFilter.connect(rumbleGain)
      rumbleGain.connect(master)
      bassOsc.start()
      fireOsc.start()

      // 2. Turbocharger Whine
      turboOsc = ctx.createOscillator()
      turboOsc.type = 'sine'
      turboOsc.frequency.value = 1200
      turboGain = ctx.createGain()
      turboGain.gain.value = 0
      turboOsc.connect(turboGain)
      turboGain.connect(master)
      turboOsc.start()

      // 3. Exhaust Retarder / Jake Brake Growl
      retarderOsc = ctx.createOscillator()
      retarderOsc.type = 'sawtooth'
      retarderOsc.frequency.value = 95
      const retFilter = ctx.createBiquadFilter()
      retFilter.type = 'bandpass'
      retFilter.frequency.value = 240
      retFilter.Q.value = 1.8
      retarderGain = ctx.createGain()
      retarderGain.gain.value = 0
      retarderOsc.connect(retFilter)
      retFilter.connect(retarderGain)
      retarderGain.connect(master)
      retarderOsc.start()

      // 4. Highway Shoulder Rumble Strip Buzz
      rumbleStripOsc = ctx.createOscillator()
      rumbleStripOsc.type = 'square'
      rumbleStripOsc.frequency.value = 46
      const stripFilter = ctx.createBiquadFilter()
      stripFilter.type = 'lowpass'
      stripFilter.frequency.value = 135
      rumbleStripGain = ctx.createGain()
      rumbleStripGain.gain.value = 0
      rumbleStripOsc.connect(stripFilter)
      stripFilter.connect(rumbleStripGain)
      rumbleStripGain.connect(master)
      rumbleStripOsc.start()

      // 5. Rain Wash Ambient Loop
      const rainSrc = ctx.createBufferSource()
      rainSrc.buffer = noiseBuffer
      rainSrc.loop = true
      rainFilter = ctx.createBiquadFilter()
      rainFilter.type = 'bandpass'
      rainFilter.frequency.value = 1350
      rainFilter.Q.value = 0.65
      rainGain = ctx.createGain()
      rainGain.gain.value = 0
      rainSrc.connect(rainFilter)
      rainFilter.connect(rainGain)
      rainGain.connect(master)
      rainSrc.start()
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    return true
  }

  function airBrakeHiss(strength = 1) {
    if (!ensure()) return
    const now = ctx.currentTime
    if (now - lastAirTime < 0.35) return
    lastAirTime = now

    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 1750
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.001, now)
    g.gain.exponentialRampToValueAtTime(0.16 * strength, now + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34)
    src.connect(filter)
    filter.connect(g)
    g.connect(ctx.destination)
    src.start(now)
    src.stop(now + 0.36)
  }

  function clickRelay(high = true) {
    if (!ensure()) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.value = high ? 920 : 710
    g.gain.setValueAtTime(0.045, now)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.035)
  }

  function uiClick() {
    if (!ensure()) return
    const now = ctx.currentTime
    const tone = ctx.createOscillator()
    const vol = ctx.createGain()
    tone.connect(vol)
    vol.connect(ctx.destination)
    tone.frequency.value = 460
    vol.gain.value = 0.042
    vol.gain.exponentialRampToValueAtTime(0.0001, now + 0.085)
    tone.start(now)
    tone.stop(now + 0.095)
  }

  function horn() {
    if (!ensure()) return
    const now = ctx.currentTime
    for (const freq of [146.8, 185.0, 220.0]) {
      const osc = ctx.createOscillator()
      const f = ctx.createBiquadFilter()
      const g = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.value = freq
      f.type = 'lowpass'
      f.frequency.value = 950
      g.gain.setValueAtTime(0.001, now)
      g.gain.exponentialRampToValueAtTime(0.055, now + 0.045)
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.62)
      osc.connect(f)
      f.connect(g)
      g.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.65)
    }
  }

  function tollChime() {
    if (!ensure()) return
    const now = ctx.currentTime
    ;[880, 1174.66].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t0 = now + i * 0.09
      g.gain.setValueAtTime(0.001, t0)
      g.gain.exponentialRampToValueAtTime(0.075, t0 + 0.015)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.26)
    })
  }

  function cameraShutter() {
    if (!ensure()) return
    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 2600
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.14, now)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.09)
    src.connect(bp)
    bp.connect(g)
    g.connect(ctx.destination)
    src.start(now)
    src.stop(now + 0.1)

    const beep = ctx.createOscillator()
    const bg = ctx.createGain()
    beep.type = 'square'
    beep.frequency.value = 540
    bg.gain.setValueAtTime(0.045, now + 0.08)
    bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28)
    beep.connect(bg)
    bg.connect(ctx.destination)
    beep.start(now + 0.08)
    beep.stop(now + 0.3)
  }

  function crashImpact(heavy = false) {
    if (!ensure()) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(heavy ? 110 : 140, now)
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.28)
    g.gain.setValueAtTime(0.24, now)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.3)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.32)
  }

  function update({ isEnabled, isDriving, telemetry }) {
    enabled = Boolean(isEnabled)
    driving = Boolean(isDriving)
    if (!ctx || !master) return

    const now = ctx.currentTime
    if (!enabled || !driving || !telemetry) {
      master.gain.setTargetAtTime(0, now, 0.08)
      lastBlinkPhase = -1
      return
    }

    master.gain.setTargetAtTime(0.16, now, 0.06)

    const rpm = telemetry.rpm || 650
    const throttle = telemetry.throttle || 0
    const speed = telemetry.speed || 0
    const retarder = telemetry.retarder || 0
    const raining = Boolean(telemetry.raining)
    const onShoulder = Boolean(telemetry.onShoulder)
    const braking = Boolean(telemetry.braking)
    const parkBrake = Boolean(telemetry.parkBrake)
    const time = telemetry.time || 0

    // Diesel engine fundamental + firing harmonics
    const baseFreq = Math.max(24, rpm / 22.5)
    bassOsc.frequency.setTargetAtTime(baseFreq, now, 0.045)
    fireOsc.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.045)
    rumbleFilter.frequency.setTargetAtTime(140 + throttle * 210 + (rpm / 2200) * 120, now, 0.05)
    rumbleGain.gain.setTargetAtTime(0.32 + throttle * 0.28, now, 0.05)

    // Turbo spool whine
    const turboLevel = Math.max(0, (rpm - 1150) / 1000) * (0.35 + throttle * 0.65)
    turboOsc.frequency.setTargetAtTime(1150 + rpm * 0.85, now, 0.08)
    turboGain.gain.setTargetAtTime(Math.min(0.035, turboLevel * 0.025), now, 0.08)

    // Retarder jake-brake growl when active & coasting
    const retActive = retarder > 0 && speed > 10 && throttle < 0.15
    retarderOsc.frequency.setTargetAtTime(baseFreq * 2.4, now, 0.05)
    retarderGain.gain.setTargetAtTime(retActive ? 0.05 + retarder * 0.032 : 0, now, 0.06)

    // Shoulder rumble strip vibration
    rumbleStripOsc.frequency.setTargetAtTime(34 + Math.min(36, speed * 0.5), now, 0.04)
    rumbleStripGain.gain.setTargetAtTime(onShoulder && speed > 8 ? 0.085 : 0, now, 0.03)

    // Rain wash ambience
    rainGain.gain.setTargetAtTime(raining ? 0.12 : 0, now, 0.25)

    // Air brake exhaust dump on release of foot brake or toggle of parking brake
    if ((prevBraking && !braking && speed > 4) || (!prevPark && parkBrake) || (prevPark && !parkBrake)) {
      airBrakeHiss(parkBrake ? 1.1 : 0.75)
    }
    prevBraking = braking
    prevPark = parkBrake

    // Turn signal relay click-clack synced to blink state
    const blinking = Boolean(telemetry.blinkLeft || telemetry.blinkRight)
    if (blinking) {
      const phase = Math.floor(time * 2.5) % 2
      if (!lastSignalState || phase !== lastBlinkPhase) {
        clickRelay(phase === 0)
        lastBlinkPhase = phase
      }
    } else {
      lastBlinkPhase = -1
    }
    lastSignalState = blinking
  }

  return {
    getContext() {
      return ensure() ? ctx : null
    },
    setEnabled(flag) {
      enabled = Boolean(flag)
      if (enabled) ensure()
    },
    uiClick,
    horn,
    tollChime,
    cameraShutter,
    crashImpact,
    airBrakeHiss,
    update
  }
}
