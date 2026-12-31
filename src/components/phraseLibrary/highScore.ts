import {
  accuracyPercent, isLibraryPhraseId, scoreRank,
  type Grade, type PhraseId, type ScoreRank,
} from './practice';

export interface LibraryHighScore {
  phraseId: PhraseId;
  correct: number;
  judged: number;
  percent: number;
  rank: ScoreRank;
}

const storageKey = (phraseId: PhraseId) => `phraseLibrary.highScore.${phraseId}`;

const isScoreRank = (value: string): value is ScoreRank =>
  value === 'S' || value === 'A' || value === 'B' || value === 'C' || value === 'D' || value === 'E';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function highScoreFromGrade(phraseId: PhraseId, grade: Grade): LibraryHighScore | null {
  const percent = accuracyPercent(grade);
  const rank = scoreRank(percent);
  if (percent == null || rank == null || grade.correct < 0 || grade.judged <= 0) return null;
  return { phraseId, correct: grade.correct, judged: grade.judged, percent, rank };
}

export function betterHighScore(
  current: LibraryHighScore | null,
  next: LibraryHighScore,
): LibraryHighScore {
  if (!current) return next;
  if (next.correct !== current.correct) return next.correct > current.correct ? next : current;
  return next.percent > current.percent ? next : current;
}

const parseStored = (phraseId: PhraseId, value: unknown): LibraryHighScore | null => {
  if (!isRecord(value)) return null;
  if (typeof value.correct !== 'number' || typeof value.judged !== 'number'
    || typeof value.percent !== 'number' || typeof value.rank !== 'string' || !isScoreRank(value.rank)) {
    return null;
  }
  return {
    phraseId,
    correct: value.correct,
    judged: value.judged,
    percent: value.percent,
    rank: value.rank,
  };
};

export function readLocalHighScore(phraseId: PhraseId): LibraryHighScore | null {
  try {
    const raw = localStorage.getItem(storageKey(phraseId));
    if (!raw) return null;
    return parseStored(phraseId, JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeLocalHighScore(score: LibraryHighScore): void {
  localStorage.setItem(storageKey(score.phraseId), JSON.stringify({
    correct: score.correct,
    judged: score.judged,
    percent: score.percent,
    rank: score.rank,
  }));
}

export function recordLocalHighScore(phraseId: PhraseId, grade: Grade): LibraryHighScore | null {
  const next = highScoreFromGrade(phraseId, grade);
  if (!next) return readLocalHighScore(phraseId);
  const best = betterHighScore(readLocalHighScore(phraseId), next);
  writeLocalHighScore(best);
  return best;
}

const parseRemote = (value: unknown): LibraryHighScore | null => {
  if (!isRecord(value) || typeof value.phrase_id !== 'string' || !isLibraryPhraseId(value.phrase_id)) return null;
  return parseStored(value.phrase_id, value);
};

export async function syncRemoteHighScores(): Promise<void> {
  const { getSupabaseClient } = await import('@/platform/supabaseClient');
  const { data, error } = await getSupabaseClient()
    .from('phrase_library_high_scores')
    .select('phrase_id, correct, judged, percent, rank');
  if (error || !Array.isArray(data)) return;
  for (const row of data) {
    const remote = parseRemote(row);
    if (!remote) continue;
    writeLocalHighScore(betterHighScore(readLocalHighScore(remote.phraseId), remote));
  }
}

export async function recordLibraryHighScore(
  phraseId: PhraseId,
  grade: Grade,
  signedIn: boolean,
): Promise<LibraryHighScore | null> {
  const best = recordLocalHighScore(phraseId, grade);
  if (!signedIn || !best) return best;
  const next = highScoreFromGrade(phraseId, grade);
  if (!next) return best;
  const { getSupabaseClient } = await import('@/platform/supabaseClient');
  await getSupabaseClient().rpc('rpc_upsert_phrase_library_high_score', {
    p_phrase_id: phraseId,
    p_correct: next.correct,
    p_judged: next.judged,
  });
  return best;
}

export function highScoreLabel(score: LibraryHighScore | null): { score: string; rank: string } {
  if (!score) return { score: '-', rank: '-' };
  return { score: String(score.correct), rank: score.rank };
}
