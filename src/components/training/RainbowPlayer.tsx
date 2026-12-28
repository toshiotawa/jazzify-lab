import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { TrainingGroup } from '@/game/fingeringRainbow/rules';

interface RainbowPlayerProps {
  readonly group: TrainingGroup;
  readonly mode: 'practice' | 'challenge';
  readonly onResult: (score: number) => void;
  readonly onClose: () => void;
}

const shareResult = (text: string): void => {
  const url = 'https://jazzify.jp/games/rainbow/';
  const query = new URLSearchParams({ text: text.replace(url, '').trim(), url });
  window.open(`https://twitter.com/intent/tweet?${query.toString()}`, '_blank', 'noopener,noreferrer');
};

export default function RainbowPlayer({ group, mode, onResult, onClose }: RainbowPlayerProps): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const params = new URLSearchParams({ mode, group, seconds: '60' });

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    return () => modal?.close();
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent<unknown>): void => {
      if (event.origin !== window.location.origin || !frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object' || !('type' in data)) return;
      if (data.type === 'rainbow:close') {
        onClose();
      } else if (data.type === 'rainbow:share' && 'text' in data && typeof data.text === 'string') {
        shareResult(data.text);
      } else if (
        data.type === 'rainbow:result' && mode === 'challenge' &&
        'mode' in data && data.mode === mode &&
        'score' in data && typeof data.score === 'number' && Number.isSafeInteger(data.score) && data.score >= 0
      ) {
        onResult(data.score);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [mode, onClose, onResult]);

  return createPortal(
    <dialog
      ref={dialog}
      aria-label="Fingering Rainbow"
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none border-0 bg-slate-950 p-0"
      onCancel={onClose}
    >
      <iframe
        ref={frame}
        className="block h-full w-full border-0"
        title="Fingering Rainbow"
        src={`/games/rainbow/?${params.toString()}`}
      />
    </dialog>,
    document.body,
  );
}
