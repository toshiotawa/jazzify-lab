import { describe, expect, it, vi } from 'vitest';
import type { ChordSymbolContainer, OpenSheetMusicDisplay } from 'opensheetmusicdisplay';

const mockState = vi.hoisted(() => ({
  transposeCalculator: undefined as undefined | {
    transposePitch: (
      pitch: { FundamentalNote: number; Accidental: number },
      keyInstruction: unknown,
      transposeHalftones: number,
    ) => { FundamentalNote: number; Accidental: number };
  },
  calculateChordText: vi.fn(
    (
      _container: unknown,
      _transposeHalftones: number,
      _keyInstruction: unknown,
    ) => 'OSMD_DEFAULT',
  ),
}));

vi.mock('opensheetmusicdisplay', () => {
  const noteNames = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  return {
    AccidentalEnum: {
      SHARP: 0,
      FLAT: 1,
      NONE: 2,
      NATURAL: 3,
      DOUBLESHARP: 4,
      DOUBLEFLAT: 5,
    },
    ChordSymbolEnum: {
      major: 0,
      none: 31,
    },
    Pitch: {
      getNoteEnumString: (note: number) => noteNames[note] ?? '',
    },
    MusicSheetCalculator: {
      get transposeCalculator() {
        return mockState.transposeCalculator;
      },
    },
    ChordSymbolContainer: {
      calculateChordText: mockState.calculateChordText,
    },
  };
});

import { ChordSymbolContainer as MockedChordSymbolContainer } from 'opensheetmusicdisplay';
import { installEarTrainingOsmdChordSymbolLabels } from '@/utils/earTrainingOsmdChordSymbols';

