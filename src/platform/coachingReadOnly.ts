import { getSupabaseClient } from '@/platform/supabaseClient';

export interface CoachingReadOnly {
  owner: string;
  archive: boolean;
  days: {
    id: string;
    cycle: number;
    number: number;
    date: string | null;
    goal: string;
    title: string;
    comment: string;
    tasks: { title: string; done: boolean; note: string }[];
  }[];
  courses: { id: string; title: string; lessons: string[] }[];
  examples: string[];
}

export const fetchCoachingReadOnly = async (userId: string, english: boolean): Promise<CoachingReadOnly> => {
  const { data, error } = await getSupabaseClient()
    .rpc('fetch_coaching_read_only', { p_english: english });
  if (error || !isCoachingReadOnly(data) || data.owner !== userId) {
    throw new Error('Unable to load coaching preview or history');
  }
  return data;
};

const isCoachingReadOnly = (data: unknown): data is CoachingReadOnly => {
  if (!data || typeof data !== 'object' || !('archive' in data) || typeof data.archive !== 'boolean'
    || !('owner' in data) || typeof data.owner !== 'string') return false;
  return 'days' in data && Array.isArray(data.days) &&
    'courses' in data && Array.isArray(data.courses) &&
    'examples' in data && Array.isArray(data.examples);
};
