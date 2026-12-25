import { buildMarketingTrackedUrl, type MarketingEmailKey, type MarketingEmailLocale } from './marketingEmailUrls';

export type { MarketingEmailKey, MarketingEmailLocale } from './marketingEmailUrls';
export type MarketingEmailPlatform = 'web' | 'ios';
export interface MarketingEmailInput {
  locale: MarketingEmailLocale;
  unsubscribeUrl: string;
  includeTrialCta: boolean;
  platform: MarketingEmailPlatform;
}
export interface MarketingEmailContent { subject: string; html: string }
export const MARKETING_EMAIL_FROM = 'Jazzify <noreply@auth.jazzify.jp>';

/** コードラン初級コース。`/main/play/code-run` はコース一覧へリダイレクトされる。 */
export const MARKETING_CHORD_RUN_BEGINNER_PATH = '/main/courses/5fff9e19-f04a-595f-b666-b9dcf4aa765c';

type LocalizedPair = readonly [string, string];
type Copy = {
  ja: LocalizedPair;
  en: LocalizedPair;
  de?: LocalizedPair;
  fr?: LocalizedPair;
  ko?: LocalizedPair;
  'zh-Hant'?: LocalizedPair;
  it?: LocalizedPair;
  es?: LocalizedPair;
  path: string;
};

