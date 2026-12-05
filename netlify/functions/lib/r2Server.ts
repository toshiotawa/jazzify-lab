import { S3Client } from '@aws-sdk/client-s3';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  authenticateRequest,
  billingCorsHeaders,
} from './lemonNetlifyCommon';

export { authenticateRequest, billingCorsHeaders };

export const R2_CACHE_CONTROL = 'public, max-age=31536000';
export const R2_PRESIGN_EXPIRES_IN_SEC = 300;
export const DEFAULT_R2_BUCKET_NAME = 'jazzify-assets';
const DEFAULT_R2_PUBLIC_URL = 'https://jazzify-cdn.com';

const MAX_AVATAR_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_DIARY_IMAGE_SIZE = 1 * 1024 * 1024; // 1MB
const MAX_SONG_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const MAX_LESSON_VIDEO_SIZE = 200 * 1024 * 1024; // 200MB
const MAX_ATTACHMENT_SIZE = 50 * 1024 * 1024; // 50MB

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

const hasControlChars = (value: string): boolean => {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
};

export interface R2ServerConfig {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

export const resolveR2BucketName = (
  env: Record<string, string | undefined> = process.env,
): string => env.R2_BUCKET_NAME?.trim() || DEFAULT_R2_BUCKET_NAME;

export const resolveR2PublicUrl = (
  env: Record<string, string | undefined> = process.env,
): string =>
  (
    env.R2_PUBLIC_URL?.trim() ||
    env.VITE_R2_PUBLIC_URL?.trim() ||
    DEFAULT_R2_PUBLIC_URL
  ).replace(/\/+$/, '');

/**
 * Resolves server-only R2 credentials. Never falls back to VITE_CLOUDFLARE_* variables.
 */
export const resolveR2ServerConfig = (
  env: Record<string, string | undefined> = process.env,
): R2ServerConfig => {
  const accountId = env.R2_ACCOUNT_ID?.trim() ?? '';
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? '';
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? '';

  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error('Server R2 credentials are not configured');
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName: resolveR2BucketName(env),
    publicUrl: resolveR2PublicUrl(env),
  };
};

export const createR2ServerClient = (
  env: Record<string, string | undefined> = process.env,
): { client: S3Client; config: R2ServerConfig } => {
  const config = resolveR2ServerConfig(env);
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return { client, config };
};

export const isAdminUser = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> => {
  const { data } = await supabase
    .from('profiles')
    .select('is_admin')
    .eq('id', userId)
    .maybeSingle();
  return data?.is_admin === true;
};

export const userOwnsDiary = async (
  supabase: SupabaseClient,
  userId: string,
  diaryId: string,
): Promise<boolean> => {
  const { data } = await supabase
    .from('practice_diaries')
    .select('id')
    .eq('id', diaryId)
    .eq('user_id', userId)
    .maybeSingle();
  return data != null;
};

export const isValidManagedR2Key = (
  r2Key: unknown,
  allowedPrefixes: readonly string[],
): r2Key is string => {
  if (typeof r2Key !== 'string') return false;
  if (r2Key.length === 0 || r2Key.length > 512) return false;
  if (r2Key.startsWith('/') || r2Key.includes('\\') || hasControlChars(r2Key)) {
    return false;
  }
  const segments = r2Key.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    return false;
  }
  return allowedPrefixes.some(
    (prefix) => r2Key.startsWith(prefix) && r2Key.length > prefix.length,
  );
};

