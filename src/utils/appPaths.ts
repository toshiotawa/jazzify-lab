/** WEB版アプリ本体のベース pathname（iOS WebView も同じ） */
export const APP_BASE_PATH = '/main';

/** LP 専用 pathname（`/` のみ。末尾スラッシュは正規化前に来る可能性あり） */
export const isLandingPath = (path: string): boolean =>
  path === '/' || path === '';

/** アプリ本体 pathname（`/main` および将来の path routing 用 `/main/*`） */
export const isAppPath = (path: string): boolean =>
  path === APP_BASE_PATH || path.startsWith(`${APP_BASE_PATH}/`);

/** pathname 末尾スラッシュを除去（ルート `/` はそのまま） */
export const normalizePathname = (path: string): string =>
  path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;

/**
 * LegacyApp が扱う hash ベース（`#dashboard` 形式）。
 * LP セクションアンカー（`#features` 等）とは区別する。
 */
export const APP_HASH_BASES = new Set([
  '#dashboard',
  '#lessons',
  '#courses',
  '#course',
  '#lesson-detail',
  '#information',
  '#achievements',
  '#pricing',
  '#plan-comparison',
  '#account',
  '#mypage',
  '#coaching',
  '#coaching-info',
  '#login',
  '#admin-fantasy-bgm',
  '#admin-fantasy-stages',
  '#admin-survival',
  '#admin-code-run-map',
  '#admin-lesson-stages',
  '#admin-ear-training',
  '#admin-lessons',
  '#admin-challenges',
  '#admin-users',
  '#admin-announcements',
  '#admin-courses',
  '#admin-dayly-fantasy',
  '#admin-courses',
  '#ear-training-lesson',
  '#ear-training-tutorial-lesson',
  '#ear-training-timing-adjustment',
  '#fantasy',
  '#Story',
  '#survival',
  '#survival-lesson',
  '#survival-tutorial-lesson',
  '#defense-lesson',
  '#defense-tutorial-lesson',
  '#training',
  '#training-lesson',
  '#balloon-rush-lesson',
]);

/** hash からベース部分（クエリ除く）を取得 */
export const getHashBase = (hash: string): string => {
  if (!hash || hash === '#') return '';
  const base = hash.split('?')[0];
  return base.startsWith('#') ? base : `#${base}`;
};

/** LP（`/`）上のアプリ hash を `/main` へ逃がすべきか */
export const shouldRedirectLegacyAppHash = (pathname: string, hash: string): boolean => {
  if (!isLandingPath(normalizePathname(pathname))) return false;
  const base = getHashBase(hash);
  if (!base) return false;
  return APP_HASH_BASES.has(base);
};

/** `/main` + hash 形式の URL を組み立て */
export const buildAppUrl = (hash: string, search = ''): string => {
  const normalizedHash = hash.startsWith('#') ? hash : `#${hash}`;
  return `${APP_BASE_PATH}${search}${normalizedHash}`;
};

type RouteParamLocation = Pick<Location, 'search' | 'hash'>;

/** WEB path route の search を優先し、legacy hash query にフォールバック */
export const getAppRouteSearchParams = (
  location: RouteParamLocation = typeof window !== 'undefined'
    ? window.location
    : { search: '', hash: '' },
): URLSearchParams => {
  const searchRaw = location.search.startsWith('?')
    ? location.search.slice(1)
    : location.search;
  const fromSearch = new URLSearchParams(searchRaw);
  if ([...fromSearch.keys()].length > 0) {
    return fromSearch;
  }

  const hash = location.hash;
  const qIndex = hash.indexOf('?');
  if (qIndex >= 0) {
    return new URLSearchParams(hash.slice(qIndex + 1));
  }

  return fromSearch;
};
