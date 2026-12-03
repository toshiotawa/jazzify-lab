import React from 'react';
import { linkifyHttps } from '@/utils/linkifyHttps';

interface LinkedTextProps {
  text: string;
  className?: string;
}

export const LinkedText: React.FC<LinkedTextProps> = ({ text, className }) => {
  const segments = linkifyHttps(text);
  const hasLink = segments.some((segment) => segment.kind === 'link');
  if (!hasLink) {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={className}>
      {segments.map((segment, index) =>
        segment.kind === 'link' ? (
          <a
            key={`${segment.href}-${index}`}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-sky-300"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {segment.text}
          </a>
        ) : (
          <span key={`text-${index}`}>{segment.text}</span>
        ),
      )}
    </span>
  );
};
