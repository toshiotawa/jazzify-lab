import { describe, expect, it } from 'vitest';
import {
  groupCoachingCourses,
  resolveCoachingCourseDisplay,
} from '@/utils/coachingCourseGroups';

describe('resolveCoachingCourseDisplay', () => {
  it('strips explicit Japanese category prefix and extracts course number', () => {
    expect(
      resolveCoachingCourseDisplay({
        title: 'アドリブ入門コース1.メジャーペンタトニックスケール',
        category: 'アドリブ入門',
      }),
    ).toEqual({
      category: 'アドリブ入門',
      number: '1',
      shortTitle: 'メジャーペンタトニックスケール',
      compactTitle: '1. メジャーペンタトニックスケール',
    });

    expect(
      resolveCoachingCourseDisplay({
        title: '4小節ループアドリブコース1.1625',
        category: '4小節ループアドリブ',
      }),
    ).toEqual({
      category: '4小節ループアドリブ',
      number: '1',
      shortTitle: '1625',
      compactTitle: '1. 1625',
    });

    expect(
      resolveCoachingCourseDisplay({
        title: 'コードタイプ別アドリブ攻略4.ツーファイブ',
        category: 'コードタイプ別アドリブ攻略',
      }),
    ).toEqual({
      category: 'コードタイプ別アドリブ攻略',
      number: '4',
      shortTitle: 'ツーファイブ',
      compactTitle: '4. ツーファイブ',
    });
  });

  it('strips explicit English category prefix and extracts course number', () => {
    expect(
      resolveCoachingCourseDisplay({
        title: 'Ad-lib Intro Course 2: Minor Pentatonic Scale',
        category: 'Ad-lib Intro',
      }),
    ).toEqual({
      category: 'Ad-lib Intro',
      number: '2',
      shortTitle: 'Minor Pentatonic Scale',
      compactTitle: '2. Minor Pentatonic Scale',
    });

    expect(
      resolveCoachingCourseDisplay({
        title: '4-Bar Loop Ad-lib Course 1: 1625',
        category: '4-Bar Loop Ad-lib',
      }),
    ).toEqual({
      category: '4-Bar Loop Ad-lib',
      number: '1',
      shortTitle: '1625',
      compactTitle: '1. 1625',
    });

    expect(
      resolveCoachingCourseDisplay({
        title: 'Chord-Type Ad-lib 3: Dominant 7th',
        category: 'Chord-Type Ad-lib',
      }),
    ).toEqual({
      category: 'Chord-Type Ad-lib',
      number: '3',
      shortTitle: 'Dominant 7th',
      compactTitle: '3. Dominant 7th',
    });
  });

  it('handles future titles that already omit the category prefix', () => {
    expect(
      resolveCoachingCourseDisplay({
        title: '4. ブルーススケール',
        category: 'アドリブ入門',
      }),
    ).toEqual({
      category: 'アドリブ入門',
      number: '4',
      shortTitle: 'ブルーススケール',
      compactTitle: '4. ブルーススケール',
    });

    expect(
      resolveCoachingCourseDisplay({
        title: 'ブルーススケール',
        category: 'アドリブ入門',
      }),
    ).toEqual({
      category: 'アドリブ入門',
      number: null,
      shortTitle: 'ブルーススケール',
      compactTitle: 'ブルーススケール',
    });
  });

  it('falls back to inferring category from numbered legacy titles when category column is empty', () => {
    expect(
      resolveCoachingCourseDisplay({
        title: 'アドリブ入門コース3.ドミナントモーション',
        category: '',
      }),
    ).toEqual({
      category: 'アドリブ入門',
      number: '3',
      shortTitle: 'ドミナントモーション',
      compactTitle: '3. ドミナントモーション',
    });

    expect(
      resolveCoachingCourseDisplay({
        title: 'Ad-lib Intro Course 1: Major Pentatonic Scale',
        category: '',
      }),
    ).toEqual({
      category: 'Ad-lib Intro',
      number: '1',
      shortTitle: 'Major Pentatonic Scale',
      compactTitle: '1. Major Pentatonic Scale',
    });
  });

  it('keeps standalone uncategorized courses untouched', () => {
    expect(
      resolveCoachingCourseDisplay({
        title: 'はじめる前に',
        category: '',
      }),
    ).toEqual({
      category: '',
      number: null,
      shortTitle: 'はじめる前に',
      compactTitle: 'はじめる前に',
    });

    expect(
      resolveCoachingCourseDisplay({
        title: 'II-V-I の基本',
        category: '',
      }),
    ).toEqual({
      category: '',
      number: null,
      shortTitle: 'II-V-I の基本',
      compactTitle: 'II-V-I の基本',
    });
  });
});

describe('groupCoachingCourses', () => {
  it('merges non-contiguous courses of the same category in first-seen order and preserves uncategorized courses', () => {
    const courses = [
      { id: '0', title: 'はじめる前に', category: '' },
      { id: '1', title: '4小節ループアドリブコース1.1625', category: '4小節ループアドリブ' },
      { id: '2', title: 'アドリブ入門コース1.メジャーペンタトニックスケール', category: 'アドリブ入門' },
      { id: '3', title: 'コードタイプ別アドリブ攻略1.マイナーセブンス', category: 'コードタイプ別アドリブ攻略' },
      { id: '4', title: 'アドリブ入門コース2.マイナーペンタトニックスケール', category: 'アドリブ入門' },
    ];

    const groups = groupCoachingCourses(courses, (course) => ({
      title: course.title,
      category: course.category,
    }));

    expect(groups.map((g) => g.category)).toEqual([
      '',
      '4小節ループアドリブ',
      'アドリブ入門',
      'コードタイプ別アドリブ攻略',
    ]);
    expect(groups[0]?.items.map((i) => i.display.shortTitle)).toEqual(['はじめる前に']);
    expect(groups[1]?.items.map((i) => i.display.shortTitle)).toEqual(['1625']);
    expect(groups[2]?.items.map((i) => i.display.compactTitle)).toEqual([
      '1. メジャーペンタトニックスケール',
      '2. マイナーペンタトニックスケール',
    ]);
    expect(groups[3]?.items.map((i) => i.display.compactTitle)).toEqual(['1. マイナーセブンス']);
  });
});
