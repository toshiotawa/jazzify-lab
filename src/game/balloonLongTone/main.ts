import './style.css';
import { createBalloonAudio } from './audio';
import { balloonCopy, balloonLocale, categoryLabel, formatShare } from './copy';
import { parseQuality, stageLayout } from './presentation';
import { balloons, instruments, parseNote, targets, type Instrument, type WrittenNote } from './rules';
import { applyCombo, createRun, sampleRun, type BalloonRun } from './session';
import { drawStaff } from './staff';
import { createWorld, type BalloonWorld } from './world';

const byId = (id: string): HTMLElement => {
  const node = document.getElementById(id);
  if (!node) throw new Error(id);
  return node;
};

const asSelect = (id: string): HTMLSelectElement => {
  const node = byId(id);
  if (!(node instanceof HTMLSelectElement)) throw new Error(id);
  return node;
};

const asInput = (id: string): HTMLInputElement => {
  const node = byId(id);
  if (!(node instanceof HTMLInputElement)) throw new Error(id);
  return node;
};

const asDialog = (id: string): HTMLDialogElement => {
  const node = byId(id);
  if (!(node instanceof HTMLDialogElement)) throw new Error(id);
  return node;
};

const locale = balloonLocale(navigator.language || 'ja');
const copy = balloonCopy(locale);
document.documentElement.lang = locale;
document.title = `${copy.title} | Jazzify`;

const params = new URLSearchParams(location.search);
const mode = params.get('mode') === 'practice' || params.get('mode') === 'challenge' ? params.get('mode') : 'demo';
const demo = mode === 'demo';
const practice = mode === 'practice';
const seconds = practice ? Number.POSITIVE_INFINITY : demo ? 60 : Math.min(3600, Math.max(1, Math.floor(Number(params.get('seconds')) || 60)));
const custom = (params.get('notes') || '').split(',', 128).map(parseNote).filter((note): note is WrittenNote => note !== null && /[3-6]$/.test(note.label));
const categoryKey = params.get('category');
const category = demo ? 'demo' : categoryKey && ['white', 'black', 'mixed'].includes(categoryKey) ? categoryKey : null;
const random = !demo && params.get('order') === 'random';
const qualityParam = parseQuality(params.get('quality'));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const selector = asSelect('instrument');
const transpose = asSelect('transpose');
const octaves = asInput('octaves');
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
const listenButton = byId('listen');

let instrument: Instrument | null = category
  ? (instruments.find((item) => item.id === params.get('instrument')) ?? instruments.find((item) => item.id === 'flute') ?? null)
  : null;
let notes = custom;
let welcome = Boolean(category);
let running = false;
let paused = false;
let settingsFromPause = false;
let score = 0;
let combo = 0;
let startedAt = 0;
let pausedAt = 0;
let lastSample = 0;
let lastClock = -1;
let transitionUntil = 0;
let run: BalloonRun | null = null;
let world: BalloonWorld | null = null;
let wasListening = false;

const applyStaticCopy = (): void => {
  pauseButton.setAttribute('aria-label', copy.pause);
  staff.setAttribute('data-label', copy.staff);
  staff.setAttribute('aria-label', copy.staff);
  listenButton.setAttribute('aria-label', copy.listen);
  startButton.textContent = copy.start;
  byId('exitSetup').setAttribute('aria-label', copy.close);
  byId('configTitle').textContent = copy.title;
  byId('instrumentLabel').textContent = copy.instrument;
  byId('transposeLabel').textContent = copy.transpose;
  byId('octaveLabel').textContent = copy.octaves;
  byId('menuTitle').textContent = copy.pause;
  byId('resume').textContent = copy.resume;
  byId('settings').textContent = copy.settings;
  byId('finish').textContent = copy.finish;
  byId('inflatedLabel').textContent = copy.inflated;
  byId('next').textContent = copy.next;
  byId('retry').textContent = copy.retry;
  byId('share').textContent = copy.share;
  byId('promoTitle').textContent = copy.promoTitle;
  byId('promoBody').textContent = copy.promoBody;
  const promoOpen = byId('promoOpen');
  promoOpen.textContent = copy.promoOpen;
  if (promoOpen instanceof HTMLAnchorElement) promoOpen.href = copy.promoHref;
  byId('back').textContent = copy.promoBack;
  for (const option of Array.from(transpose.options)) {
    option.textContent = copy.transposeLabels[option.value] ?? option.textContent;
  }
};

