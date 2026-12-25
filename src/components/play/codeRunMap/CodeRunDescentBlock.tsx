import React, { useMemo } from 'react';
import { LANE_X } from '@/components/survival/descent/descentLayout';
import StairConnector from '@/components/survival/descent/parts/StairConnector';
import StageNode, { type StageNodeState } from '@/components/survival/descent/parts/StageNode';
import CodeRunIslandPlatform from '@/components/play/codeRunMap/parts/CodeRunIslandPlatform';
import CodeRunWorldSign from '@/components/play/codeRunMap/parts/CodeRunWorldSign';
import { getCodeRunMapTheme } from '@/utils/codeRunMapTheme';
import type { PlayBlockLayout } from '@/components/play/defenseDescent/playDescentLayout';
import { resolveLocalizedRecordField, type AppLocale } from '@/i18n/locales';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';

interface CodeRunDescentBlockProps {
  layout: PlayBlockLayout;
  scale: number;
  selectedNodeId: string | null;
  clearedNodeIds: ReadonlySet<string>;
  unlockedNodeIds: ReadonlySet<string>;
  onSelectNode: (nodeId: string) => void;
  dim: boolean;
  isEnglishCopy: boolean;
  frontierNodeId: string | null;
}

export const CodeRunDescentBlock: React.FC<CodeRunDescentBlockProps> = ({
  layout,
  scale,
  selectedNodeId,
  clearedNodeIds,
  unlockedNodeIds,
  onSelectNode,
  dim,
  isEnglishCopy,
  frontierNodeId,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale: AppLocale = isEnglishCopy
    ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale)
    : 'ja';
  const theme = getCodeRunMapTheme(layout.blockIndex);

  const connectors = useMemo(() => {
    const pairs: Array<{ from: { x: number; y: number }; to: { x: number; y: number }; highlighted: boolean }> = [];
    for (let i = 0; i < layout.nodes.length - 1; i += 1) {
      const a = layout.nodes[i];
      const b = layout.nodes[i + 1];
      const highlighted = clearedNodeIds.has(a.nodeId)
        && !clearedNodeIds.has(b.nodeId)
        && unlockedNodeIds.has(b.nodeId);
      pairs.push({
        from: { x: a.x, y: a.y },
        to: { x: b.x, y: b.y },
        highlighted,
      });
    }
    return pairs;
  }, [layout.nodes, clearedNodeIds, unlockedNodeIds]);

  const worldLabel = `WORLD ${layout.blockIndex + 1}`;
  const blockLabel = resolveLocalizedRecordField(
    { label: layout.label, label_en: layout.labelEn, i18n: layout.i18n },
    'label',
    audienceLocale,
  );

  const headerXPx = LANE_X.C * scale;
  const headerYPx = layout.headerY * scale;

  return (
    <div aria-label={`block-${blockLabel}`}>
      {connectors.map((c, i) => (
        <StairConnector
          key={`connector-${layout.blockKey}-${i}`}
          from={{ x: c.from.x, y: c.from.y }}
          to={{ x: c.to.x, y: c.to.y }}
          scale={scale}
          dim={dim}
          highlighted={!dim && c.highlighted}
          hueDeg={theme.connectorHueDeg}
          mainStroke="rgba(200,210,230,0.7)"
          innerStroke="rgba(180,190,210,0.55)"
          glowColor="rgba(160,170,200,0.25)"
          highlightedMainStroke="rgba(255,210,80,1)"
          highlightedInnerStroke="rgba(255,248,210,0.95)"
          highlightedGlowColor="rgba(255,200,60,0.85)"
        />
      ))}

      <CodeRunWorldSign
        worldLabel={worldLabel}
        blockLabel={blockLabel}
        xPx={headerXPx}
        yPx={headerYPx}
        scale={scale}
        dim={dim}
        theme={theme}
      />

      {layout.nodes.map((nodePos) => (
        <CodeRunIslandPlatform
          key={`island-${nodePos.nodeId}`}
          type={nodePos.landingType}
          xPx={nodePos.x * scale}
          yPx={nodePos.y * scale}
          scale={scale}
          dim={dim}
        />
      ))}

      {layout.nodes.map((nodePos) => {
        const cleared = clearedNodeIds.has(nodePos.nodeId);
        const nodeUnlocked = unlockedNodeIds.has(nodePos.nodeId);
        const nodeState: StageNodeState = !nodeUnlocked
          ? 'locked'
          : cleared
            ? 'cleared'
            : 'unlocked';
        const isFrontierNode = !dim
          && nodePos.nodeId === frontierNodeId
          && nodeUnlocked
          && !cleared;
        return (
          <StageNode
            key={`node-${nodePos.nodeId}`}
            stageNumber={0}
            displayLabel={nodePos.displayLabel}
            xPx={nodePos.x * scale}
            yPx={nodePos.y * scale}
            scale={scale}
            state={nodeState}
            selected={selectedNodeId === nodePos.nodeId && !dim}
            onSelect={() => { /* onActivate handles selection */ }}
            onActivate={() => onSelectNode(nodePos.nodeId)}
            dim={dim}
            isFrontier={isFrontierNode}
          />
        );
      })}
    </div>
  );
};

export const CodeRunBlockDimVeil: React.FC<{
  layout: PlayBlockLayout;
  scale: number;
  widthPx: number;
}> = ({ layout, scale, widthPx }) => {
  const heightPx = (layout.endY - layout.startY) * scale;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute"
      style={{
        left: 0,
        top: layout.startY * scale,
        width: widthPx,
        height: heightPx,
        background:
          'linear-gradient(to bottom, rgba(4,4,10,0.55) 0%, rgba(2,2,8,0.85) 45%, rgba(0,0,4,0.95) 100%)',
        backdropFilter: 'blur(1px)',
        zIndex: 40,
      }}
    />
  );
};

export default CodeRunDescentBlock;
