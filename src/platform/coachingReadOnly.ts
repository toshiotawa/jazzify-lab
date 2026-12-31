import { getSupabaseClient } from '@/platform/supabaseClient';

export const GUEST_COACHING_OWNER = '00000000-0000-0000-0000-000000000000';

export interface CoachingReadOnlyLesson {
  id: string;
  order_index: number;
  title: string;
  free_preview: boolean;
  unlocked: boolean;
  cleared: boolean;
}

interface CoachingReadOnlyDay {
  id: string;
  cycle: number;
  number: number;
  total_days?: number;
  date: string | null;
  goal: string;
  title: string;
  comment: string;
  tasks: { title: string; done: boolean; note: string }[];
}

interface CoachingReadOnlyCourse {
  id: string;
  title: string;
  category?: string;
  description?: string;
  lessons: CoachingReadOnlyLesson[];
}

export interface CoachingReadOnly {
  owner: string;
  archive: boolean;
  days: CoachingReadOnlyDay[];
  courses: CoachingReadOnlyCourse[];
  examples: string[];
}

interface CoachingFreePreviewQuizOption {
  id: string;
  label: string;
  label_en?: string | null;
}

interface CoachingFreePreviewQuizQuestion {
  id: string;
  prompt: string;
  prompt_en?: string | null;
  options: CoachingFreePreviewQuizOption[];
}

export interface CoachingFreePreviewSlide {
  id: string;
  course_id: string;
  order_index: number;
  title: string;
  title_en: string;
  blocks: Record<string, unknown>[];
  quiz_questions: CoachingFreePreviewQuizQuestion[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const readString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const readOptionalNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

const parseLesson = (item: unknown, index: number): CoachingReadOnlyLesson | null => {
  if (typeof item === 'string') {
    return {
      id: '',
      order_index: index + 1,
      title: item,
      free_preview: false,
      unlocked: false,
      cleared: false,
    };
  }
  if (!isRecord(item) || typeof item.title !== 'string') {
    return null;
  }
  return {
    id: readString(item.id),
    order_index: readOptionalNumber(item.order_index) ?? index + 1,
    title: item.title,
    free_preview: item.free_preview === true,
    unlocked: item.unlocked === true,
    cleared: item.cleared === true,
  };
};

const parseTask = (item: unknown): { title: string; done: boolean; note: string } | null => {
  if (!isRecord(item) || typeof item.title !== 'string') {
    return null;
  }
  return {
    title: item.title,
    done: item.done === true,
    note: readString(item.note),
  };
};

const parseDay = (item: unknown): CoachingReadOnlyDay | null => {
  if (!isRecord(item)) {
    return null;
  }
  const id = readString(item.id);
  const number = readOptionalNumber(item.number);
  const cycle = readOptionalNumber(item.cycle);
  if (!id || number === undefined || cycle === undefined) {
    return null;
  }
  const totalDays = readOptionalNumber(item.total_days);
  const tasks = Array.isArray(item.tasks)
    ? item.tasks
        .map(parseTask)
        .filter((task): task is { title: string; done: boolean; note: string } => task !== null)
    : [];
  return {
    id,
    cycle,
    number,
    ...(totalDays !== undefined ? { total_days: totalDays } : {}),
    date: typeof item.date === 'string' ? item.date : null,
    goal: readString(item.goal),
    title: readString(item.title),
    comment: readString(item.comment),
    tasks,
  };
};

const parseCourse = (item: unknown): CoachingReadOnlyCourse | null => {
  if (!isRecord(item) || typeof item.id !== 'string' || typeof item.title !== 'string') {
    return null;
  }
  const lessons = Array.isArray(item.lessons)
    ? item.lessons
        .map((lesson, index) => parseLesson(lesson, index))
        .filter((lesson): lesson is CoachingReadOnlyLesson => lesson !== null)
    : [];
  return {
    id: item.id,
    title: item.title,
    category: readString(item.category),
    description: readString(item.description),
    lessons,
  };
};

const parseCoachingReadOnly = (data: unknown): CoachingReadOnly | null => {
  if (
    !isRecord(data) ||
    typeof data.archive !== 'boolean' ||
    typeof data.owner !== 'string' ||
    !Array.isArray(data.days) ||
    !Array.isArray(data.courses) ||
    !Array.isArray(data.examples)
  ) {
    return null;
  }

  const days = data.days
    .map(parseDay)
    .filter((day): day is CoachingReadOnlyDay => day !== null);
  const courses = data.courses
    .map(parseCourse)
    .filter((course): course is CoachingReadOnlyCourse => course !== null);
  const examples = data.examples.filter((entry): entry is string => typeof entry === 'string');

  return {
    owner: data.owner,
    archive: data.archive,
    days,
    courses,
    examples,
  };
};

const parseQuizOption = (item: unknown): CoachingFreePreviewQuizOption | null => {
  if (!isRecord(item) || typeof item.id !== 'string' || typeof item.label !== 'string') {
    return null;
  }
  return {
    id: item.id,
    label: item.label,
    label_en: typeof item.label_en === 'string' ? item.label_en : null,
  };
};

const parseQuizQuestion = (item: unknown): CoachingFreePreviewQuizQuestion | null => {
  if (!isRecord(item) || typeof item.id !== 'string' || typeof item.prompt !== 'string') {
    return null;
  }
  const options = Array.isArray(item.options)
    ? item.options
        .map(parseQuizOption)
        .filter((opt): opt is CoachingFreePreviewQuizOption => opt !== null)
    : [];
  return {
    id: item.id,
    prompt: item.prompt,
    prompt_en: typeof item.prompt_en === 'string' ? item.prompt_en : null,
    options,
  };
};

const parseFreePreviewSlide = (data: unknown): CoachingFreePreviewSlide | null => {
  if (
    !isRecord(data) ||
    typeof data.id !== 'string' ||
    typeof data.course_id !== 'string' ||
    typeof data.title !== 'string'
  ) {
    return null;
  }
  const blocks = Array.isArray(data.blocks)
    ? data.blocks.filter((block): block is Record<string, unknown> => isRecord(block))
    : [];
  const quizQuestions = Array.isArray(data.quiz_questions)
    ? data.quiz_questions
        .map(parseQuizQuestion)
        .filter((q): q is CoachingFreePreviewQuizQuestion => q !== null)
    : [];

  return {
    id: data.id,
    course_id: data.course_id,
    order_index: readOptionalNumber(data.order_index) ?? 1,
    title: data.title,
    title_en: readString(data.title_en),
    blocks,
    quiz_questions: quizQuestions,
  };
};

export const fetchCoachingReadOnly = async (
  userId: string,
  english: boolean,
): Promise<CoachingReadOnly> => {
  const { data, error } = await getSupabaseClient()
    .rpc('fetch_coaching_read_only', { p_english: english });
  const parsed = parseCoachingReadOnly(data);
  if (error || !parsed || parsed.owner !== userId) {
    throw new Error('Unable to load coaching preview or history');
  }
  return parsed;
};

export const fetchCoachingFreePreviewSlide = async (
  slideId: string,
): Promise<CoachingFreePreviewSlide> => {
  const { data, error } = await getSupabaseClient()
    .rpc('fetch_coaching_free_preview_slide', { p_slide_id: slideId });
  const parsed = parseFreePreviewSlide(data);
  if (error || !parsed) {
    throw new Error('Unable to load free preview slide');
  }
  return parsed;
};
