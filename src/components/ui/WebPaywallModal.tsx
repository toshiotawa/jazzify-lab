import React, { useEffect } from 'react';
import type { PaywallSource } from '@/utils/analytics/paywallSource';
import {
  navigateToInAppPricing,
} from '@/utils/inAppPricingPath';
import type { WebPaywallSelectedPlan } from '@/utils/webPaywallCopy';

interface WebPaywallModalProps {
  open: boolean;
  onClose: () => void;
  isEnglishCopy: boolean;
  source: PaywallSource;
  onContinueFree?: () => void;
  defaultSelection?: WebPaywallSelectedPlan;
}

/**
 * Legacy paywall entry points still mount this component.
 * It now routes to the dedicated in-app pricing page instead of a cramped modal.
 */
const WebPaywallModal: React.FC<WebPaywallModalProps> = ({
  open,
  onClose,
  source,
  defaultSelection,
}) => {
  useEffect(() => {
    if (!open) return;

    const returnTo = `${window.location.pathname}${window.location.search}`;
    navigateToInAppPricing({
      plan: defaultSelection === 'monthly' ? 'monthly' : 'bundle_monthly',
      source,
      returnTo: returnTo.startsWith('/main') ? returnTo : undefined,
    });
    onClose();
  }, [open, onClose, source, defaultSelection]);

  return null;
};

export default WebPaywallModal;
