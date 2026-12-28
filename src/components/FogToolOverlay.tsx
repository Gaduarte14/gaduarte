import React from 'react';
import {
  CloudFog,
  Pencil,
  Square,
  Pentagon,
  Eraser,
  Globe,
  Undo2,
  Trash2,
  Check,
  X,
  AlertCircle,
} from 'lucide-react';
import type { FogPencilClosureResult } from '../utils/tacticalControlsEngine.ts';

export type FogBrushMode = 'add-pencil' | 'add-rect' | 'add-poly' | 'cut-rect';

interface FogToolOverlayProps {
  sidebarOpen?: boolean;
  playersPanelOpen?: boolean;
  brushMode: FogBrushMode;
  onChangeBrushMode: (mode: FogBrushMode) => void;
  fullMapFogActive: boolean;
  onToggleFullMapFog: () => void;
  manualAreaCount: number;
  polyVertexCount: number;
  onFinishPolygon: () => void;
  onCancelPolygon: () => void;
  pencilHasStroke: boolean;
  pencilClosure: FogPencilClosureResult;
  onConcludePencil: () => void;
  onCancelPencil: () => void;
  onUndoLastArea: () => void;
  onClearAllAreas: () => void;
  onCloseTool: () => void;
}

export const FogToolOverlay: React.FC<FogToolOverlayProps> = ({
  sidebarOpen = true,
  playersPanelOpen = true,
  brushMode,
  onChangeBrushMode,
  fullMapFogActive,
  onToggleFullMapFog,
  manualAreaCount,
  polyVertexCount,
  onFinishPolygon,
  onCancelPolygon,
  pencilHasStroke,
  pencilClosure,
  onConcludePencil,
  onCancelPencil,
  onUndoLastArea,
  onClearAllAreas,
  onCloseTool,
}) => {
  return (
    <div
      data-testid="fog-tool-overlay"
      role="toolbar"
      aria-label="Controles de Névoa por Área"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`fixed top-[68px] z-40 pointer-events-none flex justify-center transition-all ${
        playersPanelOpen
          ? sidebarOpen
            ? 'left-3 right-3 lg:left-[288px] lg:right-[486px]'
            : 'left-3 right-3 lg:left-[288px] lg:right-[84px]'
          : sidebarOpen
            ? 'left-3 right-3 lg:left-[16px] lg:right-[486px]'
            : 'left-3 right-3 lg:left-[16px] lg:right-[84px]'
      }`}
    >
      <div className="pointer-events-auto bg-[#211E18]/96 border border-[#C4A657]/60 rounded-2xl shadow-2xl px-3 py-2 text-xs text-[#E8E1D2] flex flex-col gap-2 max-w-[740px]">
        {/* Row 1: Area Fog Sub-Tools + Full-Map Toggle + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 bg-[#100F0D] p-1 rounded-xl border border-[#373126]">
            <button
              type="button"
              data-testid="fog-mode-add-pencil"
              onClick={() => onChangeBrushMode('add-pencil')}
              className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                brushMode === 'add-pencil'
                  ? 'bg-[#C4A657] text-[#100F0D] shadow'
                  : 'text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Circule a área no mapa com o lápis e feche na ponta inicial para virar névoa"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Lápis (Circular)</span>
            </button>

            <button
              type="button"
              data-testid="fog-mode-add-rect"
              onClick={() => onChangeBrushMode('add-rect')}
              className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                brushMode === 'add-rect'
                  ? 'bg-[#C4A657] text-[#100F0D] shadow'
                  : 'text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Arraste no mapa para colocar névoa em retângulo na área selecionada"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Retângulo</span>
            </button>

            <button
              type="button"
              data-testid="fog-mode-add-poly"
              onClick={() => onChangeBrushMode('add-poly')}
              className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                brushMode === 'add-poly'
                  ? 'bg-[#C4A657] text-[#100F0D] shadow'
                  : 'text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Clique nos cantos de uma sala para criar névoa em formato livre"
            >
              <Pentagon className="w-3.5 h-3.5" />
              <span>Polígono</span>
            </button>

            <button
              type="button"
              data-testid="fog-mode-cut-rect"
              onClick={() => onChangeBrushMode('cut-rect')}
              className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                brushMode === 'cut-rect'
                  ? 'bg-[#547C55] text-[#E8E1D2] shadow'
                  : 'text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Arraste para recortar e revelar uma área coberta pela névoa"
            >
              <Eraser className="w-3.5 h-3.5" />
              <span>Revelar</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="fog-toggle-fullmap-btn"
              onClick={onToggleFullMapFog}
              className={`px-2.5 py-1.5 rounded-xl font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                fullMapFogActive
                  ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80]'
                  : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Ativar ou desativar a névoa escura no mapa inteiro"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Mapa Inteiro: {fullMapFogActive ? 'Ligado' : 'Desligado'}</span>
            </button>

            <button
              type="button"
              data-testid="fog-undo-area-btn"
              disabled={manualAreaCount === 0}
              onClick={onUndoLastArea}
              title="Desfazer última área de névoa"
              aria-label="Desfazer última área de névoa"
              className={`p-1.5 rounded-xl border transition-colors ${
                manualAreaCount > 0
                  ? 'bg-[#2C281F] hover:bg-[#373126] border-[#373126] text-[#E8E1D2] cursor-pointer'
                  : 'bg-[#100F0D] border-[#373126] text-[#989080]/40 cursor-not-allowed'
              }`}
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              data-testid="fog-clear-areas-btn"
              disabled={manualAreaCount === 0}
              onClick={onClearAllAreas}
              title="Remover todas as áreas manuais de névoa"
              className={`px-2 py-1.5 rounded-xl border text-[11px] font-medium flex items-center gap-1 transition-colors ${
                manualAreaCount > 0
                  ? 'bg-[#843F3A]/35 hover:bg-[#843F3A] border-[#843F3A] text-[#E8E1D2] cursor-pointer'
                  : 'bg-[#100F0D] border-[#373126] text-[#989080]/40 cursor-not-allowed'
              }`}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar ({manualAreaCount})</span>
            </button>

            <button
              type="button"
              data-testid="fog-close-tool-btn"
              onClick={onCloseTool}
              aria-label="Fechar ferramenta de névoa"
              title="Voltar para a ferramenta Mão"
              className="p-1.5 rounded-xl bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Contextual Hint + Conclude / Cancel Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span
            data-testid="fog-pencil-status-text"
            className={`flex items-center gap-1.5 ${
              brushMode === 'add-pencil' && pencilHasStroke
                ? pencilClosure.isClosed
                  ? 'text-[#E8E1D2] font-semibold'
                  : 'text-[#E3CB80]'
                : 'text-[#989080]'
            }`}
          >
            {brushMode === 'add-pencil' && pencilHasStroke && !pencilClosure.isClosed ? (
              <AlertCircle className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
            ) : (
              <CloudFog
                className={`w-3.5 h-3.5 shrink-0 ${
                  brushMode === 'add-pencil' && pencilClosure.isClosed
                    ? 'text-[#547C55]'
                    : 'text-[#C4A657]'
                }`}
              />
            )}

            {brushMode === 'add-pencil' &&
              (!pencilHasStroke
                ? 'Circule no mapa a área desejada e feche o traço na ponta inicial para criar a névoa.'
                : pencilClosure.isClosed
                  ? 'Contorno fechado na ponta! Clique em Concluir para transformar em névoa.'
                  : 'Contorno aberto — continue o traço até encostar na ponta inicial para poder concluir.')}

            {brushMode === 'add-rect' &&
              'Clique e arraste no mapa para colocar névoa apenas naquela região.'}

            {brushMode === 'add-poly' &&
              (polyVertexCount < 3
                ? `Clique no mapa para marcar os cantos da névoa (${polyVertexCount} ponto${polyVertexCount === 1 ? '' : 's'}).`
                : `${polyVertexCount} pontos marcados — clique na ponta inicial ou em Fechar Forma.`)}

            {brushMode === 'cut-rect' &&
              'Clique e arraste sobre qualquer névoa para recortar e revelar a área.'}
          </span>

          {/* Pencil Conclude / Cancel Controls (Strictly disabled unless closed at starting tip!) */}
          {brushMode === 'add-pencil' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="fog-pencil-conclude-btn"
                disabled={!pencilClosure.isClosed}
                onClick={onConcludePencil}
                title={
                  pencilClosure.isClosed
                    ? 'Aplicar névoa na área circulada'
                    : 'Feche o traço na ponta inicial antes de concluir'
                }
                className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 transition-colors ${
                  pencilClosure.isClosed
                    ? 'bg-[#547C55] hover:bg-[#547C55]/90 text-[#E8E1D2] cursor-pointer shadow'
                    : 'bg-[#2C281F] text-[#989080]/50 border border-[#373126] cursor-not-allowed'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Concluir</span>
              </button>

              {pencilHasStroke && (
                <button
                  type="button"
                  data-testid="fog-pencil-cancel-btn"
                  onClick={onCancelPencil}
                  className="px-2 py-1 rounded-lg bg-[#2C281F] hover:bg-[#843F3A] border border-[#373126] text-[#E8E1D2] cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
              )}
            </div>
          )}

          {/* Polygon Finish / Cancel Controls */}
          {brushMode === 'add-poly' && polyVertexCount > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-testid="fog-finish-poly-btn"
                disabled={polyVertexCount < 3}
                onClick={onFinishPolygon}
                className={`px-2.5 py-1 rounded-lg font-bold flex items-center gap-1 ${
                  polyVertexCount >= 3
                    ? 'bg-[#547C55] hover:bg-[#547C55]/90 text-[#E8E1D2] cursor-pointer'
                    : 'bg-[#2C281F] text-[#989080]/50 cursor-not-allowed'
                }`}
              >
                <Check className="w-3 h-3" />
                <span>Fechar Forma</span>
              </button>
              <button
                type="button"
                data-testid="fog-cancel-poly-btn"
                onClick={onCancelPolygon}
                className="px-2 py-1 rounded-lg bg-[#2C281F] hover:bg-[#843F3A] text-[#E8E1D2] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