applyStaticCopy();

const syncListen = (): void => {
  const show = running && !paused && !audio.pianoFailed();
  listenButton.hidden = !show;
  if (show && audio.pianoReady()) listenButton.removeAttribute('disabled');
  else listenButton.setAttribute('disabled', 'true');
};

const enableStart = (): void => {
  startButton.hidden = false;
  startButton.removeAttribute('disabled');
  pauseButton.hidden = true;
  listenButton.hidden = true;
};

const haltWorld = (): void => {
  if (!world) return;
  world.snapshot.paused = false;
  world.snapshot.playing = false;
  world.setActive(false);
};

const audio = createBalloonAudio(() => {
  running = false;
  paused = false;
  settingsFromPause = false;
  if (menu.open) menu.close();
  if (config.open && !welcome) config.close();
  resetRun();
  haltWorld();
  enableStart();
  if (world) world.setActive(true);
  status.textContent = copy.micLost;
});

if (instrument) {
  for (const item of instruments) {
    selector.add(new Option(copy.instruments[item.id] ?? item.label, item.id));
  }
  selector.value = instrument.id;
  transpose.value = String(instrument.transpose);
  notes = targets(instrument, category ?? 'demo', custom);
} else {
  transpose.value = params.get('transpose') || '0';
  if (!transpose.value) transpose.value = '0';
}
octaves.checked = demo || params.get('octaves') !== '0';
byId('instrumentRow').hidden = !category;

const notify = (type: string, payload: Record<string, string | number> = {}): void => {
  if (demo) return;
  const event = { type: `balloon:${type}`, ...payload };
  if (parent !== window) parent.postMessage(event, location.origin);
  const bridge = window as Window & { webkit?: { messageHandlers?: { balloon?: { postMessage: (value: unknown) => void } } } };
  bridge.webkit?.messageHandlers?.balloon?.postMessage(event);
};

const placeStaff = (): void => {
  const stage = stageLayout(window.innerWidth, window.innerHeight);
  document.documentElement.style.setProperty('--staff-x', `${stage.staff.x}px`);
  document.documentElement.style.setProperty('--staff-y', `${stage.staff.y}px`);
  document.documentElement.style.setProperty('--staff-w', `${stage.staff.width}px`);
  document.documentElement.style.setProperty('--staff-h', `${stage.staff.height}px`);
};

const soundingMidis = (): number[] => {
  const shift = Number(transpose.value);
  return notes.map((note) => note.midi + shift);
};

const loadPiano = (): void => {
  void audio.preparePiano(soundingMidis()).then(() => {
    syncListen();
  });
};

const describeSetup = (): void => {
  if (!category) return;
  const choice = instruments[selector.selectedIndex];
  if (!choice) return;
  const pool = targets(choice, category, custom);
  const shift = Number(transpose.value);
  const flat = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const sounding = (note: WrittenNote): string => `${flat[(note.midi + shift) % 12] ?? ''}${Math.floor((note.midi + shift) / 12) - 1}`;
  const apply = byId('apply');
  if (apply instanceof HTMLButtonElement) apply.disabled = pool.length === 0;
  byId('type').textContent = demo
    ? copy.challenge
    : `${categoryLabel(locale, category)} ・ ${practice ? copy.practice : `${copy.live} ${seconds}${locale === 'ja' ? '秒' : 's'}`}`;
  const first = pool[0];
  const last = pool[pool.length - 1];
  byId('written').textContent = !first || !last
    ? copy.emptyRange
    : demo ? pool.map((note) => note.label).join('  ') : `${first.label} ${copy.writtenRange} ${last.label}（${pool.length}）`;
  byId('concert').textContent = !first || !last
    ? ''
    : demo
      ? `${copy.concertRange} ${pool.map(sounding).join('  ')}`
      : `${copy.concertRange} ${sounding(first)} ${copy.writtenRange} ${sounding(last)}${category === 'white' ? ` ・ ${flat[(shift + 36) % 12] ?? ''} ${copy.concertKey}` : ''}`;
};

const pickNote = (): WrittenNote => {
  const note = notes[random ? Math.floor(Math.random() * notes.length) : score % notes.length];
  if (!note) throw new Error('note');
  return note;
};

const showNote = (): void => {
  if (!run) return;
  drawStaff(staff, run.note, instrument);
};

