import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { BalloonConfig, BalloonPreset } from '@/platform/balloonLongTone';

interface BalloonPlayerProps {
  readonly config: BalloonConfig;
  readonly category?: BalloonPreset['category'];
  readonly instrument?: string;
  readonly mode: 'practice' | 'challenge';
  readonly onResult: (score: number) => void;
  readonly onClose: () => void;
}

const shareResult = (text: string): void => {
  const url = 'https://jazzify.jp/games/balloon/';
  const query = new URLSearchParams({ text: text.replace(url, '').trim(), url });
  window.open(`https://twitter.com/intent/tweet?${query.toString()}`, '_blank', 'noopener,noreferrer');
};

export default function BalloonPlayer({ config, mode, category, instrument, onResult, onClose }: BalloonPlayerProps): React.ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const params = new URLSearchParams({
    mode,
    notes: config.notes.join(','),
    order: config.order,
    seconds: String(config.seconds),
    octaves: config.octaves ? '1' : '0',
    transpose: String(config.transpose),
  });
  if (category) {
    params.set('category', category);
    if (instrument) params.set('instrument', instrument);
  }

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
      if (data.type === 'balloon:close') {
        onClose();
      } else if (data.type === 'balloon:share' && 'text' in data && typeof data.text === 'string') {
        shareResult(data.text);
      } else if (
        data.type === 'balloon:result' && mode === 'challenge' &&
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
      aria-label="Balloon Long Tone"
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none border-0 bg-slate-950 p-0"
      onCancel={onClose}
    >
      <iframe
        ref={frame}
        className="block h-full w-full border-0"
        title="Balloon Long Tone"
        allow="microphone"
        src={`/games/balloon/?${params.toString()}`}
      />
    </dialog>,
    document.body,
  );
}
