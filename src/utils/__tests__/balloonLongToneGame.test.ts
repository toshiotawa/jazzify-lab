import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// Exercise the actual standalone script without relying on a DOM or microphone.
interface Rules {
  parseNote(raw: string): { midi: number; label: string } | null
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
