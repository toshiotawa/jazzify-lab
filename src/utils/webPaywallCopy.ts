import type { AppLocale } from '@/i18n/locales';
import type { PaywallSource } from '@/utils/analytics/paywallSource';
import type { BillingCurrency } from '@/utils/billingCurrency';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
  formatUsdAmount,
} from '@/utils/premiumPricing';

interface WebPaywallResolvedCopy {
  headline: string;
  subheadline: string;
  features: readonly string[];
  ctaLabel: string;
  trialUsedNotice?: string;
  ctaFootnote?: string;
  /** Campaign body shown when trial is already used (avoids "7-day free then…" DB copy). */
  campaignBodyOverride?: string;
}

export type WebPaywallSelectedPlan = 'bundle_monthly' | 'monthly';

interface WebPaywallCampaignCopyContext {
  /** e.g. "¥2,027/月 (最初の2ヶ月)" or "$13/mo (first 2 months)" */
  discountedPriceLabel: string;
}

export const PREMIUM_BENEFIT_FEATURES = {
  ja: [
    'フレーズディフェンスの第2ブロック以降',
    'クエスト',
    'トレーニング',
  ],
  en: [
    'Phrase Defense from Block 2 on',
    'Quests',
    'Training',
  ],
  de: [
    'Phrase Defense ab Block 2',
    'Quests',
    'Training',
  ],
  fr: [
    'Phrase Defense dès le bloc 2',
    'Quêtes',
    'Entraînement',
  ],
  ko: [
    'Phrase Defense 2블록부터',
    '퀘스트',
    '트레이닝',
  ],
  'zh-Hant': [
    'Phrase Defense 第 2 區塊起',
    '任務',
    '訓練',
  ],
  it: [
    'Phrase Defense dal blocco 2',
    'Quest',
    'Training',
  ],
  es: [
    'Phrase Defense desde el bloque 2',
    'Misiones',
    'Entrenamiento',
  ],
} as const;

export const BUNDLE_COACHING_FEATURES = {
  ja: [
    'フレーズディフェンスの第2ブロック以降・クエスト・トレーニング',
    '14日間の個別練習プランとスライド教材',
    'コーチとの進捗共有・メッセージ',
  ],
  en: [
    'Phrase Defense from Block 2 on, Quests, and Training',
    '14-day personalized practice plan & slide lessons',
    'Progress review & messaging with your coach',
  ],
  de: [
    'Phrase Defense ab Block 2, Quests und Training',
    'Persönlicher 14-Tage-Übungsplan & Folienlektionen',
    'Fortschritts-Review & Nachrichten mit deinem Coach',
  ],
  fr: [
    'Phrase Defense dès le bloc 2, Quêtes et Entraînement',
    'Programme d’entraînement personnalisé de 14 jours et leçons en diapositives',
    'Suivi des progrès et messages avec votre coach',
  ],
  ko: [
    'Phrase Defense 2블록부터, 퀘스트, 트레이닝',
    '맞춤 14일 연습 플랜 및 슬라이드 레슨',
    '코치와 진행 공유 및 메시지',
  ],
  'zh-Hant': [
    'Phrase Defense 第 2 區塊起、任務、訓練',
    '個人化 14 天練習計畫與投影片課程',
    '與教練檢視進度與訊息交流',
  ],
  it: [
    'Phrase Defense dal blocco 2, Quest e Training',
    'Piano di pratica personalizzato di 14 giorni e lezioni slide',
    'Revisione progressi e messaggi con il coach',
  ],
  es: [
    'Phrase Defense desde el bloque 2, Misiones y Entrenamiento',
    'Plan de práctica personalizado de 14 días y lecciones en diapositivas',
    'Revisión de progreso y mensajes con tu coach',
  ],
} as const;

export const FREE_TIER_PHRASE_DEFENSE_LABEL = {
  ja: 'フレーズディフェンスの第1ブロック',
  en: 'Phrase Defense Block 1',
  de: 'Phrase Defense Block 1',
  fr: 'Phrase Defense — bloc 1',
  ko: 'Phrase Defense 1블록',
  'zh-Hant': 'Phrase Defense 第 1 區塊',
  it: 'Phrase Defense — blocco 1',
  es: 'Phrase Defense — bloque 1',
} as const;

