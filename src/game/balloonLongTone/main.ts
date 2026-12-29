import './style.css';
import { createBalloonAudio } from './audio';
import {
  balloonCopy,
  balloonDemoCtaHref,
  balloonDemoHeadline,
  balloonDemoShowsStory,
  balloonLocale,
  categoryLabel,
  formatShare,
} from './copy';
import {
  canSkipMicTest,
  emptyMicHold,
  heardNoteLabel,
  meterLevel,
  nearestHeardMidi,
  nextMicHold,
  type MicHold,
} from './mic';
import { createBalloonKeyboard, type BalloonKeyboard } from './keyboard';
import { parseQuality, stageLayout } from './presentation';
import {
  CONCERT_KEYBOARD_HEIGHT,
  concertKeyboardRangeForFirstMidi,
  foldMidiToConcertKeyboard,
} from '../../utils/concertKeyboard';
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
const staff = byId('staff');
const status = byId('status');
const clock = byId('clock');
const scoreLabel = byId('score');
const startButton = byId('start');
const pauseButton = byId('pause');
const listenButton = byId('listen');
const applyButton = byId('apply');
const micTest = byId('micTest');
const meter = byId('meter');
const heardNote = byId('heardNote');
const micTestStatus = byId('micTestStatus');
const meterBars = Array.from(meter.children);

let instrument: Instrument | null = category
  ? (instruments.find((item) => item.id === params.get('instrument')) ?? instruments.find((item) => item.id === 'flute') ?? null)
  : null;
let notes = custom;
let welcome = true;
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
let micHold: MicHold = emptyMicHold();
let lastMicAt = 0;
let preparing = false;
type DemoInput = 'voice' | 'touch';
let demoInput: DemoInput = 'voice';
let usedMic = false;
let keyboard: BalloonKeyboard | null = null;
let lastHighlight: number | null = null;
const demoInset = demo ? CONCERT_KEYBOARD_HEIGHT : 0;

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
  byId('micTestTitle').textContent = copy.micTest;
  byId('inputVoice').textContent = copy.inputVoice;
  byId('inputTouch').textContent = copy.inputTouch;
  byId('micHelpTitle').textContent = copy.micHelpTitle;
  byId('micHelp1').textContent = copy.micHelp1;
  byId('micHelp2').textContent = copy.micHelp2;
  byId('menuTitle').textContent = copy.pause;
  byId('resume').textContent = copy.resume;
  byId('settings').textContent = copy.settings;
  byId('finish').textContent = copy.finish;
  byId('inflatedLabel').textContent = copy.inflated;
  byId('next').textContent = copy.next;
  byId('retry').textContent = copy.retry;
  byId('share').textContent = copy.share;
  for (const option of Array.from(transpose.options)) {
    option.textContent = copy.transposeLabels[option.value] ?? option.textContent;
  }
};

applyStaticCopy();

const setMeter = (level: number): void => {
  for (let i = 0; i < meterBars.length; i++) {
    meterBars[i]?.classList.toggle('on', i < level);
  }
};

const touchDemo = (): boolean => demo && demoInput === 'touch';

const syncInputChoice = (): void => {
  const row = byId('inputChoice');
  row.hidden = !demo || !welcome;
  byId('inputVoice').classList.toggle('on', demoInput === 'voice');
  byId('inputTouch').classList.toggle('on', demoInput === 'touch');
  byId('micHelp').hidden = !demo || !welcome || demoInput !== 'voice';
  micTest.hidden = !welcome || touchDemo();
};

const syncApply = (): void => {
  if (!(applyButton instanceof HTMLButtonElement)) return;
  if (!welcome) {
    applyButton.disabled = false;
    applyButton.textContent = copy.close;
    return;
  }
  if (preparing) {
    applyButton.disabled = true;
    applyButton.textContent = copy.micPreparing;
    return;
  }
  if (touchDemo()) {
    applyButton.textContent = copy.gameStart;
    applyButton.disabled = notes.length === 0;
    return;
  }
  if (!audio.live()) {
    applyButton.disabled = false;
    applyButton.textContent = copy.permit;
    return;
  }
  applyButton.textContent = copy.gameStart;
  applyButton.disabled = !micHold.passed || notes.length === 0;
};

