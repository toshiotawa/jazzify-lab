import { describe, expect, it } from 'vitest';
import {
  announcementDisplayContent,
  announcementDisplayLinkText,
  announcementDisplayTitle,
  filterAnnouncementsForLocale,
} from '@/utils/announcementCopy';
import {
  campaignDisplayTexts,
  type ActiveBillingCampaign,
} from '@/utils/billingCampaigns';
import {
  courseDisplayDescription,
  courseDisplayTitle,
} from '@/utils/courseCopy';
import {
  earTrainingStageDisplayDescription,
  earTrainingStageDisplayTitle,
  fantasyStageDisplayDescription,
  fantasyStageDisplayName,
  lessonDisplayBlockName,
  lessonDisplayDescription,
  lessonDisplayTitle,
  lessonSongDisplayTitle,
  stripQuestTitlePrefix,
} from '@/utils/lessonCopy';
import type { Announcement } from '@/platform/supabaseAnnouncements';

describe('courseCopy i18n resolution', () => {
  const course = {
    title: 'コード入門',
    title_en: 'Chord Basics',
    description: '日本語の説明',
    description_en: 'English description',
    i18n: {
      de: {
        title: 'Akkord-Grundlagen',
        description: 'Deutsche Beschreibung',
      },
      fr: {
        title: 'Bases des accords',
        description: 'Description française',
      },
    },
  };

  it('resolves ja, en, de, fr and falls back untranslated ko to en', () => {
    expect(courseDisplayTitle(course, false, 'ja')).toBe('コード入門');
    expect(courseDisplayTitle(course, true, 'en')).toBe('Chord Basics');
    expect(courseDisplayTitle(course, true, 'de')).toBe('Akkord-Grundlagen');
    expect(courseDisplayTitle(course, true, 'fr')).toBe('Bases des accords');
    expect(courseDisplayTitle(course, true, 'ko')).toBe('Chord Basics');

    expect(courseDisplayDescription(course, false, 'ja')).toBe('日本語の説明');
    expect(courseDisplayDescription(course, true, 'en')).toBe('English description');
    expect(courseDisplayDescription(course, true, 'de')).toBe('Deutsche Beschreibung');
    expect(courseDisplayDescription(course, true, 'fr')).toBe('Description française');
    expect(courseDisplayDescription(course, true, 'ko')).toBe('English description');
  });

  it('uses i18n.en when *_en column is empty and never leaks ja into non-ja locales', () => {
    const partial = {
      title: '日本語のみ',
      title_en: '   ',
      description: '日本語説明のみ',
      description_en: null,
      i18n: {
        en: { title: 'EN from i18n', description: 'EN desc from i18n' },
      },
    };
    expect(courseDisplayTitle(partial, true, 'en')).toBe('EN from i18n');
    expect(courseDisplayTitle(partial, true, 'ko')).toBe('EN from i18n');
    expect(courseDisplayDescription(partial, true, 'de')).toBe('EN desc from i18n');

    const jaOnly = { title: '日本語のみ', description: '日本語説明のみ' };
    expect(courseDisplayTitle(jaOnly, true, 'de')).toBe('');
    expect(courseDisplayTitle(jaOnly, true, 'ko')).toBe('');
    expect(courseDisplayDescription(jaOnly, true, 'fr')).toBeUndefined();
  });
});