type PaywallCopyVariant = 'ja' | 'en' | 'de' | 'fr' | 'ko' | 'zh-Hant' | 'it' | 'es';

const resolvePaywallVariant = (isEnglishCopy: boolean, locale?: AppLocale): PaywallCopyVariant => {
  if (locale === 'de') return 'de';
  if (locale === 'fr') return 'fr';
  if (locale === 'ko') return 'ko';
  if (locale === 'zh-Hant') return 'zh-Hant';
  if (locale === 'it') return 'it';
  if (locale === 'es') return 'es';
  return isEnglishCopy ? 'en' : 'ja';
};

const planPricePhrase = (
  currency: BillingCurrency,
  selectedPlan: WebPaywallSelectedPlan,
  variant: PaywallCopyVariant,
): string => {
  if (selectedPlan === 'bundle_monthly') {
    if (currency === 'USD') {
      if (variant === 'de') return `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/Monat`;
      if (variant === 'fr') return `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/mois`;
      if (variant === 'it') return `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/mese`;
      if (variant === 'es') return `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/mes`;
      if (variant === 'ko') return `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/월`;
      if (variant === 'zh-Hant') return `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/月`;
      return variant === 'en'
        ? `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/month`
        : `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/月`;
    }
    if (variant === 'de') return `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/Monat`;
    if (variant === 'fr') return `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/mois`;
    if (variant === 'it') return `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/mese`;
    if (variant === 'es') return `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/mes`;
    if (variant === 'ko') return `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/월`;
    if (variant === 'zh-Hant') return `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/月`;
    return variant === 'en'
      ? `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/month`
      : `月額¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('ja-JP')}`;
  }
  if (currency === 'USD') {
    if (variant === 'de') return `$${PREMIUM_PRICING_USD.monthly}/Monat`;
    if (variant === 'fr') return `$${PREMIUM_PRICING_USD.monthly}/mois`;
    if (variant === 'it') return `$${PREMIUM_PRICING_USD.monthly}/mese`;
    if (variant === 'es') return `$${PREMIUM_PRICING_USD.monthly}/mes`;
    if (variant === 'ko') return `$${PREMIUM_PRICING_USD.monthly}/월`;
    if (variant === 'zh-Hant') return `$${PREMIUM_PRICING_USD.monthly}/月`;
    return variant === 'en'
      ? `$${PREMIUM_PRICING_USD.monthly}/month`
      : `$${PREMIUM_PRICING_USD.monthly}/月`;
  }
  if (variant === 'de') return `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/Monat`;
  if (variant === 'fr') return `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/mois`;
  if (variant === 'it') return `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/mese`;
  if (variant === 'es') return `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/mes`;
  if (variant === 'ko') return `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/월`;
  if (variant === 'zh-Hant') return `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/月`;
  return variant === 'en'
    ? `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/month`
    : `月額¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('ja-JP')}`;
};

