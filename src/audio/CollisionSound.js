const MATERIAL_PROFILES = {
  metal: {
    baseFreq: 920,
    freqSpread: 280,
    decay: 0.09,
    noise: 0.08,
    gain: 0.42
  },
  rubber: {
    baseFreq: 180,
    freqSpread: 90,
    decay: 0.22,
    noise: 0.35,
    gain: 0.55
  },
  plastic: {
    baseFreq: 520,
    freqSpread: 160,
    decay: 0.14,
    noise: 0.18,
    gain: 0.48
  }
}

export class CollisionSound {
  constructor() {
    this.ctx = null
    this.materialType = 'metal'
    this.enabled = true
    this.lastPlayTime = 0
  }

  resume() {
    if (!this.enabled) return

    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)()
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume()
    }
  }

  setMaterial(type) {
    this.materialType = MATERIAL_PROFILES[type] ? type : 'metal'
  }

  setEnabled(enabled) {
    this.enabled = enabled
  }

  play(events) {
    if (!this.enabled || !events?.length) return

    this.resume()
    if (!this.ctx) return

    const now = this.ctx.currentTime
    const minGap = 0.03

    for (const event of events) {
      if (now - this.lastPlayTime < minGap) continue

      this.playImpact(event.intensity ?? 0.5)
      this.lastPlayTime = now
    }
  }

  playImpact(intensity) {
    if (!this.ctx || intensity < 0.05) return

    const profile = MATERIAL_PROFILES[this.materialType] ?? MATERIAL_PROFILES.metal
    const t = this.ctx.currentTime
    const clamped = Math.max(0.05, Math.min(1, intensity))
    const masterGain = profile.gain * (0.25 + clamped * 0.75)

    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    const filter = this.ctx.createBiquadFilter()

    osc.type = this.materialType === 'rubber' ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(
      profile.baseFreq + profile.freqSpread * clamped,
      t
    )
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, profile.baseFreq * 0.55),
      t + profile.decay
    )

    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(profile.baseFreq * 1.4, t)
    filter.Q.value = this.materialType === 'metal' ? 8 : 2

    gain.gain.setValueAtTime(masterGain, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + profile.decay)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(this.ctx.destination)

    osc.start(t)
    osc.stop(t + profile.decay + 0.02)

    if (profile.noise > 0) {
      const bufferSize = Math.floor(this.ctx.sampleRate * profile.decay)
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate)
      const data = noiseBuffer.getChannelData(0)

      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * profile.noise * clamped
      }

      const noise = this.ctx.createBufferSource()
      const noiseGain = this.ctx.createGain()
      const noiseFilter = this.ctx.createBiquadFilter()

      noise.buffer = noiseBuffer
      noiseFilter.type = 'highpass'
      noiseFilter.frequency.value = profile.baseFreq * 0.6

      noiseGain.gain.setValueAtTime(masterGain * profile.noise, t)
      noiseGain.gain.exponentialRampToValueAtTime(0.001, t + profile.decay)

      noise.connect(noiseFilter)
      noiseFilter.connect(noiseGain)
      noiseGain.connect(this.ctx.destination)

      noise.start(t)
      noise.stop(t + profile.decay + 0.02)
    }
  }
}
