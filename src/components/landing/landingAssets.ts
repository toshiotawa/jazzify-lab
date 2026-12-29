interface LandingResponsiveImage {
  src: string;
  mobileSrc: string;
  width: number;
  height: number;
}

const LP_DEMO_SHOT_JA: LandingResponsiveImage = {
  src: '/newLP/survival-balloon.webp',
  mobileSrc: '/newLP/survival-balloon-640.webp',
  width: 1024,
  height: 587,
};

const LP_DEMO_SHOT_EN: LandingResponsiveImage = {
  src: '/newLP/survival-balloon-en.webp',
  mobileSrc: '/newLP/survival-balloon-en-640.webp',
  width: 1024,
  height: 530,
};

const LP_MAIN_QUEST_SHOT_JA: LandingResponsiveImage = {
  src: '/newLP/main-quest.webp',
  mobileSrc: '/newLP/main-quest-520.webp',
  width: 1280,
  height: 564,
};

const LP_MAIN_QUEST_SHOT_EN: LandingResponsiveImage = {
  src: '/newLP/main-quest-en.webp',
  mobileSrc: '/newLP/main-quest-en-520.webp',
  width: 1024,
  height: 500,
};

const LP_COURSES_SHOT_JA: LandingResponsiveImage = {
  src: '/newLP/courses.webp',
  mobileSrc: '/newLP/courses-900.webp',
  width: 1280,
  height: 674,
};

const LP_COURSES_SHOT_EN: LandingResponsiveImage = {
  src: '/newLP/courses-en.webp',
  mobileSrc: '/newLP/courses-en-900.webp',
  width: 1024,
  height: 501,
};

export const getLpDemoShot = (english: boolean): LandingResponsiveImage => (
  english ? LP_DEMO_SHOT_EN : LP_DEMO_SHOT_JA
);

export const getLpMainQuestShot = (english: boolean): LandingResponsiveImage => (
  english ? LP_MAIN_QUEST_SHOT_EN : LP_MAIN_QUEST_SHOT_JA
);

export const getLpCoursesShot = (english: boolean): LandingResponsiveImage => (
  english ? LP_COURSES_SHOT_EN : LP_COURSES_SHOT_JA
);

const LP_DISCORD_COMMUNITY_SHOT_EN: LandingResponsiveImage = {
  src: '/newLP/discord-community.webp',
  mobileSrc: '/newLP/discord-community-640.webp',
  width: 1280,
  height: 720,
};

const LP_DISCORD_COMMUNITY_SHOT_JA: LandingResponsiveImage = {
  src: '/newLP/discord-community-ja.webp',
  mobileSrc: '/newLP/discord-community-ja-640.webp',
  width: 1280,
  height: 720,
};

export const getLpDiscordCommunityShot = (english: boolean): LandingResponsiveImage => (
  english ? LP_DISCORD_COMMUNITY_SHOT_EN : LP_DISCORD_COMMUNITY_SHOT_JA
);

const PROMO_CDN_BASE = 'https://jazzify-cdn.com/promo';
const PROMO_ASSET_VERSION = 'short';

export interface LandingPromoVideoAssets {
  src1080: string;
  src720: string;
  poster: string;
  posterMobile: string;
}

const LP_PROMO_JA: LandingPromoVideoAssets = {
  src1080: `${PROMO_CDN_BASE}/jazzify-promo-ja-1080.mp4?v=${PROMO_ASSET_VERSION}`,
  src720: `${PROMO_CDN_BASE}/jazzify-promo-ja-720.mp4?v=${PROMO_ASSET_VERSION}`,
  poster: `/newLP/promo-poster-ja.webp?v=${PROMO_ASSET_VERSION}`,
  posterMobile: `/newLP/promo-poster-ja-960.webp?v=${PROMO_ASSET_VERSION}`,
};

const LP_PROMO_EN: LandingPromoVideoAssets = {
  src1080: `${PROMO_CDN_BASE}/jazzify-promo-en-1080.mp4?v=${PROMO_ASSET_VERSION}`,
  src720: `${PROMO_CDN_BASE}/jazzify-promo-en-720.mp4?v=${PROMO_ASSET_VERSION}`,
  poster: `/newLP/promo-poster-en.webp?v=${PROMO_ASSET_VERSION}`,
  posterMobile: `/newLP/promo-poster-en-960.webp?v=${PROMO_ASSET_VERSION}`,
};

export const getPromoVideo = (english: boolean): LandingPromoVideoAssets => (
  english ? LP_PROMO_EN : LP_PROMO_JA
);
