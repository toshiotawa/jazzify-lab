import React from 'react';
import { Link } from 'react-router-dom';
import PublicPageHelmet from '@/components/seo/PublicPageHelmet';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';

const CoachingPublicPage: React.FC = () => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const en = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });

  const examples = en
    ? [
        ['plan', 'Your 14-day practice plan', 'Clear daily tasks, practice notes, and day-by-day unlocks.'],
        ['slides', 'Slides & embedded drills', 'Theory slides paired with quizzes and interactive playing challenges.'],
        ['messages', 'Daily feedback & requests', 'Daily replies, audio/image sharing, and schedule adjustments.'],
      ]
    : [
        ['plan', '14日間の練習プラン', 'その日やること・練習メモ・進捗がひと目でわかる設計。'],
        ['slides', 'スライド教材＆実践課題', '解説スライドと確認クイズ、ゲーム実践課題が一体に。'],
        ['messages', 'メッセージ＆軌道修正', '1日1回をめどに返信し、ブロック切替時に永吉俊雄が調整。'],
      ];

  const pillars = en
    ? [
        {
          tag: 'Personal plan',
          title: 'Built from your Day 1 questionnaire',
          body: 'Your first 14-day block starts the day you join. Share your instrument, experience, goals, and sound environment so we can shape both your 14-day focus and longer-term roadmap.',
        },
        {
          tag: 'Daily rhythm',
          title: 'Unlocks at 0:00 in your timezone',
          body: 'Each day opens in order at local midnight—no future-day spoilers. Missed a day? Catch up anytime by completing past unlocked days together.',
        },
        {
          tag: 'Practice-ready',
          title: 'Slides, embedded game drills & daily notes',
          body: 'Every day combines focused lesson slides, interactive playing challenges (staff battles, phrase defense, precision training), and a quick practice note to report difficulty.',
        },
        {
          tag: 'Adaptive support',
          title: 'Daily replies & schedule requests',
          body: 'Messages are answered once a day, and your curriculum is adapted based on your notes and progress. Need playing tasks only on days you can play out loud? Just ask.',
        },
      ]
    : [
        {
          tag: 'あなた専用設計',
          title: '契約当日の「初回アンケート」からスタート',
          body: '契約したその日が第1ブロックの1日目。楽器・経験・練習時間・音を出せる曜日・目標を伺い、14日間の練習プランと中長期の目標を一緒に組み立てます。',
        },
        {
          tag: '無理なく続く設計',
          title: 'お使いのタイムゾーンの0:00に毎日開放',
          body: '順番にクリアして次へ進む設計で、未来の日付は当日までロック。練習できない日があっても、後からまとめて消化できるので忙しい方でも安心です。',
        },
        {
          tag: 'インプット×実践',
          title: 'スライド教材・ゲーム課題・毎日の練習メモ',
          body: '解説スライドの中に譜面バトルやフレーズディフェンス、精密トレーニングなどの実践課題を組み込み。「簡単すぎた／難しすぎた」を毎日のメモで伝えられます。',
        },
        {
          tag: '毎日の返信 × 永吉俊雄の伴走',
          title: '1日1回の返信＋2週間に1度の永吉俊雄による調整',
          body: 'メッセージの返信は1日1回をめどに行います。さらに約2週間に1度、ブロックが変わるタイミングで永吉俊雄がカリキュラムの調整や個別の返信も行います。',
        },
      ];

  const steps = en
    ? [
        ['01', 'Day 1: Initial Questionnaire', 'Start immediately on the day you subscribe by sharing your instrument, current level, practice schedule, and goals.'],
        ['02', 'Follow your 14-day block', 'New daily tasks unlock at 0:00 in your local timezone. Complete slides, embedded playing drills, and your daily practice note.'],
        ['03', 'Daily replies & adjustments', 'Send questions, audio clips, or schedule requests (like which days you can play out loud). Messages are answered once a day, and your tasks are refined.'],
        ['04', 'Move to the next 14-day block', 'Every 14 days, we review what clicked and set your next clear goal so you keep advancing steadily.'],
      ]
    : [
        ['01', '1日目：初回アンケートに回答', '契約当日からスタート。楽器・経験・1日の練習時間・音を出せる環境・できるようになりたい曲を教えてください。'],
        ['02', '毎日0:00に届く課題に取り組む', '現地タイムゾーンの0:00に次の日が開放。スライド・実践ゲーム課題・「今日の練習メモ」を自分のペースでクリアします。'],
        ['03', 'メッセージとメモで日々の軌道修正', '質問や演奏音声の共有、「この曜日だけ音を出せる」といった要望もOK。メッセージには1日1回をめどに返信し、難易度や課題を調整します。'],
        ['04', '14日ごとに次のブロックへ進化', '2週間ごとに永吉俊雄が全体の進捗を確認し、次の14日間の目標とカリキュラムを調整してステップアップします。'],
      ];

  const faqs = en
    ? [
        {
          q: 'Can I catch up if I miss a day?',
          a: 'Yes. Past days that have already unlocked can be completed together later at your own pace. Future days unlock one by one at 0:00 in your local timezone and cannot be played ahead of schedule.',
        },
        {
          q: 'What if I can only play out loud on certain days?',
          a: 'Tell us in the initial questionnaire or in Messages. We can schedule playing assignments on the specific days you can make sound, and keep other days focused on slides, theory, or ear training.',
        },
        {
          q: 'How do message replies and curriculum adjustments work?',
          a: 'Messages are answered once a day. Based on your messages, daily practice notes, and lesson progress, your curriculum and assignments are adjusted.',
        },
        {
          q: 'How do pricing, trial, and cancellation work?',
          a: 'Premium + Coaching is $59.99/month on Web (with a 7-day free trial for first-time signups from Free). Existing monthly Stripe Premium members can upgrade immediately with prorated billing. You can downgrade to Premium or cancel anytime.',
        },
      ]
    : [
        {
          q: '練習できない日があって、課題をためてしまっても大丈夫ですか？',
          a: 'はい、大丈夫です。すでに開放された過去日の課題は、後からまとめてプレイして追いつくことができます（未来の日付の課題は、お使いのタイムゾーンの0:00になるまでプレイできません）。',
        },
        {
          q: '音を出せる曜日が限られています。合わせてもらえますか？',
          a: 'はい。「水曜と日曜だけ音を出せるので、その日に演奏課題を作ってほしい」といったご要望にも対応できます。初回アンケートやメッセージでお気軽にお知らせください。',
        },
        {
          q: 'メッセージの返信やカリキュラム調整は誰が行いますか？',
          a: 'メッセージの返信は1日1回をめどに行います。約2週間に1度、ブロックが変わるタイミングで永吉俊雄がカリキュラムの調整や個別の返信も行います。',
        },
        {
          q: '料金・申し込み条件・解約方法を教えてください。',
          a: 'Web版の「プレミアム＋コーチング」は月額¥9,960（税込）の単一上位プランです。Free会員からの初回申込は7日間無料トライアル付き、既存のStripe月額Premium会員の方は残期間分の差額のみ日割り請求で即時アップグレードできます。プレミアム月額へのダウングレードや解約もいつでも可能です。',
        },
      ];

  return (
    <main className="h-screen overflow-y-auto bg-slate-950 text-slate-100">
      <PublicPageHelmet
        title={en ? 'Personal Coaching | Jazzify' : '個別コーチング | Jazzify'}
        description={
          en
            ? 'A personalized 14-day jazz practice plan starting from Day 1, with daily tasks, interactive slides, practice notes, and daily message replies.'
            : '契約当日の初回アンケートから始まる、あなた専用の14日間ジャズ練習プラン。毎日の課題・スライド実践・1日1回をめどにしたメッセージ返信＋2週間に1度の永吉俊雄による調整で迷わず上達。'
        }
        htmlLang={en ? 'en' : 'ja'}
      />
      <div className="mx-auto max-w-5xl px-6 py-12 sm:py-20 space-y-16">
        <header className="space-y-6 max-w-3xl">
          <Link to="/" className="text-cyan-300 font-bold">
            Jazzify
          </Link>
          <p className="text-cyan-300 tracking-widest text-sm uppercase font-semibold">
            {en ? 'Personal coaching' : '個別コーチング'}
          </p>
          <h1 className="text-4xl sm:text-6xl font-bold leading-tight">
            {en ? 'Know what to practice every single day.' : '迷わず、今日の一歩を。'}
          </h1>
          <p className="text-lg text-slate-300 leading-relaxed">
            {en
              ? 'Start with a quick questionnaire on Day 1 and turn your goals into a structured 14-day jazz practice plan—complete with interactive slides, embedded playing drills, daily notes, and feedback that adapts to your life.'
              : '契約当日の初回アンケートから、あなただけの14日間練習プランがスタート。スライド教材・実践ゲーム課題・毎日の練習メモ、そして日々のフィードバックで「今日やること」に迷わずジャズを上達できます。'}
          </p>
          <div className="rounded-2xl border border-cyan-800/80 bg-slate-900/90 p-5 text-sm leading-relaxed text-slate-200 space-y-2">
            <p className="font-semibold text-cyan-300">
              {en
                ? 'Example: from questionnaire to daily practice'
                : 'アンケートから毎日の練習へ：プランの一例'}
            </p>
            <p>
              {en
                ? '14-day goal: Play a blues & II–V–I progression smoothly → Day 1: Initial questionnaire → Day 2: Guide tone slide + embedded Phrase Defense drill + practice note.'
                : '14日間の目標：ブルースとII-V-Iを滑らかに弾く → 1日目：初回アンケート → 2日目：ガイドトーンのスライド＋埋め込みフレーズディフェンス課題＋今日の練習メモ。'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/login?redirect=%2Fmain%2Fcoaching-info"
              className="inline-block rounded-full bg-cyan-400 hover:bg-cyan-300 transition-colors px-7 py-3 font-bold text-slate-950"
            >
              {en ? 'See plans & apply' : 'プラン詳細・申し込みを見る'}
            </Link>
            <span className="text-xs text-slate-400">
              {en
                ? 'Free users: 7-day free trial with Premium + Coaching bundle'
                : 'Free会員はPremium＋コーチング同時申込で初回7日間無料'}
            </span>
          </div>
        </header>

        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {en ? 'Why players stick with it' : '続けられる4つの仕組み'}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {pillars.map((item) => (
              <article
                key={item.title}
                className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 space-y-2.5"
              >
                <span className="inline-block text-xs font-semibold text-cyan-300 tracking-wide">
                  {item.tag}
                </span>
                <h3 className="text-xl font-bold text-white">{item.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{item.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {en ? 'How a 14-day block works' : 'コーチングの進め方'}
          </h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {steps.map(([number, title, body]) => (
              <article
                key={number}
                className="rounded-2xl border border-slate-700 bg-slate-900 p-5 space-y-2.5"
              >
                <span className="text-cyan-300 font-bold">{number}</span>
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {en ? 'A look inside' : '実際の画面イメージ'}
          </h2>
          <div className="grid gap-6 md:grid-cols-3">
            {examples.map(([image, label, caption]) => (
              <figure key={image} className="space-y-2.5">
                <img
                  loading="lazy"
                  src={`/coaching-examples/${image}-${en ? 'en' : 'ja'}.webp`}
                  alt={label}
                  className="w-full rounded-xl border border-slate-700"
                />
                <figcaption className="space-y-1">
                  <p className="font-semibold text-white">{label}</p>
                  <p className="text-xs text-slate-400 leading-relaxed">{caption}</p>
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            {en
              ? 'Curriculum topics include blues, Autumn Leaves, II–V–I, intervals, triads & seventh chords, tension voicings, two-hand voicings, six-note scales, and interactive ear/playing drills.'
              : '教材例：ブルース、枯葉、II-V-I、音程・3和音・4和音、テンションヴォイシング、両手ヴォイシング、6音スケール、各種ゲーム実践課題（譜面バトル・フレーズディフェンス・精密トレーニング等）。'}
          </p>
        </section>

        <section className="space-y-4">
          <h2 className="text-3xl font-bold">{en ? 'FAQ' : 'よくある質問'}</h2>
          {faqs.map((faq) => (
            <details key={faq.q} className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <summary className="cursor-pointer font-semibold text-white">{faq.q}</summary>
              <p className="mt-3 text-sm text-slate-300 leading-relaxed">{faq.a}</p>
            </details>
          ))}
        </section>

        <section className="rounded-2xl border border-cyan-800/70 bg-gradient-to-br from-slate-900 to-cyan-950/30 p-8 text-center space-y-4">
          <h2 className="text-2xl sm:text-3xl font-bold">
            {en
              ? 'Start your first 14-day block today.'
              : '今日から、あなたの第1ブロックを始めよう。'}
          </h2>
          <p className="text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
            {en
              ? 'Complete the Day 1 questionnaire right after signing up and take the guesswork out of your jazz practice.'
              : '契約当日から初回アンケートが開放され、あなた専用の14日間プランが始まります。'}
          </p>
          <div>
            <Link
              to="/login?redirect=%2Fmain%2Fcoaching-info"
              className="inline-block rounded-full bg-cyan-400 hover:bg-cyan-300 transition-colors px-8 py-3.5 font-bold text-slate-950"
            >
              {en ? 'See plans & apply' : 'プラン詳細・申し込みを見る'}
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
};

export default CoachingPublicPage;