const showMicIdle = (): void => {
  setMeter(0);
  heardNote.textContent = '';
  micTestStatus.textContent = '';
  syncApply();
};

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

const resetMicTest = (): void => {
  micHold = emptyMicHold();
  lastMicAt = 0;
  preparing = false;
  showMicIdle();
};

const onMicFrame = (frame: { pitch: number | null; rms: number }): void => {
  if (!welcome || !config.open || preparing || !audio.live()) return;
  setMeter(meterLevel(frame.rms));
  const now = performance.now();
  const dtMs = lastMicAt === 0 ? 0 : now - lastMicAt;
  lastMicAt = now;
  micHold = nextMicHold(micHold, frame.pitch, dtMs);
  if (micHold.passed && micHold.midi !== null) {
    heardNote.textContent = heardNoteLabel(micHold.midi, locale);
    micTestStatus.textContent = copy.micHeard;
  } else if (frame.pitch !== null && Number.isFinite(frame.pitch)) {
    heardNote.textContent = heardNoteLabel(nearestHeardMidi(frame.pitch), locale);
    micTestStatus.textContent = copy.micPrompt;
  } else if (!micHold.passed) {
    heardNote.textContent = '';
    micTestStatus.textContent = copy.micPrompt;
  }
  syncApply();
};

const audio = createBalloonAudio(() => {
  running = false;
  paused = false;
  settingsFromPause = false;
  micHold = emptyMicHold();
  lastMicAt = 0;
  preparing = false;
  if (menu.open) menu.close();
  if (result.open) result.close();
  resetRun();
  haltWorld();
  enableStart();
  if (world) world.setActive(true);
  status.textContent = copy.micLost;
  if (config.open) showMicIdle();
}, onMicFrame);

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
  const stage = stageLayout(window.innerWidth, window.innerHeight, demoInset);
  document.documentElement.style.setProperty('--staff-x', `${stage.staff.x}px`);
  document.documentElement.style.setProperty('--staff-y', `${stage.staff.y}px`);
  document.documentElement.style.setProperty('--staff-w', `${stage.staff.width}px`);
  document.documentElement.style.setProperty('--staff-h', `${stage.staff.height}px`);
};

const firstSoundingMidi = (): number => {
  const choice = category ? instruments[selector.selectedIndex] : instrument;
  const pool = choice && category ? targets(choice, category, custom) : notes;
  const first = pool[0] ?? notes[0];
  if (!first) return 60;
  return first.midi + Number(transpose.value);
};

const soundingMidis = (): number[] => {
  const shift = Number(transpose.value);
  const sounding = notes.map((note) => note.midi + shift);
  if (!demo) return sounding;
  const range = concertKeyboardRangeForFirstMidi(firstSoundingMidi());
  for (let midi = range.minMidi; midi <= range.maxMidi; midi += 1) sounding.push(midi);
  return sounding;
};

