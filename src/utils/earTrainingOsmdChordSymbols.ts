import {
  AccidentalEnum,
  ChordSymbolContainer,
  ChordSymbolEnum,
  MusicSheetCalculator,
  Pitch,
  type OpenSheetMusicDisplay,
  type SourceMeasure,
} from 'opensheetmusicdisplay';

/** MusicXML `<harmony>` から抽出したコード表記のオーバーライド情報。 */
interface HarmonyXmlTextOverride {
  /** `kind` の `text` 属性（未指定時は `undefined` で OSMD デフォルトに委譲）。 */
  kindText?: string;
  /** `kind/@text` に未反映の `<degree>` を括弧付きで補ったサフィックス。 */
  suffix?: string;
  /** `kind` 要素値が `none` かどうか（N.C. 等の判定用）。 */
  isNoneKind: boolean;
}

interface PositionedHarmonyOverride {
  globalStaffIndex: number;
  beat: number;
  order: number;
  override: HarmonyXmlTextOverride | null;
}

type CalculateChordTextFn = typeof ChordSymbolContainer.calculateChordText;

const TICK_COMPARE_EPSILON = 1e-6;

const chordSymbolOverrideMap = new WeakMap<object, HarmonyXmlTextOverride>();
let originalCalculateChordText: CalculateChordTextFn | null = null;

const getDirectChild = (parent: Element, localName: string): Element | null => {
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (child && child.localName === localName) {
      return child;
    }
  }
  return null;
};

const getDirectChildren = (parent: Element, localName: string): Element[] => {
  const result: Element[] = [];
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (child && child.localName === localName) {
      result.push(child);
    }
  }
  return result;
};

const getDirectChildText = (parent: Element, localName: string): string | null => {
  const child = getDirectChild(parent, localName);
  return child?.textContent?.trim() ?? null;
};

