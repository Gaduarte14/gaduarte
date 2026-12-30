import React, { useEffect, useState } from 'react';
import { resolveTargetLineEndpoints } from '../utils/damageTargeting.ts';
import {
  computeTargetLineMotionFrame,
  shouldRenderHealTravelLine,
} from '../utils/healTargeting.ts';
import type { ActiveDamageTargetLine, ActiveHealTargetLine, MapToken } from '../types/vtt.ts';

interface TargetEffectsOverlayProps {
  sceneId: string;
  tokens: MapToken[];
  gridSize: number;
  mapWidthPx: number;
  mapHeightPx: number;
  activeDamageLines: ActiveDamageTargetLine[];
  activeHealLines: ActiveHealTargetLine[];
}

export const HEAL_CROSS_IMAGE_SRC = '/assets/aistudio/image_e0bbcad1.png';

const SPARKLE_SEEDS = [
  { angleDeg: 18, phaseOffset: 0.0, speed: 0.55, size: 3.1 },
  { angleDeg: 64, phaseOffset: 0.17, speed: 0.68, size: 2.4 },
  { angleDeg: 112, phaseOffset: 0.31, speed: 0.6, size: 3.4 },
  { angleDeg: 158, phaseOffset: 0.48, speed: 0.72, size: 2.3 },
  { angleDeg: 205, phaseOffset: 0.63, speed: 0.58, size: 3.0 },
  { angleDeg: 252, phaseOffset: 0.76, speed: 0.66, size: 2.6 },
  { angleDeg: 298, phaseOffset: 0.88, speed: 0.62, size: 3.2 },
  { angleDeg: 338, phaseOffset: 0.41, speed: 0.75, size: 2.2 },
];

const AURA_PLUS_SEEDS = [
  { angleDeg: 25, phaseOffset: 0.0, scale: 1.0 },
  { angleDeg: 85, phaseOffset: 0.19, scale: 0.78 },
  { angleDeg: 145, phaseOffset: 0.38, scale: 0.92 },
  { angleDeg: 208, phaseOffset: 0.56, scale: 0.84 },
  { angleDeg: 268, phaseOffset: 0.74, scale: 1.05 },
  { angleDeg: 326, phaseOffset: 0.9, scale: 0.74 },
];

function getTokenCenterAndRadius(token: MapToken, gridSize: number) {
  const tw = token.larguraQuadrados > 0 ? token.larguraQuadrados : 1;
  const th = token.alturaQuadrados > 0 ? token.alturaQuadrados : 1;
  const cx = (token.x + tw / 2) * gridSize;
  const cy = (token.y + th / 2) * gridSize;
  const radius = Math.max(tw, th) * gridSize * 0.5;
  return { cx, cy, radius };
}

/**
 * Camada SVG animada por requestAnimationFrame (ativa apenas quando há linha de dano ou cura na cena).
 * - Corrige definitivamente a animação da linha pontilhada de Dano (tecla "T") sem depender de <mask> CSS.
 * - Renderiza a linha de cruzes verdes viajando do curandeiro ao alvo (tecla "R", quando alvos distintos).
 * - Renderiza a aura mágica giratória de cura vista de cima ao redor do token alvo (tecla "R", inclusive autocura).
 */
