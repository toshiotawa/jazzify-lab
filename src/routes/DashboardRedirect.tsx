import React, { useEffect, useRef } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { loadI18nNamespace, translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { useToastStore } from '@/stores/toastStore';
import { parseDiscordCallbackStatus } from '@/utils/discordCallback';

/** 旧ダッシュボードの URL をホームへ送る。Discord 連携から戻ったときは結果も知らせる。 */
const DashboardRedirect: React.FC<{ homePath: string; locale: AppLocale }> = ({ homePath, locale }) => {
  const { search, hash } = useLocation();
  const status = parseDiscordCallbackStatus({ search, hash });
  const notified = useRef(false);

  useEffect(() => {
    if (!status || notified.current) return;
    notified.current = true;
    void loadI18nNamespace(locale, 'dashboard').then(() => {
      const joined = status === 'joined';
      useToastStore.getState().push(
        translate(locale, 'dashboard', joined ? 'discord.joined' : 'discord.connectFailed'),
        joined ? 'success' : 'error',
        {
          title: translate(locale, 'dashboard', joined ? 'discord.connectedTitle' : 'discord.errorTitle'),
          duration: 6000,
        },
      );
    });
  }, [locale, status]);

  return <Navigate to={homePath} replace />;
};

export default DashboardRedirect;
