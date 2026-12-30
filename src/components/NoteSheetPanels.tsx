import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Coins,
  Dices,
  Flame,
  Heart,
  Plus,
  Shield,
  ShieldAlert,
  Sparkles,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CurrencyCoins,
  DamageDefenseType,
  DamageTypeKey,
  SheetFeatureEntry,
  SpellEntry,
} from '../types/vtt.ts';
import { DND_CONDITIONS } from '../utils/dndRules.ts';
import {
  DAMAGE_TYPES,
  DAMAGE_TYPE_MAP,
  getSheetDefenseForDamageType,
  sanitizeDamageDefenses,
  type DamageTypeInputEntry,
} from '../utils/damageTargeting.ts';
import {
  applyDamageToNoteSheet,
  type NoteSheetData,
} from '../utils/questPortalNotesEngine.ts';
import type { MultiDamageBreakdownResult } from '../utils/damageTargeting.ts';
import type { EffectApplicationReport } from '../utils/dano.ts';

// ============================================================================
// 1. PAINEL DE COMBATE & RESISTÊNCIAS (DENTRO DA ABA "1. NOTA & COMBATE")
// ============================================================================

interface NoteCombatStripProps {
  sheetData: NoteSheetData;
  noteTitle: string;
  onUpdateSheet: (updater: (prev: NoteSheetData) => NoteSheetData) => void;
  onRollFormula: (label: string, formula: string) => void;
  onOpenResistancesModal: () => void;
  onOpenDamageModal: () => void;
}

