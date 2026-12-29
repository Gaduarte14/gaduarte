import React from 'react';
import {
  Pencil,
  Minus,
  MoveUpRight,
  Square,
  Circle,
  Triangle,
  Cone,
  Eraser,
  Trash2,
  Ruler,
  PaintBucket,
  X,
  Pipette,
  Move,
  Magnet,
} from 'lucide-react';
import {
  DRAW_COLOR_SWATCHES,
  STROKE_WIDTH_PRESETS,
  type DrawBrushMode,
  type DrawStrokeStyle,
  type DrawStyleConfig,
} from '../utils/drawingEngine.ts';

interface DrawToolOverlayProps {
  sidebarOpen?: boolean;
  playersPanelOpen?: boolean;
  styleConfig: DrawStyleConfig;
  onChangeStyle: (next: DrawStyleConfig) => void;
  drawingCount: number;
  selectedDrawingId: string | null;
  onDeleteSelected: () => void;
  onClearAllDrawings: () => void;
  onCloseTool: () => void;
}

const TOOL_MODES: {
  id: DrawBrushMode;
  label: string;
  title: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'move', label: 'Mover', title: 'Selecionar e mover riscos ou formatos pelo mapa', icon: Move },
  { id: 'freehand', label: 'Livre', title: 'Lápis livre', icon: Pencil },
  { id: 'line', label: 'Linha', title: 'Linha reta (Shift trava 45°)', icon: Minus },
  { id: 'arrow', label: 'Seta', title: 'Seta tática (Shift trava 45°)', icon: MoveUpRight },
  { id: 'rect', label: 'Quadrado', title: 'Retângulo / Quadrado (Shift)', icon: Square },
  { id: 'circle', label: 'Círculo', title: 'Elipse / Círculo (Shift)', icon: Circle },
  { id: 'triangle', label: 'Triângulo', title: 'Triângulo (Shift)', icon: Triangle },
  { id: 'cone', label: 'Cone', title: 'Cone de magia (5e)', icon: Cone },
  { id: 'eraser', label: 'Borracha', title: 'Clique ou arraste para apagar riscos e formas', icon: Eraser },
];

const STROKE_STYLES: { id: DrawStrokeStyle; label: string; title: string }[] = [
  { id: 'solid', label: 'Sólido', title: 'Traço contínuo normal' },
  { id: 'dashed', label: 'Tracejado', title: 'Traço tracejado' },
  { id: 'dotted', label: 'Pontilhado', title: 'Traço pontilhado' },
  { id: 'marker', label: 'Marcador', title: 'Marca-texto semitransparente' },
];

