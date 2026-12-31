import { STORAGE_KEY_CHECKOUT_RETURN_PATH } from '@/constants/storageKeys';

const PHRASE_LIBRARY_PATH = '/main/play/phrases';

const isPhraseLibraryPath = (path: string): boolean =>
  path === PHRASE_LIBRARY_PATH || path.startsWith(`${PHRASE_LIBRARY_PATH}/`) || path.startsWith(`${PHRASE_LIBRARY_PATH}?`);

/** 決済サイトへ移動する直前に、購入後に戻るフレーズを控える。フレーズ以外から来たときは前回の控えを消す。 */
export const rememberCheckoutReturn = (path: string | null): void => {
  try {
    if (path !== null && isPhraseLibraryPath(path)) {
      window.sessionStorage.setItem(STORAGE_KEY_CHECKOUT_RETURN_PATH, path);
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY_CHECKOUT_RETURN_PATH);
    }
  } catch {
    // 保存できない環境では、購入後もアカウント画面にとどまる。
  }
};

/** 利用権を確認できたあとに一度だけ使う。 */
export const takeCheckoutReturn = (): string | null => {
  try {
    const path = window.sessionStorage.getItem(STORAGE_KEY_CHECKOUT_RETURN_PATH);
    window.sessionStorage.removeItem(STORAGE_KEY_CHECKOUT_RETURN_PATH);
    return path !== null && isPhraseLibraryPath(path) ? path : null;
  } catch {
    return null;
  }
};
