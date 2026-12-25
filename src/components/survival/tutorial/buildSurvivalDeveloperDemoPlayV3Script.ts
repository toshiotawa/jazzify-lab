import type {
  SurvivalTutorialScriptPayloadV3,
  SurvivalTutorialV3DemoChordEvent,
} from './survivalTutorialV3ScriptTypes';

const DRUMS160_URL =
  'https://jazzify-cdn.com/fantasy-bgm/survival-composite-phrases-drums160-loop.mp3';

const VOICING = {
  dm7: {
    name: 'Dm7',
    voicing: [53, 57, 60, 64] as const,
    voicingNames: ['F3', 'A3', 'C4', 'E4'] as const,
    voicing_staves: [2, 2, 2, 2] as const,
    keyFifths: 0,
  },
  g7: {
    name: 'G7',
    voicing: [53, 57, 59, 64] as const,
    voicingNames: ['F3', 'A3', 'B3', 'E4'] as const,
    voicing_staves: [2, 2, 2, 1] as const,
    keyFifths: 0,
  },
  cm7: {
    name: 'CM7',
    voicing: [52, 55, 59, 62] as const,
    voicingNames: ['E3', 'G3', 'B3', 'D4'] as const,
    voicing_staves: [2, 2, 2, 2] as const,
    keyFifths: 0,
  },
} as const;

const measureStartBeat = (measureNumber: number, beatsPerMeasure = 4): number =>
  (measureNumber - 1) * beatsPerMeasure;

const restMeasureEvent = (
  measureNumber: number,
  beatsPerMeasure = 4,
): SurvivalTutorialV3DemoChordEvent => ({
  startBeat: measureStartBeat(measureNumber, beatsPerMeasure),
  durationBeats: beatsPerMeasure,
  chordName: '',
  voicing: [],
  measureNumber,
  keyFifths: 0,
});