const isPositiveIntegerUpTo = (value: unknown, maxBytes: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= maxBytes;

const normalizeMime = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toLowerCase().split(';')[0]?.trim() ?? '' : '';

const extractFileExt = (fileName: string): string => {
  const idx = fileName.lastIndexOf('.');
  if (idx <= 0 || idx === fileName.length - 1) return '';
  return fileName.slice(idx + 1).toLowerCase();
};

const sanitizeBaseFileName = (rawName: unknown, fallbackName: string): string => {
  if (typeof rawName !== 'string') return fallbackName;
  const trimmed = rawName.trim();
  if (!trimmed || hasControlChars(trimmed)) return fallbackName;
  const lastSegment = trimmed.split(/[/\\]/).pop() ?? '';
  const withoutTraversal = lastSegment.replace(/\.\.+/g, '.').replace(/^\.+/, '');
  const safe = withoutTraversal.replace(/\s+/g, '_').slice(0, 180);
  return safe.length > 0 ? safe : fallbackName;
};

export interface PresignUploadPlan {
  kind:
    | 'avatar'
    | 'diary_image'
    | 'song_file'
    | 'fantasy_bgm'
    | 'ear_training_musicxml'
    | 'ear_training_phrase_audio'
    | 'lesson_video'
    | 'video_lesson_asset'
    | 'lesson_attachment';
  requiresAdmin: boolean;
  diaryIdForOwnershipCheck?: string;
  key: string;
  publicUrl: string;
  contentType: string;
  cacheControl: string;
  size: number;
  fileName: string;
}

export type PresignPlanResult =
  | { ok: true; plan: PresignUploadPlan }
  | { ok: false; statusCode: 400; error: string };

const err400 = (error: string): { ok: false; statusCode: 400; error: string } => ({
  ok: false,
  statusCode: 400,
  error,
});

const validateVideoContentType = (
  rawMime: string,
  ext: string,
): string | null => {
  const allowedMimes = new Set([
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'video/x-m4v',
  ]);
  if (rawMime) {
    return allowedMimes.has(rawMime) ? rawMime : null;
  }
  if (ext === 'mov') return 'video/quicktime';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mp4' || ext === 'm4v') return 'video/mp4';
  return null;
};

const validateAttachmentContentType = (
  rawMime: string,
  ext: string,
): string | null => {
  const allowedExts = new Set(['pdf', 'mp3', 'wav', 'm4a']);
  const allowedMimes = new Set([
    'application/pdf',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav',
    'audio/mp4',
    'audio/x-m4a',
    'application/octet-stream',
  ]);
  if (!allowedExts.has(ext)) return null;
  if (rawMime) {
    if (!allowedMimes.has(rawMime)) return null;
    if (rawMime !== 'application/octet-stream') return rawMime;
  }
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'm4a') return 'audio/mp4';
  return 'application/octet-stream';
};

