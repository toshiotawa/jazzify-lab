interface CoachingCourseDisplay {
  readonly category: string;
  readonly number: string | null;
  readonly shortTitle: string;
  readonly compactTitle: string;
}

interface CoachingCourseGroupItem<T> {
  readonly item: T;
  readonly display: CoachingCourseDisplay;
}

interface CoachingCourseGroup<T> {
  readonly key: string;
  readonly category: string;
  readonly items: readonly CoachingCourseGroupItem<T>[];
}

const LEADING_NUMBER_PATTERN = /^(\d+)\s*[.．:：\-–—]\s*(.+)$/;
const FALLBACK_CATEGORY_NUMBER_PATTERN = /^(.+?)(?:コース|\s+Course)?\s*(\d+)\s*[.．:：]\s*(.+)$/i;
const TRAILING_COURSE_SUFFIX_PATTERN = /(?:コース|\s+Course)$/i;
const LEADING_COURSE_SUFFIX_PATTERN = /^(?:コース|Course\b)\s*/i;
const LEADING_SEPARATOR_PATTERN = /^[\s:：.．\-–—/・]+/;

const stripCategoryPrefix = (title: string, category: string): string => {
  if (!category) {
    return title;
  }
  const titleLower = title.toLowerCase();
  const categoryLower = category.toLowerCase();
  if (!titleLower.startsWith(categoryLower)) {
    return title;
  }
  let rest = title.slice(category.length).trimStart();
  rest = rest.replace(LEADING_COURSE_SUFFIX_PATTERN, '').trimStart();
  rest = rest.replace(LEADING_SEPARATOR_PATTERN, '').trimStart();
  return rest.length > 0 ? rest : title;
};

const extractLeadingNumber = (text: string): { number: string | null; shortTitle: string } => {
  const match = LEADING_NUMBER_PATTERN.exec(text);
  if (!match) {
    return { number: null, shortTitle: text };
  }
  const number = match[1];
  const shortTitle = match[2].trim();
  if (!shortTitle) {
    return { number: null, shortTitle: text };
  }
  return { number, shortTitle };
};

export const resolveCoachingCourseDisplay = (input: {
  readonly title: string;
  readonly category?: string | null;
}): CoachingCourseDisplay => {
  const trimmedTitle = input.title.trim();
  const explicitCategory = (input.category ?? '').trim();

  if (explicitCategory) {
    const stripped = stripCategoryPrefix(trimmedTitle, explicitCategory);
    const { number, shortTitle } = extractLeadingNumber(stripped);
    return {
      category: explicitCategory,
      number,
      shortTitle,
      compactTitle: number ? `${number}. ${shortTitle}` : shortTitle,
    };
  }

  const fallbackMatch = FALLBACK_CATEGORY_NUMBER_PATTERN.exec(trimmedTitle);
  if (fallbackMatch) {
    const rawCategory = fallbackMatch[1].trim().replace(TRAILING_COURSE_SUFFIX_PATTERN, '').trim();
    const number = fallbackMatch[2];
    const shortTitle = fallbackMatch[3].trim();
    if (rawCategory.length > 0 && !/^\d+$/.test(rawCategory) && shortTitle.length > 0) {
      return {
        category: rawCategory,
        number,
        shortTitle,
        compactTitle: `${number}. ${shortTitle}`,
      };
    }
  }

  return {
    category: '',
    number: null,
    shortTitle: trimmedTitle,
    compactTitle: trimmedTitle,
  };
};

export const groupCoachingCourses = <T>(
  items: readonly T[],
  getMeta: (item: T) => { readonly title: string; readonly category?: string | null },
): CoachingCourseGroup<T>[] => {
  const groups: Array<{
    key: string;
    category: string;
    items: CoachingCourseGroupItem<T>[];
  }> = [];
  const categorizedByKey = new Map<
    string,
    { key: string; category: string; items: CoachingCourseGroupItem<T>[] }
  >();

  items.forEach((item, index) => {
    const display = resolveCoachingCourseDisplay(getMeta(item));
    const entry: CoachingCourseGroupItem<T> = { item, display };

    if (!display.category) {
      const last = groups[groups.length - 1];
      if (last && last.category === '') {
        last.items.push(entry);
      } else {
        groups.push({
          key: `__uncategorized_${index}`,
          category: '',
          items: [entry],
        });
      }
      return;
    }

    const existing = categorizedByKey.get(display.category);
    if (existing) {
      existing.items.push(entry);
      return;
    }

    const created = {
      key: `cat:${display.category}`,
      category: display.category,
      items: [entry],
    };
    categorizedByKey.set(display.category, created);
    groups.push(created);
  });

  return groups;
};
