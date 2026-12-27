import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// Exercise the actual standalone script without relying on a DOM or microphone.
interface WrittenNote {
  midi: number
  label: string
  accidental: string
  step: number
}
interface Instrument {
  id: string
  label: string
  transpose: number
  low: number
  high: number
  clef: 'treble' | 'bass' | 'grand'
}
interface Rules {
  instruments: Instrument[]
  targets(instrument: Instrument | string, category: string, notes?: WrittenNote[]): WrittenNote[]
  parseNote(raw: string): WrittenNote | null
  matches(pitch: number | null, midi: number, transpose: number, octaves: boolean): boolean
  advance(elapsed: number, dt: number, correct: boolean, duration: number): number
  detector(rate: number, size: number): (samples: Float32Array) => number | null
  balloons: { color: string; seconds: number; scale: number }[]
}

const script = readFileSync('public/games/balloon/logic.js', 'utf8')
const rules: Rules = runInNewContext(script + '\nBalloonRules')

describe('風船ロングトーン', () => {
  it('色の順に必要秒数とサイズが増える', () => {
    expect(rules.balloons.map(item => [item.color, item.seconds])).toEqual([
      ['青', 3], ['黄', 4], ['緑', 5], ['赤', 6],
    ])
    const sizes = rules.balloons.map(item => item.scale)
    expect(sizes).toEqual([...new Set(sizes)].sort((a, b) => a - b))
  })

  it('正解で等速、不正解で半速、下限と上限で止まる', () => {
    expect(rules.advance(0, 1, true, 3)).toBe(1)
    expect(rules.advance(1, 1, false, 3)).toBe(.5)
    expect(rules.advance(.5, 3, false, 3)).toBe(0)
    expect(rules.advance(2.97, .04, true, 3)).toBe(3)
  })

  it('音名の異名同音とオクターブを解釈する', () => {
    expect(rules.parseNote('G5')?.midi).toBe(79)
    expect(rules.parseNote('Db4')?.midi).toBe(61)
    expect(rules.parseNote('C#4')?.midi).toBe(61)
    expect(rules.parseNote('H4')).toBeNull()
  })

  it('移調後の実音とオクターブ許容を独立して判定する', () => {
    expect(rules.matches(58, 60, -2, false)).toBe(true)
    expect(rules.matches(70, 60, -2, false)).toBe(false)
    expect(rules.matches(70, 60, -2, true)).toBe(true)
    expect(rules.matches(69, 60, -2, true)).toBe(false)
    expect(rules.matches(null, 60, 0, true)).toBe(false)
  })

  it.each([44100, 48000, 96000])('無音と単音を識別する（%i Hz）', rate => {
    const samples = new Float32Array(rate > 80000 ? 8192 : 4096)
    const detect = rules.detector(rate, samples.length)
    expect(detect(samples)).toBeNull()
    for (const midi of [27, 48, 58, 60, 79, 94, 107]) {
      const hz = 440 * 2 ** ((midi - 69) / 12)
      for (let i = 0; i < samples.length; i++) {
        samples[i] = .2 * Math.sin(2 * Math.PI * hz * i / rate)
      }
      expect(rules.matches(detect(samples), midi, 0, false)).toBe(true)
    }
  })
})

function parseNotes(names: string): WrittenNote[] {
  return names.split(' ').map(name => {
    const note = rules.parseNote(name)
    if (!note) throw new Error(name)
    return note
  })
}

describe('楽器別の記譜音域', () => {
  const chromatic = parseNotes('C4 C#4 D4 D#4 E4 F4 F#4 G4 G#4 A4 A#4 B4')

  it('22楽器のID、音部記号、実音への移調が既存の楽器設定と一致する', () => {
    const source = readFileSync('src/utils/notationInstrument.ts', 'utf8')
    const presets = /id:\s*'(\w+)',\s*clef:\s*'(\w+)',\s*transposition:\s*(-?\d+),\s*octaveOffset:\s*(-?\d+)/g
    const expected = Array.from(source.matchAll(presets), match => [
      match[1], match[2], Number(match[3]) + Number(match[4]) * 12,
    ])
    expect(expected).toHaveLength(22)
    expect(rules.instruments.map(item => [item.id, item.clef, item.transpose])).toEqual(expected)
  })

  it.each(rules.instruments)('$id の最低音から最高音まで各半音を一度ずつ出題する', instrument => {
    const all = rules.targets(instrument, 'mixed', chromatic)
    const expected = Array.from({ length: instrument.high - instrument.low + 1 }, (_, i) => instrument.low + i)
    expect(all.map(note => note.midi)).toEqual(expected)
    const white = rules.targets(instrument, 'white', chromatic)
    const black = rules.targets(instrument, 'black', chromatic)
    expect(white).toEqual(all.filter(note => !note.accidental))
    expect(black).toEqual(all.filter(note => note.accidental))
    expect(all).toEqual(all.map(note => rules.parseNote(note.label)))
    const octave = instrument.clef !== 'bass' ? 4 : instrument.id === 'tuba' ? 2 : 3
    const demo = rules.targets(instrument, 'demo')
    expect(demo.map(note => note.label)).toEqual(['C', 'D', 'E', 'F', 'G'].map(name => name + octave))
    expect(demo.every(note => note.midi >= instrument.low && note.midi <= instrument.high)).toBe(true)
  })

  it.each(['clarinet_bb', 'trumpet_bb', 'tenor_sax'])('%s の臨時記号なしは実音B♭メジャーになる', id => {
    const preset = rules.instruments.find(item => item.id === id)
    if (!preset) throw new Error(id)
    const notes = rules.targets(preset, 'white', chromatic)
    const sounding = new Set(notes.map(n => (n.midi + preset.transpose) % 12))
    expect(sounding).toEqual(new Set([10, 0, 2, 3, 5, 7, 9]))
  })

  it('コンサートキーはC4〜G5。異名同音を重複させず入力の表記を維持する', () => {
    const notes = parseNotes('C3 Db4 C#5 G6 G#6')
    expect(rules.targets('concert_melody', 'mixed', notes)).toEqual(parseNotes('C4 Db4 G4 G#4 C5 Db5 G5'))
    expect(rules.targets('concert_melody', 'black', parseNotes('C4'))).toEqual([])
    expect(rules.targets('concert_melody', 'white', [])).toEqual([])
    expect(rules.targets('unknown', 'demo')).toEqual([])
  })

  it.each([
    ['trumpet_bb', 58], ['alto_sax', 51], ['tenor_sax', 46], ['baritone_sax', 39],
  ])('%s の記譜C4を実音MIDI %iで判定する', (id, sounding) => {
    const instrument = rules.instruments.find(item => item.id === id)
    if (!instrument) throw new Error(id)
    const [first] = rules.targets(instrument, 'demo')
    expect(first.midi).toBe(60)
    expect(rules.matches(sounding, first.midi, instrument.transpose, false)).toBe(true)
    expect(rules.matches(60, first.midi, instrument.transpose, false)).toBe(false)
  })
})
