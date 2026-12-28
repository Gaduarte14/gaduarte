import React, { useEffect, useRef, useState } from 'react';
import {
  advanceMonotonicProgress,
  computePacedLoadingProgress,
  computeRealLoadingProgress,
  isAppReadyToReveal,
  type RealLoadingSignals,
} from '../utils/loadingProgress.ts';
import { RollPortalBrandMark } from './RollPortalBrandMark.tsx';

interface RollPortalLoadingScreenProps {
  /** True once Firebase Auth initial check has resolved */
  authReady?: boolean;
  /** True once initial user rooms / campaign state is hydrated */
  dataReady?: boolean;
  /** Minimum display time before starting fade-out (default ~6.55s + 450ms fade = ~7s total) */
  minDisplayMs?: number;
  /** Hard safety ceiling (ms) so slow/offline networks never trap the user */
  maxWaitMs?: number;
  /** Optional custom full-screen backdrop (e.g., GM's campaign cover when entering the tabletop) */
  customBackdropSrc?: string;
  /** Optional campaign name displayed subtly above the loading message */
  campaignTitle?: string;
  /** Loading message shown beside the spinning dotted ring */
  message?: string;
  /** Test identifier for automated verification */
  testId?: string;
  onFinish: () => void;
}

const LOADING_MAP_WEBP = '/assets/rollportal-loading-map.webp';
const LOADING_MAP_FALLBACK = '/assets/rollportal-loading-map.jpg';
const DEFAULT_COVER_WEBP = '/assets/rollportal-default-cover.webp';

// 8 golden dots arranged in a clean circle with progressive opacity trail
const DOTTED_RING_DOTS = [
  { cx: 12, cy: 3.2, r: 1.75, opacity: 1.0 },
  { cx: 18.2, cy: 5.8, r: 1.6, opacity: 0.86 },
  { cx: 20.8, cy: 12, r: 1.5, opacity: 0.72 },
  { cx: 18.2, cy: 18.2, r: 1.4, opacity: 0.58 },
  { cx: 12, cy: 20.8, r: 1.3, opacity: 0.44 },
  { cx: 5.8, cy: 18.2, r: 1.2, opacity: 0.32 },
  { cx: 3.2, cy: 12, r: 1.15, opacity: 0.22 },
  { cx: 5.8, cy: 5.8, r: 1.1, opacity: 0.14 },
];

