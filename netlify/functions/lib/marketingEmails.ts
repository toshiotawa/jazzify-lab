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

type Copy = { ja: [string, string]; en: [string, string]; path: string };
const copy: Record<MarketingEmailKey, Copy> = {
  day0: { ja: ['Jazzifyの使い方：まずは1つ選ぶ', 'Jazzifyへようこそ。ホームから「コース」を開き、気になる練習を1つ選んでください。説明を読んだら、まず短い時間だけ試してみましょう。'], en: ['Getting started with Jazzify', 'Welcome to Jazzify. Open Courses from the home screen, choose one practice activity, and try it for a few minutes.'], path: '/main/courses' },
  day1: { ja: ['練習を始めるときのヒント', 'コース一覧から目的に合う練習を選び、画面の指示に沿って演奏してみましょう。難しければ、短い区間を繰り返すところから始めてください。'], en: ['Your first practice session', 'Choose an activity that matches your goal and follow the on-screen instructions. If it feels difficult, start by repeating a short section.'], path: '/main/courses' },
  day2: { ja: ['鍵盤の接続を確認する', 'MIDIキーボードや電子ピアノをお持ちなら、接続方法をご確認ください。うまく認識されない場合はケーブルと端末の接続を確認してみましょう。'], en: ['Connect your keyboard', 'If you have a MIDI keyboard or digital piano, check the connection guide. If it is not detected, check the cable and device connection.'], path: '/help/ios-midi' },
  day3: { ja: ['コードを見て弾く練習', 'コードネームを見て鍵盤を押さえる練習には、コードランを試してみてください。まずは正確さを優先し、慣れてから速度を上げましょう。'], en: ['Practice playing chords', 'Try Chord Run to practice responding to chord names on the keyboard. Start accurately, then increase your speed as you become comfortable.'], path: MARKETING_CHORD_RUN_BEGINNER_PATH },
  day7: { ja: ['続けやすい練習の決め方', '練習を始める前に、今日取り組む内容を1つだけ決めてみましょう。短くても定期的に弾き、前回難しかったところを確かめるのがおすすめです。'], en: ['Make practice manageable', 'Before you begin, choose just one thing to work on. Short, regular sessions give you a chance to revisit what was difficult last time.'], path: '/main/courses' },
  day10: { ja: ['音を聴いて返す練習', '耳で聴いた音に反応する練習を試してみませんか。音をよく聴き、急がずに鍵盤で返してみてください。'], en: ['Practice listening and responding', 'Try an ear-training activity: listen carefully and take your time finding the notes on the keyboard.'], path: '/main/play/ear-training' },
  day14: { ja: ['サバイバルで反復する', 'サバイバルモードではゲームを通じて演奏を繰り返せます。無理のない範囲で挑戦し、苦手な部分を見つけてみましょう。'], en: ['Repeat in Survival mode', 'Survival mode lets you practice through a game. Try it at a comfortable pace and notice which parts need more work.'], path: '/main/play/survival' },
  day21: { ja: ['練習を振り返る', '最近の練習で難しかったことを1つ思い出し、それに合う練習を選んでみましょう。できる速さで繰り返すことが次の一歩です。'], en: ['Review your practice', 'Think of one thing that was difficult recently and choose an activity that addresses it. Repeat at a pace you can manage.'], path: '/main/courses' },
  day30: { ja: ['Jazzifyの使い方メールについて', '使い方のご案内は今回で一区切りです。操作について分からないことがあれば、お問い合わせフォームからご連絡ください。'], en: ['Your Jazzify guide emails', 'This concludes the introductory guide. If you have questions about using Jazzify, please contact us.'], path: '/contact' },
  trial_start: { ja: ['トライアル中の練習を選ぶ', 'トライアル開始ありがとうございます。コース一覧から目的に合う練習を選び、実際に弾きながら使い心地をお試しください。'], en: ['Choose a practice activity during your trial', 'Thank you for starting a trial. Explore Courses, choose an activity that fits your goal, and try playing it.'], path: '/main/courses' },
  paywall_nudge: { ja: ['プランを確認する', '利用できる内容やプランの詳細はアカウント画面で確認できます。ご自身の練習に合うか、内容を見てからご検討ください。'], en: ['Review your plan options', 'You can review plan details from your account. Take a look and decide whether they fit your practice.'], path: '/main/account' },
  dormant_14d: { ja: ['久しぶりの練習に', '久しぶりに練習するときは、以前取り組んだ内容を短時間だけ振り返るところから始めてみてください。'], en: ['Returning to practice', 'When you return, consider starting with a short review of an activity you have tried before.'], path: '/main/courses' },
  never_played_5d: { ja: ['最初の練習の選び方', 'まだ練習を始めていない場合は、コース一覧から気になるものを選び、画面の説明に沿って試してみてください。'], en: ['Choose your first activity', 'If you have not started yet, choose an activity in Courses and follow its on-screen instructions.'], path: '/main/courses' },
};

const escapeHtml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const paywallMessage = (input: MarketingEmailInput): { subject: string; body: string; path: string; label: string } => {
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
  const paywall = key === 'paywall_nudge' ? paywallMessage(input) : null;
  const [subject, body] = paywall ? [paywall.subject, paywall.body] : item[input.locale];
  const path = paywall ? paywall.path : item.path;
  const url = buildMarketingTrackedUrl(input.locale, key, 'cta_open', path);
  const label = paywall ? paywall.label : (input.locale === 'ja' ? 'Jazzifyで確認する' : 'Open in Jazzify');
  const tokushohoPath = input.platform === 'ios' ? '/legal/tokushoho/ios' : '/legal/tokushoho';
  const tokushohoUrl = buildMarketingTrackedUrl(input.locale, key, 'footer_tokushoho', tokushohoPath);
  const tokushohoLabel = input.locale === 'ja' ? '特定商取引法に基づく表記' : 'Specified Commercial Transactions Act';
  const unsubscribe = input.locale === 'ja' ? '配信停止' : 'Unsubscribe';
  const reason = input.locale === 'ja' ? 'このメールはJazzifyからのメール配信に同意された方へお送りしています。' : 'You are receiving this email because you opted in to Jazzify emails.';
  return {
    subject,
    html: `<!DOCTYPE html><html lang="${input.locale}"><body style="font-family:sans-serif;line-height:1.7;max-width:600px;margin:auto;padding:24px"><h1>${escapeHtml(subject)}</h1><p>${escapeHtml(body)}</p><p><a href="${escapeHtml(url)}">${label}</a></p><hr><p>${reason}</p><p>Jazzify（KindWords LLC） · <a href="${escapeHtml(tokushohoUrl)}">${tokushohoLabel}</a> · <a href="${escapeHtml(input.unsubscribeUrl)}">${unsubscribe}</a></p></body></html>`,
  };
};
