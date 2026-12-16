export const RADIO_STATIONS = [
  {
    id: 'afrobeat',
    freq: '88.7 FM',
    name: 'Savanna FM',
    genre: 'Afrobeat',
    track: 'Nairobi Sunrise',
    bpm: 112,
    color: '#ffb516'
  },
  {
    id: 'country',
    freq: '94.3 FM',
    name: 'Outlaw Radio',
    genre: 'Country',
    track: 'Red Mesa Mile',
    bpm: 104,
    color: '#f08a38'
  },
  {
    id: 'synthwave',
    freq: '98.5 FM',
    name: 'Nighthaul FM',
    genre: 'Synthwave',
    track: 'Neon Asphalt',
    bpm: 118,
    color: '#d95cff'
  },
  {
    id: 'lofi',
    freq: '101.9 FM',
    name: 'Midnight Chill',
    genre: 'Lo-Fi Jazz',
    track: 'Rain on Glass',
    bpm: 82,
    color: '#5ad4ff'
  },
  {
    id: 'dub',
    freq: '104.5 FM',
    name: 'Rift Valley Dub',
    genre: 'Dub Reggae',
    track: 'Tsavo Echo',
    bpm: 88,
    color: '#4de398'
  },
  {
    id: 'rock',
    freq: '107.1 FM',
    name: 'Diesel Rock',
    genre: 'Classic Rock',
    track: 'Chrome & Thunder',
    bpm: 124,
    color: '#ff4f3d'
  }
]

const mtof = midi => 440 * Math.pow(2, (midi - 69) / 12)