describe('lessonCopy i18n resolution', () => {
  const lesson = {
    title: 'クエスト1：アドリブ入門',
    title_en: 'Quest 1: Ad-lib Intro',
    description: 'レッスン説明',
    description_en: 'Lesson description',
    block_number: 2,
    block_name: '基礎ブロック',
    block_name_en: 'Foundation',
    i18n: {
      de: {
        title: 'Quest 1: Improvisations-Einstieg',
        description: 'Lektionsbeschreibung',
        block_name: 'Grundlagen',
      },
      fr: {
        title: 'Quête 1\u00a0: Intro à l’improvisation',
        description: 'Description de la leçon',
        block_name: 'Bases',
      },
    },
  };

  it('resolves lesson fields across ja, en, de, fr, and ko->en and strips localized quest prefixes', () => {
    expect(lessonDisplayTitle(lesson, false, 'ja')).toBe('アドリブ入門');
    expect(lessonDisplayTitle(lesson, true, 'en')).toBe('Ad-lib Intro');
    expect(lessonDisplayTitle(lesson, true, 'de')).toBe('Improvisations-Einstieg');
    expect(lessonDisplayTitle(lesson, true, 'fr')).toBe('Intro à l’improvisation');
    expect(lessonDisplayTitle(lesson, true, 'ko')).toBe('Ad-lib Intro');

    expect(lessonDisplayDescription(lesson, false, 'ja')).toBe('レッスン説明');
    expect(lessonDisplayDescription(lesson, true, 'en')).toBe('Lesson description');
    expect(lessonDisplayDescription(lesson, true, 'de')).toBe('Lektionsbeschreibung');
    expect(lessonDisplayDescription(lesson, true, 'fr')).toBe('Description de la leçon');
    expect(lessonDisplayDescription(lesson, true, 'ko')).toBe('Lesson description');

    expect(lessonDisplayBlockName(lesson, false, 'ja')).toBe('基礎ブロック');
    expect(lessonDisplayBlockName(lesson, true, 'en')).toBe('Foundation');
    expect(lessonDisplayBlockName(lesson, true, 'de')).toBe('Grundlagen');
    expect(lessonDisplayBlockName(lesson, true, 'fr')).toBe('Bases');
    expect(lessonDisplayBlockName(lesson, true, 'ko')).toBe('Foundation');
  });

  it('falls back stripQuestTitlePrefix and lessonDisplayBlockName cleanly', () => {
    expect(stripQuestTitlePrefix('Quête 3\u00a0: Dialoguer', true, 'fr')).toBe('Dialoguer');
    expect(stripQuestTitlePrefix('Quest 2: Blues', true, 'de')).toBe('Blues');
    expect(stripQuestTitlePrefix('クエスト2：ブルース', false, 'ja')).toBe('ブルース');

    const tutorialLesson = {
      title: 't',
      block_number: 1,
      block_name: 'チュートリアル',
    };
    expect(lessonDisplayBlockName(tutorialLesson, true, 'de')).toBe('Tutorial');
    expect(lessonDisplayBlockName(tutorialLesson, true, 'ko')).toBe('Tutorial');
    expect(lessonDisplayBlockName(tutorialLesson, false, 'ja')).toBe('チュートリアル');
  });

  it('resolves lesson songs, fantasy stages, and ear training stages across locales', () => {
    const song = {
      title: '1-1. Fブルース入門',
      title_en: '1-1. F blues intro',
      i18n: {
        de: { title: '1-1. F-Blues Einstieg' },
        fr: { title: '1-1. Intro blues en F' },
      },
    };
    expect(lessonSongDisplayTitle(song, false, 'ja')).toBe('Fブルース入門');
    expect(lessonSongDisplayTitle(song, true, 'en')).toBe('F blues intro');
    expect(lessonSongDisplayTitle(song, true, 'de')).toBe('F-Blues Einstieg');
    expect(lessonSongDisplayTitle(song, true, 'fr')).toBe('Intro blues en F');
    expect(lessonSongDisplayTitle(song, true, 'ko')).toBe('F blues intro');

    const fantasyStage = {
      name: 'ステージ1',
      name_en: 'Stage 1',
      description: '日本語説明',
      description_en: 'EN description',
      i18n: {
        de: { name: 'Stufe 1', description: 'DE Beschreibung' },
        fr: { name: 'Niveau 1', description: 'Description FR' },
      },
    };
    expect(fantasyStageDisplayName(fantasyStage, false, 'ja')).toBe('ステージ1');
    expect(fantasyStageDisplayName(fantasyStage, true, 'en')).toBe('Stage 1');
    expect(fantasyStageDisplayName(fantasyStage, true, 'de')).toBe('Stufe 1');
    expect(fantasyStageDisplayName(fantasyStage, true, 'fr')).toBe('Niveau 1');
    expect(fantasyStageDisplayName(fantasyStage, true, 'ko')).toBe('Stage 1');

    expect(fantasyStageDisplayDescription(fantasyStage, false, 'ja')).toBe('日本語説明');
    expect(fantasyStageDisplayDescription(fantasyStage, true, 'en')).toBe('EN description');
    expect(fantasyStageDisplayDescription(fantasyStage, true, 'de')).toBe('DE Beschreibung');
    expect(fantasyStageDisplayDescription(fantasyStage, true, 'fr')).toBe('Description FR');
    expect(fantasyStageDisplayDescription(fantasyStage, true, 'ko')).toBe('EN description');

    const earStage = {
      title: '耳コピ1',
      title_en: 'Ear Training 1',
      description: '耳コピ説明',
      description_en: 'Ear description',
      i18n: {
        de: { title: 'Gehörbildung 1', description: 'Gehörbeschreibung' },
        fr: { title: 'Oreille 1', description: 'Description oreille' },
      },
    };
    expect(earTrainingStageDisplayTitle(earStage, false, 'ja')).toBe('耳コピ1');
    expect(earTrainingStageDisplayTitle(earStage, true, 'en')).toBe('Ear Training 1');
    expect(earTrainingStageDisplayTitle(earStage, true, 'de')).toBe('Gehörbildung 1');
    expect(earTrainingStageDisplayTitle(earStage, true, 'fr')).toBe('Oreille 1');
    expect(earTrainingStageDisplayTitle(earStage, true, 'ko')).toBe('Ear Training 1');

    expect(earTrainingStageDisplayDescription(earStage, false, 'ja')).toBe('耳コピ説明');
    expect(earTrainingStageDisplayDescription(earStage, true, 'en')).toBe('Ear description');
    expect(earTrainingStageDisplayDescription(earStage, true, 'de')).toBe('Gehörbeschreibung');
    expect(earTrainingStageDisplayDescription(earStage, true, 'fr')).toBe('Description oreille');
    expect(earTrainingStageDisplayDescription(earStage, true, 'ko')).toBe('Ear description');

    expect(earTrainingStageDisplayTitle({ title: '日本語のみ', title_en: null }, true, 'ko')).toBe('');
  });
});

