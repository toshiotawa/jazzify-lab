import { useEffect, useState } from 'react';
import { getWindow } from '@/platform';

/** 縦向きのスマホと、横向きで高さが足りないスマホの両方をマップ専用レイアウトにする。 */
export const QUEST_PHONE_LAYOUT_QUERY = '(max-width: 767px), (max-height: 500px)';

export const matchesQuestPhoneLayout = (): boolean => {
  try {
    return getWindow().matchMedia(QUEST_PHONE_LAYOUT_QUERY).matches;
  } catch {
    return false;
  }
};

export const useQuestPhoneLayout = (): boolean => {
  const [phoneLayout, setPhoneLayout] = useState(matchesQuestPhoneLayout);

  useEffect(() => {
    const media = getWindow().matchMedia(QUEST_PHONE_LAYOUT_QUERY);
    const update = (): void => {
      setPhoneLayout(media.matches);
    };
    update();
    try {
      media.addEventListener('change', update);
      return () => media.removeEventListener('change', update);
    } catch {
      media.addListener(update);
      return () => media.removeListener(update);
    }
  }, []);

  return phoneLayout;
};