const resetRun = (): void => {
  score = 0;
  combo = 0;
  scoreLabel.textContent = '0';
  const style = balloons[0];
  run = createRun(pickNote(), 0, style?.seconds ?? 3);
  showNote();
  audio.stopNote();
  if (world) {
    world.snapshot.fraction = 0;
    world.snapshot.combo = 0;
    world.snapshot.remain = 1;
    world.snapshot.rainbow = false;
    world.snapshot.colorIndex = 0;
    world.snapshot.paused = false;
    world.snapshot.playing = false;
    world.resetSky();
  }
  clock.textContent = practice ? '0:00' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  lastClock = -1;
  enableStart();
  status.textContent = '';
};

const updateClock = (value: number): void => {
  if (value === lastClock) return;
  lastClock = value;
  clock.textContent = `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
};

const complete = (now: number, rainbow: boolean): void => {
  score += 1;
  scoreLabel.textContent = String(score);
  audio.stopNote();
  if (world && run) world.release(run.styleIndex, rainbow);
  const styleIndex = score % balloons.length;
  const style = balloons[styleIndex];
  run = createRun(pickNote(), styleIndex, style?.seconds ?? 3);
  showNote();
  if (world) {
    world.snapshot.fraction = 0;
    world.snapshot.rainbow = false;
    world.snapshot.colorIndex = styleIndex;
    world.snapshot.remain = 1;
    world.snapshot.combo = combo;
  }
  transitionUntil = now + 710;
  status.textContent = rainbow ? copy.rainbow : copy.done;
};

const sampleFrame = (now: number): void => {
  if (!running || paused) return;
  if (now - lastSample < 31) return;
  const elapsed = (now - startedAt) / 1000;
  const dt = Math.min(0.1, (Math.min(now, startedAt + seconds * 1000) - lastSample) / 1000);
  lastSample = now;
  updateClock(practice ? Math.floor(elapsed) : Math.max(0, Math.ceil(seconds - elapsed)));
  if (now >= transitionUntil && run) {
    const holding = audio.listening();
    if (holding) {
      wasListening = true;
      sampleRun(run, null, dt, Number(transpose.value), octaves.checked, true);
    } else {
      if (wasListening) {
        wasListening = false;
        audio.clearLatest();
      }
      const heard = audio.latest();
      const outcome = sampleRun(run, heard.pitch, dt, Number(transpose.value), octaves.checked);
      combo = applyCombo(combo, outcome);
      if (world) {
        world.snapshot.fraction = run.progress / run.duration;
        world.snapshot.cents = outcome.cents;
        world.snapshot.correct = outcome.correct;
        world.snapshot.remain = 1 - run.progress / run.duration;
        world.snapshot.combo = combo;
        world.snapshot.rainbow = outcome.rainbow;
      }
      if (outcome.completed) complete(now, outcome.rainbow);
      else if (outcome.correct) status.textContent = copy.keep;
      else if (heard.pitch === null) status.textContent = '';
      else status.textContent = copy.match;
    }
  }
  if (!practice && elapsed >= seconds) finish(true);
};

const begin = async (): Promise<void> => {
  startButton.setAttribute('disabled', 'true');
  status.textContent = copy.micPreparing;
  try {
    const started = await audio.start();
    if (!started) {
      if (!running && status.textContent === copy.micPreparing) enableStart();
      return;
    }
    running = true;
    paused = false;
    settingsFromPause = false;
    startButton.hidden = true;
    pauseButton.hidden = false;
    startedAt = lastSample = performance.now();
    transitionUntil = 0;
    audio.clearLatest();
    if (world) {
      world.snapshot.paused = false;
      world.snapshot.playing = true;
      world.setActive(true);
    }
    status.textContent = '';
    syncListen();
    loadPiano();
  } catch (error) {
    audio.stop();
    enableStart();
    const name = error instanceof Error ? error.name : '';
    const message = error instanceof Error ? error.message : '';
    status.textContent = message === 'unavailable'
      ? copy.micUnavailable
      : name === 'NotAllowedError'
        ? copy.micDenied
        : copy.micFailed;
  }
};

const finish = (timedOut = false): void => {
  if (!running) return;
  running = false;
  paused = false;
  audio.stop();
  pauseButton.hidden = true;
  listenButton.hidden = true;
  haltWorld();
  byId('total').textContent = locale === 'ja' ? `${score} ${copy.total}` : String(score);
  byId('message').textContent = score >= 10 ? copy.resultHigh : score >= 6 ? copy.resultMid : score >= 1 ? copy.resultLow : copy.resultNone;
  result.showModal();
  if (practice || timedOut) notify('result', { score, mode: mode ?? 'demo', playId: `${Date.now()}` });
};

const resumePlay = (): void => {
  if (menu.open) menu.close();
  if (!running) return;
  const now = performance.now();
  startedAt += now - pausedAt;
  transitionUntil += now - pausedAt;
  lastSample = now;
  paused = false;
  settingsFromPause = false;
  audio.clearLatest();
  if (world) {
    world.snapshot.paused = false;
    world.snapshot.playing = true;
    world.setActive(true);
  }
  void audio.resume();
  syncListen();
};

const openSettings = (): void => {
  byId('configTitle').textContent = welcome ? copy.title : copy.settings;
  byId('exitSetup').hidden = !welcome || demo;
  byId('apply').textContent = welcome ? copy.start : copy.close;
  byId('octaveRow').hidden = welcome;
  selector.disabled = running;
  byId('preview').hidden = !category;
  describeSetup();
  config.showModal();
};

selector.onchange = () => {
  const choice = instruments[selector.selectedIndex];
  if (choice) transpose.value = String(choice.transpose);
  describeSetup();
  if (running) loadPiano();
};
transpose.onchange = () => {
  describeSetup();
  if (running) loadPiano();
};

byId('apply').onclick = () => {
  if (category && !running) {
    instrument = instruments[selector.selectedIndex] ?? instrument;
    if (instrument && category) notes = targets(instrument, category, custom);
    resetRun();
  }
  config.close();
  if (running) loadPiano();
  if (welcome) {
    welcome = false;
    void begin();
  } else if (settingsFromPause && running && paused) {
    settingsFromPause = false;
    menu.showModal();
  }
};
byId('exitSetup').onclick = () => {
  audio.stop();
  notify('close');
};
config.oncancel = (event) => {
  if (welcome) {
    event.preventDefault();
    if (!demo) byId('exitSetup').click();
  } else {
    if (instrument) selector.value = instrument.id;
    if (settingsFromPause && running && paused) {
      settingsFromPause = false;
      menu.showModal();
    }
  }
};

startButton.onclick = () => { void begin(); };
listenButton.onclick = () => {
  if (!running || paused || !run || !audio.pianoReady() || audio.listening()) return;
  const midi = run.note.midi + Number(transpose.value);
  if (audio.playNote(midi)) audio.clearLatest();
};
pauseButton.onclick = () => {
  if (!running || paused) return;
  paused = true;
  pausedAt = performance.now();
  listenButton.hidden = true;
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
byId('settings').onclick = () => {
  menu.close();
  settingsFromPause = true;
  openSettings();
};
byId('finish').onclick = () => {
  menu.close();
  audio.stopNote();
  if (mode === 'challenge') {
    running = false;
    paused = false;
    audio.stop();
    haltWorld();
    notify('close');
    return;
  }
  finish(false);
};
result.oncancel = (event) => event.preventDefault();
byId('retry').onclick = () => {
  result.close();
  resetRun();
  void begin();
};
byId('next').onclick = () => {
  if (demo) promo.showModal();
  else notify('close');
};
byId('back').onclick = () => promo.close();
byId('share').onclick = () => {
  const text = formatShare(copy, score);
  if (demo) window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  else notify('share', { text });
};

window.addEventListener('pagehide', () => {
  running = false;
  paused = false;
  audio.stop();
  haltWorld();
});
window.addEventListener('resize', placeStaff);
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  running = false;
  paused = false;
  settingsFromPause = false;
  resetRun();
  haltWorld();
  enableStart();
  if (world) world.setActive(true);
});

const boot = async (): Promise<void> => {
  placeStaff();
  const host = byId('world');
  try {
    world = await createWorld(host, reducedMotion, sampleFrame);
  } catch {
    startButton.hidden = true;
    status.textContent = copy.displayFailed;
    return;
  }
  if (qualityParam) world.setQuality(qualityParam, true);
  else if (reducedMotion) world.setQuality('low', true);
  if (!category && notes.length === 0) {
    startButton.hidden = true;
    status.textContent = copy.noNotes;
    return;
  }
  if (notes.length) resetRun();
  if (welcome) openSettings();
};

void boot();
