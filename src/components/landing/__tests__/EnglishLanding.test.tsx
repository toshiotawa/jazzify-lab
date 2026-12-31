import React from 'react';
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LandingPage from '@/components/LandingPage';
import { getLandingCopy } from '@/components/landing/landingCopy';

vi.mock('@/components/landing/useLandingCopy', () => ({
  useLandingCopy: () => ({ copy: getLandingCopy(true), locale: 'en' }),
}));
vi.mock('@/utils/globalAudience', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/utils/globalAudience')>(),
  resolveAudienceLocale: () => 'en',
}));

const openPage = () => render(
  <HelmetProvider>
    <MemoryRouter><LandingPage /></MemoryRouter>
  </HelmetProvider>,
);

describe('English landing page', () => {
  afterEach(cleanup);

  it('keeps the App Store as the sole hero action and web access in the footer', () => {
    const { container } = openPage();
    const store = screen.getByRole('link', { name: 'Download Jazzify on the App Store' });
    expect(store.getAttribute('href')).toContain('id6761457001');
    expect(container.querySelector('video, iframe, #pricing')).toBeNull();
    expect(container.querySelectorAll('main picture img')).toHaveLength(1);
    const html = readFileSync('index-en.html', 'utf8');
    const shell = new DOMParser().parseFromString(html, 'text/html');
    for (const root of [container, shell.body]) {
      for (const href of ['/login', '/signup']) {
        const links = root.querySelectorAll(`a[href="${href}"]`);
        expect(links).toHaveLength(1);
        expect(links[0].closest('footer')).not.toBeNull();
      }
      expect(root.querySelector('details#faq')?.hasAttribute('open')).toBe(false);
      expect(root.textContent).toContain('3,996 lick variations');
    }
  });

  it('exposes the library breakdown and answers only on demand', () => {
    openPage();
    const main = within(screen.getByRole('main'));
    const faq = main.getByText('FAQ');
    const answer = main.getByText(/Your built-in mic works/);
    const guitar = main.getByText('Guitar');
    expect(guitar).not.toBeVisible();
    fireEvent.click(main.getByText('Supported instruments'));
    expect(guitar).toBeVisible();
    expect(main.getByText('Acoustic guitar')).toBeVisible();
    expect(main.getByText(/Any pitched instrument works/)).toBeVisible();
    expect(document.querySelectorAll('.lp-instrument-example')).toHaveLength(9);
    expect(main.getByText('Voice')).toBeVisible();
    const category = main.getByText('II-V (H/W Dim)');
    expect(answer).not.toBeVisible();
    expect(category).toBeVisible();
    expect(main.getByText('20 categories')).toBeVisible();
    expect(main.getByRole('button', { name: 'Play Major 7th' })).toBeVisible();
    expect(main.queryByRole('button', { name: 'Play II-V (H/W Dim)' })).toBeNull();
    const html = readFileSync('index-en.html', 'utf8');
    expect(html).toContain('Major 7th');
    expect(html).toContain('II-V (H/W Dim)');
    fireEvent.click(faq);
    expect(answer).toBeVisible();
    fireEvent.click(faq);
    expect(answer).not.toBeVisible();
  });
});
