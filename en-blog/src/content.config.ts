import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { ACTIVE_BLOG_LOCALE, BLOG_ORIGIN, DEFAULT_OG_IMAGE } from './lib/blog';

// Previously imported articles store the old default explicitly. Keep custom artwork intact.
const legacyImage = `${BLOG_ORIGIN}/newLP/hero-poster.webp`;
const enLegacyImage = 'https://en.jazzify.jp/newLP/hero-poster.webp';
const baseDir = ACTIVE_BLOG_LOCALE === 'en'
  ? './src/data/blog'
  : existsSync(resolve(import.meta.dirname, `data/blog-i18n/${ACTIVE_BLOG_LOCALE}`))
    ? `./src/data/blog-i18n/${ACTIVE_BLOG_LOCALE}`
    : './src/data/blog';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: baseDir }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    translationKey: z.string().optional(),
    description: z.string(),
    primaryKeyword: z.string(),
    secondaryKeywords: z.array(z.string()),
    originalUrl: z.url(),
    author: z.string(),
    publishedAt: z.coerce.date(),
    updatedAt: z.coerce.date(),
    lastReviewedAt: z.coerce.date().optional(),
    category: z.enum([
      'album-guides',
      'artists-listening',
      'practice-guides',
      'theory-voicings',
      'gear-setup',
    ]),
    categoryLabel: z.string(),
    tags: z.array(z.string()),
    relatedSlugs: z.array(z.string()).length(3),
    ogImage: z.url().transform((url) =>
      (url === legacyImage || url === enLegacyImage) ? DEFAULT_OG_IMAGE : url,
    ),
  }),
});

export const collections = { blog };