const trialUsedNoticeFor = (
  currency: BillingCurrency,
  selectedPlan: WebPaywallSelectedPlan,
  campaign: WebPaywallCampaignCopyContext | null,
  variant: PaywallCopyVariant,
): string => {
  const regular = planPricePhrase(currency, selectedPlan, variant);
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';

  if (campaignLabel.length > 0 && selectedPlan === 'bundle_monthly') {
    if (variant === 'de') {
      return `Deine kostenlose Testphase wurde bereits genutzt. Ab heute gilt der Aktionspreis (${campaignLabel}) für den Aktionszeitraum, danach ${regular}.`;
    }
    if (variant === 'fr') {
      return `Votre essai gratuit a déjà été utilisé. Le tarif promotionnel (${campaignLabel}) s’applique dès aujourd’hui pendant la période de promotion, puis ${regular}.`;
    }
    if (variant === 'it') {
      return `La prova gratuita è già stata utilizzata. La tariffa promozionale (${campaignLabel}) si applica da oggi per il periodo promozionale, poi ${regular}.`;
    }
    if (variant === 'es') {
      return `La prueba gratuita ya se ha utilizado. La tarifa promocional (${campaignLabel}) se aplica desde hoy durante el periodo promocional; después, ${regular}.`;
    }
    if (variant === 'ko') {
      return `무료 체험을 이미 사용하셨어요. 오늘부터 프로모 기간 동안 캠페인 요금(${campaignLabel})이 적용되고, 이후에는 ${regular}이에요.`;
    }
    if (variant === 'zh-Hant') {
      return `你已使用過免費試用。自今天起活動期間適用優惠價（${campaignLabel}），之後為 ${regular}。`;
    }
    if (variant === 'en') {
      return `Your free trial has already been used. The campaign rate (${campaignLabel}) applies for the promotional period starting today, then ${regular}.`;
    }
    return `無料トライアルは利用済みです。キャンペーン価格（${campaignLabel}）がプロモ期間中適用され、その後は${regular}です。`;
  }

  if (variant === 'de') {
    return `Deine kostenlose Testphase wurde bereits genutzt. Beim Kauf werden ${regular} berechnet.`;
  }
  if (variant === 'fr') {
    return `Votre essai gratuit a déjà été utilisé. ${regular} vous sera facturé lors de la souscription.`;
  }
  if (variant === 'it') {
    return `La prova gratuita è già stata utilizzata. All’iscrizione verranno addebitati ${regular}.`;
  }
  if (variant === 'es') {
    return `La prueba gratuita ya se ha utilizado. Al suscribirte se te cobrarán ${regular}.`;
  }
  if (variant === 'ko') {
    return `무료 체험을 이미 사용하셨어요. 구독 시 ${regular}이 청구돼요.`;
  }
  if (variant === 'zh-Hant') {
    return `你已使用過免費試用。訂閱時將收取 ${regular}。`;
  }
  if (variant === 'en') {
    return `Your free trial has already been used. You will be charged ${regular} at purchase.`;
  }
  return `無料トライアルは利用済みです。購入時に${regular}が請求されます。`;
};

const trialCtaFootnoteFor = (
  currency: BillingCurrency,
  selectedPlan: WebPaywallSelectedPlan,
  campaign: WebPaywallCampaignCopyContext | null,
  variant: PaywallCopyVariant,
): string => {
  const regular = planPricePhrase(currency, selectedPlan, variant);
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';

  if (campaignLabel.length > 0 && selectedPlan === 'bundle_monthly') {
    if (variant === 'de') {
      return `Heute keine Zahlung. Nach 7 Tagen ${campaignLabel}, danach ${regular}. Jederzeit kündbar.`;
    }
    if (variant === 'fr') {
      return `Aucun débit aujourd’hui. Après 7 jours, ${campaignLabel}, puis ${regular}. Résiliable à tout moment.`;
    }
    if (variant === 'it') {
      return `Nessun addebito oggi. Dopo 7 giorni, ${campaignLabel}, poi ${regular}. Annullabile in qualsiasi momento.`;
    }
    if (variant === 'es') {
      return `Sin cargo hoy. Tras 7 días, ${campaignLabel}; después, ${regular}. Cancela cuando quieras.`;
    }
    if (variant === 'ko') {
      return `오늘은 결제되지 않아요. 7일 후 ${campaignLabel}, 이후 ${regular}. 언제든 해지할 수 있어요.`;
    }
    if (variant === 'zh-Hant') {
      return `今天不會扣款。7 天後 ${campaignLabel}，之後 ${regular}。可隨時取消。`;
    }
    if (variant === 'en') {
      return `No charge today. After 7 days, ${campaignLabel}, then ${regular}. Cancel anytime.`;
    }
    return `本日のお支払いはありません。7日後から${campaignLabel}、その後は${regular}。いつでもキャンセルできます。`;
  }

  if (variant === 'de') {
    return `Heute keine Zahlung. Nach 7 Tagen ${regular}. Jederzeit kündbar.`;
  }
  if (variant === 'fr') {
    return `Aucun débit aujourd’hui. ${regular} après 7 jours. Résiliable à tout moment.`;
  }
  if (variant === 'it') {
    return `Nessun addebito oggi. ${regular} dopo 7 giorni. Annullabile in qualsiasi momento.`;
  }
  if (variant === 'es') {
    return `Sin cargo hoy. ${regular} tras 7 días. Cancela cuando quieras.`;
  }
  if (variant === 'ko') {
    return `오늘은 결제되지 않아요. 7일 후 ${regular}. 언제든 해지할 수 있어요.`;
  }
  if (variant === 'zh-Hant') {
    return `今天不會扣款。7 天後 ${regular}。可隨時取消。`;
  }
  if (variant === 'en') {
    return `No charge today. ${regular} after 7 days. Cancel anytime.`;
  }
  return `本日のお支払いはありません。7日後から${regular}。いつでもキャンセルできます。`;
};

