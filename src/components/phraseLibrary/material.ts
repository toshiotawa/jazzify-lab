import { isLibraryPhraseId, isPaidLibraryPhrase, libraryPhraseInfo, type Material, type PhraseId } from './practice';

export async function loadMaterial(
  phrase: PhraseId,
  bpm: number,
  mode: 'preview' | 'practice',
  signal: AbortSignal,
  token?: string,
): Promise<Material | 'login' | 'locked'> {
  const query = new URLSearchParams({ phrase, bpm: String(bpm), mode });
  const paid = mode === 'practice' && isPaidLibraryPhrase(phrase);
  const response = await fetch(`/.netlify/functions/phraseLibrary?${query}`, {
    signal, cache: 'no-store',
    headers: paid && token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (paid && response.status === 401) return 'login';
  if (paid && response.status === 403) return 'locked';
  if (!response.ok) throw new Error('Unavailable');
  const result: Material = await response.json();
  const { stage, phrases } = result;
  const info = libraryPhraseInfo(phrase);
  const slugOk = info.isAll
    ? stage.slug === 'phrase-library-all-v1-' + bpm + '-' + info.category
    : stage.slug.includes(info.category + '-p' + info.number);
  if (stage.mode !== 'chord_osmd' || !stage.osmd_targets_from_score || stage.bpm !== bpm
    || !slugOk || !(stage.loop_measures > 0)
    || (result.sectionMeasures !== undefined && !(result.sectionMeasures > 0))
    || phrases.length !== (mode === 'preview' ? 1 : 12)
    || phrases.some((item, index) => item.stage_id !== stage.id || item.order_index !== (mode === 'preview' ? 0 : index)
      || !item.music_xml_url || !item.audio_url || !(item.loop_duration_sec > 0))) {
    throw new Error('Invalid material');
  }
  return result;
}

export interface LibraryCategory {
  id: string;
  titles: Record<string, string>;
}

interface LibraryEntry {
  id: PhraseId;
  number: number;
}

export const categoryTitle = (category: LibraryCategory, locale: string) =>
  category.titles[locale] || category.titles.en || category.titles.ja || category.id;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export async function loadCategories(signal: AbortSignal): Promise<LibraryCategory[]> {
  const response = await fetch('/.netlify/functions/phraseLibrary?mode=catalog', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Unavailable');
  const data: unknown = await response.json();
  if (!isRecord(data) || !Array.isArray(data.categories)) throw new Error('Invalid catalog');
  return data.categories.map((item: unknown) => {
    if (!isRecord(item) || typeof item.id !== 'string' || !isRecord(item.titles)) throw new Error('Invalid catalog');
    const titles: Record<string, string> = {};
    for (const [key, value] of Object.entries(item.titles)) {
      if (typeof value === 'string') titles[key] = value;
    }
    return { id: item.id, titles };
  });
}

export async function loadCategory(category: string, signal: AbortSignal): Promise<LibraryEntry[]> {
  const query = new URLSearchParams({ mode: 'category', category, bpm: '160' });
  const response = await fetch('/.netlify/functions/phraseLibrary?' + query.toString(), {
    signal, cache: 'no-store',
  });
  if (!response.ok) throw new Error('Unavailable');
  const data: unknown = await response.json();
  if (!isRecord(data) || data.category !== category || !Array.isArray(data.phrases)) throw new Error('Invalid catalog');
  const entries: LibraryEntry[] = data.phrases.map((item: unknown) => {
    if (!isRecord(item) || typeof item.id !== 'string' || !isLibraryPhraseId(item.id)
      || libraryPhraseInfo(item.id).category !== category || typeof item.number !== 'number') {
      throw new Error('Invalid catalog');
    }
    return { id: item.id, number: item.number };
  });
  if (isRecord(data.all) && typeof data.all.id === 'string' && isLibraryPhraseId(data.all.id)
    && libraryPhraseInfo(data.all.id).category === category) {
    entries.push({ id: data.all.id, number: 0 });
  }
  return entries;
}
