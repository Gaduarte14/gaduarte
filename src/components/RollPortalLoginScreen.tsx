import React, { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { RollPortalBrandMark } from './RollPortalBrandMark.tsx';

interface RollPortalLoginScreenProps {
  authError?: string;
  onGoogleLogin: () => Promise<void> | void;
  onContinueWithoutAccount?: () => void;
}

const LOGIN_BG_WEBP = '/assets/rollportal-login-bg.webp';
const LOGIN_BG_JPG = '/assets/rollportal-login-bg.jpg';

export const RollPortalLoginScreen: React.FC<RollPortalLoginScreenProps> = ({
  authError,
  onGoogleLogin,
  onContinueWithoutAccount,
}) => {
  const [signingIn, setSigningIn] = useState(false);

  const handleLoginClick = async () => {
    if (signingIn) return;
    setSigningIn(true);
    try {
      await onGoogleLogin();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <main
      data-testid="rollportal-login-screen"
      className="rp-shell rp-shell-scale fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--rp-bg)] text-[var(--rp-text)] px-4 py-8"
    >
      {/* Fundo atmosférico medieval (taverna/estúdio com mapas e luz de vela) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-[radial-gradient(ellipse_at_50%_45%,#281f15_0%,#14110d_58%,#0b0a08_100%)]"
      />
      <picture className="fixed inset-0 w-full h-full pointer-events-none select-none">
        <source srcSet={LOGIN_BG_WEBP} type="image/webp" />
        <img
          src={LOGIN_BG_JPG}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          className="w-full h-full object-cover object-center opacity-75"
        />
      </picture>

      {/* Overlay escuro discreto para contraste confortável do cartão de entrada */}
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none bg-[radial-gradient(ellipse_70%_70%_at_50%_50%,rgba(16,15,13,0.48)_0%,rgba(16,15,13,0.82)_100%)]"
      />

      {/* Cartão central de autenticação */}
      <section
        aria-labelledby="login-heading"
        className="relative z-10 w-full max-w-[420px] rounded-lg bg-[#191612]/92 rp-backdrop-blur backdrop-blur-md border border-[var(--rp-border)] shadow-[0_24px_64px_rgba(0,0,0,0.78)] px-7 py-9 sm:px-9 sm:py-10"
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[var(--rp-gold)]/55 to-transparent"
        />

        {/* Marca oficial horizontal do RollPortal */}
        <div className="flex flex-col items-center text-center">
          <RollPortalBrandMark
            variant="horizontal"
            priority
            className="h-14 sm:h-16 w-auto"
          />
          <p className="mt-3 text-sm text-[var(--rp-text)]/90 tracking-[0.01em]">
            Sua mesa. Seu mundo. Sua aventura.
          </p>
        </div>

        <div
          aria-hidden="true"
          className="my-7 h-px w-full bg-[var(--rp-border)]"
        />

        <div className="flex flex-col items-center text-center">
          <h1
            id="login-heading"
            className="font-display text-xl sm:text-2xl font-semibold tracking-[0.03em] text-[var(--rp-text)]"
          >
            Entre no RollPortal
          </h1>

          <button
            type="button"
            data-testid="login-google-btn"
            onClick={handleLoginClick}
            disabled={signingIn}
            className="mt-6 w-full flex items-center justify-center gap-3 rounded-md bg-[#F6F3EC] hover:bg-white active:bg-[#EBE6DC] disabled:opacity-70 disabled:cursor-wait text-[#1A1713] font-semibold text-sm sm:text-[15px] py-3 px-4 border border-[#D8D0C0] shadow-[0_2px_10px_rgba(0,0,0,0.35)] transition-colors cursor-pointer"
          >
            {signingIn ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#1A1713]" />
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="w-[18px] h-[18px] shrink-0"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>{signingIn ? 'Conectando com Google...' : 'Continuar com Google'}</span>
          </button>

          {onContinueWithoutAccount && (
            <button
              type="button"
              data-testid="login-guest-btn"
              onClick={onContinueWithoutAccount}
              disabled={signingIn}
              className="mt-3 w-full rounded-md border border-[var(--rp-border)] bg-[var(--rp-surface)]/75 hover:bg-[var(--rp-surface-2)] hover:border-[var(--rp-gold)]/55 text-[var(--rp-text)]/90 hover:text-[var(--rp-gold-light)] font-medium text-sm py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-50"
            >
              Acessar sem conta
            </button>
          )}

          {authError && (
            <div
              role="alert"
              data-testid="login-auth-error"
              className="mt-4 w-full flex items-start gap-2 rounded-md bg-[#843F3A]/20 border border-[#843F3A] px-3.5 py-2.5 text-left text-xs text-[#F2D5D2]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E18E87]" />
              <span>{authError}</span>
            </div>
          )}

          <p className="mt-6 text-xs sm:text-[13px] text-[var(--rp-text-muted)]">
            Acesse suas campanhas e salas de RPG.
          </p>
        </div>
      </section>
    </main>
  );
};