const paidCtaFootnoteFor = (
  currency: BillingCurrency,
  selectedPlan: WebPaywallSelectedPlan,
  campaign: WebPaywallCampaignCopyContext | null,
  variant: PaywallCopyVariant,
): string => {
  const regular = planPricePhrase(currency, selectedPlan, variant);
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';

  if (campaignLabel.length > 0 && selectedPlan === 'bundle_monthly') {
    if (variant === 'de') {
      return `${campaignLabel} im Aktionszeitraum, danach ${regular}. Jederzeit kündbar.`;
    }
    if (variant === 'fr') {
      return `${campaignLabel} pendant la période promotionnelle, puis ${regular}. Résiliable à tout moment.`;
    }
    if (variant === 'it') {
      return `${campaignLabel} per il periodo promozionale, poi ${regular}. Annullabile in qualsiasi momento.`;
    }
    if (variant === 'es') {
      return `${campaignLabel} durante el periodo promocional; después, ${regular}. Cancela cuando quieras.`;
    }
    if (variant === 'ko') {
      return `프로모 기간 동안 ${campaignLabel}, 이후 ${regular}. 언제든 해지할 수 있어요.`;
    }
    if (variant === 'zh-Hant') {
      return `活動期間 ${campaignLabel}，之後 ${regular}。可隨時取消。`;
    }
    if (variant === 'en') {
      return `${campaignLabel} for the promo period, then ${regular}. Cancel anytime.`;
    }
    return `プロモ期間は${campaignLabel}、その後は${regular}（税込）。いつでも解約できます。`;
  }

  if (variant === 'de') {
    return `Abrechnung zu ${regular}. Jederzeit kündbar.`;
  }
  if (variant === 'fr') {
    return `Facturé ${regular}. Résiliable à tout moment.`;
  }
  if (variant === 'it') {
    return `Addebito di ${regular}. Annullabile in qualsiasi momento.`;
  }
  if (variant === 'es') {
    return `Se factura ${regular}. Cancela cuando quieras.`;
  }
  if (variant === 'ko') {
    return `${regular}로 청구돼요. 언제든 해지할 수 있어요.`;
  }
  if (variant === 'zh-Hant') {
    return `以 ${regular} 計費。可隨時取消。`;
  }
  if (variant === 'en') {
    return `Billed at ${regular}. Cancel anytime.`;
  }
  return `${regular}（税込）。いつでも解約できます。`;
};