const copy: Record<MarketingEmailKey, Copy> = {
  day0: {
    ja: ['Jazzifyの使い方：まずは1つ選ぶ', 'Jazzifyへようこそ。ホームから「コース」を開き、気になる練習を1つ選んでください。説明を読んだら、まず短い時間だけ試してみましょう。'],
    en: ['Getting started with Jazzify', 'Welcome to Jazzify. Open Courses from the home screen, choose one practice activity, and try it for a few minutes.'],
    de: ['Erste Schritte mit Jazzify', 'Willkommen bei Jazzify. Öffne „Kurse“ auf dem Startbildschirm, wähle eine Übung aus und probiere sie ein paar Minuten lang aus.'],
    fr: ['Premiers pas avec Jazzify', 'Bienvenue sur Jazzify. Ouvrez « Cours » depuis l’écran d’accueil, choisissez un exercice et essayez-le pendant quelques minutes.'],
    path: '/main/courses',
  },
  day1: {
    ja: ['練習を始めるときのヒント', 'コース一覧から目的に合う練習を選び、画面の指示に沿って演奏してみましょう。難しければ、短い区間を繰り返すところから始めてください。'],
    en: ['Your first practice session', 'Choose an activity that matches your goal and follow the on-screen instructions. If it feels difficult, start by repeating a short section.'],
    de: ['Deine erste Übungseinheit', 'Wähle eine Übung passend zu deinem Ziel und folge den Hinweisen auf dem Bildschirm. Wenn es schwierig wirkt, wiederhole zunächst einen kurzen Abschnitt.'],
    fr: ['Votre première séance', 'Choisissez un exercice adapté à votre objectif et suivez les indications à l’écran. Si cela semble difficile, répétez d’abord un court passage.'],
    path: '/main/courses',
  },
  day2: {
    ja: ['鍵盤の接続を確認する', 'MIDIキーボードや電子ピアノをお持ちなら、接続方法をご確認ください。うまく認識されない場合はケーブルと端末の接続を確認してみましょう。'],
    en: ['Connect your keyboard', 'If you have a MIDI keyboard or digital piano, check the connection guide. If it is not detected, check the cable and device connection.'],
    de: ['Verbinde dein Keyboard', 'Wenn du ein MIDI-Keyboard oder Digitalpiano hast, sieh dir die Verbindungsanleitung an und prüfe bei Bedarf Kabel und Gerät.'],
    fr: ['Connectez votre clavier', 'Si vous avez un clavier MIDI ou un piano numérique, consultez le guide de connexion et vérifiez le câble et l’appareil si nécessaire.'],
    path: '/help/ios-midi',
  },
  day3: {
    ja: ['コードを見て弾く練習', 'コードネームを見て鍵盤を押さえる練習には、コードランを試してみてください。まずは正確さを優先し、慣れてから速度を上げましょう。'],
    en: ['Practice playing chords', 'Try Chord Run to practice responding to chord names on the keyboard. Start accurately, then increase your speed as you become comfortable.'],
    de: ['Akkorde sicher greifen', 'Probiere Chord Run aus, um schnell auf Akkordsymbole zu reagieren. Spiele zuerst präzise und steigere danach das Tempo.'],
    fr: ['Maîtriser vos accords', 'Essayez Chord Run pour réagir rapidement aux symboles d’accords. Jouez d’abord avec précision, puis augmentez le tempo.'],
    path: MARKETING_CHORD_RUN_BEGINNER_PATH,
  },
  day7: {
    ja: ['続けやすい練習の決め方', '練習を始める前に、今日取り組む内容を1つだけ決めてみましょう。短くても定期的に弾き、前回難しかったところを確かめるのがおすすめです。'],
    en: ['Make practice manageable', 'Before you begin, choose just one thing to work on. Short, regular sessions give you a chance to revisit what was difficult last time.'],
    de: ['Üben leicht gemacht', 'Nimm dir vor dem Start nur ein einziges Thema vor. Kurze, regelmäßige Einheiten helfen dir, schwierige Stellen gezielt zu festigen.'],
    fr: ['Rendre la pratique facile', 'Choisissez un seul objectif avant de commencer. Des séances courtes et régulières permettent de consolider les passages difficiles.'],
    path: '/main/courses',
  },
  day10: {
    ja: ['音を聴いて返す練習', '耳で聴いた音に反応する練習を試してみませんか。音をよく聴き、急がずに鍵盤で返してみてください。'],
    en: ['Practice listening and responding', 'Try an ear-training activity: listen carefully and take your time finding the notes on the keyboard.'],
    de: ['Zuhören und nachspielen', 'Probiere eine Gehörbildungs-Übung aus: Höre genau hin und finde die Töne in Ruhe auf deinem Instrument.'],
    fr: ['Écouter et rejouer', 'Essayez un exercice de formation auditive : écoutez attentivement et retrouvez les notes calmement sur votre instrument.'],
    path: '/main/play/ear-training',
  },
  day14: {
    ja: ['サバイバルで反復する', 'サバイバルモードではゲームを通じて演奏を繰り返せます。無理のない範囲で挑戦し、苦手な部分を見つけてみましょう。'],
    en: ['Repeat in Survival mode', 'Survival mode lets you practice through a game. Try it at a comfortable pace and notice which parts need more work.'],
    de: ['Im Survival-Modus wiederholen', 'Im Survival-Modus übst du spielerisch im Takt. Spiele in deinem Tempo und finde heraus, welche Stellen noch Übung brauchen.'],
    fr: ['Répéter en mode Survival', 'Le mode Survival vous permet de pratiquer en rythme tout en jouant. Avancez à votre allure et repérez les passages à renforcer.'],
    path: '/main/play/survival',
  },
  day21: {
    ja: ['練習を振り返る', '最近の練習で難しかったことを1つ思い出し、それに合う練習を選んでみましょう。できる速さで繰り返すことが次の一歩です。'],
    en: ['Review your practice', 'Think of one thing that was difficult recently and choose an activity that addresses it. Repeat at a pace you can manage.'],
    de: ['Dein Training überprüfen', 'Wähle ein Thema, das dir zuletzt schwerfiel, und übe es in einem gut kontrollierbaren Tempo.'],
    fr: ['Revoir votre pratique', 'Reprenez un point qui vous a semblé difficile récemment et travaillez-le à un tempo confortable.'],
    path: '/main/courses',
  },
  day30: {
    ja: ['Jazzifyの使い方メールについて', '使い方のご案内は今回で一区切りです。操作について分からないことがあれば、お問い合わせフォームからご連絡ください。'],
    en: ['Your Jazzify guide emails', 'This concludes the introductory guide. If you have questions about using Jazzify, please contact us.'],
    de: ['Deine Jazzify-Einführungsserie', 'Damit endet unsere kurze Einführungsserie. Bei Fragen zu Jazzify erreichst du uns jederzeit über das Kontaktformular.'],
    fr: ['Votre série de bienvenue Jazzify', 'Cette série d’introduction se termine ici. Pour toute question sur Jazzify, écrivez-nous à tout moment via le formulaire de contact.'],
    path: '/contact',
  },
  trial_start: {
    ja: ['トライアル中の練習を選ぶ', 'トライアル開始ありがとうございます。コース一覧から目的に合う練習を選び、実際に弾きながら使い心地をお試しください。'],
    en: ['Choose a practice activity during your trial', 'Thank you for starting a trial. Explore Courses, choose an activity that fits your goal, and try playing it.'],
    de: ['Wähle deine erste Übung in der Testphase', 'Danke für den Start deiner Testphase. Öffne „Kurse“, wähle eine passende Übung und probiere sie direkt aus.'],
    fr: ['Choisissez votre premier exercice', 'Merci d’avoir démarré votre période d’essai. Ouvrez « Cours », choisissez un exercice adapté et essayez-le dès maintenant.'],
    path: '/main/courses',
  },
  paywall_nudge: {
    ja: ['プランを確認する', '利用できる内容やプランの詳細はアカウント画面で確認できます。ご自身の練習に合うか、内容を見てからご検討ください。'],
    en: ['Review your plan options', 'You can review plan details from your account. Take a look and decide whether they fit your practice.'],
    de: ['Tarifoptionen ansehen', 'In deinem Konto findest du alle Details zu den verfügbaren Tarifen.'],
    fr: ['Découvrir nos offres', 'Retrouvez tous les détails des formules disponibles dans votre compte.'],
    path: '/main/account',
  },
  dormant_14d: {
    ja: ['久しぶりの練習に', '久しぶりに練習するときは、以前取り組んだ内容を短時間だけ振り返るところから始めてみてください。'],
    en: ['Returning to practice', 'When you return, consider starting with a short review of an activity you have tried before.'],
    de: ['Zurück ans Instrument', 'Wenn du wieder einsteigst, beginne am besten mit einer kurzen Wiederholung einer bekannten Übung.'],
    fr: ['Reprendre votre instrument', 'Pour reprendre en douceur, commencez par une courte répétition d’un exercice que vous connaissez déjà.'],
    path: '/main/courses',
  },
  never_played_5d: {
    ja: ['最初の練習の選び方', 'まだ練習を始めていない場合は、コース一覧から気になるものを選び、画面の説明に沿って試してみてください。'],
    en: ['Choose your first activity', 'If you have not started yet, choose an activity in Courses and follow its on-screen instructions.'],
    de: ['Wähle deine erste Übung', 'Wenn du noch nicht gestartet hast, öffne „Kurse“, wähle eine Übung und folge den Hinweisen auf dem Bildschirm.'],
    fr: ['Choisissez votre premier exercice', 'Si vous n’avez pas encore commencé, ouvrez « Cours », sélectionnez un exercice et suivez les indications à l’écran.'],
    path: '/main/courses',
  },
};

