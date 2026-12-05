import { getSupabaseClient } from '@/platform/supabaseClient';
import { useAuthStore } from '@/stores/authStore';
import { getNativeAuthToken } from '@/utils/iosbridge';

// ファイルサイズの制限（サーバー側でも同じ上限を強制）
const MAX_AVATAR_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_SONG_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const MAX_DIARY_IMAGE_SIZE = 1 * 1024 * 1024; // 1MB
const MAX_LESSON_VIDEO_SIZE = 200 * 1024 * 1024; // 200MB
const MAX_ATTACHMENT_SIZE = 50 * 1024 * 1024; // 50MB

const PRESIGN_ENDPOINT = '/.netlify/functions/r2PresignUpload';
const DELETE_ENDPOINT = '/.netlify/functions/r2DeleteObject';

interface PresignUploadResponse {
  uploadUrl: string;
  key: string;
  publicUrl: string;
  contentType: string;
  cacheControl: string;
  fileName: string;
  expiresIn: number;
}

interface UploadedAssetResult {
  url: string;
  key: string;
  contentType: string;
  size: number;
  fileName: string;
}

type PresignUploadRequest =
  | {
      kind: 'avatar';
      contentType: string;
      size: number;
    }
  | {
      kind: 'diary_image';
      diaryId: string;
      ext: string;
      contentType: string;
      size: number;
    }
  | {
      kind: 'song_file';
      songId: string;
      fileType: 'audio' | 'xml' | 'json';
      size: number;
    }
  | {
      kind: 'fantasy_bgm';
      bgmId: string;
      contentType: string;
      size: number;
    }
  | {
      kind: 'ear_training_musicxml';
      stageId: string;
      contentType: string;
      size: number;
    }
  | {
      kind: 'ear_training_phrase_audio';
      stageId: string;
      phraseOrderIndex: number;
      contentType: string;
      size: number;
    }
  | {
      kind: 'lesson_video';
      lessonId: string;
      originalFileName: string;
      contentType: string;
      size: number;
    }
  | {
      kind: 'video_lesson_asset';
      slug: string;
      locale: 'ja' | 'en';
      originalFileName: string;
      contentType: string;
      size: number;
    }
  | {
      kind: 'lesson_attachment';
      lessonId: string;
      originalFileName: string;
      contentType: string;
      size: number;
    };

type DeleteObjectRequest =
  | { kind: 'diary_image'; diaryId: string }
  | { kind: 'song_files'; songId: string }
  | { kind: 'fantasy_bgm'; bgmId: string }
  | { kind: 'lesson_video'; r2Key: string }
  | { kind: 'lesson_attachment'; r2Key: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPresignUploadResponse = (value: unknown): value is PresignUploadResponse => {
  if (!isRecord(value)) return false;
  return (
    typeof value.uploadUrl === 'string' &&
    typeof value.key === 'string' &&
    typeof value.publicUrl === 'string' &&
    typeof value.contentType === 'string' &&
    typeof value.cacheControl === 'string' &&
    typeof value.fileName === 'string' &&
    typeof value.expiresIn === 'number'
  );
};

const readErrorMessage = async (response: Response, fallback: string): Promise<string> => {
  try {
    const payload: unknown = await response.json();
    if (isRecord(payload) && typeof payload.error === 'string' && payload.error.length > 0) {
      return payload.error;
    }
  } catch {
    // non-JSON response
  }
  return fallback;
};

const getAuthToken = async (): Promise<string> => {
  const storeToken = useAuthStore.getState().session?.access_token;
  if (storeToken) return storeToken;

  try {
    const { data } = await getSupabaseClient().auth.getSession();
    const sessionToken = data.session?.access_token;
    if (sessionToken) return sessionToken;
  } catch {
    // fallback to native bridge below
  }

  const nativeToken = getNativeAuthToken();
  if (nativeToken) return nativeToken;

  throw new Error('ログインが必要です');
};

const checkFileSize = (file: File, maxSize: number, fileType: string): void => {
  if (file.size <= 0) {
    throw new Error(`${fileType}のファイルが空です`);
  }
  if (file.size > maxSize) {
    throw new Error(`${fileType}のファイルサイズが制限（${maxSize / 1024 / 1024}MB）を超えています`);
  }
};

const extractExtension = (fileName: string): string => {
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex <= 0 || dotIndex === fileName.length - 1) return '';
  return fileName.slice(dotIndex + 1).toLowerCase();
};

const requestPresignedUpload = async (
  payload: PresignUploadRequest,
): Promise<PresignUploadResponse> => {
  const token = await getAuthToken();
  const response = await fetch(PRESIGN_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response, 'アップロードURLの取得に失敗しました');
    throw new Error(message);
  }

  const data: unknown = await response.json();
  if (!isPresignUploadResponse(data)) {
    throw new Error('アップロードURLの応答形式が不正です');
  }

  return data;
};

const uploadFileToPresignedUrl = async (
  presign: PresignUploadResponse,
  file: File,
): Promise<void> => {
  const putResponse = await fetch(presign.uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': presign.contentType,
      'Cache-Control': presign.cacheControl,
    },
    body: file,
  });

  if (!putResponse.ok) {
    throw new Error(`ファイルのアップロードに失敗しました (HTTP ${putResponse.status})`);
  }
};

