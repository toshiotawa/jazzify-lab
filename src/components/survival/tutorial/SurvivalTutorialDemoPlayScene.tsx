import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import SurvivalGameScreen from '@/components/survival/SurvivalGameScreen';
import type { SurvivalScenarioHandle } from '@/components/survival/scenario/survivalScenarioHandle';
import {
  type SurvivalTutorialDemoStaffSnapshot,
} from '@/components/survival/tutorial/SurvivalTutorialDemoStaff';
import {
  anchoredDelayMs,
  buildDemoPlaySchedule,
  resolveDemoLineSpeaker,
} from '@/components/survival/tutorial/survivalTutorialDemoPlayScheduler';
import type { SurvivalTutorialV3Bindings } from '@/components/survival/tutorial/survivalTutorialV3Bindings';
import { SURVIVAL_TUTORIAL_V3_DIALOGUE_LINE_SECONDS } from '@/components/survival/tutorial/survivalTutorialV3Constants';
import {
  clearSurvivalTutorialV3LinePresentation,
  presentSurvivalTutorialV3Line,
  presentSurvivalTutorialV3ResolvedLine,
} from '@/components/survival/tutorial/survivalTutorialV3DialogueSpeaker';
import {
  mergeSurvivalTutorialV3Baseline,
  survivalTutorialDemoPlayIntroOverrides,
  survivalTutorialDemoPlayRevealOverrides,
} from '@/components/survival/tutorial/survivalTutorialV3Scenario';
import type { SurvivalTutorialScriptPayloadV3 } from '@/components/survival/tutorial/survivalTutorialV3ScriptTypes';
import { survivalTutorialLocalized } from '@/components/survival/tutorial/survivalTutorialV3Locales';
import { TUTORIAL_STAGE_DEFINITION } from '@/components/survival/tutorial/tutorialOnboardingChords';
import type { SurvivalTutorialSharedRuntime } from '@/components/survival/tutorial/survivalTutorialSharedRuntime';

type DemoScene = Extract<
  SurvivalTutorialScriptPayloadV3['scenes'][number],
  { type: 'demo_play' }
>;

const DUMMY_SURVIVAL_CONFIG = {
  difficulty: 'easy' as const,
  displayName: 'Tutorial Demo',
  description: '',
  descriptionEn: '',
  allowedChords: [] as readonly string[],
  enemySpawnRate: 3,
  enemySpawnCount: 2,
  enemyStatMultiplier: 0.5,
  expMultiplier: 0.5,
  itemDropRate: 0.1,
  bgmUrl: null as string | null,
};

const dialogueSpeakerOf = (
  line: { readonly speaker?: string },
): 'fai' | 'jajii' | 'narration' => {
  if (line.speaker === 'fai' || line.speaker === 'jajii' || line.speaker === 'narration') {
    return line.speaker;
  }
  return 'fai';
};

export interface SurvivalTutorialDemoPlaySceneProps {
  readonly script: SurvivalTutorialScriptPayloadV3;
  readonly scene: DemoScene;
  readonly bindings: SurvivalTutorialV3Bindings;
  readonly embeddedFullHeight: boolean;
  readonly onSceneComplete: () => void;
  readonly sharedRuntime?: SurvivalTutorialSharedRuntime;
  readonly sceneFrozen?: boolean;
}