const campaignBodyOverrideFor = (
  trialUsed: boolean,
  campaign: WebPaywallCampaignCopyContext | null,
  regularPrice: string,
  variant: PaywallCopyVariant,
): string | undefined => {
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';
  if (campaignLabel.length === 0) return undefined;
  if (!trialUsed) return undefined;

  if (variant === 'de') {
    return `Testphase bereits genutzt — ${campaignLabel} gilt ab heute für den Aktionszeitraum, danach ${regularPrice}. Für neue Premium + Coaching-Anmeldungen (monatlich).`;
  }
  if (variant === 'fr') {
    return `Essai déjà utilisé — ${campaignLabel} s’applique dès aujourd’hui pendant la période promotionnelle, puis ${regularPrice}. Pour toute nouvelle inscription Premium + Coaching (mensuel).`;
  }
  if (variant === 'it') {
    return `Prova già utilizzata — ${campaignLabel} si applica da oggi per il periodo promozionale, poi ${regularPrice}. Per nuove iscrizioni Premium + Coaching (mensile).`;
  }
  if (variant === 'es') {
    return `Prueba ya utilizada — ${campaignLabel} se aplica desde hoy durante el periodo promocional; después, ${regularPrice}. Para nuevas suscripciones Premium + Coaching (mensual).`;
  }
  if (variant === 'ko') {
    return `체험 이용 완료 — 오늘부터 프로모 기간 동안 ${campaignLabel}이 적용되고 이후 ${regularPrice}예요. Premium + Coaching(월간) 신규 가입용이에요.`;
  }
  if (variant === 'zh-Hant') {
    return `試用已使用 — 自今天起活動期間適用 ${campaignLabel}，之後 ${regularPrice}。適用於 Premium + Coaching（月付）新訂閱。`;
  }
  if (variant === 'en') {
    return `Trial already used — ${campaignLabel} starts today for the promo period, then ${regularPrice}. For new Premium + Coaching (Monthly) sign-ups.`;
  }
  return `トライアル利用済みのため、本日からのお申し込みで${campaignLabel}がプロモ期間中適用され、その後は${regularPrice}です。プレミアム＋コーチング（月額）の新規申し込み向け。`;
};

