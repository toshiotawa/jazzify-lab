# English blog Jazzify CTA images

Source PNGs for CDN keys under `blog/_shared/cta/`:

## Campaign (upload during the Jan 2027 Coaching plan offer)

- `jazzify-cta-top-en.png`
- `jazzify-cta-bottom-en.png`

Copy notes baked into these files:

- Headline: “Know what to practice on your instrument”
- Practice plan: **14-day** (not 7-day roadmap)
- CTA button names the **Coaching plan** free trial
- **No** “No credit card required” — Stripe Coaching plan checkout collects a payment method for trial

## Evergreen (switch after the overseas campaign deadline)

- `jazzify-cta-top-en-evergreen.png`
- `jazzify-cta-bottom-en-evergreen.png`

Same value prop and Coaching plan trial CTA, without the $4.99 / Jan 31 campaign offer.

Overseas campaign end (SSOT): `2027-01-31T23:59:59-08:00`  
(`MARKETING_CAMPAIGN.endsAtOverseasIso` in `src/utils/marketingCampaign.ts`)

### Switch markdown after the deadline

```bash
node en-blog/scripts/select-cta-variant.mjs --evergreen
# or auto by clock:
node en-blog/scripts/select-cta-variant.mjs
```

Then rebuild the blog and upload the evergreen PNGs to CDN (or overwrite the non-`-evergreen` keys if you prefer a single CDN path).

Until CDN upload runs, articles still reference `https://jazzify-cdn.com/blog/_shared/cta/...`.
