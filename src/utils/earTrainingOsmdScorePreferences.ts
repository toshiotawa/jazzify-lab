export const EAR_TRAINING_OSMD_USER_ZOOM_STORAGE_KEY = 'earTraining.osmd.userZoom';

export const EAR_TRAINING_OSMD_USER_ZOOM_MIN = 0.5;
export const EAR_TRAINING_OSMD_USER_ZOOM_MAX = 2;
export const EAR_TRAINING_OSMD_USER_ZOOM_STEP = 0.1;
export const EAR_TRAINING_OSMD_USER_ZOOM_DEFAULT = 1.9;
export const EAR_TRAINING_OSMD_USER_ZOOM_MOBILE_DEFAULT = 1;

export interface LoadEarTrainingOsmdUserZoomOptions {
  readonly mobileDefault?: boolean;
}

export const clampEarTrainingOsmdUserZoom = (value: number): number =>
  Math.min(
    EAR_TRAINING_OSMD_USER_ZOOM_MAX,
    Math.max(EAR_TRAINING_OSMD_USER_ZOOM_MIN, Math.round(value * 10) / 10),
  );

const resolveDefaultEarTrainingOsmdUserZoom = (
  options?: LoadEarTrainingOsmdUserZoomOptions,
): number => (
  options?.mobileDefault === true
    ? EAR_TRAINING_OSMD_USER_ZOOM_MOBILE_DEFAULT
    : EAR_TRAINING_OSMD_USER_ZOOM_DEFAULT
);

export const loadEarTrainingOsmdUserZoom = (
  options?: LoadEarTrainingOsmdUserZoomOptions,
): number => {
  const fallback = resolveDefaultEarTrainingOsmdUserZoom(options);
  if (typeof window === 'undefined') {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(EAR_TRAINING_OSMD_USER_ZOOM_STORAGE_KEY);
    if (raw === null) {
      return fallback;
    }
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      return fallback;
    }
    return clampEarTrainingOsmdUserZoom(parsed);
  } catch {
    return fallback;
  }
};

export const saveEarTrainingOsmdUserZoom = (value: number): void => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(
      EAR_TRAINING_OSMD_USER_ZOOM_STORAGE_KEY,
      String(clampEarTrainingOsmdUserZoom(value)),
    );
  } catch {
    // ignore quota / private mode
  }
};
