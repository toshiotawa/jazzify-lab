import React, { useCallback, useEffect, useState } from 'react';
import { FaExternalLinkAlt } from 'react-icons/fa';
import { SiDiscord } from 'react-icons/si';
import { useLocation } from 'react-router-dom';
import { useToast } from '@/stores/toastStore';
import {
  fetchMyDiscordAccess,
  fetchMyDiscordMembership,
  startDiscordLink,
  type DiscordMembership,
} from '@/platform/supabaseDiscord';
import { parseDiscordCallbackStatus } from '@/utils/discordCallback';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import type { AppLocale } from '@/i18n/locales';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';

interface DiscordCommunitySectionProps {
  isEnglishCopy?: boolean;
  locale?: AppLocale;
  userId: string;
  accessToken: string | null | undefined;
}

function clearDiscordCallbackQuery(): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.history.replaceState(null, '', window.location.pathname);
}

const DiscordCommunitySection: React.FC<DiscordCommunitySectionProps> = ({
  isEnglishCopy: _isEnglishCopy,
  locale,
  userId,
  accessToken,
}) => {
  const toast = useToast();
  const profile = useAuthStore((s) => s.profile);
  const geoCountry = useGeoStore((s) => s.country);
  const resolvedAudienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });
  const audienceLocale = locale ?? resolvedAudienceLocale;
  const { t } = useTranslation(audienceLocale, 'dashboard');
  const location = useLocation();
  const [membership, setMembership] = useState<DiscordMembership | null>(null);
  const [loadingMembership, setLoadingMembership] = useState(true);
  const [linking, setLinking] = useState(false);
  const [allowedUserId, setAllowedUserId] = useState<string | null>(null);
  const isPremiumMember = !!accessToken && allowedUserId === userId;

  useEffect(() => {
    let active = true;
    setAllowedUserId(null);
    if (accessToken) {
      fetchMyDiscordAccess().then((allowed) => {
        if (active && allowed) setAllowedUserId(userId);
      }).catch(() => {
        // No verified access: keep the Discord section hidden.
      });
    }
    return () => { active = false; };
  }, [accessToken, userId]);

  const title = t('discord.title');
  const description = t('discord.description');
  const joinLabel = t('discord.join');
  const openLabel = t('discord.open');
  const note = t('discord.note');
  const loadingText = t('discord.loading');

  const reloadMembership = useCallback(async (): Promise<void> => {
    setLoadingMembership(true);
    try {
      const next = await fetchMyDiscordMembership(userId);
      setMembership(next);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(t('discord.loadFailed', { message }), {
        title: t('discord.errorTitle'),
        duration: 5000,
      });
    } finally {
      setLoadingMembership(false);
    }
  }, [t, toast, userId]);

  useEffect(() => {
    if (!isPremiumMember) {
      setMembership(null);
      setLoadingMembership(false);
      return;
    }
    void reloadMembership();
  }, [isPremiumMember, reloadMembership]);

  useEffect(() => {
    if (!isPremiumMember || typeof window === 'undefined') {
      return;
    }

    const handleCallback = (): void => {
      const status = parseDiscordCallbackStatus({
        search: location.search,
        hash: window.location.hash,
      });
      if (!status) {
        return;
      }

      if (status === 'joined') {
        toast.success(t('discord.joined'), {
          title: t('discord.connectedTitle'),
          duration: 5000,
        });
      } else {
        toast.error(t('discord.connectFailed'), {
          title: t('discord.errorTitle'),
          duration: 5000,
        });
      }

      clearDiscordCallbackQuery();
      void reloadMembership();
    };

    handleCallback();
    window.addEventListener('hashchange', handleCallback);
    return () => window.removeEventListener('hashchange', handleCallback);
  }, [isPremiumMember, location.search, reloadMembership, t, toast]);

  const handleJoin = useCallback(async (): Promise<void> => {
    if (!accessToken) {
      toast.error(t('discord.signInAgain'), { duration: 4000 });
      return;
    }

    setLinking(true);
    try {
      const authorizeUrl = await startDiscordLink(accessToken, audienceLocale);
      window.location.href = authorizeUrl;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(t('discord.startLinkFailed', { message }), {
        title: t('discord.errorTitle'),
        duration: 5000,
      });
      setLinking(false);
    }
  }, [accessToken, audienceLocale, t, toast]);

  if (!isPremiumMember) {
    return null;
  }

  const discordChannelUrl = membership
    ? `https://discord.com/channels/${membership.guild_id}`
    : null;

  return (
    <div className="bg-slate-800 rounded-lg border border-slate-700">
      <div className="flex items-center space-x-2 p-4 border-b border-slate-700">
        <SiDiscord className="w-5 h-5 text-indigo-400" aria-hidden="true" />
        <h3 className="text-lg font-semibold">{title}</h3>
      </div>

      <div className="p-4 space-y-4">
        <p className="text-sm text-gray-300">{description}</p>

        {loadingMembership ? (
          <p className="text-sm text-gray-400 animate-pulse">{loadingText}</p>
        ) : membership && discordChannelUrl ? (
          <div className="space-y-3">
            <a
              href={discordChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center space-x-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-sm font-semibold text-white transition-colors"
            >
              <FaExternalLinkAlt className="w-3 h-3" aria-hidden="true" />
              <span>{openLabel}</span>
            </a>
            <p className="text-xs text-gray-500">{note}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => { void handleJoin(); }}
              disabled={linking}
              className="inline-flex items-center space-x-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed px-4 py-2 text-sm font-semibold text-white transition-colors"
            >
              <SiDiscord className="w-4 h-4" aria-hidden="true" />
              <span>{linking ? t('discord.redirecting') : joinLabel}</span>
            </button>
            <p className="text-xs text-gray-500">{note}</p>
          </div>
        )}
      </div>
    </div>
  );
};

export default DiscordCommunitySection;
