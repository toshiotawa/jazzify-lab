import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getLandingCopy } from '@/components/landing/landingCopy';
import { LpModes } from '@/components/landing/sections/LpModes';
import type { AppLocale } from '@/i18n/locales';

const landingCopyState = vi.hoisted(() => ({
  english: true,
  locale: 'en' as AppLocale,
}));

vi.mock('@/components/landing/useLandingCopy', () => ({
  useLandingCopy: () => ({
    copy: getLandingCopy(landingCopyState.english, {
      locale: landingCopyState.locale,
      inJapan: false,
    }),
    isEnglish: landingCopyState.english,
  }),
}));

describe('LpModes', () => {
  afterEach(() => {
    cleanup();
    landingCopyState.english = true;
    landingCopyState.locale = 'en';
  });

  it('renders the three overseas mode cards without a Chord Run playable demo', () => {
    const copy = getLandingCopy(true, { locale: 'en', inJapan: false });
    render(<LpModes />);

    expect(screen.getByRole('heading', { name: copy.modes.heading })).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.modes.chordRun.title })).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.modes.survival.title })).toBeTruthy();
    expect(screen.getByRole('heading', { name: copy.modes.battle.title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Play Chord Run' })).toBeNull();
    expect(screen.queryByTitle('Chord Run demo')).toBeNull();
    expect(document.querySelector('.lp-chord-run-demo')).toBeNull();
    expect(document.querySelector('iframe[src*="/embed/code-run"]')).toBeNull();
  });

  it('keeps the Do and Sol try-play copy on the English landing page', () => {
    const copy = getLandingCopy(true, { locale: 'en', inJapan: false });
    expect(copy.tryPlay.heading).toBe('Try it first');
    expect(copy.tryPlay.body).toContain('Do and Sol');
  });

  it('does not render the playable Chord Run demo on the Japanese landing modes section', () => {
    landingCopyState.english = false;
    landingCopyState.locale = 'ja';
    const copy = getLandingCopy(false, { locale: 'ja', inJapan: true });
    render(<LpModes />);

    expect(screen.getByRole('heading', { name: copy.modes.chordRunVideo?.heading ?? copy.modes.heading })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: copy.modes.chordRun.title })).toBeNull();
    expect(document.querySelector('.lp-chord-run-demo')).toBeNull();
    expect(document.querySelector('iframe[src*="/embed/code-run"]')).toBeNull();
  });
});