const COPY = {
  ja: {
    headline: 'ジャズの練習を、ここから先へ。',
    subheadline:
      'プレミアムで、フレーズディフェンス第2ブロック以降・クエスト・トレーニングを開放。',
    bundleHeadline: 'プレミアム＋個別コーチングで最短上達',
    bundleSubheadlineTrial:
      'Free会員からの初回申込限定で7日間無料。Premium全機能と個別コーチングを1つの上位プランで始められます。',
    bundleSubheadlinePaid:
      'Premium全機能と個別コーチングを含む上位プランを月額でご利用いただけます。',
    unlockHeadline: 'プレミアムで続きをプレイ',
    unlockSubheadline:
      'フレーズディフェンス第2ブロック以降・クエスト・トレーニングが遊べます。',
    softLandingHeadline: 'このコースの続きを開放',
    softLandingSubheadline:
      '第1ブロックをクリアしました。プレミアムで残りのブロックもすべてプレイできます。',
    ctaTrialGeneric: '7日間無料で始める',
    ctaBundleSubscribe: 'プレミアム＋コーチングを始める',
    ctaSubscribeGeneric: 'プレミアムを始める',
    ctaSubscribeSoftLanding: 'コースの続きへ進む',
    codeRunHeadline: 'コードランの続きをプレイ',
    codeRunSubheadline: 'プレミアムで全ブロック・全ステージを開放できます。',
    phraseDefenseHeadline: 'フレーズディフェンスの続きをプレイ',
    phraseDefenseSubheadline: 'プレミアムで第2ブロック以降を開放できます。',
  },
  en: {
    headline: 'Take your jazz practice further.',
    subheadline:
      'Unlock Phrase Defense from Block 2, Quests, and Training with Premium.',
    bundleHeadline: 'Premium + Personal Coaching',
    bundleSubheadlineTrial:
      'Start the Premium + Coaching plan with a 7-day free trial (first-time signup from Free).',
    bundleSubheadlinePaid:
      'All Premium features plus Personal Coaching in one monthly plan.',
    unlockHeadline: 'Continue with Premium',
    unlockSubheadline:
      'Play Phrase Defense from Block 2, Quests, and Training.',
    softLandingHeadline: 'Unlock the rest of this course',
    softLandingSubheadline:
      'You cleared Block 1. Go Premium to play every remaining block.',
    ctaTrialGeneric: 'Start 7-day free trial',
    ctaBundleSubscribe: 'Start Premium + Coaching',
    ctaSubscribeGeneric: 'Start Premium',
    ctaSubscribeSoftLanding: 'Continue this course',
    codeRunHeadline: 'Continue Code Run',
    codeRunSubheadline: 'Unlock all blocks and stages with Premium.',
    phraseDefenseHeadline: 'Continue Phrase Defense',
    phraseDefenseSubheadline: 'Unlock from Block 2 on with Premium.',
  },
  de: {
    headline: 'Bringe dein Jazz-Üben weiter.',
    subheadline:
      'Schalte Phrase Defense ab Block 2, Quests und Training mit Premium frei.',
    bundleHeadline: 'Premium + Persönliches Coaching',
    bundleSubheadlineTrial:
      'Starte Premium + Coaching mit 7 Tagen kostenloser Testphase (Erst-Anmeldung von Free).',
    bundleSubheadlinePaid:
      'Alle Premium-Funktionen plus persönliches Coaching in einem Monatsplan.',
    unlockHeadline: 'Mit Premium weiterspielen',
    unlockSubheadline:
      'Spiele Phrase Defense ab Block 2, Quests und Training.',
    softLandingHeadline: 'Den Rest dieses Kurses freischalten',
    softLandingSubheadline:
      'Du hast Block 1 abgeschlossen. Mit Premium spielst du alle weiteren Blöcke.',
    ctaTrialGeneric: '7 Tage kostenlos testen',
    ctaBundleSubscribe: 'Premium + Coaching starten',
    ctaSubscribeGeneric: 'Premium starten',
    ctaSubscribeSoftLanding: 'Mit dem Kurs fortfahren',
    codeRunHeadline: 'Code Run fortsetzen',
    codeRunSubheadline: 'Schalte alle Blöcke und Stages mit Premium frei.',
    phraseDefenseHeadline: 'Phrase Defense fortsetzen',
    phraseDefenseSubheadline: 'Schalte ab Block 2 alles mit Premium frei.',
  },
  fr: {
    headline: 'Faites passer votre pratique du jazz au niveau supérieur.',
    subheadline:
      'Débloquez Phrase Defense dès le bloc 2, les Quêtes et l’Entraînement avec Premium.',
    bundleHeadline: 'Premium + Coaching personnel',
    bundleSubheadlineTrial:
      'Démarrez Premium + Coaching avec 7 jours d’essai gratuit (première inscription depuis Free).',
    bundleSubheadlinePaid:
      'Toutes les fonctionnalités Premium plus le coaching personnel dans un seul forfait mensuel.',
    unlockHeadline: 'Continuer avec Premium',
    unlockSubheadline:
      'Accédez à Phrase Defense dès le bloc 2, aux Quêtes et à l’Entraînement.',
    softLandingHeadline: 'Débloquer la suite de ce cours',
    softLandingSubheadline:
      'Vous avez terminé le bloc 1. Passez à Premium pour jouer tous les blocs suivants.',
    ctaTrialGeneric: 'Essayer 7 jours gratuitement',
    ctaBundleSubscribe: 'Démarrer Premium + Coaching',
    ctaSubscribeGeneric: 'Passer à Premium',
    ctaSubscribeSoftLanding: 'Continuer ce cours',
    codeRunHeadline: 'Continuer Code Run',
    codeRunSubheadline: 'Débloquez tous les blocs et niveaux avec Premium.',
    phraseDefenseHeadline: 'Continuer Phrase Defense',
    phraseDefenseSubheadline: 'Débloquez tout à partir du bloc 2 avec Premium.',
  },
  it: {
    headline: 'Porta la tua pratica jazz al livello successivo.',
    subheadline:
      'Sblocca Phrase Defense dal blocco 2, le Quest e il Training con Premium.',
    bundleHeadline: 'Premium + Coaching personale',
    bundleSubheadlineTrial:
      'Inizia Premium + Coaching con 7 giorni di prova gratuita (prima iscrizione da Free).',
    bundleSubheadlinePaid:
      'Tutte le funzioni Premium più il coaching personale in un unico piano mensile.',
    unlockHeadline: 'Continua con Premium',
    unlockSubheadline:
      'Accedi a Phrase Defense dal blocco 2, alle Quest e al Training.',
    softLandingHeadline: 'Sblocca il resto di questo corso',
    softLandingSubheadline:
      'Hai completato il blocco 1. Passa a Premium per giocare tutti i blocchi successivi.',
    ctaTrialGeneric: 'Prova 7 giorni gratis',
    ctaBundleSubscribe: 'Inizia Premium + Coaching',
    ctaSubscribeGeneric: 'Passa a Premium',
    ctaSubscribeSoftLanding: 'Continua questo corso',
    codeRunHeadline: 'Continua Code Run',
    codeRunSubheadline: 'Sblocca tutti i blocchi e gli stage con Premium.',
    phraseDefenseHeadline: 'Continua Phrase Defense',
    phraseDefenseSubheadline: 'Sblocca tutto dal blocco 2 con Premium.',
  },
  es: {
    headline: 'Lleva tu práctica de jazz al siguiente nivel.',
    subheadline:
      'Desbloquea Phrase Defense desde el bloque 2, Misiones y Entrenamiento con Premium.',
    bundleHeadline: 'Premium + Coaching personal',
    bundleSubheadlineTrial:
      'Empieza Premium + Coaching con 7 días de prueba gratis (primera suscripción desde Free).',
    bundleSubheadlinePaid:
      'Todas las funciones Premium más coaching personal en un solo plan mensual.',
    unlockHeadline: 'Continuar con Premium',
    unlockSubheadline:
      'Accede a Phrase Defense desde el bloque 2, Misiones y Entrenamiento.',
    softLandingHeadline: 'Desbloquear el resto de este curso',
    softLandingSubheadline:
      'Completaste el bloque 1. Pasa a Premium para jugar todos los bloques restantes.',
    ctaTrialGeneric: 'Probar 7 días gratis',
    ctaBundleSubscribe: 'Empezar Premium + Coaching',
    ctaSubscribeGeneric: 'Pasar a Premium',
    ctaSubscribeSoftLanding: 'Continuar este curso',
    codeRunHeadline: 'Continuar Code Run',
    codeRunSubheadline: 'Desbloquea todos los bloques y niveles con Premium.',
    phraseDefenseHeadline: 'Continuar Phrase Defense',
    phraseDefenseSubheadline: 'Desbloquea todo desde el bloque 2 con Premium.',
  },
  ko: {
    headline: '재즈 연습, 여기서 한 단계 더.',
    subheadline:
      'Premium으로 Phrase Defense 2블록부터, 퀘스트, 트레이닝을 열어보세요.',
    bundleHeadline: 'Premium + 개인 코칭',
    bundleSubheadlineTrial:
      'Free에서 처음 가입할 때 Premium + Coaching을 7일 무료 체험으로 시작할 수 있어요.',
    bundleSubheadlinePaid:
      'Premium 전 기능과 개인 코칭이 하나의 월간 플랜에 포함돼요.',
    unlockHeadline: 'Premium으로 이어서 플레이',
    unlockSubheadline:
      'Phrase Defense 2블록부터, 퀘스트, 트레이닝을 즐길 수 있어요.',
    softLandingHeadline: '이 코스의 나머지를 열기',
    softLandingSubheadline:
      '1블록을 클리어했어요. Premium으로 남은 블록을 모두 플레이하세요.',
    ctaTrialGeneric: '7일 무료 체험 시작',
    ctaBundleSubscribe: 'Premium + Coaching 시작',
    ctaSubscribeGeneric: 'Premium 시작',
    ctaSubscribeSoftLanding: '코스 이어가기',
    codeRunHeadline: 'Code Run 이어하기',
    codeRunSubheadline: 'Premium으로 모든 블록과 스테이지를 열 수 있어요.',
    phraseDefenseHeadline: 'Phrase Defense 이어하기',
    phraseDefenseSubheadline: 'Premium으로 2블록부터 모두 열 수 있어요.',
  },
  'zh-Hant': {
    headline: '把爵士練習再推進一步。',
    subheadline: '使用 Premium 解鎖 Phrase Defense 第 2 區塊起、任務與訓練。',
    bundleHeadline: 'Premium + 個人教練',
    bundleSubheadlineTrial:
      '從 Free 首次訂閱可享 Premium + Coaching 7 天免費試用。',
    bundleSubheadlinePaid: 'Premium 全功能加上個人教練，合併為一個月付方案。',
    unlockHeadline: '繼續以 Premium 遊玩',
    unlockSubheadline: '可暢玩 Phrase Defense 第 2 區塊起、任務與訓練。',
    softLandingHeadline: '解鎖本課程剩餘內容',
    softLandingSubheadline: '你已完成第 1 區塊。升級 Premium 可遊玩所有後續區塊。',
    ctaTrialGeneric: '開始 7 天免費試用',
    ctaBundleSubscribe: '開始 Premium + Coaching',
    ctaSubscribeGeneric: '開始 Premium',
    ctaSubscribeSoftLanding: '繼續本課程',
    codeRunHeadline: '繼續 Code Run',
    codeRunSubheadline: '使用 Premium 解鎖所有區塊與關卡。',
    phraseDefenseHeadline: '繼續 Phrase Defense',
    phraseDefenseSubheadline: '使用 Premium 從第 2 區塊起全面解鎖。',
  },
} as const;

