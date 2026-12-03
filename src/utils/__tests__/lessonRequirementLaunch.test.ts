import { buildLessonRequirementLaunchHash } from '@/utils/lessonRequirementLaunch';
import type { LessonRequirementLaunchInput } from '@/utils/lessonRequirementLaunch';

const baseReq = (overrides: Partial<LessonRequirementLaunchInput> = {}): LessonRequirementLaunchInput => ({
  lesson_id: 'lesson-1',
  song_id: 'song-1',
  lesson_song_id: 'ls-1',
  clear_conditions: {
    key: 0,
    speed: 1,
    rank: 'S',
    count: 1,
    notation_setting: 'both',
  },
  ...overrides,
});

describe('buildLessonRequirementLaunchHash', () => {
  it('returns the input tutorial hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_input_tutorial: true,
      song_id: null,
    }));
    expect(hash).toContain('#defense-tutorial-lesson?');
    expect(hash).toContain('lessonId=lesson-1');
    expect(hash).toContain('lessonSongId=ls-1');
  });

  it('returns survival tutorial hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_survival_tutorial: true,
      survival_tutorial_script_id: 'onboarding-v1',
    }));
    expect(hash).toContain('#survival-tutorial-lesson?');
    expect(hash).toContain('lessonId=lesson-1');
    expect(hash).toContain('scriptId=onboarding-v1');
  });

  it('returns survival lesson hash with stage number', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_survival: true,
      survival_stage_number: 3,
      survival_map_category: 'basic',
    }));
    expect(hash).toContain('#survival-lesson?');
    expect(hash).toContain('stageNumber=3');
    expect(hash).toContain('mapCategory=basic');
  });

  it('returns null for balloon rush without stage id', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_balloon_rush: true,
    }));
    expect(hash).toBeNull();
  });

  it('returns video lesson hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_video_lesson: true,
      video_lesson_stage_id: 'vl-stage-1',
    }));
    expect(hash).toContain('#video-lesson?');
    expect(hash).toContain('stageId=vl-stage-1');
    expect(hash).toContain('lessonSongId=ls-1');
  });

  it('returns null for video lesson without stage id', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_video_lesson: true,
    }));
    expect(hash).toBeNull();
  });

  it('returns defense lesson hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_defense: true,
      defense_stage_id: 'df-stage-1',
    }));
    expect(hash).toContain('#defense-lesson?');
    expect(hash).toContain('stageId=df-stage-1');
    expect(hash).toContain('lessonSongId=ls-1');
  });

  it('returns null for defense without stage id', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_defense: true,
    }));
    expect(hash).toBeNull();
  });

  it('returns ear training lesson hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_ear_training: true,
      ear_training_stage_id: 'et-stage-1',
    }));
    expect(hash).toContain('#ear-training-lesson?');
    expect(hash).toContain('stageId=et-stage-1');
  });

  it('returns osmd timing adjustment tutorial hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_ear_training_tutorial: true,
      ear_training_tutorial_script_id: 'osmd-timing-adjustment-v1',
    }));
    expect(hash).toContain('#ear-training-timing-adjustment?');
    expect(hash).toContain('scriptId=osmd-timing-adjustment-v1');
    expect(hash).toContain('entry=quest');
    expect(hash).toContain('lessonId=lesson-1');
  });

  it('returns training goal set hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_training_goal_set: true,
      training_goal_set_id: 'goal-set-1',
      training_goal_set: { id: 'goal-set-1' },
    }));
    expect(hash).toContain('#training?');
    expect(hash).toContain('view=goal');
    expect(hash).toContain('goalSetId=goal-set-1');
    expect(hash).toContain('lessonId=lesson-1');
    expect(hash).not.toContain('coachingGoal=1');
    expect(hash).not.toContain('lessonSongId=');
  });

  it('scopes a coaching goal set launch to that lesson requirement', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_training_goal_set: true,
      training_goal_set_id: 'goal-set-1',
      coaching_only: true,
    }));
    expect(hash).toContain('coachingGoal=1');
    expect(hash).toContain('lessonSongId=ls-1');
    expect(hash).toContain('lessonId=lesson-1');
  });

  it('returns null for training goal set without id', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_training_goal_set: true,
    }));
    expect(hash).toBeNull();
  });

  it('preserves play map context on survival lesson hash', () => {
    const hash = buildLessonRequirementLaunchHash(baseReq({
      is_survival: true,
      survival_stage_number: 3,
      survival_map_category: 'basic',
    }), { playMapNodeId: 'node-1', playMapMode: 'defense' });
    expect(hash).toContain('#survival-lesson?');
    expect(hash).toContain('playMapNodeId=node-1');
    expect(hash).toContain('playMapMode=defense');
  });
});
