import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, fetchWithCache, clearCacheByKey } from '@/platform/supabaseClient';
import { useUserStatsStore } from './userStatsStore';
import { normalizeAppLocale, type AppLocale } from '@/i18n/locales';
import { persistPreferredLocale, resolveAudienceLocale, detectPreferredLocale } from '@/utils/globalAudience';
import { normalizeMembershipTier } from '@/utils/membership';
import { isIOSWebView, getNativeAuthToken, getNativeRefreshToken } from '@/utils/iosbridge';
import { useGeoStore } from './geoStore';
import { resolveWebSignupCountry, resolveWebSignupPlatform } from '@/utils/signupMetadata';
import { resolveFirstTouchForSignup, hasAttributionSignal } from '@/utils/analytics/attribution';
import { resolveCurrentSignupDeviceContext } from '@/utils/analytics/deviceContext';
import { getGaClientId, getGaSessionId, trackEvent } from '@/utils/analytics/ga';
import { getMetaClickIds } from '@/utils/analytics/metaCookies';
import { trackMetaCompleteRegistration } from '@/utils/analytics/metaPixel';
import { MARKETING_EMAIL_OPT_IN_SOURCE } from '@/utils/marketingEmailOptIn';
import { useGameStore } from '@/stores/gameStore';
import {
  isNotationInstrumentId,
  normalizeNotationInstrumentId,
  type NotationInstrumentId,
} from '@/utils/notationInstrument';

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
  error: string | null;
  isGuest: boolean;
  guestId: string | null;
  hasProfile: boolean;
  /** 現在 user に対する初回 fetchProfile が完了した（成功・未登録・致命的エラー） */
  profileResolved: boolean;
  pendingDefenseGuidanceAutoStart: boolean;
  optimisticAvatarUrl: string | null;
  emailChangeStatus: {
    type: 'success' | 'warning' | null;
    message: string;
    title: string;
  } | null;
  profile: {
    nickname: string;
    rank: 'free' | 'standard' | 'standard_global' | 'premium' | 'platinum' | 'black' | 'coaching';
    level: number;
    xp: number;
    isAdmin: boolean;
    id: string;
    email?: string;
    avatar_url?: string | null;
    bio?: string | null;
    twitter_handle?: string | null;
    selected_title?: string | null;
    next_season_xp_multiplier?: number;
    country?: string | null;
    signup_platform?: 'web' | 'ios' | null;
    preferred_locale?: AppLocale | null;
    timezone?: string | null;
    billing_currency?: 'JPY' | 'USD' | null;
    // Stripe subscription fields
    stripe_customer_id?: string;
    will_cancel?: boolean;
    cancel_date?: string;
    downgrade_to?: 'free' | 'standard' | 'standard_global' | 'premium' | 'platinum' | 'black' | 'coaching';
    downgrade_date?: string;
    stripe_trial_start?: string | null;
    stripe_trial_end?: string | null;
    // Lemon Squeezy fields
    lemon_customer_id?: string | null;
    lemon_subscription_id?: string | null;
    lemon_subscription_status?: string | null; // on_trial, active, past_due, cancelled, expired, paused
    lemon_trial_used?: boolean | null;
    marketing_email_opt_in?: boolean | null;
    instrument?: string | null;
    notation_instrument?: string | null;
    simple_enharmonic_display?: boolean | null;
  } | null;
}

interface AuthActions {
  init: () => Promise<void>;
  sendOtp: (email: string, mode?: 'signup' | 'login', isEnglishCopy?: boolean) => Promise<void>;
  verifyOtp: (email: string, token: string) => Promise<void>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  fetchProfile: (options?: { forceRefresh?: boolean }) => Promise<void>;
  createProfile: (
    nickname: string,
    agreed: boolean,
    options?: {
      marketingEmailOptIn?: boolean;
      marketingEmailOptInText?: string;
      instrumentId?: NotationInstrumentId;
    },
  ) => Promise<void>;
  consumeDefenseGuidanceAutoStart: () => boolean;
  updateEmail: (newEmail: string, isEnglishCopy?: boolean) => Promise<{ success: boolean; message: string }>;
  /** メール変更用 OTP（ダッシュボードの Change email テンプレートに {{ .Token }} が必要） */
  verifyEmailChangeOtp: (
    newEmail: string,
    token: string,
    isEnglishCopy?: boolean,
  ) => Promise<{ success: boolean; message: string }>;
  updateNickname: (nickname: string) => Promise<{ success: boolean; message: string }>;
  updateNotationInstrument: (instrumentId: NotationInstrumentId) => Promise<{ success: boolean; message: string }>;
  updateSimpleEnharmonicDisplay: (enabled: boolean) => Promise<{ success: boolean; message: string }>;
  clearEmailChangeStatus: () => void;
  setOptimisticAvatarUrl: (url: string | null) => void;
}