export const resolvePresignUploadPlan = (
  rawBody: unknown,
  authUserId: string,
  options: { nowMs?: number; publicUrl?: string } = {},
): PresignPlanResult => {
  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    return err400('Invalid request body');
  }
  if (!SAFE_ID_REGEX.test(authUserId)) {
    return err400('Invalid authenticated user ID');
  }

  const body = rawBody as Record<string, unknown>;
  const kind = body.kind;
  const size = body.size;
  const rawMime = normalizeMime(body.contentType);
  const nowMs = options.nowMs ?? Date.now();
  const publicUrlBase = (options.publicUrl ?? DEFAULT_R2_PUBLIC_URL).replace(/\/+$/, '');

  switch (kind) {
    case 'avatar': {
      if (!isPositiveIntegerUpTo(size, MAX_AVATAR_SIZE)) {
        return err400('Avatar file size exceeds 5MB limit or is invalid');
      }
      let ext: 'png' | 'jpg';
      let contentType: string;
      if (rawMime === 'image/png') {
        ext = 'png';
        contentType = 'image/png';
      } else if (rawMime === 'image/jpeg' || rawMime === 'image/jpg') {
        ext = 'jpg';
        contentType = 'image/jpeg';
      } else {
        return err400('Avatar must be PNG or JPEG');
      }
      const key = `avatars/${authUserId}.${ext}`;
      return {
        ok: true,
        plan: {
          kind: 'avatar',
          requiresAdmin: false,
          key,
          publicUrl: `${publicUrlBase}/${key}`,
          contentType,
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName: `${authUserId}.${ext}`,
        },
      };
    }

    case 'diary_image': {
      const diaryId = body.diaryId;
      if (typeof diaryId !== 'string' || !UUID_REGEX.test(diaryId)) {
        return err400('Invalid diaryId');
      }
      if (!isPositiveIntegerUpTo(size, MAX_DIARY_IMAGE_SIZE)) {
        return err400('Diary image file size exceeds 1MB limit or is invalid');
      }
      const rawExt =
        typeof body.ext === 'string' ? body.ext.trim().toLowerCase().replace(/^\./, '') : '';
      const allowedExts = new Set(['webp', 'jpg', 'jpeg', 'png']);
      let ext = allowedExts.has(rawExt) ? rawExt : '';
      let contentType = '';
      if (rawMime === 'image/webp' || (!rawMime && (!ext || ext === 'webp'))) {
        contentType = 'image/webp';
        ext = ext || 'webp';
      } else if (rawMime === 'image/jpeg' || rawMime === 'image/jpg') {
        contentType = 'image/jpeg';
        ext = ext === 'jpeg' || ext === 'jpg' ? ext : 'jpg';
      } else if (rawMime === 'image/png') {
        contentType = 'image/png';
        ext = 'png';
      } else {
        return err400('Diary image must be WebP, JPEG, or PNG');
      }
      if (!allowedExts.has(ext)) {
        return err400('Invalid diary image extension');
      }
      const key = `diary-images/${authUserId}/${diaryId}.${ext}`;
      return {
        ok: true,
        plan: {
          kind: 'diary_image',
          requiresAdmin: false,
          diaryIdForOwnershipCheck: diaryId,
          key,
          publicUrl: `${publicUrlBase}/${key}`,
          contentType,
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName: `${diaryId}.${ext}`,
        },
      };
    }

    case 'song_file': {
      const songId = body.songId;
      const fileType = body.fileType;
      if (typeof songId !== 'string' || !SAFE_ID_REGEX.test(songId)) {
        return err400('Invalid songId');
      }
      if (!isPositiveIntegerUpTo(size, MAX_SONG_FILE_SIZE)) {
        return err400('Song file size exceeds 50MB limit or is invalid');
      }
      let ext: string;
      let contentType: string;
      if (fileType === 'audio') {
        ext = 'mp3';
        contentType = 'audio/mpeg';
      } else if (fileType === 'xml') {
        ext = 'xml';
        contentType = 'application/xml';
      } else if (fileType === 'json') {
        ext = 'json';
        contentType = 'application/json';
      } else {
        return err400('Invalid fileType');
      }
      const key = `song-files/${songId}/${fileType}.${ext}`;
      return {
        ok: true,
        plan: {
          kind: 'song_file',
          requiresAdmin: true,
          key,
          publicUrl: `${publicUrlBase}/${key}?v=${nowMs}`,
          contentType,
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName: `${fileType}.${ext}`,
        },
      };
    }

    case 'fantasy_bgm': {
      const bgmId = body.bgmId;
      if (typeof bgmId !== 'string' || !SAFE_ID_REGEX.test(bgmId)) {
        return err400('Invalid bgmId');
      }
      if (!isPositiveIntegerUpTo(size, MAX_SONG_FILE_SIZE)) {
        return err400('BGM file size exceeds 50MB limit or is invalid');
      }
      if (rawMime && rawMime !== 'audio/mpeg' && rawMime !== 'audio/mp3') {
        return err400('BGM file must be MP3 (audio/mpeg)');
      }
      const key = `fantasy-bgm/${bgmId}.mp3`;
      return {
        ok: true,
        plan: {
          kind: 'fantasy_bgm',
          requiresAdmin: true,
          key,
          publicUrl: `${publicUrlBase}/${key}`,
          contentType: 'audio/mpeg',
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName: `${bgmId}.mp3`,
        },
      };
    }

    case 'ear_training_musicxml': {
      const stageId = body.stageId;
      if (typeof stageId !== 'string' || !SAFE_ID_REGEX.test(stageId)) {
        return err400('Invalid stageId');
      }
      if (!isPositiveIntegerUpTo(size, MAX_SONG_FILE_SIZE)) {
        return err400('MusicXML file size exceeds 50MB limit or is invalid');
      }
      const allowedXmlMimes = new Set([
        '',
        'application/xml',
        'text/xml',
        'application/vnd.recordare.musicxml+xml',
        'application/octet-stream',
      ]);
      if (!allowedXmlMimes.has(rawMime)) {
        return err400('Invalid MusicXML Content-Type');
      }
      const contentType =
        rawMime === 'text/xml' || rawMime === 'application/vnd.recordare.musicxml+xml'
          ? rawMime
          : 'application/xml';
      const key = `ear-training/${stageId}/source.musicxml`;
      return {
        ok: true,
        plan: {
          kind: 'ear_training_musicxml',
          requiresAdmin: true,
          key,
          publicUrl: `${publicUrlBase}/${key}?v=${nowMs}`,
          contentType,
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName: 'source.musicxml',
        },
      };
    }

    case 'ear_training_phrase_audio': {
      const stageId = body.stageId;
      const phraseOrderIndex = body.phraseOrderIndex;
      if (typeof stageId !== 'string' || !SAFE_ID_REGEX.test(stageId)) {
        return err400('Invalid stageId');
      }
      if (
        typeof phraseOrderIndex !== 'number' ||
        !Number.isInteger(phraseOrderIndex) ||
        phraseOrderIndex < 0 ||
        phraseOrderIndex > 998
      ) {
        return err400('Invalid phraseOrderIndex');
      }
      if (!isPositiveIntegerUpTo(size, MAX_SONG_FILE_SIZE)) {
        return err400('Phrase audio file size exceeds 50MB limit or is invalid');
      }
      if (rawMime && rawMime !== 'audio/mpeg' && rawMime !== 'audio/mp3') {
        return err400('Phrase audio must be MP3 (audio/mpeg)');
      }
      const phraseNumber = String(phraseOrderIndex + 1).padStart(3, '0');
      const key = `ear-training/${stageId}/phrase-${phraseNumber}.mp3`;
      return {
        ok: true,
        plan: {
          kind: 'ear_training_phrase_audio',
          requiresAdmin: true,
          key,
          publicUrl: `${publicUrlBase}/${key}?v=${nowMs}`,
          contentType: 'audio/mpeg',
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName: `phrase-${phraseNumber}.mp3`,
        },
      };
    }

    case 'lesson_video': {
      const lessonId = body.lessonId;
      if (typeof lessonId !== 'string' || !SAFE_ID_REGEX.test(lessonId)) {
        return err400('Invalid lessonId');
      }
      if (!isPositiveIntegerUpTo(size, MAX_LESSON_VIDEO_SIZE)) {
        return err400('Lesson video file size exceeds 200MB limit or is invalid');
      }
      const baseName = sanitizeBaseFileName(body.originalFileName, 'video.mp4');
      const ext = extractFileExt(baseName);
      const safeExt = ['mp4', 'mov', 'webm', 'm4v'].includes(ext) ? ext : 'mp4';
      const contentType = validateVideoContentType(rawMime, safeExt);
      if (!contentType) {
        return err400('Lesson video must be MP4, MOV, WebM, or M4V');
      }
      const fileName = `${nowMs}_${baseName}`;
      const key = `lesson-videos/${lessonId}/${fileName}`;
      return {
        ok: true,
        plan: {
          kind: 'lesson_video',
          requiresAdmin: true,
          key,
          publicUrl: `${publicUrlBase}/${key}`,
          contentType,
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName,
        },
      };
    }

    case 'video_lesson_asset': {
      const slug = body.slug;
      const locale = body.locale;
      if (typeof slug !== 'string' || slug.trim().length === 0 || slug.trim().length > 128) {
        return err400('Invalid slug');
      }
      if (locale !== 'ja' && locale !== 'en') {
        return err400('Invalid locale');
      }
      if (!isPositiveIntegerUpTo(size, MAX_LESSON_VIDEO_SIZE)) {
        return err400('Video lesson asset size exceeds 200MB limit or is invalid');
      }
      const safeSlug = slug.trim().replace(/[^a-zA-Z0-9_-]+/g, '-') || 'stage';
      const baseName = sanitizeBaseFileName(body.originalFileName, 'video.mp4');
      const ext = extractFileExt(baseName);
      const safeExt = ['mp4', 'mov', 'webm', 'm4v'].includes(ext) ? ext : 'mp4';
      const contentType = validateVideoContentType(rawMime, safeExt);
      if (!contentType) {
        return err400('Video lesson asset must be MP4, MOV, WebM, or M4V');
      }
      const fileName = `${nowMs}_${baseName}`;
      const key = `video-lessons/${safeSlug}/${locale}/${fileName}`;
      return {
        ok: true,
        plan: {
          kind: 'video_lesson_asset',
          requiresAdmin: true,
          key,
          publicUrl: `${publicUrlBase}/${key}`,
          contentType,
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName,
        },
      };
    }

    case 'lesson_attachment': {
      const lessonId = body.lessonId;
      if (typeof lessonId !== 'string' || !SAFE_ID_REGEX.test(lessonId)) {
        return err400('Invalid lessonId');
      }
      if (!isPositiveIntegerUpTo(size, MAX_ATTACHMENT_SIZE)) {
        return err400('Attachment file size exceeds 50MB limit or is invalid');
      }
      const baseName = sanitizeBaseFileName(body.originalFileName, 'attachment.pdf');
      const ext = extractFileExt(baseName);
      const contentType = validateAttachmentContentType(rawMime, ext);
      if (!contentType) {
        return err400('Attachment must be PDF, MP3, WAV, or M4A');
      }
      const fileName = `${nowMs}_${baseName}`;
      const key = `lesson-attachments/${lessonId}/${fileName}`;
      return {
        ok: true,
        plan: {
          kind: 'lesson_attachment',
          requiresAdmin: true,
          key,
          publicUrl: `${publicUrlBase}/${key}`,
          contentType,
          cacheControl: R2_CACHE_CONTROL,
          size,
          fileName,
        },
      };
    }

    default:
      return err400('Unsupported upload kind');
  }
};