export function createRadio(getAudioContext) {
  let ctx = null
  let masterGain = null
  let musicBus = null
  let delayNode = null
  let delayGain = null
  let noiseBuf = null
  let distortionCurve = null

  let enabled = false
  let stationIndex = 0
  let volume = 0.65
  let audible = false
  let schedulerId = 0
  let nextStepTime = 0
  let step = 0
  let eqLevels = new Float32Array(8)

  function ensureNodes() {
    const ac = getAudioContext()
    if (!ac) return null
    if (ctx !== ac) {
      ctx = ac
      masterGain = ctx.createGain()
      masterGain.gain.value = 0
      masterGain.connect(ctx.destination)

      // Subtle warm cab speaker EQ
      const cabFilter = ctx.createBiquadFilter()
      cabFilter.type = 'lowpass'
      cabFilter.frequency.value = 6800
      cabFilter.Q.value = 0.6

      musicBus = ctx.createGain()
      musicBus.gain.value = 0.9
      musicBus.connect(cabFilter)
      cabFilter.connect(masterGain)

      // Dub / ambience stereo-style echo return
      delayNode = ctx.createDelay(1.0)
      delayNode.delayTime.value = 0.34
      const echoFb = ctx.createGain()
      echoFb.gain.value = 0.36
      const echoLp = ctx.createBiquadFilter()
      echoLp.type = 'lowpass'
      echoLp.frequency.value = 1500
      delayGain = ctx.createGain()
      delayGain.gain.value = 0.25

      delayNode.connect(echoLp)
      echoLp.connect(echoFb)
      echoFb.connect(delayNode)
      echoLp.connect(delayGain)
      delayGain.connect(musicBus)

      // Reusable 1.2s white noise buffer for percussion & FM static
      noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.2), ctx.sampleRate)
      const data = noiseBuf.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1

      // Soft overdrive curve for Classic Rock
      const samples = 256
      distortionCurve = new Float32Array(samples)
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1
        distortionCurve[i] = ((3 + 12) * x * 20 * (Math.PI / 180)) / (Math.PI + 12 * Math.abs(x))
      }
    }
    return ctx
  }

  function bumpEq(band, amount) {
    eqLevels[band] = Math.min(1, Math.max(eqLevels[band], amount))
  }

  function playTone(time, freq, dur, { type = 'triangle', gain = 0.14, cutoff = 2600, attack = 0.008, echo = 0, drive = false } = {}) {
    if (!ctx || !musicBus) return
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    osc.type = type
    osc.frequency.setValueAtTime(freq, time)
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(cutoff, time)

    env.gain.setValueAtTime(0.0001, time)
    env.gain.linearRampToValueAtTime(gain, time + attack)
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur)

    if (drive && distortionCurve) {
      const shaper = ctx.createWaveShaper()
      shaper.curve = distortionCurve
      osc.connect(shaper)
      shaper.connect(filter)
    } else {
      osc.connect(filter)
    }

    filter.connect(env)
    env.connect(musicBus)
    if (echo > 0 && delayNode) {
      const send = ctx.createGain()
      send.gain.value = echo
      env.connect(send)
      send.connect(delayNode)
    }
    osc.start(time)
    osc.stop(time + dur + 0.03)
  }

  function playKick(time, level = 0.28, pitchEnd = 42) {
    if (!ctx || !musicBus) return
    const osc = ctx.createOscillator()
    const env = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(125, time)
    osc.frequency.exponentialRampToValueAtTime(pitchEnd, time + 0.11)
    env.gain.setValueAtTime(level, time)
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.22)
    osc.connect(env)
    env.connect(musicBus)
    osc.start(time)
    osc.stop(time + 0.24)
    bumpEq(0, 0.95)
    bumpEq(1, 0.75)
  }

  function playHatOrSnare(time, isSnare = false, level = 0.11, echo = 0) {
    if (!ctx || !musicBus || !noiseBuf) return
    const src = ctx.createBufferSource()
    src.buffer = noiseBuf
    const filter = ctx.createBiquadFilter()
    filter.type = isSnare ? 'bandpass' : 'highpass'
    filter.frequency.setValueAtTime(isSnare ? 1900 : 6200, time)
    filter.Q.value = isSnare ? 1.1 : 0.7

    const env = ctx.createGain()
    env.gain.setValueAtTime(level, time)
    env.gain.exponentialRampToValueAtTime(0.0001, time + (isSnare ? 0.14 : 0.045))

    src.connect(filter)
    filter.connect(env)
    env.connect(musicBus)
    if (echo > 0 && delayNode) {
      const send = ctx.createGain()
      send.gain.value = echo
      env.connect(send)
      send.connect(delayNode)
    }
    src.start(time, Math.random() * 0.4, isSnare ? 0.18 : 0.06)
    bumpEq(isSnare ? 4 : 6, 0.7)
    bumpEq(isSnare ? 5 : 7, 0.65)
  }

  function triggerStaticBurst() {
    if (!enabled || !audible) return
    const ac = ensureNodes()
    if (!ac || !noiseBuf || !masterGain) return
    const now = ac.currentTime
    const src = ac.createBufferSource()
    src.buffer = noiseBuf
    const bp = ac.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(1400, now)
    bp.frequency.linearRampToValueAtTime(2800, now + 0.18)
    bp.Q.value = 1.6
    const env = ac.createGain()
    env.gain.setValueAtTime(0.001, now)
    env.gain.linearRampToValueAtTime(0.18, now + 0.03)
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.22)
    src.connect(bp)
    bp.connect(env)
    env.connect(masterGain)
    src.start(now, 0, 0.24)
    for (let i = 0; i < 8; i++) bumpEq(i, 0.85)
  }

  function scheduleBarStep(stationId, s, time, stepDur) {
    const bar = Math.floor(s / 16) % 4
    const p = s % 16

    if (stationId === 'afrobeat') {
      // 112 BPM East African groove: F, C, Dm, Bb
      const roots = [41, 36, 38, 34]
      const penta = [65, 67, 69, 72, 74, 77]
      if (p === 0 || p === 6 || p === 10 || p === 14) playKick(time, 0.26)
      if (p === 4 || p === 12) playHatOrSnare(time, true, 0.09)
      if (p % 2 === 1) playHatOrSnare(time, false, 0.045)
      if ([0, 3, 6, 8, 11, 14].includes(p)) {
        playTone(time, mtof(roots[bar]), stepDur * 1.6, { type: 'triangle', gain: 0.16, cutoff: 540 })
        bumpEq(1, 0.8)
      }
      if ([0, 2, 5, 7, 10, 12, 15].includes(p)) {
        const note = penta[(s * 3 + bar * 2) % penta.length]
        playTone(time, mtof(note), stepDur * 1.4, { type: 'triangle', gain: 0.09, cutoff: 2600, echo: 0.18 })
        bumpEq(3, 0.72)
        bumpEq(5, 0.65)
      }
    } else if (stationId === 'country') {
      // 104 BPM Interstate Country: G - C - D - G
      const prog = [
        { root: 43, chord: [55, 59, 62] },
        { root: 36, chord: [60, 64, 67] },
        { root: 38, chord: [62, 66, 69] },
        { root: 43, chord: [55, 59, 62] }
      ][bar]
      if (p === 0 || p === 8) playKick(time, 0.23, 48)
      if (p % 4 === 2) playHatOrSnare(time, false, 0.055)
      if (p === 4 || p === 12) playHatOrSnare(time, true, 0.085)
      if (p === 0 || p === 8) {
        const bassMidi = p === 0 ? prog.root : prog.root + 7
        playTone(time, mtof(bassMidi), stepDur * 3.4, { type: 'triangle', gain: 0.17, cutoff: 480 })
        bumpEq(1, 0.78)
      }
      if ([4, 6, 12, 14].includes(p)) {
        for (const n of prog.chord) {
          playTone(time, mtof(n), stepDur * 1.5, { type: 'sawtooth', gain: 0.036, cutoff: 1950 })
        }
        bumpEq(3, 0.7)
        bumpEq(4, 0.62)
      }
      if ([0, 3, 8, 10, 14].includes(p)) {
        const pick = prog.chord[(p + bar) % prog.chord.length] + 12
        playTone(time, mtof(pick), stepDur * 1.8, { type: 'triangle', gain: 0.075, cutoff: 2800, echo: 0.1 })
        bumpEq(5, 0.66)
      }
    } else if (stationId === 'synthwave') {
      // 118 BPM Nighthaul Synthwave: Am - F - C - G
      const prog = [
        { root: 33, chord: [57, 60, 64] },
        { root: 29, chord: [53, 57, 60] },
        { root: 36, chord: [60, 64, 67] },
        { root: 31, chord: [55, 59, 62] }
      ][bar]
      if (p % 4 === 0) playKick(time, 0.28, 38)
      if (p === 4 || p === 12) playHatOrSnare(time, true, 0.12, 0.2)
      if (p % 2 === 1) playHatOrSnare(time, false, 0.05)
      if (p % 2 === 0) {
        playTone(time, mtof(prog.root + (p % 4 === 2 ? 12 : 0)), stepDur * 1.5, {
          type: 'sawtooth',
          gain: 0.11,
          cutoff: 920
        })
        bumpEq(1, 0.85)
        bumpEq(2, 0.75)
      }
      if (p === 0) {
        for (const n of prog.chord) {
          playTone(time, mtof(n), stepDur * 14, { type: 'sawtooth', gain: 0.028, cutoff: 1450, attack: 0.12 })
        }
      }
      const arpNote = prog.chord[p % 3] + (p > 7 ? 12 : 0)
      playTone(time, mtof(arpNote), stepDur * 0.9, { type: 'square', gain: 0.042, cutoff: 2400, echo: 0.25 })
      bumpEq(5, 0.7)
    } else if (stationId === 'lofi') {
      // 82 BPM Midnight Lo-Fi Jazz: Dm9 - G13 - Cmaj9 - A7
      const chords = [
        [50, 53, 57, 60, 64],
        [43, 53, 59, 64, 67],
        [48, 52, 55, 59, 62],
        [45, 52, 55, 61, 64]
      ][bar]
      if (p === 0 || p === 7 || p === 10) playKick(time, 0.2, 46)
      if (p === 4 || p === 12) playHatOrSnare(time, true, 0.065)
      if (p % 2 === 0) playHatOrSnare(time, false, 0.028)
      if (p === 0 || p === 8) {
        playTone(time, mtof(chords[0] - 12), stepDur * 6, { type: 'sine', gain: 0.15, cutoff: 380 })
        bumpEq(0, 0.72)
      }
      if (p === 0 || p === 6) {
        for (const n of chords.slice(1)) {
          playTone(time, mtof(n), stepDur * 5.2, {
            type: 'sine',
            gain: 0.048,
            cutoff: 1400,
            attack: 0.025,
            echo: 0.16
          })
        }
        bumpEq(2, 0.65)
        bumpEq(3, 0.7)
      }
    } else if (stationId === 'dub') {
      // 88 BPM Rift Valley Dub: Em - Am - Bm - Em
      const prog = [
        { root: 28, chord: [55, 59, 64] },
        { root: 33, chord: [57, 60, 64] },
        { root: 35, chord: [59, 62, 66] },
        { root: 28, chord: [55, 59, 64] }
      ][bar]
      if (p === 0 || p === 8) playKick(time, 0.28, 36)
      if (p === 8) playHatOrSnare(time, true, 0.11, 0.45)
      if (p % 2 === 0) playHatOrSnare(time, false, 0.035)
      if ([0, 3, 6, 10, 12].includes(p)) {
        playTone(time, mtof(prog.root + 12), stepDur * 2.2, { type: 'sine', gain: 0.2, cutoff: 320 })
        bumpEq(0, 0.92)
        bumpEq(1, 0.84)
      }
      // Classic reggae offbeat skank on "2" and "4" (steps 2, 6, 10, 14)
      if (p === 2 || p === 6 || p === 10 || p === 14) {
        for (const n of prog.chord) {
          playTone(time, mtof(n), stepDur * 0.9, { type: 'triangle', gain: 0.055, cutoff: 2100, echo: 0.48 })
        }
        bumpEq(3, 0.76)
        bumpEq(4, 0.68)
      }
    } else if (stationId === 'rock') {
      // 124 BPM Diesel Classic Rock: E5 - G5 - A5 - D5
      const roots = [40, 43, 45, 38]
      const r = roots[bar]
      if (p === 0 || p === 6 || p === 8 || p === 14) playKick(time, 0.27, 44)
      if (p === 4 || p === 12) playHatOrSnare(time, true, 0.12)
      if (p % 2 === 0) playHatOrSnare(time, false, 0.055)
      if (p % 2 === 0) {
        playTone(time, mtof(r - 12), stepDur * 1.5, { type: 'sawtooth', gain: 0.14, cutoff: 640 })
        bumpEq(1, 0.82)
      }
      if ([0, 2, 4, 8, 10, 12].includes(p)) {
        playTone(time, mtof(r), stepDur * 1.4, { type: 'sawtooth', gain: 0.068, cutoff: 2100, drive: true })
        playTone(time, mtof(r + 7), stepDur * 1.4, { type: 'sawtooth', gain: 0.052, cutoff: 2100, drive: true })
        bumpEq(2, 0.85)
        bumpEq(4, 0.76)
      }
      if ([0, 6, 10, 14].includes(p)) {
        const riff = [64, 67, 69, 71, 74][(s + bar) % 5]
        playTone(time, mtof(riff), stepDur * 1.6, { type: 'sawtooth', gain: 0.045, cutoff: 2600, drive: true, echo: 0.12 })
        bumpEq(6, 0.7)
      }
    }
  }

  function scheduleLoop() {
    if (!enabled || !audible || !ctx) return
    const station = RADIO_STATIONS[stationIndex]
    const stepDur = 60 / station.bpm / 4
    const lookAhead = 0.18
    while (nextStepTime < ctx.currentTime + lookAhead) {
      scheduleBarStep(station.id, step, nextStepTime, stepDur)
      nextStepTime += stepDur
      step++
    }
  }

  function syncPlayback() {
    const shouldPlay = enabled && audible
    if (shouldPlay) {
      const ac = ensureNodes()
      if (!ac) return
      if (ac.state === 'suspended') ac.resume()
      masterGain.gain.setTargetAtTime(volume * 0.55, ac.currentTime, 0.06)
      if (!schedulerId) {
        nextStepTime = ac.currentTime + 0.04
        schedulerId = setInterval(scheduleLoop, 55)
        scheduleLoop()
      }
    } else {
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
      }
      if (schedulerId) {
        clearInterval(schedulerId)
        schedulerId = 0
      }
      eqLevels.fill(0)
    }
  }

  return {
    stations: RADIO_STATIONS,
    configure({ on, station, vol, canHear }) {
      const prevOn = enabled
      const prevStation = stationIndex
      if (typeof on === 'boolean') enabled = on
      if (typeof station === 'number') {
        stationIndex = ((station % RADIO_STATIONS.length) + RADIO_STATIONS.length) % RADIO_STATIONS.length
      }
      if (typeof vol === 'number') volume = Math.max(0, Math.min(1, vol))
      if (typeof canHear === 'boolean') audible = canHear
      syncPlayback()
      if ((enabled && !prevOn) || (enabled && stationIndex !== prevStation)) {
        if (ctx) nextStepTime = ctx.currentTime + 0.05
        step = 0
        triggerStaticBurst()
      }
    },
    getState() {
      return {
        on: enabled,
        stationIndex,
        station: RADIO_STATIONS[stationIndex],
        volume
      }
    },
    getSpectrum(delta = 0.016) {
      const decay = Math.min(1, delta * 5.2)
      for (let i = 0; i < 8; i++) {
        eqLevels[i] = Math.max(0, eqLevels[i] - decay)
      }
      return eqLevels
    },
    stop() {
      audible = false
      syncPlayback()
    }
  }
}