export const DrawToolOverlay: React.FC<DrawToolOverlayProps> = ({
  sidebarOpen = true,
  playersPanelOpen = true,
  styleConfig,
  onChangeStyle,
  drawingCount,
  selectedDrawingId,
  onDeleteSelected,
  onClearAllDrawings,
  onCloseTool,
}) => {
  const isClosedShapeMode =
    styleConfig.mode === 'rect' ||
    styleConfig.mode === 'circle' ||
    styleConfig.mode === 'triangle' ||
    styleConfig.mode === 'cone';
  const isEraser = styleConfig.mode === 'eraser';
  const isMoveMode = styleConfig.mode === 'move';

  return (
    <div
      data-testid="draw-tool-overlay"
      role="toolbar"
      aria-label="Ferramentas de Desenho e Formatos Táticos"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`fixed top-[68px] z-40 pointer-events-none flex justify-center transition-all ${
        playersPanelOpen
          ? sidebarOpen
            ? 'left-3 right-3 lg:left-[300px] lg:right-[488px]'
            : 'left-3 right-3 lg:left-[300px] lg:right-[84px]'
          : sidebarOpen
            ? 'left-3 right-3 lg:left-[16px] lg:right-[488px]'
            : 'left-3 right-3 lg:left-[16px] lg:right-[84px]'
      }`}
    >
      <div className="pointer-events-auto w-fit max-w-full min-w-0 bg-[#211E18]/96 backdrop-blur-md border border-[#C4A657]/60 rounded-2xl shadow-2xl px-2.5 py-2 text-xs text-[#E8E1D2] flex flex-col gap-1.5">
        {/* Row 1: Freehand, Preset Shapes, Eraser, Clear All, Close */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-0.5 bg-[#100F0D] p-0.5 rounded-xl border border-[#373126] min-w-0">
            {TOOL_MODES.map((item) => {
              const Icon = item.icon;
              const isActive = styleConfig.mode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`draw-mode-${item.id}`}
                  onClick={() => onChangeStyle({ ...styleConfig, mode: item.id })}
                  title={item.title}
                  aria-label={item.label}
                  className={`px-1.5 py-1 rounded-lg font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? item.id === 'eraser'
                        ? 'bg-[#843F3A] text-[#E8E1D2] shadow'
                        : 'bg-[#C4A657] text-[#100F0D] shadow'
                      : 'text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden 2xl:inline text-[10.5px] leading-none">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0 ml-auto">
            {selectedDrawingId && (
              <button
                type="button"
                data-testid="draw-delete-selected-btn"
                onClick={onDeleteSelected}
                title="Apagar desenho selecionado"
                className="px-2 py-1 rounded-lg border bg-[#843F3A] border-[#843F3A] text-[#E8E1D2] text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer hover:brightness-110 transition-all"
              >
                <Trash2 className="w-3 h-3" />
                <span>Apagar</span>
              </button>
            )}

            <button
              type="button"
              data-testid="draw-clear-all-btn"
              disabled={drawingCount === 0}
              onClick={onClearAllDrawings}
              title="Apagar todos os riscos e formas desta cena"
              className={`px-2 py-1 rounded-lg border text-[10.5px] font-medium flex items-center gap-1 transition-colors ${
                drawingCount > 0
                  ? 'bg-[#843F3A]/35 hover:bg-[#843F3A] border-[#843F3A] text-[#E8E1D2] cursor-pointer'
                  : 'bg-[#100F0D] border-[#373126] text-[#989080]/40 cursor-not-allowed'
              }`}
            >
              <Trash2 className="w-3 h-3" />
              <span>Limpar ({drawingCount})</span>
            </button>

            <button
              type="button"
              data-testid="draw-close-tool-btn"
              onClick={onCloseTool}
              aria-label="Fechar ferramenta de desenho"
              title="Voltar para a ferramenta Mão"
              className="p-1.5 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Color, Stroke Width, Brush Type, Fill, Dimensions & Magnetic Grid Snap */}
        {isMoveMode ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#E3CB80] px-1">
            <span className="flex items-center gap-1.5">
              <Move className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
              Clique e arraste qualquer formato ou risco para mover. Segure Alt para soltar do grid.
            </span>
            <button
              type="button"
              data-testid="draw-toggle-snap"
              onClick={() =>
                onChangeStyle({ ...styleConfig, snapToGrid: !styleConfig.snapToGrid })
              }
              title="Grudar levemente no grid ao mover ou desenhar formatos"
              className={`px-2 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0 ${
                styleConfig.snapToGrid
                  ? 'bg-[#C4A657]/25 border-[#C4A657] text-[#E3CB80]'
                  : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
              }`}
            >
              <Magnet className="w-3 h-3" />
              <span>Grid: {styleConfig.snapToGrid ? 'Ligado' : 'Livre'}</span>
            </button>
          </div>
        ) : !isEraser ? (
          <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 min-w-0">
            {/* Colors */}
            <div className="flex items-center gap-1 bg-[#100F0D]/80 px-2 py-1 rounded-xl border border-[#373126]">
              {DRAW_COLOR_SWATCHES.map((swatch) => {
                const selected =
                  styleConfig.color.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    data-testid={`draw-color-${swatch.hex.replace('#', '').toLowerCase()}`}
                    aria-label={`Cor ${swatch.label}`}
                    title={swatch.label}
                    onClick={() => onChangeStyle({ ...styleConfig, color: swatch.hex })}
                    style={{ backgroundColor: swatch.hex }}
                    className={`w-4 h-4 rounded-full border transition-transform cursor-pointer ${
                      selected
                        ? 'scale-125 border-[#E8E1D2] ring-2 ring-[#C4A657]/70'
                        : 'border-[#373126] hover:scale-110'
                    }`}
                  />
                );
              })}

              <label
                title="Escolher outra cor"
                className="relative w-5 h-5 rounded-full bg-[#2C281F] border border-[#C4A657]/50 flex items-center justify-center cursor-pointer hover:bg-[#373126] ml-0.5"
              >
                <Pipette className="w-2.5 h-2.5 text-[#E3CB80]" />
                <input
                  type="color"
                  data-testid="draw-custom-color-input"
                  aria-label="Cor personalizada do lápis"
                  value={styleConfig.color}
                  onChange={(e) =>
                    onChangeStyle({ ...styleConfig, color: e.target.value })
                  }
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
            </div>

            {/* Stroke Width */}
            <div className="flex items-center gap-1 bg-[#100F0D]/80 px-2 py-1 rounded-xl border border-[#373126]">
              <span className="text-[10px] font-semibold text-[#989080] mr-0.5">
                Grossura
              </span>
              {STROKE_WIDTH_PRESETS.map((w) => {
                const active = styleConfig.strokeWidth === w;
                return (
                  <button
                    key={w}
                    type="button"
                    data-testid={`draw-width-${w}`}
                    onClick={() => onChangeStyle({ ...styleConfig, strokeWidth: w })}
                    title={`${w}px`}
                    className={`w-5 h-5 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#C4A657]/25 border border-[#C4A657]'
                        : 'hover:bg-[#2C281F] border border-transparent'
                    }`}
                  >
                    <span
                      className="rounded-full bg-[#E8E1D2]"
                      style={{
                        width: `${Math.min(14, Math.max(4, w + 2))}px`,
                        height: `${Math.min(10, Math.max(2, Math.round(w * 0.7)))}px`,
                      }}
                    />
                  </button>
                );
              })}
              <input
                type="range"
                data-testid="draw-width-slider"
                aria-label="Grossura do lápis em pixels"
                min={1}
                max={32}
                step={1}
                value={styleConfig.strokeWidth}
                onChange={(e) =>
                  onChangeStyle({
                    ...styleConfig,
                    strokeWidth: Number(e.target.value),
                  })
                }
                className="w-14 accent-[#C4A657] cursor-pointer"
              />
              <span
                data-testid="draw-width-value"
                className="text-[10px] font-mono text-[#E3CB80] w-7 text-right"
              >
                {styleConfig.strokeWidth}px
              </span>
            </div>

            {/* Stroke Type / Style */}
            <div className="flex items-center gap-0.5 bg-[#100F0D]/80 p-0.5 rounded-xl border border-[#373126]">
              {STROKE_STYLES.map((st) => {
                const active = styleConfig.strokeStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    data-testid={`draw-style-${st.id}`}
                    title={st.title}
                    onClick={() => onChangeStyle({ ...styleConfig, strokeStyle: st.id })}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#C4A657] text-[#100F0D]'
                        : 'text-[#989080] hover:text-[#E8E1D2]'
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>

            {/* Fill & Ft Dimension Toggles */}
            <div className="flex items-center gap-1.5">
              {isClosedShapeMode && (
                <button
                  type="button"
                  data-testid="draw-toggle-fill"
                  onClick={() =>
                    onChangeStyle({ ...styleConfig, filled: !styleConfig.filled })
                  }
                  title="Preencher o interior do formato"
                  className={`px-2 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                    styleConfig.filled
                      ? 'bg-[#C4A657]/25 border-[#C4A657] text-[#E3CB80]'
                      : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <PaintBucket className="w-3 h-3" />
                  <span>Preencher</span>
                </button>
              )}

              {styleConfig.mode !== 'freehand' && (
                <button
                  type="button"
                  data-testid="draw-toggle-dimensions"
                  onClick={() =>
                    onChangeStyle({
                      ...styleConfig,
                      showDimensions: !styleConfig.showDimensions,
                    })
                  }
                  title="Mostrar medida em ft nos formatos prontos"
                  className={`px-2 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                    styleConfig.showDimensions
                      ? 'bg-[#547C55]/30 border-[#547C55] text-[#E8E1D2]'
                      : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <Ruler className="w-3 h-3" />
                  <span>Medidas</span>
                </button>
              )}

              {styleConfig.mode !== 'freehand' && (
                <button
                  type="button"
                  data-testid="draw-toggle-snap"
                  onClick={() =>
                    onChangeStyle({
                      ...styleConfig,
                      snapToGrid: !styleConfig.snapToGrid,
                    })
                  }
                  title="Grudar levemente no grid ao desenhar ou mover (segure Alt para soltar)"
                  className={`px-2 py-1 rounded-xl border text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                    styleConfig.snapToGrid
                      ? 'bg-[#C4A657]/25 border-[#C4A657] text-[#E3CB80]'
                      : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <Magnet className="w-3 h-3" />
                  <span>Grid</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-[11px] text-[#E3CB80] px-1">
            <span className="flex items-center gap-1.5">
              <Eraser className="w-3.5 h-3.5 text-[#843F3A] shrink-0" />
              Clique ou passe arrastando sobre qualquer risco ou formato para apagar.
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
