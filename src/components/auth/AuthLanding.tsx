import React, { useEffect, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import { useToast, handleApiError } from '@/stores/toastStore';
import { useNavigate, useLocation } from 'react-router-dom';
import { safeAuthRedirect } from '@/utils/authRedirect';
import { navigateToDashboardPath } from '@/utils/appNavigation';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useGeoStore } from '@/stores/geoStore';
import { trackEvent } from '@/utils/analytics/ga';
import PublicPageHelmet from '@/components/seo/PublicPageHelmet';
import { getAuthLandingSeo } from '@/components/auth/authSeo';

interface AuthLandingProps {
  mode: 'signup' | 'login';
}

const PASSWORD_LOGIN_EMAILS = new Set([
  'toshiotawa@me.com',
  'test@jazzify.jp',
  'kazuya@test.com',
  'sawachi@test.com',
]);

const AuthLanding: React.FC<AuthLandingProps> = ({ mode }) => {
  const { sendOtp, signInWithPassword, loading, error, user, profile } = useAuthStore();
  const geoCountry = useGeoStore(state => state.country);
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPasswordField, setShowPasswordField] = useState(false);
  const [signupDisabled, setSignupDisabled] = useState(false);
  // 国選択はOTP後のプロフィール作成段階へ移動
  const navigate = useNavigate();
  const location = useLocation();
  const isEnglishCopy = shouldUseEnglishCopy({ rank: profile?.rank, country: profile?.country ?? geoCountry, preferredLocale: profile?.preferred_locale });
  const authSeo = getAuthLandingSeo(mode, isEnglishCopy);
  const tablistLabel = isEnglishCopy ? 'Authentication mode' : '認証切替';
  const tabSignupLabel = isEnglishCopy ? 'Sign Up' : '会員登録';
  const tabLoginLabel = isEnglishCopy ? 'Log In' : 'ログイン';
  const headingText = mode === 'signup' ? (isEnglishCopy ? 'Create Account' : '会員登録') : (isEnglishCopy ? 'Log In' : 'ログイン');
  const emailLabel = isEnglishCopy ? 'Email address' : 'メールアドレス';
  const submitButtonLabel = isEnglishCopy ? 'Send verification code' : '認証コードを送信';
  const verificationNote = isEnglishCopy ? 'A 6-digit verification code will be sent to your email.' : '認証コードは6桁の数字で送信されます';
  const backButtonLabel = isEnglishCopy ? 'Back to top page' : 'トップに戻る';
  const signupDisabledTitle = isEnglishCopy ? '⚠️ Sign-ups disabled' : '⚠️ サインアップ無効';
  const signupDisabledBody = isEnglishCopy
    ? 'New sign-ups are temporarily disabled. Please log in with an existing account.'
    : '現在サインアップが無効になっています。既存のアカウントでログインしてください。';
  const troubleshootingLines = isEnglishCopy
    ? ['If the code does not arrive:', '1. Check your spam folder', '2. Confirm the email address', '3. Wait a few minutes and try again']
    : ['認証コードが届かない場合:', '1. スパムフォルダを確認', '2. メールアドレスを再確認', '3. 数分待ってから再試行'];
  const sendOtpSuccess = isEnglishCopy
    ? (mode === 'signup' ? 'Verification code sent (sign up)' : 'Verification code sent (log in)')
    : mode === 'signup'
      ? '認証コードを送信しました（会員登録）'
      : '認証コードを送信しました（ログイン）';
  const sendOtpTitle = isEnglishCopy ? 'Verification code sent' : '認証コード送信';

  // ログイン画面にいるときは、既にログイン済みならダッシュボードへ即リダイレクト
  useEffect(() => {
    if (mode === 'login' && user) {
      navigate(safeAuthRedirect(new URLSearchParams(location.search).get('redirect')) || navigateToDashboardPath(), { replace: true });
    }
  }, [mode, user, navigate, location.search]);

  // 地理情報の事前取得や国のローカル保存は行わない

  const normalizedEmail = email.toLowerCase().trim();
  const isPasswordLoginAccount = PASSWORD_LOGIN_EMAILS.has(normalizedEmail);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;

    if (isPasswordLoginAccount && !showPasswordField) {
      setShowPasswordField(true);
      return;
    }

    if (isPasswordLoginAccount && showPasswordField) {
      try {
        await signInWithPassword(email.toLowerCase().trim(), password);
        const currentParams = new URLSearchParams(location.search);
        const redirect = safeAuthRedirect(currentParams.get('redirect'));
        navigate(redirect || navigateToDashboardPath(), { replace: true });
      } catch (err) {
        toast.error(handleApiError(err, isEnglishCopy ? 'Login' : 'ログイン'));
      }
      return;
    }

    setSignupDisabled(false);

    try {
      await sendOtp(email, mode, isEnglishCopy);
      if (mode === 'signup') {
        trackEvent('sign_up_click', { method: 'email_otp' });
      }
        toast.success(sendOtpSuccess, {
          title: sendOtpTitle,
          duration: 5000,
        });

      const currentParams = new URLSearchParams(location.search);
      const redirect = safeAuthRedirect(currentParams.get('redirect'));
      const params = new URLSearchParams({ email, mode });
      if (redirect) params.set('redirect', redirect);

      navigate(`/login/verify-otp?${params.toString()}`, { replace: true });
    } catch (err) {
      console.error('認証コード送信エラー:', err);
      const fallbackMessage = isEnglishCopy
        ? 'Failed to send the verification code.'
        : '認証コード送信に失敗しました。';
      const errorMessage = err instanceof Error ? err.message : fallbackMessage;
      const normalizedMessage = err instanceof Error ? err.message.toLowerCase() : '';

      if (mode === 'signup' && normalizedMessage.includes('signups not allowed')) {
        setSignupDisabled(true);
      }

      toast.error(
        errorMessage,
        { title: isEnglishCopy ? 'Failed to send verification code' : '認証コード送信エラー' },
      );
    }
  };

  if (user) {
    // モードがloginであれば上のuseEffectでリダイレクト済み。signupの場合のみ表示。
      if (mode === 'signup') {
        return (
          <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 to-black text-white">
            <div className="text-center">
              <h1 className="text-2xl mb-4">{isEnglishCopy ? 'You are already signed in' : '既にログインしています'}</h1>
              <a href={navigateToDashboardPath()} className="btn btn-primary">{isEnglishCopy ? 'Go to dashboard' : 'ダッシュボードへ'}</a>
            </div>
          </div>
        );
      }
  }

  return (
    <div className="min-h-screen overflow-y-auto bg-gradient-to-br from-slate-900 to-black text-white">
      <PublicPageHelmet
        title={authSeo.title}
        description={authSeo.description}
        htmlLang={isEnglishCopy ? 'en' : 'ja'}
      />
      <div className="flex items-center justify-center min-h-screen p-4">
        <div className="max-w-md w-full space-y-8">
          {/* タブ切り替え */}
          <div className="flex justify-center">
            <div role="tablist" aria-label={tablistLabel} className="tabs tabs-boxed bg-transparent">
              <button
                role="tab"
                aria-selected={mode === 'signup'}
                className={`tab ${mode === 'signup' ? 'tab-active' : ''}`}
                onClick={() => navigate(`/signup${location.search}`)}
              >
                {tabSignupLabel}
              </button>
              <button
                role="tab"
                aria-selected={mode === 'login'}
                className={`tab ${mode === 'login' ? 'tab-active' : ''}`}
                onClick={() => navigate(`/login${location.search}`)}
              >
                {tabLoginLabel}
              </button>
            </div>
          </div>
            <div className="text-center"><h2 className="text-xl mb-6">{headingText}</h2></div>

          <div className="bg-gray-800 p-8 rounded-lg shadow-lg space-y-6">
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 国選択はOTP後(ProfileWizard)に移動 */}
              <div>
                  <label htmlFor="email" className="block text-sm font-medium mb-2">
                    {emailLabel}
                  </label>
                <input
                  type="email"
                  id="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (showPasswordField && !PASSWORD_LOGIN_EMAILS.has(e.target.value.toLowerCase().trim())) {
                      setShowPasswordField(false);
                      setPassword('');
                    }
                  }}
                  className="w-full px-3 py-2 bg-gray-700 rounded border border-gray-600 focus:border-blue-400 focus:outline-none"
                  placeholder="you@example.com"
                  required
                  disabled={loading}
                />
              </div>
              {showPasswordField && (
                <div>
                  <label htmlFor="password" className="block text-sm font-medium mb-2">
                    {isEnglishCopy ? 'Password' : 'パスワード'}
                  </label>
                  <input
                    type="password"
                    id="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-700 rounded border border-gray-600 focus:border-blue-400 focus:outline-none"
                    placeholder="••••••••"
                    required
                    disabled={loading}
                  />
                </div>
              )}
                <button
                  type="submit"
                  disabled={loading || !email || (showPasswordField && !password)}
                  className="w-full btn btn-primary"
                >
                  {loading
                    ? (isEnglishCopy ? 'Signing in...' : 'ログイン中...')
                    : showPasswordField
                      ? (isEnglishCopy ? 'Sign In' : 'ログイン')
                      : submitButtonLabel}
                </button>
            </form>
            {error && <p className="text-red-400 text-sm">{error}</p>}
            {signupDisabled && (
              <div className="bg-orange-900/30 border border-orange-500/50 rounded p-3 text-sm">
                  <div className="font-semibold text-orange-300 mb-1">{signupDisabledTitle}</div>
                  <div className="text-orange-200 text-xs">
                    {signupDisabledBody}
                  </div>
              </div>
            )}
              <div className="text-center text-xs text-gray-400">
                {verificationNote}
              </div>
            
            {/* トラブルシューティング情報 */}
            <div className="text-center text-xs text-gray-500 space-y-1">
                {troubleshootingLines.map(line => (
                  <div key={line}>{line}</div>
                ))}
            </div>
          </div>

          <div className="flex items-center justify-center gap-3">
              <button type="button" className="btn btn-ghost" onClick={() => navigate('/')}>{backButtonLabel}</button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuthLanding; 