const C_MAJOR_PITCH_CLASSES = [0, 2, 4, 5, 7, 9, 11] as const;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const midiToNoteName = (midi: number): string => {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[pc]}${octave}`;
};

const nextCMajorScaleMidi = (midi: number): number => {
  const pc = ((midi % 12) + 12) % 12;
  const octaveBase = Math.floor(midi / 12) * 12;
  const idx = C_MAJOR_PITCH_CLASSES.findIndex((step) => step === pc);
  if (idx < 0) {
    return midi + 1;
  }
  if (idx === C_MAJOR_PITCH_CLASSES.length - 1) {
    return octaveBase + 12 + C_MAJOR_PITCH_CLASSES[0];
  }
  return octaveBase + C_MAJOR_PITCH_CLASSES[idx + 1];
};

const staffForMidi = (midi: number): 1 | 2 => (midi >= 60 ? 1 : 2);

const halfBeatSingleNotesInMeasures = (
  measureNumbers: readonly number[],
  startMidi: number,
  label: string,
  beatsPerMeasure = 4,
): readonly SurvivalTutorialV3DemoChordEvent[] => {
  const slotsPerMeasure = Math.floor(beatsPerMeasure / 0.5);
  const events: SurvivalTutorialV3DemoChordEvent[] = [];
  let midi = startMidi;

  for (const measureNumber of measureNumbers) {
    const base = measureStartBeat(measureNumber, beatsPerMeasure);
    for (let slot = 0; slot < slotsPerMeasure; slot += 1) {
      const name = midiToNoteName(midi);
      events.push({
        startBeat: base + slot * 0.5,
        durationBeats: 0.5,
        chordName: slot === 0 ? label : '',
        voicing: [midi],
        voicingNames: [name],
        voicing_staves: [staffForMidi(midi)],
        measureNumber,
        keyFifths: 0,
      });
      midi = nextCMajorScaleMidi(midi);
    }
  }

  return events;
};

const chordDefToEvent = (
  def: (typeof VOICING)[keyof typeof VOICING],
  startBeat: number,
  durationBeats: number,
  measureNumber: number,
): SurvivalTutorialV3DemoChordEvent => ({
  startBeat,
  durationBeats,
  chordName: def.name,
  voicing: [...def.voicing],
  voicingNames: [...def.voicingNames],
  voicing_staves: [...def.voicing_staves],
  measureNumber,
  keyFifths: def.keyFifths,
});

/** 小節5〜8: 0.5拍刻みの C メジャー単音スケール上昇（鍵盤ハイライト検証用）。 */
export const DEMO_PLAY_HALF_BEAT_SCALE_START_MIDI = 60;

/** 160BPM デモプレイ検証台本（developer-demo-play-v3）。DB seed と整合。 */
export const buildSurvivalDeveloperDemoPlayV3Script = (): SurvivalTutorialScriptPayloadV3 => ({  version: 3,
  audioTracks: {
    drum_loop: { url: DRUMS160_URL, volume: 0.35 },
  },
  ui: {
    hidePlayerHpBar: true,
    hideSettingsButton: true,
    hideBackButton: true,
    hideMidiToggle: true,
    showExitButton: true,
    playerInvincible: true,
    disableEnemyAttacks: true,
    keyboardHintsDefault: true,
  },
  content: {},
  scenes: [
    {
      type: 'demo_play',
      bpm: 160,
      beatsPerMeasure: 4,
      keyFifths: 0,
      introLines: [
        {
          ja: 'デモプレイを見てみよう。',
          de: "Schauen wir uns ein Demo-Spiel an.",
          fr: "Regardons une démo.",
          ko: "데모 플레이를 봐 보자.",
          'zh-Hant': "來看看示範演奏吧。",
          it: "Guardiamo una demo.",
          es: "Veamos una partida de demostración.",
          en: 'Let us watch a demo play.',
          speaker: 'fai',
        },
        {
          ja: 'BGMに合わせて和音が進む。お前は見るだけじゃ。',
          de: "Die Akkorde laufen zur BGM. Schau einfach zu.",
          fr: "Les accords suivent la musique. Contente-toi de regarder.",
          ko: "BGM에 맞춰 화음이 진행돼. 넌 보기만 하면 된다.",
          'zh-Hant': "和弦會跟著 BGM 前進，你只要看著就好。",
          it: "Gli accordi seguono la musica. Tu guarda e basta.",
          es: "Los acordes avanzan con la música. Tú solo mira.",
          en: 'Chords move with the BGM. You just watch.',
          speaker: 'jajii',
        },
      ],
      chords: [
        chordDefToEvent(VOICING.dm7, 0, 2, 1),
        chordDefToEvent(VOICING.g7, 4, 2, 2),
        chordDefToEvent(VOICING.cm7, 8, 2, 3),
        restMeasureEvent(4),
        ...halfBeatSingleNotesInMeasures([5, 6, 7, 8], DEMO_PLAY_HALF_BEAT_SCALE_START_MIDI, 'C maj'),
      ],
      lines: [
        {
          ja: 'Dm7、2拍。',
          de: "Dm7, zwei Schläge.",
          fr: "Dm7, deux temps.",
          ko: "Dm7, 2박.",
          'zh-Hant': "Dm7，兩拍。",
          it: "Dm7, due battiti.",
          es: "Dm7, dos tiempos.",
          en: 'Dm7, two beats.',
          speaker: 'fai',
          startBeat: 0,
          durationBeats: 2,
        },
        {
          ja: '3拍目はジャ爺の番じゃ。',
          de: "Schlag drei ist meine Zeile.",
          fr: "Le troisième temps est à moi.",
          ko: "3박째는 자지이 차례야.",
          'zh-Hant': "第 3 拍換賈爺上場。",
          it: "Il terzo battito tocca a me.",
          es: "El tercer tiempo me toca a mí.",
          en: 'Third beat is my line.',
          speaker: 'jajii',
          startBeat: 2,
          durationBeats: 2,
        },
        {
          ja: 'G7、2拍。',
          de: "G7, zwei Schläge.",
          fr: "G7, deux temps.",
          ko: "G7, 2박.",
          'zh-Hant': "G7，兩拍。",
          it: "G7, due battiti.",
          es: "G7, dos tiempos.",
          en: 'G7, two beats.',
          speaker: 'fai',
          startBeat: 4,
          durationBeats: 2,
        },
        {
          ja: '続けて見せてやる。',
          de: "Schau weiter zu.",
          fr: "Continue de regarder.",
          ko: "계속 보여 주마.",
          'zh-Hant': "繼續看好了。",
          it: "Continua a guardare.",
          es: "Sigue mirando.",
          en: 'Keep watching.',
          speaker: 'jajii',
          startBeat: 6,
          durationBeats: 2,
        },
        {
          ja: 'CM7、2拍。',
          de: "CM7, zwei Schläge.",
          fr: "CM7, deux temps.",
          ko: "CM7, 2박.",
          'zh-Hant': "CM7，兩拍。",
          it: "CM7, due battiti.",
          es: "CM7, dos tiempos.",
          en: 'CM7, two beats.',
          speaker: 'fai',
          startBeat: 8,
          durationBeats: 2,
        },
        {
          ja: 'ここから速くなるぞ。',
          de: "Ab hier wird es schneller.",
          fr: "Ça s'accélère ici.",
          ko: "여기서부터 빨라진다.",
          'zh-Hant': "從這裡開始變快囉。",
          it: "Da qui diventa più veloce.",
          es: "Aquí se acelera.",
          en: 'It speeds up here.',
          speaker: 'jajii',
          startBeat: 10,
          durationBeats: 2,
        },
        {
          ja: 'ここは休符。何も弾かんぞ。',
          de: "Hier ist eine Pause. Nichts spielen.",
          fr: "Ici c'est un silence. Ne joue rien.",
          ko: "여기는 쉼표. 아무것도 치지 마.",
          'zh-Hant': "這裡是休止符，不要彈任何音。",
          it: "Questa è una pausa. Non suonare nulla.",
          es: "Aquí hay un silencio. No toques nada.",
          en: 'This is a rest. Play nothing.',
          speaker: 'jajii',
          startBeat: 12,
          durationBeats: 4,
        },
        {
          ja: '単音、0.5拍刻み。ドから上昇じゃ。',
          de: "Einzeltöne in halben Schlägen. Aufwärts ab C.",
          fr: "Notes simples par demi-temps. En montant depuis Do.",
          ko: "단음, 0.5박 간격. 도부터 올라간다.",
          'zh-Hant': "單音，每 0.5 拍一步，從 C 往上。",
          it: "Note singole a mezzi battiti. Si sale da Do.",
          es: "Notas sueltas por medios tiempos. Subiendo desde Do.",
          en: 'Single notes, half-beat steps. Ascending from C.',
          speaker: 'fai',
          startBeat: 16,
          durationBeats: 2,
        },
        {
          ja: '鍵盤のハイライトを見ろ。',
          de: "Achte auf die Tasten-Highlights.",
          fr: "Regarde les touches surlignées.",
          ko: "건반 하이라이트를 봐라.",
          'zh-Hant': "注意看琴鍵的高亮提示。",
          it: "Guarda i tasti evidenziati.",
          es: "Mira las teclas resaltadas.",
          en: 'Watch the keyboard highlights.',
          speaker: 'jajii',
          startBeat: 18,
          durationBeats: 2,
        },
        {
          ja: 'スケールは続く。',
          de: "Die Tonleiter geht weiter.",
          fr: "La gamme continue.",
          ko: "스케일은 계속돼.",
          'zh-Hant': "音階繼續前進。",
          it: "La scala continua.",
          es: "La escala sigue.",
          en: 'The scale keeps going.',
          speaker: 'fai',
          startBeat: 20,
          durationBeats: 2,
        },
        {
          ja: 'まだまだ続く。',
          de: "Es geht noch weiter.",
          fr: "Ça continue encore.",
          ko: "아직 더 이어진다.",
          'zh-Hant': "還會繼續喔。",
          it: "Continua ancora.",
          es: "Todavía sigue.",
          en: 'Still going.',
          speaker: 'jajii',
          startBeat: 22,
          durationBeats: 2,
        },
        {
          ja: '上に上がっていくぞ。',
          de: "Es geht höher hinauf.",
          fr: "Ça monte plus haut.",
          ko: "위로 올라간다.",
          'zh-Hant': "繼續往高音走。",
          it: "Si sale sempre più in alto.",
          es: "Subiendo más alto.",
          en: 'Climbing higher.',
          speaker: 'fai',
          startBeat: 24,
          durationBeats: 2,
        },
        {
          ja: '集中して見るんじゃ。',
          de: "Schau konzentriert zu.",
          fr: "Regarde attentivement.",
          ko: "집중해서 보아라.",
          'zh-Hant': "專心看好喔。",
          it: "Guarda con attenzione.",
          es: "Mira con atención.",
          en: 'Watch closely.',
          speaker: 'jajii',
          startBeat: 26,
          durationBeats: 2,
        },
        {
          ja: '最後の音だ。',
          de: "Der letzte Ton.",
          fr: "La dernière note.",
          ko: "마지막 음이야.",
          'zh-Hant': "最後一個音了。",
          it: "L'ultima nota.",
          es: "La última nota.",
          en: 'The final note.',
          speaker: 'fai',
          startBeat: 28,
          durationBeats: 2,
        },
        {
          ja: 'デモはここまでじゃ。',
          de: "Die Demo endet hier.",
          fr: "La démo s'arrête ici.",
          ko: "데모는 여기까지다.",
          'zh-Hant': "示範到這裡結束。",
          it: "La demo finisce qui.",
          es: "La demo termina aquí.",
          en: 'Demo ends here.',
          speaker: 'jajii',
          startBeat: 30,
          durationBeats: 2,
        },
      ],
    },
    { type: 'finish' },
  ],
  finish: { showCta: true },
});
