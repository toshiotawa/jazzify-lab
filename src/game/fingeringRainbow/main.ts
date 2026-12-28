import './style.css';
import { createRainbowAudio } from './audio';
import { formatShare, rainbowCopy, rainbowLocale } from './copy';
import { createKeyInput } from './input';
import { parseQuality, stageLayout } from './presentation';
import {
  isTrainingGroup,
  keysForPlay,
  soundingMidis,
  type TrainingGroup,
} from './rules';
import {
  createRun,
  currentNote,
  currentScale,
  guideTarget,
  judge,
  phraseNotes,
  resetRun,
  type RainbowRun,
} from './session';
import { drawStaff } from './staff';
import { createWorld, type RainbowWorld } from './world';

const byId = (id: string): HTMLElement => {
  const node = document.getElementById(id);
  if (!node) throw new Error(id);
  return node;
};

const asDialog = (id: string): HTMLDialogElement => {
  const node = byId(id);
  if (!(node instanceof HTMLDialogElement)) throw new Error(id);
  return node;
};

const locale = rainbowLocale(navigator.language || 'ja');
const copy = rainbowCopy(locale);
document.documentElement.lang = locale;
document.title = `${copy.title} | Jazzify`;

const params = new URLSearchParams(location.search);
const mode = params.get('mode') === 'practice' || params.get('mode') === 'challenge' ? params.get('mode') : 'demo';
const demo = mode === 'demo';
const practice = mode === 'practice';
const seconds = practice ? Number.POSITIVE_INFINITY : 60;
const groupParam = params.get('group');
const group: TrainingGroup | null = !demo && groupParam && isTrainingGroup(groupParam) ? groupParam : null;
const playKeys = keysForPlay(group);
const qualityParam = parseQuality(params.get('quality'));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const config = asDialog('config');
const menu = asDialog('menu');
const result = asDialog('result');
const promo = asDialog('promo');
const staff = byId('staff');
const status = byId('status');
const clock = byId('clock');
const scoreLabel = byId('score');
const startButton = byId('start');
const pauseButton = byId('pause');
const applyButton = byId('apply');

let welcome = true;
let running = false;
let paused = false;
let startedAt = 0;
let pausedAt = 0;
let lastClock = -1;
const run: RainbowRun = createRun(playKeys);
let world: RainbowWorld | null = null;
const input = createKeyInput();
const audio = createRainbowAudio();
let loading = false;

const applyStaticCopy = (): void => {
  pauseButton.setAttribute('aria-label', copy.pause);
  staff.setAttribute('data-label', copy.staff);
  staff.setAttribute('aria-label', copy.staff);
  startButton.textContent = copy.start;
  byId('exitSetup').setAttribute('aria-label', copy.close);
  byId('configTitle').textContent = copy.title;
  byId('playHint').textContent = copy.playHint;
  byId('menuTitle').textContent = copy.pause;
  byId('resume').textContent = copy.resume;
  byId('finish').textContent = copy.finish;
  byId('madeLabel').textContent = copy.made;
  byId('next').textContent = copy.next;
  byId('retry').textContent = copy.retry;
  byId('share').textContent = copy.share;
  byId('promoTitle').textContent = copy.promoTitle;
  byId('promoBody').textContent = copy.promoBody;
  const promoOpen = byId('promoOpen');
  promoOpen.textContent = copy.promoOpen;
  if (promoOpen instanceof HTMLAnchorElement) promoOpen.href = copy.promoHref;
  byId('back').textContent = copy.promoLater;
};

applyStaticCopy();

const notify = (type: string, payload: Record<string, string | number> = {}): void => {
  if (demo) return;
  const event = { type: `rainbow:${type}`, ...payload };
  if (parent !== window) parent.postMessage(event, location.origin);
};

const placeStaff = (): void => {
  const stage = stageLayout(window.innerWidth, window.innerHeight);
  document.documentElement.style.setProperty('--staff-x', `${stage.staff.x}px`);
  document.documentElement.style.setProperty('--staff-y', `${stage.staff.y}px`);
  document.documentElement.style.setProperty('--staff-w', `${stage.staff.width}px`);
  document.documentElement.style.setProperty('--staff-h', `${stage.staff.height}px`);
};

const showStaff = (): void => {
  drawStaff(staff, currentScale(run), phraseNotes(run), run.noteIndex);
};

const syncKeys = (): void => {
  if (!world) return;
  world.snapshot.mask = input.mask();
};

