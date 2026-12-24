import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { BLOG_ORIGIN, DEFAULT_OG_IMAGE } from './lib/blog';

// Previously imported articles store the old default explicitly. Keep custom artwork intact.
const legacyImage = `${BLOG_ORIGIN}/newLP/hero-poster.webp`;

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/data/blog' }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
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
    ogImage: z.url().transform((url) => url === legacyImage ? DEFAULT_OG_IMAGE : url),
  }),
});

export const collections = { blog };
