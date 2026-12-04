import React from "react";
import { Link } from "react-router-dom";
import PublicPageHelmet from "@/components/seo/PublicPageHelmet";
import { useAuthStore } from "@/stores/authStore";
import { shouldUseEnglishCopy } from "@/utils/globalAudience";

const CoachingPublicPage: React.FC = () => {
  const profile = useAuthStore((state) => state.profile);
  const en = shouldUseEnglishCopy({
    preferredLocale: profile?.preferred_locale,
  });
  const examples = en
    ? [
        ["plan", "Your 14-day plan"],
        ["slides", "Lesson materials"],
        ["messages", "Progress and messages"],
      ]
    : [
        ["plan", "14日間の練習プラン"],
        ["slides", "スライド教材"],
        ["messages", "進捗とメッセージ"],
      ];
  return (
    <main className="h-screen overflow-y-auto bg-slate-950 text-slate-100">
      <PublicPageHelmet
        title={en ? "Personal Coaching | Jazzify" : "個別コーチング | Jazzify"}
        description={
          en
            ? "A personalized jazz practice plan, renewed every 14 days."
            : "あなたに合わせた14日間のジャズ練習プラン。"
        }
        htmlLang={en ? "en" : "ja"}
      />
      <div className="mx-auto max-w-5xl px-6 py-12 sm:py-20 space-y-16">
        <header className="space-y-6 max-w-3xl">
          <Link to="/" className="text-cyan-300 font-bold">
            Jazzify
          </Link>
          <p className="text-cyan-300 tracking-widest text-sm uppercase">
            {en ? "Personal coaching" : "個別コーチング"}
          </p>
          <h1 className="text-4xl sm:text-6xl font-bold leading-tight">
            {en ? "Know what to practice next." : "迷わず、今日の一歩を。"}
          </h1>
          <p className="text-lg text-slate-300 leading-relaxed">
            {en
              ? "Turn your goals into a personal practice plan, with daily tasks and support that adapts as you progress."
              : "目標に合わせた練習プランと日々の課題。進捗に合わせて調整しながら、ジャズの演奏を一歩ずつ前へ。"}
          </p>
          <div className="rounded-2xl border border-cyan-800 bg-slate-900 p-5 text-sm leading-relaxed text-slate-200">
            <p className="font-semibold text-cyan-300">
              {en
                ? "Example: from goal to daily practice"
                : "目標から今日の練習へ：プランの一例"}
            </p>
            <p className="mt-2">
              {en
                ? "14-day goal: play a blues progression smoothly → Today: practice the II–V–I progression slowly with both hands."
                : "14日間の目標：ブルースのコード進行を滑らかに弾く → 今日の課題：II-V-Iを両手でゆっくり練習する。"}
            </p>
          </div>
          <Link
            to="/login?redirect=%2Fmain%2Fcoaching-info"
            className="inline-block rounded-full bg-cyan-400 px-7 py-3 font-bold text-slate-950"
          >
            {en ? "See application details" : "申し込みの詳細を見る"}
          </Link>
        </header>
        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {en ? "How it works" : "コーチングの進め方"}
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {(en
              ? [
                  [
                    "01",
                    "Tell us your goals",
                    "Start with a questionnaire about your experience and goals.",
                  ],
                  [
                    "02",
                    "Practice each day",
                    "Work toward a larger goal over 14 days with daily tasks and lesson materials.",
                  ],
                  [
                    "03",
                    "Review and adjust",
                    "Share progress and notes to adjust the plan along the way. A new period begins every 14 days.",
                  ],
                ]
              : [
                  [
                    "01",
                    "まずは目標を共有",
                    "初回アンケートで、経験や目標を教えてください。",
                  ],
                  [
                    "02",
                    "毎日の課題に取り組む",
                    "14日間の大きな目標に向けて、日別の課題と教材に取り組みます。",
                  ],
                  [
                    "03",
                    "振り返り、調整する",
                    "進捗やメモをもとに途中でも調整。14日ごとに次の期間へ進みます。",
                  ],
                ]
            ).map(([number, title, body]) => (
              <article
                key={number}
                className="rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-3"
              >
                <span className="text-cyan-300">{number}</span>
                <h3 className="text-xl font-bold">{title}</h3>
                <p className="text-slate-300 leading-relaxed">{body}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="space-y-5">
          <h2 className="text-3xl font-bold">
            {en ? "Support by region" : "地域ごとのサポート"}
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl bg-slate-900 p-6">
              <h3 className="font-bold text-xl">{en ? "Japan" : "日本"}</h3>
              <p className="mt-3 text-slate-300">
                {en
                  ? "AI supports your practice; an instructor reviews your progress and decides the next period every 14 days."
                  : "AIが日々の練習を支援し、講師が14日ごとに振り返りと次の期間の方針を決めます。"}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-900 p-6">
              <h3 className="font-bold text-xl">
                {en ? "Outside Japan" : "海外"}
              </h3>
              <p className="mt-3 text-slate-300">
                {en
                  ? "AI provides practice support and helps guide your plan."
                  : "AIが練習を支援し、プランを導きます。"}
              </p>
            </div>
          </div>
        </section>
        <section className="space-y-6">
          <h2 className="text-3xl font-bold">
            {en ? "A look inside" : "実際の画面例"}
          </h2>
          <div className="grid gap-6 md:grid-cols-3">
            {examples.map(([image, label]) => (
              <figure key={image} className="space-y-3">
                <img
                  loading="lazy"
                  src={`/coaching-examples/${image}-${en ? "en" : "ja"}.webp`}
                  alt={label}
                  className="w-full rounded-xl border border-slate-700"
                />
                <figcaption className="font-semibold">{label}</figcaption>
              </figure>
            ))}
          </div>
          <p className="text-slate-300 leading-relaxed">
            {en
              ? "Examples include blues, Autumn Leaves, II–V–I, intervals, triads and seventh chords, voicings with tensions, two-hand voicings, and six-note scales."
              : "教材例：ブルース、枯葉、II-V-I、音程・3和音・4和音、テンションヴォイシング、両手ヴォイシング、6音スケール。"}
          </p>
        </section>
        <section className="space-y-4">
          <h2 className="text-3xl font-bold">{en ? "FAQ" : "よくある質問"}</h2>
          <details className="rounded-xl bg-slate-900 p-5">
            <summary className="cursor-pointer font-semibold">
              {en
                ? "Can I catch up if I miss a day?"
                : "課題をためてしまっても大丈夫？"}
            </summary>
            <p className="mt-3 text-slate-300">
              {en
                ? "Previously released tasks can be completed later, including several at once. Future tasks are released day by day."
                : "公開済みの課題は、後からまとめて取り組めます。未来の課題は日ごとに順次公開されます。"}
            </p>
          </details>
          <details className="rounded-xl bg-slate-900 p-5">
            <summary className="cursor-pointer font-semibold">
              {en ? "What is required to apply?" : "申し込みに必要なものは？"}
            </summary>
            <p className="mt-3 text-slate-300">
              {en
                ? "An active paid Premium membership is required. Coaching is a separate monthly subscription; availability and checkout details are shown on the application page."
                : "有料Premium会員登録が必要です。コーチングは別途月額契約です。受付状況や決済の詳細は申し込みページをご確認ください。"}
            </p>
          </details>
        </section>
        <div>
          <Link
            to="/login?redirect=%2Fmain%2Fcoaching-info"
            className="inline-block rounded-full bg-cyan-400 px-7 py-3 font-bold text-slate-950"
          >
            {en ? "See application details" : "申し込みの詳細を見る"}
          </Link>
        </div>
      </div>
    </main>
  );
};

export default CoachingPublicPage;