const escapeHtml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FOOTER_COPY: Partial<Record<MarketingEmailLocale, {
  openLabel: string;
  tokushohoLabel: string;
  unsubscribe: string;
  reason: string;
}>> = {
  ja: {
    openLabel: 'Jazzifyで確認する',
    tokushohoLabel: '特定商取引法に基づく表記',
    unsubscribe: '配信停止',
    reason: 'このメールはJazzifyからのメール配信に同意された方へお送りしています。',
  },
  en: {
    openLabel: 'Open in Jazzify',
    tokushohoLabel: 'Specified Commercial Transactions Act',
    unsubscribe: 'Unsubscribe',
    reason: 'You are receiving this email because you opted in to Jazzify emails.',
  },
  de: {
    openLabel: 'In Jazzify öffnen',
    tokushohoLabel: 'Rechtliche Hinweise',
    unsubscribe: 'Abmelden',
    reason: 'Du erhältst diese E-Mail, weil du dem Erhalt von Jazzify-E-Mails zugestimmt hast.',
  },
  fr: {
    openLabel: 'Ouvrir dans Jazzify',
    tokushohoLabel: 'Mentions légales',
    unsubscribe: 'Se désabonner',
    reason: 'Vous recevez cet e-mail car vous avez accepté de recevoir les messages Jazzify.',
  },
  ko: {
    openLabel: 'Jazzify에서 열기',
    tokushohoLabel: '법적 고지',
    unsubscribe: '수신 거부',
    reason: 'Jazzify 이메일 수신에 동의하셨기 때문에 이 메일을 받고 있어요.',
  },
  'zh-Hant': {
    openLabel: '在 Jazzify 中開啟',
    tokushohoLabel: '法定揭露',
    unsubscribe: '取消訂閱',
    reason: '你會收到此郵件是因為已同意接收 Jazzify 電子郵件。',
  },
  it: {
    openLabel: 'Apri in Jazzify',
    tokushohoLabel: 'Note legali',
    unsubscribe: 'Annulla iscrizione',
    reason: 'Ricevi questa e-mail perché hai accettato i messaggi Jazzify.',
  },
};

