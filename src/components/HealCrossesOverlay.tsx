import React, { useEffect, useRef } from 'react';
import { HEAL_CROSS_IMAGE_SRC } from './TargetEffectsOverlay.tsx';
import type { HealScreenAlertEvent } from '../types/vtt.ts';

interface HealCrossesOverlayProps {
  alert: HealScreenAlertEvent | null;
  onDone: () => void;
}

const HEAL_CROSS_PARTICLES = [
  { left: '6%', top: '76%', size: 54, delay: '0.02s', duration: '2.4s', rot: '-8deg' },
  { left: '14%', top: '42%', size: 68, delay: '0.18s', duration: '2.6s', rot: '6deg' },
  { left: '22%', top: '82%', size: 46, delay: '0.45s', duration: '2.3s', rot: '-5deg' },
  { left: '28%', top: '26%', size: 60, delay: '0.10s', duration: '2.7s', rot: '10deg' },
  { left: '35%', top: '64%', size: 74, delay: '0.58s', duration: '2.5s', rot: '-4deg' },
  { left: '42%', top: '18%', size: 48, delay: '0.28s', duration: '2.4s', rot: '7deg' },
  { left: '48%', top: '78%', size: 64, delay: '0.72s', duration: '2.4s', rot: '-9deg' },
  { left: '54%', top: '38%', size: 52, delay: '0.06s', duration: '2.5s', rot: '4deg' },
  { left: '61%', top: '70%', size: 72, delay: '0.36s', duration: '2.6s', rot: '-6deg' },
  { left: '67%', top: '22%', size: 56, delay: '0.84s', duration: '2.3s', rot: '8deg' },
  { left: '74%', top: '52%', size: 66, delay: '0.14s', duration: '2.6s', rot: '-7deg' },
  { left: '80%', top: '80%', size: 50, delay: '0.50s', duration: '2.4s', rot: '5deg' },
  { left: '86%', top: '30%', size: 70, delay: '0.24s', duration: '2.7s', rot: '-10deg' },
  { left: '91%', top: '64%', size: 48, delay: '0.66s', duration: '2.3s', rot: '9deg' },
  { left: '10%', top: '20%', size: 44, delay: '0.92s', duration: '2.2s', rot: '5deg' },
  { left: '38%', top: '48%', size: 58, delay: '0.96s', duration: '2.2s', rot: '-6deg' },
  { left: '64%', top: '46%', size: 46, delay: '1.05s', duration: '2.1s', rot: '7deg' },
  { left: '83%', top: '14%', size: 52, delay: '0.78s', duration: '2.3s', rot: '-5deg' },
];

/**
 * Efeito de cruzes verdes aparecendo, flutuando e desaparecendo pela tela inteira.
 * Exibido ESTRITAMENTE na tela do jogador dono do token curado após a confirmação da cura.
 */
export const HealCrossesOverlay: React.FC<HealCrossesOverlayProps> = ({ alert, onDone }) => {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!alert?.id) return;
    const timer = window.setTimeout(() => {
      onDoneRef.current();
    }, 3400);
    return () => window.clearTimeout(timer);
  }, [alert?.id]);

  if (!alert) return null;

  const badgeText =
    alert.healedAmount > 0
      ? `+${alert.healedAmount} PV`
      : `+${alert.rawHeal} PV (PV Máx)`;

  return (
    <div
      key={alert.id}
      data-testid="heal-crosses-overlay"
      aria-hidden="true"
      className="fixed inset-0 z-[150] pointer-events-none overflow-hidden select-none"
    >
      {/* Soft emerald border glow pulse */}
      <div
        className="heal-vignette-flash absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(74, 222, 128, 0) 48%, rgba(34, 197, 94, 0.36) 100%)',
        }}
      />

      {/* Shower of animated green crosses appearing and fading across the healed player's viewport */}
      {HEAL_CROSS_PARTICLES.map((item, idx) => (
        <img
          key={idx}
          src={HEAL_CROSS_IMAGE_SRC}
          alt=""
          className="heal-cross-pop-float absolute object-contain"
          style={
            {
              left: item.left,
              top: item.top,
              width: `${item.size}px`,
              height: `${item.size}px`,
              animationDelay: item.delay,
              animationDuration: item.duration,
              '--heal-rot': item.rot,
              filter: 'drop-shadow(0 0 12px rgba(74, 222, 128, 0.85))',
            } as React.CSSProperties
          }
        />
      ))}

      {/* Clean emerald heal confirmation pill */}
      <div className="heal-vignette-flash absolute top-14 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full bg-[#100F0D]/88 border border-[#4ADE80]/80 text-xs font-mono font-bold text-[#BBF7D0] shadow-xl flex items-center gap-1.5">
        <img src={HEAL_CROSS_IMAGE_SRC} alt="" className="w-3.5 h-3.5 object-contain" />
        <span>{badgeText}</span>
      </div>
    </div>
  );
};