const armInput = (): void => {
  input.setTarget(guideTarget(run));
};

const resetPlay = (): void => {
  resetRun(run);
  scoreLabel.textContent = '0';
  showStaff();
  audio.stop();
  armInput();
  if (world) {
    world.snapshot.colors = 0;
    world.snapshot.fromRight = false;
    world.snapshot.matched = false;
    world.snapshot.mask = 0;
    world.snapshot.target = guideTarget(run);
    world.snapshot.flashMask = 0;
    world.snapshot.flashUntil = 0;
    world.snapshot.paused = false;
    world.snapshot.playing = false;
  }
  clock.textContent = practice ? '0:00' : '1:00';
  lastClock = -1;
  status.textContent = '';
};

const updateClock = (value: number): void => {
  if (value === lastClock) return;
  lastClock = value;
  clock.textContent = `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
};

const onKeysChanged = (): void => {
  syncKeys();
  if (!running || paused) return;
  const midi = currentNote(run).midi;
  const played = guideTarget(run);
  const outcome = judge(run, input.mask());
  if (outcome.matched) {
    input.releaseAll();
    armInput();
  }
  if (world) {
    world.snapshot.mask = input.mask();
    world.snapshot.matched = outcome.matched;
    world.snapshot.fromRight = outcome.rainbowDone ? outcome.fromRight : run.direction === 'down';
    world.snapshot.colors = outcome.rainbowDone ? 0 : outcome.colors;
    world.snapshot.target = guideTarget(run);
    if (outcome.matched) {
      world.snapshot.flashMask = played;
      world.snapshot.flashUntil = performance.now() + 200;
    } else if (world.snapshot.mask !== 0) {
      world.snapshot.flashUntil = 0;
    }
  }
  if (!outcome.matched) return;
  audio.play(midi);
  if (world) {
    if (outcome.sparkle) world.sparkle();
    if (outcome.rainbowDone) world.fadeRainbow(7, outcome.fromRight);
    world.snapshot.fromRight = run.direction === 'down';
  }
  scoreLabel.textContent = String(run.score);
  showStaff();
};

const sampleFrame = (now: number): void => {
  if (!running || paused) return;
  const elapsed = (now - startedAt) / 1000;
  updateClock(practice ? Math.floor(elapsed) : Math.max(0, Math.ceil(seconds - elapsed)));
  if (!practice && elapsed >= seconds) finish(true);
};

const showResultActions = (shareReady: boolean): void => {
  if (!demo) {
    byId('next').hidden = false;
    byId('retry').hidden = false;
    byId('share').hidden = false;
    return;
  }
  byId('next').hidden = shareReady;
  byId('retry').hidden = !shareReady;
  byId('share').hidden = !shareReady;
};

const startGame = (): void => {
  welcome = false;
  running = true;
  paused = false;
  input.clear();
  armInput();
  startButton.hidden = true;
  pauseButton.hidden = false;
  startedAt = performance.now();
  if (world) {
    world.snapshot.mask = 0;
    world.snapshot.target = guideTarget(run);
    world.snapshot.flashUntil = 0;
    world.snapshot.paused = false;
    world.snapshot.playing = true;
    world.setActive(true);
  }
  status.textContent = '';
  showStaff();
};

const loadSounds = async (): Promise<boolean> => {
  loading = true;
  applyButton.setAttribute('disabled', 'true');
  status.textContent = copy.loading;
  const ok = await audio.prepare(soundingMidis(playKeys));
  loading = false;
  applyButton.removeAttribute('disabled');
  status.textContent = ok ? '' : copy.loadFailed;
  return ok;
};

const finish = (timedOut = false): void => {
  if (!running) return;
  running = false;
  paused = false;
  audio.stop();
  pauseButton.hidden = true;
  if (world) {
    world.snapshot.playing = false;
    world.setActive(false);
  }
  byId('total').textContent = locale === 'ja' ? `${run.score} ${copy.total}` : String(run.score);
  byId('message').textContent = run.score >= 10 ? copy.resultHigh : run.score >= 6 ? copy.resultMid : run.score >= 1 ? copy.resultLow : copy.resultNone;
  showResultActions(false);
  result.showModal();
  if (practice || timedOut) notify('result', { score: run.score, mode: mode ?? 'demo', playId: `${Date.now()}` });
};

const resumePlay = (): void => {
  if (menu.open) menu.close();
  if (!running) return;
  const now = performance.now();
  startedAt += now - pausedAt;
  paused = false;
  if (world) {
    world.snapshot.paused = false;
    world.snapshot.playing = true;
    world.setActive(true);
  }
  void audio.resume();
};

const openSettings = (): void => {
  byId('configTitle').textContent = welcome ? copy.title : copy.settings;
  byId('exitSetup').hidden = !welcome || demo;
  byId('type').textContent = demo ? copy.challenge : `${copy.groups[group ?? 'demo'] ?? ''} ・ ${practice ? copy.practice : copy.live}`;
  applyButton.textContent = audio.ready() ? copy.start : audio.failed() ? copy.loadFailed : copy.loading;
  config.showModal();
};

applyButton.onclick = () => {
  void (async () => {
    if (loading) return;
    if (!audio.ready()) {
      const ok = await loadSounds();
      applyButton.textContent = ok ? copy.start : copy.loadFailed;
      if (!ok) return;
    }
    config.close();
    if (welcome) startGame();
  })();
};

byId('exitSetup').onclick = () => {
  audio.close();
  notify('close');
};
config.oncancel = (event) => {
  if (welcome) {
    event.preventDefault();
    if (!demo) byId('exitSetup').click();
  }
};

startButton.onclick = () => {
  welcome = true;
  startButton.hidden = true;
  openSettings();
};
pauseButton.onclick = () => {
  if (!running || paused) return;
  paused = true;
  pausedAt = performance.now();
  input.clear();
  armInput();
  syncKeys();
  if (world) {
    world.snapshot.paused = true;
    world.setActive(false);
  }
  void audio.suspend();
  menu.showModal();
};
byId('resume').onclick = () => resumePlay();
menu.oncancel = (event) => {
  event.preventDefault();
  resumePlay();
};
byId('finish').onclick = () => {
  menu.close();
  audio.stop();
  if (mode === 'challenge') {
    running = false;
    paused = false;
    audio.close();
    if (world) world.setActive(false);
    notify('close');
    return;
  }
  finish(false);
};
result.oncancel = (event) => event.preventDefault();
byId('retry').onclick = () => {
  result.close();
  input.clear();
  resetPlay();
  startButton.hidden = true;
  startGame();
};
byId('next').onclick = () => {
  if (!demo) {
    notify('close');
    return;
  }
  result.close();
  promo.showModal();
};
byId('back').onclick = () => {
  promo.close();
  showResultActions(true);
  result.showModal();
};
byId('share').onclick = () => {
  const text = formatShare(copy, run.score);
  if (demo) window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  else notify('share', { text });
};
promo.oncancel = (event) => {
  event.preventDefault();
};

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (!input.pressCode(event.code, event.repeat)) return;
  event.preventDefault();
  onKeysChanged();
});
window.addEventListener('keyup', (event) => {
  if (!input.releaseCode(event.code)) return;
  event.preventDefault();
  onKeysChanged();
});
window.addEventListener('blur', () => {
  input.clear();
  armInput();
  onKeysChanged();
});
window.addEventListener('pointerdown', (event) => {
  if (!world || !running || paused) return;
  if (event.target instanceof HTMLElement && event.target.closest('button, dialog')) return;
  const key = world.keyAt(event.clientX, event.clientY);
  if (!key) return;
  event.preventDefault();
  input.pointerDown(event.pointerId, key);
  onKeysChanged();
});
const endPointer = (event: PointerEvent): void => {
  input.pointerUp(event.pointerId);
  onKeysChanged();
};
window.addEventListener('pointerup', endPointer);
window.addEventListener('pointercancel', endPointer);
window.addEventListener('pagehide', () => {
  running = false;
  paused = false;
  audio.close();
  if (world) world.setActive(false);
});
window.addEventListener('resize', placeStaff);

const boot = async (): Promise<void> => {
  placeStaff();
  armInput();
  try {
    world = await createWorld(byId('world'), reducedMotion, sampleFrame);
  } catch {
    startButton.hidden = true;
    status.textContent = copy.displayFailed;
    return;
  }
  if (qualityParam) world.setQuality(qualityParam, true);
  else if (reducedMotion) world.setQuality('low', true);
  resetPlay();
  startButton.hidden = true;
  openSettings();
  void loadSounds().then((ok) => {
    applyButton.textContent = ok ? copy.start : copy.loadFailed;
  });
};

void boot();