const paywallMessage = (input: MarketingEmailInput): { subject: string; body: string; path: string; label: string } => {
  if (input.locale === 'zh-Hant') {
    if (input.platform === 'ios') {
      return {
        subject: '查看方案價格',
        body: input.includeTrialCta
          ? '可在 Jazzify App「設定 → 訂閱項目」查看 Premium 與進階方案（符合資格可享 7 天免費試用）。'
          : '可在 Jazzify App「設定 → 訂閱項目」訂閱 Premium。',
        path: '/main',
        label: '開啟 App',
      };
    }
    return {
      subject: '查看方案價格',
      body: input.includeTrialCta
        ? '可在帳戶頁面查看 Premium 與個人教練方案（首次訂閱可享 7 天免費試用）。'
        : '可在帳戶頁面查看可用方案詳情。',
      path: '/main/account',
      label: '在 Jazzify 中開啟',
    };
  }
  if (input.locale === 'it') {
    if (input.platform === 'ios') {
      return {
        subject: 'Scopri i piani',
        body: input.includeTrialCta
          ? 'Premium e i piani superiori (con 7 giorni di prova gratuita se idoneo) sono in Impostazioni → Abbonamenti nell’app Jazzify.'
          : 'Puoi abbonarti a Premium in Impostazioni → Abbonamenti nell’app Jazzify.',
        path: '/main',
        label: 'Apri app',
      };
    }
    return {
      subject: 'Scopri i piani',
      body: input.includeTrialCta
        ? 'Premium e coaching personale (7 giorni di prova gratuita per le prime iscrizioni da Free) sono nella schermata account.'
        : 'I dettagli dei piani disponibili sono nella schermata account.',
      path: '/main/account',
      label: 'Apri in Jazzify',
    };
  }
  if (input.locale === 'ko') {
    if (input.platform === 'ios') {
      return {
        subject: '요금 플랜 보기',
        body: input.includeTrialCta
          ? 'Premium 및 상위 플랜(자격에 따라 7일 무료 체험)은 Jazzify 앱 설정 → 구독에서 확인할 수 있어요.'
          : 'Jazzify 앱 설정 → 구독에서 Premium을 구독할 수 있어요.',
        path: '/main',
        label: '앱 열기',
      };
    }
    return {
      subject: '요금 플랜 보기',
      body: input.includeTrialCta
        ? 'Premium과 개인 코칭(첫 가입 시 7일 무료 체험) 안내는 계정 화면에서 확인할 수 있어요.'
        : '이용 가능한 플랜 상세는 계정 화면에서 확인할 수 있어요.',
      path: '/main/account',
      label: 'Jazzify에서 열기',
    };
  }
  if (input.locale === 'fr') {
    if (input.platform === 'ios') {
      return {
        subject: 'Découvrir nos offres',
        body: input.includeTrialCta
          ? 'Retrouvez Premium et les formules supérieures (avec essai gratuit de 7 jours selon éligibilité) dans l’app Jazzify sous Réglages → Abonnements.'
          : 'Vous pouvez souscrire à Premium dans l’app Jazzify sous Réglages → Abonnements.',
        path: '/main',
        label: 'Ouvrir l’app',
      };
    }
    return {
      subject: 'Découvrir nos offres',
      body: input.includeTrialCta
        ? 'Retrouvez les détails de Premium et du Coaching personnel (7 jours gratuits pour la première souscription) dans votre compte.'
        : 'Retrouvez tous les détails des formules disponibles dans votre compte.',
      path: '/main/account',
      label: 'Ouvrir dans Jazzify',
    };
  }
  if (input.locale === 'de') {
    if (input.platform === 'ios') {
      return {
        subject: 'Tarifoptionen ansehen',
        body: input.includeTrialCta
          ? 'Premium und höhere Tarife (ggf. mit 7 Tagen kostenloser Testphase) findest du in der Jazzify-App unter Einstellungen → Abonnements.'
          : 'Du kannst Premium in der Jazzify-App unter Einstellungen → Abonnements abschließen.',
        path: '/main',
        label: 'App öffnen',
      };
    }
    return {
      subject: 'Tarifoptionen ansehen',
      body: input.includeTrialCta
        ? 'Details zu Premium und Personal Coaching (7 Tage kostenlos testen für Erst-Abonnenten) findest du in deinem Konto.'
        : 'Details zu den verfügbaren Tarifen findest du in deinem Konto.',
      path: '/main/account',
      label: 'In Jazzify öffnen',
    };
  }
  if (input.platform === 'ios') {
    if (input.locale === 'ja') {
      return {
        subject: 'プランを確認する',
        body: input.includeTrialCta
          ? 'プレミアムや上位プラン（初回7日間無料トライアル付き）は、Jazzifyアプリの「設定 → サブスクリプション」から確認できます。'
          : '続きを利用するには、Jazzifyアプリの「設定 → サブスクリプション」からプレミアムに加入できます。',
        path: '/main',
        label: 'アプリを開く',
      };
    }
    return {
      subject: 'Review your plan options',
      body: input.includeTrialCta
        ? 'You can review Premium and higher plans (with a 7-day free trial where eligible) in the Jazzify app under Settings → Subscriptions.'
        : 'To continue, you can subscribe to Premium in the Jazzify app under Settings → Subscriptions.',
      path: '/main',
      label: 'Open the app',
    };
  }
  if (input.locale === 'ja') {
    return {
      subject: 'プランを確認する',
      body: input.includeTrialCta
        ? 'プレミアムやコーチング（初回7日間無料トライアル付き）の詳細は、アカウント画面で確認できます。ご自身の練習に合うか、内容を見てからご検討ください。'
        : '利用できる内容やプランの詳細はアカウント画面で確認できます。ご自身の練習に合うか、内容を見てからご検討ください。',
      path: '/main/account',
      label: 'Jazzifyで確認する',
    };
  }
  return {
    subject: 'Review your plan options',
    body: input.includeTrialCta
      ? 'You can review Premium and Personal Coaching (with a 7-day free trial for first-time subscribers) from your account, then decide whether they fit your practice.'
      : 'You can review plan details from your account. Take a look and decide whether they fit your practice.',
    path: '/main/account',
    label: 'Open in Jazzify',
  };
};

