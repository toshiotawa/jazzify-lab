import React, { useRef, useState } from 'react';

// Add up to three files such as "01 Major 7th.mp3". No files means no preview UI or requests.
const files = import.meta.glob<string>('./previews/*.{mp3,m4a,wav}', { eager: true, import: 'default', query: '?url' });
const previews = Object.keys(files).sort().slice(0, 3).map((path) => ({
  title: path.replace(/^.*\/\d*\s*/, '').replace(/\.[^.]+$/, ''),
  src: files[path],
}));

interface PreviewLabels {
  listen: string;
  play: string;
  stop: string;
  error: string;
}

export const LickPreviews: React.FC<{ labels: PreviewLabels }> = ({ labels }) => {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  if (!previews.length) return null;

  const toggle = (src: string) => {
    const player = audio.current;
    if (!player) return;
    setFailed(false);
    if (playing === src) {
      player.pause();
      setPlaying(null);
      return;
    }
    player.src = src;
    setPlaying(src);
    void player.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setPlaying(null);
      setFailed(true);
    });
  };

  return (
    <section aria-label={labels.listen} className="border-t border-white/15 py-3">
      <audio ref={audio} preload="none" onEnded={() => setPlaying(null)} />
      <div className="flex flex-wrap gap-x-6">
        {previews.map(({ title, src }) => (
          <button key={src} type="button" onClick={() => toggle(src)} className="flex min-h-11 items-center gap-2 text-sm"
            aria-label={`${playing === src ? labels.stop : labels.play} ${title}`}>
            <span aria-hidden="true" className="grid h-8 w-8 place-items-center rounded-full bg-[#18333e] text-[#60d5c1]">
              {playing === src ? '■' : '▶'}
            </span>
            {title}
          </button>
        ))}
      </div>
      {failed && <p role="alert">{labels.error}</p>}
    </section>
  );
};
