import type { NavigateFunction } from 'react-router-dom';
import { isIOSWebView } from '@/utils/iosbridge';
import { isPestoIsolatedPath } from '@/utils/pitchInput/pestoIsolation';
import { APP_BASE_PATH, buildAppUrl, getHashBase, normalizePathname } from '@/utils/appPaths';
import { resolveCurrentAppHomePath } from '@/utils/appShell';

/** hash を正規化（先頭 `#` を保証） */
export const normalizeAppHash = (hash: string): string =>
  hash.startsWith('#') ? hash : `#${hash}`;

/**
 * WEB: pathname が `/main` でなければ `/main` + hash へ遷移。
 * iOS WebView: 従来通り hash のみ更新（pathname は既に `/main`）。
 */
const pathnameFromAppTarget = (target: string): string => {
  const withoutHash = target.split('#')[0];
  const pathOnly = withoutHash.split('?')[0];
  return normalizePathname(pathOnly);
};

/** 現在 pathname から target へ遷移すると COEP 境界を跨ぐか */
export const crossesPestoIsolationBoundary = (
  fromPathname: string,
  toTarget: string,
): boolean => {
  const from = normalizePathname(fromPathname);
  const to = pathnameFromAppTarget(toTarget);
  return isPestoIsolatedPath(from) !== isPestoIsolatedPath(to);
};

/**
 * legacy hash または path へ遷移。ゲーム境界では document 遷移、それ以外は SPA。
 */
export const appNavigateHash = (
  navigate: NavigateFunction,
  hash: string,
  options?: { replace?: boolean },
): void => {
  if (isIOSWebView()) {
    setAppHash(hash);
    return;
  }
  const target = hashToAppPath(hash);
  if (!target) {
    setAppHash(hash);
    return;
  }
  const replace = options?.replace ?? false;
  const fromPath = normalizePathname(window.location.pathname);
  if (crossesPestoIsolationBoundary(fromPath, target)) {
    if (replace) {
      window.location.replace(target);
    } else {
      window.location.assign(target);
    }
    return;
  }
  navigate(target, { replace });
};

/** path route へ SPA / document 遷移 */
export const appNavigatePath = (
  navigate: NavigateFunction,
  path: string,
  options?: { replace?: boolean },
): void => {
  const replace = options?.replace ?? false;
  if (isIOSWebView()) {
    navigate(path, { replace });
    return;
  }
  const pathAndSearch = path.includes('?') ? path : path.split('#')[0];
  if (crossesPestoIsolationBoundary(window.location.pathname, pathAndSearch)) {
    if (replace) {
      window.location.replace(pathAndSearch);
    } else {
      window.location.assign(pathAndSearch);
    }
    return;
  }
  navigate(pathAndSearch, { replace });
};

export const setAppHash = (hash: string): void => {
  const normalized = normalizeAppHash(hash);
  if (isIOSWebView()) {
    window.location.hash = normalized;
    return;
  }
  const pathname = normalizePathname(window.location.pathname);
  if (pathname === APP_BASE_PATH) {
    window.location.hash = normalized;
    return;
  }
  window.location.assign(buildAppUrl(normalized, window.location.search));
};

/** React Router navigate 用の `/main#...` パス */
export const appHashPath = (hash: string): string => buildAppUrl(normalizeAppHash(hash));

/** ログイン後の初期画面へ */
export const navigateToDashboardPath = (): string => resolveCurrentAppHomePath();

/** レッスン詳細へ（hash 互換） */
export const navigateToLessonDetailPath = (lessonId: string): string =>
  lessonDetailPath(lessonId);

/** レッスン詳細 path route */
export const lessonDetailPath = (lessonId: string): string =>
  `${APP_BASE_PATH}/lessons/${encodeURIComponent(lessonId)}`;

/** コース path route */
export const coursePath = (courseId: string): string =>
  `${APP_BASE_PATH}/courses/${encodeURIComponent(courseId)}`;

/** レッスン一覧 path route */
export const lessonsListPath = (): string => `${APP_BASE_PATH}/lessons`;

/** 目的別コース一覧 path route */
export const coursesListPath = (): string => `${APP_BASE_PATH}/courses`;

/** ダッシュボード path route */
export const dashboardPath = (): string => `${APP_BASE_PATH}/dashboard`;

/** legacy hash を WEB path route へ変換（iOS では null） */
export const hashToAppPath = (hash: string): string | null => {
  if (isIOSWebView()) return null;
  const base = getHashBase(hash);
  const query = hash.includes('?') ? hash.split('?').slice(1).join('?') : '';
  const search = query ? `?${query}` : '';
  const params = new URLSearchParams(query);

  switch (base) {
    case '#dashboard':
      return `${dashboardPath()}${search}`;
    case '#lessons':
      return coursesListPath();
    case '#courses':
      return coursesListPath();
    case '#play':
      return `${APP_BASE_PATH}/play${search}`;
    case '#course': {
      const id = params.get('id');
      if (!id) return null;
      params.delete('id');
      const remaining = params.toString();
      return `${coursePath(id)}${remaining ? `?${remaining}` : ''}`;
    }
    case '#lesson-detail': {
      const id = params.get('id');
      if (!id) return null;
      params.delete('id');
      const remaining = params.toString();
      return `${lessonDetailPath(id)}${remaining ? `?${remaining}` : ''}`;
    }
    case '#information':
      return `${APP_BASE_PATH}/information`;
    case '#achievements':
      return `${APP_BASE_PATH}/achievements`;
    case '#pricing':
      return `${APP_BASE_PATH}/pricing`;
    case '#plan-comparison':
      return `${APP_BASE_PATH}/plan-comparison`;
    case '#account':
      return `${APP_BASE_PATH}/account`;
    case '#mypage':
      return `${APP_BASE_PATH}/mypage`;
    case '#coaching':
      return `${APP_BASE_PATH}/coaching${search}`;
    case '#coaching-info':
      return `${APP_BASE_PATH}/coaching-info${search}`;
    case '#fantasy':
      return `${APP_BASE_PATH}/play/fantasy${search}`;
    case '#Story':
      return `${APP_BASE_PATH}/play/story${search}`;
    case '#code-run':
      return coursesListPath();
    case '#phrase-defense':
      return `${APP_BASE_PATH}/play${search}`;
    case '#survival':
      return `${APP_BASE_PATH}/play/survival${search}`;
    case '#training':
      return `${APP_BASE_PATH}/play/training${search}`;
    case '#training-lesson':
      return `${APP_BASE_PATH}/play/training-lesson${search}`;
    case '#defense-lesson':
      return `${APP_BASE_PATH}/play/defense${search}`;
    case '#defense-tutorial-lesson':
      return `${APP_BASE_PATH}/play/defense-tutorial${search}`;
    case '#survival-lesson':
      return `${APP_BASE_PATH}/play/survival-lesson${search}`;
    case '#survival-tutorial-lesson':
      return `${APP_BASE_PATH}/play/survival-tutorial${search}`;
    case '#balloon-rush-lesson':
      return `${APP_BASE_PATH}/play/balloon-rush${search}`;
    case '#ear-training-lesson':
      return `${APP_BASE_PATH}/play/ear-training${search}`;
    case '#ear-training-tutorial-lesson':
      return `${APP_BASE_PATH}/play/ear-training-tutorial${search}`;
    case '#ear-training-timing-adjustment':
      return `${APP_BASE_PATH}/play/ear-training-timing-adjustment${search}`;
    case '#video-lesson':
      return `${APP_BASE_PATH}/play/video-lesson${search}`;
    default:
      return null;
  }
};
