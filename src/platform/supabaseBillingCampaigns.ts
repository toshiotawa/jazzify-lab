import { getSupabaseClient, fetchWithCache, clearSupabaseCache } from '@/platform/supabaseClient';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import {
  isCampaignTargetPlan,
  normalizeCampaignCurrency,
  type ActiveBillingCampaign,
  type BillingCampaignRecord,
  type CampaignBillingCurrency,
  type CampaignTargetPlan,
} from '@/utils/billingCampaigns';

export interface BillingCampaignMutationInput {
  name: string;
  stripe_coupon_id: string;
  billing_currency: CampaignBillingCurrency;
  target_plans: CampaignTargetPlan[];
  starts_at: string;
  ends_at: string | null;
  is_active: boolean;
  priority: number;
  allow_with_trial: boolean;
  badge_text_ja: string;
  badge_text_en: string;
  copy_ja: string;
  copy_en: string;
  discounted_price_label_ja: string;
  discounted_price_label_en: string;
}

const mapActiveCampaignRow = (raw: Record<string, unknown>): ActiveBillingCampaign | null => {
  if (typeof raw.id !== 'string' || typeof raw.name !== 'string') return null;
  const targetPlans = Array.isArray(raw.target_plans)
    ? raw.target_plans.filter(isCampaignTargetPlan)
    : [];
  return {
    id: raw.id,
    name: raw.name,
    billing_currency: normalizeCampaignCurrency(raw.billing_currency),
    target_plans: targetPlans,
    starts_at: typeof raw.starts_at === 'string' ? raw.starts_at : new Date().toISOString(),
    ends_at: typeof raw.ends_at === 'string' ? raw.ends_at : null,
    priority: typeof raw.priority === 'number' ? raw.priority : 0,
    allow_with_trial: raw.allow_with_trial !== false,
    badge_text_ja: typeof raw.badge_text_ja === 'string' ? raw.badge_text_ja : '',
    badge_text_en: typeof raw.badge_text_en === 'string' ? raw.badge_text_en : '',
    copy_ja: typeof raw.copy_ja === 'string' ? raw.copy_ja : '',
    copy_en: typeof raw.copy_en === 'string' ? raw.copy_en : '',
    discounted_price_label_ja:
      typeof raw.discounted_price_label_ja === 'string' ? raw.discounted_price_label_ja : '',
    discounted_price_label_en:
      typeof raw.discounted_price_label_en === 'string' ? raw.discounted_price_label_en : '',
    i18n: parseLocalizedI18nMap(raw.i18n),
  };
};

const mapAdminCampaignRow = (raw: Record<string, unknown>): BillingCampaignRecord | null => {
  const base = mapActiveCampaignRow(raw);
  if (!base || typeof raw.stripe_coupon_id !== 'string') return null;
  return {
    ...base,
    stripe_coupon_id: raw.stripe_coupon_id,
    is_active: raw.is_active === true,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : base.starts_at,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : base.starts_at,
  };
};

export async function fetchActiveBillingCampaigns(): Promise<ActiveBillingCampaign[]> {
  try {
    const { data, error } = await fetchWithCache(
      'billing_campaigns:active',
      async () => await getSupabaseClient().rpc('get_active_billing_campaigns'),
      1000 * 60 * 2,
    );
    if (error || !Array.isArray(data)) return [];
    const results: ActiveBillingCampaign[] = [];
    for (const row of data) {
      if (typeof row === 'object' && row !== null) {
        const mapped = mapActiveCampaignRow(row as Record<string, unknown>);
        if (mapped) results.push(mapped);
      }
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchAllBillingCampaigns(): Promise<BillingCampaignRecord[]> {
  const { data, error } = await getSupabaseClient()
    .from('billing_campaigns')
    .select('*')
    .order('priority', { ascending: true })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`キャンペーンの読み込みに失敗しました: ${error.message}`);
  }
  const results: BillingCampaignRecord[] = [];
  for (const row of data ?? []) {
    if (typeof row === 'object' && row !== null) {
      const mapped = mapAdminCampaignRow(row as Record<string, unknown>);
      if (mapped) results.push(mapped);
    }
  }
  return results;
}

export async function createBillingCampaign(input: BillingCampaignMutationInput): Promise<void> {
  const { error } = await getSupabaseClient().from('billing_campaigns').insert({
    name: input.name.trim(),
    stripe_coupon_id: input.stripe_coupon_id.trim(),
    billing_currency: input.billing_currency,
    target_plans: input.target_plans,
    starts_at: input.starts_at,
    ends_at: input.ends_at,
    is_active: input.is_active,
    priority: input.priority,
    allow_with_trial: input.allow_with_trial,
    badge_text_ja: input.badge_text_ja.trim(),
    badge_text_en: input.badge_text_en.trim(),
    copy_ja: input.copy_ja.trim(),
    copy_en: input.copy_en.trim(),
    discounted_price_label_ja: input.discounted_price_label_ja.trim(),
    discounted_price_label_en: input.discounted_price_label_en.trim(),
  });
  if (error) {
    throw new Error(`キャンペーンの作成に失敗しました: ${error.message}`);
  }
  clearSupabaseCache();
}

export async function updateBillingCampaign(
  id: string,
  input: BillingCampaignMutationInput,
): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('billing_campaigns')
    .update({
      name: input.name.trim(),
      stripe_coupon_id: input.stripe_coupon_id.trim(),
      billing_currency: input.billing_currency,
      target_plans: input.target_plans,
      starts_at: input.starts_at,
      ends_at: input.ends_at,
      is_active: input.is_active,
      priority: input.priority,
      allow_with_trial: input.allow_with_trial,
      badge_text_ja: input.badge_text_ja.trim(),
      badge_text_en: input.badge_text_en.trim(),
      copy_ja: input.copy_ja.trim(),
      copy_en: input.copy_en.trim(),
      discounted_price_label_ja: input.discounted_price_label_ja.trim(),
      discounted_price_label_en: input.discounted_price_label_en.trim(),
    })
    .eq('id', id);
  if (error) {
    throw new Error(`キャンペーンの更新に失敗しました: ${error.message}`);
  }
  clearSupabaseCache();
}

export async function toggleBillingCampaignActive(id: string, isActive: boolean): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('billing_campaigns')
    .update({ is_active: isActive })
    .eq('id', id);
  if (error) {
    throw new Error(`キャンペーン状態の更新に失敗しました: ${error.message}`);
  }
  clearSupabaseCache();
}

export async function deleteBillingCampaign(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from('billing_campaigns').delete().eq('id', id);
  if (error) {
    throw new Error(`キャンペーンの削除に失敗しました: ${error.message}`);
  }
  clearSupabaseCache();
}
