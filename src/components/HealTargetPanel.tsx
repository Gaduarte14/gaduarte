import React, { useMemo, useState } from 'react';
import { AlertCircle, Heart, Sparkles, X } from 'lucide-react';
import { shouldRenderHealTravelLine } from '../utils/healTargeting.ts';
import { HEAL_CROSS_IMAGE_SRC } from './TargetEffectsOverlay.tsx';
import type { MapToken } from '../types/vtt.ts';

interface HealTargetPanelProps {
  tokens: MapToken[];
  healerTokenId: string | null;
  targetTokenId: string | null;
  targetHpPreview?: { pvAtual: number; pvMaximo: number; pvTemporario?: number } | null;
  sidebarOpen?: boolean;
  onChangeHealer: (tokenId: string) => void;
  onChangeTarget: (tokenId: string) => void;
  onApply: (rawFormula: string) => { ok: boolean; error?: string };
  onClose: () => void;
}

const QUICK_HEAL_PRESETS = ['1d4+3', '1d8+3', '2d4+2', '2d8+4'];

export const HealTargetPanel: React.FC<HealTargetPanelProps> = ({
  tokens,
  healerTokenId,
  targetTokenId,
  targetHpPreview,
  sidebarOpen = false,
  onChangeHealer,
  onChangeTarget,
  onApply,
  onClose,
}) => {
  const selectableTokens = useMemo(() => tokens.filter((t) => !t.ehFonteDeLuz), [tokens]);
  const [formula, setFormula] = useState<string>('');
  const [error, setError] = useState<string>('');

  const targetToken = selectableTokens.find((t) => t.id === targetTokenId) || null;
  const hasTravelLine = shouldRenderHealTravelLine(healerTokenId, targetTokenId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTokenId) {
      setError('Escolha o token que receberá a cura antes de confirmar.');
      return;
    }
    const result = onApply(formula);
    if (!result.ok) {
      setError(result.error || 'Não foi possível aplicar a cura.');
      return;
    }
    setError('');
    setFormula('');
  };

  return (
    <div
      data-testid="heal-target-panel"
      role="dialog"
      aria-label="Aplicar cura por alvo"
      className={`fixed top-3 z-[65] w-[min(480px,calc(100vw-32px))] bg-[#211E18]/96 border border-[#547C55]/85 rounded-2xl shadow-2xl overflow-hidden text-[#E8E1D2] transition-[left] duration-200 ${
        sidebarOpen
          ? 'left-1/2 -translate-x-1/2 lg:left-[calc(50%-125px)]'
          : 'left-1/2 -translate-x-1/2'
      }`}
    >
      {/* Header */}
      <div className="px-3.5 py-2 bg-[#100F0D]/90 border-b border-[#373126] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#547C55]/25 border border-[#547C55]/80 flex items-center justify-center shrink-0">
            <img
              src={HEAL_CROSS_IMAGE_SRC}
              alt=""
              className="w-4 h-4 object-contain"
            />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-xs font-bold tracking-wide text-[#9AE6A0] truncate">
              Alvo &amp; Cura
            </h2>
            <p className="text-[10px] text-[#989080] truncate">
              Número fixo (12) ou fórmula de dado (2d8+4) · Regra de PV máximo
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel de cura"
          title="Fechar (ESC)"
          className="w-6 h-6 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-3 space-y-2.5">
        {/* Healer -> Target selectors */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
          <label className="block space-y-0.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#989080]">
              Origem (Curandeiro)
            </span>
            <select
              aria-label="Token curandeiro"
              value={healerTokenId || ''}
              onChange={(e) => onChangeHealer(e.target.value)}
              className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#547C55] rounded-lg px-2 py-1 text-[11px] text-[#E8E1D2] focus:outline-none"
            >
              <option value="" disabled>
                Curandeiro...
              </option>
              {selectableTokens.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>

          <span className="flex items-center justify-center pb-1 text-xs font-bold text-[#6BD372]">
            ✚
          </span>

          <label className="block space-y-0.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#989080]">
              Alvo da Cura
            </span>
            <select
              aria-label="Token alvo da cura"
              value={targetTokenId || ''}
              onChange={(e) => onChangeTarget(e.target.value)}
              className="w-full bg-[#100F0D] border border-[#547C55]/85 focus:border-[#86EFAC] rounded-lg px-2 py-1 text-[11px] text-[#E8E1D2] focus:outline-none"
            >
              <option value="" disabled>
                Alvo...
              </option>
              {selectableTokens.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Active visual effect indicator */}
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#100F0D]/80 border border-[#547C55]/45 text-[10px]">
          <span className="flex items-center gap-1.5 text-[#A7F3B0] font-medium truncate">
            <Sparkles className="w-3 h-3 text-[#4ADE80] shrink-0" />
            {hasTravelLine
              ? 'Linha de cruzes verdes + aura de cura visíveis na mesa'
              : 'Autocura · Aura mágica ativa ao redor do token (sem linha)'}
          </span>
          {targetHpPreview && (
            <span
              data-testid="heal-target-hp-preview"
              className="font-mono font-bold text-[#E8E1D2] shrink-0"
            >
              PV {targetHpPreview.pvAtual}/{targetHpPreview.pvMaximo}
            </span>
          )}
        </div>

        {/* Healing roll / value box */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="heal-formula-input"
              className="text-[11px] font-bold uppercase tracking-wider text-[#9AE6A0] flex items-center gap-1.5"
            >
              <Heart className="w-3 h-3 text-[#4ADE80]" />
              Cura (Dado ou Valor)
            </label>
            <div className="flex items-center gap-1">
              {QUICK_HEAL_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setFormula(preset);
                    if (error) setError('');
                  }}
                  className="px-1.5 py-0.5 rounded bg-[#100F0D] hover:bg-[#2C281F] border border-[#373126] hover:border-[#547C55] text-[10px] font-mono text-[#9AE6A0] transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <input
            id="heal-formula-input"
            type="text"
            autoFocus
            data-testid="heal-formula-input"
            aria-label="Fórmula ou valor de cura"
            placeholder="Ex.: 2d8+4, 1d4+3 ou 12"
            value={formula}
            onChange={(e) => {
              setFormula(e.target.value);
              if (error) setError('');
            }}
            className="w-full bg-[#100F0D] border border-[#547C55]/75 focus:border-[#86EFAC] rounded-xl px-3 py-2 text-xs font-mono text-[#E8E1D2] placeholder-[#989080]/60 focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-1.5 text-[11px] text-[#E8E1D2] bg-[#843F3A]/30 border border-[#843F3A] rounded-xl px-2.5 py-1.5 font-medium"
          >
            <AlertCircle className="w-3.5 h-3.5 text-[#E8E1D2] shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#373126]">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-xl bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[11px] font-semibold text-[#E8E1D2] transition-colors cursor-pointer"
          >
            Cancelar (ESC)
          </button>
          <button
            type="submit"
            data-testid="heal-apply-btn"
            className="px-3.5 py-1 rounded-xl bg-[#3D7A47] hover:bg-[#498F54] border border-[#86EFAC]/50 text-[11px] font-bold text-[#F0FFF4] transition-colors cursor-pointer shadow-lg"
          >
            Confirmar Cura{targetToken ? ` em ${targetToken.nome}` : ''}
          </button>
        </div>
      </form>
    </div>
  );
};