const resolveOtpSendErrorMessage = (
  errorMessage: string,
  mode: 'signup' | 'login',
  isEnglishCopy: boolean,
): string => {
  const normalizedMessage = errorMessage.toLowerCase();

  if (normalizedMessage.includes('signups not allowed')) {
    if (mode === 'login') {
      return isEnglishCopy
        ? 'No account was found for this email address. Please try Sign Up.'
        : 'このメールアドレスのアカウントは見つかりません。会員登録をお試しください。';
    }

    return isEnglishCopy
      ? 'New account sign-ups are currently unavailable.'
      : '現在、新規アカウント登録を受け付けていません。';
  }

  if (normalizedMessage.includes('invalid email')) {
    return isEnglishCopy
      ? 'Please enter a valid email address.'
      : 'メールアドレスの形式が正しくありません。';
  }

  if (normalizedMessage.includes('rate limit')) {
    return isEnglishCopy
      ? 'Too many attempts. Please wait a moment and try again.'
      : '送信回数の上限に達しました。しばらく待ってから再試行してください。';
  }

  return errorMessage;
};

export const useAuthStore = create<AuthState & AuthActions>()(
  immer((set, get) => ({
    user: null,
    session: null,
    loading: false,
    error: null,
    isGuest: false,
    guestId: null,
    hasProfile: false,
    profileResolved: true,
    pendingDefenseGuidanceAutoStart: false,
    optimisticAvatarUrl: null,
    emailChangeStatus: null,
    profile: null,

    /**
     * 初期化: Supabase の auth 状態を取得し、リスナーを張る
     */
    init: async () => {
      const supabase = getSupabaseClient();
      
      console.group('🔐 認証初期化開始');
      console.log('🌐 現在のURL:', typeof location !== 'undefined' ? location.href : 'N/A');
      console.groupEnd();
      
      set(state => {
        state.loading = true;
        state.profileResolved = false;
      });
      
      let session: Session | null = null;

      if (isIOSWebView()) {
        const accessToken = getNativeAuthToken();
        const refreshToken = getNativeRefreshToken();
        if (accessToken && refreshToken) {
          const { data, error: setErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (!setErr && data.session) {
            session = data.session;
          }
        }
      }

      if (!session) {
        const { data } = await supabase.auth.getSession();
        session = data.session ?? null;
      }
      
      set(state => {
        state.session = session ?? null;
        state.user = session?.user ?? null;
        state.loading = false;
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('guest_id');
          }
        } catch {
          /* ignore */
        }
        state.isGuest = false;
        state.guestId = null;
      });

      if (session?.user) {
        console.log('🔍 init: プロフィール取得開始');
        set(state => {
          state.profileResolved = false;
        });
        get().fetchProfile().catch(error => {
          console.error('❌ プロフィール取得エラー:', error);
        });
      } else {
        set(state => {
          state.profileResolved = true;
        });
      }

      // BroadcastChannel でタブ間認証同期
      let authChannel: BroadcastChannel | null = null;
      try {
        authChannel = new BroadcastChannel('supabase-auth');
        
        // 他のタブからの認証状態変更を監視
        authChannel.onmessage = ({ data }) => {
          const { event, session } = data;
          if (event === 'SIGNED_IN' && session) {
            set(state => {
              state.session = session;
              state.user = session.user;
              state.isGuest = false;
              state.guestId = null;
            });
            // プロフィール情報を再取得
            get().fetchProfile();
          } else if (event === 'SIGNED_OUT') {
            set(state => {
              state.session = null;
              state.user = null;
              state.isGuest = false;
              state.profile = null;
            });
          }
        };
      } catch (error) {
        console.warn('BroadcastChannel not supported, falling back to localStorage events');
        // フォールバック: localStorage イベント
        window.addEventListener('storage', (e) => {
          if (e.key === 'supabase-auth') {
            try {
              const data = JSON.parse(e.newValue || '{}');
              if (data.event === 'SIGNED_IN' && data.session) {
                set(state => {
                  state.session = data.session;
                  state.user = data.session.user;
                  state.isGuest = false;
                  state.guestId = null;
                });
                get().fetchProfile();
              } else if (data.event === 'SIGNED_OUT') {
                set(state => {
                  state.session = null;
                  state.user = null;
                  state.isGuest = false;
                  state.profile = null;
                });
              }
            } catch (error) {
              console.error('Error parsing auth storage event:', error);
            }
          }
        });
      }

      // auth 状態変化監視
      supabase.auth.onAuthStateChange(async (event, session) => {
        const previousUser = get().user;
        
        console.group('🔄 認証状態変化');
        console.log('📝 イベント:', event);
        console.log('👤 前のユーザー:', previousUser?.id);
        console.log('👤 新しいユーザー:', session?.user?.id);
        console.log('📧 ユーザーメール:', session?.user?.email);
        console.log('🔑 セッション存在:', !!session);
        console.groupEnd();
        
        set(state => {
          state.session = session ?? null;
          state.user = session?.user ?? null;
          state.isGuest = false;
          state.guestId = null;
          try {
            if (!session?.user && typeof localStorage !== 'undefined') {
              localStorage.removeItem('guest_id');
            }
          } catch {
            /* ignore */
          }
          if (session) {
            state.error = null;
          }
        });
        
        // ✅ 自タブでもプロフィールを取得する
        if (
          (event === 'SIGNED_IN'        && session?.user) ||
          (event === 'INITIAL_SESSION'  && session?.user) ||
          (event === 'TOKEN_REFRESHED'  && session?.user)
        ) {
          console.log('✅ プロフィール取得開始');
          get().fetchProfile().catch(error => {
            console.error('❌ プロフィール取得エラー:', error);
          });
        }

        // メールアドレス変更完了の検出とStripe同期
        if (event === 'USER_UPDATED' && session?.user && previousUser) {
          const oldEmail = previousUser.email;
          const newEmail = session.user.email;
          
          if (oldEmail && newEmail && oldEmail !== newEmail) {
            console.log('Email change detected, syncing with Stripe...', { oldEmail, newEmail });
            
            // Stripe Customer emailを同期
            try {
              const response = await fetch('/.netlify/functions/updateCustomerEmail', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({ email: newEmail }),
              });

              if (response.ok) {
                const result = await response.json();
                console.log('Stripe email sync successful:', result);
                
                // プロフィール情報を再取得してUIに反映
                await get().fetchProfile();
                
                // 成功状態をセット
                set(state => {
                  state.emailChangeStatus = {
                    type: 'success',
                    message: 'メールアドレスが正常に更新されました',
                    title: 'メールアドレス変更完了'
                  };
                });
              } else {
                console.error('Failed to sync email with Stripe:', await response.text());
                
                // 警告状態をセット
                set(state => {
                  state.emailChangeStatus = {
                    type: 'warning',
                    message: 'メールアドレスの更新は完了しましたが、請求情報の同期でエラーが発生しました',
                    title: 'メールアドレス変更'
                  };
                });
              }
            } catch (error) {
              console.error('Error syncing email with Stripe:', error);
              
              // ネットワークエラー等の警告状態をセット
              set(state => {
                state.emailChangeStatus = {
                  type: 'warning',
                  message: 'メールアドレスの更新は完了しましたが、請求情報の同期中にエラーが発生しました',
                  title: 'メールアドレス変更'
                };
              });
            }
          }
        }
        
        // 他のタブに認証状態変更を通知
        if (authChannel) {
          authChannel.postMessage({ event, session });
        } else {
          // localStorage フォールバック
          try {
            localStorage.setItem('supabase-auth', JSON.stringify({ event, session }));
            localStorage.removeItem('supabase-auth'); // 即座に削除してイベントをトリガー
          } catch (error) {
            console.warn('localStorage not available for auth sync');
          }
        }
      });

      if (session?.user) {
        // Realtime: 自分の profiles 行が更新されたら即時反映
        try {
          const supabase = getSupabaseClient();
          const channel = supabase.channel('realtime-profile-self');
          channel.on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${session.user.id}` },
            (_payload) => {
              clearCacheByKey(`profile:${session.user.id}`);
              get().fetchProfile({ forceRefresh: true }).catch(() => {});
            },
          );
          channel.subscribe();
        } catch (e) {
          console.warn('Failed to subscribe profile realtime', e);
        }
      }
    },

    /**
     * OTP送信
     */
    sendOtp: async (
      email: string,
      mode: 'signup' | 'login' = 'login',
      isEnglishCopy = false,
    ) => {
      const supabase = getSupabaseClient();
      set(state => {
        state.loading = true;
        state.error = null;
      });

      try {
        console.log('🔐 OTP送信モード');
        
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            shouldCreateUser: mode === 'signup',
          },
        });

        if (error) {
          // サインアップ無効エラーの特別処理
          if (error.message.includes('Signups not allowed') || error.message.includes('signups not allowed')) {
            console.warn('⚠️ サインアップが無効です。ログインモードで再試行します。');
            
            // ログインモードで再試行
            const { error: loginError } = await supabase.auth.signInWithOtp({
              email,
              options: {
                shouldCreateUser: false,
              },
            });

            if (loginError) {
              console.error('❌ ログインモード再試行失敗:', loginError);
              throw new Error(`ログインに失敗しました: ${loginError.message}`);
            }
          } else {
            console.error('❌ OTP送信失敗:', error);
            throw error;
          }
        }

        console.log('✅ OTP送信成功');

        set(state => {
          state.loading = false;
          state.error = null;
        });

      } catch (error) {
        console.error('❌ OTP送信処理エラー:', error);

        let errorMessage = isEnglishCopy
          ? 'Failed to send the verification code.'
          : '認証コード送信に失敗しました。';

        if (error instanceof Error) {
          errorMessage = resolveOtpSendErrorMessage(error.message, mode, isEnglishCopy);
        }

        set(state => {
          state.loading = false;
          state.error = errorMessage;
        });
        
        throw new Error(errorMessage);
      }
    },

    /**
     * OTP検証
     */
    verifyOtp: async (email: string, token: string) => {
      const supabase = getSupabaseClient();
      set(state => {
        state.loading = true;
        state.error = null;
      });

      try {
        const { data, error } = await supabase.auth.verifyOtp({
          email,
          token,
          type: 'email',
        });

        if (error) {
          throw error;
        }

        if (data.session) {
          set(state => {
            state.user = data.session!.user;
            state.loading = false;
            state.error = null;
            state.isGuest = false;
            state.profileResolved = false;
          });

          await get().fetchProfile();
        }

      } catch (error) {
        console.error('OTP検証エラー:', error);
        let errorMessage = 'OTP検証に失敗しました';
        
        if (error instanceof Error) {
          if (error.message.includes('Token has expired')) {
            errorMessage = 'OTPコードの有効期限が切れています。再度送信してください。';
          } else if (error.message.includes('Invalid')) {
            errorMessage = '無効なOTPコードです。';
          } else {
            errorMessage = error.message;
          }
        }
        
        set(state => {
          state.loading = false;
          state.error = errorMessage;
        });
        
        throw new Error(errorMessage);
      }
    },

    signInWithPassword: async (email: string, password: string) => {
      const supabase = getSupabaseClient();
      set(state => {
        state.loading = true;
        state.error = null;
      });

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        if (data.session) {
          set(state => {
            state.user = data.session!.user;
            state.session = data.session;
            state.loading = false;
            state.error = null;
            state.isGuest = false;
            state.profileResolved = false;
          });
          await get().fetchProfile();
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'パスワード認証に失敗しました';
        set(state => {
          state.loading = false;
          state.error = errorMessage;
        });
        throw new Error(errorMessage);
      }
    },

    logout: async () => {
      const supabase = getSupabaseClient();
      await supabase.auth.signOut();
      try {
        const { clearBillingStatusCache } = await import('@/utils/billingStatusClient');
        clearBillingStatusCache();
      } catch {
        /* ignore */
      }
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.removeItem('guest_id');
        }
      } catch {
        /* ignore */
      }
      set(state => {
        state.user = null;
        state.session = null;
        state.isGuest = false;
        state.guestId = null;
        state.hasProfile = false;
        state.profileResolved = true;
        state.pendingDefenseGuidanceAutoStart = false;
        state.profile = null;
      });
    },

    fetchProfile: async (options?: { forceRefresh?: boolean }) => {
      const supabase = getSupabaseClient();
      const { user } = get();
      if (!user) {
        console.log('❌ fetchProfile: ユーザーが存在しません');
        return;
      }
      
      console.log('🔍 fetchProfile: プロフィール取得開始', { userId: user.id, userEmail: user.email });
      
      try {
        const cacheKey = `profile:${user.id}`;
        if (options?.forceRefresh) {
          clearCacheByKey(cacheKey);
        }

        const { data, error } = await fetchWithCache(
          cacheKey,
          async () => await supabase
            .from('profiles')
            .select('nickname, rank, level, xp, is_admin, avatar_url, bio, twitter_handle, next_season_xp_multiplier, selected_title, stripe_customer_id, will_cancel, cancel_date, downgrade_to, downgrade_date, stripe_trial_start, stripe_trial_end, email, country, signup_platform, preferred_locale, timezone, billing_currency, lemon_customer_id, lemon_subscription_id, lemon_subscription_status, lemon_trial_used, marketing_email_opt_in, instrument, notation_instrument, simple_enharmonic_display')
            .eq('id', user.id)
            .maybeSingle(),
          1000 * 60 * 5
        );
        
        console.log('📊 fetchProfile: 取得結果', { data, error, hasData: !!data, hasError: !!error });
        
        set(state => {
          state.hasProfile = !!data && !error;
          state.error = null;
          state.optimisticAvatarUrl = null;
          if (data && !error) {
            state.profile = {
              nickname: data.nickname,
              rank: normalizeMembershipTier(data.rank),
              level: data.level,
              xp: data.xp,
              isAdmin: data.is_admin,
              id: user.id,
              email: data.email || user.email,
              country: data.country || null,
              signup_platform: data.signup_platform === 'ios' ? 'ios' : data.signup_platform === 'web' ? 'web' : null,
              preferred_locale: normalizeAppLocale(data.preferred_locale),
              timezone: typeof data.timezone === 'string' ? data.timezone : null,
              billing_currency: data.billing_currency === 'USD'
                ? 'USD'
                : data.billing_currency === 'JPY'
                  ? 'JPY'
                  : null,
              avatar_url: data.avatar_url,
              bio: data.bio,
              twitter_handle: data.twitter_handle,
              selected_title: data.selected_title,
              next_season_xp_multiplier: data.next_season_xp_multiplier,
              stripe_customer_id: data.stripe_customer_id,
              will_cancel: data.will_cancel,
              cancel_date: data.cancel_date,
              downgrade_to: data.downgrade_to,
              downgrade_date: data.downgrade_date,
              stripe_trial_start: data.stripe_trial_start ?? null,
              stripe_trial_end: data.stripe_trial_end ?? null,
              lemon_customer_id: data.lemon_customer_id ?? null,
              lemon_subscription_id: data.lemon_subscription_id ?? null,
              lemon_subscription_status: data.lemon_subscription_status ?? null,
              lemon_trial_used: data.lemon_trial_used ?? null,
              marketing_email_opt_in: data.marketing_email_opt_in ?? null,
              instrument: data.instrument ?? null,
              notation_instrument: data.notation_instrument ?? null,
              simple_enharmonic_display: data.simple_enharmonic_display ?? null,
            };
            persistPreferredLocale(normalizeAppLocale(data.preferred_locale));
          } else {
            state.profile = null;
          }
        });

        // プロフィール取得成功後、ユーザー統計も並行で取得
        if (data && !error) {
          if (isNotationInstrumentId(data.notation_instrument)) {
            useGameStore.getState().updateSettings({
              notationInstrumentId: data.notation_instrument,
            });
          }
          if (typeof data.simple_enharmonic_display === 'boolean') {
            useGameStore.getState().updateSettings({
              simpleDisplayMode: data.simple_enharmonic_display,
            });
          }
          console.log('✅ fetchProfile: プロフィール取得成功', { nickname: data.nickname, rank: data.rank });
          const { fetchStats } = useUserStatsStore.getState();
          fetchStats(user.id).catch(console.error); // エラーは無視（統計は重要ではない）
        } else if (error) {
          console.log('❌ fetchProfile: プロフィール取得エラー', { error });
        } else {
          console.log('⚠️ fetchProfile: プロフィールが見つかりません（新規ユーザー）');
        }
      } catch (err) {
        console.error('Profile fetch error:', err);
        
        // ネットワークエラーや一時的なエラーの場合は hasProfile を変更しない
        const errorMessage = err instanceof Error ? err.message : String(err);
        if (errorMessage.includes('network') || errorMessage.includes('timeout') || errorMessage.includes('fetch') || errorMessage.includes('fetchProfile timeout')) {
          console.log('🌐 fetchProfile: ネットワークエラー', { errorMessage });
          set(state => {
            state.error = '一時的なネットワークエラーです。しばらくしてから再試行してください。';
          });
          return;
        }
        
        // その他のエラーの場合のみ hasProfile を false にする
        console.log('💥 fetchProfile: 致命的エラー', { errorMessage });
        set(state => {
          state.hasProfile = false;
          state.profile = null;
          state.error = 'プロフィールの取得に失敗しました';
        });
      } finally {
        set(state => {
          state.profileResolved = true;
        });
      }
    },

         createProfile: async (nickname, agreed, options) => {
      if (!agreed) {
        set(state => {
          state.error = '利用規約に同意してください';
        });
        return;
      }
      
      const supabase = getSupabaseClient();
      const { user } = get();
      if (!user) {
        set(state => {
          state.error = 'ユーザー情報が見つかりません';
        });
        return;
      }

      set(state => {
        state.loading = true;
        state.error = null;
      });

      try {
        // まず既存のプロフィールを確認
        const { data: existingProfile } = await supabase
          .from('profiles')
          .select('nickname, created_at, country')
          .eq('id', user.id)
          .maybeSingle();

        if (existingProfile) {
          // 既存プロフィールがある場合
          set(state => {
            state.loading = false;
            state.error = `既にプロフィールが登録されています（ニックネーム: ${existingProfile.nickname}）`;
          });
          // 既存プロフィールの情報を再取得
          await get().fetchProfile();
          return;
        }

        await useGeoStore.getState().ensureCountry();
        const signupCountry = resolveWebSignupCountry(useGeoStore.getState().country);

        // 新規プロフィール作成（localStorage > ブラウザ言語 > 検出チェーン の順で初期言語を決定）
        const initialLocale = detectPreferredLocale();
        const firstTouch = resolveFirstTouchForSignup();
        const attributionCapturedAt = firstTouch && hasAttributionSignal(firstTouch)
          ? (firstTouch.captured_at ?? new Date().toISOString())
          : null;
        const [gaClientId, gaSessionId] = await Promise.all([getGaClientId(), getGaSessionId()]);
        const metaIds = getMetaClickIds();
        const signupDevice = resolveCurrentSignupDeviceContext();
        const marketingEmailOptIn = options?.marketingEmailOptIn === true;
        const instrumentId = normalizeNotationInstrumentId(options?.instrumentId);
        const { error } = await supabase.from('profiles').insert({
          id: user.id,
          email: user.email!,
          nickname,
          rank: 'free',
          xp: 0,
          level: 1,
          is_admin: false,
          preferred_locale: initialLocale,
          signup_platform: resolveWebSignupPlatform(),
          signup_device_category: signupDevice.signup_device_category,
          signup_os: signupDevice.signup_os,
          signup_browser: signupDevice.signup_browser,
          country: signupCountry,
          first_touch_utm_source: firstTouch?.utm_source ?? null,
          first_touch_utm_medium: firstTouch?.utm_medium ?? null,
          first_touch_utm_campaign: firstTouch?.utm_campaign ?? null,
          first_touch_utm_content: firstTouch?.utm_content ?? null,
          first_touch_utm_term: firstTouch?.utm_term ?? null,
          first_touch_referrer: firstTouch?.referrer ?? null,
          first_touch_landing_path: firstTouch?.landing_path ?? null,
          first_touch_captured_at: attributionCapturedAt,
          ga_client_id: gaClientId,
          ga_session_id: gaSessionId,
          meta_fbp: metaIds.fbp,
          meta_fbc: metaIds.fbc,
          marketing_email_opt_in: marketingEmailOptIn,
          marketing_email_opt_in_at: marketingEmailOptIn ? new Date().toISOString() : null,
          marketing_email_opt_in_source: marketingEmailOptIn ? MARKETING_EMAIL_OPT_IN_SOURCE : null,
          marketing_email_opt_in_text: marketingEmailOptIn ? (options?.marketingEmailOptInText ?? null) : null,
          instrument: instrumentId,
          notation_instrument: instrumentId,
          simple_enharmonic_display: true,
        });
        persistPreferredLocale(initialLocale);

        if (error) {
          throw error;
        }

        useGameStore.getState().updateSettings({
          notationInstrumentId: instrumentId,
          simpleDisplayMode: true,
        });

        trackEvent('sign_up', { method: 'email_otp' });
        trackMetaCompleteRegistration(user.id);

        // オプトイン時は登録直後メール（PDF配布）をfire-and-forgetで依頼
        // 失敗してもcron（marketingDripCron）が1時間以内にリカバリする
        if (marketingEmailOptIn) {
          const accessToken = get().session?.access_token;
          if (accessToken) {
            void fetch('/.netlify/functions/sendMarketingWelcome', {
              method: 'POST',
              headers: { Authorization: `Bearer ${accessToken}` },
            }).catch(() => undefined);
          }
        }

        // 作成成功後、プロフィール情報を取得（キャッシュをクリアして最新を取得）
        await get().fetchProfile({ forceRefresh: true });

        set(state => {
          state.loading = false;
          state.error = null;
          state.pendingDefenseGuidanceAutoStart = true;
        });
        
      } catch (error) {
        console.error('Profile creation error:', error);
        set(state => { 
          state.loading = false;
          state.error = (error instanceof Error ? error.message : String(error)) || 'プロフィールの作成に失敗しました';
        });
      }
    },

    consumeDefenseGuidanceAutoStart: () => {
      const pending = get().pendingDefenseGuidanceAutoStart;
      if (!pending) {
        return false;
      }
      set(state => {
        state.pendingDefenseGuidanceAutoStart = false;
      });
      return true;
    },

    /**
     * メールアドレス更新 (Supabase Auth)
     */
    updateEmail: async (newEmail: string, isEnglishCopy = false) => {
      const supabase = getSupabaseClient();
      const { user } = get();
      
      if (!user) {
        return {
          success: false,
          message: isEnglishCopy ? 'Please sign in.' : 'ログインが必要です',
        };
      }

      if (!newEmail || !newEmail.includes('@')) {
        return {
          success: false,
          message: isEnglishCopy
            ? 'Please enter a valid email address.'
            : '有効なメールアドレスを入力してください',
        };
      }

      if (user.email === newEmail) {
        return {
          success: false,
          message: isEnglishCopy ? 'Same as your current email.' : '現在のメールアドレスと同じです',
        };
      }

      try {
        set(state => {
          state.loading = true;
          state.error = null;
        });

        const { error } = await supabase.auth.updateUser({
          email: newEmail
        });

        if (error) {
          throw error;
        }

        // 確認メール送信成功
        set(state => {
          state.loading = false;
        });

        return {
          success: true,
          message: isEnglishCopy
            ? `We sent a verification code to ${newEmail}. Enter the 6-digit code below.`
            : `${newEmail} に確認コードを送信しました。メールに記載の6桁のコードを入力してください。`,
        };

      } catch (error) {
        console.error('Email update error:', error);
        const errorMessage = error instanceof Error ? error.message : 'メールアドレスの更新に失敗しました';
        set(state => {
          state.loading = false;
          state.error = errorMessage;
        });
        
        return { 
          success: false, 
          message: errorMessage
        };
      }
    },

    verifyEmailChangeOtp: async (newEmail: string, token: string, isEnglishCopy = false) => {
      const supabase = getSupabaseClient();
      const email = newEmail.trim();
      const code = token.trim().replace(/\s/g, '');
      if (!email || !code) {
        return {
          success: false,
          message: isEnglishCopy
            ? 'Please enter your email and verification code.'
            : 'メールアドレスと確認コードを入力してください',
        };
      }
      if (code.length < 6) {
        return {
          success: false,
          message: isEnglishCopy ? 'The code must be 6 digits.' : '確認コードは6桁です',
        };
      }
      try {
        set(state => {
          state.loading = true;
          state.error = null;
        });
        const { error } = await supabase.auth.verifyOtp({
          email,
          token: code,
          type: 'email_change',
        });
        if (error) throw error;
        set(state => {
          state.loading = false;
        });
        await get().fetchProfile({ forceRefresh: true });
        return {
          success: true,
          message: isEnglishCopy ? 'Email address updated.' : 'メールアドレスを更新しました',
        };
      } catch (error) {
        console.error('Email change OTP error:', error);
        const errorMessage =
          error instanceof Error ? error.message : '確認コードの検証に失敗しました';
        set(state => {
          state.loading = false;
          state.error = errorMessage;
        });
        return { success: false, message: errorMessage };
      }
    },

    updateNickname: async (nickname: string) => {
      const supabase = getSupabaseClient();
      const { user, profile } = get();
      if (!user || !profile) {
        return { success: false, message: 'ログインが必要です' };
      }
      const trimmed = nickname.trim();
      if (!trimmed || trimmed.length < 1 || trimmed.length > 20) {
        return { success: false, message: 'ニックネームは1〜20文字で入力してください' };
      }
      try {
        const { error } = await supabase
          .from('profiles')
          .update({ nickname: trimmed })
          .eq('id', user.id);
        if (error) throw error;
        clearCacheByKey(`profile:${user.id}`);
        set(state => {
          if (state.profile) {
            state.profile.nickname = trimmed;
          }
        });
        return { success: true, message: 'ニックネームを更新しました' };
      } catch (err) {
        return {
          success: false,
          message: err instanceof Error ? err.message : 'ニックネームの更新に失敗しました',
        };
      }
    },

    updateNotationInstrument: async (instrumentId: NotationInstrumentId) => {
      const supabase = getSupabaseClient();
      const { user, profile } = get();
      if (!user || !profile) {
        return { success: false, message: 'ログインが必要です' };
      }
      const normalizedId = normalizeNotationInstrumentId(instrumentId);
      try {
        const { error } = await supabase
          .from('profiles')
          .update({ notation_instrument: normalizedId })
          .eq('id', user.id);
        if (error) {
          throw error;
        }
        clearCacheByKey(`profile:${user.id}`);
        set(state => {
          if (state.profile) {
            state.profile.notation_instrument = normalizedId;
          }
        });
        useGameStore.getState().updateSettings({ notationInstrumentId: normalizedId });
        return { success: true, message: '記譜楽器を更新しました' };
      } catch (err) {
        return {
          success: false,
          message: err instanceof Error ? err.message : '記譜楽器の更新に失敗しました',
        };
      }
    },

    updateSimpleEnharmonicDisplay: async (enabled: boolean) => {
      const supabase = getSupabaseClient();
      const { user, profile } = get();
      if (!user || !profile) {
        return { success: false, message: 'ログインが必要です' };
      }
      try {
        const { error } = await supabase
          .from('profiles')
          .update({ simple_enharmonic_display: enabled })
          .eq('id', user.id);
        if (error) {
          throw error;
        }
        clearCacheByKey(`profile:${user.id}`);
        set(state => {
          if (state.profile) {
            state.profile.simple_enharmonic_display = enabled;
          }
        });
        useGameStore.getState().updateSettings({ simpleDisplayMode: enabled });
        return { success: true, message: '簡略表示設定を更新しました' };
      } catch (err) {
        return {
          success: false,
          message: err instanceof Error ? err.message : '簡略表示設定の更新に失敗しました',
        };
      }
    },

    clearEmailChangeStatus: () => {
      set(state => {
        state.emailChangeStatus = null;
      });
    },

    setOptimisticAvatarUrl: (url: string | null) => {
      set(state => {
        state.optimisticAvatarUrl = url;
      });
    },
  }))
); 