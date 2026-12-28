import React, { useEffect, useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Copy,
  Italic,
  Minus,
  Plus,
  RotateCw,
  Square,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import type { MapDrawing } from '../types/vtt.ts';
import {
  MAP_TEXT_FONT_OPTIONS,
  MAP_TEXT_SWATCH_COLORS,
  normalizeMapTextStyle,
  type MapTextStyleConfig,
} from '../utils/tabletopPolish.ts';

interface MapTextStyleToolbarProps {
  activeToolIsText: boolean;
  selectedText: MapDrawing | null;
  draftStyle: MapTextStyleConfig;
  playersPanelOpen: boolean;
  sidebarOpen: boolean;
  focusInputTrigger: number;
  onChangeDraftStyle: (patch: Partial<MapTextStyleConfig>) => void;
  onUpdateSelectedText: (updated: MapDrawing) => void;
  onDuplicateSelectedText: (drawing: MapDrawing) => void;
  onDeleteSelectedText: (drawingId: string) => void;
  onCloseToolbar: () => void;
}

export const MapTextStyleToolbar: React.FC<MapTextStyleToolbarProps> = ({
  activeToolIsText,
  selectedText,
  draftStyle,
  playersPanelOpen,
  sidebarOpen,
  focusInputTrigger,
  onChangeDraftStyle,
  onUpdateSelectedText,
  onDuplicateSelectedText,
  onDeleteSelectedText,
  onCloseToolbar,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedText && focusInputTrigger > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [selectedText?.id, focusInputTrigger]);

  if (!activeToolIsText && !selectedText) {
    return null;
  }

  const effectiveStyle = selectedText
    ? normalizeMapTextStyle(selectedText)
    : normalizeMapTextStyle(draftStyle);

  const applyStylePatch = (patch: Partial<MapTextStyleConfig>) => {
    onChangeDraftStyle(patch);
    if (selectedText) {
      const merged = normalizeMapTextStyle({ ...effectiveStyle, ...patch });
      onUpdateSelectedText({
        ...selectedText,
        ...merged,
        espessura: merged.larguraBorda,
      });
    }
  };

  return (
    <div
      className={`fixed top-[68px] z-30 pointer-events-none flex justify-center transition-all ${
        playersPanelOpen
          ? sidebarOpen
            ? 'left-3 right-3 lg:left-[288px] lg:right-[486px]'
            : 'left-3 right-3 lg:left-[288px] lg:right-[84px]'
          : sidebarOpen
            ? 'left-3 right-3 lg:left-[16px] lg:right-[486px]'
            : 'left-3 right-3 lg:left-[16px] lg:right-[84px]'
      }`}
    >
      <div
        role="toolbar"
        aria-label="Controles da Ferramenta de Texto no Mapa"
        data-testid="map-text-style-toolbar"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="pointer-events-auto bg-[#211E18]/96 border border-[#373126] rounded-2xl shadow-2xl px-2.5 py-1.5 flex flex-col gap-1.5 text-xs text-[#E8E1D2] max-w-full"
      >
        {/* ROW 1: Text Content + Font + Size + Bold/Italic + Align + Close */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <div className="flex items-center gap-1.5 pr-1.5 border-r border-[#373126]">
            <div className="w-6 h-6 rounded-lg bg-[#C4A657]/20 border border-[#C4A657]/60 flex items-center justify-center text-[#E3CB80] shrink-0">
              <Type className="w-3.5 h-3.5" />
            </div>
            {selectedText ? (
              <input
                ref={inputRef}
                type="text"
                data-testid="map-text-content-input"
                aria-label="Conteúdo do texto no mapa"
                value={selectedText.texto ?? ''}
                placeholder="Digite o texto..."
                onChange={(e) =>
                  onUpdateSelectedText({
                    ...selectedText,
                    texto: e.target.value,
                  })
                }
                className="w-32 sm:w-36 bg-[#100F0D] border border-[#C4A657]/60 focus:border-[#E3CB80] rounded-lg px-2 py-1 text-xs font-medium text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
              />
            ) : (
              <span className="text-[11px] font-medium text-[#E3CB80] whitespace-nowrap">
                Clique no mapa para inserir texto
              </span>
            )}
          </div>

          {/* Font Family Selector */}
          <select
            aria-label="Tipo de fonte do texto"
            data-testid="map-text-font-select"
            value={effectiveStyle.fonteFamilia}
            onChange={(e) => applyStylePatch({ fonteFamilia: e.target.value })}
            className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-1.5 py-1 text-[11px] text-[#E8E1D2] focus:outline-none cursor-pointer max-w-[126px]"
            title="Tipo de letra (Fonte)"
          >
            {MAP_TEXT_FONT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#100F0D] text-[#E8E1D2]">
                {opt.label}
              </option>
            ))}
          </select>

          {/* Font Size */}
          <div className="flex items-center gap-0.5 bg-[#100F0D] border border-[#373126] rounded-lg px-1 py-0.5">
            <button
              type="button"
              aria-label="Diminuir tamanho da fonte"
              onClick={() =>
                applyStylePatch({ tamanhoFonte: Math.max(10, effectiveStyle.tamanhoFonte - 2) })
              }
              className="w-5 h-5 rounded hover:bg-[#2C281F] text-[#E3CB80] flex items-center justify-center cursor-pointer"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="number"
              aria-label="Tamanho da fonte em pixels"
              data-testid="map-text-size-input"
              min={10}
              max={140}
              value={effectiveStyle.tamanhoFonte}
              onChange={(e) =>
                applyStylePatch({ tamanhoFonte: Number(e.target.value) || 24 })
              }
              className="w-9 text-center font-mono text-[11px] bg-transparent text-[#E3CB80] focus:outline-none tabular-nums"
            />
            <span className="text-[10px] text-[#989080] pr-0.5">px</span>
            <button
              type="button"
              aria-label="Aumentar tamanho da fonte"
              onClick={() =>
                applyStylePatch({ tamanhoFonte: Math.min(140, effectiveStyle.tamanhoFonte + 2) })
              }
              className="w-5 h-5 rounded hover:bg-[#2C281F] text-[#E3CB80] flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* Bold & Italic */}
          <div className="flex items-center gap-0.5 bg-[#100F0D] border border-[#373126] rounded-lg p-0.5">
            <button
              type="button"
              aria-label="Negrito"
              aria-pressed={effectiveStyle.negrito}
              onClick={() => applyStylePatch({ negrito: !effectiveStyle.negrito })}
              className={`p-1 rounded transition-colors cursor-pointer ${
                effectiveStyle.negrito
                  ? 'bg-[#C4A657] text-[#100F0D]'
                  : 'text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Negrito"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Itálico"
              aria-pressed={effectiveStyle.italico}
              onClick={() => applyStylePatch({ italico: !effectiveStyle.italico })}
              className={`p-1 rounded transition-colors cursor-pointer ${
                effectiveStyle.italico
                  ? 'bg-[#C4A657] text-[#100F0D]'
                  : 'text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Itálico"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Alignment */}
          <div className="flex items-center gap-0.5 bg-[#100F0D] border border-[#373126] rounded-lg p-0.5">
            {(
              [
                { id: 'left', icon: AlignLeft, label: 'Alinhar à esquerda' },
                { id: 'center', icon: AlignCenter, label: 'Centralizar texto' },
                { id: 'right', icon: AlignRight, label: 'Alinhar à direita' },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = effectiveStyle.alinhamentoTexto === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-label={opt.label}
                  aria-pressed={active}
                  onClick={() => applyStylePatch({ alinhamentoTexto: opt.id })}
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#C4A657] text-[#100F0D]'
                      : 'text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                  title={opt.label}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onCloseToolbar}
            aria-label="Fechar barra de edição de texto"
            title="Concluir edição de texto"
            className="p-1.5 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* ROW 2: Text Color + Border/Outline Color & Thickness + Background Box + Rotation + Actions */}
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 border-t border-[#373126]/80">
          {/* Text Color */}
          <div className="flex items-center gap-1">
            <label className="flex items-center gap-1 text-[11px] text-[#989080] cursor-pointer">
              <span>Cor:</span>
              <input
                type="color"
                aria-label="Cor do texto"
                data-testid="map-text-color-input"
                value={effectiveStyle.cor}
                onChange={(e) => applyStylePatch({ cor: e.target.value })}
                className="w-5 h-5 rounded border border-[#373126] bg-[#100F0D] cursor-pointer p-0.5"
              />
            </label>
            <div className="flex items-center gap-0.5">
              {MAP_TEXT_SWATCH_COLORS.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  aria-label={`Definir cor do texto para ${swatch}`}
                  onClick={() => applyStylePatch({ cor: swatch })}
                  className={`w-3.5 h-3.5 rounded-full border cursor-pointer transition-transform hover:scale-110 ${
                    effectiveStyle.cor.toLowerCase() === swatch.toLowerCase()
                      ? 'border-[#E3CB80] ring-1 ring-[#E3CB80]'
                      : 'border-[#373126]'
                  }`}
                  style={{ backgroundColor: swatch }}
                  title={`Cor ${swatch}`}
                />
              ))}
            </div>
          </div>

          <div className="w-px h-4 bg-[#373126]" />

          {/* Text Border (Outline / Stroke) */}
          <div className="flex items-center gap-1">
            <label className="flex items-center gap-1 text-[11px] text-[#989080] cursor-pointer">
              <span>Borda:</span>
              <input
                type="color"
                aria-label="Cor da borda do texto"
                data-testid="map-text-border-color-input"
                value={effectiveStyle.corBorda}
                onChange={(e) => applyStylePatch({ corBorda: e.target.value })}
                className="w-5 h-5 rounded border border-[#373126] bg-[#100F0D] cursor-pointer p-0.5"
              />
            </label>
            <div className="flex items-center gap-1 bg-[#100F0D] border border-[#373126] rounded-lg px-1.5 py-0.5">
              <input
                type="range"
                aria-label="Grossura da borda do texto"
                data-testid="map-text-border-width-slider"
                min={0}
                max={12}
                step={1}
                value={effectiveStyle.larguraBorda}
                onChange={(e) => applyStylePatch({ larguraBorda: Number(e.target.value) })}
                className="w-12 accent-[#C4A657] cursor-pointer"
                title="Grossura da borda"
              />
              <span className="text-[10px] font-mono text-[#E3CB80] w-6 text-right tabular-nums">
                {effectiveStyle.larguraBorda}px
              </span>
            </div>
          </div>

          <div className="w-px h-4 bg-[#373126]" />

          {/* Optional Background Box */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Alternar caixa de fundo do texto"
              aria-pressed={effectiveStyle.mostrarFundo}
              data-testid="map-text-bg-toggle"
              onClick={() => applyStylePatch({ mostrarFundo: !effectiveStyle.mostrarFundo })}
              className={`px-1.5 py-0.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                effectiveStyle.mostrarFundo
                  ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80]'
                  : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Exibir caixa de fundo atrás do texto"
            >
              <Square className="w-3 h-3" />
              <span>Fundo</span>
            </button>
            {effectiveStyle.mostrarFundo && (
              <>
                <input
                  type="color"
                  aria-label="Cor de fundo do texto"
                  value={effectiveStyle.corFundo}
                  onChange={(e) => applyStylePatch({ corFundo: e.target.value })}
                  className="w-5 h-5 rounded border border-[#373126] bg-[#100F0D] cursor-pointer p-0.5"
                  title="Cor da caixa de fundo"
                />
                <input
                  type="range"
                  aria-label="Opacidade do fundo do texto"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={effectiveStyle.opacidadeFundo}
                  onChange={(e) => applyStylePatch({ opacidadeFundo: Number(e.target.value) })}
                  className="w-10 accent-[#C4A657] cursor-pointer"
                  title={`Opacidade: ${Math.round(effectiveStyle.opacidadeFundo * 100)}%`}
                />
              </>
            )}
          </div>

          {/* Rotation */}
          <div
            className="flex items-center gap-0.5 bg-[#100F0D] border border-[#373126] rounded-lg px-1.5 py-0.5"
            title="Rotação do texto em graus"
          >
            <RotateCw className="w-3 h-3 text-[#989080]" />
            <input
              type="number"
              aria-label="Rotação do texto em graus"
              min={-180}
              max={180}
              step={5}
              value={effectiveStyle.rotacao}
              onChange={(e) => applyStylePatch({ rotacao: Number(e.target.value) || 0 })}
              className="w-8 text-center font-mono text-[11px] bg-transparent text-[#E3CB80] focus:outline-none tabular-nums"
            />
            <span className="text-[10px] text-[#989080]">°</span>
          </div>

          {/* Duplicate & Delete when a text is selected */}
          {selectedText && (
            <div className="flex items-center gap-1 pl-1 border-l border-[#373126]">
              <button
                type="button"
                aria-label="Duplicar texto selecionado"
                onClick={() => onDuplicateSelectedText(selectedText)}
                className="p-1.5 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#E8E1D2] hover:text-[#E3CB80] transition-colors cursor-pointer"
                title="Duplicar texto"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Excluir texto selecionado"
                data-testid="map-text-delete-btn"
                onClick={() => onDeleteSelectedText(selectedText.id)}
                className="p-1.5 rounded-lg bg-[#843F3A]/20 hover:bg-[#843F3A] border border-[#843F3A]/55 text-[#E8E1D2] transition-colors cursor-pointer"
                title="Excluir texto"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
