import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/platform/supabaseClient', () => ({
  getSupabaseClient: () => ({
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    },
  }),
}));

vi.mock('@/stores/authStore', () => ({
  useAuthStore: {
    getState: vi.fn(() => ({ session: { access_token: 'store-jwt-token' } })),
  },
}));

import { useAuthStore } from '@/stores/authStore';
import {
  deleteLessonVideoByKey,
  uploadAvatar,
  uploadDiaryImage,
  uploadLessonVideo,
} from '@/platform/r2Storage';

const SRC_ROOT = path.resolve(process.cwd(), 'src');
const FORBIDDEN_CLIENT_PATTERNS = [
  'VITE_CLOUDFLARE_',
  '@aws-sdk/client-s3',
  '@aws-sdk/s3-request-presigner',
  '.r2.cloudflarestorage.com',
];

const collectTsFiles = (dirPath: string): string[] => {
  const results: string[] = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(fullPath));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      results.push(fullPath);
    }
  }
  return results;
};

describe('client R2 security guard', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== 'undefined') {
      delete window.__NATIVE_AUTH_TOKEN__;
    }
  });

  it('contains zero R2 credential env vars or S3 SDK imports anywhere in src/', () => {
    const files = collectTsFiles(SRC_ROOT);
    const hits: string[] = [];

    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const pattern of FORBIDDEN_CLIENT_PATTERNS) {
        if (content.includes(pattern)) {
          hits.push(`${path.relative(process.cwd(), filePath)} -> ${pattern}`);
        }
      }
    }

    expect(hits).toEqual([]);
  });

  it('requests presigned URL with JWT and PUTs file directly for diary image upload', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uploadUrl: 'https://acct.r2.cloudflarestorage.com/jazzify-assets/diary-images/u1/d1.webp?sig=1',
            key: 'diary-images/u1/d1.webp',
            publicUrl: 'https://jazzify-cdn.com/diary-images/u1/d1.webp',
            contentType: 'image/webp',
            cacheControl: 'public, max-age=31536000',
            fileName: 'd1.webp',
            expiresIn: 300,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['image-bytes'], 'photo.webp', { type: 'image/webp' });
    const url = await uploadDiaryImage(file, 'u1', 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');

    expect(url).toBe('https://jazzify-cdn.com/diary-images/u1/d1.webp');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [presignUrl, presignInit] = fetchMock.mock.calls[0];
    expect(presignUrl).toBe('/.netlify/functions/r2PresignUpload');
    expect(presignInit?.method).toBe('POST');
    expect(presignInit?.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer store-jwt-token',
    });

    const [putUrl, putInit] = fetchMock.mock.calls[1];
    expect(putUrl).toBe(
      'https://acct.r2.cloudflarestorage.com/jazzify-assets/diary-images/u1/d1.webp?sig=1',
    );
    expect(putInit?.method).toBe('PUT');
    expect(putInit?.headers).toEqual({
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000',
    });
    expect(putInit?.body).toBe(file);
  });

  it('falls back to iOS WebView __NATIVE_AUTH_TOKEN__ when store/session token is absent', async () => {
    vi.mocked(useAuthStore.getState).mockReturnValueOnce({
      session: null,
    } as ReturnType<typeof useAuthStore.getState>);
    window.__NATIVE_AUTH_TOKEN__ = 'ios-native-jwt';

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uploadUrl: 'https://acct.r2.cloudflarestorage.com/jazzify-assets/avatars/u1.png?sig=1',
            key: 'avatars/u1.png',
            publicUrl: 'https://jazzify-cdn.com/avatars/u1.png',
            contentType: 'image/png',
            cacheControl: 'public, max-age=31536000',
            fileName: 'u1.png',
            expiresIn: 300,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }));

    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['png-bytes'], 'avatar.png', { type: 'image/png' });
    const url = await uploadAvatar(file, 'u1');

    expect(url).toBe('https://jazzify-cdn.com/avatars/u1.png');
    const [, presignInit] = fetchMock.mock.calls[0];
    expect(presignInit?.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer ios-native-jwt',
    });
  });

  it('returns asset metadata for uploadLessonVideo and delegates deleteLessonVideoByKey to Functions', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            uploadUrl: 'https://acct.r2.cloudflarestorage.com/jazzify-assets/lesson-videos/l1/1_v.mp4?sig=1',
            key: 'lesson-videos/l1/1_v.mp4',
            publicUrl: 'https://jazzify-cdn.com/lesson-videos/l1/1_v.mp4',
            contentType: 'video/mp4',
            cacheControl: 'public, max-age=31536000',
            fileName: '1_v.mp4',
            expiresIn: 300,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    vi.stubGlobal('fetch', fetchMock);

    const file = new File(['video-bytes'], 'v.mp4', { type: 'video/mp4' });
    const uploaded = await uploadLessonVideo(file, 'l1');
    expect(uploaded).toEqual({
      url: 'https://jazzify-cdn.com/lesson-videos/l1/1_v.mp4',
      key: 'lesson-videos/l1/1_v.mp4',
      contentType: 'video/mp4',
      size: file.size,
      fileName: '1_v.mp4',
    });

    await deleteLessonVideoByKey(uploaded.key);
    const [delUrl, delInit] = fetchMock.mock.calls[2];
    expect(delUrl).toBe('/.netlify/functions/r2DeleteObject');
    expect(delInit?.method).toBe('POST');
    expect(delInit?.body).toBe(
      JSON.stringify({ kind: 'lesson_video', r2Key: 'lesson-videos/l1/1_v.mp4' }),
    );
  });
});
