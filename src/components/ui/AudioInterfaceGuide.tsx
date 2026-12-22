import React from 'react';
import type { AudioInterfaceCopy } from '@/components/landing/landingLinks';

interface AudioInterfaceGuideProps {
  guide: AudioInterfaceCopy;
}

export const AudioInterfaceGuide: React.FC<AudioInterfaceGuideProps> = ({ guide }) => (
  <details className="mt-3 space-y-2">
    <summary className="cursor-pointer font-semibold">{guide.title}</summary>
    <p>{guide.intro}</p>
    <p>{guide.setup}</p>
    <a href={guide.url} target="_blank" rel="noopener noreferrer" className="inline-block underline underline-offset-4">
      {guide.label}
    </a>
  </details>
);
