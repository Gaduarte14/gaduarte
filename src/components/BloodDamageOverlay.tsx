import React, { useEffect, useRef } from 'react';
import type { BloodDamageAlertEvent } from '../types/vtt.ts';

interface BloodDamageOverlayProps {
  alert: BloodDamageAlertEvent | null;
  onDone: () => void;
}

const BLOOD_SPLATTER_SRC =
  '/assets/aistudio/magnific_manchas-de-tinta-vermelha-1017-9219_lJbM3J1gv9_2798d1b2.png';

const ORGANIC_DRIPS = [
  { left: '6%', width: 28, height: '40vh', delay: '0.03s', opacity: 0.86 },
  { left: '19%', width: 20, height: '26vh', delay: '0.16s', opacity: 0.72 },
  { left: '34%', width: 34, height: '50vh', delay: '0.01s', opacity: 0.88 },
  { left: '53%', width: 22, height: '30vh', delay: '0.2s', opacity: 0.7 },
  { left: '68%', width: 30, height: '44vh', delay: '0.07s', opacity: 0.84 },
  { left: '84%', width: 24, height: '35vh', delay: '0.13s', opacity: 0.78 },
  { left: '93%', width: 26, height: '42vh', delay: '0.05s', opacity: 0.82 },
];

export const BloodDamageOverlay: React.FC<BloodDamageOverlayProps> = ({ alert, onDone }) => {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!alert?.id) return;
    const timer = window.setTimeout(() => {
      onDoneRef.current();
    }, 3250);
    return () => window.clearTimeout(timer);
  }, [alert?.id]);

  if (!alert) return null;

  return (
    <div
      key={alert.id}
      data-testid="blood-damage-overlay"
      aria-hidden="true"
      className="fixed inset-0 z-[150] pointer-events-none overflow-hidden select-none"
    >
      {/* Subtle crimson edge vignette impact flash */}
      <div
        className="blood-vignette-flash absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(132, 63, 58, 0) 46%, rgba(128, 18, 16, 0.74) 100%)',
        }}
      />

      {/* Organic wavy crimson blood drips sliding down from the top edge */}
      {ORGANIC_DRIPS.map((drip, idx) => (
        <svg
          key={idx}
          viewBox="0 0 32 220"
          preserveAspectRatio="none"
          className="blood-streak-drip absolute top-0"
          style={{
            left: drip.left,
            width: `${drip.width}px`,
            height: drip.height,
            opacity: drip.opacity,
            animationDelay: drip.delay,
            filter: 'drop-shadow(0 6px 8px rgba(60, 0, 0, 0.5))',
          }}
        >
          <path
            d="M4,0 L28,0 C25,38 22,74 20,124 C19,154 23,172 21,192 C19.5,207 13,207 11.5,192 C9.5,172 13,152 12,122 C10,74 7,38 4,0 Z"
            fill="#9E1111"
          />
          <ellipse cx="16" cy="212" rx="4.5" ry="6.5" fill="#B51717" />
        </svg>
      ))}

      {/* Uploaded red blood splatter slowly dripping downward */}
      <img
        src={BLOOD_SPLATTER_SRC}
        alt=""
        className="blood-splatter-drip absolute inset-0 w-full h-full object-cover opacity-85"
        style={{
          filter: 'drop-shadow(0 10px 16px rgba(70, 0, 0, 0.45)) saturate(1.08)',
        }}
      />

      {/* Secondary offset drip layer for layered depth */}
      <img
        src={BLOOD_SPLATTER_SRC}
        alt=""
        className="blood-splatter-drip absolute -top-12 left-0 w-full h-full object-cover opacity-40 scale-x-[-1]"
        style={{
          animationDelay: '0.2s',
          filter: 'brightness(0.72) contrast(1.08)',
        }}
      />

      {/* Compact damage indicator at top edge */}
      <div className="blood-vignette-flash absolute top-14 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full bg-[#100F0D]/85 border border-[#843F3A] text-xs font-mono font-bold text-[#E8E1D2] shadow-xl">
        -{alert.totalDamage} PV
      </div>
    </div>
  );
};
