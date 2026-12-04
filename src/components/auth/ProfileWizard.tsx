import React, { useEffect, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useToast } from '@/stores/toastStore';
import { getTermsContent, type TermsLocale } from '@/components/legal/termsContent';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useGeoStore } from '@/stores/geoStore';
import { trackEvent } from '@/utils/analytics/ga';
import {
  MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN,
  MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA,
  MARKETING_EMAIL_OPT_IN_LABEL_EN,
  MARKETING_EMAIL_OPT_IN_LABEL_JA,
  MARKETING_EMAIL_OPT_IN_TEXT_EN,
  MARKETING_EMAIL_OPT_IN_TEXT_JA,
} from '@/utils/marketingEmailOptIn';
import { NotationInstrumentSelect } from '@/components/settings/NotationInstrumentSelect';
import { DEFAULT_NOTATION_INSTRUMENT_ID, type NotationInstrumentId } from '@/utils/notationInstrument';

const ProfileWizard: React.FC = () => {
  const { createProfile, hasProfile, error, profile } = useAuthStore();
  const [nickname,setNickname] = useState('');
  const [instrumentId, setInstrumentId] = useState<NotationInstrumentId>(DEFAULT_NOTATION_INSTRUMENT_ID);
  const [agreed,setAgreed] = useState(false);
  const [marketingEmailOptIn, setMarketingEmailOptIn] = useState(false);
  const toast = useToast();
  const geoCountry = useGeoStore(state => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });
  const locale: TermsLocale = isEnglishCopy ? 'en' : 'ja';
  const termsContent = getTermsContent({ variant: 'web', locale });
  const modalTitle = isEnglishCopy ? 'Complete Your Profile' : 'プロフィール登録';
  const nicknamePlaceholder = isEnglishCopy ? 'Nickname' : 'ニックネーム';
  const nicknameRequiredToast = isEnglishCopy ? 'Please enter a nickname.' : 'ニックネームを入力してください';
  const termsAgreementToast = isEnglishCopy ? 'Please agree to the Terms of Service.' : '利用規約に同意してください';
  const profileCreatedToast = isEnglishCopy ? 'Profile created.' : 'プロフィールを作成しました';
  const submitLabel = isEnglishCopy ? 'Save and start' : '登録して開始';
  const instrumentLabel = isEnglishCopy ? 'Primary instrument' : '楽器';
  const checkboxTextIntro = isEnglishCopy ? 'I agree to the ' : '';
  const checkboxTextLinkSeparator = isEnglishCopy ? ' and ' : ' と ';
  const checkboxTextSuffix = isEnglishCopy ? '' : ' に同意します';
  const termsLinkLabel = isEnglishCopy ? 'Terms of Service' : '利用規約';
  const privacyLinkLabel = isEnglishCopy ? 'Privacy Policy' : 'プライバシーポリシー';
  const summaryUpdatedLabel = isEnglishCopy ? 'Last updated:' : '最終更新日:';
  const marketingOptInLabel = isEnglishCopy
    ? MARKETING_EMAIL_OPT_IN_LABEL_EN
    : MARKETING_EMAIL_OPT_IN_LABEL_JA;
  const marketingOptInDescription = isEnglishCopy
    ? MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN
    : MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA;
  const marketingOptInText = isEnglishCopy
    ? MARKETING_EMAIL_OPT_IN_TEXT_EN
    : MARKETING_EMAIL_OPT_IN_TEXT_JA;

  useEffect(() => {
    if (!hasProfile) {
      trackEvent('profile_wizard_view');
    }
  }, [hasProfile]);

  if (hasProfile) return null;

  const handleSubmit = async () => {
    if (!nickname) {
      toast.error(nicknameRequiredToast);
      return;
    }
    if (!agreed) {
      toast.error(termsAgreementToast);
      return;
    }
    await createProfile(nickname, agreed, {
      marketingEmailOptIn,
      marketingEmailOptInText: marketingOptInText,
      instrumentId,
    });
    toast.success(profileCreatedToast);
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
      <div className="bg-slate-800 p-6 rounded-lg w-full max-w-sm space-y-4" onClick={e=>e.stopPropagation()}>
        <h2 className="text-xl font-bold text-center">{modalTitle}</h2>
        <input className="input input-bordered w-full" placeholder={nicknamePlaceholder} value={nickname} onChange={e=>setNickname(e.target.value)} />
        <label className="block space-y-1">
          <span className="text-sm text-gray-200">{instrumentLabel}</span>
          <NotationInstrumentSelect
            value={instrumentId}
            onChange={setInstrumentId}
            isEnglishCopy={isEnglishCopy}
          />
        </label>
        <div className="border border-white/10 bg-slate-900/60 rounded-lg p-3 space-y-2 text-left">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold text-white">{termsContent.summaryHeading}</p>
            <span className="text-[10px] text-gray-400">{summaryUpdatedLabel} {termsContent.lastUpdated}</span>
          </div>
          <ul className="list-disc pl-5 space-y-1 text-xs text-gray-300">
            {termsContent.highlights.map(highlight => (
              <li key={highlight} className="leading-relaxed">{highlight}</li>
            ))}
          </ul>
          <p className="text-xs">
            <a href="/terms" target="_blank" rel="noreferrer" className="underline text-blue-300">{termsContent.detailLinkLabel}</a>
          </p>
        </div>
        <label className="flex items-center space-x-2 text-sm">
          <input type="checkbox" className="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)} />
          <span>
            {checkboxTextIntro}
            <a href="/terms" target="_blank" rel="noreferrer" className="underline text-blue-300">{termsLinkLabel}</a>
            {checkboxTextLinkSeparator}
            <a href="/privacy" target="_blank" rel="noreferrer" className="underline text-blue-300">{privacyLinkLabel}</a>
            {checkboxTextSuffix}
          </span>
        </label>
        <label className="flex items-start space-x-2 text-sm">
          <input
            type="checkbox"
            className="checkbox mt-0.5"
            disabled
            checked={marketingEmailOptIn}
            onChange={e => setMarketingEmailOptIn(e.target.checked)}
          />
          <span className="leading-relaxed">
            <span className="block font-medium text-gray-100">{marketingOptInLabel}</span>
            <span className="block text-xs text-gray-400 mt-1">{marketingOptInDescription}</span>
          </span>
        </label>
        {error && <p className="text-red-400 text-sm">{error}</p>}
        <button className="btn btn-primary w-full" onClick={handleSubmit}>{submitLabel}</button>
      </div>
    </div>
  );
};

export default ProfileWizard;