export const RollPortalLoadingScreen: React.FC<RollPortalLoadingScreenProps> = ({
  authReady = true,
  dataReady = true,
  minDisplayMs = 6550,
  maxWaitMs = 7000,
  customBackdropSrc,
  campaignTitle,
  message = 'Preparando sua aventura...',
  testId = 'rollportal-loading-screen',
  onFinish,
}) => {
  const mountTsRef = useRef<number>(typeof performance !== 'undefined' ? performance.now() : 0);
  const backdropImgRef = useRef<HTMLImageElement | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const [entered, setEntered] = useState<boolean>(false);
  const [fadingOut, setFadingOut] = useState<boolean>(false);
  const [backdropFailed, setBackdropFailed] = useState<boolean>(false);
  const [signals, setSignals] = useState<RealLoadingSignals>(() => ({
    domReady:
      typeof document !== 'undefined' &&
      (document.readyState === 'interactive' || document.readyState === 'complete'),
    fontsReady: typeof document === 'undefined' || !('fonts' in document),
    backdropReady: false,
    logoReady: false,
    authReady,
    dataReady,
  }));
  const [progress, setProgress] = useState<number>(0);

  // Smooth compositor-only entrance transition + check already-preloaded image refs on mount
  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      setEntered(true);
    });
    if (backdropImgRef.current?.complete && backdropImgRef.current.naturalWidth > 0) {
      setSignals((prev) => (prev.backdropReady ? prev : { ...prev, backdropReady: true }));
    }
    if (logoImgRef.current?.complete && logoImgRef.current.naturalWidth > 0) {
      setSignals((prev) => (prev.logoReady ? prev : { ...prev, logoReady: true }));
    }
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Sync external real readiness flags (auth & room/campaign hydration)
  useEffect(() => {
    setSignals((prev) => {
      if (prev.authReady === authReady && prev.dataReady === dataReady) {
        return prev;
      }
      return {
        ...prev,
        authReady: prev.authReady || authReady,
        dataReady: prev.dataReady || dataReady,
      };
    });
  }, [authReady, dataReady]);

  // Observe real browser DOM load and web font readiness
  useEffect(() => {
    let cancelled = false;

    const markDomReady = () => {
      if (cancelled) return;
      setSignals((prev) => (prev.domReady ? prev : { ...prev, domReady: true }));
    };

    if (document.readyState === 'interactive' || document.readyState === 'complete') {
      markDomReady();
    } else {
      window.addEventListener('DOMContentLoaded', markDomReady, { once: true });
      window.addEventListener('load', markDomReady, { once: true });
    }

    if ('fonts' in document && document.fonts?.ready) {
      document.fonts.ready
        .then(() => {
          if (cancelled) return;
          setSignals((prev) => (prev.fontsReady ? prev : { ...prev, fontsReady: true }));
        })
        .catch(() => {
          if (cancelled) return;
          setSignals((prev) => (prev.fontsReady ? prev : { ...prev, fontsReady: true }));
        });
    } else {
      setSignals((prev) => (prev.fontsReady ? prev : { ...prev, fontsReady: true }));
    }

    // Safety ceiling: if any non-critical network signal hangs offline, unlock gracefully
    const safetyTimer = window.setTimeout(() => {
      if (cancelled) return;
      setSignals((prev) =>
        isAppReadyToReveal(prev)
          ? prev
          : {
              domReady: true,
              fontsReady: true,
              backdropReady: true,
              logoReady: true,
              authReady: true,
              dataReady: true,
            }
      );
    }, Math.max(maxWaitMs, minDisplayMs + 300));

    return () => {
      cancelled = true;
      window.removeEventListener('DOMContentLoaded', markDomReady);
      window.removeEventListener('load', markDomReady);
      window.clearTimeout(safetyTimer);
    };
  }, [maxWaitMs, minDisplayMs]);

  const readyToReveal = isAppReadyToReveal(signals);
  const realProgressRef = useRef<number>(computeRealLoadingProgress(signals));
  realProgressRef.current = computeRealLoadingProgress(signals);

  // Smoothly pace the golden progress bar across minDisplayMs, strictly capped by real readiness
  useEffect(() => {
    let rafId: number | null = null;
    let active = true;

    const tick = (now: number) => {
      if (!active) return;
      const elapsed = Math.max(0, now - mountTsRef.current);
      const paced = computePacedLoadingProgress(realProgressRef.current, elapsed, minDisplayMs);
      setProgress((prev) => {
        const next = advanceMonotonicProgress(prev, paced);
        return Math.abs(next - prev) >= 0.002 || next === 1 ? next : prev;
      });
      if (elapsed < minDisplayMs || realProgressRef.current < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      active = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [minDisplayMs]);

  // Trigger smooth fade-out once BOTH real loading signals AND minDisplayMs complete
  useEffect(() => {
    if (!readyToReveal) {
      return;
    }

    const elapsed =
      (typeof performance !== 'undefined' ? performance.now() : 0) - mountTsRef.current;
    const settleDelay = Math.max(200, minDisplayMs - elapsed);
    const fadeDurationMs = 450;

    const fadeTimer = window.setTimeout(() => {
      setProgress(1);
      setFadingOut(true);
    }, settleDelay);

    const doneTimer = window.setTimeout(() => {
      onFinishRef.current();
    }, settleDelay + fadeDurationMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [readyToReveal, minDisplayMs]);

  const progressPct = Math.round(progress * 100);
  const activeCustomCover = customBackdropSrc || '';

  return (
    <div
      data-testid={testId}
      role="status"
      aria-live="polite"
      aria-busy={!fadingOut}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-between overflow-hidden bg-[var(--rp-bg)] select-none transition-opacity duration-[450ms] ease-out ${
        fadingOut
          ? 'opacity-0 pointer-events-none'
          : entered
            ? 'opacity-100'
            : 'opacity-0'
      }`}
    >
      {/* Fallback atmosférico quente caso a imagem ainda esteja decodificando */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_48%,#2b1f14_0%,#140f0b_55%,#100F0D_100%)]"
      />

      {/* Plano de fundo principal: capa da campanha (ao entrar na mesa) ou mapa medieval */}
      {!backdropFailed &&
        (activeCustomCover ? (
          <img
            ref={backdropImgRef}
            src={activeCustomCover}
            alt={campaignTitle ? `Capa da campanha ${campaignTitle}` : 'Capa da campanha'}
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() =>
              setSignals((prev) => (prev.backdropReady ? prev : { ...prev, backdropReady: true }))
            }
            onError={(e) => {
              const imgEl = e.currentTarget;
              if (!imgEl.src.endsWith(DEFAULT_COVER_WEBP)) {
                imgEl.src = DEFAULT_COVER_WEBP;
              } else {
                setBackdropFailed(true);
              }
              setSignals((prev) => (prev.backdropReady ? prev : { ...prev, backdropReady: true }));
            }}
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none transition-transform duration-700 ease-out"
            style={{ transform: entered ? 'scale(1)' : 'scale(1.03)' }}
          />
        ) : (
          <picture className="absolute inset-0 w-full h-full pointer-events-none">
            <source srcSet={LOADING_MAP_WEBP} type="image/webp" />
            <img
              ref={backdropImgRef}
              src={LOADING_MAP_FALLBACK}
              alt="Mapa medieval de fantasia em pergaminho sobre mesa de madeira"
              fetchPriority="high"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() =>
                setSignals((prev) =>
                  prev.backdropReady ? prev : { ...prev, backdropReady: true }
                )
              }
              onError={() => {
                setBackdropFailed(true);
                setSignals((prev) =>
                  prev.backdropReady ? prev : { ...prev, backdropReady: true }
                );
              }}
              className="w-full h-full object-cover object-center transition-transform duration-700 ease-out"
              style={{ transform: entered ? 'scale(1)' : 'scale(1.02)' }}
            />
          </picture>
        ))}

      {/* Brilho suave de luz de vela */}
      <div
        aria-hidden="true"
        className="rollportal-candle-glow absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_52%_42%_at_52%_48%,rgba(227,203,128,0.12)_0%,rgba(196,166,87,0.04)_48%,transparent_78%)]"
      />

      {/* Overlay escuro discreto para leitura limpa sem esconder a arte */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_78%_74%_at_50%_50%,rgba(16,15,13,0.16)_0%,rgba(16,15,13,0.56)_68%,rgba(16,15,13,0.9)_100%)]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none bg-gradient-to-b from-[#100F0D]/72 via-transparent to-[#100F0D]/88"
      />

      {/* Zona Superior: Logotipo horizontal oficial do RollPortal */}
      <header className="relative z-10 flex flex-col items-center pt-7 sm:pt-10 px-6 text-center">
        <RollPortalBrandMark
          variant="horizontal"
          priority
          imgRef={logoImgRef}
          onLoad={() =>
            setSignals((prev) => (prev.logoReady ? prev : { ...prev, logoReady: true }))
          }
          onError={() =>
            setSignals((prev) => (prev.logoReady ? prev : { ...prev, logoReady: true }))
          }
          className="h-12 sm:h-14 w-auto"
        />
        <div
          aria-hidden="true"
          className="mt-3 h-px w-24 bg-gradient-to-r from-transparent via-[#C4A657]/55 to-transparent"
        />
        {campaignTitle && (
          <h2 className="mt-3 font-display text-lg sm:text-2xl font-semibold tracking-[0.04em] text-[#E8E1D2] drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)] max-w-xl">
            {campaignTitle}
          </h2>
        )}
      </header>

      {/* Espaço central limpo para o mapa / capa da campanha brilhar */}
      <div className="flex-1" aria-hidden="true" />

      {/* Zona Inferior Central: Indicador minimalista com bolinha pontilhada girando + barra dourada */}
      <div className="relative z-10 w-full max-w-[360px] sm:max-w-[430px] px-4 pb-8 sm:pb-12">
        <div className="rounded-lg bg-[#211E18]/88 rp-backdrop-blur backdrop-blur-md border border-[#373126] px-5 sm:px-6 py-4 shadow-[0_18px_48px_rgba(0,0,0,0.72)]">
          <div className="flex items-center justify-center gap-3 mb-3">
            {/* Bolinha pontilhada dourada girando */}
            <svg
              data-testid="loading-dotted-spinner"
              viewBox="0 0 24 24"
              className="rollportal-loader-ring w-5 h-5 shrink-0"
              aria-hidden="true"
            >
              {DOTTED_RING_DOTS.map((dot, idx) => (
                <circle
                  key={idx}
                  cx={dot.cx}
                  cy={dot.cy}
                  r={dot.r}
                  fill="#E3CB80"
                  fillOpacity={dot.opacity}
                />
              ))}
            </svg>
            <span
              data-testid="loading-screen-label"
              className="text-sm sm:text-[15px] font-medium tracking-[0.02em] text-[#E8E1D2]"
            >
              {message}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label={message}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
            className="relative h-[3px] w-full rounded-full bg-[#373126] overflow-hidden"
          >
            <div
              data-testid="loading-progress-fill"
              className="relative h-full w-full rounded-full bg-gradient-to-r from-[#8E7333] via-[#C4A657] to-[#E3CB80] transition-transform duration-300 ease-out"
              style={{
                transformOrigin: 'left center',
                transform: `scaleX(${progress})`,
              }}
            >
              {progress < 1 && (
                <div
                  aria-hidden="true"
                  className="rollportal-progress-sheen absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bolinha pontilhada girando também discreta no canto inferior direito */}
      <div
        aria-hidden="true"
        data-testid="loading-corner-spinner"
        className="fixed bottom-5 right-5 z-20 flex items-center justify-center w-10 h-10 rounded-full bg-[#211E18]/80 border border-[#373126] shadow-lg pointer-events-none"
      >
        <svg viewBox="0 0 24 24" className="rollportal-loader-ring w-6 h-6">
          {DOTTED_RING_DOTS.map((dot, idx) => (
            <circle
              key={idx}
              cx={dot.cx}
              cy={dot.cy}
              r={dot.r}
              fill="#E3CB80"
              fillOpacity={dot.opacity}
            />
          ))}
        </svg>
      </div>
    </div>
  );
};
