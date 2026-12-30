import React, { useState } from 'react';
import {
  Flame,
  Eye,
  EyeOff,
  Heart,
  Edit3,
  Sparkles,
  Plus,
  Minus,
  X,
} from 'lucide-react';
import type { MapToken } from '../types/vtt.ts';
import {
  DND_CONDITIONS,
  hasConditionInList,
  toggleConditionInList,
} from '../utils/dndRules.ts';
import { computeSidePopoverPosition } from '../utils/tacticalControlsEngine.ts';
import { shouldShowTokenCombatStats } from '../utils/fiveEToolsBestiary.ts';

interface TokenInfoPopoverProps {
  token: MapToken;
  anchorRect: { left: number; top: number; width: number; height: number };
  sidebarOpen: boolean;
  userRole: 'mestre' | 'jogador';
  onUpdateToken: (updated: MapToken) => void;
  onClose: () => void;
}

export const TokenInfoPopover: React.FC<TokenInfoPopoverProps> = ({
  token,
  anchorRect,
  sidebarOpen,
  userRole,
  onUpdateToken,
  onClose,
}) => {
  const [showConditions, setShowConditions] = useState(false);
  const showCombatStats = shouldShowTokenCombatStats(token, userRole);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const rightInset = sidebarOpen && vw >= 1024 ? 464 : 76;

  const pos = computeSidePopoverPosition({
    anchorLeft: anchorRect.left,
    anchorTop: anchorRect.top,
    anchorWidth: anchorRect.width,
    anchorHeight: anchorRect.height,
    popoverWidth: 336,
    popoverHeight: token.ehFonteDeLuz ? 190 : 320,
    viewportWidth: vw,
    viewportHeight: vh,
    rightInset,
    gap: 14,
  });

  return (
    <div
      data-testid="token-info-popover"
      role="dialog"
      aria-label={`Informações do token ${token.nome}`}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
      }}
      className="fixed z-50 w-[336px] max-w-[calc(100vw-24px)] bg-[#211E18]/98 border border-[#C4A657]/60 rounded-2xl shadow-2xl p-3 flex flex-col gap-2.5 text-xs text-[#E8E1D2] backdrop-blur-md"
    >
      {/* Header: Avatar, Editable Name, Coordinates & Close */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#373126]">
        <div className="flex items-center gap-2 min-w-0">
          {token.ehFonteDeLuz ? (
            <div className="w-8 h-8 rounded-full bg-[#C4A657]/20 border border-[#C4A657] flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4 text-[#E3CB80]" />
            </div>
          ) : (
            <img
              src={token.imagemUrl}
              alt={token.nome}
              className="w-8 h-8 rounded-full border shrink-0 object-cover"
              style={{ borderColor: token.cor || '#C4A657' }}
            />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <input
                type="text"
                aria-label="Renomear Token"
                value={token.nome}
                onChange={(e) =>
                  onUpdateToken({
                    ...token,
                    nome: e.target.value,
                  })
                }
                title="Clique para editar o nome"
                className="font-bold text-[#E8E1D2] bg-transparent border-b border-transparent hover:border-[#373126] focus:border-[#C4A657] focus:outline-none w-44 text-xs truncate"
              />
              <Edit3 className="w-3 h-3 text-[#989080] shrink-0" />
            </div>
            <div className="text-[10px] font-mono text-[#989080]">
              Pos: ({Math.round(token.x)}, {Math.round(token.y)})
              {token.bloqueado ? ' · Bloqueado' : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          data-testid="token-info-close-btn"
          onClick={onClose}
          aria-label="Fechar informações do token"
          title="Fechar"
          className="w-7 h-7 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] flex items-center justify-center shrink-0 cursor-pointer transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Light Source & Torch Radius */}
      <div className="flex items-center justify-between gap-2 bg-[#100F0D] border border-[#373126] rounded-xl px-2.5 py-2">
        <div className="flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 text-[#C4A657]" />
          <span className="text-[#989080] text-[11px] font-medium">Luz</span>
          {!token.ehFonteDeLuz && (
            <button
              type="button"
              onClick={() =>
                onUpdateToken({
                  ...token,
                  luzQuadrados: token.luzQuadrados > 0 ? 0 : 4,
                })
              }
              className={`px-2 py-0.5 rounded-lg font-mono text-[10px] font-semibold cursor-pointer transition-colors ${
                token.luzQuadrados > 0
                  ? 'bg-[#C4A657]/20 border border-[#C4A657]/60 text-[#E3CB80]'
                  : 'bg-[#2C281F] border border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
              }`}
            >
              {token.luzQuadrados > 0
                ? `Tocha (${Math.round((token.luzQuadrados || 0) * 5)}ft)`
                : '+ Luz'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              onUpdateToken({
                ...token,
                luzQuadrados: Math.max(0, (token.luzQuadrados || 0) - 1),
              })
            }
            title="Diminuir Luz (-5ft)"
            aria-label="Diminuir Luz"
            className="w-6 h-6 rounded bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#E3CB80] flex items-center justify-center cursor-pointer"
          >
            <Minus className="w-3 h-3" />
          </button>
          <div className="flex items-center bg-[#211E18] border border-[#373126] rounded px-1.5 py-0.5">
            <input
              type="number"
              min={0}
              max={120}
              step={5}
              aria-label="Raio de luz em ft"
              value={Math.round((token.luzQuadrados || 0) * 5)}
              onChange={(e) =>
                onUpdateToken({
                  ...token,
                  luzQuadrados: Math.max(0, (Number(e.target.value) || 0) / 5),
                })
              }
              className="w-8 text-center font-mono text-[11px] bg-transparent text-[#E3CB80] focus:outline-none"
            />
            <span className="text-[10px] font-mono text-[#989080]">ft</span>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateToken({
                ...token,
                luzQuadrados: Math.min(24, (token.luzQuadrados || 0) + 1),
              })
            }
            title="Aumentar Luz (+5ft)"
            aria-label="Aumentar Luz"
            className="w-6 h-6 rounded bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#E3CB80] flex items-center justify-center cursor-pointer"
          >
            <Plus className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Smooth Falloff Slider */}
      {(token.luzQuadrados > 0 || token.visaoQuadrados > 0) && (
        <div
          className="flex items-center justify-between gap-2 bg-[#100F0D] border border-[#373126] rounded-xl px-2.5 py-1.5"
          title="Suavidade do Falloff da Luz/Visão (0 = uniforme · 0.5 = natural · 1 = decaimento rápido)"
        >
          <span className="text-[11px] text-[#989080]">Falloff:</span>
          <input
            type="range"
            data-testid="light-falloff-slider"
            aria-label="Suavidade do falloff da luz"
            min={0}
            max={1}
            step={0.05}
            value={token.luzFalloff ?? 0.5}
            onChange={(e) =>
              onUpdateToken({
                ...token,
                luzFalloff: Number(e.target.value),
              })
            }
            className="flex-1 accent-[#C4A657] cursor-pointer"
          />
          <span className="text-[11px] font-mono text-[#E3CB80] tabular-nums w-8 text-right">
            {(token.luzFalloff ?? 0.5).toFixed(2)}
          </span>
        </div>
      )}

      {/* Vision Radius */}
      {!token.ehFonteDeLuz && (
        <div className="flex items-center justify-between gap-2 bg-[#100F0D] border border-[#373126] rounded-xl px-2.5 py-2">
          <div className="flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5 text-[#C4A657]" />
            <span className="text-[#989080] text-[11px] font-medium">Visão</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                onUpdateToken({
                  ...token,
                  visaoQuadrados: Math.max(0, (token.visaoQuadrados || 0) - 1),
                })
              }
              title="Diminuir Visão (-5ft)"
              aria-label="Diminuir Visão"
              className="w-6 h-6 rounded bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#E3CB80] flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <div className="flex items-center bg-[#211E18] border border-[#373126] rounded px-1.5 py-0.5">
              <input
                type="number"
                min={0}
                max={120}
                step={5}
                aria-label="Raio de visão em ft"
                value={Math.round((token.visaoQuadrados || 0) * 5)}
                onChange={(e) =>
                  onUpdateToken({
                    ...token,
                    visaoQuadrados: Math.max(0, (Number(e.target.value) || 0) / 5),
                  })
                }
                className="w-8 text-center font-mono text-[11px] bg-transparent text-[#E3CB80] focus:outline-none"
              />
              <span className="text-[10px] font-mono text-[#989080]">ft</span>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateToken({
                  ...token,
                  visaoQuadrados: Math.min(24, (token.visaoQuadrados || 0) + 1),
                })
              }
              title="Aumentar Visão (+5ft)"
              aria-label="Aumentar Visão"
              className="w-6 h-6 rounded bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#E3CB80] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Conditions, Size, Visibility, Quick HP */}
      {!token.ehFonteDeLuz && (
        <div className="flex flex-col gap-2 pt-1 border-t border-[#373126]/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowConditions((p) => !p)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer border transition-colors ${
                (token.condicoes?.length || 0) > 0
                  ? 'bg-[#C4A657]/20 border-[#C4A657]/60 text-[#E3CB80]'
                  : 'bg-[#2C281F] border-[#373126] text-[#E8E1D2] hover:border-[#C4A657]/50'
              }`}
              title="Gerenciar Condições de Status (D&D 5e) no Token"
            >
              <Sparkles className="w-3 h-3 text-[#C4A657]" />
              Condições
              {(token.condicoes?.length || 0) > 0 ? ` (${token.condicoes.length})` : ''}
            </button>

            {userRole === 'mestre' && (
              <select
                aria-label="Tamanho do Token"
                value={token.larguraQuadrados}
                onChange={(e) => {
                  const sz = Number(e.target.value) || 1;
                  onUpdateToken({
                    ...token,
                    larguraQuadrados: sz,
                    alturaQuadrados: sz,
                  });
                }}
                title="Tamanho do Token na Grade"
                className="bg-[#100F0D] border border-[#373126] rounded-lg px-2 py-1 text-[11px] font-mono text-[#E8E1D2] cursor-pointer focus:outline-none focus:border-[#C4A657]"
              >
                <option value={1}>1×1 (5ft)</option>
                <option value={2}>2×2 (10ft)</option>
                <option value={3}>3×3 (15ft)</option>
                <option value={4}>4×4 (20ft)</option>
              </select>
            )}

            {userRole === 'mestre' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateToken({
                    ...token,
                    ocultoParaJogadores: !token.ocultoParaJogadores,
                  })
                }
                className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer border transition-colors ${
                  token.ocultoParaJogadores
                    ? 'bg-[#C4A657]/20 text-[#E3CB80] border-[#C4A657]/60'
                    : 'bg-[#2C281F] border-[#373126] text-[#E8E1D2] hover:border-[#C4A657]/50'
                }`}
                title="Ocultar/Revelar o token inteiro para os jogadores"
              >
                <EyeOff className="w-3 h-3" />
                {token.ocultoParaJogadores ? 'Invisível' : 'Visível'}
              </button>
            )}

            {userRole === 'mestre' && token.pvAtual !== undefined && (
              <button
                type="button"
                data-testid="token-toggle-hide-stats-btn"
                onClick={() =>
                  onUpdateToken({
                    ...token,
                    ocultarStatusParaJogadores: !token.ocultarStatusParaJogadores,
                  })
                }
                className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 cursor-pointer border transition-colors ${
                  token.ocultarStatusParaJogadores
                    ? 'bg-[#C4A657]/20 text-[#E3CB80] border-[#C4A657]/60'
                    : 'bg-[#2C281F] border-[#373126] text-[#E8E1D2] hover:border-[#C4A657]/50'
                }`}
                title="Ocultar/Mostrar barra de PV e CA deste token para os jogadores"
              >
                {token.ocultarStatusParaJogadores ? (
                  <EyeOff className="w-3 h-3" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
                {token.ocultarStatusParaJogadores ? 'PV/CA Ocultos' : 'PV/CA Visíveis'}
              </button>
            )}
          </div>

          {showConditions && (
            <div className="bg-[#100F0D] border border-[#373126] rounded-xl p-2 grid grid-cols-2 gap-1 max-h-40 overflow-y-auto">
              {DND_CONDITIONS.map((cond) => {
                const active = hasConditionInList(token.condicoes, cond.key);
                return (
                  <button
                    key={cond.key}
                    type="button"
                    onClick={() =>
                      onUpdateToken({
                        ...token,
                        condicoes: toggleConditionInList(token.condicoes, cond.key),
                      })
                    }
                    title={`${cond.label}: ${cond.resumo}`}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#2C281F] text-[#E3CB80] border-[#C4A657]'
                        : 'bg-[#211E18] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                    }`}
                  >
                    <span>{cond.icon}</span>
                    <span className="truncate">{cond.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Quick HP Adjustment (oculto para jogadores quando ocultarStatusParaJogadores estiver ativo) */}
          {token.pvAtual !== undefined && showCombatStats && (
            <div
              data-testid="token-popover-hp-section"
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#100F0D] border border-[#373126]"
            >
              <div className="flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-[#547C55]" />
                <span className="text-[11px] text-[#989080]">Pontos de Vida</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateToken({
                      ...token,
                      pvAtual: Math.max(0, (token.pvAtual || 0) - 2),
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[#843F3A]/45 text-[#E8E1D2] hover:bg-[#843F3A] font-mono text-[10px] font-bold cursor-pointer transition-colors"
                >
                  -2
                </button>
                <span className="font-mono text-[11px] text-[#E8E1D2] tabular-nums px-1.5">
                  {token.pvAtual}/{token.pvMaximo}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateToken({
                      ...token,
                      pvAtual: Math.min(
                        token.pvMaximo || 99,
                        (token.pvAtual || 0) + 2
                      ),
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[#547C55]/45 text-[#E8E1D2] hover:bg-[#547C55] font-mono text-[10px] font-bold cursor-pointer transition-colors"
                >
                  +2
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
