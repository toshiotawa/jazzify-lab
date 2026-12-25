import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';

export type ContactLocale = AppLocale;

export interface ContactPageCopy {
  pageTitle: string;
  helmetTitle: string;
  seoDescription: string;
  backButtonLabel: string;
  backButtonAria: string;
  intro: string;
  nameLabel: string;
  emailLabel: string;
  messageLabel: string;
  submitLabel: string;
  sendingLabel: string;
  successMessage: string;
  errorMessage: string;
  validationMessage: string;
  honeypotLabel: string;
}

export const getContactPageCopy = (locale: ContactLocale): ContactPageCopy => ({
  pageTitle: translate(locale, 'community', 'contact.pageTitle'),
  helmetTitle: translate(locale, 'community', 'contact.helmetTitle'),
  seoDescription: translate(locale, 'community', 'contact.seoDescription'),
  backButtonLabel: translate(locale, 'community', 'contact.backLabel'),
  backButtonAria: translate(locale, 'community', 'contact.backAria'),
  intro: translate(locale, 'community', 'contact.intro'),
  nameLabel: translate(locale, 'community', 'contact.nameLabel'),
  emailLabel: translate(locale, 'community', 'contact.emailLabel'),
  messageLabel: translate(locale, 'community', 'contact.messageLabel'),
  submitLabel: translate(locale, 'community', 'contact.submitLabel'),
  sendingLabel: translate(locale, 'community', 'contact.sendingLabel'),
  successMessage: translate(locale, 'community', 'contact.successMessage'),
  errorMessage: translate(locale, 'community', 'contact.errorMessage'),
  validationMessage: translate(locale, 'community', 'contact.validationMessage'),
  honeypotLabel: "Don't fill this out if you're human:",
});
