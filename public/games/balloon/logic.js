// Classic script so the same rules also work in an offline, single-file demo.
(() => {
  const steps = 'CDEFGAB'
  const offsets = [0, 2, 4, 5, 7, 9, 11]
  const balloons = [
    { color: '青', seconds: 3, scale: .72, light: '#6efaff', base: '#1eafff', dark: '#1846cd' },
    { color: '黄', seconds: 4, scale: .82, light: '#fffdbc', base: '#ffdb35', dark: '#e77405' },
    { color: '緑', seconds: 5, scale: .91, light: '#b4ffdb', base: '#33e49d', dark: '#008060' },
    { color: '赤', seconds: 6, scale: 1, light: '#ffbdc1', base: '#ff566a', dark: '#bf1049' }
  ]

  function parseNote(raw) {
    const match = /^([A-G])([#b♯♭]?)(-?\d)$/.exec(raw.trim())
    if (!match) return null
    const degree = steps.indexOf(match[1])
    const octave = Number(match[3])
    const accidental = match[2].replace('#', '♯').replace('b', '♭')
    const midi = 12 * (octave + 1) + offsets[degree] + (accidental === '♯' ? 1 : accidental ? -1 : 0)
    if (midi < 0 || midi > 127) return null
    return { midi, accidental, label: match[1] + accidental + octave, step: degree + 7 * (octave - 4) }
  }

  function matches(pitch, midi, transpose, octaves) {
    if (!Number.isFinite(pitch)) return false
    const delta = pitch - (midi + transpose)
    return Math.abs(octaves ? delta - 12 * Math.round(delta / 12) : delta) <= .5
  }

  function advance(elapsed, seconds, correct, duration) {
    const value = elapsed + seconds * (correct ? 1 : -.5)
    return value >= duration - 1e-9 ? duration : Math.max(0, value)
  }

  // Normalized autocorrelation. Decimate to ~24 kHz and choose the first
  // strong local peak close to the global maximum to reject subharmonics.
  function detector(rate, size) {
    const stride = Math.max(1, Math.floor(rate / 22000))
    const length = Math.floor(size / stride)
    const effective = rate / stride
    const end = Math.min(Math.floor(length / 2), Math.ceil(effective / 35))
    const start = Math.max(2, Math.floor(effective / 4500))
    const windowSize = Math.min(end, length - end)
    const data = new Float32Array(length)
    const corr = new Float32Array(end + 1)
    return samples => {
      let mean = 0
      for (let i = 0; i < length; i++) {
        let value = 0
        for (let j = 0; j < stride; j++) value += samples[i * stride + j]
        data[i] = value / stride
        mean += data[i]
      }
      mean /= length
      let energy = 0
      for (let i = 0; i < length; i++) {
        data[i] -= mean
        energy += data[i] * data[i]
      }
      if (energy < length * .003 ** 2) return null
      let best = 0
      for (let lag = start - 1; lag <= end; lag++) {
        let dot = 0, power = 0
        for (let i = lag; i < windowSize + lag; i++) {
          const x = data[i], y = data[i - lag]
          dot += x * y
          power += x * x + y * y
        }
        corr[lag] = 2 * dot / power
        if (lag > start && corr[lag - 1] > corr[lag]) best = Math.max(best, corr[lag - 1])
      }
      for (let i = start; i < end; i++) {
        const a = corr[i - 1], b = corr[i], c = corr[i + 1]
        if (a < b && b >= c) {
          const offset = .5 * (a - c) / (a - 2 * b + c)
          if (b + .25 * (c - a) * offset < Math.max(.78, best * .93)) continue
          const lag = i + offset
          return 69 + 12 * Math.log2(effective / lag / 440)
        }
      }
      return null
    }
  }
  globalThis.BalloonRules = { parseNote, matches, advance, detector, balloons }
})()
