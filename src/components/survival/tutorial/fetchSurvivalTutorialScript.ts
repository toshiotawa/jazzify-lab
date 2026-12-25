import { getSupabaseClient } from '@/platform/supabaseClient';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import { resolveLocalizedRecordField, type AppLocale, type LocalizedI18nMap } from '@/i18n/locales';
import { buildOnboardingV1Script } from './buildOnboardingV1Script';
import type { TutorialAudioTracksMap } from './TutorialAudioController';
import {
  isTutorialScriptPayload,
  type TutorialScriptPayload,
} from './tutorialScriptTypes';
import {
  isSurvivalTutorialScriptPayloadV3,
  type SurvivalTutorialScriptPayloadV3,
} from './survivalTutorialV3ScriptTypes';
import { isSurvivalTutorialV4Manifest } from './v4/survivalTutorialV4Types';
import { survivalTutorialV4ManifestToV3Payload } from './v4/survivalTutorialV4ManifestToV3Payload';
import sampleV4ManifestJson from './v4/__fixtures__/sampleStageV4.manifest.json';

export interface SurvivalTutorialLegacyPayload {
  version: 1;
  audioTracks?: TutorialAudioTracksMap;
  builtinRunner?: string;
}

export type SurvivalTutorialScriptPayload =
  | TutorialScriptPayload
  | SurvivalTutorialLegacyPayload
  | SurvivalTutorialScriptPayloadV3;

export interface SurvivalTutorialScriptRow {
  id: string;
  title: string;
  title_en: string;
  i18n?: LocalizedI18nMap | null;
  script: SurvivalTutorialScriptPayload;
}

function buildTutorialScriptRow(
  data: { id: string; title: string; title_en: string; i18n?: unknown },
  script: SurvivalTutorialScriptPayload,
  locale?: AppLocale,
): SurvivalTutorialScriptRow {
  const i18n = parseLocalizedI18nMap(data.i18n);
  const title = locale
    ? resolveLocalizedRecordField({ title: data.title, title_en: data.title_en, i18n }, 'title', locale)
    : data.title;
  return {
    id: data.id,
    title,
    title_en: data.title_en,
    ...(i18n ? { i18n } : {}),
    script,
  };
}

const BUNDLED_ONBOARDING: SurvivalTutorialScriptRow = {
  id: 'onboarding-v1',
  title: 'サバイバルチュートリアル（II-V-I）',
  title_en: 'Survival Tutorial (II-V-I)',
  script: buildOnboardingV1Script(),
};

/** V4 ブリッジ動作確認用のバンドルサンプル(`#...?scriptId=survival-tutorial-v4-sample`)。 */
const BUNDLED_V4_SAMPLE_ID = 'survival-tutorial-v4-sample';

function buildBundledV4SampleRow(): SurvivalTutorialScriptRow | null {
  const parsed = parsePayload(sampleV4ManifestJson);
  if (!parsed) return null;
  return {
    id: BUNDLED_V4_SAMPLE_ID,
    title: 'サバイバルチュートリアル V4（サンプル）',
    title_en: 'Survival Tutorial V4 (sample)',
    script: parsed,
  };
}

function parseLegacyPayload(raw: Record<string, unknown>): SurvivalTutorialLegacyPayload | null {
  if (raw.version !== 1) return null;
  const audioTracks =
    raw.audioTracks && typeof raw.audioTracks === 'object'
      ? (raw.audioTracks as TutorialAudioTracksMap)
      : undefined;
  const builtinRunner =
    typeof raw.builtinRunner === 'string' ? raw.builtinRunner : undefined;
  return { version: 1, audioTracks, builtinRunner };
}

function parsePayload(raw: unknown): SurvivalTutorialScriptPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  // V4 manifest はブリッジ段階では V3 ペイロードへ変換して既存ランタイムで駆動する。
  if (isSurvivalTutorialV4Manifest(raw)) {
    return survivalTutorialV4ManifestToV3Payload(raw);
  }
  if (isSurvivalTutorialScriptPayloadV3(raw)) {
    return raw;
  }
  if (isTutorialScriptPayload(raw)) {
    return raw;
  }
  return parseLegacyPayload(o);
}

export function isInterpretedTutorialScript(
  script: SurvivalTutorialScriptPayload,
): script is TutorialScriptPayload {
  return isTutorialScriptPayload(script);
}

export function isSurvivalTutorialScriptV3(
  script: SurvivalTutorialScriptPayload,
): script is SurvivalTutorialScriptPayloadV3 {
  return isSurvivalTutorialScriptPayloadV3(script);
}

export async function fetchSurvivalTutorialScript(
  scriptId: string,
  locale?: AppLocale,
): Promise<SurvivalTutorialScriptRow> {
  if (scriptId === BUNDLED_V4_SAMPLE_ID) {
    const row = buildBundledV4SampleRow();
    if (row) return buildTutorialScriptRow(row, row.script, locale);
    throw new Error(`Invalid bundled v4 sample: ${scriptId}`);
  }

  if (scriptId === 'onboarding-v1') {
    try {
      const { data, error } = await getSupabaseClient()
        .from('survival_tutorial_scripts')
        .select('id, title, title_en, i18n, script')
        .eq('id', scriptId)
        .eq('is_active', true)
        .maybeSingle();
      if (!error && data) {
        const parsed = parsePayload(data.script);
        if (parsed) {
          return buildTutorialScriptRow(data, parsed, locale);
        }
      }
    } catch {
      /* fallback */
    }
    return buildTutorialScriptRow(BUNDLED_ONBOARDING, BUNDLED_ONBOARDING.script, locale);
  }

  const { data, error } = await getSupabaseClient()
    .from('survival_tutorial_scripts')
    .select('id, title, title_en, i18n, script')
    .eq('id', scriptId)
    .eq('is_active', true)
    .single();

  if (error || !data) {
    throw new Error(`Tutorial script not found: ${scriptId}`);
  }
  const parsed = parsePayload(data.script);
  if (!parsed) {
    throw new Error(`Invalid tutorial script payload: ${scriptId}`);
  }
  return buildTutorialScriptRow(data, parsed, locale);
}