const syncKeyboardRange = (): void => {
  keyboard?.setStartMidi(firstSoundingMidi());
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
  syncKeyboardRange();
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
    const keyPitch = keyboard?.heldPitch() ?? null;
    const holding = keyPitch === null && audio.listening();
    if (holding) {
      wasListening = true;
      sampleRun(run, null, dt, Number(transpose.value), octaves.checked, true);
    } else {
      if (wasListening) {
        wasListening = false;
        audio.clearLatest();
      }
      const heard = keyPitch === null ? audio.latest() : { pitch: keyPitch, rms: 1 };
      const highlight = heard.pitch === null
        ? null
        : foldMidiToConcertKeyboard(heard.pitch, firstSoundingMidi());
      if (highlight !== lastHighlight) {
        lastHighlight = highlight;
        keyboard?.highlight(highlight);
      }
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

const applyDemoResult = (): void => {
  const story = byId('demoStory');
  if (!demo) {
    story.hidden = true;
    byId('inflatedLabel').hidden = false;
    byId('total').hidden = false;
    byId('resultMicHelp').hidden = true;
    return;
  }
  byId('next').hidden = true;
  byId('retry').hidden = false;
  byId('share').hidden = false;
  byId('share').textContent = copy.demoShare;
  byId('inflatedLabel').hidden = true;
  byId('total').hidden = true;
  byId('resultMicHelp').hidden = !usedMic;
  byId('resultMicHelpTitle').textContent = copy.micHelpTitle;
  byId('resultMicHelp1').textContent = copy.micHelp1;
  byId('resultMicHelp2').textContent = copy.micHelp2;
  if (balloonDemoShowsStory(score)) {
    byId('message').textContent = balloonDemoHeadline(copy, score);
    story.hidden = false;
    byId('demoBody1').textContent = copy.demoBody1;
    byId('demoBody2').textContent = copy.demoBody2;
    byId('demoBody3').textContent = copy.demoBody3;
    const demoCta = byId('demoCta');
    demoCta.textContent = copy.demoCta;
    if (demoCta instanceof HTMLAnchorElement) {
      demoCta.href = balloonDemoCtaHref(params.get('cta'), location.origin, copy.promoHref);
      demoCta.target = params.get('cta') === 'signup' ? '_top' : '_blank';
    }
    return;
  }
  byId('message').textContent = copy.resultNone;
  story.hidden = true;
};

const showResultActions = (_shareReady: boolean): void => {
  if (!demo) {
    byId('next').hidden = false;
    byId('retry').hidden = false;
    byId('share').hidden = false;
    return;
  }
  applyDemoResult();
};

const startGame = (): void => {
  if (touchDemo()) {
    if (!audio.outputReady()) return;
  } else if (!audio.live() || !micHold.passed) {
    return;
  }
  welcome = false;
  running = true;
  paused = false;
  settingsFromPause = false;
  usedMic = !touchDemo();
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
  document.body.classList.toggle('demo-play', demo);
  syncKeyboardRange();
  keyboard?.setVisible(demo);
  lastHighlight = null;
  syncListen();
  loadPiano();
};

const micErrorText = (error: unknown): string => {
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : '';
  if (message === 'unavailable') return copy.micUnavailable;
  if (name === 'NotAllowedError') return copy.micDenied;
  return copy.micFailed;
};

const permitMic = async (): Promise<void> => {
  if (preparing) return;
  preparing = true;
  micTestStatus.textContent = copy.micPreparing;
  status.textContent = copy.micPreparing;
  syncApply();
  try {
    const ready = await audio.prepare();
    preparing = false;
    if (!ready) {
      if (!audio.live()) showMicIdle();
      return;
    }
    lastMicAt = 0;
    micTestStatus.textContent = micHold.passed ? copy.micHeard : copy.micPrompt;
    status.textContent = '';
    loadPiano();
    syncApply();
  } catch (error) {
    preparing = false;
    audio.stop();
    resetMicTest();
    micTestStatus.textContent = micErrorText(error);
    status.textContent = micErrorText(error);
    enableStart();
  }
};

const finish = (timedOut = false): void => {
  if (!running) return;
  running = false;
  paused = false;
  audio.stopNote();
  pauseButton.hidden = true;
  listenButton.hidden = true;
  keyboard?.setVisible(false);
  document.body.classList.remove('demo-play');
  haltWorld();
  byId('total').textContent = locale === 'ja' ? `${score} ${copy.total}` : String(score);
  byId('message').textContent = score >= 10 ? copy.resultHigh : score >= 6 ? copy.resultMid : score >= 1 ? copy.resultLow : copy.resultNone;
  showResultActions(false);
  if (demo) applyDemoResult();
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
  byId('octaveRow').hidden = welcome;
  selector.disabled = running;
  byId('preview').hidden = !category;
  syncInputChoice();
  describeSetup();
  if (welcome) {
    if (audio.live() && micHold.passed) {
      micTestStatus.textContent = copy.micHeard;
      if (micHold.midi !== null) heardNote.textContent = heardNoteLabel(micHold.midi, locale);
    } else if (audio.live()) {
      micTestStatus.textContent = copy.micPrompt;
    } else {
      showMicIdle();
    }
  }
  syncApply();
  config.showModal();
};

selector.onchange = () => {
  const choice = instruments[selector.selectedIndex];
  if (choice) transpose.value = String(choice.transpose);
  describeSetup();
  if (audio.live()) loadPiano();
};
transpose.onchange = () => {
  describeSetup();
  if (audio.live()) loadPiano();
};

const startTouchDemo = async (): Promise<void> => {
  if (preparing) return;
  preparing = true;
  syncApply();
  const ready = await audio.prepareOutput();
  preparing = false;
  if (!ready) {
    syncApply();
    return;
  }
  if (category) {
    instrument = instruments[selector.selectedIndex] ?? instrument;
    if (instrument && category) notes = targets(instrument, category, custom);
    resetRun();
  }
  loadPiano();
  config.close();
  startGame();
};

applyButton.onclick = () => {
  if (welcome) {
    if (touchDemo()) {
      void startTouchDemo();
      return;
    }
    if (!audio.live()) {
      void permitMic();
      return;
    }
    if (!micHold.passed) return;
    if (category) {
      instrument = instruments[selector.selectedIndex] ?? instrument;
      if (instrument && category) notes = targets(instrument, category, custom);
      resetRun();
    }
    config.close();
    startGame();
    return;
  }
  if (category && !running) {
    instrument = instruments[selector.selectedIndex] ?? instrument;
    if (instrument && category) notes = targets(instrument, category, custom);
    resetRun();
  }
  config.close();
  if (running) loadPiano();
  if (settingsFromPause && running && paused) {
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

startButton.onclick = () => {
  welcome = true;
  startButton.hidden = true;
  openSettings();
};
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
  if (touchDemo() && audio.outputReady()) {
    startButton.hidden = true;
    startGame();
    return;
  }
  if (canSkipMicTest(audio.live(), micHold.passed)) {
    startButton.hidden = true;
    startGame();
    return;
  }
  welcome = true;
  startButton.hidden = true;
  openSettings();
};
byId('next').onclick = () => {
  if (!demo) {
    notify('close');
    return;
  }
};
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
  welcome = true;
  resetMicTest();
  resetRun();
  haltWorld();
  startButton.hidden = true;
  if (world) world.setActive(true);
  openSettings();
});

const boot = async (): Promise<void> => {
  placeStaff();
  const host = byId('world');
  try {
    world = await createWorld(host, reducedMotion, sampleFrame, demoInset);
    if (demo) {
      keyboard = createBalloonKeyboard(byId('keyboard'), (pitch) => {
        if (!running || paused) return;
        if (pitch === null) {
          audio.stopNote();
          lastHighlight = null;
          keyboard?.highlight(null);
          return;
        }
        audio.playKeyNote(pitch);
        lastHighlight = foldMidiToConcertKeyboard(pitch, firstSoundingMidi());
        keyboard?.highlight(pitch);
      });
      keyboard.setVisible(false);
      byId('inputVoice').onclick = () => {
        demoInput = 'voice';
        syncInputChoice();
        syncApply();
      };
      byId('inputTouch').onclick = () => {
        demoInput = 'touch';
        syncInputChoice();
        syncApply();
      };
    }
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
  syncKeyboardRange();
  startButton.hidden = true;
  openSettings();
};

void boot();
