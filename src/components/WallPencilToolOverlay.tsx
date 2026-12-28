import React, { useState } from 'react';
import {
  Pencil,
  Check,
  X,
  Undo2,
  Magnet,
  SlidersHorizontal,
  Grid,
  Minus,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';
import type { WallPencilConfig } from '../utils/wallPencilEngine.ts';

export type WallDrawSubMode = 'pencil' | 'line';

interface WallPencilToolOverlayProps {
  sidebarOpen?: boolean;
  subMode: WallDrawSubMode;
  onChangeSubMode: (mode: WallDrawSubMode) => void;
  config: WallPencilConfig;
  onChangeConfig: (next: WallPencilConfig) => void;
  strokeCount: number;
  previewSegmentCount: number;
  hasBackgroundImage: boolean;
  canUndoCommittedBatch: boolean;
  onConcludeStrokes: () => void;
  onUndoLastStroke: () => void;
  onCancelStrokes: () => void;
  onUndoCommittedWalls: () => void;
}

export const WallPencilToolOverlay: React.FC<WallPencilToolOverlayProps> = ({
  sidebarOpen = true,
  subMode,
  onChangeSubMode,
  config,
  onChangeConfig,
  strokeCount,
  previewSegmentCount,
  hasBackgroundImage,
  canUndoCommittedBatch,
  onConcludeStrokes,
  onUndoLastStroke,
  onCancelStrokes,
  onUndoCommittedWalls,
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div
      data-testid="wall-pencil-tool-overlay"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`fixed top-[68px] mx-auto z-40 max-w-[560px] bg-[#211E18]/96 border border-[#C4A657]/60 rounded-2xl shadow-2xl px-3.5 py-2.5 text-xs text-[#E8E1D2] backdrop-blur-md transition-all ${
        sidebarOpen ? 'left-3 right-3 lg:left-[300px] lg:right-[478px]' : 'left-3 right-3 lg:left-[300px] lg:right-[76px]'
      }`}
    >
      {/* Top Row: Mode Switcher + Main Action Buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 bg-[#100F0D] p-1 rounded-xl border border-[#373126]">
          <button
            type="button"
            data-testid="wall-submode-pencil-btn"
            onClick={() => onChangeSubMode('pencil')}
            className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subMode === 'pencil'
                ? 'bg-[#C4A657] text-[#100F0D] shadow'
                : 'text-[#989080] hover:text-[#E8E1D2]'
            }`}
            title="Modo Lápis: risque livremente com pré-visualização transparente e clique em Concluir"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Lápis (Riscar e Concluir)</span>
          </button>

          <button
            type="button"
            data-testid="wall-submode-line-btn"
            onClick={() => onChangeSubMode('line')}
            className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
              subMode === 'line'
                ? 'bg-[#C4A657] text-[#100F0D] shadow'
                : 'text-[#989080] hover:text-[#E8E1D2]'
            }`}
            title="Modo Linha Reta livre: clique e arraste para criar 1 parede reta na hora"
          >
            <Minus className="w-3.5 h-3.5" />
            <span>Linha Reta</span>
          </button>
        </div>

        {/* Action Buttons for Pencil Mode */}
        <div className="flex items-center gap-1.5">
          {subMode === 'pencil' && (
            <>
              <button
                type="button"
                data-testid="wall-pencil-conclude-btn"
                disabled={previewSegmentCount === 0}
                onClick={onConcludeStrokes}
                className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  previewSegmentCount > 0
                    ? 'bg-[#547C55] hover:bg-[#547C55]/90 text-[#E8E1D2] shadow-lg'
                    : 'bg-[#2C281F] text-[#989080]/60 cursor-not-allowed'
                }`}
                title="Converter os rabiscos organizados em paredes definitivas no mapa"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>
                  Concluir{previewSegmentCount > 0 ? ` (${previewSegmentCount})` : ''}
                </span>
              </button>

              <button
                type="button"
                data-testid="wall-pencil-undo-stroke-btn"
                disabled={strokeCount === 0}
                onClick={onUndoLastStroke}
                className={`px-2.5 py-1.5 rounded-xl font-medium flex items-center gap-1 border transition-colors cursor-pointer ${
                  strokeCount > 0
                    ? 'bg-[#2C281F] hover:bg-[#373126] border-[#373126] text-[#E8E1D2]'
                    : 'bg-[#100F0D] border-[#373126] text-[#989080]/50 cursor-not-allowed'
                }`}
                title="Desfazer o último traço riscado antes de concluir"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Último traço</span>
              </button>

              <button
                type="button"
                data-testid="wall-pencil-cancel-btn"
                disabled={strokeCount === 0}
                onClick={onCancelStrokes}
                className={`px-2.5 py-1.5 rounded-xl font-medium flex items-center gap-1 border transition-colors cursor-pointer ${
                  strokeCount > 0
                    ? 'bg-[#843F3A]/35 hover:bg-[#843F3A] border-[#843F3A] text-[#E8E1D2]'
                    : 'bg-[#100F0D] border-[#373126] text-[#989080]/50 cursor-not-allowed'
                }`}
                title="Cancelar e limpar todos os traços atuais sem criar paredes"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancelar</span>
              </button>
            </>
          )}

          {canUndoCommittedBatch && (
            <button
              type="button"
              data-testid="wall-pencil-undo-batch-btn"
              onClick={onUndoCommittedWalls}
              className="px-2.5 py-1.5 rounded-xl font-medium flex items-center gap-1 bg-[#2C281F] hover:bg-[#373126] border border-[#C4A657]/55 text-[#E3CB80] transition-colors cursor-pointer"
              title="Desfazer a última conclusão de paredes (Ctrl+Z)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ctrl+Z</span>
            </button>
          )}

          {subMode === 'pencil' && (
            <button
              type="button"
              onClick={() => setShowAdvanced((p) => !p)}
              title="Mostrar/ocultar ajustes de organização do lápis"
              className="p-1.5 rounded-xl bg-[#2C281F] hover:bg-[#373126] text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
            >
              {showAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Status Hint Line */}
      <div className="mt-2 flex items-center justify-between text-[11px] text-[#989080]">
        <span>
          {subMode === 'pencil'
            ? strokeCount === 0
              ? 'Risque no mapa com pré-visualização transparente. Após concluir, arraste as bolinhas nas pontas livremente.'
              : `${strokeCount} traço(s) → ${previewSegmentCount} segmento(s) em pré-visualização. Clique em Concluir para editar as pontas.`
            : 'Arraste no mapa para criar paredes retas livres. Use as bolinhas nas pontas para ajustar sem agarrar no grid.'}
        </span>
      </div>

      {/* Collapsible Controls for the 5-Step Pipeline + Optional Magnetic Pencil */}
      {subMode === 'pencil' && showAdvanced && (
        <div className="mt-2.5 pt-2.5 border-t border-[#373126] space-y-2.5">
          {/* Row 1: Sliders */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="flex flex-col gap-1 bg-[#100F0D] border border-[#373126] rounded-xl p-2">
              <div className="flex items-center justify-between text-[10px] text-[#989080]">
                <span className="flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3 text-[#C4A657]" />
                  Simplificação
                </span>
                <span className="font-mono text-[#E3CB80]">
                  {config.simplifyToleranceSquares.toFixed(2)}q
                </span>
              </div>
              <input
                type="range"
                aria-label="Nível de simplificação"
                min={0.04}
                max={0.5}
                step={0.02}
                value={config.simplifyToleranceSquares}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    simplifyToleranceSquares: Number(e.target.value),
                  })
                }
                className="w-full accent-[#C4A657] cursor-pointer"
              />
            </label>

            <label className="flex flex-col gap-1 bg-[#100F0D] border border-[#373126] rounded-xl p-2">
              <div className="flex items-center justify-between text-[10px] text-[#989080]">
                <span>Ângulo Reto</span>
                <span className="font-mono text-[#E3CB80]">
                  {config.angleSnapToleranceDeg}°
                </span>
              </div>
              <input
                type="range"
                aria-label="Tolerância de ângulo"
                min={0}
                max={20}
                step={1}
                value={config.angleSnapToleranceDeg}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    angleSnapToleranceDeg: Number(e.target.value),
                  })
                }
                className="w-full accent-[#C4A657] cursor-pointer"
              />
            </label>

            <label className="flex flex-col gap-1 bg-[#100F0D] border border-[#373126] rounded-xl p-2">
              <div className="flex items-center justify-between text-[10px] text-[#989080]">
                <span>Raio de Encaixe</span>
                <span className="font-mono text-[#E3CB80]">
                  {config.weldRadiusSquares.toFixed(2)}q
                </span>
              </div>
              <input
                type="range"
                aria-label="Raio de encaixe (snap)"
                min={0.1}
                max={0.85}
                step={0.05}
                value={config.weldRadiusSquares}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    weldRadiusSquares: Number(e.target.value),
                  })
                }
                className="w-full accent-[#C4A657] cursor-pointer"
              />
            </label>

            <label className="flex flex-col gap-1 bg-[#100F0D] border border-[#373126] rounded-xl p-2">
              <div className="flex items-center justify-between text-[10px] text-[#989080]">
                <span>Tam. Mínimo</span>
                <span className="font-mono text-[#E3CB80]">
                  {config.minSegmentLengthSquares.toFixed(2)}q
                </span>
              </div>
              <input
                type="range"
                aria-label="Tamanho mínimo de segmento"
                min={0.15}
                max={1.0}
                step={0.05}
                value={config.minSegmentLengthSquares}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    minSegmentLengthSquares: Number(e.target.value),
                  })
                }
                className="w-full accent-[#C4A657] cursor-pointer"
              />
            </label>
          </div>

          {/* Row 2: Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#100F0D] border border-[#373126] text-[11px] text-[#E8E1D2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.snapToGrid}
                  onChange={(e) =>
                    onChangeConfig({ ...config, snapToGrid: e.target.checked })
                  }
                  className="rounded border-[#373126] accent-[#C4A657]"
                />
                <Grid className="w-3 h-3 text-[#C4A657]" />
                <span>Alinhar ao grid</span>
              </label>

              <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#100F0D] border border-[#373126] text-[11px] text-[#E8E1D2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.snap45Deg}
                  onChange={(e) =>
                    onChangeConfig({ ...config, snap45Deg: e.target.checked })
                  }
                  className="rounded border-[#373126] accent-[#C4A657]"
                />
                <span>Diagonais 45°</span>
              </label>

              <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#100F0D] border border-[#373126] text-[11px] text-[#E8E1D2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.forceStraightLine}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      forceStraightLine: e.target.checked,
                    })
                  }
                  className="rounded border-[#373126] accent-[#C4A657]"
                />
                <span>Forçar linha reta (ou Shift)</span>
              </label>
            </div>

            {/* Optional Magnetic Pencil */}
            <div className="flex items-center gap-2 bg-[#100F0D] border border-[#373126] rounded-lg px-2.5 py-1">
              <label
                className="flex items-center gap-1.5 text-[11px] text-[#E8E1D2] cursor-pointer"
                title={
                  hasBackgroundImage
                    ? 'Puxa levemente o traço para a borda escura/contraste da imagem do mapa apenas ao redor do cursor'
                    : 'Adicione uma imagem de mapa à cena para usar o ajuste magnético de borda local'
                }
              >
                <input
                  type="checkbox"
                  data-testid="wall-pencil-magnetic-toggle"
                  checked={config.magneticEnabled}
                  onChange={(e) =>
                    onChangeConfig({
                      ...config,
                      magneticEnabled: e.target.checked,
                    })
                  }
                  className="rounded border-[#373126] accent-[#C4A657]"
                />
                <Magnet className="w-3.5 h-3.5 text-[#C4A657]" />
                <span>Lápis Magnético</span>
              </label>

              {config.magneticEnabled && (
                <div className="flex items-center gap-1.5 pl-1 border-l border-[#373126]">
                  <input
                    type="range"
                    aria-label="Raio do lápis magnético"
                    min={6}
                    max={28}
                    step={2}
                    value={config.magneticRadiusPx}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        magneticRadiusPx: Number(e.target.value),
                      })
                    }
                    className="w-16 accent-[#C4A657] cursor-pointer"
                  />
                  <span className="text-[10px] font-mono text-[#E3CB80]">
                    {config.magneticRadiusPx}px
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