export const buildMarketingEmail = (key: MarketingEmailKey, input: MarketingEmailInput): MarketingEmailContent => {
  const item = copy[key];
  const resolvedPair = item[input.locale] ?? (input.locale === 'ja' ? item.ja : item.en);
  const paywall = key === 'paywall_nudge' ? paywallMessage(input) : null;
  const [subject, body] = paywall ? [paywall.subject, paywall.body] : resolvedPair;
  const path = paywall ? paywall.path : item.path;
  const footer = FOOTER_COPY[input.locale] ?? FOOTER_COPY.en!;
  const url = buildMarketingTrackedUrl(input.locale, key, 'cta_open', path);
  const label = paywall ? paywall.label : footer.openLabel;
  const tokushohoPath = input.platform === 'ios' ? '/legal/tokushoho/ios' : '/legal/tokushoho';
  const tokushohoUrl = buildMarketingTrackedUrl(input.locale, key, 'footer_tokushoho', tokushohoPath);
  return {
    subject,
    html: `<!DOCTYPE html><html lang="${input.locale}"><body style="font-family:sans-serif;line-height:1.7;max-width:600px;margin:auto;padding:24px"><h1>${escapeHtml(subject)}</h1><p>${escapeHtml(body)}</p><p><a href="${escapeHtml(url)}">${label}</a></p><hr><p>${footer.reason}</p><p>Jazzify（KindWords LLC） · <a href="${escapeHtml(tokushohoUrl)}">${footer.tokushohoLabel}</a> · <a href="${escapeHtml(input.unsubscribeUrl)}">${footer.unsubscribe}</a></p></body></html>`,
  };
};
