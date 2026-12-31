import React, { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Info } from 'lucide-react';
import GameHeader from '@/components/ui/GameHeader';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { trackEvent } from '@/utils/analytics/ga';
import { fetchBillingStatusPayload, type BillingStatusPayload } from '@/utils/billingStatusClient';
import { navigateToInAppPricing } from '@/utils/inAppPricingPath';
import { isIOSWebView } from '@/utils/iosbridge';
import { isBillingEntitlementPremium } from '@/utils/membershipDisplay';
import { resolveSalesPlan } from '@/utils/salesPlan';
import { categoryTitle, loadCategories, loadMaterial } from './material';
import { Instrument, PhraseList } from './PhraseList';
import {
  accuracy, accuracyPercent, canOfferPlans, combineGrades, isRankingChallengeRun, keys, offerCopyKey, practiceStage, rankingChallengeBpm, resolveOfferRegion, resultHeadline, tempos,
  isAllLibraryPhrase, isLibraryPhraseId, isPaidLibraryPhrase, libraryPhraseInfo, stageCategoryTitle,
  type Grade, type LibraryRun, type Material, type PhraseId,
} from './practice';
import { recordLibraryHighScore } from './highScore';

const Game = lazy(() => import('@/components/earTraining/EarTrainingChordOSMDScreen'));
const root = '/main/play/phrases';
const primary = 'block w-full rounded-xl bg-teal-300 px-5 py-3 text-center font-bold text-slate-950 hover:bg-teal-200 disabled:opacity-40';
const secondary = 'block w-full rounded-xl border border-slate-600 px-5 py-3 text-center font-semibold hover:bg-slate-800';
const chip = 'flex min-h-11 items-center justify-center rounded-lg border border-slate-600 bg-slate-800 font-semibold aria-pressed:border-teal-300 aria-pressed:text-teal-200';
const all = keys.map((_, i) => i);
const empty: Grade = { correct: 0, judged: 0 };
const skipLesson = async () => undefined;
const entitled = (billing: BillingStatusPayload | null): boolean => Boolean(
  billing && (isBillingEntitlementPremium(billing)
    || ['active', 'payment_issue_with_access', 'cancelled_but_active_until_end']
      .includes(billing.coaching_subscription?.entitlement_state ?? '')),
);

type Page = 'list' | 'settings' | 'game' | 'result';
type Resource = Material | 'loading' | 'failed' | 'login' | 'locked';