export const NoteCombatStrip: React.FC<NoteCombatStripProps> = ({
  sheetData,
  noteTitle,
  onUpdateSheet,
  onRollFormula,
  onOpenResistancesModal,
  onOpenDamageModal,
}) => {
  const hpPercent = Math.max(
    0,
    Math.min(100, (sheetData.pvAtual / Math.max(1, sheetData.pvMaximo)) * 100)
  );
  const hpBarColor =
    hpPercent > 50 ? 'bg-[#547C55]' : hpPercent > 25 ? 'bg-[#C4A657]' : 'bg-[#843F3A]';

  const savedDefenses = sanitizeDamageDefenses(sheetData.resistenciasDano);
  const savedDefenseEntries = DAMAGE_TYPES.filter((dt) => Boolean(savedDefenses[dt.key])).map(
    (dt) => ({
      meta: dt,
      defense: savedDefenses[dt.key]!,
    })
  );

  const toggleCondition = (condLabel: string) => {
    onUpdateSheet((prev) => {
      const exists = prev.condicoes.includes(condLabel);
      return {
        ...prev,
        condicoes: exists
          ? prev.condicoes.filter((c) => c !== condLabel)
          : [...prev.condicoes, condLabel],
      };
    });
  };

  return (
    <div
      data-testid="note-combat-strip"
      className="bg-[#181510] border-b border-[#373126] px-4 sm:px-5 py-3.5"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* COLUNA 1: CA, INICIATIVA, DESLOCAMENTO + PONTOS DE VIDA & APLICAR DANO */}
        <div className="lg:col-span-5 space-y-2.5">
          <div className="grid grid-cols-3 gap-2">
            {/* CA */}
            <div className="bg-[#2C281F] border border-[#373126] rounded-xl px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-[#E3CB80] flex items-center justify-center gap-1">
                <Shield className="w-3 h-3" /> CA
              </div>
              <input
                type="number"
                aria-label="Classe de Armadura da Nota"
                min={1}
                max={40}
                value={sheetData.classeArmadura}
                onChange={(e) => {
                  const val = Math.max(1, Number(e.target.value) || 10);
                  onUpdateSheet((prev) => ({ ...prev, classeArmadura: val }));
                }}
                className="w-full text-center text-lg font-bold text-[#E8E1D2] bg-transparent focus:outline-none font-mono mt-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>

            {/* INICIATIVA */}
            <div className="bg-[#2C281F] border border-[#373126] hover:border-[#C4A657]/60 rounded-xl px-2.5 py-2 text-center transition-colors">
              <button
                type="button"
                onClick={() => {
                  const sign = sheetData.iniciativaBonus >= 0 ? '+' : '';
                  onRollFormula(
                    `Iniciativa (${noteTitle})`,
                    `1d20${sign}${sheetData.iniciativaBonus}`
                  );
                }}
                className="text-[10px] font-bold uppercase text-[#E3CB80] hover:text-[#E8E1D2] flex items-center justify-center gap-1 w-full cursor-pointer"
                title="Clique para rolar Iniciativa"
              >
                <Dices className="w-3 h-3" /> Iniciativa
              </button>
              <input
                type="number"
                aria-label="Bônus de Iniciativa da Nota"
                value={sheetData.iniciativaBonus}
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  onUpdateSheet((prev) => ({ ...prev, iniciativaBonus: val }));
                }}
                className="w-full text-center text-lg font-bold text-[#E3CB80] bg-transparent focus:outline-none font-mono mt-0.5 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>

            {/* DESLOCAMENTO */}
            <div className="bg-[#2C281F] border border-[#373126] rounded-xl px-2.5 py-2 text-center">
              <div className="text-[10px] font-bold uppercase text-[#989080]">Desloc.</div>
              <input
                type="text"
                aria-label="Deslocamento da Nota"
                value={sheetData.deslocamento}
                onChange={(e) =>
                  onUpdateSheet((prev) => ({ ...prev, deslocamento: e.target.value }))
                }
                className="w-full text-center text-xs font-bold text-[#E8E1D2] bg-transparent focus:outline-none mt-1.5"
              />
            </div>
          </div>

          {/* PONTOS DE VIDA + APLICAR DANO */}
          <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Heart className="w-4 h-4 text-[#843F3A]" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#E3CB80]">
                  Pontos de Vida
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  data-testid="note-hp-display"
                  className="text-xs font-mono font-bold text-[#E8E1D2]"
                >
                  {sheetData.pvAtual}/{sheetData.pvMaximo}
                  {sheetData.pvTemporario > 0 ? ` (+${sheetData.pvTemporario} temp)` : ''}
                </span>
                <button
                  type="button"
                  data-testid="note-apply-damage-btn"
                  onClick={onOpenDamageModal}
                  className="px-2.5 py-1 rounded-lg bg-[#843F3A] hover:bg-[#9E4E48] text-[#E8E1D2] text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  title="Aplicar dano com checagem automática de resistências e imunidades"
                >
                  <Swords className="w-3 h-3" />
                  <span>Aplicar Dano</span>
                </button>
              </div>
            </div>

            {/* Barra de PV */}
            <div className="w-full h-2 bg-[#100F0D] rounded-full overflow-hidden border border-[#373126]">
              <div
                className={`h-full transition-all duration-300 ${hpBarColor}`}
                style={{ width: `${hpPercent}%` }}
              />
            </div>

            {/* Inputs PV Atual / Máximo / Temp */}
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[9px] uppercase text-[#989080] font-semibold">
                  PV Atuais
                </label>
                <input
                  type="number"
                  aria-label="PV Atuais da Nota"
                  min={0}
                  max={Math.max(1, sheetData.pvMaximo)}
                  value={sheetData.pvAtual}
                  onChange={(e) => {
                    const val = Math.max(
                      0,
                      Math.min(sheetData.pvMaximo, Number(e.target.value) || 0)
                    );
                    onUpdateSheet((prev) => ({ ...prev, pvAtual: val }));
                  }}
                  className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2 py-1 text-center font-mono text-sm font-bold text-[#E8E1D2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[9px] uppercase text-[#989080] font-semibold">
                  PV Totais
                </label>
                <input
                  type="number"
                  aria-label="PV Totais da Nota"
                  min={1}
                  value={sheetData.pvMaximo}
                  onChange={(e) => {
                    const maxVal = Math.max(1, Number(e.target.value) || 1);
                    onUpdateSheet((prev) => ({
                      ...prev,
                      pvMaximo: maxVal,
                      pvAtual: Math.min(prev.pvAtual, maxVal),
                    }));
                  }}
                  className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2 py-1 text-center font-mono text-sm font-bold text-[#E8E1D2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[9px] uppercase text-[#989080] font-semibold">
                  Temporários
                </label>
                <input
                  type="number"
                  aria-label="PV Temporários da Nota"
                  min={0}
                  value={sheetData.pvTemporario}
                  onChange={(e) => {
                    const tempVal = Math.max(0, Number(e.target.value) || 0);
                    onUpdateSheet((prev) => ({ ...prev, pvTemporario: tempVal }));
                  }}
                  className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2 py-1 text-center font-mono text-sm font-bold text-[#E3CB80] focus:outline-none"
                />
              </div>
            </div>

            {/* Testes Contra a Morte compactos */}
            <div className="flex items-center justify-between pt-1 border-t border-[#373126]/80 text-[10px]">
              <div className="flex items-center gap-1.5">
                <span className="text-[#547C55] font-bold uppercase">Sucessos:</span>
                {[1, 2, 3].map((i) => (
                  <button
                    key={`note-suc-${i}`}
                    type="button"
                    aria-label={`Sucesso contra morte ${i}`}
                    onClick={() =>
                      onUpdateSheet((prev) => ({
                        ...prev,
                        sucessosMorte: prev.sucessosMorte === i ? i - 1 : i,
                      }))
                    }
                    className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                      sheetData.sucessosMorte >= i
                        ? 'bg-[#547C55] border-[#547C55]'
                        : 'bg-[#100F0D] border-[#373126]'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[#843F3A] font-bold uppercase">Fracassos:</span>
                {[1, 2, 3].map((i) => (
                  <button
                    key={`note-fail-${i}`}
                    type="button"
                    aria-label={`Fracasso contra morte ${i}`}
                    onClick={() =>
                      onUpdateSheet((prev) => ({
                        ...prev,
                        fracassosMorte: prev.fracassosMorte === i ? i - 1 : i,
                      }))
                    }
                    className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                      sheetData.fracassosMorte >= i
                        ? 'bg-[#843F3A] border-[#843F3A]'
                        : 'bg-[#100F0D] border-[#373126]'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* COLUNA 2: RESISTÊNCIAS & IMUNIDADES (+) */}
        <div className="lg:col-span-4 bg-[#2C281F] border border-[#373126] rounded-xl p-3 flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#C4A657]" />
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#E3CB80]">
                Resistências
              </h4>
            </div>
            <button
              type="button"
              data-testid="note-resistances-add-btn"
              onClick={onOpenResistancesModal}
              aria-label="Adicionar resistências e imunidades na nota"
              title="Selecionar resistências e imunidades a dano"
              className="w-7 h-7 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] flex items-center justify-center font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div
            data-testid="note-resistances-list"
            className="flex-1 flex flex-wrap content-start gap-1.5 min-h-[76px]"
          >
            {savedDefenseEntries.length === 0 ? (
              <div className="w-full flex items-center justify-center text-center text-[11px] text-[#989080] py-4 px-2 border border-dashed border-[#373126] rounded-lg">
                Nenhuma resistência ou imunidade configurada. Clique no <strong className="mx-1 text-[#E3CB80]">+</strong> para adicionar.
              </div>
            ) : (
              savedDefenseEntries.map(({ meta, defense }) => (
                <span
                  key={meta.key}
                  data-testid={`note-defense-chip-${meta.key}`}
                  className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] font-semibold ${
                    defense === 'imunidade'
                      ? 'bg-[#843F3A]/20 border-[#843F3A]/70 text-[#E8E1D2]'
                      : 'bg-[#C4A657]/15 border-[#C4A657]/60 text-[#E3CB80]'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span>{meta.label}</span>
                  <span className="font-mono text-[10px] opacity-90">
                    {defense === 'imunidade' ? '(Imune · 0)' : '(Resist. · ½)'}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remover defesa de ${meta.label} da nota`}
                    onClick={() =>
                      onUpdateSheet((prev) => {
                        const nextDef = { ...sanitizeDamageDefenses(prev.resistenciasDano) };
                        delete nextDef[meta.key];
                        return { ...prev, resistenciasDano: nextDef };
                      })
                    }
                    className="text-[#989080] hover:text-[#E8E1D2] ml-0.5 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))
            )}
          </div>

          <div className="text-[10px] text-[#989080] leading-snug pt-1 border-t border-[#373126]/70">
            Checadas automaticamente ao usar <strong className="text-[#E8E1D2]">Aplicar Dano</strong> ou a tecla <strong className="text-[#E3CB80]">T</strong> no mapa.
          </div>
        </div>

        {/* COLUNA 3: CONDIÇÕES DE STATUS (D&D 5E) */}
        <div className="lg:col-span-3 bg-[#2C281F] border border-[#373126] rounded-xl p-3 flex flex-col space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#E3CB80]">
              Condições ({sheetData.condicoes.length})
            </span>
            {sheetData.condicoes.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateSheet((prev) => ({ ...prev, condicoes: [] }))}
                className="text-[10px] text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                Limpar
              </button>
            )}
          </div>

          <div className="flex flex-wrap content-start gap-1.5 flex-1 max-h-[156px] overflow-y-auto rp-scroll pr-1">
            {DND_CONDITIONS.map((cond) => {
              const active = sheetData.condicoes.includes(cond.label);
              return (
                <button
                  key={cond.key}
                  type="button"
                  onClick={() => toggleCondition(cond.label)}
                  title={`${cond.label} (${cond.englishName}): ${cond.resumo}`}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold border flex items-center gap-1 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#C4A657]/25 border-[#C4A657] text-[#E3CB80]'
                      : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <span>{cond.icon}</span>
                  <span>{cond.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. ABA "2. HABILIDADES & TALENTOS" (IGUAL À FICHA D&D 5E COM "+" E "!")
// ============================================================================

type FeatureCategoryKey = 'habilidadesClasse' | 'habilidadesSubclasse' | 'talentos';

interface NoteFeaturesTabProps {
  sheetData: NoteSheetData;
  onUpdateSheet: (updater: (prev: NoteSheetData) => NoteSheetData) => void;
}

export const NoteFeaturesTab: React.FC<NoteFeaturesTabProps> = ({
  sheetData,
  onUpdateSheet,
}) => {
  const [createCategory, setCreateCategory] = useState<FeatureCategoryKey | null>(null);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const [viewingFeature, setViewingFeature] = useState<{
    category: FeatureCategoryKey;
    entry: SheetFeatureEntry;
  } | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [isEditingFeature, setIsEditingFeature] = useState(false);

  const columns: Array<{ key: FeatureCategoryKey; title: string; subtitle: string }> = [
    {
      key: 'habilidadesClasse',
      title: 'Habilidades da Classe',
      subtitle: sheetData.classe || 'Recursos principais',
    },
    {
      key: 'habilidadesSubclasse',
      title: 'Habilidades da Subclasse',
      subtitle: sheetData.subclasse || 'Especialização',
    },
    {
      key: 'talentos',
      title: 'Talentos',
      subtitle: 'Talentos e dádivas',
    },
  ];

  const handleSaveNewFeature = (e: React.FormEvent) => {
    e.preventDefault();
    if (!createCategory || !newName.trim()) return;
    const entry: SheetFeatureEntry = {
      id: `note-feat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nome: newName.trim(),
      descricao: newDesc.trim() || 'Sem descrição cadastrada.',
    };
    onUpdateSheet((prev) => ({
      ...prev,
      [createCategory]: [...prev[createCategory], entry],
    }));
    setNewName('');
    setNewDesc('');
    setCreateCategory(null);
  };

  const handleUpdateViewingFeature = (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingFeature || !editName.trim()) return;
    const { category, entry } = viewingFeature;
    const updated: SheetFeatureEntry = {
      ...entry,
      nome: editName.trim(),
      descricao: editDesc.trim() || 'Sem descrição cadastrada.',
    };
    onUpdateSheet((prev) => ({
      ...prev,
      [category]: prev[category].map((item) => (item.id === entry.id ? updated : item)),
    }));
    setViewingFeature({ category, entry: updated });
    setIsEditingFeature(false);
  };

  const handleDeleteViewingFeature = () => {
    if (!viewingFeature) return;
    const { category, entry } = viewingFeature;
    onUpdateSheet((prev) => ({
      ...prev,
      [category]: prev[category].filter((item) => item.id !== entry.id),
    }));
    setViewingFeature(null);
    setIsEditingFeature(false);
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {columns.map((col) => {
          const items = sheetData[col.key];
          return (
            <div
              key={col.key}
              className="bg-[#2C281F] border border-[#373126] rounded-xl p-4 flex flex-col space-y-3"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#373126]">
                <div className="min-w-0">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80] truncate">
                    {col.title}
                  </h3>
                  <div className="text-[11px] text-[#989080] truncate">{col.subtitle}</div>
                </div>
                <button
                  type="button"
                  data-testid={`note-add-${col.key}`}
                  onClick={() => {
                    setCreateCategory(col.key);
                    setNewName('');
                    setNewDesc('');
                  }}
                  aria-label={`Adicionar em ${col.title}`}
                  className="w-7 h-7 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] flex items-center justify-center font-bold transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {items.length === 0 ? (
                <div className="text-xs text-[#989080] text-center py-8 border border-dashed border-[#373126] rounded-lg">
                  Nenhum item cadastrado. Clique no <strong className="text-[#E3CB80]">+</strong> para adicionar.
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 bg-[#100F0D] border border-[#373126] hover:border-[#C4A657]/50 rounded-lg px-3 py-2 transition-colors"
                    >
                      <span className="text-sm font-semibold text-[#E8E1D2] truncate">
                        {entry.nome}
                      </span>
                      <button
                        type="button"
                        aria-label={`Ver descrição de ${entry.nome}`}
                        onClick={() => {
                          setViewingFeature({ category: col.key, entry });
                          setEditName(entry.nome);
                          setEditDesc(entry.descricao);
                          setIsEditingFeature(false);
                        }}
                        className="w-6 h-6 rounded-full bg-[#C4A657]/20 hover:bg-[#C4A657] border border-[#C4A657]/60 text-[#E3CB80] hover:text-[#100F0D] font-bold text-xs flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                        title="Ver descrição"
                      >
                        !
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal "+" Criar Habilidade / Talento */}
      {createCategory && (
        <div
          className="fixed inset-0 z-[120] bg-[#100F0D]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-label="Adicionar habilidade na nota"
        >
          <form
            onSubmit={handleSaveNewFeature}
            className="w-full max-w-md bg-[#211E18] border border-[#C4A657]/50 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="bg-[#2C281F] px-5 py-3.5 border-b border-[#373126] flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#E3CB80]">
                {createCategory === 'habilidadesClasse'
                  ? 'Nova Habilidade da Classe'
                  : createCategory === 'habilidadesSubclasse'
                  ? 'Nova Habilidade da Subclasse'
                  : 'Novo Talento'}
              </h4>
              <button
                type="button"
                onClick={() => setCreateCategory(null)}
                className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase text-[#989080] mb-1">
                  Nome da Habilidade
                </label>
                <input
                  type="text"
                  aria-label="Nome da habilidade da nota"
                  required
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Ex.: Surto de Ação, Ataque Furtivo..."
                  className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-3 py-2 text-sm text-[#E8E1D2] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-[#989080] mb-1">
                  Descrição
                </label>
                <textarea
                  aria-label="Descrição da habilidade da nota"
                  rows={5}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Descreva os efeitos, alcance, usos por descanso..."
                  className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-3 py-2 text-sm text-[#E8E1D2] focus:outline-none resize-y"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateCategory(null)}
                  className="px-3.5 py-2 rounded-lg bg-[#2C281F] border border-[#373126] text-xs font-semibold text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal "!" Ver / Editar / Apagar Habilidade */}
      {viewingFeature && (
        <div
          className="fixed inset-0 z-[120] bg-[#100F0D]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-label={`Descrição: ${viewingFeature.entry.nome}`}
        >
          <div className="w-full max-w-md bg-[#211E18] border border-[#C4A657]/50 rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-[#2C281F] px-5 py-3.5 border-b border-[#373126] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-[#E3CB80] shrink-0" />
                <h4 className="text-sm font-bold text-[#E8E1D2] truncate">
                  {viewingFeature.entry.nome}
                </h4>
              </div>
              <button
                type="button"
                aria-label="Fechar descrição da habilidade"
                onClick={() => setViewingFeature(null)}
                className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isEditingFeature ? (
              <form onSubmit={handleUpdateViewingFeature} className="p-5 space-y-3">
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-3 py-2 text-sm text-[#E8E1D2] focus:outline-none"
                />
                <textarea
                  rows={5}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-3 py-2 text-sm text-[#E8E1D2] focus:outline-none resize-y"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditingFeature(false)}
                    className="px-3 py-1.5 rounded-lg bg-[#2C281F] text-xs text-[#989080] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold cursor-pointer"
                  >
                    Salvar Alterações
                  </button>
                </div>
              </form>
            ) : (
              <div className="p-5 space-y-4">
                <p className="text-sm text-[#E8E1D2] leading-relaxed whitespace-pre-wrap">
                  {viewingFeature.entry.descricao}
                </p>
                <div className="flex items-center justify-between pt-3 border-t border-[#373126]">
                  <button
                    type="button"
                    onClick={handleDeleteViewingFeature}
                    className="px-3 py-1.5 rounded-lg bg-[#843F3A]/20 hover:bg-[#843F3A] border border-[#843F3A]/60 text-xs font-semibold text-[#E8E1D2] flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Excluir
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsEditingFeature(true)}
                      className="px-3 py-1.5 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-xs font-semibold text-[#E3CB80] cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewingFeature(null)}
                      className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 3. ABA "3. MAGIAS & INVENTÁRIO" (MAGIAS COM "!", MOEDAS ALINHADAS, TRAÇO & IDIOMAS)
// ============================================================================

interface NoteSpellsInventoryTabProps {
  sheetData: NoteSheetData;
  onUpdateSheet: (updater: (prev: NoteSheetData) => NoteSheetData) => void;
  onRollFormula: (label: string, formula: string) => void;
}

export const NoteSpellsInventoryTab: React.FC<NoteSpellsInventoryTabProps> = ({
  sheetData,
  onUpdateSheet,
  onRollFormula,
}) => {
  const [newSpellName, setNewSpellName] = useState('');
  const [newSpellLevel, setNewSpellLevel] = useState(0);
  const [newSpellFormula, setNewSpellFormula] = useState('');
  const [newSpellDesc, setNewSpellDesc] = useState('');
  const [viewingSpell, setViewingSpell] = useState<SpellEntry | null>(null);
  const [editingSpellDesc, setEditingSpellDesc] = useState('');

  const handleAddSpell = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpellName.trim()) return;
    const entry: SpellEntry = {
      id: `note-spell-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      nome: newSpellName.trim(),
      nivel: Math.max(0, Math.min(9, Number(newSpellLevel) || 0)),
      escola: 'Arcana',
      formulaDano: newSpellFormula.trim() || undefined,
      preparada: true,
      descricao: newSpellDesc.trim() || 'Sem descrição cadastrada.',
    };
    onUpdateSheet((prev) => ({ ...prev, magias: [...prev.magias, entry] }));
    setNewSpellName('');
    setNewSpellLevel(0);
    setNewSpellFormula('');
    setNewSpellDesc('');
  };

  const coinFields: Array<{ key: keyof CurrencyCoins; label: string; color: string }> = [
    { key: 'pc', label: 'PC', color: 'text-[#C98A5B]' },
    { key: 'pp', label: 'PP', color: 'text-[#B8C0CC]' },
    { key: 'pe', label: 'PE', color: 'text-[#7DA4B8]' },
    { key: 'po', label: 'PO', color: 'text-[#E3CB80]' },
    { key: 'pl', label: 'PL', color: 'text-[#D6DCE6]' },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* MAGIAS (ESQUERDA) */}
        <div className="lg:col-span-7 bg-[#2C281F] border border-[#373126] rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-[#373126] pb-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#E3CB80]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80]">
                Grimório & Magias ({sheetData.magias.length})
              </h3>
            </div>
            <span className="text-[11px] text-[#989080]">Clique no ! para ver ou editar a descrição</span>
          </div>

          <div className="space-y-2">
            {sheetData.magias.length === 0 ? (
              <div className="text-xs text-[#989080] text-center py-6 border border-dashed border-[#373126] rounded-lg">
                Nenhuma magia cadastrada nesta nota.
              </div>
            ) : (
              sheetData.magias.map((sp) => (
                <div
                  key={sp.id}
                  className="flex items-center justify-between gap-2 bg-[#100F0D] border border-[#373126] rounded-lg px-3 py-2"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#2C281F] border border-[#373126] font-mono text-[10px] font-bold text-[#E3CB80] shrink-0">
                      {sp.nivel === 0 ? 'Truque' : `Nv.${sp.nivel}`}
                    </span>
                    <span className="text-sm font-semibold text-[#E8E1D2] truncate">{sp.nome}</span>
                    {sp.formulaDano && (
                      <button
                        type="button"
                        onClick={() => onRollFormula(sp.nome, sp.formulaDano!)}
                        className="px-2 py-0.5 rounded bg-[#C4A657]/15 hover:bg-[#C4A657] text-[#E3CB80] hover:text-[#100F0D] font-mono text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                        title={`Rolar ${sp.formulaDano}`}
                      >
                        {sp.formulaDano}
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Ver descrição da magia ${sp.nome}`}
                      onClick={() => {
                        setViewingSpell(sp);
                        setEditingSpellDesc(sp.descricao || '');
                      }}
                      className="w-6 h-6 rounded-full bg-[#C4A657]/20 hover:bg-[#C4A657] border border-[#C4A657]/60 text-[#E3CB80] hover:text-[#100F0D] font-bold text-xs flex items-center justify-center transition-colors cursor-pointer"
                      title="Ver descrição da magia"
                    >
                      !
                    </button>
                    <button
                      type="button"
                      aria-label={`Remover magia ${sp.nome}`}
                      onClick={() =>
                        onUpdateSheet((prev) => ({
                          ...prev,
                          magias: prev.magias.filter((m) => m.id !== sp.id),
                        }))
                      }
                      className="p-1 text-[#989080] hover:text-[#843F3A] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Adicionar nova magia */}
          <form onSubmit={handleAddSpell} className="bg-[#100F0D] border border-[#373126] rounded-xl p-3 space-y-2">
            <div className="text-[11px] font-bold uppercase text-[#E3CB80]">Adicionar Magia</div>
            <div className="grid grid-cols-12 gap-2">
              <input
                type="text"
                aria-label="Nome da magia na nota"
                value={newSpellName}
                onChange={(e) => setNewSpellName(e.target.value)}
                placeholder="Nome da magia..."
                className="col-span-6 bg-[#2C281F] border border-[#373126] rounded-lg px-2.5 py-1.5 text-xs text-[#E8E1D2] focus:outline-none focus:border-[#C4A657]"
              />
              <input
                type="number"
                aria-label="Círculo da magia na nota"
                min={0}
                max={9}
                value={newSpellLevel}
                onChange={(e) => setNewSpellLevel(Number(e.target.value) || 0)}
                placeholder="Nível"
                className="col-span-2 bg-[#2C281F] border border-[#373126] rounded-lg px-2 py-1.5 text-xs text-center font-mono text-[#E8E1D2] focus:outline-none focus:border-[#C4A657]"
              />
              <input
                type="text"
                aria-label="Fórmula da magia na nota"
                value={newSpellFormula}
                onChange={(e) => setNewSpellFormula(e.target.value)}
                placeholder="Ex: 8d6"
                className="col-span-4 bg-[#2C281F] border border-[#373126] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8E1D2] focus:outline-none focus:border-[#C4A657]"
              />
            </div>
            <textarea
              rows={2}
              aria-label="Descrição da magia na nota"
              value={newSpellDesc}
              onChange={(e) => setNewSpellDesc(e.target.value)}
              placeholder="Descrição da magia (alcance, duração, efeito)..."
              className="w-full bg-[#2C281F] border border-[#373126] rounded-lg px-2.5 py-1.5 text-xs text-[#E8E1D2] focus:outline-none focus:border-[#C4A657]"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Adicionar Magia
              </button>
            </div>
          </form>
        </div>

        {/* MOEDAS, TRAÇO DA ESPÉCIE E IDIOMAS (DIREITA) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Moedas alinhadas */}
          <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Coins className="w-4 h-4 text-[#E3CB80]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80]">
                Moedas
              </h3>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {coinFields.map((coin) => (
                <div
                  key={coin.key}
                  className="bg-[#100F0D] border border-[#373126] rounded-lg p-2 flex flex-col items-center justify-center gap-1"
                >
                  <label
                    htmlFor={`note-coin-${coin.key}`}
                    className={`text-[10px] font-bold uppercase tracking-wider ${coin.color}`}
                  >
                    {coin.label}
                  </label>
                  <input
                    id={`note-coin-${coin.key}`}
                    type="number"
                    min={0}
                    value={sheetData.moedas[coin.key]}
                    onChange={(e) => {
                      const val = Math.max(0, Number(e.target.value) || 0);
                      onUpdateSheet((prev) => ({
                        ...prev,
                        moedas: { ...prev.moedas, [coin.key]: val },
                      }));
                    }}
                    className="w-full text-center font-mono text-sm font-bold text-[#E8E1D2] bg-transparent focus:outline-none"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Traço da Espécie */}
          <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4 space-y-2">
            <label
              htmlFor="note-traco-especie"
              className="block text-xs font-bold uppercase tracking-wider text-[#E3CB80]"
            >
              Traço da Espécie
            </label>
            <textarea
              id="note-traco-especie"
              rows={4}
              value={sheetData.tracoEspecie}
              onChange={(e) =>
                onUpdateSheet((prev) => ({ ...prev, tracoEspecie: e.target.value }))
              }
              placeholder="Visão no Escuro, Ancestral Feérico, Resistência Anã..."
              className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg p-2.5 text-xs text-[#E8E1D2] focus:outline-none resize-y"
            />
          </div>

          {/* Idiomas */}
          <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4 space-y-2">
            <label
              htmlFor="note-idiomas"
              className="block text-xs font-bold uppercase tracking-wider text-[#E3CB80]"
            >
              Idiomas
            </label>
            <textarea
              id="note-idiomas"
              rows={3}
              value={sheetData.idiomas}
              onChange={(e) =>
                onUpdateSheet((prev) => ({ ...prev, idiomas: e.target.value }))
              }
              placeholder="Comum, Élfico, Dracônico..."
              className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg p-2.5 text-xs text-[#E8E1D2] focus:outline-none resize-y"
            />
          </div>
        </div>
      </div>

      {/* Modal "!" Descrição de Magia */}
      {viewingSpell && (
        <div
          className="fixed inset-0 z-[120] bg-[#100F0D]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-label={`Descrição da magia ${viewingSpell.nome}`}
        >
          <div className="w-full max-w-md bg-[#211E18] border border-[#C4A657]/50 rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-[#2C281F] px-5 py-3.5 border-b border-[#373126] flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 text-[#E3CB80] shrink-0" />
                <h4 className="text-sm font-bold text-[#E8E1D2] truncate">{viewingSpell.nome}</h4>
              </div>
              <button
                type="button"
                aria-label="Fechar descrição da magia"
                onClick={() => setViewingSpell(null)}
                className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <textarea
                rows={5}
                value={editingSpellDesc}
                onChange={(e) => setEditingSpellDesc(e.target.value)}
                className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg p-3 text-sm text-[#E8E1D2] focus:outline-none resize-y"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setViewingSpell(null)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#2C281F] text-xs text-[#989080] cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSheet((prev) => ({
                      ...prev,
                      magias: prev.magias.map((m) =>
                        m.id === viewingSpell.id
                          ? { ...m, descricao: editingSpellDesc.trim() || 'Sem descrição cadastrada.' }
                          : m
                      ),
                    }));
                    setViewingSpell(null);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold cursor-pointer"
                >
                  Salvar Descrição
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 4. MODAL DE RESISTÊNCIAS & IMUNIDADES (+) (IGUAL À FICHA D&D 5E)
// ============================================================================

interface NoteResistancesModalProps {
  isOpen: boolean;
  initialDefenses: Partial<Record<DamageTypeKey, DamageDefenseType>>;
  onClose: () => void;
  onConfirm: (nextDefenses: Partial<Record<DamageTypeKey, DamageDefenseType>>) => void;
}

export const NoteResistancesModal: React.FC<NoteResistancesModalProps> = ({
  isOpen,
  initialDefenses,
  onClose,
  onConfirm,
}) => {
  const [draft, setDraft] = useState<Partial<Record<DamageTypeKey, DamageDefenseType>>>(() =>
    sanitizeDamageDefenses(initialDefenses)
  );

  useEffect(() => {
    if (isOpen) {
      setDraft(sanitizeDamageDefenses(initialDefenses));
    }
  }, [isOpen, initialDefenses]);

  if (!isOpen) return null;

  const setTypeDefense = (key: DamageTypeKey, mode: 'normal' | DamageDefenseType) => {
    setDraft((prev) => {
      const next = { ...prev };
      if (mode === 'normal') {
        delete next[key];
      } else {
        next[key] = mode;
      }
      return next;
    });
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-[#100F0D]/85 flex items-center justify-center p-4"
      role="dialog"
      aria-label="Configurar resistências e imunidades da nota"
    >
      <div className="w-full max-w-2xl bg-[#211E18] border border-[#C4A657]/60 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
        <div className="bg-[#2C281F] px-5 py-3.5 border-b border-[#373126] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#E3CB80]" />
            <div>
              <h3 className="text-sm font-bold text-[#E8E1D2]">
                Resistências & Imunidades da Nota
              </h3>
              <p className="text-[11px] text-[#989080]">
                Selecione quais tipos de dano reduzem pela metade (½) ou são anulados (0).
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fechar modal de resistências da nota"
            onClick={onClose}
            className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {DAMAGE_TYPES.map((dt) => {
            const current = draft[dt.key] || 'normal';
            return (
              <div
                key={dt.key}
                className="flex flex-wrap items-center justify-between gap-2 bg-[#100F0D] border border-[#373126] rounded-xl px-3.5 py-2"
              >
                <div className="flex items-center gap-2 min-w-[140px]">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: dt.color }}
                  />
                  <span className="text-xs font-bold text-[#E8E1D2]">{dt.label}</span>
                </div>

                <div className="inline-flex rounded-lg bg-[#2C281F] p-0.5 border border-[#373126] text-[11px] font-semibold">
                  <button
                    type="button"
                    data-testid={`note-res-opt-${dt.key}-normal`}
                    onClick={() => setTypeDefense(dt.key, 'normal')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      current === 'normal'
                        ? 'bg-[#373126] text-[#E8E1D2]'
                        : 'text-[#989080] hover:text-[#E8E1D2]'
                    }`}
                  >
                    Normal
                  </button>
                  <button
                    type="button"
                    data-testid={`note-res-opt-${dt.key}-resistencia`}
                    onClick={() => setTypeDefense(dt.key, 'resistencia')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      current === 'resistencia'
                        ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                        : 'text-[#989080] hover:text-[#E3CB80]'
                    }`}
                  >
                    Resistência (½)
                  </button>
                  <button
                    type="button"
                    data-testid={`note-res-opt-${dt.key}-imunidade`}
                    onClick={() => setTypeDefense(dt.key, 'imunidade')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      current === 'imunidade'
                        ? 'bg-[#843F3A] text-[#E8E1D2] font-bold'
                        : 'text-[#989080] hover:text-[#E8E1D2]'
                    }`}
                  >
                    Imunidade (0)
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-[#2C281F] px-5 py-3 border-t border-[#373126] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#211E18] border border-[#373126] text-xs font-semibold text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="note-resistances-confirm-btn"
            onClick={() => onConfirm(sanitizeDamageDefenses(draft))}
            className="px-5 py-2 rounded-xl bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Confirmar</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 5. MODAL "APLICAR DANO" DIRETO NA NOTA (COM CHECAGEM DE RESISTÊNCIAS)
// ============================================================================

interface NoteDamageModalProps {
  isOpen: boolean;
  noteTitle: string;
  sheetData: NoteSheetData;
  onClose: () => void;
  onDamageApplied: (result: {
    updatedSheet: NoteSheetData;
    breakdown: MultiDamageBreakdownResult;
    report: EffectApplicationReport;
  }) => void;
}

export const NoteDamageModal: React.FC<NoteDamageModalProps> = ({
  isOpen,
  noteTitle,
  sheetData,
  onClose,
  onDamageApplied,
}) => {
  const [selectedTypes, setSelectedTypes] = useState<DamageTypeKey[]>(['cortante']);
  const [valuesByType, setValuesByType] = useState<Partial<Record<DamageTypeKey, string>>>({
    cortante: '',
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleType = (key: DamageTypeKey) => {
    setErrorMsg(null);
    setSelectedTypes((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const entries: DamageTypeInputEntry[] = selectedTypes.map((type) => ({
      type,
      raw: valuesByType[type] || '',
    }));

    const res = applyDamageToNoteSheet(sheetData, noteTitle, entries);
    if (res.error || !res.report) {
      setErrorMsg(res.error || 'Verifique os valores de dano.');
      return;
    }

    onDamageApplied({
      updatedSheet: res.updatedSheet,
      breakdown: res.breakdown,
      report: res.report,
    });
    setValuesByType({});
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-[#100F0D]/85 flex items-center justify-center p-4"
      role="dialog"
      aria-label={`Aplicar dano em ${noteTitle}`}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl bg-[#211E18] border border-[#843F3A]/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        <div className="bg-[#2C281F] px-5 py-3.5 border-b border-[#373126] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="w-5 h-5 text-[#843F3A]" />
            <div>
              <h3 className="text-sm font-bold text-[#E8E1D2]">Aplicar Dano · {noteTitle}</h3>
              <p className="text-[11px] text-[#989080]">
                PV atual: {sheetData.pvAtual}/{sheetData.pvMaximo}
                {sheetData.pvTemporario > 0 ? ` (+${sheetData.pvTemporario} temp)` : ''} ·
                Resistências e imunidades desta nota são aplicadas automaticamente.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fechar modal de dano da nota"
            onClick={onClose}
            className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Seleção dos tipos de dano */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#E3CB80] mb-2">
              1. Selecione os tipos de dano
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {DAMAGE_TYPES.map((dt) => {
                const checked = selectedTypes.includes(dt.key);
                const def = getSheetDefenseForDamageType(sheetData.resistenciasDano, dt.key);
                return (
                  <button
                    key={dt.key}
                    type="button"
                    data-testid={`note-dmg-type-${dt.key}`}
                    onClick={() => toggleType(dt.key)}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-between gap-1 transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#843F3A]/25 border-[#843F3A] text-[#E8E1D2]'
                        : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: dt.color }}
                      />
                      <span className="truncate">{dt.label}</span>
                    </span>
                    {def === 'imunidade' && (
                      <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-[#843F3A] text-[#E8E1D2] shrink-0">
                        Imune
                      </span>
                    )}
                    {def === 'resistencia' && (
                      <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-[#C4A657] text-[#100F0D] font-bold shrink-0">
                        ½
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Campos de valor/fórmula por tipo marcado */}
          <div className="space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#E3CB80]">
              2. Valor ou fórmula de dado (ex.: 10 ou 2d6+4)
            </div>
            {selectedTypes.length === 0 ? (
              <div className="text-xs text-[#989080] p-3 rounded-lg bg-[#100F0D] border border-[#373126]">
                Marque pelo menos um tipo de dano acima.
              </div>
            ) : (
              selectedTypes.map((typeKey) => {
                const meta = DAMAGE_TYPE_MAP[typeKey];
                const def = getSheetDefenseForDamageType(sheetData.resistenciasDano, typeKey);
                return (
                  <div
                    key={typeKey}
                    className="bg-[#100F0D] border border-[#373126] rounded-xl p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`note-dmg-input-${typeKey}`}
                        className="text-xs font-bold text-[#E8E1D2] flex items-center gap-1.5"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: meta.color }}
                        />
                        {meta.label}
                      </label>
                      {def === 'imunidade' ? (
                        <span className="text-[10px] font-mono text-[#E8E1D2] bg-[#843F3A] px-2 py-0.5 rounded font-bold">
                          Imune · Dano vira 0
                        </span>
                      ) : def === 'resistencia' ? (
                        <span className="text-[10px] font-mono text-[#100F0D] bg-[#C4A657] px-2 py-0.5 rounded font-bold">
                          Resistência · Metade (½)
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-[#989080]">Dano normal</span>
                      )}
                    </div>
                    <input
                      id={`note-dmg-input-${typeKey}`}
                      data-testid={`note-dmg-input-${typeKey}`}
                      type="text"
                      value={valuesByType[typeKey] || ''}
                      onChange={(e) => {
                        setErrorMsg(null);
                        setValuesByType((prev) => ({ ...prev, [typeKey]: e.target.value }));
                      }}
                      placeholder={`Ex.: 2d6+3 ou 10 (${meta.label})`}
                      className="w-full bg-[#2C281F] border border-[#373126] focus:border-[#C4A657] rounded-lg px-3 py-1.5 text-sm font-mono text-[#E8E1D2] focus:outline-none"
                    />
                  </div>
                );
              })
            )}
          </div>

          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-[#843F3A]/25 border border-[#843F3A] text-xs text-[#E8E1D2]">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="bg-[#2C281F] px-5 py-3 border-t border-[#373126] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#211E18] border border-[#373126] text-xs font-semibold text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="note-dmg-submit-btn"
            className="px-5 py-2 rounded-xl bg-[#843F3A] hover:bg-[#9E4E48] text-[#E8E1D2] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Swords className="w-4 h-4" />
            <span>Aplicar Dano</span>
          </button>
        </div>
      </form>
    </div>
  );
};
