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

// Scores without an owner keep the original key; signed-in scores are stored per account.
const userPrefix = (userId: string) => `phraseLibrary.highScore.user.${userId}.`;
const storageKey = (phraseId: PhraseId, userId: string | undefined) =>
  userId ? userPrefix(userId) + phraseId : `phraseLibrary.highScore.${phraseId}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function highScoreFromGrade(phraseId: PhraseId, grade: Grade): LibraryHighScore | null {
  if (!Number.isSafeInteger(grade.correct) || !Number.isSafeInteger(grade.judged)
    || grade.correct > grade.judged) return null;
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

const parseScore = (phraseId: PhraseId, value: unknown): LibraryHighScore | null => {
  if (!isRecord(value) || typeof value.correct !== 'number' || typeof value.judged !== 'number') return null;
  return highScoreFromGrade(phraseId, { correct: value.correct, judged: value.judged });
};

const listeners = new Set<() => void>();
export function subscribeHighScores(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function readEntry(phraseId: PhraseId, userId: string | undefined) {
  try {
    const raw = localStorage.getItem(storageKey(phraseId, userId));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    const score = parseScore(phraseId, value);
    // Older versions saved account scores without tracking upload success.
    return score && isRecord(value) ? { score, pending: !!userId && value.pending !== false } : null;
  } catch {
    return null;
  }
}

export function readLocalHighScore(phraseId: PhraseId, userId: string | undefined): LibraryHighScore | null {
  return readEntry(phraseId, userId)?.score ?? null;
}

function save(score: LibraryHighScore, userId: string | undefined, pending: boolean, changed: boolean) {
  try {
    localStorage.setItem(storageKey(score.phraseId, userId), JSON.stringify({ ...score, pending }));
  } catch {
    // Storage may be unavailable. Still allow an immediate upload.
    return;
  }
  if (changed) listeners.forEach(listener => listener());
}

export function recordLocalHighScore(
  phraseId: PhraseId,
  grade: Grade,
  userId: string | undefined,
): LibraryHighScore | null {
  const current = readLocalHighScore(phraseId, userId);
  const next = highScoreFromGrade(phraseId, grade);
  if (!next || betterHighScore(current, next) === current) return current;
  save(next, userId, !!userId, true);
  return next;
}

async function authenticatedClient(userId: string) {
  const { getSupabaseClient } = await import('@/platform/supabaseClient');
  const client = getSupabaseClient();
  const { data: { session }, error } = await client.auth.getSession();
  if (error || !session || session.user.id !== userId) return null;
  // Pin the request to this session even if the account switches before fetch.
  return { client, authorization: `Bearer ${session.access_token}` };
}

const uploads = new Map<string, { score: LibraryHighScore; task: Promise<void> }>();
const syncs = new Map<string, Promise<void>>();

async function send(userId: string, score: LibraryHighScore) {
  const auth = await authenticatedClient(userId);
  if (!auth) return;
  const { data, error } = await auth.client.rpc('rpc_upsert_phrase_library_high_score', {
    p_phrase_id: score.phraseId,
    p_correct: score.correct,
    p_judged: score.judged,
  }).setHeader('Authorization', auth.authorization);
  const row: unknown = Array.isArray(data) ? data[0] : null;
  if (error || !isRecord(row) || typeof row.best_correct !== 'number' || row.best_correct < score.correct) return;
  const current = readEntry(score.phraseId, userId);
  if (current?.pending && betterHighScore(score, current.score) === score) {
    save(score, userId, false, false);
  }
}

async function upload(userId: string, score: LibraryHighScore): Promise<void> {
  const key = storageKey(score.phraseId, userId);
  const current = readEntry(score.phraseId, userId);
  const best = current ? betterHighScore(current.score, score) : score;
  if (current && !current.pending && best === current.score) return;
  const active = uploads.get(key);
  if (active) {
    if (betterHighScore(active.score, best) === active.score) return active.task;
    await active.task;
    return upload(userId, best);
  }
  const task = send(userId, best).catch(() => undefined).finally(() => { uploads.delete(key); });
  uploads.set(key, { score: best, task });
  return task;
}

async function pull(userId: string) {
  const auth = await authenticatedClient(userId);
  if (!auth) return null;
  const { data, error } = await auth.client.from('phrase_library_high_scores')
    .select('phrase_id, correct, judged')
    .eq('user_id', userId)
    .setHeader('Authorization', auth.authorization);
  if (error || !Array.isArray(data)) return null;
  const confirmed = new Set<string>();
  for (const row of data) {
    if (!isRecord(row) || typeof row.phrase_id !== 'string' || !isLibraryPhraseId(row.phrase_id)) continue;
    const remote = parseScore(row.phrase_id, row);
    if (!remote) continue;
    const local = readEntry(remote.phraseId, userId);
    if (local && betterHighScore(remote, local.score) !== remote) continue;
    confirmed.add(remote.phraseId);
    const changed = !local || betterHighScore(local.score, remote) === remote;
    if (changed || local?.pending) save(remote, userId, false, changed);
  }
  return confirmed;
}

async function sync(userId: string) {
  const confirmed = await pull(userId).catch(() => null);
  const prefix = userPrefix(userId);
  const queue: LibraryHighScore[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const id = key.slice(prefix.length);
    if (!isLibraryPhraseId(id)) continue;
    const local = readEntry(id, userId);
    if (!local) continue;
    if (!local.pending) {
      if (!confirmed || confirmed.has(id)) continue;
      save(local.score, userId, true, false);
    }
    queue.push(local.score);
  }
  for (const score of queue) await upload(userId, score);
}

export function syncRemoteHighScores(userId: string): Promise<void> {
  if (!userId || navigator.onLine === false) return Promise.resolve();
  const active = syncs.get(userId);
  if (active) return active;
  const task = sync(userId).catch(() => undefined).finally(() => { syncs.delete(userId); });
  syncs.set(userId, task);
  return task;
}

export async function recordLibraryHighScore(
  phraseId: PhraseId,
  grade: Grade,
  userId: string | undefined,
): Promise<LibraryHighScore | null> {
  const best = recordLocalHighScore(phraseId, grade, userId);
  if (userId && best && navigator.onLine !== false) await upload(userId, best);
  return best;
}

export function highScoreLabel(score: LibraryHighScore | null): { score: string; rank: string } {
  if (!score) return { score: '-', rank: '-' };
  return { score: String(score.correct), rank: score.rank };
}
