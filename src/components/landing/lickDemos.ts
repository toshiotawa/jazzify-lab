export interface LickDemo {
  readonly category: string;
  readonly bpm: number;
  readonly keyLabel: string;
  readonly measures: number;
  readonly beatsPerMeasure: number;
  readonly swing: boolean;
  readonly audioUrl: string;
  readonly xmlUrl: string;
}

const BEATS_PER_MEASURE = 4;

const demo = (
  category: string,
  bpm: number,
  keyLabel: string,
  measures: number,
  audioUrl: string,
  xmlUrl: string,
): LickDemo => ({
  category,
  bpm,
  keyLabel,
  measures,
  beatsPerMeasure: BEATS_PER_MEASURE,
  swing: true,
  audioUrl,
  xmlUrl,
});

/** LP のカテゴリ名と、試聴用の音源・譜面。II-V (H/W Dim) は音源がないので含めない。 */
const LICK_DEMOS: readonly LickDemo[] = [
  demo('Major 7th', 120, 'E', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/05-major-7th/p01_k09_e_2c2r_bpm120-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/05-major-7th/p01_k09_e_osmd.musicxml'),
  demo('II-V-I', 120, 'F', 6, 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/01-ii-v-i/p01_k08_f_3c3r_bpm120-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/01-ii-v-i/p01_k08_f_osmd.musicxml'),
  demo('Tonic Major', 240, 'G', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/240bpm/02-tonic-major/p01_k06_g_2c2r_bpm240-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/240bpm/02-tonic-major/p01_k06_g_osmd.musicxml'),
  demo('Minor II-V-I', 120, 'G', 6, 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/03-minor-ii-v-i/p01_k06_g_3c3r_bpm120-v12-b5fix.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/03-minor-ii-v-i/p01_k06_g_osmd.musicxml'),
  demo('Minor 7th (Dorian)', 160, 'D', 4, 'https://jazzify-cdn.com/sozai/defense-160bpm/04-minor-7th-dorian/p01_k11_d_2c2r_bpm160-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/160bpm/04-minor-7th-dorian/p01_k11_d_osmd.musicxml'),
  demo('Im6', 120, 'E', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/06-im6/p01_k09_e_2c2r_bpm120-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/06-im6/p01_k09_e_osmd.musicxml'),
  demo('m7(b5)', 160, 'Ab', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/160bpm/07-m7b5/p01_k05_ab_2c2r_bpm160-v12-backingfix.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/160bpm/07-m7b5/p01_k05_ab_osmd.musicxml'),
  demo('V7(alt)', 240, 'A', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/240bpm/08-v7-alt/p01_k04_a_2c2r_bpm240-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/240bpm/08-v7-alt/p01_k04_a_osmd.musicxml'),
  demo('V7(mixo)', 120, 'E', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/09-v7-mixo/p01_k09_e_2c2r_bpm120-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/09-v7-mixo/p01_k09_e_osmd.musicxml'),
  demo('7(H/W Dim)', 200, 'Ab', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/200bpm/10-7-hw-dim/p01_k05_ab_2c2r_bpm200-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/200bpm/10-7-hw-dim/p01_k05_ab_osmd.musicxml'),
  demo('Short II-V-I', 160, 'Db', 4, 'https://jazzify-cdn.com/sozai/defense-160bpm/11-short-251/p01_k06_db_2c2r_bpm160-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/160bpm/11-short-251/p01_k12_db_osmd.musicxml'),
  demo('IV - IVm - I', 160, 'Eb', 6, 'https://jazzify-cdn.com/sozai/defense-160bpm/12-iv-ivm-i/p01_k04_eb_3c3r_bpm160-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/160bpm/12-iv-ivm-i/p01_k10_eb_osmd.musicxml'),
  demo('1625 (4 bars)', 200, 'Ab', 8, 'https://jazzify-cdn.com/sozai/defense-osmd/200bpm/14-1625-4bar/p01_k05_ab_4c4r_bpm200-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/200bpm/14-1625-4bar/p01_k05_ab_osmd.musicxml'),
  demo('2536 (4 bars)', 160, 'G', 8, 'https://jazzify-cdn.com/sozai/defense-160bpm/15-2536-4bar/p01_k12_g_4c4r_bpm160-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/160bpm/15-2536-4bar/p01_k06_g_osmd.musicxml'),
  demo('V7 to major (2 beats)', 160, 'A', 4, 'https://jazzify-cdn.com/sozai/defense-160bpm/16-dom-2beat-maj/p01_k10_a_2c2r_bpm160-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/160bpm/16-dom-2beat-maj/p01_k04_a_osmd_v2.musicxml'),
  demo('V7 to minor (2 beats)', 240, 'Gb', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/240bpm/17-dom-2beat-min/p01_k07_gb_2c2r_bpm240-v12-b5fix.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/240bpm/17-dom-2beat-min/p01_k07_gb_osmd_v2.musicxml'),
  demo('V7 to major (1 bar)', 200, 'Eb', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/200bpm/18-dom-1bar-maj/p01_k10_eb_2c2r_bpm200-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/200bpm/18-dom-1bar-maj/p01_k10_eb_osmd.musicxml'),
  demo('V7 to minor (1 bar)', 120, 'Ab', 4, 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/19-dom-1bar-min/p01_k05_ab_2c2r_bpm120-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/19-dom-1bar-min/p01_k05_ab_osmd.musicxml'),
  demo('2536 (H/W Dim, 4 bars)', 120, 'Gb', 8, 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/20-condim-2536/p01_k07_gb_4c4r_bpm120-v12.mp3', 'https://jazzify-cdn.com/sozai/defense-osmd/120bpm/20-condim-2536/p01_k07_gb_osmd.musicxml'),
];

const demoByCategory = new Map(LICK_DEMOS.map((entry) => [entry.category, entry]));

export const lickDemoForCategory = (category: string): LickDemo | undefined => demoByCategory.get(category);

export const lickDemoLoopDurationSec = (entry: Pick<LickDemo, 'bpm' | 'measures' | 'beatsPerMeasure'>): number => (
  (Math.max(1, entry.measures) * Math.max(1, entry.beatsPerMeasure) * 60) / Math.max(1, entry.bpm)
);

const LICK_DEMO_LANDSCAPE_MAX_PORTRAIT_WIDTH = 767;
const LICK_DEMO_BATTLE_MIN_HEIGHT = 480;

interface LickDemoLandscapeLayout {
  readonly rotate: boolean;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly scale: number;
}

/** スマホ縦持ちのとき、デモを横画面レイアウトへ回す。 */
const shouldRotateLickDemoToLandscape = (viewportWidth: number, viewportHeight: number): boolean => (
  viewportWidth > 0
  && viewportHeight > viewportWidth
  && viewportWidth <= LICK_DEMO_LANDSCAPE_MAX_PORTRAIT_WIDTH
);

/** 縦持ちスマホでは横画面サイズの舞台を回し、戦闘キャンバスの最低高さを確保する。 */
export const lickDemoLandscapeLayout = (
  viewportWidth: number,
  viewportHeight: number,
  headerHeight: number,
): LickDemoLandscapeLayout => {
  const rotate = shouldRotateLickDemoToLandscape(viewportWidth, viewportHeight);
  const visualWidth = rotate ? viewportHeight : viewportWidth;
  const visualHeight = rotate ? viewportWidth : viewportHeight;
  const minLayoutHeight = LICK_DEMO_BATTLE_MIN_HEIGHT + Math.max(0, headerHeight);
  if (!rotate && visualHeight >= minLayoutHeight) {
    return {
      rotate: false,
      widthPx: viewportWidth,
      heightPx: viewportHeight,
      scale: 1,
    };
  }
  const layoutHeight = Math.max(visualHeight, minLayoutHeight);
  const scale = visualHeight / layoutHeight;
  return {
    rotate,
    widthPx: visualWidth / scale,
    heightPx: layoutHeight,
    scale,
  };
};