export function resolveWebPaywallCopy(
  source: PaywallSource,
  isEnglishCopy: boolean,
  trialUsed: boolean,
  billingCurrency: BillingCurrency = 'JPY',
  selectedPlan: WebPaywallSelectedPlan = 'monthly',
  campaign: WebPaywallCampaignCopyContext | null = null,
  locale?: AppLocale,
): WebPaywallResolvedCopy {
  const variant = resolvePaywallVariant(isEnglishCopy, locale);
  const base = COPY[variant];
  const campaignCtx =
    campaign != null && campaign.discountedPriceLabel.trim().length > 0 ? campaign : null;

  if (selectedPlan === 'bundle_monthly') {
    const regular = planPricePhrase(billingCurrency, 'bundle_monthly', variant);
    return {
      headline: base.bundleHeadline,
      subheadline: trialUsed ? base.bundleSubheadlinePaid : base.bundleSubheadlineTrial,
      features: BUNDLE_COACHING_FEATURES[variant],
      ctaLabel: trialUsed ? base.ctaBundleSubscribe : base.ctaTrialGeneric,
      trialUsedNotice: trialUsed
        ? trialUsedNoticeFor(billingCurrency, 'bundle_monthly', campaignCtx, variant)
        : undefined,
      ctaFootnote: trialUsed
        ? paidCtaFootnoteFor(billingCurrency, 'bundle_monthly', campaignCtx, variant)
        : trialCtaFootnoteFor(billingCurrency, 'bundle_monthly', campaignCtx, variant),
      campaignBodyOverride: campaignBodyOverrideFor(
        trialUsed,
        campaignCtx,
        regular,
        variant,
      ),
    };
  }

  // Premium standalone plans (monthly / yearly) do not include a free trial on Web Stripe.
  const features = PREMIUM_BENEFIT_FEATURES[variant];
  const ctaFootnote = paidCtaFootnoteFor(
    billingCurrency,
    selectedPlan,
    null,
    variant,
  );

  if (source === 'soft_landing') {
    return {
      headline: base.softLandingHeadline,
      subheadline: base.softLandingSubheadline,
      features,
      ctaLabel: base.ctaSubscribeSoftLanding,
      ctaFootnote,
    };
  }

  if (
    source === 'chapter_complete' ||
    source === 'resume_modal' ||
    source === 'main_quest'
  ) {
    return {
      headline: base.unlockHeadline,
      subheadline: base.unlockSubheadline,
      features,
      ctaLabel: base.ctaSubscribeGeneric,
      ctaFootnote,
    };
  }

  if (source === 'code_run') {
    return {
      headline: base.codeRunHeadline,
      subheadline: base.codeRunSubheadline,
      features,
      ctaLabel: base.ctaSubscribeGeneric,
      ctaFootnote,
    };
  }

  if (source === 'phrase_defense') {
    return {
      headline: base.phraseDefenseHeadline,
      subheadline: base.phraseDefenseSubheadline,
      features,
      ctaLabel: base.ctaSubscribeGeneric,
      ctaFootnote,
    };
  }

  return {
    headline: base.headline,
    subheadline: base.subheadline,
    features,
    ctaLabel: base.ctaSubscribeGeneric,
    ctaFootnote,
  };
}
