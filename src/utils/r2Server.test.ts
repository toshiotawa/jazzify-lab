import { describe, it, expect } from 'vitest';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  DEFAULT_R2_BUCKET_NAME,
  R2_CACHE_CONTROL,
  R2_PRESIGN_EXPIRES_IN_SEC,
  createR2ServerClient,
  isValidManagedR2Key,
  resolveDeletePlan,
  resolvePresignUploadPlan,
  resolveR2BucketName,
  resolveR2PublicUrl,
  resolveR2ServerConfig,
} from '../../netlify/functions/lib/r2Server';

const VALID_USER_ID = '11111111-2222-3333-4444-555555555555';
const VALID_DIARY_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const FIXED_NOW = 1764900000000;

describe('r2Server config & client', () => {
  it('defaults bucket name to jazzify-assets and public URL to jazzify-cdn.com', () => {
    expect(DEFAULT_R2_BUCKET_NAME).toBe('jazzify-assets');
    expect(resolveR2BucketName({})).toBe('jazzify-assets');
    expect(resolveR2BucketName({ R2_BUCKET_NAME: 'custom-bucket' })).toBe('custom-bucket');
    expect(resolveR2PublicUrl({})).toBe('https://jazzify-cdn.com');
    expect(resolveR2PublicUrl({ R2_PUBLIC_URL: 'https://cdn.example.com/' })).toBe(
      'https://cdn.example.com',
    );
  });

  it('never falls back to VITE_CLOUDFLARE_* credentials', () => {
    expect(() =>
      resolveR2ServerConfig({
        VITE_CLOUDFLARE_ACCOUNT_ID: 'vite-acct',
        VITE_CLOUDFLARE_ACCESS_KEY_ID: 'vite-ak',
        VITE_CLOUDFLARE_SECRET_ACCESS_KEY: 'vite-sk',
      }),
    ).toThrow('Server R2 credentials are not configured');
  });

  it('resolves server-only R2_* credentials', () => {
    const config = resolveR2ServerConfig({
      R2_ACCOUNT_ID: 'acct-123',
      R2_ACCESS_KEY_ID: 'ak-123',
      R2_SECRET_ACCESS_KEY: 'sk-123',
    });
    expect(config).toEqual({
      accountId: 'acct-123',
      accessKeyId: 'ak-123',
      secretAccessKey: 'sk-123',
      bucketName: 'jazzify-assets',
      publicUrl: 'https://jazzify-cdn.com',
    });
  });

  it('generates path-style presigned PUT URL with signed content-type, cache-control, and content-length', async () => {
    const { client, config } = createR2ServerClient({
      R2_ACCOUNT_ID: 'acct-test',
      R2_ACCESS_KEY_ID: 'ak-test',
      R2_SECRET_ACCESS_KEY: 'sk-test',
    });
    const command = new PutObjectCommand({
      Bucket: config.bucketName,
      Key: `avatars/${VALID_USER_ID}.png`,
      ContentType: 'image/png',
      ContentLength: 2048,
      CacheControl: R2_CACHE_CONTROL,
    });
    const signedUrl = await getSignedUrl(client, command, {
      expiresIn: R2_PRESIGN_EXPIRES_IN_SEC,
      signableHeaders: new Set(['content-type', 'cache-control', 'content-length']),
    });
    const parsed = new URL(signedUrl);
    expect(parsed.hostname).toBe('acct-test.r2.cloudflarestorage.com');
    expect(parsed.pathname).toBe(`/jazzify-assets/avatars/${VALID_USER_ID}.png`);
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe(String(R2_PRESIGN_EXPIRES_IN_SEC));
    const signedHeaders = (parsed.searchParams.get('X-Amz-SignedHeaders') ?? '').split(';');
    expect(signedHeaders).toContain('content-type');
    expect(signedHeaders).toContain('cache-control');
    expect(signedHeaders).toContain('content-length');
    expect(signedHeaders).toContain('host');
  });
});

