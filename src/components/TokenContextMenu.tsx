import React from 'react';
import { Info, BookOpen, Lock, Unlock, Trash2 } from 'lucide-react';
import type { MapToken } from '../types/vtt.ts';
import { computeSidePopoverPosition } from '../utils/tacticalControlsEngine.ts';

interface TokenContextMenuProps {
  token: MapToken;
  anchorRect: { left: number; top: number; width: number; height: number };
  sidebarOpen: boolean;
  userRole: 'mestre' | 'jogador';
  canOpenSheet: boolean;
  canManageLockAndDelete: boolean;
  onOpenInfo: () => void;
  onOpenSheet: () => void;
  onToggleLock: () => void;
  onDelete: () => void;
  onClose: () => void;
}

export const TokenContextMenu: React.FC<TokenContextMenuProps> = ({
  token,
  anchorRect,
  sidebarOpen,
  canOpenSheet,
  canManageLockAndDelete,
  onOpenInfo,
  onOpenSheet,
  onToggleLock,
  onDelete,
  onClose,
}) => {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const rightInset = sidebarOpen && vw >= 1024 ? 464 : 76;

  const pos = computeSidePopoverPosition({
    anchorLeft: anchorRect.left,
    anchorTop: anchorRect.top,
    anchorWidth: anchorRect.width,
    anchorHeight: anchorRect.height,
    popoverWidth: 196,
    popoverHeight: 192,
    viewportWidth: vw,
    viewportHeight: vh,
    rightInset,
    gap: 10,
  });

  return (
    <div
      data-testid="token-context-menu"
      role="menu"
      aria-label={`Ações do token ${token.nome}`}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        left: `${pos.left}px`,
        top: `${pos.top}px`,
      }}
      className="fixed z-50 w-[196px] bg-[#211E18]/98 border border-[#C4A657]/60 rounded-xl shadow-2xl p-1.5 flex flex-col gap-1 text-xs text-[#E8E1D2] backdrop-blur-md"
    >
      <div className="px-2 py-1 border-b border-[#373126] flex items-center gap-2">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0 border border-[#E8E1D2]/30"
          style={{ backgroundColor: token.cor || '#C4A657' }}
        />
        <span className="font-bold text-[11px] text-[#E3CB80] truncate">
          {token.nome}
        </span>
      </div>

      <button
        type="button"
        role="menuitem"
        data-testid="token-ctx-ver-info"
        onClick={() => {
          onOpenInfo();
        }}
        className="w-full px-2.5 py-2 rounded-lg text-left font-medium text-[#E8E1D2] hover:bg-[#2C281F] hover:text-[#E3CB80] flex items-center gap-2.5 transition-colors cursor-pointer"
      >
        <Info className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
        <span>Ver informação</span>
      </button>

      {canOpenSheet && token.fichaId && !token.ehFonteDeLuz && (
        <button
          type="button"
          role="menuitem"
          data-testid="token-ctx-ver-ficha"
          onClick={() => {
            onOpenSheet();
            onClose();
          }}
          className="w-full px-2.5 py-2 rounded-lg text-left font-medium text-[#E8E1D2] hover:bg-[#2C281F] hover:text-[#E3CB80] flex items-center gap-2.5 transition-colors cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
          <span>Ver ficha</span>
        </button>
      )}

      {canManageLockAndDelete && (
        <>
          <button
            type="button"
            role="menuitem"
            data-testid="token-ctx-toggle-lock"
            onClick={() => {
              onToggleLock();
              onClose();
            }}
            className="w-full px-2.5 py-2 rounded-lg text-left font-medium text-[#E8E1D2] hover:bg-[#2C281F] hover:text-[#E3CB80] flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            {token.bloqueado ? (
              <>
                <Unlock className="w-3.5 h-3.5 text-[#E3CB80] shrink-0" />
                <span>Desbloquear</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-[#989080] shrink-0" />
                <span>Bloquear</span>
              </>
            )}
          </button>

          <div className="h-px bg-[#373126] my-0.5" />

          <button
            type="button"
            role="menuitem"
            data-testid="token-ctx-delete"
            onClick={() => {
              onDelete();
              onClose();
            }}
            className="w-full px-2.5 py-2 rounded-lg text-left font-medium text-[#E8E1D2] hover:bg-[#843F3A] flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#E8E1D2] shrink-0" />
            <span>Apagar</span>
          </button>
        </>
      )}
    </div>
  );
};
