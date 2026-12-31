import type { Material, PhraseId } from './practice';

export async function loadMaterial(
  phrase: PhraseId,
  bpm: number,
  mode: 'preview' | 'practice',
  signal: AbortSignal,
  token?: string,
): Promise<Material | 'login' | 'locked'> {
  const query = new URLSearchParams({ phrase, bpm: String(bpm), mode });
  const paid = mode === 'practice' && phrase === '02';
  const response = await fetch(`/.netlify/functions/phraseLibrary?${query}`, {
    signal, cache: 'no-store',
    headers: paid && token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (paid && response.status === 401) return 'login';
  if (paid && response.status === 403) return 'locked';
  if (!response.ok) throw new Error('Unavailable');
  const result: Material = await response.json();
  const { stage, phrases } = result;
  if (stage.mode !== 'chord_osmd' || !stage.osmd_targets_from_score || stage.bpm !== bpm
    || !stage.slug.includes(`05-major-7th-p${phrase}`) || !(stage.loop_measures > 0)
    || phrases.length !== (mode === 'preview' ? 1 : 12)
    || phrases.some((item, index) => item.stage_id !== stage.id || item.order_index !== (mode === 'preview' ? 0 : index)
      || !item.music_xml_url || !item.audio_url || !(item.loop_duration_sec > 0))) {
    throw new Error('Invalid material');
  }
  return result;
}
