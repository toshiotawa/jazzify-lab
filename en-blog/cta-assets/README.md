# English blog Jazzify CTA images

Source PNGs for CDN keys:

- `blog/_shared/cta/jazzify-cta-top-en.png`
- `blog/_shared/cta/jazzify-cta-bottom-en.png`

Upload with the existing media pipeline after placing these files under the article delivery `_shared/cta/` folder, or copy them there before:

```bash
npm run upload:en-blog-media -- --source /path/to/english-articles --apply
```

Until CDN upload runs, articles still reference `https://jazzify-cdn.com/blog/_shared/cta/...`.