export const TargetEffectsOverlay: React.FC<TargetEffectsOverlayProps> = ({
  sceneId,
  tokens,
  gridSize,
  mapWidthPx,
  mapHeightPx,
  activeDamageLines,
  activeHealLines,
}) => {
  const sceneDamageLines = activeDamageLines.filter((l) => l.sceneId === sceneId);
  const sceneHealLines = activeHealLines.filter((l) => l.sceneId === sceneId);
  const hasAnyEffect = sceneDamageLines.length > 0 || sceneHealLines.length > 0;

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!hasAnyEffect) return;
    let rafId = 0;
    const tick = () => {
      setNowMs(Date.now());
      rafId = window.requestAnimationFrame(tick);
    };
    setNowMs(Date.now());
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [hasAnyEffect]);

  if (!hasAnyEffect) {
    return (
      <svg
        data-testid="damage-target-lines-svg"
        viewBox={`0 0 ${mapWidthPx} ${mapHeightPx}`}
        className="absolute inset-0 w-full h-full pointer-events-none z-[35]"
      />
    );
  }

  return (
    <svg
      data-testid="damage-target-lines-svg"
      viewBox={`0 0 ${mapWidthPx} ${mapHeightPx}`}
      className="absolute inset-0 w-full h-full pointer-events-none z-[35]"
    >
      <defs>
        <filter id="rp-heal-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="4.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="rp-dmg-glow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="3.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <radialGradient id="rp-heal-vortex-floor" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#DCFFE4" stopOpacity="0.62" />
          <stop offset="34%" stopColor="#4ADE80" stopOpacity="0.48" />
          <stop offset="68%" stopColor="#16A34A" stopOpacity="0.28" />
          <stop offset="88%" stopColor="#22C55E" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="rp-heal-core-beam" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#F0FFF4" stopOpacity="0.92" />
          <stop offset="45%" stopColor="#86EFAC" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#22C55E" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* ================================================================= */}
      {/* 1. ANIMATED TARGETED DAMAGE LINES ("T")                           */}
      {/* ================================================================= */}
      {sceneDamageLines.map((line) => {
        const endpoints = resolveTargetLineEndpoints(
          tokens,
          line.attackerTokenId,
          line.targetTokenId,
          gridSize
        );
        if (!endpoints) return null;
        const { x1, y1, x2, y2 } = endpoints;
        const dx = x2 - x1;
        const dy = y2 - y1;
        const dist = Math.hypot(dx, dy);
        if (dist < 2) return null;

        const elapsed = Math.max(0, nowMs - (line.createdAt || nowMs));
        const frame = computeTargetLineMotionFrame(elapsed, 4200);
        const tipX = x1 + dx * frame.travelProgress;
        const tipY = y1 + dy * frame.travelProgress;
        const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        const lineColor = line.color || '#C43E37';
        const targetTok = tokens.find((t) => t.id === line.targetTokenId);
        const targetRadius =
          Math.max(targetTok?.larguraQuadrados || 1, targetTok?.alturaQuadrados || 1) *
          gridSize *
          0.54;

        // Continuous forward march of dots/dashes along the extending segment
        const dashOffset = -(frame.marchPx % 30);

        return (
          <g
            key={line.id}
            data-testid={`damage-target-line-${line.id}`}
            data-anim-phase={frame.phase}
            data-anim-progress={frame.travelProgress.toFixed(3)}
            data-tip-x={tipX.toFixed(1)}
            data-tip-y={tipY.toFixed(1)}
          >
            {frame.opacity > 0.01 && frame.travelProgress > 0.01 && (
              <g opacity={frame.opacity}>
                {/* Soft crimson outer energy trail */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={tipX}
                  y2={tipY}
                  stroke={lineColor}
                  strokeWidth={10}
                  strokeOpacity={0.28}
                  strokeLinecap="round"
                  filter="url(#rp-dmg-glow)"
                />
                {/* Dark backing stroke so dots stay crisp on light or dark maps */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={tipX}
                  y2={tipY}
                  stroke="#100F0D"
                  strokeWidth={9.5}
                  strokeOpacity={0.82}
                  strokeLinecap="round"
                  strokeDasharray="3 13"
                  strokeDashoffset={dashOffset}
                />
                {/* Gold dotted outer stream */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={tipX}
                  y2={tipY}
                  stroke="#F3DC92"
                  strokeWidth={5.6}
                  strokeLinecap="round"
                  strokeDasharray="3 13"
                  strokeDashoffset={dashOffset}
                />
                {/* Crimson inner marching dashed core */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={tipX}
                  y2={tipY}
                  stroke="#E04F45"
                  strokeWidth={3.6}
                  strokeOpacity={0.96}
                  strokeLinecap="round"
                  strokeDasharray="8 8"
                  strokeDashoffset={dashOffset}
                />

                {/* Leading traveling energy arrowhead at the tip */}
                <g
                  transform={`translate(${tipX}, ${tipY}) rotate(${angleDeg})`}
                  filter="url(#rp-dmg-glow)"
                >
                  <circle cx={0} cy={0} r={9} fill="#E04F45" fillOpacity={0.55} />
                  <polygon
                    points="12,0 -5,-7 -2,0 -5,7"
                    fill="#F3DC92"
                    stroke="#843F3A"
                    strokeWidth={1.3}
                  />
                </g>
              </g>
            )}

            {/* Pulsing target reticle ring that flares on arrival */}
            <circle
              cx={x2}
              cy={y2}
              r={targetRadius * (0.94 + frame.ringPulse * 0.14)}
              fill="none"
              stroke={lineColor}
              strokeWidth={3 + frame.ringPulse * 1.4}
              strokeOpacity={0.22 + frame.ringPulse * 0.78}
              strokeDasharray="8 5"
              strokeDashoffset={-(elapsed * 0.03) % 26}
            />
          </g>
        );
      })}

      {/* ================================================================= */}
      {/* 2. HEALING TRAVELING GREEN CROSSES + TOP-DOWN SWIRLING AURA ("R") */}
      {/* ================================================================= */}
      {sceneHealLines.map((healLine) => {
        const targetTok = tokens.find((t) => t.id === healLine.targetTokenId);
        if (!targetTok) return null;

        const { cx: tx, cy: ty, radius: targetTokenR } = getTokenCenterAndRadius(
          targetTok,
          gridSize
        );
        const elapsed = Math.max(0, nowMs - (healLine.createdAt || nowMs));
        const frame = computeTargetLineMotionFrame(elapsed, 4200);

        // Top-down swirling healing aura parameters (stays active the entire time R is open)
        const auraOuterR = Math.max(targetTokenR * 1.55, gridSize * 0.82);
        const auraMidR = auraOuterR * 0.76;
        const auraInnerR = auraOuterR * 0.44;
        const spinSlow = (elapsed * 0.075) % 360;
        const spinFast = -(elapsed * 0.13) % 360;
        const breathe = 0.94 + 0.08 * Math.sin(elapsed * 0.0055);

        // Optional traveling green cross line when healing ANOTHER token (never for self-heal)
        const showTravelLine = shouldRenderHealTravelLine(
          healLine.healerTokenId,
          healLine.targetTokenId
        );
        const endpoints = showTravelLine
          ? resolveTargetLineEndpoints(
              tokens,
              healLine.healerTokenId as string,
              healLine.targetTokenId,
              gridSize
            )
          : null;

        let travelLineEl: React.ReactNode = null;
        if (endpoints) {
          const { x1, y1, x2, y2 } = endpoints;
          const dx = x2 - x1;
          const dy = y2 - y1;
          const dist = Math.hypot(dx, dy);
          if (dist >= 4) {
            const ux = dx / dist;
            const uy = dy / dist;
            const revealedDist = dist * frame.travelProgress;
            const tipX = x1 + ux * revealedDist;
            const tipY = y1 + uy * revealedDist;

            // Compute marching green cross sprite positions from origin -> tip
            const spacing = 36;
            const marchOffset = (elapsed * 0.075) % spacing;
            const crossPoints: Array<{ x: number; y: number; scale: number; alpha: number }> = [];
            if (frame.opacity > 0.02 && revealedDist > 12) {
              for (let d = marchOffset + 12; d < revealedDist - 12; d += spacing) {
                const ratio = d / dist;
                const pulse = 0.88 + 0.16 * Math.sin(elapsed * 0.01 + d * 0.08);
                crossPoints.push({
                  x: x1 + ux * d,
                  y: y1 + uy * d,
                  scale: pulse,
                  alpha: Math.min(1, 0.55 + ratio * 0.45),
                });
              }
            }

            travelLineEl = (
              <g
                data-testid={`heal-target-line-${healLine.id}`}
                data-anim-phase={frame.phase}
                data-anim-progress={frame.travelProgress.toFixed(3)}
                data-tip-x={tipX.toFixed(1)}
                data-tip-y={tipY.toFixed(1)}
              >
                {frame.opacity > 0.01 && frame.travelProgress > 0.01 && (
                  <g opacity={frame.opacity}>
                    {/* Soft luminous emerald trail behind the green crosses */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={tipX}
                      y2={tipY}
                      stroke="#22C55E"
                      strokeWidth={9}
                      strokeOpacity={0.26}
                      strokeLinecap="round"
                      filter="url(#rp-heal-glow)"
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={tipX}
                      y2={tipY}
                      stroke="#86EFAC"
                      strokeWidth={2.6}
                      strokeOpacity={0.72}
                      strokeLinecap="round"
                      strokeDasharray="6 10"
                      strokeDashoffset={-(frame.marchPx % 32)}
                    />

                    {/* Marching green cross icons along the path */}
                    {crossPoints.map((pt, idx) => {
                      const sz = 21 * pt.scale;
                      return (
                        <image
                          key={`hc-${idx}`}
                          href={HEAL_CROSS_IMAGE_SRC}
                          x={pt.x - sz / 2}
                          y={pt.y - sz / 2}
                          width={sz}
                          height={sz}
                          opacity={pt.alpha}
                          style={{ filter: 'drop-shadow(0 0 5px rgba(74, 222, 128, 0.85))' }}
                        />
                      );
                    })}

                    {/* Leading larger glowing green cross at the front tip */}
                    <image
                      href={HEAL_CROSS_IMAGE_SRC}
                      x={tipX - 15}
                      y={tipY - 15}
                      width={30}
                      height={30}
                      style={{ filter: 'drop-shadow(0 0 9px rgba(134, 239, 172, 0.98))' }}
                    />
                  </g>
                )}
              </g>
            );
          }
        }

        return (
          <g key={healLine.id} data-testid={`heal-target-effect-${healLine.id}`}>
            {travelLineEl}

            {/* Top-down swirling magical healing aura around the target token (visão de cima) */}
            <g
              data-testid={`heal-target-aura-${healLine.targetTokenId}`}
              data-spin-angle={spinSlow.toFixed(1)}
              transform={`translate(${tx}, ${ty})`}
            >
              {/* 1. Soft emerald ground glow pool */}
              <circle
                cx={0}
                cy={0}
                r={auraOuterR * 1.18 * breathe}
                fill="url(#rp-heal-vortex-floor)"
              />

              {/* 2. Outer counter-clockwise swirling energy arcs */}
              <g transform={`rotate(${spinSlow})`} filter="url(#rp-heal-glow)">
                <circle
                  cx={0}
                  cy={0}
                  r={auraOuterR * 0.94}
                  fill="none"
                  stroke="#4ADE80"
                  strokeWidth={4.5}
                  strokeOpacity={0.78}
                  strokeDasharray={`${auraOuterR * 1.25} ${auraOuterR * 0.62} ${auraOuterR * 0.85} ${auraOuterR * 0.52}`}
                  strokeLinecap="round"
                />
                <circle
                  cx={0}
                  cy={0}
                  r={auraOuterR * 0.82}
                  fill="none"
                  stroke="#BBF7D0"
                  strokeWidth={2.5}
                  strokeOpacity={0.7}
                  strokeDasharray={`${auraOuterR * 0.72} ${auraOuterR * 0.95}`}
                  strokeLinecap="round"
                />
              </g>

              {/* 3. Inner clockwise vortex swirl ring (inspired by the green vortex floor in the reference video) */}
              <g transform={`rotate(${spinFast})`} filter="url(#rp-heal-glow)">
                <circle
                  cx={0}
                  cy={0}
                  r={auraMidR}
                  fill="none"
                  stroke="#22C55E"
                  strokeWidth={5.2}
                  strokeOpacity={0.68}
                  strokeDasharray={`${auraMidR * 1.4} ${auraMidR * 0.7} ${auraMidR * 0.9} ${auraMidR * 0.55}`}
                  strokeLinecap="round"
                />
                <circle
                  cx={0}
                  cy={0}
                  r={auraMidR * 0.84}
                  fill="none"
                  stroke="#DCFCE7"
                  strokeWidth={2.2}
                  strokeOpacity={0.82}
                  strokeDasharray={`${auraMidR * 0.6} ${auraMidR * 0.85}`}
                  strokeLinecap="round"
                />
              </g>

              {/* 4. Top-down central vertical light beam core halo */}
              <circle
                cx={0}
                cy={0}
                r={auraInnerR * breathe}
                fill="url(#rp-heal-core-beam)"
                opacity={0.72}
              />

              {/* 5. Sparkling emerald dots drifting outward from the vortex */}
              {SPARKLE_SEEDS.map((sp, idx) => {
                const life = ((elapsed * 0.00055 * sp.speed) + sp.phaseOffset) % 1;
                const rad = auraInnerR * 0.55 + life * (auraOuterR * 0.72);
                const theta = ((sp.angleDeg + elapsed * 0.045 * sp.speed) * Math.PI) / 180;
                const sx = Math.cos(theta) * rad;
                const sy = Math.sin(theta) * rad;
                const op = Math.sin(life * Math.PI) * 0.95;
                return (
                  <circle
                    key={`sp-${idx}`}
                    cx={sx}
                    cy={sy}
                    r={sp.size * (0.65 + 0.5 * (1 - life))}
                    fill="#DCFCE7"
                    opacity={op}
                    filter="url(#rp-heal-glow)"
                  />
                );
              })}

              {/* 6. Luminous rising green "+" crosses orbiting around the token (matching the video's glowing crosses) */}
              {AURA_PLUS_SEEDS.map((pl, idx) => {
                const life = ((elapsed * 0.00048) + pl.phaseOffset) % 1;
                const orbitR = targetTokenR * 0.78 + life * (auraOuterR * 0.56);
                const theta = ((pl.angleDeg + elapsed * 0.036) * Math.PI) / 180;
                const px = Math.cos(theta) * orbitR;
                const py = Math.sin(theta) * orbitR - life * 10;
                const alpha = Math.sin(life * Math.PI);
                const arm = (8.2 + life * 4.2) * pl.scale;
                const thick = arm * 0.42;
                return (
                  <g
                    key={`ap-${idx}`}
                    transform={`translate(${px}, ${py})`}
                    opacity={alpha * 0.98}
                    filter="url(#rp-heal-glow)"
                  >
                    <rect
                      x={-thick / 2}
                      y={-arm}
                      width={thick}
                      height={arm * 2}
                      rx={1.4}
                      fill="#BBF7D0"
                      stroke="#22C55E"
                      strokeWidth={1}
                    />
                    <rect
                      x={-arm}
                      y={-thick / 2}
                      width={arm * 2}
                      height={thick}
                      rx={1.4}
                      fill="#BBF7D0"
                      stroke="#22C55E"
                      strokeWidth={1}
                    />
                  </g>
                );
              })}
            </g>
          </g>
        );
      })}
    </svg>
  );
};