function LibraryPage({ id, demo }: { id?: PhraseId; demo: boolean }) {
  const session = useAuthStore(state => state.session);
  const profile = useAuthStore(state => state.profile);
  const locale = resolveAudienceLocale({ preferredLocale: profile?.preferred_locale });
  const { t } = useTranslation(locale, 'game');
  const location = useLocation();
  const navigate = useNavigate();
  const geoCountry = useGeoStore(state => state.country);
  const ensureCountry = useGeoStore(state => state.ensureCountry);
  const [billing, setBilling] = useState<BillingStatusPayload | null>(null);
  const [page, setPage] = useState<Page>(!id ? 'list' : demo ? 'game' : 'settings');
  const [selected, setSelected] = useState([0]);
  const [bpm, setBpm] = useState(160);
  const [rounds, setRounds] = useState(1);
  const [resource, setResource] = useState<Resource>('loading');
  const [attempt, setAttempt] = useState(0);
  const [prior, setPrior] = useState(empty);
  const [result, setResult] = useState({ grade: empty, completed: false });
  const [challenge, setChallenge] = useState(false);
  const [challengeInfo, setChallengeInfo] = useState(false);
  const challengeInfoTitleId = useId();
  const listUrl = `${root}?lang=${locale}`;
  const openLogin = () => {
    const params = new URLSearchParams(location.search);
    params.delete('auth');
    const redirectSearch = params.toString();
    const redirect = `${location.pathname}${redirectSearch ? `?${redirectSearch}` : ''}`;
    params.set('auth', 'login');
    params.set('redirect', redirect);
    navigate({ pathname: location.pathname, search: `?${params.toString()}` });
  };
  const token = session?.access_token;
  const userId = session?.user.id;
  const tokenRef = useRef(token);
  useEffect(() => {
    tokenRef.current = token;
  }, [token]);
  const requestedBpm = page === 'settings' ? 160 : bpm;
  const [requestBpm, setRequestBpm] = useState(160);
  const demoFirst = demo && selected.length === 1 && selected[0] === 0;
  const continuingDemo = demo && selected[0] !== 0;

  useEffect(() => {
    void ensureCountry();
  }, [ensureCountry]);

  useEffect(() => {
    if (!challengeInfo) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setChallengeInfo(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [challengeInfo]);

  useEffect(() => {
    if (!token) {
      setBilling(null);
      return;
    }
    let cancelled = false;
    void fetchBillingStatusPayload(token).then(data => {
      if (!cancelled) setBilling(data);
    }).catch(() => {
      if (!cancelled) setBilling(null);
    });
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setResource('loading');
    // Read the token through a ref: a silent refresh for the same user must not reload a running game.
    void loadMaterial(id, requestBpm, 'practice', controller.signal, tokenRef.current).then(data => {
      if (!controller.signal.aborted) setResource(data);
    }).catch(() => {
      if (!controller.signal.aborted) setResource('failed');
    });
    return () => controller.abort();
  }, [attempt, id, requestBpm, userId]);

  const isAll = Boolean(id && isAllLibraryPhrase(id));
  const activeSelected = useMemo(
    () => (isAll ? [selected[0] ?? 0] : selected),
    [isAll, selected],
  );
  const stage = useMemo(() => typeof resource === 'string' || !id ? null : practiceStage(resource, activeSelected, id),
    [resource, activeSelected, id]);
  const run = useMemo<LibraryRun>(() => ({
    rounds,
    sectionMeasures: typeof resource !== 'string' ? resource.sectionMeasures : undefined,
    detail: `${activeSelected.length === 12 ? t('library.all') : keys.filter((_, i) => activeSelected.includes(i)).join(' · ')} · ${bpm} BPM · ×${Number.isFinite(rounds) ? rounds : '∞'}`,
    onStart: () => trackEvent('library_practice_start', { phrase: id ?? '', bpm }),
    onFinish: (grade, completed) => {
      const combined = combineGrades(prior, grade);
      setResult({ grade: combined, completed });
      setPage('result');
      if (completed && demoFirst) trackEvent('library_demo_response');
      if (completed && (activeSelected.length === 12 || continuingDemo)) {
        trackEvent('library_twelve_keys_complete', { phrase: id ?? '' });
      }
      if (challenge && completed && id && isRankingChallengeRun(bpm, activeSelected.length, isAll)) {
        void recordLibraryHighScore(id, combined, userId);
        trackEvent('library_high_score_challenge', { phrase: id, correct: combined.correct });
      }
    },
  }), [activeSelected, bpm, challenge, continuingDemo, demoFirst, id, isAll, prior, resource, rounds, t, userId]);

  const [catalogCategoryTitle, setCatalogCategoryTitle] = useState('');
  useEffect(() => {
    if (!id || libraryPhraseInfo(id).category === '05-major-7th') return;
    const controller = new AbortController();
    void loadCategories(controller.signal).then(categories => {
      const category = categories.find(item => item.id === libraryPhraseInfo(id).category);
      if (!controller.signal.aborted && category) setCatalogCategoryTitle(categoryTitle(category, locale));
    }).catch(() => {
      // The material itself still provides the category title when available.
    });
    return () => controller.abort();
  }, [id, locale]);
  const phraseHeading = () => {
    if (!id) return '';
    const info = libraryPhraseInfo(id);
    const category = info.category === '05-major-7th'
      ? t('library.category')
      : catalogCategoryTitle || (typeof resource !== 'string'
        ? stageCategoryTitle(resource.stage, locale)
        : t('library.plan'));
    if (info.isAll) return category + ' · All';
    const number = String(Number(info.number));
    if (info.category === '05-major-7th') return t('library.phraseTitle', { id: number });
    return category + ' · ' + t('library.phrase', { id: number });
  };

  const back = () => {
    if (demo) navigate(listUrl);
    else setPage('settings');
  };
  if (page === 'game' && stage && stage.bpm === requestedBpm) {
    return <Suspense fallback={<div className="p-6 text-center text-white">{t('library.loading')}</div>}>
      <Game stage={stage} enemy={null} initialPracticeMode library={run}
        lessonContext={null} onLessonStageClear={skipLesson} onBack={back} />
    </Suspense>;
  }
  const locked = !session || !entitled(billing);
  const beginRun = (ranking: boolean) => {
    const nextBpm = ranking ? rankingChallengeBpm : bpm;
    setChallenge(ranking);
    setPrior(empty);
    if (ranking) {
      setBpm(rankingChallengeBpm);
      setRounds(1);
      if (!isAll) setSelected(all);
    }
    if (requestBpm !== nextBpm || (id !== undefined && isPaidLibraryPhrase(id))) {
      setResource('loading');
      setRequestBpm(nextBpm);
      setAttempt(value => value + 1);
    }
    setPage('game');
  };
  const start = () => beginRun(false);
  const retry = () => beginRun(challenge);
  const offerKey = offerCopyKey(resolveOfferRegion({
    billingCurrency: billing?.billing_currency,
    geoCountry,
  }));
  const salesPlan = resolveSalesPlan({
    country: profile?.country,
    geoCountry,
    billing_currency: profile?.billing_currency,
  });
  const canPurchase = !isIOSWebView() && canOfferPlans({
    signedIn: Boolean(session),
    entitlementState: billing?.entitlement_state ?? null,
    lessonEntitlementState: billing?.coaching_subscription?.entitlement_state ?? null,
    salesPlan,
  });
  const openPlans = () => navigateToInAppPricing({
    plan: salesPlan === 'lesson' ? 'bundle_monthly' : 'monthly',
    source: 'phrase_library',
    returnTo: `${location.pathname}${location.search}`,
  });
  const renderContent = () => {
    if (!id) return <PhraseList locale={locale} locked={locked} />;
    if (resource === 'failed') return <>
      <p role="alert">{t('library.error')}</p>
      <button className={primary} onClick={() => setAttempt(value => value + 1)}>{t('library.retry')}</button>
    </>;
    if (resource === 'login' || resource === 'locked') {
      return <>
        <h2 className="text-2xl font-bold">{t('library.plan')}</h2>
        <p className="text-slate-300">{t(resource === 'login' ? 'library.loginHint' : offerKey)}</p>
        {resource === 'login' && <button type="button" className={primary} onClick={openLogin}>{t('library.login')}</button>}
        {resource === 'locked' && canPurchase && <button type="button" className={primary} onClick={openPlans}>{t('library.viewPlans')}</button>}
        {resource === 'locked' && <button className={secondary} onClick={() => setAttempt(value => value + 1)}>{t('library.recheck')}</button>}
        <Link className={secondary} to={listUrl}>{t('library.list')}</Link>
      </>;
    }
    if (resource === 'loading' || page === 'game') return <p role="status">{t('library.loading')}</p>;
    if (page === 'result') return <>
      <div className="space-y-3 py-5 text-center">
        <h2 className="text-3xl font-bold">{result.completed ? resultHeadline(accuracyPercent(result.grade)) : t('library.ended')}</h2>
        <p className="text-sm text-slate-300">{t('library.accuracy')}</p>
        <p className="text-5xl font-bold text-teal-200">{accuracy(result.grade) ?? t('library.ungraded')}</p>
        {result.grade.judged > 0 && <p>{result.grade.correct} / {result.grade.judged}</p>}
        {result.completed && result.grade.judged > 0 && <p>{t('library.rank')} {resultHeadline(accuracyPercent(result.grade))}</p>}
        {challenge && result.completed && result.grade.judged > 0 && <p>{t('library.highScore')} {result.grade.correct}</p>}
      </div>
      {demoFirst && result.completed && <button className={primary} onClick={() => {
        setPrior(result.grade);
        setSelected(all.slice(1));
        setPage('game');
      }}>{t('library.remaining')} →</button>}
      <button className={secondary} onClick={retry}>{t('library.again')}</button>
      <Link className={secondary} to={listUrl}>{t('library.list')}</Link>
    </>;
    return <>
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold">{t('library.key')}</h2>
          <button type="button" disabled={isAll}
            className="flex items-center gap-1 text-teal-200 disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => { if (!isAll) setSelected(all); }}>
            {!isAll && activeSelected.length === 12 && <Check size={16} />} {t('library.all')}
          </button>
        </div>
        <div className="grid grid-cols-6 gap-2">
          {keys.map((key, index) => <button key={key} type="button" className={chip} aria-pressed={activeSelected.includes(index)}
            onClick={() => setSelected(isAll
              ? [index]
              : (selected.includes(index) ? selected.filter(item => item !== index) : [...selected, index]))}>
            {key}
          </button>)}
        </div>
      </div>
      <div>
        <h2 className="mb-3 font-bold">{t('library.bpm')}</h2>
        <div className="grid grid-cols-4 gap-2">
          {tempos.map(value => <button key={value} className={chip} aria-pressed={bpm === value} onClick={() => setBpm(value)}>{value}</button>)}
        </div>
      </div>
      <label className="flex items-center justify-between font-bold">
        {t('library.rounds')}
        <select className="rounded-lg border border-slate-600 bg-slate-900 px-4 py-2" value={rounds}
          onChange={event => setRounds(Number(event.target.value))}>
          {[1,2,3,4,5,6,7,8,9,Infinity].map(value => <option key={value} value={value}>{Number.isFinite(value) ? value : '∞'}</option>)}
        </select>
      </label>
      <Instrument locale={locale} octave />
      <button className={primary} disabled={!selected.length} onClick={start}>{t('library.practice')}</button>
      <div className="flex items-center gap-2">
        <button className={`${secondary} flex-1`} onClick={() => beginRun(true)}>{t('library.challenge')}</button>
        <button type="button" className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-slate-600 text-teal-200"
          aria-label={t('library.challengeInfoLabel')} aria-haspopup="dialog" aria-expanded={challengeInfo}
          onClick={() => setChallengeInfo(true)}>
          <Info size={20} />
        </button>
      </div>
    </>;
  };

  return <main className="flex h-[100dvh] flex-col bg-slate-950 text-white">
    {!id && <GameHeader />}
    {(id || !session) && (
      <header className="border-b border-slate-800">
        <div className="mx-auto flex max-w-2xl items-center gap-4 px-5 py-4">
          {id && <Link aria-label={t('controls.back')} to={listUrl}><ArrowLeft /></Link>}
          {!id && !session && <Link aria-label={t('controls.back')} to={`/?lang=${locale}`}><ArrowLeft /></Link>}
          {id && <h1 className="text-xl font-bold">{phraseHeading()}</h1>}
        </div>
      </header>
    )}
    <div className={`flex-1 overflow-y-auto${id ? ' scrollbar-hidden' : ''}`}>
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 sm:px-6">{renderContent()}</div>
    </div>
    {challengeInfo && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
        <button
          type="button"
          className="absolute inset-0"
          aria-label={t('library.close')}
          onClick={() => setChallengeInfo(false)}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={challengeInfoTitleId}
          className="relative w-full max-w-md rounded-xl border border-slate-600 bg-slate-900 p-6 text-white shadow-xl"
        >
          <h2 id={challengeInfoTitleId} className="text-lg font-bold">{t('library.challenge')}</h2>
          <p className="mt-3 text-sm leading-6 text-slate-300">{t('library.challengeInfo')}</p>
          <button type="button" className={`${primary} mt-6`} onClick={() => setChallengeInfo(false)}>
            {t('library.close')}
          </button>
        </div>
      </div>
    )}
  </main>;
}

export default function PhraseLibrary() {
  const { phrase } = useParams();
  if (phrase && !isLibraryPhraseId(phrase) && phrase !== 'demo') return <Navigate to={root} replace />;
  const id = phrase && isLibraryPhraseId(phrase) ? phrase : phrase === 'demo' ? '01' : undefined;
  return <LibraryPage key={phrase ?? 'list'} id={id} demo={phrase === 'demo'} />;
}
