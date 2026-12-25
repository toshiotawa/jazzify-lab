import { getSupabaseClient } from '@/platform/supabaseClient';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import { resolveLocalizedRecordField, type AppLocale, type LocalizedI18nMap } from '@/i18n/locales';
import { buildEarTrainingDeveloperFullV1Script } from './buildEarTrainingDeveloperFullV1Script';
import {
  buildOsmdTimingAdjustmentV1Script,
  OSMD_TIMING_ADJUSTMENT_SCRIPT_ID,
} from './buildOsmdTimingAdjustmentV1Script';
import {
  isEarTrainingTutorialScriptPayload,
  type EarTrainingTutorialScriptPayload,
} from './earTrainingTutorialScriptTypes';

export interface EarTrainingTutorialScriptRow {
  id: string;
  title: string;
  title_en: string;
  i18n?: LocalizedI18nMap | null;
  script: EarTrainingTutorialScriptPayload;
}

function buildEarTrainingTutorialScriptRow(
  data: { id: string; title: string; title_en: string; i18n?: unknown },
  script: EarTrainingTutorialScriptPayload,
  locale?: AppLocale,
): EarTrainingTutorialScriptRow {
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

const BUNDLED_DEVELOPER_FULL: EarTrainingTutorialScriptRow = {
  id: 'developer-full-v1',
  title: '耳コピチュートリアル（全分岐テスト）',
  title_en: 'Ear training tutorial (full branch test)',
  script: buildEarTrainingDeveloperFullV1Script(),
};

const BUNDLED_OSMD_TIMING_ADJUSTMENT: EarTrainingTutorialScriptRow = {
  id: OSMD_TIMING_ADJUSTMENT_SCRIPT_ID,
  title: 'OSMDタイミング調整チュートリアル',
  title_en: 'OSMD Timing Adjustment Tutorial',
  script: buildOsmdTimingAdjustmentV1Script(),
};

function parsePayload(raw: unknown): EarTrainingTutorialScriptPayload | null {
  if (isEarTrainingTutorialScriptPayload(raw)) {
    return raw;
  }
  return null;
}

export async function fetchEarTrainingTutorialScript(
  scriptId: string,
  locale?: AppLocale,
): Promise<EarTrainingTutorialScriptRow> {
  if (scriptId === OSMD_TIMING_ADJUSTMENT_SCRIPT_ID) {
    try {
      const { data, error } = await getSupabaseClient()
        .from('ear_training_tutorial_scripts')
        .select('id, title, title_en, i18n, script')
        .eq('id', scriptId)
        .eq('is_active', true)
        .maybeSingle();
      if (!error && data) {
        const parsed = parsePayload(data.script);
        if (parsed) {
          return buildEarTrainingTutorialScriptRow(data, parsed, locale);
        }
      }
    } catch {
      /* fallback */
    }
    return buildEarTrainingTutorialScriptRow(
      BUNDLED_OSMD_TIMING_ADJUSTMENT,
      BUNDLED_OSMD_TIMING_ADJUSTMENT.script,
      locale,
    );
  }

  if (scriptId === 'developer-full-v1') {
    try {
      const { data, error } = await getSupabaseClient()
        .from('ear_training_tutorial_scripts')
        .select('id, title, title_en, i18n, script')
        .eq('id', scriptId)
        .eq('is_active', true)
        .maybeSingle();
      if (!error && data) {
        const parsed = parsePayload(data.script);
        if (parsed) {
          return buildEarTrainingTutorialScriptRow(data, parsed, locale);
        }
      }
    } catch {
      /* fallback */
    }
    return buildEarTrainingTutorialScriptRow(
      BUNDLED_DEVELOPER_FULL,
      BUNDLED_DEVELOPER_FULL.script,
      locale,
    );
  }

  const { data, error } = await getSupabaseClient()
    .from('ear_training_tutorial_scripts')
    .select('id, title, title_en, i18n, script')
    .eq('id', scriptId)
    .eq('is_active', true)
    .single();

  if (error || !data) {
    throw new Error(`Ear training tutorial script not found: ${scriptId}`);
  }
  const parsed = parsePayload(data.script);
  if (!parsed) {
    throw new Error(`Invalid ear training tutorial script: ${scriptId}`);
  }
  return buildEarTrainingTutorialScriptRow(data, parsed, locale);
}
