import { describe, expect, it } from 'vitest';
import { renderBlogCtaCardHtml } from '../../../../en-blog/src/lib/blogCtaCardIntegration.mjs';

describe('blog CTA App Store badge', () => {
  it('places an App Store badge beside the web CTA and keeps the web-only campaign note', () => {
    const html = renderBlogCtaCardHtml({
      href: 'https://en.jazzify.jp/?utm_source=en_blog',
      position: 'top',
      slug: 'how-to-learn-jazz-piano-by-yourself',
      category: 'practice-guides',
      locale: 'en',
      variant: 'campaign',
    });

    expect(html).toContain('blog-cta-card');
    expect(html).toContain('<span class="blog-cta-stack">');
    expect(html).toContain('https://apps.apple.com/app/id6761457001');
    expect(html).toContain('blog-app-store-badge');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('Campaign discount applies to Web checkout only');
    expect(html).toContain('Download on the App Store');
  });
});