const parsePositiveInt = (raw: string | null | undefined, fallback: number): number => {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseFiniteNumber = (raw: string | null | undefined, fallback: number): number => {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const degreeAlterToAscii = (alter: number): string => {
  if (alter === -2) {
    return 'bb';
  }
  if (alter === -1) {
    return 'b';
  }
  if (alter === 1) {
    return '#';
  }
  if (alter === 2) {
    return 'x';
  }
  if (alter < -2) {
    return 'b'.repeat(Math.abs(alter));
  }
  if (alter > 2) {
    return '#'.repeat(alter);
  }
  return '';
};

const normalizeAccidentalText = (text: string): string => (
  text
    .replace(/♭/g, 'b')
    .replace(/♯/g, '#')
    .replace(/𝄫/g, 'bb')
    .replace(/𝄪/g, 'x')
    .replace(/\s+/g, '')
    .toLowerCase()
);

const isDegreeAlreadyInKindText = (
  normalizedKindText: string,
  degreeType: string,
  alterText: string,
  valueText: string,
): boolean => {
  if (!normalizedKindText) {
    return false;
  }
  if (degreeType === 'subtract') {
    const token = `omit${valueText}`;
    const noToken = `no${valueText}`;
    return normalizedKindText.includes(token) || normalizedKindText.includes(noToken);
  }
  const token = `${alterText}${valueText}`.toLowerCase();
  if (!token) {
    return false;
  }
  let searchFrom = 0;
  while (searchFrom < normalizedKindText.length) {
    const idx = normalizedKindText.indexOf(token, searchFrom);
    if (idx < 0) {
      return false;
    }
    const prev = idx > 0 ? normalizedKindText[idx - 1] ?? '' : '';
    const next = idx + token.length < normalizedKindText.length
      ? normalizedKindText[idx + token.length] ?? ''
      : '';
    const prevIsAccidentalCollision = alterText === '' && (prev === 'b' || prev === '#');
    const nextIsDigit = next >= '0' && next <= '9';
    if (!prevIsAccidentalCollision && !nextIsDigit) {
      return true;
    }
    searchFrom = idx + 1;
  }
  return false;
};

const buildHarmonyOverrideFromElement = (harmonyEl: Element): HarmonyXmlTextOverride | null => {
  const kindEl = getDirectChild(harmonyEl, 'kind');
  if (!kindEl) {
    return null;
  }
  const kindValue = (kindEl.textContent ?? '').trim().toLowerCase();
  const isNoneKind = kindValue === 'none';
  if (!kindEl.hasAttribute('text')) {
    return null;
  }
  const kindText = (kindEl.getAttribute('text') ?? '').trim();
  if (isNoneKind) {
    return {
      kindText,
      suffix: kindText,
      isNoneKind: true,
    };
  }

  const normalizedKindText = normalizeAccidentalText(kindText);
  const degreeElements = getDirectChildren(harmonyEl, 'degree');
  const missingDegreeParts: string[] = [];

  for (const degreeEl of degreeElements) {
    const valueText = getDirectChildText(degreeEl, 'degree-value');
    if (!valueText) {
      continue;
    }
    const alter = Math.round(parseFiniteNumber(getDirectChildText(degreeEl, 'degree-alter'), 0));
    const degreeTypeEl = getDirectChild(degreeEl, 'degree-type');
    const degreeType = (degreeTypeEl?.textContent ?? '').trim().toLowerCase();
    const degreeTypeTextAttr = degreeTypeEl?.hasAttribute('text')
      ? (degreeTypeEl.getAttribute('text') ?? '').trim()
      : null;
    const alterText = degreeAlterToAscii(alter);

    if (isDegreeAlreadyInKindText(normalizedKindText, degreeType, alterText, valueText)) {
      continue;
    }

    if (degreeTypeTextAttr !== null && degreeTypeTextAttr.length > 0) {
      missingDegreeParts.push(`${degreeTypeTextAttr}${alterText}${valueText}`);
    } else if (degreeType === 'subtract') {
      missingDegreeParts.push(`omit ${alterText}${valueText}`);
    } else {
      missingDegreeParts.push(`${alterText}${valueText}`);
    }
  }

  const suffix = missingDegreeParts.length > 0
    ? `${kindText}(${missingDegreeParts.join(',')})`
    : kindText;

  return {
    kindText,
    suffix,
    isNoneKind: false,
  };
};

/**
 * MusicXML 内の `<harmony>` から小節・staff ごとの表記オーバーライド一覧を抽出する。
 * 返却値は `measureIndex -> globalStaffIndex -> (beat昇順, 出現順)` の配列。
 */
const extractHarmonyXmlTextOverrides = (
  xmlText: string,
): Map<number, Map<number, Array<HarmonyXmlTextOverride | null>>> => {
  const result = new Map<number, Map<number, Array<HarmonyXmlTextOverride | null>>>();
  if (typeof DOMParser === 'undefined' || !xmlText.trim()) {
    return result;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    return result;
  }

  const parts = getDirectChildren(doc.documentElement, 'part');
  let partStaffOffset = 0;

  for (const part of parts) {
    const measures = getDirectChildren(part, 'measure');
    let divisions = 1;
    let partStaves = 1;

    for (let measureIndex = 0; measureIndex < measures.length; measureIndex += 1) {
      const measure = measures[measureIndex];
      if (!measure) {
        continue;
      }
      let cursorBeat = 0;
      let order = 0;
      const entriesByStaff = new Map<number, PositionedHarmonyOverride[]>();

      for (let ci = 0; ci < measure.children.length; ci += 1) {
        const child = measure.children[ci];
        if (!child) {
          continue;
        }
        const tag = child.localName;
        if (tag === 'attributes') {
          const divisionsRaw = getDirectChildText(child, 'divisions');
          if (divisionsRaw) {
            divisions = parsePositiveInt(divisionsRaw, divisions);
          }
          const stavesRaw = getDirectChildText(child, 'staves');
          if (stavesRaw) {
            partStaves = parsePositiveInt(stavesRaw, partStaves);
          }
        } else if (tag === 'note') {
          const isGrace = getDirectChild(child, 'grace') !== null;
          const isChord = getDirectChild(child, 'chord') !== null;
          if (!isGrace && !isChord) {
            const duration = parseFiniteNumber(getDirectChildText(child, 'duration'), 0);
            cursorBeat += duration / Math.max(1, divisions);
          }
        } else if (tag === 'forward') {
          const duration = parseFiniteNumber(getDirectChildText(child, 'duration'), 0);
          cursorBeat += duration / Math.max(1, divisions);
        } else if (tag === 'backup') {
          const duration = parseFiniteNumber(getDirectChildText(child, 'duration'), 0);
          cursorBeat = Math.max(0, cursorBeat - duration / Math.max(1, divisions));
        } else if (tag === 'harmony') {
          const staff = parsePositiveInt(getDirectChildText(child, 'staff'), 1);
          const globalStaffIndex = partStaffOffset + (staff - 1);
          const list = entriesByStaff.get(globalStaffIndex) ?? [];
          list.push({
            globalStaffIndex,
            beat: cursorBeat,
            order,
            override: buildHarmonyOverrideFromElement(child),
          });
          order += 1;
          entriesByStaff.set(globalStaffIndex, list);
        }
      }

      if (entriesByStaff.size > 0) {
        const measureMap = result.get(measureIndex)
          ?? new Map<number, Array<HarmonyXmlTextOverride | null>>();
        for (const [globalStaffIndex, list] of entriesByStaff) {
          list.sort((left, right) => {
            const diff = left.beat - right.beat;
            if (Math.abs(diff) > TICK_COMPARE_EPSILON) {
              return diff;
            }
            return left.order - right.order;
          });
          measureMap.set(globalStaffIndex, list.map((item) => item.override));
        }
        result.set(measureIndex, measureMap);
      }
    }

    partStaffOffset += partStaves;
  }

  return result;
};

const formatPitchText = (
  pitch: Pitch,
  chordSymbolContainer: ChordSymbolContainer,
  transposeHalftones: number,
  keyInstruction: unknown,
): string => {
  const transposeCalculator = MusicSheetCalculator.transposeCalculator;
  const resolvedPitch = transposeCalculator
    ? transposeCalculator.transposePitch(pitch, keyInstruction, transposeHalftones)
    : pitch;
  let text = Pitch.getNoteEnumString(resolvedPitch.FundamentalNote);
  if (resolvedPitch.Accidental !== AccidentalEnum.NONE) {
    text += chordSymbolContainer.getTextForAccidental(resolvedPitch.Accidental);
  }
  return text;
};

/** オーバーライド情報からコードネーム文字列を組み立てる。 */
const formatOverriddenChordSymbolText = (
  chordSymbolContainer: ChordSymbolContainer,
  override: HarmonyXmlTextOverride,
  transposeHalftones: number,
  keyInstruction: unknown,
): string | null => {
  if (override.isNoneKind || chordSymbolContainer.ChordKind === ChordSymbolEnum.none) {
    return override.kindText ?? null;
  }
  if (override.kindText === undefined || override.suffix === undefined) {
    return null;
  }

  const rootText = formatPitchText(
    chordSymbolContainer.RootPitch,
    chordSymbolContainer,
    transposeHalftones,
    keyInstruction,
  );
  let text = `${rootText}${override.suffix}`;

  if (chordSymbolContainer.BassPitch) {
    const bassText = formatPitchText(
      chordSymbolContainer.BassPitch,
      chordSymbolContainer,
      transposeHalftones,
      keyInstruction,
    );
    text += `/${bassText}`;
  }

  return text;
};

const ensureCalculateChordTextPatched = (): void => {
  if (originalCalculateChordText !== null) {
    return;
  }
  const orig = ChordSymbolContainer.calculateChordText;
  originalCalculateChordText = orig;
  ChordSymbolContainer.calculateChordText = (
    chordSymbolContainer,
    transposeHalftones,
    keyInstruction,
  ) => {
    const override = chordSymbolOverrideMap.get(chordSymbolContainer);
    if (override) {
      const formatted = formatOverriddenChordSymbolText(
        chordSymbolContainer,
        override,
        transposeHalftones,
        keyInstruction,
      );
      if (formatted !== null) {
        return formatted;
      }
    }
    return orig(chordSymbolContainer, transposeHalftones, keyInstruction);
  };
};

const registerOverridesForSourceMeasure = (
  sourceMeasure: SourceMeasure,
  measureOverrides: Map<number, Array<HarmonyXmlTextOverride | null>>,
): void => {
  const containers = sourceMeasure.VerticalSourceStaffEntryContainers;
  if (!containers || containers.length === 0) {
    return;
  }

  for (const [globalStaffIndex, overrideList] of measureOverrides) {
    if (overrideList.length === 0) {
      continue;
    }
    let overrideIndex = 0;
    for (const container of containers) {
      const staffEntry = container?.StaffEntries?.[globalStaffIndex];
      const chordContainers = staffEntry?.ChordContainers;
      if (!chordContainers || chordContainers.length === 0) {
        continue;
      }
      for (const chordContainer of chordContainers) {
        if (overrideIndex >= overrideList.length) {
          break;
        }
        const override = overrideList[overrideIndex];
        overrideIndex += 1;
        if (chordContainer && override) {
          chordSymbolOverrideMap.set(chordContainer, override);
        }
      }
    }
  }
};

/**
 * `osmd.load(musicXmlText)` 後・`osmd.render()` 前に呼ぶ。
 * MusicXML の `<harmony>` にある `<kind text="...">`（および未反映の `<degree>`）をそのまま描画する。
 */
export const installEarTrainingOsmdChordSymbolLabels = (
  osmd: OpenSheetMusicDisplay,
  musicXmlText: string,
): void => {
  const sourceMeasures = osmd.Sheet?.SourceMeasures;
  if (!sourceMeasures || sourceMeasures.length === 0) {
    return;
  }
  const overridesByMeasure = extractHarmonyXmlTextOverrides(musicXmlText);
  if (overridesByMeasure.size === 0) {
    return;
  }
  ensureCalculateChordTextPatched();
  for (const [measureIndex, measureOverrides] of overridesByMeasure) {
    const sourceMeasure = sourceMeasures[measureIndex];
    if (sourceMeasure) {
      registerOverridesForSourceMeasure(sourceMeasure, measureOverrides);
    }
  }
};