describe('announcementCopy i18n resolution', () => {
  const announcement: Announcement = {
    id: 'a-1',
    title: 'お知らせ',
    content: '本文',
    link_text: '詳細を見る',
    title_en: 'Update',
    content_en: 'Body text',
    link_text_en: 'View details',
    i18n: {
      de: {
        title: 'Neuigkeiten',
        content: 'Inhaltstext',
        link_text: 'Mehr erfahren',
      },
      fr: {
        title: 'Annonce',
        content: 'Texte du corps',
        link_text: 'Voir plus',
      },
    },
    publish_ja: true,
    publish_en: true,
    is_active: true,
    priority: 1,
    created_by: 'admin',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  it('resolves title, content, link_text across ja, en, de, fr, and ko->en', () => {
    expect(announcementDisplayTitle(announcement, false, 'ja')).toBe('お知らせ');
    expect(announcementDisplayTitle(announcement, true, 'en')).toBe('Update');
    expect(announcementDisplayTitle(announcement, true, 'de')).toBe('Neuigkeiten');
    expect(announcementDisplayTitle(announcement, true, 'fr')).toBe('Annonce');
    expect(announcementDisplayTitle(announcement, true, 'ko')).toBe('Update');

    expect(announcementDisplayContent(announcement, false, 'ja')).toBe('本文');
    expect(announcementDisplayContent(announcement, true, 'en')).toBe('Body text');
    expect(announcementDisplayContent(announcement, true, 'de')).toBe('Inhaltstext');
    expect(announcementDisplayContent(announcement, true, 'fr')).toBe('Texte du corps');
    expect(announcementDisplayContent(announcement, true, 'ko')).toBe('Body text');

    expect(announcementDisplayLinkText(announcement, false, 'Open', '開く', 'ja')).toBe('詳細を見る');
    expect(announcementDisplayLinkText(announcement, true, 'Open', '開く', 'en')).toBe('View details');
    expect(announcementDisplayLinkText(announcement, true, 'Open', '開く', 'de')).toBe('Mehr erfahren');
    expect(announcementDisplayLinkText(announcement, true, 'Open', '開く', 'fr')).toBe('Voir plus');
    expect(announcementDisplayLinkText(announcement, true, 'Open', '開く', 'ko')).toBe('View details');
  });

  it('uses locale-appropriate link fallback and filters missing non-ja announcements', () => {
    const noLinkText: Announcement = {
      ...announcement,
      link_text: ' ',
      link_text_en: '',
      i18n: null,
    };
    expect(announcementDisplayLinkText(noLinkText, false, 'Open', '開く', 'ja')).toBe('開く');
    expect(announcementDisplayLinkText(noLinkText, true, 'Open', '開く', 'de')).toBe('Open');

    const deOnly: Announcement = {
      ...announcement,
      id: 'a-de',
      title_en: null,
      content_en: null,
      i18n: { de: { title: 'Nur DE', content: 'Nur Inhalt' } },
    };
    const jaOnly: Announcement = {
      ...announcement,
      id: 'a-ja',
      title_en: null,
      content_en: null,
      i18n: null,
    };
    expect(filterAnnouncementsForLocale([announcement, deOnly, jaOnly], true, 'de').map((a) => a.id)).toEqual([
      'a-1',
      'a-de',
    ]);
    expect(filterAnnouncementsForLocale([announcement, deOnly, jaOnly], true, 'ko').map((a) => a.id)).toEqual([
      'a-1',
    ]);
    expect(filterAnnouncementsForLocale([announcement, deOnly, jaOnly], false, 'ja')).toHaveLength(3);
  });
});

describe('billingCampaigns campaignDisplayTexts i18n resolution', () => {
  const campaign: ActiveBillingCampaign = {
    id: 'c-1',
    name: 'Winter Campaign',
    billing_currency: 'USD',
    target_plans: ['bundle_monthly'],
    starts_at: '2026-01-01T00:00:00Z',
    ends_at: null,
    priority: 1,
    allow_with_trial: true,
    badge_text_ja: 'キャンペーン',
    badge_text_en: 'Campaign',
    copy_ja: '今だけお得',
    copy_en: 'Limited offer',
    discounted_price_label_ja: '¥2,000/月',
    discounted_price_label_en: '$4.99',
    i18n: {
      de: {
        badge_text: 'Kampagne',
        copy: 'Zeitlich begrenztes Angebot',
        discounted_price_label: '$4.99/Monat',
      },
      fr: {
        badge_text: 'Offre spéciale',
        copy: 'Offre limitée',
        discounted_price_label: '$4.99/mois',
      },
    },
  };

  it('resolves ja, en, de, fr, and untranslated ko->en while preserving legacy signature', () => {
    expect(campaignDisplayTexts(campaign, false)).toEqual({
      badge: 'キャンペーン',
      copy: '今だけお得',
      discountedPriceLabel: '¥2,000/月',
    });
    expect(campaignDisplayTexts(campaign, true)).toEqual({
      badge: 'Campaign',
      copy: 'Limited offer',
      discountedPriceLabel: '$4.99',
    });
    expect(campaignDisplayTexts(campaign, true, 'de')).toEqual({
      badge: 'Kampagne',
      copy: 'Zeitlich begrenztes Angebot',
      discountedPriceLabel: '$4.99/Monat',
    });
    expect(campaignDisplayTexts(campaign, true, 'fr')).toEqual({
      badge: 'Offre spéciale',
      copy: 'Offre limitée',
      discountedPriceLabel: '$4.99/mois',
    });
    expect(campaignDisplayTexts(campaign, true, 'ko')).toEqual({
      badge: 'Campaign',
      copy: 'Limited offer',
      discountedPriceLabel: '$4.99',
    });
  });

  it('uses i18n.en when *_en columns are blank and does not leak ja into non-ja locales', () => {
    const partial: ActiveBillingCampaign = {
      ...campaign,
      badge_text_en: '  ',
      copy_en: '',
      discounted_price_label_en: '',
      i18n: {
        en: { badge_text: 'EN badge' },
      },
    };
    expect(campaignDisplayTexts(partial, true, 'en')).toEqual({
      badge: 'EN badge',
      copy: '',
      discountedPriceLabel: '',
    });
    expect(campaignDisplayTexts(partial, true, 'ko')).toEqual({
      badge: 'EN badge',
      copy: '',
      discountedPriceLabel: '',
    });
  });
});