const wrapScoreXml = (partBody: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
  </part-list>
  <part id="P1">
    ${partBody}
  </part>
</score-partwise>`;

const makeContainer = (
  fundamentalNote: number,
  accidental = 2,
  chordKind = 0,
  bassPitch?: { FundamentalNote: number; Accidental: number },
): ChordSymbolContainer => ({
  RootPitch: { FundamentalNote: fundamentalNote, Accidental: accidental },
  ChordKind: chordKind,
  BassPitch: bassPitch,
  getTextForAccidental: (acc: number) => {
    if (acc === 0) return '#';
    if (acc === 1) return 'b';
    if (acc === 4) return 'x';
    if (acc === 5) return 'bb';
    return '';
  },
} as ChordSymbolContainer);

const makeFakeOsmd = (
  sourceMeasures: Array<{
    VerticalSourceStaffEntryContainers: Array<{
      StaffEntries: Array<{ ChordContainers?: Array<ChordSymbolContainer | undefined> } | undefined>;
    }>;
  }>,
): OpenSheetMusicDisplay => ({
  Sheet: {
    Transpose: 0,
    SourceMeasures: sourceMeasures,
  },
} as OpenSheetMusicDisplay);

describe('installEarTrainingOsmdChordSymbolLabels', () => {
  it('kind の text 属性（M7, Δ7, ø7, 空文字, none）をそのまま描画する', () => {
    const xml = wrapScoreXml(`
      <measure number="1">
        <attributes><divisions>4</divisions></attributes>
        <harmony><root><root-step>C</root-step></root><kind text="M7">major-seventh</kind></harmony>
        <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note>
        <harmony><root><root-step>F</root-step></root><kind text="Δ7">major-seventh</kind></harmony>
        <note><pitch><step>F</step><octave>4</octave></pitch><duration>4</duration></note>
        <harmony><root><root-step>B</root-step></root><kind text="ø7">half-diminished</kind></harmony>
        <note><pitch><step>B</step><octave>4</octave></pitch><duration>4</duration></note>
        <harmony><root><root-step>C</root-step></root><kind text="">major</kind></harmony>
        <note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note>
      </measure>
      <measure number="2">
        <harmony><root><root-step>C</root-step></root><kind text="N.C.">none</kind></harmony>
        <note><rest/><duration>16</duration></note>
      </measure>
    `);

    const cM7 = makeContainer(0, 2, 0);
    const fDelta7 = makeContainer(3, 2, 0);
    const bHalfDim = makeContainer(6, 2, 0);
    const cMajor = makeContainer(0, 2, 0);
    const nc = makeContainer(0, 2, 31);

    const fakeOsmd = makeFakeOsmd([
      {
        VerticalSourceStaffEntryContainers: [
          { StaffEntries: [{ ChordContainers: [cM7] }] },
          { StaffEntries: [{ ChordContainers: [fDelta7] }] },
          { StaffEntries: [{ ChordContainers: [bHalfDim] }] },
          { StaffEntries: [{ ChordContainers: [cMajor] }] },
        ],
      },
      {
        VerticalSourceStaffEntryContainers: [
          { StaffEntries: [{ ChordContainers: [nc] }] },
        ],
      },
    ]);

    installEarTrainingOsmdChordSymbolLabels(fakeOsmd, xml);

    expect(MockedChordSymbolContainer.calculateChordText(cM7, 0, {})).toBe('CM7');
    expect(MockedChordSymbolContainer.calculateChordText(fDelta7, 0, {})).toBe('FΔ7');
    expect(MockedChordSymbolContainer.calculateChordText(bHalfDim, 0, {})).toBe('Bø7');
    expect(MockedChordSymbolContainer.calculateChordText(cMajor, 0, {})).toBe('C');
    expect(MockedChordSymbolContainer.calculateChordText(nc, 0, {})).toBe('N.C.');
  });

  it('kind/@text に既に含まれる degree は重複させず、未反映の degree だけ補う', () => {
    const xml = wrapScoreXml(`
      <measure number="1">
        <attributes><divisions>4</divisions></attributes>
        <harmony>
          <root><root-step>C</root-step></root>
          <kind text="7(b9,#11)">dominant</kind>
          <degree><degree-value>9</degree-value><degree-alter>-1</degree-alter><degree-type>alter</degree-type></degree>
          <degree><degree-value>11</degree-value><degree-alter>1</degree-alter><degree-type>add</degree-type></degree>
        </harmony>
        <harmony>
          <root><root-step>C</root-step></root>
          <kind text="7">dominant</kind>
          <degree><degree-value>9</degree-value><degree-alter>-1</degree-alter><degree-type>add</degree-type></degree>
          <degree><degree-value>3</degree-value><degree-alter>0</degree-alter><degree-type>subtract</degree-type></degree>
        </harmony>
        <harmony>
          <root><root-step>G</root-step></root>
          <kind>dominant</kind>
        </harmony>
      </measure>
    `);

    const c7Already = makeContainer(0, 2, 0);
    const c7Missing = makeContainer(0, 2, 0);
    const g7Default = makeContainer(4, 2, 0);

    const fakeOsmd = makeFakeOsmd([
      {
        VerticalSourceStaffEntryContainers: [
          { StaffEntries: [{ ChordContainers: [c7Already, c7Missing, g7Default] }] },
        ],
      },
    ]);

    installEarTrainingOsmdChordSymbolLabels(fakeOsmd, xml);

    expect(MockedChordSymbolContainer.calculateChordText(c7Already, 0, {})).toBe('C7(b9,#11)');
    expect(MockedChordSymbolContainer.calculateChordText(c7Missing, 0, {})).toBe('C7(b9,omit 3)');
    expect(MockedChordSymbolContainer.calculateChordText(g7Default, 0, {})).toBe('OSMD_DEFAULT');
  });

  it('backup 後の harmony を beat 昇順に並べ替え、staff ごとに分離する', () => {
    const xml = wrapScoreXml(`
      <measure number="1">
        <attributes><divisions>4</divisions><staves>2</staves></attributes>
        <harmony><root><root-step>C</root-step></root><kind text="M7">major-seventh</kind><staff>1</staff></harmony>
        <note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration><staff>1</staff></note>
        <harmony><root><root-step>G</root-step></root><kind text="7">dominant</kind><staff>1</staff></harmony>
        <note><pitch><step>G</step><octave>5</octave></pitch><duration>8</duration><staff>1</staff></note>
        <backup><duration>16</duration></backup>
        <note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration><staff>1</staff></note>
        <harmony><root><root-step>D</root-step></root><kind text="-7">minor-seventh</kind><staff>1</staff></harmony>
        <note><pitch><step>D</step><octave>3</octave></pitch><duration>4</duration><staff>2</staff></note>
        <harmony><root><root-step>A</root-step></root><kind text="m7b5">half-diminished</kind><staff>2</staff></harmony>
      </measure>
    `);

    const beat0Staff0 = makeContainer(0, 2, 0);
    const beat1Staff0 = makeContainer(1, 2, 0);
    const beat2Staff0 = makeContainer(4, 2, 0);
    const beat2Staff1 = makeContainer(5, 2, 0);

    const fakeOsmd = makeFakeOsmd([
      {
        VerticalSourceStaffEntryContainers: [
          { StaffEntries: [{ ChordContainers: [beat0Staff0] }, undefined] },
          { StaffEntries: [{ ChordContainers: [beat1Staff0] }, undefined] },
          { StaffEntries: [{ ChordContainers: [beat2Staff0] }, { ChordContainers: [beat2Staff1] }] },
        ],
      },
    ]);

    installEarTrainingOsmdChordSymbolLabels(fakeOsmd, xml);

    expect(MockedChordSymbolContainer.calculateChordText(beat0Staff0, 0, {})).toBe('CM7');
    expect(MockedChordSymbolContainer.calculateChordText(beat1Staff0, 0, {})).toBe('D-7');
    expect(MockedChordSymbolContainer.calculateChordText(beat2Staff0, 0, {})).toBe('G7');
    expect(MockedChordSymbolContainer.calculateChordText(beat2Staff1, 0, {})).toBe('Am7b5');
  });

  it('ルート・ベースは移調結果を反映しつつサフィックスは MusicXML のまま返す', () => {
    const xml = wrapScoreXml(`
      <measure number="1">
        <attributes><divisions>4</divisions></attributes>
        <harmony>
          <root><root-step>C</root-step><root-alter>-1</root-alter></root>
          <kind text="Δ7">major-seventh</kind>
          <bass><bass-step>G</bass-step></bass>
        </harmony>
      </measure>
    `);

    mockState.transposeCalculator = {
      transposePitch: (pitch) => ({
        FundamentalNote: (pitch.FundamentalNote + 1) % 7,
        Accidental: pitch.Accidental,
      }),
    };
    const container = makeContainer(0, 1, 0, { FundamentalNote: 4, Accidental: 2 });
    const fakeOsmd = makeFakeOsmd([
      {
        VerticalSourceStaffEntryContainers: [
          { StaffEntries: [{ ChordContainers: [container] }] },
        ],
      },
    ]);

    installEarTrainingOsmdChordSymbolLabels(fakeOsmd, xml);
    expect(MockedChordSymbolContainer.calculateChordText(container, 2, {})).toBe('DbΔ7/A');
    mockState.transposeCalculator = undefined;
  });

  it('未登録コンテナは OSMD デフォルトに委譲する', () => {
    const unrelatedContainer = makeContainer(2, 2, 0);
    expect(MockedChordSymbolContainer.calculateChordText(unrelatedContainer, 0, {})).toBe('OSMD_DEFAULT');
  });
});