describe('resolvePresignUploadPlan', () => {
  it('forces authenticated userId for avatar and enforces 5MB + PNG/JPEG', () => {
    const okPng = resolvePresignUploadPlan(
      { kind: 'avatar', userId: 'attacker-id', contentType: 'image/png', size: 1024 },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(okPng.ok).toBe(true);
    if (okPng.ok) {
      expect(okPng.plan.requiresAdmin).toBe(false);
      expect(okPng.plan.key).toBe(`avatars/${VALID_USER_ID}.png`);
      expect(okPng.plan.publicUrl).toBe(`https://jazzify-cdn.com/avatars/${VALID_USER_ID}.png`);
      expect(okPng.plan.cacheControl).toBe(R2_CACHE_CONTROL);
    }

    const tooLarge = resolvePresignUploadPlan(
      { kind: 'avatar', contentType: 'image/jpeg', size: 5 * 1024 * 1024 + 1 },
      VALID_USER_ID,
    );
    expect(tooLarge.ok).toBe(false);

    const badMime = resolvePresignUploadPlan(
      { kind: 'avatar', contentType: 'text/html', size: 100 },
      VALID_USER_ID,
    );
    expect(badMime.ok).toBe(false);
  });

  it('scopes diary_image to authUserId, requires ownership check, and enforces 1MB limit', () => {
    const ok = resolvePresignUploadPlan(
      {
        kind: 'diary_image',
        userId: 'other-user',
        diaryId: VALID_DIARY_ID,
        ext: 'webp',
        contentType: 'image/webp',
        size: 500_000,
      },
      VALID_USER_ID,
    );
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.plan.requiresAdmin).toBe(false);
      expect(ok.plan.diaryIdForOwnershipCheck).toBe(VALID_DIARY_ID);
      expect(ok.plan.key).toBe(`diary-images/${VALID_USER_ID}/${VALID_DIARY_ID}.webp`);
      expect(ok.plan.publicUrl).toBe(
        `https://jazzify-cdn.com/diary-images/${VALID_USER_ID}/${VALID_DIARY_ID}.webp`,
      );
    }

    const badDiaryId = resolvePresignUploadPlan(
      {
        kind: 'diary_image',
        diaryId: '../escape',
        ext: 'webp',
        contentType: 'image/webp',
        size: 1000,
      },
      VALID_USER_ID,
    );
    expect(badDiaryId.ok).toBe(false);

    const overLimit = resolvePresignUploadPlan(
      {
        kind: 'diary_image',
        diaryId: VALID_DIARY_ID,
        ext: 'png',
        contentType: 'image/png',
        size: 1024 * 1024 + 1,
      },
      VALID_USER_ID,
    );
    expect(overLimit.ok).toBe(false);
  });

  it('handles admin upload kinds and preserves ?v= query parameter rules', () => {
    const song = resolvePresignUploadPlan(
      { kind: 'song_file', songId: 'song_1', fileType: 'audio', size: 1024 },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(song.ok).toBe(true);
    if (song.ok) {
      expect(song.plan.requiresAdmin).toBe(true);
      expect(song.plan.key).toBe('song-files/song_1/audio.mp3');
      expect(song.plan.publicUrl).toBe(
        `https://jazzify-cdn.com/song-files/song_1/audio.mp3?v=${FIXED_NOW}`,
      );
    }

    const bgm = resolvePresignUploadPlan(
      { kind: 'fantasy_bgm', bgmId: 'bgm-01', contentType: 'audio/mpeg', size: 2048 },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(bgm.ok).toBe(true);
    if (bgm.ok) {
      expect(bgm.plan.requiresAdmin).toBe(true);
      expect(bgm.plan.key).toBe('fantasy-bgm/bgm-01.mp3');
      expect(bgm.plan.publicUrl).toBe('https://jazzify-cdn.com/fantasy-bgm/bgm-01.mp3');
    }

    const xml = resolvePresignUploadPlan(
      { kind: 'ear_training_musicxml', stageId: 'stage-1', contentType: '', size: 4096 },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(xml.ok).toBe(true);
    if (xml.ok) {
      expect(xml.plan.requiresAdmin).toBe(true);
      expect(xml.plan.key).toBe('ear-training/stage-1/source.musicxml');
      expect(xml.plan.contentType).toBe('application/xml');
      expect(xml.plan.publicUrl).toBe(
        `https://jazzify-cdn.com/ear-training/stage-1/source.musicxml?v=${FIXED_NOW}`,
      );
    }

    const phraseAudio = resolvePresignUploadPlan(
      {
        kind: 'ear_training_phrase_audio',
        stageId: 'stage-1',
        phraseOrderIndex: 4,
        contentType: 'audio/mpeg',
        size: 8192,
      },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(phraseAudio.ok).toBe(true);
    if (phraseAudio.ok) {
      expect(phraseAudio.plan.requiresAdmin).toBe(true);
      expect(phraseAudio.plan.key).toBe('ear-training/stage-1/phrase-005.mp3');
      expect(phraseAudio.plan.publicUrl).toBe(
        `https://jazzify-cdn.com/ear-training/stage-1/phrase-005.mp3?v=${FIXED_NOW}`,
      );
    }

    const video = resolvePresignUploadPlan(
      {
        kind: 'lesson_video',
        lessonId: 'lesson-1',
        originalFileName: '../../my lesson.mp4',
        contentType: 'video/mp4',
        size: 200 * 1024 * 1024,
      },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(video.ok).toBe(true);
    if (video.ok) {
      expect(video.plan.requiresAdmin).toBe(true);
      expect(video.plan.fileName).toBe(`${FIXED_NOW}_my_lesson.mp4`);
      expect(video.plan.key).toBe(`lesson-videos/lesson-1/${FIXED_NOW}_my_lesson.mp4`);
    }

    const videoAsset = resolvePresignUploadPlan(
      {
        kind: 'video_lesson_asset',
        slug: 'chord voicing 1',
        locale: 'en',
        originalFileName: 'intro clip.mov',
        contentType: '',
        size: 10_000,
      },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(videoAsset.ok).toBe(true);
    if (videoAsset.ok) {
      expect(videoAsset.plan.requiresAdmin).toBe(true);
      expect(videoAsset.plan.contentType).toBe('video/quicktime');
      expect(videoAsset.plan.key).toBe(
        `video-lessons/chord-voicing-1/en/${FIXED_NOW}_intro_clip.mov`,
      );
    }

    const attachment = resolvePresignUploadPlan(
      {
        kind: 'lesson_attachment',
        lessonId: 'lesson-1',
        originalFileName: 'handout sheet.pdf',
        contentType: 'application/pdf',
        size: 50 * 1024 * 1024,
      },
      VALID_USER_ID,
      { nowMs: FIXED_NOW },
    );
    expect(attachment.ok).toBe(true);
    if (attachment.ok) {
      expect(attachment.plan.requiresAdmin).toBe(true);
      expect(attachment.plan.key).toBe(
        `lesson-attachments/lesson-1/${FIXED_NOW}_handout_sheet.pdf`,
      );
    }
  });

  it('rejects oversized files, invalid kinds, and invalid IDs', () => {
    expect(
      resolvePresignUploadPlan(
        {
          kind: 'lesson_video',
          lessonId: 'lesson-1',
          originalFileName: 'big.mp4',
          contentType: 'video/mp4',
          size: 200 * 1024 * 1024 + 1,
        },
        VALID_USER_ID,
      ).ok,
    ).toBe(false);

    expect(
      resolvePresignUploadPlan(
        {
          kind: 'lesson_attachment',
          lessonId: 'lesson-1',
          originalFileName: 'evil.html',
          contentType: 'text/html',
          size: 128,
        },
        VALID_USER_ID,
      ).ok,
    ).toBe(false);

    expect(
      resolvePresignUploadPlan(
        {
          kind: 'fantasy_bgm',
          bgmId: '../avatars/other',
          contentType: 'audio/mpeg',
          size: 1024,
        },
        VALID_USER_ID,
      ).ok,
    ).toBe(false);

    expect(resolvePresignUploadPlan({ kind: 'unknown' }, VALID_USER_ID).ok).toBe(false);
  });
});

describe('resolveDeletePlan & isValidManagedR2Key', () => {
  it('validates managed R2 keys and blocks path traversal', () => {
    expect(isValidManagedR2Key('lesson-videos/l1/123_a.mp4', ['lesson-videos/'])).toBe(true);
    expect(isValidManagedR2Key('video-lessons/s1/ja/123_a.mp4', ['video-lessons/'])).toBe(true);
    expect(isValidManagedR2Key('lesson-videos/../avatars/u.png', ['lesson-videos/'])).toBe(false);
    expect(isValidManagedR2Key('avatars/u.png', ['lesson-videos/'])).toBe(false);
    expect(isValidManagedR2Key('/lesson-videos/l1/a.mp4', ['lesson-videos/'])).toBe(false);
    expect(isValidManagedR2Key('lesson-videos/', ['lesson-videos/'])).toBe(false);
  });

  it('scopes diary_image deletion to authUserId', () => {
    const res = resolveDeletePlan(
      { kind: 'diary_image', userId: 'victim-id', diaryId: VALID_DIARY_ID },
      VALID_USER_ID,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.plan.requiresAdmin).toBe(false);
      expect(res.plan.keys).toEqual([
        `diary-images/${VALID_USER_ID}/${VALID_DIARY_ID}.webp`,
        `diary-images/${VALID_USER_ID}/${VALID_DIARY_ID}.jpg`,
        `diary-images/${VALID_USER_ID}/${VALID_DIARY_ID}.jpeg`,
        `diary-images/${VALID_USER_ID}/${VALID_DIARY_ID}.png`,
      ]);
    }
  });

  it('requires admin for song_files, fantasy_bgm, lesson_video, and lesson_attachment', () => {
    const song = resolveDeletePlan({ kind: 'song_files', songId: 'song-1' }, VALID_USER_ID);
    expect(song.ok).toBe(true);
    if (song.ok) {
      expect(song.plan.requiresAdmin).toBe(true);
      expect(song.plan.keys).toHaveLength(3);
    }

    const bgm = resolveDeletePlan({ kind: 'fantasy_bgm', bgmId: 'bgm-1' }, VALID_USER_ID);
    expect(bgm.ok).toBe(true);
    if (bgm.ok) {
      expect(bgm.plan.requiresAdmin).toBe(true);
      expect(bgm.plan.keys).toEqual(['fantasy-bgm/bgm-1.mp3']);
    }

    const lessonVideo = resolveDeletePlan(
      { kind: 'lesson_video', r2Key: 'lesson-videos/l1/1_a.mp4' },
      VALID_USER_ID,
    );
    expect(lessonVideo.ok).toBe(true);
    if (lessonVideo.ok) {
      expect(lessonVideo.plan.requiresAdmin).toBe(true);
    }

    const badAttachment = resolveDeletePlan(
      { kind: 'lesson_attachment', r2Key: 'lesson-videos/l1/1_a.mp4' },
      VALID_USER_ID,
    );
    expect(badAttachment.ok).toBe(false);
  });
});