export interface DeleteObjectsPlan {
  requiresAdmin: boolean;
  keys: string[];
}

export type DeletePlanResult =
  | { ok: true; plan: DeleteObjectsPlan }
  | { ok: false; statusCode: 400; error: string };

export const resolveDeletePlan = (
  rawBody: unknown,
  authUserId: string,
): DeletePlanResult => {
  if (typeof rawBody !== 'object' || rawBody === null || Array.isArray(rawBody)) {
    return err400('Invalid request body');
  }
  if (!SAFE_ID_REGEX.test(authUserId)) {
    return err400('Invalid authenticated user ID');
  }

  const body = rawBody as Record<string, unknown>;
  const kind = body.kind;

  switch (kind) {
    case 'diary_image': {
      const diaryId = body.diaryId;
      if (typeof diaryId !== 'string' || !UUID_REGEX.test(diaryId)) {
        return err400('Invalid diaryId');
      }
      return {
        ok: true,
        plan: {
          requiresAdmin: false,
          keys: [
            `diary-images/${authUserId}/${diaryId}.webp`,
            `diary-images/${authUserId}/${diaryId}.jpg`,
            `diary-images/${authUserId}/${diaryId}.jpeg`,
            `diary-images/${authUserId}/${diaryId}.png`,
          ],
        },
      };
    }

    case 'song_files': {
      const songId = body.songId;
      if (typeof songId !== 'string' || !SAFE_ID_REGEX.test(songId)) {
        return err400('Invalid songId');
      }
      return {
        ok: true,
        plan: {
          requiresAdmin: true,
          keys: [
            `song-files/${songId}/audio.mp3`,
            `song-files/${songId}/xml.xml`,
            `song-files/${songId}/json.json`,
          ],
        },
      };
    }

    case 'fantasy_bgm': {
      const bgmId = body.bgmId;
      if (typeof bgmId !== 'string' || !SAFE_ID_REGEX.test(bgmId)) {
        return err400('Invalid bgmId');
      }
      return {
        ok: true,
        plan: {
          requiresAdmin: true,
          keys: [`fantasy-bgm/${bgmId}.mp3`],
        },
      };
    }

    case 'lesson_video': {
      if (!isValidManagedR2Key(body.r2Key, ['lesson-videos/', 'video-lessons/'])) {
        return err400('Invalid lesson video r2Key');
      }
      return {
        ok: true,
        plan: {
          requiresAdmin: true,
          keys: [body.r2Key],
        },
      };
    }

    case 'lesson_attachment': {
      if (!isValidManagedR2Key(body.r2Key, ['lesson-attachments/'])) {
        return err400('Invalid lesson attachment r2Key');
      }
      return {
        ok: true,
        plan: {
          requiresAdmin: true,
          keys: [body.r2Key],
        },
      };
    }

    default:
      return err400('Unsupported delete kind');
  }
};