export const SurvivalTutorialDemoPlayScene: React.FC<SurvivalTutorialDemoPlaySceneProps> = ({
  script,
  scene,
  bindings,
  embeddedFullHeight,
  onSceneComplete,
  sharedRuntime,
  sceneFrozen = false,
}) => {
  const bindingsRef = useRef(bindings);
  bindingsRef.current = bindings;

  const localJajiiSpeechTextRef = useRef('');
  const localFaiSpeechTextRef = useRef('');
  const localDemoStaffSnapshotRef = useRef<SurvivalTutorialDemoStaffSnapshot | null>(null);
  const tutorialJajiiSpeechTextRef = sharedRuntime?.tutorialJajiiSpeechTextRef ?? localJajiiSpeechTextRef;
  const tutorialFaiSpeechTextRef = sharedRuntime?.tutorialFaiSpeechTextRef ?? localFaiSpeechTextRef;
  const demoStaffSnapshotRef = sharedRuntime?.demoStaffSnapshotRef ?? localDemoStaffSnapshotRef;
  const windowMeasureRef = useRef<number | null>(null);
  const [localScenarioHandle, setLocalScenarioHandle] = useState<SurvivalScenarioHandle | null>(null);
  const scenarioHandle = sharedRuntime?.scenarioHandle ?? localScenarioHandle;

  const introHasJajii = useMemo(
    () => (scene.introLines ?? []).some((l) => dialogueSpeakerOf(l) === 'jajii'),
    [scene.introLines],
  );

  const baseline = useMemo(() => mergeSurvivalTutorialV3Baseline(script), [script]);
  const keyFifths = scene.keyFifths ?? 0;
  const introLineSeconds = SURVIVAL_TUTORIAL_V3_DIALOGUE_LINE_SECONDS;

  const linePresentationSink = useMemo(
    () => ({
      setCharacterText: (text: string) => {
        tutorialFaiSpeechTextRef.current = text;
        bindingsRef.current.setCharacterText('');
      },
      setNarrationText: (text: string) => {
        bindingsRef.current.setNarrationText(text);
      },
      setJajiiSpeechText: (text: string) => {
        tutorialJajiiSpeechTextRef.current = text;
      },
    }),
    [],
  );

  const updateStaffSnapshot = useCallback(
    (activeChordIndex: number | null, activeRollStepIndex: number | null = null) => {
      if (activeChordIndex !== null && scene.chords[activeChordIndex]) {
        windowMeasureRef.current = scene.chords[activeChordIndex].measureNumber;
      } else if (windowMeasureRef.current === null) {
        windowMeasureRef.current = scene.chords[0]?.measureNumber ?? 1;
      }
      demoStaffSnapshotRef.current = {
        chords: scene.chords,
        activeChordIndex,
        activeRollStepIndex,
        keyFifths,
        windowStartMeasure: windowMeasureRef.current ?? scene.chords[0]?.measureNumber ?? 1,
      };
    },
    [keyFifths, scene.chords],
  );

  const onSceneCompleteRef = useRef(onSceneComplete);
  onSceneCompleteRef.current = onSceneComplete;

  useEffect(() => {
    if (sceneFrozen) {
      return undefined;
    }
    const h = scenarioHandle;
    if (!h || scene.chords.length === 0) {
      return undefined;
    }

    const ac = new AbortController();
    const timers: number[] = [];
    let activeChordIndex: number | null = null;
    let activeRollStepIndex: number | null = null;
    let activeLineIndex: number | null = null;

    const scheduleTimeout = (delayMs: number, fn: () => void): void => {
      if (ac.signal.aborted) return;
      const id = window.setTimeout(() => {
        if (ac.signal.aborted) return;
        fn();
      }, Math.max(0, delayMs));
      timers.push(id);
    };

    const clearLine = (): void => {
      activeLineIndex = null;
      tutorialFaiSpeechTextRef.current = '';
      clearSurvivalTutorialV3LinePresentation(linePresentationSink);
    };

    const applyRollStep = (chordIndex: number, rollStepIndex: number): void => {
      const chord = scene.chords[chordIndex];
      if (!chord?.rollSteps?.[rollStepIndex]) return;
      activeChordIndex = chordIndex;
      activeRollStepIndex = rollStepIndex;
      const step = chord.rollSteps[rollStepIndex];
      updateStaffSnapshot(chordIndex, rollStepIndex);
      h.setDemoKeyboardHints(step.voicing);
      if (!scene.livePlayback) return;
      if (step.newVoicing.length > 0) {
        bindingsRef.current.playDemoSustainChordAudio?.(step.newVoicing);
      }
      if (step.newBass && step.newBass.length > 0) {
        bindingsRef.current.playDemoBassAudio?.(step.newBass);
      }
    };

    const setActiveChord = (index: number | null): void => {
      activeChordIndex = index;
      activeRollStepIndex = null;
      updateStaffSnapshot(index, null);
      if (index === null) {
        h.setDemoKeyboardHints([]);
        bindingsRef.current.releaseDemoSustainAudio?.();
        return;
      }
      const chord = scene.chords[index];
      if (!chord) return;
      if (chord.rollSteps && chord.rollSteps.length > 0) {
        applyRollStep(index, 0);
        return;
      }
      h.setDemoKeyboardHints(chord.voicing);
      if (scene.livePlayback) {
        if (chord.voicing.length > 0) {
          bindingsRef.current.playDemoChordAudio?.(chord.voicing);
        }
        if (chord.bass && chord.bass.length > 0) {
          bindingsRef.current.playDemoBassAudio?.(chord.bass);
        }
      }
    };

    const presentDemoLine = (lineIndex: number): void => {
      const line = scene.lines[lineIndex];
      if (!line) return;
      activeLineIndex = lineIndex;
      const speaker = resolveDemoLineSpeaker(line);
      const resolved = survivalTutorialLocalized(line, bindingsRef.current.locale ?? bindingsRef.current.isEnglishCopy);
      presentSurvivalTutorialV3ResolvedLine(
        line,
        resolved,
        speaker === 'fai' ? 'dialogue_only' : 'battle',
        linePresentationSink,
      );
    };

    const runIntro = async (): Promise<boolean> => {
      const introLines = scene.introLines ?? [];
      if (introLines.length === 0) {
        return true;
      }

      bindingsRef.current.stopDemoBgm?.();

      h.setOverrides(survivalTutorialDemoPlayIntroOverrides(baseline));
      updateStaffSnapshot(null);
      h.setDemoKeyboardHints([]);

      for (let i = 0; i < introLines.length; i += 1) {
        if (ac.signal.aborted) return false;
        const line = introLines[i];
        if (!line) continue;
        presentSurvivalTutorialV3Line(
          line,
          bindingsRef.current.locale ?? bindingsRef.current.isEnglishCopy,
          'dialogue_only',
          linePresentationSink,
        );
        await bindingsRef.current.waitForTapOrTimeout(introLineSeconds, ac.signal);
        if (ac.signal.aborted) return false;
      }

      clearLine();
      return !ac.signal.aborted;
    };

    const runDemo = (anchorTimeMs: number): void => {
      h.setOverrides(survivalTutorialDemoPlayRevealOverrides(baseline));
      updateStaffSnapshot(null);
      h.setDemoKeyboardHints([]);

      const schedule = buildDemoPlaySchedule(scene);

      for (const event of schedule) {
        const atSecondsMs = event.atSeconds * 1000;
        scheduleTimeout(anchoredDelayMs(atSecondsMs, performance.now() - anchorTimeMs), () => {
          if (event.kind === 'chord-start' && typeof event.chordIndex === 'number') {
            setActiveChord(event.chordIndex);
            return;
          }
          if (
            event.kind === 'roll-step-start' &&
            typeof event.chordIndex === 'number' &&
            typeof event.rollStepIndex === 'number'
          ) {
            applyRollStep(event.chordIndex, event.rollStepIndex);
            return;
          }
          if (event.kind === 'chord-end' && event.chordIndex === activeChordIndex) {
            setActiveChord(null);
            return;
          }
          if (event.kind === 'line-start' && typeof event.lineIndex === 'number') {
            presentDemoLine(event.lineIndex);
            return;
          }
          if (event.kind === 'line-end' && event.lineIndex === activeLineIndex) {
            clearLine();
            return;
          }
          if (event.kind === 'demo-end') {
            clearLine();
            setActiveChord(null);
            h.setDemoKeyboardHints([]);
            onSceneCompleteRef.current();
          }
        });
      }
    };

    const run = async (): Promise<void> => {
      const introOk = await runIntro();
      if (!introOk || ac.signal.aborted) return;
      await bindingsRef.current.startDemoBgmFromStart?.(scene);
      if (ac.signal.aborted) return;
      runDemo(performance.now());
    };

    void run();

    return () => {
      ac.abort();
      for (const id of timers) {
        window.clearTimeout(id);
      }
      clearLine();
      bindingsRef.current.releaseDemoSustainAudio?.();
      h.setDemoKeyboardHints([]);
      bindingsRef.current.setTapAdvanceCueVisible(false);
    };
  }, [
    baseline,
    introLineSeconds,
    linePresentationSink,
    scenarioHandle,
    scene,
    updateStaffSnapshot,
    sceneFrozen,
  ]);

  return sharedRuntime ? null : (
    <div className="relative h-full min-h-0 w-full bg-black">
      <SurvivalGameScreen
        key={`tutorial-v3-demo:${scene.bpm}:${scene.chords.length}`}
        difficulty="easy"
        hintMode
        stageDefinition={TUTORIAL_STAGE_DEFINITION}
        config={{
          ...DUMMY_SURVIVAL_CONFIG,
          allowedChords: [...DUMMY_SURVIVAL_CONFIG.allowedChords],
        }}
        embeddedFullHeight={embeddedFullHeight}
        survivalTutorialLayout={embeddedFullHeight}
        scenarioMode
        initialScenarioOverrides={survivalTutorialDemoPlayIntroOverrides(baseline)}
        tutorialDialogueJajii={introHasJajii}
        tutorialJajiiSpeechTextRef={tutorialJajiiSpeechTextRef}
        tutorialFaiSpeechTextRef={tutorialFaiSpeechTextRef}
        tutorialDemoStaffSnapshotRef={demoStaffSnapshotRef}
        onScenarioHandleReady={(x) => {
          setLocalScenarioHandle(x);
        }}
        onBackToSelect={() => bindingsRef.current.onExit()}
        onBackToMenu={() => bindingsRef.current.onExit()}
      />
    </div>
  );
};
