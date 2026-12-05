import React, { useCallback, useEffect, useState } from 'react';
import { FaEdit, FaEye, FaEyeSlash, FaPlus, FaTrash } from 'react-icons/fa';
import {
  createBillingCampaign,
  deleteBillingCampaign,
  fetchAllBillingCampaigns,
  toggleBillingCampaignActive,
  updateBillingCampaign,
  type BillingCampaignMutationInput,
} from '@/platform/supabaseBillingCampaigns';
import { handleApiError, useToast } from '@/stores/toastStore';
import {
  CAMPAIGN_TARGET_PLANS,
  CAMPAIGN_TARGET_PLAN_LABELS,
  resolveCampaignScheduleStatus,
  type BillingCampaignRecord,
  type CampaignBillingCurrency,
  type CampaignScheduleStatus,
  type CampaignTargetPlan,
} from '@/utils/billingCampaigns';

interface CampaignFormState {
  name: string;
  stripe_coupon_id: string;
  billing_currency: CampaignBillingCurrency;
  target_plans: CampaignTargetPlan[];
  starts_at_local: string;
  ends_at_local: string;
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

const toLocalDatetimeInputValue = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const localDatetimeToIso = (localValue: string): string | null => {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

const createInitialFormState = (): CampaignFormState => ({
  name: '',
  stripe_coupon_id: '',
  billing_currency: 'JPY',
  target_plans: ['bundle_monthly'],
  starts_at_local: toLocalDatetimeInputValue(new Date().toISOString()),
  ends_at_local: '',
  is_active: false,
  priority: 0,
  allow_with_trial: true,
  badge_text_ja: '',
  badge_text_en: '',
  copy_ja: '',
  copy_en: '',
  discounted_price_label_ja: '',
  discounted_price_label_en: '',
});

const STATUS_BADGE: Record<CampaignScheduleStatus, { label: string; className: string }> = {
  active: { label: '開催中', className: 'bg-emerald-600/30 text-emerald-200 border-emerald-500/50' },
  scheduled: { label: '予約中', className: 'bg-sky-600/30 text-sky-200 border-sky-500/50' },
  ended: { label: '終了', className: 'bg-slate-600/40 text-slate-300 border-slate-500/50' },
  inactive: { label: '無効', className: 'bg-amber-900/40 text-amber-200 border-amber-600/50' },
};

const CampaignManager: React.FC = () => {
  const [campaigns, setCampaigns] = useState<BillingCampaignRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<CampaignFormState>(() => createInitialFormState());
  const toast = useToast();

  const loadCampaigns = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const data = await fetchAllBillingCampaigns();
      setCampaigns(data);
    } catch (error) {
      toast.error(handleApiError(error, 'キャンペーンの読み込み'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadCampaigns();
  }, [loadCampaigns]);

  const cancelEdit = (): void => {
    setEditingId(null);
    setShowForm(false);
    setForm(createInitialFormState());
  };

  const startCreate = (): void => {
    setEditingId(null);
    setForm(createInitialFormState());
    setShowForm(true);
  };

  const startEdit = (campaign: BillingCampaignRecord): void => {
    setEditingId(campaign.id);
    setForm({
      name: campaign.name,
      stripe_coupon_id: campaign.stripe_coupon_id,
      billing_currency: campaign.billing_currency,
      target_plans: [...campaign.target_plans],
      starts_at_local: toLocalDatetimeInputValue(campaign.starts_at),
      ends_at_local: toLocalDatetimeInputValue(campaign.ends_at),
      is_active: campaign.is_active,
      priority: campaign.priority,
      allow_with_trial: campaign.allow_with_trial,
      badge_text_ja: campaign.badge_text_ja,
      badge_text_en: campaign.badge_text_en,
      copy_ja: campaign.copy_ja,
      copy_en: campaign.copy_en,
      discounted_price_label_ja: campaign.discounted_price_label_ja,
      discounted_price_label_en: campaign.discounted_price_label_en,
    });
    setShowForm(true);
  };

  const toggleTargetPlan = (plan: CampaignTargetPlan): void => {
    setForm((prev) => {
      const exists = prev.target_plans.includes(plan);
      return {
        ...prev,
        target_plans: exists
          ? prev.target_plans.filter((item) => item !== plan)
          : [...prev.target_plans, plan],
      };
    });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!form.name.trim()) {
      toast.error('キャンペーン名を入力してください');
      return;
    }
    if (!form.stripe_coupon_id.trim()) {
      toast.error('Stripe Coupon ID を入力してください');
      return;
    }
    if (form.target_plans.length === 0) {
      toast.error('対象プランを1つ以上選択してください');
      return;
    }
    const startsAtIso = localDatetimeToIso(form.starts_at_local);
    if (!startsAtIso) {
      toast.error('開始日時を正しく入力してください');
      return;
    }
    const endsAtIso = localDatetimeToIso(form.ends_at_local);
    if (endsAtIso && Date.parse(endsAtIso) <= Date.parse(startsAtIso)) {
      toast.error('終了日時は開始日時より後に設定してください');
      return;
    }

    const payload: BillingCampaignMutationInput = {
      name: form.name,
      stripe_coupon_id: form.stripe_coupon_id,
      billing_currency: form.billing_currency,
      target_plans: form.target_plans,
      starts_at: startsAtIso,
      ends_at: endsAtIso,
      is_active: form.is_active,
      priority: Number.isFinite(form.priority) ? form.priority : 0,
      allow_with_trial: form.allow_with_trial,
      badge_text_ja: form.badge_text_ja,
      badge_text_en: form.badge_text_en,
      copy_ja: form.copy_ja,
      copy_en: form.copy_en,
      discounted_price_label_ja: form.discounted_price_label_ja,
      discounted_price_label_en: form.discounted_price_label_en,
    };

    setSaving(true);
    try {
      if (editingId) {
        await updateBillingCampaign(editingId, payload);
        toast.success('キャンペーンを更新しました');
      } else {
        await createBillingCampaign(payload);
        toast.success('キャンペーンを作成しました');
      }
      cancelEdit();
      await loadCampaigns();
    } catch (error) {
      toast.error(handleApiError(error, 'キャンペーンの保存'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (campaign: BillingCampaignRecord): Promise<void> => {
    try {
      await toggleBillingCampaignActive(campaign.id, !campaign.is_active);
      toast.success(campaign.is_active ? '無効にしました' : '有効にしました');
      await loadCampaigns();
    } catch (error) {
      toast.error(handleApiError(error, 'キャンペーン状態の切替'));
    }
  };

  const handleDelete = async (campaign: BillingCampaignRecord): Promise<void> => {
    if (!window.confirm(`キャンペーン「${campaign.name}」を削除しますか？`)) return;
    try {
      await deleteBillingCampaign(campaign.id);
      toast.success('削除しました');
      await loadCampaigns();
    } catch (error) {
      toast.error(handleApiError(error, 'キャンペーンの削除'));
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">キャンペーン・クーポン管理</h2>
          <p className="text-xs text-slate-400 mt-1">
            有効かつ期間内のキャンペーンは Stripe Checkout で自動適用されます（該当なし時はプロモーションコード入力欄を表示）。
          </p>
        </div>
        {!showForm && (
          <button type="button" className="btn btn-sm btn-primary gap-2" onClick={startCreate}>
            <FaPlus className="w-3 h-3" aria-hidden />
            新規作成
          </button>
        )}
      </div>

      {showForm && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-700 bg-slate-800/80 p-5 space-y-4"
        >
          <h3 className="text-base font-bold">
            {editingId ? 'キャンペーンを編集' : '新規キャンペーン作成'}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor="campaign-name" className="text-xs text-slate-300">
                キャンペーン名 *
              </label>
              <input
                id="campaign-name"
                type="text"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                placeholder="例: 年末キャンペーン 初月50%OFF"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                required
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="campaign-coupon-id" className="text-xs text-slate-300">
                Stripe Coupon ID *
              </label>
              <input
                id="campaign-coupon-id"
                type="text"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm font-mono"
                placeholder="例: winter_50_off"
                value={form.stripe_coupon_id}
                onChange={(e) => setForm((prev) => ({ ...prev, stripe_coupon_id: e.target.value }))}
                required
              />
              <p className="text-[11px] text-slate-400">
                固定金額クーポンは対象通貨と一致させてください（%割引は共通 ANY 可）。
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label htmlFor="campaign-currency" className="text-xs text-slate-300">
                対象通貨
              </label>
              <select
                id="campaign-currency"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                value={form.billing_currency}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    billing_currency: e.target.value as CampaignBillingCurrency,
                  }))
                }
              >
                <option value="JPY">JPY（日本円）</option>
                <option value="USD">USD（米ドル）</option>
                <option value="ANY">ANY（共通・%割引向け）</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="campaign-starts-at" className="text-xs text-slate-300">
                開始日時 *
              </label>
              <input
                id="campaign-starts-at"
                type="datetime-local"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                value={form.starts_at_local}
                onChange={(e) => setForm((prev) => ({ ...prev, starts_at_local: e.target.value }))}
                required
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="campaign-ends-at" className="text-xs text-slate-300">
                終了日時（空欄で無期限）
              </label>
              <input
                id="campaign-ends-at"
                type="datetime-local"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                value={form.ends_at_local}
                onChange={(e) => setForm((prev) => ({ ...prev, ends_at_local: e.target.value }))}
              />
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs text-slate-300 block">対象プラン *</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CAMPAIGN_TARGET_PLANS.map((plan) => {
                const checked = form.target_plans.includes(plan);
                return (
                  <label
                    key={plan}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${
                      checked
                        ? 'border-amber-500/70 bg-amber-500/10 text-amber-100'
                        : 'border-slate-700 bg-slate-900/50 text-slate-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTargetPlan(plan)}
                    />
                    <span>{CAMPAIGN_TARGET_PLAN_LABELS[plan]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <div className="space-y-1">
              <label htmlFor="campaign-priority" className="text-xs text-slate-300">
                優先度（小さいほど優先）
              </label>
              <input
                id="campaign-priority"
                type="number"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                value={form.priority}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, priority: Number(e.target.value) || 0 }))
                }
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-200 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allow_with_trial}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, allow_with_trial: e.target.checked }))
                }
              />
              <span>7日間トライアル付き申込にも適用</span>
            </label>

            <label className="flex items-center gap-2 text-sm text-emerald-200 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm((prev) => ({ ...prev, is_active: e.target.checked }))}
              />
              <span>有効にする</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-700">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300">日本語表示</p>
              <input
                type="text"
                aria-label="日本語バッジ"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                placeholder="バッジ（例: 期間限定 初月50%OFF）"
                value={form.badge_text_ja}
                onChange={(e) => setForm((prev) => ({ ...prev, badge_text_ja: e.target.value }))}
              />
              <input
                type="text"
                aria-label="日本語割引後価格ラベル"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                placeholder="割引価格表示（例: 初月 ¥1,990）"
                value={form.discounted_price_label_ja}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, discounted_price_label_ja: e.target.value }))
                }
              />
              <textarea
                aria-label="日本語コピー"
                rows={2}
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                placeholder="説明コピー（任意）"
                value={form.copy_ja}
                onChange={(e) => setForm((prev) => ({ ...prev, copy_ja: e.target.value }))}
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-300">英語表示</p>
              <input
                type="text"
                aria-label="英語バッジ"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                placeholder="Badge (e.g. Limited Offer: 50% OFF first month)"
                value={form.badge_text_en}
                onChange={(e) => setForm((prev) => ({ ...prev, badge_text_en: e.target.value }))}
              />
              <input
                type="text"
                aria-label="英語割引後価格ラベル"
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                placeholder="Discounted price label (e.g. First month $12.50)"
                value={form.discounted_price_label_en}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, discounted_price_label_en: e.target.value }))
                }
              />
              <textarea
                aria-label="英語コピー"
                rows={2}
                className="w-full rounded-lg bg-slate-900 border border-slate-600 px-3 py-2 text-sm"
                placeholder="Campaign copy (optional)"
                value={form.copy_en}
                onChange={(e) => setForm((prev) => ({ ...prev, copy_en: e.target.value }))}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn btn-sm btn-ghost" onClick={cancelEdit}>
              キャンセル
            </button>
            <button type="submit" className="btn btn-sm btn-primary" disabled={saving}>
              {saving ? '保存中…' : editingId ? '更新する' : '作成する'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-slate-400">読み込み中…</p>
      ) : campaigns.length === 0 ? (
        <div className="rounded-xl border border-slate-700 bg-slate-800/50 p-6 text-center text-sm text-slate-400">
          登録されているキャンペーンはありません。
        </div>
      ) : (
        <div className="space-y-3">
          {campaigns.map((campaign) => {
            const status = resolveCampaignScheduleStatus(campaign);
            const badge = STATUS_BADGE[status];
            return (
              <div
                key={campaign.id}
                className="rounded-xl border border-slate-700 bg-slate-800/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 text-xs rounded-full border ${badge.className}`}>
                      {badge.label}
                    </span>
                    <span className="font-bold text-sm text-white">{campaign.name}</span>
                    <span className="text-xs font-mono text-amber-300 bg-slate-900 px-2 py-0.5 rounded">
                      {campaign.stripe_coupon_id}
                    </span>
                    <span className="text-xs text-slate-400">
                      {campaign.billing_currency} / 優先度 {campaign.priority}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {campaign.target_plans.map((plan) => (
                      <span
                        key={plan}
                        className="text-[11px] px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700"
                      >
                        {CAMPAIGN_TARGET_PLAN_LABELS[plan]}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-slate-400">
                    期間: {new Date(campaign.starts_at).toLocaleString('ja-JP')} 〜{' '}
                    {campaign.ends_at ? new Date(campaign.ends_at).toLocaleString('ja-JP') : '無期限'}
                  </p>
                  {(campaign.badge_text_ja || campaign.copy_ja) && (
                    <p className="text-xs text-slate-300 truncate">
                      {campaign.badge_text_ja} {campaign.discounted_price_label_ja}{' '}
                      {campaign.copy_ja}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    className="btn btn-xs btn-outline gap-1"
                    onClick={() => void handleToggleActive(campaign)}
                  >
                    {campaign.is_active ? (
                      <>
                        <FaEyeSlash className="w-3 h-3" aria-hidden />
                        無効化
                      </>
                    ) : (
                      <>
                        <FaEye className="w-3 h-3" aria-hidden />
                        有効化
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-outline"
                    aria-label="編集"
                    onClick={() => startEdit(campaign)}
                  >
                    <FaEdit className="w-3 h-3" aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-outline text-red-300 border-red-700/50"
                    aria-label="削除"
                    onClick={() => void handleDelete(campaign)}
                  >
                    <FaTrash className="w-3 h-3" aria-hidden />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CampaignManager;
