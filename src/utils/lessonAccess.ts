import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { Course, Lesson, LessonProgress, Profile } from '@/types';
import { courseDisplayTitle } from '@/utils/courseCopy';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { isSoftLandingCourse } from '@/utils/softLanding';

export type MembershipRank = Profile['rank'] | 'free';

const PREMIUM_RANKS: ReadonlySet<MembershipRank> = new Set([
  'premium',
  'platinum',
  'black',
  'coaching',
]);

const DEFAULT_RANK: MembershipRank = 'free';

const isPremiumRank = (rank?: MembershipRank | null): boolean => {
  if (!rank) {
    return false;
  }
  return PREMIUM_RANKS.has(rank);
};

const normalizeRank = (rank?: MembershipRank | null): MembershipRank => {
  if (!rank) {
    return DEFAULT_RANK;
  }
  return rank;
};

interface CourseAccessOptions {
  course: Course;
  userRank?: MembershipRank | null;
  completedCourseIds: string[];
  /** true のとき reason 文言と前提コース名を英語優先で組み立てる */
  isEnglishCopy?: boolean;
  audienceLocale?: AppLocale;
}

export type CourseAccessResult =
  | { kind: 'full'; canAccess: true }
  | { kind: 'soft_landing_preview'; canAccess: true; freeMaxBlockNumber: number }
  | { kind: 'denied'; canAccess: false; reason: string };

export const checkCoursePrerequisites = (
  course: Course,
  completedCourseIds: string[],
): boolean => {
  if (!course.prerequisites || course.prerequisites.length === 0) {
    return true;
  }
  return course.prerequisites.every((prerequisite) =>
    completedCourseIds.includes(prerequisite.prerequisite_course_id),
  );
};

type RankAccessKind = 'full' | 'soft_landing_preview' | 'denied';

const resolveRankAccessKind = (course: Course, rank: MembershipRank): RankAccessKind => {
  const requiresPremium = Boolean(course.premium_only);
  if (!requiresPremium) {
    return 'full';
  }
  if (isPremiumRank(rank)) {
    return 'full';
  }
  if (isSoftLandingCourse(course)) {
    return 'soft_landing_preview';
  }
  return 'denied';
};

export const resolveCourseAccess = ({
  course,
  userRank,
  completedCourseIds,
  isEnglishCopy = false,
  audienceLocale,
}: CourseAccessOptions): CourseAccessResult => {
  const rank = normalizeRank(userRank);
  const prerequisitesMet = checkCoursePrerequisites(course, completedCourseIds);
  const rankAccessKind = resolveRankAccessKind(course, rank);

  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, audienceLocale);

  if (rankAccessKind === 'denied') {
    return {
      kind: 'denied',
      canAccess: false,
      reason: translate(resolvedLocale, 'learning', 'lessonAccess.premiumRequired'),
    };
  }

  if (!prerequisitesMet) {
    const prerequisiteNames = course.prerequisites
      ?.map((p) => courseDisplayTitle(p.prerequisite_course, isEnglishCopy, resolvedLocale))
      .join(', ');

    return {
      kind: 'denied',
      canAccess: false,
      reason: prerequisiteNames
        ? translate(resolvedLocale, 'learning', 'lessonAccess.prerequisitesNamed', { names: prerequisiteNames })
        : translate(resolvedLocale, 'learning', 'lessonAccess.prerequisites'),
    };
  }

  if (rankAccessKind === 'soft_landing_preview') {
    return {
      kind: 'soft_landing_preview',
      canAccess: true,
      freeMaxBlockNumber: 1,
    };
  }

  return { kind: 'full', canAccess: true };
};

interface LessonAccessState {
  isUnlocked: boolean;
  isCompleted: boolean;
}

interface BlockAccessState {
  blockNumber: number;
  isUnlocked: boolean;
  isCompleted: boolean;
}

export interface LessonAccessGraph {
  lessonStates: Record<string, LessonAccessState>;
  blockStates: Record<number, BlockAccessState>;
}

interface LessonAccessOptions {
  lessons: Lesson[];
  progressMap: Record<string, Pick<LessonProgress, 'completed'> | undefined>;
  userRank?: MembershipRank | null;
  /**
   * メインクエスト用。true の場合は同一ブロック内も前のレッスン完了まで次をロックする。
   * 通常コースは従来通り、解放済みブロック内を自由に選べる。
   */
  enforceSequentialWithinBlocks?: boolean;
}

const sortLessonsForAccess = (lessons: Lesson[]): Lesson[] => {
  return [...lessons].sort((a, b) => {
    const blockA = a.block_number ?? 1;
    const blockB = b.block_number ?? 1;
    if (blockA !== blockB) {
      return blockA - blockB;
    }
    return a.order_index - b.order_index;
  });
};

const groupLessonsByBlock = (sortedLessons: Lesson[]): Map<number, Lesson[]> => {
  const blockMap = new Map<number, Lesson[]>();
  sortedLessons.forEach((lesson) => {
    const blockNumber = lesson.block_number ?? 1;
    const blockLessons = blockMap.get(blockNumber) ?? [];
    blockLessons.push(lesson);
    blockMap.set(blockNumber, blockLessons);
  });
  return blockMap;
};

const isBlockCompleted = (
  lessons: Lesson[],
  progressMap: Record<string, Pick<LessonProgress, 'completed'> | undefined>,
): boolean => {
  if (lessons.length === 0) {
    return false;
  }
  return lessons.every((lesson) => progressMap[lesson.id]?.completed === true);
};

export const buildLessonAccessGraph = ({
  lessons,
  progressMap,
  enforceSequentialWithinBlocks = false,
}: LessonAccessOptions): LessonAccessGraph => {
  const sortedLessons = sortLessonsForAccess(lessons);
  const blockMap = groupLessonsByBlock(sortedLessons);
  const blockNumbers = Array.from(blockMap.keys()).sort((a, b) => a - b);

  const lessonStates: Record<string, LessonAccessState> = {};
  const blockStates: Record<number, BlockAccessState> = {};

  blockNumbers.forEach((blockNumber, index) => {
    const blockLessons = blockMap.get(blockNumber) ?? [];
    const previousBlockNumber = blockNumbers[index - 1];
    const previousCompleted = index === 0 ? true : blockStates[previousBlockNumber]?.isCompleted === true;

    const blockUnlocked = index === 0 ? true : previousCompleted;
    const completed = isBlockCompleted(blockLessons, progressMap);

    blockStates[blockNumber] = {
      blockNumber,
      isUnlocked: blockUnlocked,
      isCompleted: completed,
    };

    blockLessons.forEach((lesson, lessonIndex) => {
      const completedLesson = progressMap[lesson.id]?.completed === true;
      const previousLesson = blockLessons[lessonIndex - 1];
      const previousLessonCompleted = previousLesson
        ? progressMap[previousLesson.id]?.completed === true
        : true;
      lessonStates[lesson.id] = {
        isUnlocked: blockUnlocked && (!enforceSequentialWithinBlocks || previousLessonCompleted || completedLesson),
        isCompleted: completedLesson,
      };
    });
  });

  return {
    lessonStates,
    blockStates,
  };
};

export const findDeepestUnlockedLesson = <TLesson extends { id: string }>(
  lessons: readonly TLesson[],
  isUnlocked: (lesson: TLesson) => boolean,
): TLesson | null => {
  for (let index = lessons.length - 1; index >= 0; index -= 1) {
    const lesson = lessons[index];
    if (isUnlocked(lesson)) {
      return lesson;
    }
  }
  return lessons[0] ?? null;
};
