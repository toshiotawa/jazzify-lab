import { useTranslation } from '@/i18n/useTranslation';
import React, { useState, useEffect } from 'react';
import { useDiaryStore } from '@/stores/diaryStore';
import { useToast, getValidationMessage, handleApiError } from '@/stores/toastStore';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { getMembershipLabel, isPremiumTier } from '@/utils/membership';
import { Diary } from '@/platform/supabaseDiary';
import { compressDiaryImage } from '@/utils/imageCompression';
import { uploadDiaryImage } from '@/platform/r2Storage';

const MAX_LEN = 1000;
const MIN_LEN = 10;

interface Props {
  diary?: Diary;
  onClose?: () => void;
}

const DiaryEditor = ({ diary, onClose }: Props) => {
  const { add, update, todayPosted } = useDiaryStore();
  const [text, setText] = useState(diary?.content ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [hasImageChanged, setHasImageChanged] = useState(false);
  const toast = useToast();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore(s => s.country);
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'community');
  // Load and subscribe to `common` so membership.* labels translate into all 8 locales.
  useTranslation(audienceLocale, 'common');
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const membershipLocale = audienceLocale;
  const isEdit = !!diary;
  const disabled = (isEdit ? false : todayPosted) || submitting || text.trim().length === 0;

  // 編集モードで既存の画像を初期表示
  useEffect(() => {
    if (isEdit && diary?.image_url) {
      setImagePreview(diary.image_url);
    }
  }, [isEdit, diary?.image_url]);

  // 会員ランクに応じたXP計算
  const getExpectedXp = () => {
    if (!profile) return 5000;
    const baseXp = 5000;
    const multiplier = profile.rank === 'free' ? 1 : 1.5;
    return Math.round(baseXp * multiplier);
  };

  // 画像選択ハンドラー
  const handleImageSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    
    // ファイルサイズチェック（5MB以下）
    if (file.size > 5 * 1024 * 1024) {
      toast.error(t('diary.imageTooLarge'));
      return;
    }
    
    setImageUploading(true);
    try {
      // 画像を圧縮
      const compressedBlob = await compressDiaryImage(file);
      const compressedFile = new File([compressedBlob], file.name, { type: 'image/webp' });
      
      setSelectedImage(compressedFile);
      setHasImageChanged(true);
      
      // プレビュー用のURLを生成
      const previewUrl = URL.createObjectURL(compressedBlob);
      setImagePreview(previewUrl);
      
      toast.success(t('diary.imageCompressed'));
    } catch (error) {
      console.error('画像圧縮エラー:', error);
      toast.error(t('diary.imageProcessFailed'));
    } finally {
      setImageUploading(false);
    }
  };

  // 画像削除ハンドラー
  const handleImageRemove = () => {
    setSelectedImage(null);
    setHasImageChanged(true);
    if (imagePreview && !imagePreview.startsWith('http')) {
      // Blob URLの場合のみrevokeする（既存画像URLは除く）
      URL.revokeObjectURL(imagePreview);
    }
    setImagePreview(null);
  };

  const handleSubmit = async () => {
    const content = text.trim();
    
    // バリデーション
    if (!content) {
      return toast.error(t('diary.minLenError', { min: MIN_LEN }));
    }
    
    if (content.length < MIN_LEN) {
      return toast.error(t('diary.minLenError', { min: MIN_LEN }));
    }
    
    if (content.length > MAX_LEN) {
      return toast.error(t('diary.maxLenError', { max: MAX_LEN }));
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        let finalImageUrl = diary.image_url;
        
        // 画像が変更された場合の処理
        if (hasImageChanged) {
          if (selectedImage) {
            // 新しい画像をアップロード
            try {
              finalImageUrl = await uploadDiaryImage(selectedImage, profile!.id, diary.id);
            } catch (uploadError) {
              console.error('画像アップロードエラー:', uploadError);
              toast.error(t('diary.imageUploadFailed'));
              setSubmitting(false);
              return;
            }
          } else {
            // 画像が削除された場合
            finalImageUrl = undefined;
          }
        }
        
        await update(diary.id, content, finalImageUrl);
        toast.success(t('diary.updatedSuccess'));
        onClose?.();
      } else {
        // 最初に日記を作成（画像なし）
        const result = await add(content);
        
        // 日記作成後に画像をアップロード
        if (selectedImage) {
          try {
            // 実際の日記IDを使用してアップロード
            const imageUrl = await uploadDiaryImage(selectedImage, profile!.id, result.diaryId);
            
            // 日記レコードに画像URLを追加
            await update(result.diaryId, content, imageUrl);
            
          } catch (uploadError) {
            console.error('画像アップロードエラー:', uploadError);
            toast.error(t('diary.imageUploadFailedPosted'));
          }
        }
        
        setText('');
        setSelectedImage(null);
        if (imagePreview) {
          URL.revokeObjectURL(imagePreview);
        }
        setImagePreview(null);
        
        // 詳細なフィードバック表示
        if (result.levelUp) {
          toast.success(
            t('diary.levelUp', { level: result.level }),
            {
              title: '🎉 LEVEL UP!',
              duration: 5000,
            }
          );
        }
        
        // XP獲得とミッション進捗の通知
        const missionText = result.missionsUpdated > 0 
          ? t('diary.missionProgress', { count: result.missionsUpdated }) 
          : '';
        
        toast.success(
          t('diary.xpGained', { xp: result.xpGained.toLocaleString(), mission: missionText }),
          {
            title: t('diary.postedTitle'),
            duration: 4000,
          }
        );
      }
    } catch (e: any) {
      toast.error(handleApiError(e, isEdit ? t('diary.editorTitleEdit') : t('diary.editorTitleNew')), {
        title: t('diary.errorTitle'),
        actions: [
          {
            label: t('diary.retry'),
            onClick: () => handleSubmit(),
            style: 'primary',
          },
        ],
        persistent: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mb-4 p-4 bg-slate-800 rounded-lg">
      <h4 className="font-bold mb-2">{isEdit ? t('diary.editorTitleEdit') : t('diary.editorTitleNew')}</h4>
      {isEdit ? null : profile?.rank === 'free' ? (
        <div className="text-center py-6 space-y-3">
          <div className="text-4xl mb-2">📝</div>
          <p className="text-sm text-gray-400">{t('diary.freePlanNote')}</p>
          <p className="text-xs text-gray-500">{t('diary.standardRequiredNote')}</p>
          <button 
            className="btn btn-sm btn-primary mt-2"
            onClick={() => window.location.hash = '#account'}
          >
            {t('diary.changePlan')}
          </button>
        </div>
      ) : todayPosted ? (
        <p className="text-sm text-emerald-400">{t('diary.alreadyPosted')}</p>
      ) : (
        <>
          <textarea
            className="w-full mb-2 p-3 bg-slate-700 text-white border border-slate-600 rounded-lg focus:outline-none focus:border-blue-500"
            maxLength={MAX_LEN}
            rows={4}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={t('diary.contentPlaceholder')}
          />
          
            {/* 画像添付セクション */}
            {profile?.rank === 'premium' || profile?.rank === 'platinum' || profile?.rank === 'black' ? (
            <div className="mb-2 p-3 bg-slate-700 rounded-lg border-2 border-dashed border-slate-600">
              {imagePreview ? (
                <div className="space-y-2">
                  <div className="relative">
                    <img 
                      src={imagePreview} 
                      alt={t('diary.previewAlt')} 
                      className="w-full max-w-sm mx-auto rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleImageRemove}
                      className="absolute top-2 right-2 btn btn-xs btn-error"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="text-xs text-gray-500 text-center">{t('diary.replaceImageHint')}</p>
                </div>
              ) : (
                <div className="text-center">
                  <div className="text-2xl mb-2">📸</div>
                  <p className="text-sm text-gray-400 mb-2">{t('diary.attachImageLabel')}</p>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageSelect}
                    className="hidden"
                    id="diary-image-input"
                    disabled={imageUploading}
                  />
                  <button
                    type="button"
                    onClick={() => document.getElementById('diary-image-input')?.click()}
                    className="btn btn-xs btn-primary"
                    disabled={imageUploading}
                  >
                    {imageUploading ? t('diary.processing') : t('diary.selectImage')}
                  </button>
                  <p className="text-xs text-gray-500 mt-1">{t('diary.imageLimitHint')}</p>
                </div>
              )}
            </div>
          ) : profile?.rank === 'standard' ? (
            <div className="mb-2 p-3 bg-slate-700/50 rounded-lg border border-slate-600">
              <div className="text-center">
                <div className="text-xl mb-2 opacity-50">📸</div>
                <p className="text-sm text-gray-400 mb-1">{t('diary.standardNoImage')}</p>
                <p className="text-xs text-gray-500">{t('diary.premiumImageNote')}</p>
              </div>
            </div>
          ) : null}
          
          <div className="flex justify-between items-center mb-2 text-xs text-gray-400">
            <span className={`${text.length > MAX_LEN * 0.9 ? 'text-yellow-400' : ''}`}>
              {text.length}/{MAX_LEN}
            </span>
            {!isEdit && (
              <span className="text-emerald-400">
                {t('diary.expectedXp', { xp: getExpectedXp().toLocaleString() })}
                {profile?.rank && isPremiumTier(profile.rank) && (
                  <span className="ml-1 text-xs text-yellow-400">
                    {t('diary.xpBoostNote', { rank: getMembershipLabel(profile.rank, membershipLocale) })}
                  </span>
                )}
              </span>
            )}
          </div>
          <button 
            className="btn btn-sm btn-primary w-full" 
            disabled={disabled} 
            onClick={handleSubmit}
          >
            {submitting ? t('diary.processing') : isEdit ? t('diary.update') : t('diary.submit')}
          </button>
        </>
      )}
    </div>
  );
};

export default DiaryEditor; 