const requestR2Delete = async (payload: DeleteObjectRequest): Promise<void> => {
  const token = await getAuthToken();
  const response = await fetch(DELETE_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const message = await readErrorMessage(response, 'ファイルの削除に失敗しました');
    throw new Error(message);
  }
};

// アバター画像のアップロード
export async function uploadAvatar(file: File, _userId: string): Promise<string> {
  checkFileSize(file, MAX_AVATAR_SIZE, 'アバター画像');

  const ext = extractExtension(file.name);
  const contentType = file.type || (ext === 'png' ? 'image/png' : 'image/jpeg');
  const presign = await requestPresignedUpload({
    kind: 'avatar',
    contentType,
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return presign.publicUrl;
}

// 曲ファイルのアップロード
export async function uploadSongFile(
  file: File,
  songId: string,
  fileType: 'audio' | 'xml' | 'json',
): Promise<string> {
  checkFileSize(file, MAX_SONG_FILE_SIZE, '曲ファイル');

  const presign = await requestPresignedUpload({
    kind: 'song_file',
    songId,
    fileType,
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return presign.publicUrl;
}

// 曲ファイルの削除
export async function deleteSongFiles(songId: string): Promise<void> {
  await requestR2Delete({
    kind: 'song_files',
    songId,
  });
}

// 日記画像のアップロード
export async function uploadDiaryImage(
  file: File,
  _userId: string,
  diaryId: string,
): Promise<string> {
  checkFileSize(file, MAX_DIARY_IMAGE_SIZE, '日記画像');

  const ext = extractExtension(file.name) || 'webp';
  const presign = await requestPresignedUpload({
    kind: 'diary_image',
    diaryId,
    ext,
    contentType: file.type || 'image/webp',
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return presign.publicUrl;
}

// 日記画像の削除
export async function deleteDiaryImage(_userId: string, diaryId: string): Promise<void> {
  await requestR2Delete({
    kind: 'diary_image',
    diaryId,
  });
}

export async function uploadFantasyBgm(file: File, bgmId: string): Promise<string> {
  checkFileSize(file, MAX_SONG_FILE_SIZE, 'BGMファイル');

  const presign = await requestPresignedUpload({
    kind: 'fantasy_bgm',
    bgmId,
    contentType: 'audio/mpeg',
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return presign.publicUrl;
}

export async function uploadEarTrainingMusicXml(file: File, stageId: string): Promise<string> {
  checkFileSize(file, MAX_SONG_FILE_SIZE, 'MusicXMLファイル');

  const presign = await requestPresignedUpload({
    kind: 'ear_training_musicxml',
    stageId,
    contentType: file.type || 'application/xml',
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return presign.publicUrl;
}

export async function uploadEarTrainingPhraseAudio(
  file: File,
  stageId: string,
  phraseOrderIndex: number,
): Promise<string> {
  checkFileSize(file, MAX_SONG_FILE_SIZE, 'バトルモードフレーズ音源');

  const presign = await requestPresignedUpload({
    kind: 'ear_training_phrase_audio',
    stageId,
    phraseOrderIndex,
    contentType: file.type || 'audio/mpeg',
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return presign.publicUrl;
}

export async function deleteFantasyBgm(bgmId: string): Promise<void> {
  await requestR2Delete({
    kind: 'fantasy_bgm',
    bgmId,
  });
}

export async function uploadLessonVideo(
  file: File,
  lessonId: string,
): Promise<UploadedAssetResult> {
  checkFileSize(file, MAX_LESSON_VIDEO_SIZE, 'レッスン動画');

  const presign = await requestPresignedUpload({
    kind: 'lesson_video',
    lessonId,
    originalFileName: file.name,
    contentType: file.type,
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return {
    url: presign.publicUrl,
    key: presign.key,
    contentType: presign.contentType,
    size: file.size,
    fileName: presign.fileName,
  };
}

/** 動画視聴課題ステージ用アセット（ja / en） */
export async function uploadVideoLessonAsset(
  file: File,
  slug: string,
  locale: 'ja' | 'en',
): Promise<UploadedAssetResult> {
  checkFileSize(file, MAX_LESSON_VIDEO_SIZE, '動画視聴課題');

  const presign = await requestPresignedUpload({
    kind: 'video_lesson_asset',
    slug,
    locale,
    originalFileName: file.name,
    contentType: file.type,
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return {
    url: presign.publicUrl,
    key: presign.key,
    contentType: presign.contentType,
    size: file.size,
    fileName: presign.fileName,
  };
}

export async function deleteLessonVideoByKey(r2Key: string): Promise<void> {
  await requestR2Delete({
    kind: 'lesson_video',
    r2Key,
  });
}

export async function uploadLessonAttachment(
  file: File,
  lessonId: string,
): Promise<UploadedAssetResult> {
  checkFileSize(file, MAX_ATTACHMENT_SIZE, '添付ファイル');

  const presign = await requestPresignedUpload({
    kind: 'lesson_attachment',
    lessonId,
    originalFileName: file.name,
    contentType: file.type,
    size: file.size,
  });
  await uploadFileToPresignedUrl(presign, file);
  return {
    url: presign.publicUrl,
    key: presign.key,
    contentType: presign.contentType,
    size: file.size,
    fileName: presign.fileName,
  };
}

export async function deleteLessonAttachmentByKey(r2Key: string): Promise<void> {
  await requestR2Delete({
    kind: 'lesson_attachment',
    r2Key,
  });
}
