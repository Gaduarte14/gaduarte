import React, { useEffect, useState } from 'react';
import {
  X,
  Dices,
  EyeOff,
  Plus,
  Minus,
  Trash2,
  Shield,
  Heart,
  Zap,
  Sparkles,
  BookOpen,
  ScrollText,
  Swords,
  Upload,
  Award,
  Pencil,
} from 'lucide-react';
import type {
  AbilityKey,
  CharacterAttack,
  CharacterMacro,
  CharacterSheet,
  DamageDefenseType,
  DamageTypeKey,
  InventoryItem,
  SheetFeatureEntry,
  SpellEntry,
} from '../types/vtt.ts';
import {
  ABILITY_LABELS,
  DND_CONDITIONS,
  DND_SKILLS,
  applyLevelChangeToSheet,
  calculateAbilityModifier,
  calculateInitiativeModifier,
  calculatePassivePerception,
  calculateSavingThrowBonus,
  calculateSkillBonus,
  calculateSpellAttackBonus,
  calculateSpellSaveDC,
  formatModifier,
  getConditionMeta,
  hasConditionInList,
  toggleConditionInList,
} from '../utils/dndRules.ts';
import {
  DAMAGE_TYPES,
  DAMAGE_TYPE_MAP,
  sanitizeDamageDefenses,
} from '../utils/damageTargeting.ts';

type FeatureCategoryKey = 'habilidadesClasse' | 'habilidadesSubclasse' | 'talentos';

const FEATURE_CATEGORIES: {
  key: FeatureCategoryKey;
  title: string;
  subtitle: string;
  emptyText: string;
  namePlaceholder: string;
  descPlaceholder: string;
}[] = [
  {
    key: 'habilidadesClasse',
    title: 'Habilidades da Classe',
    subtitle: 'Recursos e poderes ganhos pela sua classe principal',
    emptyText: 'Nenhuma habilidade da classe cadastrada.',
    namePlaceholder: 'Ex: Recuperação Arcana, Fúria, Ação Ardilosa...',
    descPlaceholder: 'Descreva o efeito, uso, recarga e regras da habilidade...',
  },
  {
    key: 'habilidadesSubclasse',
    title: 'Habilidades da Subclasse',
    subtitle: 'Características da tradição, arquétipo, juramento ou círculo',
    emptyText: 'Nenhuma habilidade da subclasse cadastrada.',
    namePlaceholder: 'Ex: Esculpir Magias, Arma Sagrada...',
    descPlaceholder: 'Descreva o efeito e regras da habilidade de subclasse...',
  },
  {
    key: 'talentos',
    title: 'Talentos',
    subtitle: 'Talentos (Feats) escolhidos durante a progressão',
    emptyText: 'Nenhum talento cadastrado.',
    namePlaceholder: 'Ex: Conjurador de Guerra, Sortudo, Alerta...',
    descPlaceholder: 'Descreva os benefícios e regras do talento...',
  },
];

const MACRO_QUICK_VARS = [
  '{lvl}',
  '{proficiencia}',
  '{iniciativa}',
  '{forca_mod}',
  '{destreza_mod}',
  '{constituicao_mod}',
  '{inteligencia_mod}',
  '{sabedoria_mod}',
  '{carisma_mod}',
];

interface CharacterSheetDrawerProps {
  sheet: CharacterSheet;
  onUpdateSheet: (updated: CharacterSheet) => void;
  onRollFromSheet: (params: {
    sheet: CharacterSheet;
    tipoAcao: 'ataque' | 'salvaguarda' | 'pericia' | 'atributo' | 'iniciativa' | 'magia' | 'macro';
    titulo: string;
    formula: string;
    danoFormula?: string;
    tipoDano?: string;
    privadoMestre: boolean;
    detalhesTexto?: string;
  }) => void;
  onClose: () => void;
}

const ABILITY_ORDER: AbilityKey[] = [
  'forca',
  'destreza',
  'constituicao',
  'inteligencia',
  'sabedoria',
  'carisma',
];

export const CharacterSheetDrawer: React.FC<CharacterSheetDrawerProps> = ({
  sheet,
  onUpdateSheet,
  onRollFromSheet,
  onClose,
}) => {
  const [activePage, setActivePage] = useState<'page1' | 'page2' | 'page3' | 'features'>('page1');
  const [rollPrivateDefault, setRollPrivateDefault] = useState<boolean>(false);

  // New Macro State
  const [newMacroName, setNewMacroName] = useState('');
  const [newMacroFormula, setNewMacroFormula] = useState('1d20+{destreza_mod}+{proficiencia}');
  const [newMacroDamage, setNewMacroDamage] = useState('');
  const [newMacroDesc, setNewMacroDesc] = useState('');

  // New Attack State
  const [newAttackName, setNewAttackName] = useState('');
  const [newAttackBonus, setNewAttackBonus] = useState('+6');
  const [newAttackDamage, setNewAttackDamage] = useState('1d8+4');
  const [newAttackType, setNewAttackType] = useState('Cortante');

  // New Inventory Item State
  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState(1);
  const [newItemWeight, setNewItemWeight] = useState('1 kg');

  // New Spell State
  const [newSpellName, setNewSpellName] = useState('');
  const [newSpellLevel, setNewSpellLevel] = useState(1);
  const [newSpellDamage, setNewSpellDamage] = useState('');
  const [newSpellDesc, setNewSpellDesc] = useState('');

  // Feature (+) / (!) Modal State
  const [featureEditor, setFeatureEditor] = useState<{
    category: FeatureCategoryKey;
    editingId: string | null;
    nome: string;
    descricao: string;
  } | null>(null);
  const [featureViewer, setFeatureViewer] = useState<{
    category: FeatureCategoryKey;
    entry: SheetFeatureEntry;
  } | null>(null);

  // Spell (!) Detail / Edit Modal State
  const [spellViewer, setSpellViewer] = useState<{
    spell: SpellEntry;
    editing: boolean;
    nome: string;
    formulaDano: string;
    descricao: string;
  } | null>(null);

  // Resistências & Imunidades (+) Modal State
  const [resistanceModalDraft, setResistanceModalDraft] = useState<
    Partial<Record<DamageTypeKey, DamageDefenseType>> | null
  >(null);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (resistanceModalDraft) {
        setResistanceModalDraft(null);
        e.stopPropagation();
      } else if (featureEditor) {
        setFeatureEditor(null);
        e.stopPropagation();
      } else if (featureViewer) {
        setFeatureViewer(null);
        e.stopPropagation();
      } else if (spellViewer) {
        setSpellViewer(null);
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [resistanceModalDraft, featureEditor, featureViewer, spellViewer]);

  const savedDefenses = sanitizeDamageDefenses(sheet.resistenciasDano);
  const savedResistanceKeys = DAMAGE_TYPES.filter(
    (dt) => savedDefenses[dt.key] === 'resistencia'
  ).map((dt) => dt.key);
  const savedImmunityKeys = DAMAGE_TYPES.filter(
    (dt) => savedDefenses[dt.key] === 'imunidade'
  ).map((dt) => dt.key);

  const handleOpenResistanceModal = () => {
    setResistanceModalDraft({ ...savedDefenses });
  };

  const handleSetDraftDefense = (
    typeKey: DamageTypeKey,
    value: DamageDefenseType | 'normal'
  ) => {
    setResistanceModalDraft((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      if (value === 'normal') {
        delete next[typeKey];
      } else {
        next[typeKey] = value;
      }
      return next;
    });
  };

  const handleConfirmResistances = () => {
    if (!resistanceModalDraft) return;
    updateField('resistenciasDano', sanitizeDamageDefenses(resistanceModalDraft));
    setResistanceModalDraft(null);
  };

  const handleRemoveSavedDefense = (typeKey: DamageTypeKey) => {
    const next = { ...savedDefenses };
    delete next[typeKey];
    updateField('resistenciasDano', sanitizeDamageDefenses(next));
  };

  const handleLevelChange = (nextLevel: number) => {
    onUpdateSheet(applyLevelChangeToSheet(sheet, nextLevel));
  };

  const handleSaveFeature = (e: React.FormEvent) => {
    e.preventDefault();
    if (!featureEditor || !featureEditor.nome.trim()) return;
    const list = sheet[featureEditor.category] || [];
    const trimmedName = featureEditor.nome.trim();
    const trimmedDesc = featureEditor.descricao.trim();
    if (featureEditor.editingId) {
      const updatedList = list.map((item) =>
        item.id === featureEditor.editingId
          ? { ...item, nome: trimmedName, descricao: trimmedDesc }
          : item
      );
      updateField(featureEditor.category, updatedList);
    } else {
      const entry: SheetFeatureEntry = {
        id: `feat-${featureEditor.category}-${Date.now()}`,
        nome: trimmedName,
        descricao: trimmedDesc,
      };
      updateField(featureEditor.category, [...list, entry]);
    }
    setFeatureEditor(null);
  };

  const handleDeleteFeature = (category: FeatureCategoryKey, id: string) => {
    const list = sheet[category] || [];
    updateField(
      category,
      list.filter((item) => item.id !== id)
    );
    if (featureViewer?.entry.id === id) {
      setFeatureViewer(null);
    }
  };

  const handleSaveSpellDetail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!spellViewer || !spellViewer.nome.trim()) return;
    const updatedSpell: SpellEntry = {
      ...spellViewer.spell,
      nome: spellViewer.nome.trim(),
      formulaDano: spellViewer.formulaDano.trim() || undefined,
      descricao: spellViewer.descricao.trim() || undefined,
    };
    updateField(
      'magias',
      sheet.magias.map((m) => (m.id === updatedSpell.id ? updatedSpell : m))
    );
    setSpellViewer({
      ...spellViewer,
      spell: updatedSpell,
      editing: false,
      nome: updatedSpell.nome,
      formulaDano: updatedSpell.formulaDano || '',
      descricao: updatedSpell.descricao || '',
    });
  };

  const updateField = <K extends keyof CharacterSheet>(field: K, value: CharacterSheet[K]) => {
    onUpdateSheet({
      ...sheet,
      [field]: value,
      atualizadoEm: Date.now(),
    });
  };

  const handleAbilityChange = (ability: AbilityKey, score: number) => {
    onUpdateSheet({
      ...sheet,
      atributos: {
        ...sheet.atributos,
        [ability]: Math.max(1, Math.min(30, Number(score) || 10)),
      },
      atualizadoEm: Date.now(),
    });
  };

  const toggleSaveProficiency = (ability: AbilityKey) => {
    onUpdateSheet({
      ...sheet,
      salvaguardasProficiencia: {
        ...sheet.salvaguardasProficiencia,
        [ability]: !sheet.salvaguardasProficiencia[ability],
      },
      atualizadoEm: Date.now(),
    });
  };

  const toggleSkillProficiency = (skillKey: keyof CharacterSheet['periciasProficiencia']) => {
    const nextProf = !sheet.periciasProficiencia[skillKey];
    const currentExp = sheet.periciasEspecializacao || ({} as Record<string, boolean>);
    onUpdateSheet({
      ...sheet,
      periciasProficiencia: {
        ...sheet.periciasProficiencia,
        [skillKey]: nextProf,
      },
      periciasEspecializacao: {
        ...currentExp,
        [skillKey]: nextProf ? Boolean(currentExp[skillKey]) : false,
      } as Record<keyof CharacterSheet['periciasProficiencia'], boolean>,
      atualizadoEm: Date.now(),
    });
  };

  const toggleSkillExpertise = (skillKey: keyof CharacterSheet['periciasProficiencia']) => {
    const currentExp = sheet.periciasEspecializacao || ({} as Record<string, boolean>);
    const nextExp = !currentExp[skillKey];
    onUpdateSheet({
      ...sheet,
      periciasProficiencia: {
        ...sheet.periciasProficiencia,
        [skillKey]: nextExp ? true : sheet.periciasProficiencia[skillKey],
      },
      periciasEspecializacao: {
        ...currentExp,
        [skillKey]: nextExp,
      } as Record<keyof CharacterSheet['periciasProficiencia'], boolean>,
      atualizadoEm: Date.now(),
    });
  };

  const handleAddAttack = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAttackName.trim()) return;
    const atk: CharacterAttack = {
      id: `atk-${Date.now()}`,
      nome: newAttackName.trim(),
      bonusAtaque: newAttackBonus.trim() || '+5',
      danoFormula: newAttackDamage.trim() || '1d6+2',
      tipoDano: newAttackType.trim() || 'Cortante',
      alcance: '1,5m',
    };
    updateField('ataques', [...sheet.ataques, atk]);
    setNewAttackName('');
  };

  const handleAddMacro = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMacroName.trim() || !newMacroFormula.trim()) return;
    const mac: CharacterMacro = {
      id: `mac-${Date.now()}`,
      nome: newMacroName.trim(),
      formula: newMacroFormula.trim(),
      danoFormula: newMacroDamage.trim() || undefined,
      descricao: newMacroDesc.trim() || undefined,
      privadoPadrao: rollPrivateDefault,
    };
    updateField('macros', [...sheet.macros, mac]);
    setNewMacroName('');
    setNewMacroDamage('');
    setNewMacroDesc('');
  };

  const handleAddInventoryItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    const item: InventoryItem = {
      id: `inv-${Date.now()}`,
      nome: newItemName.trim(),
      quantidade: Math.max(1, Number(newItemQty) || 1),
      peso: newItemWeight.trim() || '0,5 kg',
      equipado: true,
    };
    updateField('inventario', [...sheet.inventario, item]);
    setNewItemName('');
    setNewItemQty(1);
  };

  const handleAddSpell = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpellName.trim()) return;
    const sp: SpellEntry = {
      id: `sp-${Date.now()}`,
      nome: newSpellName.trim(),
      nivel: Number(newSpellLevel) || 0,
      preparada: true,
      formulaDano: newSpellDamage.trim() || undefined,
      descricao: newSpellDesc.trim() || undefined,
    };
    updateField('magias', [...sheet.magias, sp]);
    setNewSpellName('');
    setNewSpellDamage('');
    setNewSpellDesc('');
  };

  const handleLosslessAppearanceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateSheet({
          ...sheet,
          aparenciaUrl: reader.result,
          avatarUrl: reader.result,
          atualizadoEm: Date.now(),
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const initMod = calculateInitiativeModifier(sheet);
  const passivePerception = calculatePassivePerception(sheet);
  const spellDC = calculateSpellSaveDC(sheet);
  const spellAtk = calculateSpellAttackBonus(sheet);

  return (
    <div
      className="fixed inset-0 z-40 bg-[#100F0D]/80 flex items-center justify-center p-2 md:p-5 overflow-y-auto"
      role="dialog"
      aria-label={`Ficha D&D 5e de ${sheet.nomePersonagem}`}
    >
      <div className="w-full max-w-[1320px] bg-[#211E18] border border-[#373126] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">
        {/* Top D&D 5e Official Header Banner */}
        <div className="bg-[#2C281F] border-b border-[#373126] px-5 py-3.5 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 flex-1 min-w-0">
            <label className="relative group cursor-pointer shrink-0" title="Clique para enviar retrato sem perda de qualidade">
              <img
                src={sheet.avatarUrl || sheet.aparenciaUrl}
                alt={sheet.nomePersonagem}
                className="w-14 h-14 rounded-xl object-cover border-2"
                style={{ borderColor: sheet.corToken || '#C4A657' }}
              />
              <span className="absolute inset-0 bg-[#100F0D]/70 opacity-0 group-hover:opacity-100 rounded-xl flex items-center justify-center text-[10px] text-[#E8E1D2] font-semibold transition-opacity">
                Trocar
              </span>
              <input type="file" accept="image/*" onChange={handleLosslessAppearanceUpload} className="hidden" />
            </label>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <input
                    type="text"
                    aria-label="Nome do Personagem"
                    value={sheet.nomePersonagem}
                    onChange={(e) => updateField('nomePersonagem', e.target.value)}
                    className="text-xl font-bold text-[#E8E1D2] bg-transparent border-b border-transparent hover:border-[#373126] focus:border-[#C4A657] focus:outline-none"
                    style={{ fontFamily: 'Cinzel, serif' }}
                  />
                  <span className="text-xs text-[#989080] font-mono">· DUNGEONS & DRAGONS 5E</span>
                </div>

                {/* Dedicated LVL box with automatic D&D 5e progression */}
                <div
                  className="flex items-center gap-2 bg-[#100F0D] border border-[#C4A657]/60 rounded-xl px-2.5 py-1 shrink-0"
                  data-testid="sheet-level-control"
                  title="Aumentar ou diminuir o nível ajusta automaticamente Proficiência, Dados de Vida, PV (média 5e) e Espaços de Magia"
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#E3CB80]">
                    Nível (LVL)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleLevelChange((sheet.nivel || 1) - 1)}
                      disabled={(sheet.nivel || 1) <= 1}
                      aria-label="Diminuir nível"
                      data-testid="sheet-level-dec"
                      className="w-6 h-6 rounded-md bg-[#2C281F] hover:bg-[#373126] disabled:opacity-40 border border-[#373126] text-[#E8E1D2] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      aria-label="Nível do Personagem"
                      data-testid="sheet-level-input"
                      value={sheet.nivel || 1}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value, 10);
                        if (!Number.isNaN(raw)) {
                          handleLevelChange(raw);
                        }
                      }}
                      className="w-10 text-center text-sm font-bold font-mono tabular-nums text-[#E3CB80] bg-[#211E18] border border-[#C4A657]/50 rounded-md py-0.5 focus:outline-none focus:border-[#E3CB80] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleLevelChange((sheet.nivel || 1) + 1)}
                      disabled={(sheet.nivel || 1) >= 20}
                      aria-label="Aumentar nível"
                      data-testid="sheet-level-inc"
                      className="w-6 h-6 rounded-md bg-[#C4A657] hover:bg-[#E3CB80] disabled:opacity-40 text-[#100F0D] flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="text-[10px] font-mono text-[#989080] pl-1 border-l border-[#373126]">
                    Prof <span className="text-[#E3CB80] font-bold">+{sheet.bonusProficiencia}</span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2 mt-2 text-xs">
                <div className="col-span-2 sm:col-span-2 lg:col-span-2">
                  <span className="text-[10px] text-[#E3CB80] font-semibold block">
                    CLASSE E SUBCLASSE
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      aria-label="Classe"
                      placeholder="Classe"
                      value={sheet.classeNivel}
                      onChange={(e) => updateField('classeNivel', e.target.value)}
                      className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded px-2 py-0.5 text-[#E8E1D2] placeholder-[#989080] w-[42%] min-w-0 focus:outline-none"
                    />
                    <input
                      type="text"
                      aria-label="Subclasse"
                      placeholder="Subclasse"
                      value={sheet.subclasse || ''}
                      onChange={(e) => updateField('subclasse', e.target.value)}
                      className="bg-[#100F0D] border border-[#C4A657]/40 focus:border-[#E3CB80] rounded px-2 py-0.5 text-[#E3CB80] placeholder-[#989080] w-[58%] min-w-0 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <span className="text-[10px] text-[#989080] block">ANTECEDENTE</span>
                  <input
                    type="text"
                    value={sheet.antecedente}
                    onChange={(e) => updateField('antecedente', e.target.value)}
                    className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded px-2 py-0.5 text-[#E8E1D2] w-full focus:outline-none"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-[#989080] block">NOME DO JOGADOR</span>
                  <input
                    type="text"
                    value={sheet.nomeJogador}
                    onChange={(e) => updateField('nomeJogador', e.target.value)}
                    className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded px-2 py-0.5 text-[#E8E1D2] w-full focus:outline-none"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-[#989080] block">ESPÉCIE / RAÇA</span>
                  <input
                    type="text"
                    value={sheet.raca}
                    onChange={(e) => updateField('raca', e.target.value)}
                    className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded px-2 py-0.5 text-[#E8E1D2] w-full focus:outline-none"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-[#989080] block">TENDÊNCIA</span>
                  <input
                    type="text"
                    value={sheet.tendencia}
                    onChange={(e) => updateField('tendencia', e.target.value)}
                    className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded px-2 py-0.5 text-[#E8E1D2] w-full focus:outline-none"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-[#989080] block">EXPERIÊNCIA (XP)</span>
                  <input
                    type="number"
                    value={sheet.experiencia}
                    onChange={(e) => updateField('experiencia', Number(e.target.value) || 0)}
                    className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded px-2 py-0.5 text-[#E8E1D2] font-mono tabular-nums w-full focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
              </div>
            </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Ficha de Personagem"
              className="p-2 rounded-xl bg-[#211E18] border border-[#373126] hover:bg-[#843F3A] hover:border-[#843F3A] text-[#989080] hover:text-[#E8E1D2] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Page Tabs + Roll Mode Toggle Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#373126]/80">
            <div className="flex flex-wrap items-center bg-[#100F0D] p-1 rounded-xl border border-[#373126]">
              <button
                type="button"
                onClick={() => setActivePage('page1')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activePage === 'page1' ? 'bg-[#C4A657] text-[#100F0D]' : 'text-[#989080] hover:text-[#E8E1D2]'
                }`}
              >
                <Swords className="w-3.5 h-3.5" />
                1. Atributos & Combate
              </button>
              <button
                type="button"
                onClick={() => setActivePage('page2')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activePage === 'page2' ? 'bg-[#C4A657] text-[#100F0D]' : 'text-[#989080] hover:text-[#E8E1D2]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                2. História & Aparência
              </button>
              <button
                type="button"
                onClick={() => setActivePage('page3')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activePage === 'page3' ? 'bg-[#C4A657] text-[#100F0D]' : 'text-[#989080] hover:text-[#E8E1D2]'
                }`}
              >
                <ScrollText className="w-3.5 h-3.5" />
                3. Grimório & Magias
              </button>
              <button
                type="button"
                onClick={() => setActivePage('features')}
                data-testid="sheet-tab-features"
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  activePage === 'features' ? 'bg-[#C4A657] text-[#100F0D]' : 'text-[#989080] hover:text-[#E8E1D2]'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                4. Habilidades & Talentos
              </button>
            </div>

            {/* Global Roll Mode toggle inside sheet */}
            <button
              type="button"
              onClick={() => setRollPrivateDefault((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap cursor-pointer ${
                rollPrivateDefault
                  ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80]'
                  : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
              }`}
              title="Alternar modo padrão de rolagem (Público no Chat vs Privado do Mestre)"
            >
              <EyeOff className="w-3.5 h-3.5" />
              {rollPrivateDefault ? 'Modo: Rolar no Privado (GM)' : 'Modo: Rolar Público'}
            </button>
          </div>
        </div>

        {/* Sheet Body — Scrollable */}
        <div className="flex-1 overflow-y-auto p-5">
          {activePage === 'page1' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Column 1 (4 cols): 6 Ability Scores + Saving Throws + 18 Skills */}
              <div className="lg:col-span-4 grid grid-cols-12 gap-3">
                {/* Left Vertical Strip: 6 Ability Scores */}
                <div className="col-span-3 space-y-2.5">
                  {ABILITY_ORDER.map((ability) => {
                    const score = sheet.atributos[ability];
                    const mod = calculateAbilityModifier(score);
                    const info = ABILITY_LABELS[ability];
                    return (
                      <div
                        key={ability}
                        className="bg-[#2C281F] border border-[#373126] rounded-xl p-2 text-center flex flex-col items-center shadow-inner"
                      >
                        <span className="text-[9px] font-bold tracking-wide uppercase text-[#989080] leading-tight">
                          {info.nome}
                        </span>
                        <input
                          type="number"
                          aria-label={`Valor de ${info.nome}`}
                          value={score}
                          onChange={(e) => handleAbilityChange(ability, Number(e.target.value))}
                          className="w-12 text-center text-lg font-bold font-mono tabular-nums text-[#E8E1D2] bg-transparent border-b border-[#373126] focus:border-[#C4A657] focus:outline-none my-1"
                        />
                        <div className="flex items-center gap-1 mt-1">
                          <button
                            type="button"
                            onClick={() =>
                              onRollFromSheet({
                                sheet,
                                tipoAcao: 'atributo',
                                titulo: `Teste de ${info.nome}`,
                                formula: `1d20${formatModifier(mod)}`,
                                privadoMestre: rollPrivateDefault,
                              })
                            }
                            className="px-2.5 py-0.5 rounded-full bg-[#C4A657]/20 hover:bg-[#C4A657] text-[#E3CB80] hover:text-[#100F0D] border border-[#C4A657]/50 text-xs font-mono font-bold tabular-nums transition-colors cursor-pointer"
                            title={`Rolar Teste de ${info.nome} no chat`}
                          >
                            {formatModifier(mod)}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onRollFromSheet({
                                sheet,
                                tipoAcao: 'atributo',
                                titulo: `Teste de ${info.nome} (Privado GM)`,
                                formula: `1d20${formatModifier(mod)}`,
                                privadoMestre: true,
                              })
                            }
                            className="p-1 rounded bg-[#100F0D] border border-[#373126] hover:border-[#C4A657] text-[#989080] hover:text-[#E3CB80] transition-colors cursor-pointer"
                            title={`Rolar ${info.nome} em Privado para o Mestre`}
                            aria-label={`Rolar ${info.nome} privado`}
                          >
                            <EyeOff className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {/* Passive Wisdom (Perception) Box */}
                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 text-center">
                    <div className="text-lg font-mono font-bold text-[#E3CB80] tabular-nums">
                      {passivePerception}
                    </div>
                    <div className="text-[10px] font-semibold text-[#989080] uppercase leading-tight mt-0.5">
                      Sabedoria Passiva (Percepção)
                    </div>
                  </div>
                </div>

                {/* Right Sub-Column (9 cols): Inspiration, Proficiency, Saving Throws, 18 Skills */}
                <div className="col-span-9 space-y-3">
                  {/* Inspiration & Proficiency Bonus */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => updateField('inspiracao', !sheet.inspiracao)}
                      className={`p-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                        sheet.inspiracao
                          ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80]'
                          : 'bg-[#2C281F] border-[#373126] text-[#989080]'
                      }`}
                    >
                      <span className="text-xs font-semibold">Inspiração</span>
                      <Sparkles className="w-4 h-4" />
                    </button>

                    <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#E8E1D2]">Proficiência</span>
                      <input
                        type="number"
                        aria-label="Bônus de Proficiência"
                        value={sheet.bonusProficiencia}
                        onChange={(e) => updateField('bonusProficiencia', Number(e.target.value) || 2)}
                        className="w-10 text-right font-mono font-bold text-sm text-[#E3CB80] bg-transparent focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>

                  {/* TESTES DE RESISTÊNCIA (SAVING THROWS) — Public + Private GM Roll Buttons */}
                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80]">
                        Testes de Resistência (Salvaguardas)
                      </h3>
                      <span className="text-[10px] text-[#989080]">Chat / GM</span>
                    </div>
                    <div className="space-y-1.5">
                      {ABILITY_ORDER.map((ability) => {
                        const isProf = sheet.salvaguardasProficiencia[ability];
                        const totalBonus = calculateSavingThrowBonus(sheet, ability);
                        const label = ABILITY_LABELS[ability].nome;
                        return (
                          <div
                            key={ability}
                            className="flex items-center justify-between gap-1.5 py-1 px-1.5 rounded-lg hover:bg-[#373126]/60 transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={isProf}
                                onChange={() => toggleSaveProficiency(ability)}
                                aria-label={`Proficiência em Salvaguarda de ${label}`}
                                className="rounded-full border-[#373126] accent-[#C4A657] focus:ring-0 cursor-pointer"
                              />
                              <span className="text-xs font-mono font-bold text-[#E3CB80] w-7 tabular-nums">
                                {formatModifier(totalBonus)}
                              </span>
                              <span className="text-xs text-[#E8E1D2] truncate">{label}</span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onRollFromSheet({
                                    sheet,
                                    tipoAcao: 'salvaguarda',
                                    titulo: `Salvaguarda de ${label}`,
                                    formula: `1d20${formatModifier(totalBonus)}`,
                                    privadoMestre: rollPrivateDefault,
                                  })
                                }
                                className="p-1 rounded bg-[#C4A657]/20 hover:bg-[#C4A657] text-[#E3CB80] hover:text-[#100F0D] transition-colors cursor-pointer"
                                title={`Rolar Salvaguarda de ${label} no Chat de Dados`}
                                aria-label={`Rolar Salvaguarda de ${label}`}
                              >
                                <Dices className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onRollFromSheet({
                                    sheet,
                                    tipoAcao: 'salvaguarda',
                                    titulo: `Salvaguarda de ${label} (Privado Mestre)`,
                                    formula: `1d20${formatModifier(totalBonus)}`,
                                    privadoMestre: true,
                                  })
                                }
                                className="p-1 rounded bg-[#100F0D] border border-[#373126] hover:border-[#C4A657] text-[#989080] hover:text-[#E3CB80] transition-colors cursor-pointer"
                                title={`Rolar Salvaguarda de ${label} em Privado para o Mestre`}
                                aria-label={`Rolar Salvaguarda de ${label} em Privado`}
                              >
                                <EyeOff className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* PERÍCIAS (18 SKILLS WITH 2 CHECKBOXES: PROFICIENTE + EXPERTISE 2X) */}
                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80]">
                          Perícias (18 Perícias D&D)
                        </h3>
                        <span className="text-[10px] text-[#989080]">
                          1º Quadrado: Proficiente · 2º Quadrado: Expertise (2× Prof)
                        </span>
                      </div>
                      <span className="text-[10px] text-[#989080]">Chat / GM</span>
                    </div>
                    <div className="space-y-1" data-testid="sheet-skills-list">
                      {DND_SKILLS.map((skill) => {
                        const isProf = Boolean(sheet.periciasProficiencia[skill.key]);
                        const isExp = Boolean(sheet.periciasEspecializacao?.[skill.key]);
                        const bonus = calculateSkillBonus(sheet, skill.key);
                        return (
                          <div
                            key={skill.key}
                            className="flex items-center justify-between gap-1 py-1 px-1.5 rounded hover:bg-[#373126]/60 transition-colors"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isProf}
                                onChange={() => toggleSkillProficiency(skill.key)}
                                aria-label={`Proficiência em ${skill.label}`}
                                title="1º Quadrado: Proficiente (+Proficiência)"
                                className="rounded border-[#373126] accent-[#547C55] focus:ring-0 cursor-pointer"
                              />
                              <input
                                type="checkbox"
                                checked={isExp}
                                onChange={() => toggleSkillExpertise(skill.key)}
                                aria-label={`Expertise em ${skill.label}`}
                                title="2º Quadrado: Expertise (Dobra o bônus de Proficiência!)"
                                className="rounded border-[#C4A657] accent-[#C4A657] focus:ring-0 cursor-pointer"
                              />
                              <span
                                className={`text-xs font-mono font-bold w-7 tabular-nums ${
                                  isExp
                                    ? 'text-[#E3CB80]'
                                    : isProf
                                      ? 'text-[#547C55]'
                                      : 'text-[#E8E1D2]'
                                }`}
                              >
                                {formatModifier(bonus)}
                              </span>
                              <span className="text-xs text-[#E8E1D2] truncate">{skill.label}</span>
                              <span className="text-[10px] text-[#989080]">
                                ({skill.abilityShort})
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onRollFromSheet({
                                    sheet,
                                    tipoAcao: 'pericia',
                                    titulo: `Perícia: ${skill.label}${isExp ? ' (Expertise)' : ''}`,
                                    formula: `1d20${formatModifier(bonus)}`,
                                    privadoMestre: rollPrivateDefault,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] hover:bg-[#C4A657] hover:border-[#C4A657] text-[#E8E1D2] hover:text-[#100F0D] text-[10px] transition-colors cursor-pointer"
                                title={`Rolar ${skill.label} no Chat`}
                              >
                                <Dices className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onRollFromSheet({
                                    sheet,
                                    tipoAcao: 'pericia',
                                    titulo: `Perícia: ${skill.label}${isExp ? ' (Expertise)' : ''} (Privado GM)`,
                                    formula: `1d20${formatModifier(bonus)}`,
                                    privadoMestre: true,
                                  })
                                }
                                className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] hover:border-[#C4A657] text-[#989080] hover:text-[#E3CB80] text-[10px] transition-colors cursor-pointer"
                                title={`Rolar ${skill.label} no Privado do Mestre`}
                              >
                                <EyeOff className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Column 2 (4 cols): AC, {iniciativa}, Speed, HP, Death Saves, Attacks, & Custom Macros */}
              <div className="lg:col-span-4 space-y-4">
                {/* Top Combat Triad: CA, Iniciativa ({iniciativa}), Deslocamento */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3 text-center">
                    <Shield className="w-4 h-4 text-[#C4A657] mx-auto mb-1" />
                    <input
                      type="number"
                      aria-label="Classe de Armadura"
                      value={sheet.classeArmadura}
                      onChange={(e) => updateField('classeArmadura', Number(e.target.value) || 10)}
                      className="w-full text-center text-xl font-bold font-mono tabular-nums text-[#E8E1D2] bg-transparent focus:outline-none"
                    />
                    <span className="text-[10px] font-bold uppercase text-[#989080] block mt-0.5">
                      Classe Armd
                    </span>
                  </div>

                  <div className="bg-[#2C281F] border border-[#C4A657]/50 rounded-xl p-3 text-center">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onRollFromSheet({
                            sheet,
                            tipoAcao: 'iniciativa',
                            titulo: `Iniciativa (${sheet.nomePersonagem})`,
                            formula: `1d20+{iniciativa}`,
                            privadoMestre: rollPrivateDefault,
                          })
                        }
                        className="text-xl font-bold font-mono tabular-nums text-[#E3CB80] hover:text-[#E8E1D2] cursor-pointer"
                        title="Clique para rolar 1d20+{iniciativa}"
                      >
                        {formatModifier(initMod)}
                      </button>
                    </div>
                    <span className="text-[10px] font-bold uppercase text-[#C4A657] block mt-1">
                      {'{iniciativa}'}
                    </span>
                  </div>

                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3 text-center">
                    <input
                      type="text"
                      aria-label="Deslocamento"
                      value={sheet.deslocamento}
                      onChange={(e) => updateField('deslocamento', e.target.value)}
                      className="w-full text-center text-lg font-bold font-mono text-[#E8E1D2] bg-transparent focus:outline-none mt-1"
                    />
                    <span className="text-[10px] font-bold uppercase text-[#989080] block mt-1">
                      Desloc.
                    </span>
                  </div>
                </div>

                {/* Hit Points (Pontos de Vida Atuais, Máximos e Temporários) */}
                <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-[#547C55] flex items-center gap-1.5">
                      <Heart className="w-4 h-4" />
                      Pontos de Vida
                    </span>
                    <span className="text-xs font-mono text-[#989080]">
                      Dados de Vida: {sheet.dadosVidaTotal}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="bg-[#100F0D] border border-[#373126] rounded-lg p-2 text-center">
                      <span className="text-[10px] text-[#989080] block">PV ATUAIS</span>
                      <input
                        type="number"
                        aria-label="Pontos de Vida Atuais"
                        value={sheet.pvAtual}
                        onChange={(e) => updateField('pvAtual', Number(e.target.value))}
                        className="w-full text-center text-lg font-bold font-mono tabular-nums text-[#547C55] bg-transparent focus:outline-none"
                      />
                    </div>
                    <div className="bg-[#100F0D] border border-[#373126] rounded-lg p-2 text-center">
                      <span className="text-[10px] text-[#989080] block">PV TOTAIS</span>
                      <input
                        type="number"
                        aria-label="Pontos de Vida Totais"
                        value={sheet.pvMaximo}
                        onChange={(e) => updateField('pvMaximo', Number(e.target.value))}
                        className="w-full text-center text-lg font-bold font-mono tabular-nums text-[#E8E1D2] bg-transparent focus:outline-none"
                      />
                    </div>
                    <div className="bg-[#100F0D] border border-[#373126] rounded-lg p-2 text-center">
                      <span className="text-[10px] text-[#989080] block">TEMPORÁRIOS</span>
                      <input
                        type="number"
                        aria-label="Pontos de Vida Temporários"
                        value={sheet.pvTemporario}
                        onChange={(e) => updateField('pvTemporario', Number(e.target.value))}
                        className="w-full text-center text-lg font-bold font-mono tabular-nums text-[#E3CB80] bg-transparent focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Death Saves (Testes Contra a Morte) */}
                  <div className="flex items-center justify-between pt-2 border-t border-[#373126] text-xs">
                    <span className="text-[#989080] font-medium">Testes Contra a Morte</span>
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-[#547C55] mr-1">Sucessos</span>
                        {[1, 2, 3].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              updateField('sucessosMorte', sheet.sucessosMorte === n ? n - 1 : n)
                            }
                            className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                              sheet.sucessosMorte >= n
                                ? 'bg-[#547C55] border-[#547C55]'
                                : 'border-[#373126]'
                            }`}
                            aria-label={`Sucesso contra a morte ${n}`}
                          />
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-[#843F3A] mr-1">Fracassos</span>
                        {[1, 2, 3].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              updateField('fracassosMorte', sheet.fracassosMorte === n ? n - 1 : n)
                            }
                            className={`w-3.5 h-3.5 rounded-full border cursor-pointer ${
                              sheet.fracassosMorte >= n ? 'bg-[#843F3A] border-[#843F3A]' : 'border-[#373126]'
                            }`}
                            aria-label={`Fracasso contra a morte ${n}`}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* RESISTÊNCIAS & IMUNIDADES A DANO — Aplicadas automaticamente ao sofrer dano */}
                <div
                  className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5 space-y-2.5"
                  data-testid="sheet-resistances-panel"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80] flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-[#C4A657]" />
                        Resistências
                      </h3>
                      <span className="text-[10px] text-[#989080] block">
                        Resistências (½) e Imunidades (0) checadas automaticamente no dano
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenResistanceModal}
                      data-testid="sheet-resistances-add-btn"
                      aria-label="Adicionar ou editar resistências e imunidades"
                      title="Selecionar resistências e imunidades a dano"
                      className="w-7 h-7 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] font-bold flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>

                  {savedResistanceKeys.length === 0 && savedImmunityKeys.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#373126] bg-[#100F0D]/70 px-3 py-2 text-[11px] text-[#989080]">
                      Nenhuma resistência ou imunidade definida. Clique no{' '}
                      <span className="text-[#E3CB80] font-bold">+</span> para adicionar.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {savedResistanceKeys.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#547C55] block">
                            Resistência (½ dano)
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {savedResistanceKeys.map((key) => {
                              const meta = DAMAGE_TYPE_MAP[key];
                              return (
                                <span
                                  key={key}
                                  data-testid={`saved-defense-resistencia-${key}`}
                                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#100F0D] border border-[#547C55]/70 text-[11px] text-[#E8E1D2]"
                                >
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: meta.color }}
                                  />
                                  <span className="font-medium">{meta.label}</span>
                                  <span className="text-[10px] font-mono font-bold text-[#547C55]">
                                    ½
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSavedDefense(key)}
                                    aria-label={`Remover resistência a ${meta.label}`}
                                    className="text-[#989080] hover:text-[#843F3A] cursor-pointer ml-0.5"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {savedImmunityKeys.length > 0 && (
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#E3CB80] block">
                            Imunidade (0 dano)
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {savedImmunityKeys.map((key) => {
                              const meta = DAMAGE_TYPE_MAP[key];
                              return (
                                <span
                                  key={key}
                                  data-testid={`saved-defense-imunidade-${key}`}
                                  className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[#100F0D] border border-[#C4A657]/80 text-[11px] text-[#E8E1D2]"
                                >
                                  <span
                                    className="w-2 h-2 rounded-full shrink-0"
                                    style={{ backgroundColor: meta.color }}
                                  />
                                  <span className="font-medium">{meta.label}</span>
                                  <span className="text-[10px] font-mono font-bold text-[#E3CB80]">
                                    Imune
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSavedDefense(key)}
                                    aria-label={`Remover imunidade a ${meta.label}`}
                                    className="text-[#989080] hover:text-[#843F3A] cursor-pointer ml-0.5"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* CONDIÇÕES DE STATUS (D&D 5E OFICIAL) — Sincroniza Ícones sobre o Token no Mapa Tático */}
                <div
                  className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5 space-y-2.5"
                  data-testid="sheet-conditions-panel"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80] flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#C4A657]" />
                        Condições de Status (D&D 5e)
                      </h3>
                      <span className="text-[10px] text-[#989080] block">
                        Aplica ícones visuais diretamente sobre o token no mapa tático
                      </span>
                    </div>
                    {(sheet.condicoes?.length || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => updateField('condicoes', [])}
                        className="px-2 py-0.5 rounded bg-[#843F3A]/25 hover:bg-[#843F3A] border border-[#843F3A]/60 text-[10px] font-semibold text-[#E8E1D2] transition-colors cursor-pointer"
                        title="Remover todas as condições ativas"
                      >
                        Limpar ({sheet.condicoes?.length})
                      </button>
                    )}
                  </div>

                  {/* Grid of 16 Official D&D 5e Conditions */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {DND_CONDITIONS.map((cond) => {
                      const active = hasConditionInList(sheet.condicoes, cond.key);
                      return (
                        <button
                          key={cond.key}
                          type="button"
                          onClick={() =>
                            updateField(
                              'condicoes',
                              toggleConditionInList(sheet.condicoes, cond.key)
                            )
                          }
                          title={`${cond.label} (${cond.englishName}): ${cond.resumo}`}
                          aria-pressed={active}
                          data-testid={`condition-btn-${cond.key}`}
                          className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-left text-[11px] font-medium transition-all cursor-pointer ${
                            active
                              ? 'bg-[#211E18] text-[#E8E1D2] shadow-md ring-1'
                              : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2] hover:border-[#C4A657]/50'
                          }`}
                          style={
                            active
                              ? {
                                  borderColor: cond.color,
                                  boxShadow: `0 0 10px -2px ${cond.color}55`,
                                }
                              : undefined
                          }
                        >
                          <span className="text-sm leading-none shrink-0">{cond.icon}</span>
                          <span className="truncate">{cond.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Conditions Mechanical Summary List */}
                  {(sheet.condicoes?.length || 0) > 0 && (
                    <div className="pt-2 border-t border-[#373126] space-y-1">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#989080] block">
                        Efeitos Ativos no Token ({sheet.condicoes?.length}):
                      </span>
                      <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                        {(sheet.condicoes || []).map((cName) => {
                          const meta = getConditionMeta(cName);
                          return (
                            <div
                              key={meta.key}
                              className="flex items-start justify-between gap-2 px-2 py-1 rounded bg-[#100F0D] border border-[#373126] text-[11px]"
                            >
                              <div className="min-w-0">
                                <span
                                  className="font-bold mr-1"
                                  style={{ color: meta.color }}
                                >
                                  {meta.icon} {meta.label}:
                                </span>
                                <span className="text-[#E8E1D2]">{meta.resumo}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  updateField(
                                    'condicoes',
                                    toggleConditionInList(sheet.condicoes, meta.key)
                                  )
                                }
                                className="text-[#989080] hover:text-[#843F3A] shrink-0 cursor-pointer"
                                title={`Remover ${meta.label}`}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* ATAQUES E MAGIAS */}
                <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80] mb-2.5">
                    Ataques e Conjurações Rápidas
                  </h3>
                  <div className="space-y-2 mb-3">
                    {sheet.ataques.map((atk) => (
                      <div
                        key={atk.id}
                        className="bg-[#100F0D] border border-[#373126] rounded-lg p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#E8E1D2] truncate">{atk.nome}</div>
                          <div className="text-[11px] font-mono text-[#989080]">
                            Bônus: <span className="text-[#E3CB80]">{atk.bonusAtaque}</span> · Dano:{' '}
                            <span className="text-[#843F3A]">{atk.danoFormula}</span> ({atk.tipoDano})
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onRollFromSheet({
                                sheet,
                                tipoAcao: 'ataque',
                                titulo: `Ataque: ${atk.nome}`,
                                formula: atk.bonusAtaque.startsWith('+') || atk.bonusAtaque.startsWith('-')
                                  ? `1d20${atk.bonusAtaque}`
                                  : '1d20',
                                danoFormula: atk.danoFormula,
                                tipoDano: atk.tipoDano,
                                privadoMestre: rollPrivateDefault,
                              })
                            }
                            className="px-2.5 py-1 rounded bg-[#843F3A]/35 hover:bg-[#843F3A] border border-[#843F3A]/60 text-[#E8E1D2] text-xs font-semibold transition-colors cursor-pointer"
                          >
                            Atacar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onRollFromSheet({
                                sheet,
                                tipoAcao: 'ataque',
                                titulo: `Ataque: ${atk.nome} (Privado GM)`,
                                formula: atk.bonusAtaque.startsWith('+') || atk.bonusAtaque.startsWith('-')
                                  ? `1d20${atk.bonusAtaque}`
                                  : '1d20',
                                danoFormula: atk.danoFormula,
                                tipoDano: atk.tipoDano,
                                privadoMestre: true,
                              })
                            }
                            className="p-1.5 rounded bg-[#211E18] border border-[#373126] hover:border-[#C4A657] text-[#989080] hover:text-[#E3CB80] cursor-pointer"
                            title="Atacar em Privado (Mestre)"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'ataques',
                                sheet.ataques.filter((a) => a.id !== atk.id)
                              )
                            }
                            className="p-1 text-[#989080] hover:text-[#843F3A] cursor-pointer"
                            aria-label={`Remover ataque ${atk.nome}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Quick Add Attack Form */}
                  <form onSubmit={handleAddAttack} className="grid grid-cols-12 gap-1.5">
                    <input
                      type="text"
                      placeholder="Nome da arma/ataque"
                      value={newAttackName}
                      onChange={(e) => setNewAttackName(e.target.value)}
                      className="col-span-5 px-2 py-1 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="+7"
                      value={newAttackBonus}
                      onChange={(e) => setNewAttackBonus(e.target.value)}
                      className="col-span-2 px-2 py-1 text-xs font-mono bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="1d8+4"
                      value={newAttackDamage}
                      onChange={(e) => setNewAttackDamage(e.target.value)}
                      className="col-span-3 px-2 py-1 text-xs font-mono bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="col-span-2 bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] font-bold rounded flex items-center justify-center text-xs cursor-pointer"
                      aria-label="Adicionar ataque"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </form>
                </div>

                {/* SISTEMA DE MACROS CUSTOMIZÁVEIS */}
                <div className="bg-[#2C281F] border border-[#C4A657]/40 rounded-xl p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80] flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#C4A657]" />
                      Macros Customizáveis de Habilidades
                    </h3>
                    <span className="text-[10px] font-mono text-[#989080]">
                      Aceita {'{lvl}'}, {'{iniciativa}'}, {'{proficiencia}'} e mods
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1 mb-2.5" data-testid="macro-var-chips">
                    {MACRO_QUICK_VARS.map((token) => (
                      <button
                        key={token}
                        type="button"
                        onClick={() => setNewMacroFormula((prev) => `${prev}${prev && !prev.endsWith('+') && !prev.endsWith(' ') ? '+' : ''}${token}`)}
                        className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] hover:border-[#C4A657] text-[10px] font-mono text-[#E3CB80] hover:bg-[#373126] transition-colors cursor-pointer"
                        title={`Inserir ${token} na fórmula da macro`}
                      >
                        {token}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 mb-3">
                    {sheet.macros.map((mac) => (
                      <div
                        key={mac.id}
                        className="bg-[#100F0D] border border-[#373126] rounded-lg p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#E8E1D2] truncate">{mac.nome}</div>
                          <div className="text-[11px] font-mono text-[#E3CB80] truncate">
                            {mac.formula} {mac.danoFormula ? `· Dano: ${mac.danoFormula}` : ''}
                          </div>
                          {mac.descricao && (
                            <div className="text-[11px] text-[#989080] truncate">{mac.descricao}</div>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onRollFromSheet({
                                sheet,
                                tipoAcao: 'macro',
                                titulo: `Macro: ${mac.nome}`,
                                formula: mac.formula,
                                danoFormula: mac.danoFormula,
                                privadoMestre: Boolean(mac.privadoPadrao || rollPrivateDefault),
                                detalhesTexto: mac.descricao,
                              })
                            }
                            className="px-2.5 py-1 rounded bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold transition-colors cursor-pointer"
                          >
                            Executar
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onRollFromSheet({
                                sheet,
                                tipoAcao: 'macro',
                                titulo: `Macro: ${mac.nome} (Privado GM)`,
                                formula: mac.formula,
                                danoFormula: mac.danoFormula,
                                privadoMestre: true,
                                detalhesTexto: mac.descricao,
                              })
                            }
                            className="p-1.5 rounded bg-[#211E18] border border-[#373126] hover:border-[#C4A657] text-[#989080] hover:text-[#E3CB80] cursor-pointer"
                            title="Executar Macro em Privado para o Mestre"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateField(
                                'macros',
                                sheet.macros.filter((m) => m.id !== mac.id)
                              )
                            }
                            className="p-1 text-[#989080] hover:text-[#843F3A] cursor-pointer"
                            aria-label={`Excluir macro ${mac.nome}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Create Custom Macro Form */}
                  <form onSubmit={handleAddMacro} className="space-y-2 pt-2 border-t border-[#373126]">
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        placeholder="Nome da Macro (ex: Ataque Furtivo)"
                        value={newMacroName}
                        onChange={(e) => setNewMacroName(e.target.value)}
                        className="px-2.5 py-1.5 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Fórmula (ex: 1d20+{destreza_mod})"
                        value={newMacroFormula}
                        onChange={(e) => setNewMacroFormula(e.target.value)}
                        className="px-2.5 py-1.5 text-xs font-mono bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Dano extra opcional (ex: 3d6)"
                        value={newMacroDamage}
                        onChange={(e) => setNewMacroDamage(e.target.value)}
                        className="w-1/3 px-2.5 py-1.5 text-xs font-mono bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Descrição ou efeito..."
                        value={newMacroDesc}
                        onChange={(e) => setNewMacroDesc(e.target.value)}
                        className="flex-1 px-2.5 py-1.5 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold rounded whitespace-nowrap cursor-pointer"
                      >
                        + Salvar Macro
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              {/* Column 3 (4 cols): Traço da Espécie, Idiomas, Moedas & Inventário, Personalidade */}
              <div className="lg:col-span-4 space-y-4">
                {/* Traço da Espécie */}
                <div
                  className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5 space-y-2"
                  data-testid="sheet-species-traits-section"
                >
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sheet-traco-especie"
                      className="text-xs font-bold uppercase tracking-wider text-[#E3CB80]"
                    >
                      Traço da Espécie
                    </label>
                    <span className="text-[10px] text-[#989080]">{sheet.raca || 'Espécie'}</span>
                  </div>
                  <textarea
                    id="sheet-traco-especie"
                    rows={4}
                    placeholder="Anote os traços, sentidos e habilidades naturais da sua espécie..."
                    value={sheet.tracoEspecie || ''}
                    onChange={(e) => updateField('tracoEspecie', e.target.value)}
                    className="w-full p-2.5 text-xs bg-[#100F0D] border border-[#373126] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none focus:border-[#C4A657] leading-relaxed"
                  />
                </div>

                {/* Idiomas */}
                <div
                  className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5 space-y-2"
                  data-testid="sheet-languages-section"
                >
                  <label
                    htmlFor="sheet-idiomas"
                    className="text-xs font-bold uppercase tracking-wider text-[#E3CB80] block"
                  >
                    Idiomas
                  </label>
                  <textarea
                    id="sheet-idiomas"
                    rows={3}
                    placeholder="Ex: Comum, Élfico, Dracônico, Anão..."
                    value={sheet.idiomasProficiencias}
                    onChange={(e) => updateField('idiomasProficiencias', e.target.value)}
                    className="w-full p-2.5 text-xs bg-[#100F0D] border border-[#373126] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none focus:border-[#C4A657] leading-relaxed"
                  />
                </div>

                {/* Moedas (PC, PP, PE, PO, PL) & Equipamento */}
                <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#E3CB80] mb-2">
                    Moedas e Inventário
                  </h3>
                  <div className="grid grid-cols-5 gap-1.5 mb-3" data-testid="sheet-coins-grid">
                    {(['pc', 'pp', 'pe', 'po', 'pl'] as const).map((coin) => (
                      <div
                        key={coin}
                        className="bg-[#100F0D] border border-[#373126] rounded-lg py-2 px-1 flex flex-col items-center justify-center gap-0.5"
                      >
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#C4A657] leading-none text-center">
                          {coin.toUpperCase()}
                        </span>
                        <input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          aria-label={`Moedas ${coin.toUpperCase()}`}
                          value={sheet.moedas[coin]}
                          onChange={(e) =>
                            updateField('moedas', {
                              ...sheet.moedas,
                              [coin]: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full px-0 text-center text-sm font-bold font-mono tabular-nums leading-none text-[#E8E1D2] bg-transparent focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto mb-2 pr-1">
                    {sheet.inventario.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#100F0D] border border-[#373126] text-xs"
                      >
                        <div className="truncate">
                          <span className="font-mono text-[#E3CB80] mr-1.5">{item.quantidade}x</span>
                          <span className="text-[#E8E1D2]">{item.nome}</span>
                          <span className="text-[#989080] ml-1.5">({item.peso})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              'inventario',
                              sheet.inventario.filter((i) => i.id !== item.id)
                            )
                          }
                          className="text-[#989080] hover:text-[#843F3A] ml-2 cursor-pointer"
                          aria-label={`Remover item ${item.nome}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleAddInventoryItem} className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Novo item ou equipamento..."
                      value={newItemName}
                      onChange={(e) => setNewItemName(e.target.value)}
                      className="flex-1 px-2.5 py-1 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                    />
                    <input
                      type="number"
                      value={newItemQty}
                      onChange={(e) => setNewItemQty(Number(e.target.value))}
                      className="w-12 px-1.5 py-1 text-xs font-mono bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] text-center focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] font-bold rounded text-xs cursor-pointer"
                    >
                      + Item
                    </button>
                  </form>
                </div>

                {/* Personalidade, Ideais, Ligações, Defeitos */}
                <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5 space-y-2.5">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-[#989080] block mb-1">
                      Traços de Personalidade
                    </label>
                    <textarea
                      rows={2}
                      value={sheet.tracosPersonalidade}
                      onChange={(e) => updateField('tracosPersonalidade', e.target.value)}
                      className="w-full p-2 text-xs bg-[#100F0D] border border-[#373126] rounded text-[#E8E1D2] focus:outline-none focus:border-[#C4A657]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-[#989080] block mb-1">
                      Ideais & Ligações
                    </label>
                    <textarea
                      rows={2}
                      value={sheet.ideais}
                      onChange={(e) => updateField('ideais', e.target.value)}
                      className="w-full p-2 text-xs bg-[#100F0D] border border-[#373126] rounded text-[#E8E1D2] focus:outline-none focus:border-[#C4A657]"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 2: HISTÓRIA, APARÊNCIA, ALIADOS E TESOURO (Matches Page 2 of User PDF) */}
          {activePage === 'page2' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 bg-[#2C281F] border border-[#373126] rounded-xl p-4">
                {[
                  { label: 'IDADE', field: 'idade' as const },
                  { label: 'ALTURA', field: 'altura' as const },
                  { label: 'PESO', field: 'pesoCorp' as const },
                  { label: 'OLHOS', field: 'olhos' as const },
                  { label: 'PELE', field: 'pele' as const },
                  { label: 'CABELOS', field: 'cabelos' as const },
                ].map((item) => (
                  <div key={item.field}>
                    <label className="text-[10px] font-bold text-[#989080] block mb-1">{item.label}</label>
                    <input
                      type="text"
                      value={sheet[item.field]}
                      onChange={(e) => updateField(item.field, e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded text-[#E8E1D2] focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-4 space-y-4">
                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4 text-center">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold uppercase text-[#E3CB80]">
                        Aparência do Personagem
                      </span>
                      <label className="flex items-center gap-1 text-xs text-[#C4A657] hover:text-[#E3CB80] hover:underline cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Sem Perda
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleLosslessAppearanceUpload}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <div className="w-full h-56 bg-[#100F0D] border border-[#373126] rounded-xl flex items-center justify-center overflow-hidden">
                      <img
                        src={sheet.aparenciaUrl || sheet.avatarUrl}
                        alt={sheet.nomePersonagem}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                  </div>

                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4">
                    <label className="text-xs font-bold uppercase text-[#E3CB80] block mb-2">
                      História do Personagem
                    </label>
                    <textarea
                      rows={8}
                      value={sheet.historiaPersonagem}
                      onChange={(e) => updateField('historiaPersonagem', e.target.value)}
                      className="w-full p-3 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] leading-relaxed focus:outline-none"
                    />
                  </div>
                </div>

                <div className="lg:col-span-8 space-y-4">
                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4">
                    <label className="text-xs font-bold uppercase text-[#E3CB80] block mb-2">
                      Aliados e Organizações
                    </label>
                    <textarea
                      rows={5}
                      value={sheet.aliadosOrganizacoes}
                      onChange={(e) => updateField('aliadosOrganizacoes', e.target.value)}
                      className="w-full p-3 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] focus:outline-none"
                    />
                  </div>

                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4">
                    <label className="text-xs font-bold uppercase text-[#E3CB80] block mb-2">
                      Outras Características e Idiomas
                    </label>
                    <textarea
                      rows={5}
                      value={sheet.idiomasProficiencias}
                      onChange={(e) => updateField('idiomasProficiencias', e.target.value)}
                      className="w-full p-3 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] focus:outline-none"
                    />
                  </div>

                  <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-4">
                    <label className="text-xs font-bold uppercase text-[#E3CB80] block mb-2">
                      Tesouro & Relíquias
                    </label>
                    <textarea
                      rows={4}
                      value={sheet.tesouro}
                      onChange={(e) => updateField('tesouro', e.target.value)}
                      className="w-full p-3 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 3: GRIMÓRIO E CONJURAÇÃO (Matches Page 3 of User PDF: Classe de Conjurador, Int, CD 16, +8, Truques & Níveis 1..9) */}
          {activePage === 'page3' && (
            <div className="space-y-5">
              {/* Spellcasting Header Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 bg-[#2C281F] border border-[#373126] rounded-xl p-4">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#989080] block mb-1">
                    CLASSE DE CONJURADOR
                  </span>
                  <input
                    type="text"
                    value={sheet.classeConjurador}
                    onChange={(e) => updateField('classeConjurador', e.target.value)}
                    placeholder="Ex: Mago, Clérigo, Bardo"
                    className="w-full px-3 py-1.5 text-sm font-semibold bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                  />
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-[#989080] block mb-1">
                    HABILIDADE CHAVE
                  </span>
                  <select
                    value={sheet.habilidadeChaveConjuracao}
                    onChange={(e) => updateField('habilidadeChaveConjuracao', e.target.value as AbilityKey)}
                    className="w-full px-3 py-1.5 text-sm font-semibold bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E3CB80] focus:outline-none"
                  >
                    {ABILITY_ORDER.map((ab) => (
                      <option key={ab} value={ab}>
                        {ABILITY_LABELS[ab].nome} ({ABILITY_LABELS[ab].sigla})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="text-center bg-[#100F0D] border border-[#373126] rounded-lg p-2">
                  <span className="text-[10px] font-bold uppercase text-[#989080] block">
                    CD DO TR DE MAGIA
                  </span>
                  <span className="text-xl font-bold font-mono text-[#E3CB80] tabular-nums">
                    {spellDC}
                  </span>
                </div>

                <div className="text-center bg-[#100F0D] border border-[#373126] rounded-lg p-2">
                  <span className="text-[10px] font-bold uppercase text-[#989080] block">
                    BÔNUS DE ATAQUE DE MAGIA
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onRollFromSheet({
                        sheet,
                        tipoAcao: 'magia',
                        titulo: `Ataque Mágico (${sheet.nomePersonagem})`,
                        formula: `1d20${formatModifier(spellAtk)}`,
                        privadoMestre: rollPrivateDefault,
                      })
                    }
                    className="text-xl font-bold font-mono text-[#C4A657] hover:text-[#E3CB80] tabular-nums cursor-pointer"
                  >
                    {formatModifier(spellAtk)}
                  </button>
                </div>
              </div>

              {/* Add Spell Form */}
              <form
                onSubmit={handleAddSpell}
                className="bg-[#2C281F] border border-[#373126] rounded-xl p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    placeholder="Nome da Magia (ex: Onda do Trovão, Velocidade, Shield)"
                    value={newSpellName}
                    onChange={(e) => setNewSpellName(e.target.value)}
                    data-testid="new-spell-name"
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                  />
                  <select
                    value={newSpellLevel}
                    onChange={(e) => setNewSpellLevel(Number(e.target.value))}
                    className="px-3 py-1.5 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] focus:outline-none"
                  >
                    <option value={0}>0 — Truque (Cantrip)</option>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}º Círculo
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Dano opcional (ex: 3d6)"
                    value={newSpellDamage}
                    onChange={(e) => setNewSpellDamage(e.target.value)}
                    className="w-36 px-3 py-1.5 text-xs font-mono bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="add-spell-btn"
                    className="px-4 py-1.5 bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold rounded-lg cursor-pointer"
                  >
                    + Adicionar Magia
                  </button>
                </div>
                <textarea
                  rows={2}
                  placeholder="Descrição da magia (efeito, duração, salvaguarda, alcance)..."
                  value={newSpellDesc}
                  onChange={(e) => setNewSpellDesc(e.target.value)}
                  data-testid="new-spell-desc"
                  className="w-full px-3 py-1.5 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                />
              </form>

              {/* Spell Levels Grid (0 to 9) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((lvl) => {
                  const spellsAtLevel = sheet.magias.filter((m) => m.nivel === lvl);
                  const slots = sheet.espacosMagia?.[lvl] || { total: 0, usados: 0 };
                  return (
                    <div
                      key={lvl}
                      className="bg-[#2C281F] border border-[#373126] rounded-xl p-3.5 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between border-b border-[#373126] pb-2 mb-2.5">
                          <span className="text-xs font-bold uppercase text-[#E3CB80]">
                            {lvl === 0 ? '0 · TRUQUES (CANTRIPS)' : `NÍVEL ${lvl} DE MAGIA`}
                          </span>
                          {lvl > 0 && (
                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#989080]">
                              <span>Espaços:</span>
                              <input
                                type="number"
                                min={0}
                                max={9}
                                value={slots.usados}
                                onChange={(e) =>
                                  updateField('espacosMagia', {
                                    ...sheet.espacosMagia,
                                    [lvl]: { ...slots, usados: Number(e.target.value) || 0 },
                                  })
                                }
                                className="w-8 text-center bg-[#100F0D] border border-[#373126] rounded text-[#E3CB80] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                              <span>/</span>
                              <input
                                type="number"
                                min={0}
                                max={9}
                                value={slots.total}
                                onChange={(e) =>
                                  updateField('espacosMagia', {
                                    ...sheet.espacosMagia,
                                    [lvl]: { ...slots, total: Number(e.target.value) || 0 },
                                  })
                                }
                                className="w-8 text-center bg-[#100F0D] border border-[#373126] rounded text-[#E8E1D2] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                            </div>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          {spellsAtLevel.length === 0 && (
                            <p className="text-xs text-[#989080] italic">Nenhuma magia registrada.</p>
                          )}
                          {spellsAtLevel.map((sp) => (
                            <div
                              key={sp.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#100F0D] border border-[#373126] text-xs"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-medium text-[#E8E1D2] truncate">{sp.nome}</span>
                                <button
                                  type="button"
                                  data-testid={`spell-info-btn-${sp.id}`}
                                  onClick={() =>
                                    setSpellViewer({
                                      spell: sp,
                                      editing: false,
                                      nome: sp.nome,
                                      formulaDano: sp.formulaDano || '',
                                      descricao: sp.descricao || '',
                                    })
                                  }
                                  title={sp.descricao ? 'Ver descrição da magia' : 'Adicionar descrição da magia'}
                                  aria-label={`Ver descrição de ${sp.nome}`}
                                  className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                                    sp.descricao
                                      ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80] hover:bg-[#C4A657] hover:text-[#100F0D]'
                                      : 'bg-[#211E18] border-[#373126] text-[#989080] hover:border-[#C4A657] hover:text-[#E3CB80]'
                                  }`}
                                >
                                  !
                                </button>
                                {sp.formulaDano && (
                                  <span className="font-mono text-[#843F3A] shrink-0">({sp.formulaDano})</span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onRollFromSheet({
                                      sheet,
                                      tipoAcao: 'magia',
                                      titulo: `Magia: ${sp.nome} (${lvl === 0 ? 'Truque' : `${lvl}º Círculo`})`,
                                      formula: `1d20${formatModifier(spellAtk)}`,
                                      danoFormula: sp.formulaDano,
                                      tipoDano: 'Mágico',
                                      privadoMestre: rollPrivateDefault,
                                      detalhesTexto: sp.descricao
                                        ? `CD ${spellDC} (${ABILITY_LABELS[sheet.habilidadeChaveConjuracao].sigla}) · ${sp.descricao}`
                                        : `CD do TR ${spellDC} (${ABILITY_LABELS[sheet.habilidadeChaveConjuracao].sigla})`,
                                    })
                                  }
                                  className="px-2 py-0.5 rounded bg-[#C4A657]/20 hover:bg-[#C4A657] text-[#E3CB80] hover:text-[#100F0D] border border-[#C4A657]/50 text-[11px] font-semibold cursor-pointer"
                                >
                                  Conjurar
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateField(
                                      'magias',
                                      sheet.magias.filter((m) => m.id !== sp.id)
                                    )
                                  }
                                  className="text-[#989080] hover:text-[#843F3A] cursor-pointer"
                                  aria-label={`Remover magia ${sp.nome}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* PAGE 4: HABILIDADES & TALENTOS */}
          {activePage === 'features' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5" data-testid="sheet-features-page">
              {FEATURE_CATEGORIES.map((cat) => {
                const items = sheet[cat.key] || [];
                return (
                  <div
                    key={cat.key}
                    data-testid={`feature-section-${cat.key}`}
                    className="bg-[#2C281F] border border-[#373126] rounded-xl p-4 flex flex-col gap-3"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-[#373126] pb-2.5">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold uppercase tracking-wider text-[#E3CB80]">
                          {cat.title}
                        </h3>
                        <p className="text-[11px] text-[#989080] mt-0.5">{cat.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        data-testid={`feature-add-btn-${cat.key}`}
                        aria-label={`Adicionar em ${cat.title}`}
                        title={`Adicionar ${cat.title}`}
                        onClick={() =>
                          setFeatureEditor({
                            category: cat.key,
                            editingId: null,
                            nome: '',
                            descricao: '',
                          })
                        }
                        className="w-8 h-8 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    {items.length === 0 ? (
                      <p className="text-xs text-[#989080] italic py-4 text-center border border-dashed border-[#373126] rounded-lg">
                        {cat.emptyText}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {items.map((item) => (
                          <div
                            key={item.id}
                            data-testid={`feature-row-${item.id}`}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#100F0D] border border-[#373126] hover:border-[#C4A657]/50 transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-semibold text-[#E8E1D2] truncate">
                                {item.nome}
                              </span>
                              <button
                                type="button"
                                data-testid={`feature-info-btn-${item.id}`}
                                aria-label={`Ver descrição de ${item.nome}`}
                                title="Ver descrição"
                                onClick={() =>
                                  setFeatureViewer({
                                    category: cat.key,
                                    entry: item,
                                  })
                                }
                                className="w-5 h-5 rounded-full bg-[#C4A657]/20 hover:bg-[#C4A657] border border-[#C4A657] text-[#E3CB80] hover:text-[#100F0D] text-[11px] font-bold flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                              >
                                !
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteFeature(cat.key, item.id)}
                              aria-label={`Remover ${item.nome}`}
                              className="text-[#989080] hover:text-[#843F3A] shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Criar / Editar Habilidade ou Talento */}
      {featureEditor && (() => {
        const meta = FEATURE_CATEGORIES.find((c) => c.key === featureEditor.category)!;
        return (
          <div
            className="fixed inset-0 z-50 bg-[#100F0D]/80 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={featureEditor.editingId ? `Editar ${meta.title}` : `Nova ${meta.title}`}
            data-testid="feature-editor-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setFeatureEditor(null);
            }}
          >
            <form
              onSubmit={handleSaveFeature}
              className="w-full max-w-md bg-[#211E18] border border-[#C4A657]/60 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="bg-[#2C281F] border-b border-[#373126] px-4 py-3 flex items-center justify-between">
                <h4 className="text-sm font-bold text-[#E3CB80] uppercase tracking-wider">
                  {featureEditor.editingId ? `Editar · ${meta.title}` : `Adicionar · ${meta.title}`}
                </h4>
                <button
                  type="button"
                  onClick={() => setFeatureEditor(null)}
                  className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                  aria-label="Fechar janela"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div>
                  <label className="text-[11px] font-bold uppercase text-[#989080] block mb-1">
                    Nome da Habilidade
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    data-testid="feature-editor-name"
                    placeholder={meta.namePlaceholder}
                    value={featureEditor.nome}
                    onChange={(e) =>
                      setFeatureEditor({ ...featureEditor, nome: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-[#989080] block mb-1">
                    Descrição
                  </label>
                  <textarea
                    rows={5}
                    data-testid="feature-editor-desc"
                    placeholder={meta.descPlaceholder}
                    value={featureEditor.descricao}
                    onChange={(e) =>
                      setFeatureEditor({ ...featureEditor, descricao: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none leading-relaxed"
                  />
                </div>
              </div>
              <div className="bg-[#2C281F] border-t border-[#373126] px-4 py-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFeatureEditor(null)}
                  className="px-3 py-1.5 rounded-lg bg-[#100F0D] border border-[#373126] text-xs font-semibold text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  data-testid="feature-editor-save"
                  className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        );
      })()}

      {/* Modal: Visualizar Descrição de Habilidade ou Talento (!) */}
      {featureViewer && (() => {
        const meta = FEATURE_CATEGORIES.find((c) => c.key === featureViewer.category)!;
        return (
          <div
            className="fixed inset-0 z-50 bg-[#100F0D]/80 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={featureViewer.entry.nome}
            data-testid="feature-viewer-modal"
            onClick={(e) => {
              if (e.target === e.currentTarget) setFeatureViewer(null);
            }}
          >
            <div className="w-full max-w-md bg-[#211E18] border border-[#C4A657]/60 rounded-2xl shadow-2xl overflow-hidden">
              <div className="bg-[#2C281F] border-b border-[#373126] px-4 py-3 flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#989080] block">
                    {meta.title}
                  </span>
                  <h4 className="text-base font-bold text-[#E3CB80] mt-0.5">
                    {featureViewer.entry.nome}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setFeatureViewer(null)}
                  className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                  aria-label="Fechar descrição"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4">
                {featureViewer.entry.descricao ? (
                  <p className="text-sm text-[#E8E1D2] leading-relaxed whitespace-pre-wrap">
                    {featureViewer.entry.descricao}
                  </p>
                ) : (
                  <p className="text-xs text-[#989080] italic">
                    Nenhuma descrição informada. Clique em Editar para adicionar os detalhes.
                  </p>
                )}
              </div>
              <div className="bg-[#2C281F] border-t border-[#373126] px-4 py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => handleDeleteFeature(featureViewer.category, featureViewer.entry.id)}
                  className="px-3 py-1.5 rounded-lg bg-[#843F3A]/25 hover:bg-[#843F3A] border border-[#843F3A]/60 text-xs font-semibold text-[#E8E1D2] flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Excluir
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const { category, entry } = featureViewer;
                      setFeatureViewer(null);
                      setFeatureEditor({
                        category,
                        editingId: entry.id,
                        nome: entry.nome,
                        descricao: entry.descricao,
                      });
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#100F0D] border border-[#C4A657]/50 hover:border-[#E3CB80] text-xs font-semibold text-[#E3CB80] flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeatureViewer(null)}
                    className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Visualizar / Editar Descrição de Magia (!) */}
      {spellViewer && (
        <div
          className="fixed inset-0 z-50 bg-[#100F0D]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Magia: ${spellViewer.spell.nome}`}
          data-testid="spell-viewer-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSpellViewer(null);
          }}
        >
          {spellViewer.editing ? (
            <form
              onSubmit={handleSaveSpellDetail}
              className="w-full max-w-md bg-[#211E18] border border-[#C4A657]/60 rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="bg-[#2C281F] border-b border-[#373126] px-4 py-3 flex items-center justify-between">
                <h4 className="text-sm font-bold text-[#E3CB80] uppercase tracking-wider">
                  Editar Magia
                </h4>
                <button
                  type="button"
                  onClick={() => setSpellViewer(null)}
                  className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 space-y-3">
                <div>
                  <label className="text-[11px] font-bold uppercase text-[#989080] block mb-1">
                    Nome
                  </label>
                  <input
                    type="text"
                    required
                    value={spellViewer.nome}
                    onChange={(e) => setSpellViewer({ ...spellViewer, nome: e.target.value })}
                    className="w-full px-3 py-2 text-sm bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-[#989080] block mb-1">
                    Fórmula de Dano (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: 3d6, 8d6"
                    value={spellViewer.formulaDano}
                    onChange={(e) =>
                      setSpellViewer({ ...spellViewer, formulaDano: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold uppercase text-[#989080] block mb-1">
                    Descrição da Magia
                  </label>
                  <textarea
                    rows={5}
                    placeholder="Descreva os efeitos, alcance, duração e salvaguarda da magia..."
                    value={spellViewer.descricao}
                    onChange={(e) =>
                      setSpellViewer({ ...spellViewer, descricao: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg text-[#E8E1D2] placeholder-[#989080] focus:outline-none leading-relaxed"
                  />
                </div>
              </div>
              <div className="bg-[#2C281F] border-t border-[#373126] px-4 py-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSpellViewer({ ...spellViewer, editing: false })}
                  className="px-3 py-1.5 rounded-lg bg-[#100F0D] border border-[#373126] text-xs font-semibold text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </form>
          ) : (
            <div className="w-full max-w-md bg-[#211E18] border border-[#C4A657]/60 rounded-2xl shadow-2xl overflow-hidden">
              <div className="bg-[#2C281F] border-b border-[#373126] px-4 py-3 flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#989080] block">
                    {spellViewer.spell.nivel === 0
                      ? 'Truque'
                      : `${spellViewer.spell.nivel}º Círculo`}
                    {spellViewer.spell.escola ? ` · ${spellViewer.spell.escola}` : ''}
                    {spellViewer.spell.alcance ? ` · Alcance: ${spellViewer.spell.alcance}` : ''}
                  </span>
                  <h4 className="text-base font-bold text-[#E3CB80] mt-0.5">
                    {spellViewer.spell.nome}
                    {spellViewer.spell.formulaDano && (
                      <span className="ml-2 text-xs font-mono text-[#843F3A]">
                        ({spellViewer.spell.formulaDano})
                      </span>
                    )}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSpellViewer(null)}
                  className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4">
                {spellViewer.spell.descricao ? (
                  <p className="text-sm text-[#E8E1D2] leading-relaxed whitespace-pre-wrap">
                    {spellViewer.spell.descricao}
                  </p>
                ) : (
                  <p className="text-xs text-[#989080] italic">
                    Nenhuma descrição registrada para esta magia. Clique em Editar para adicionar.
                  </p>
                )}
              </div>
              <div className="bg-[#2C281F] border-t border-[#373126] px-4 py-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSpellViewer({ ...spellViewer, editing: true })}
                  className="px-3 py-1.5 rounded-lg bg-[#100F0D] border border-[#C4A657]/50 hover:border-[#E3CB80] text-xs font-semibold text-[#E3CB80] flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => setSpellViewer(null)}
                  className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal: Selecionar Resistências & Imunidades a Dano (+) */}
      {resistanceModalDraft && (
        <div
          className="fixed inset-0 z-50 bg-[#100F0D]/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Selecionar Resistências e Imunidades"
          data-testid="sheet-resistances-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResistanceModalDraft(null);
          }}
        >
          <div className="w-full max-w-lg bg-[#211E18] border border-[#C4A657]/70 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
            <div className="bg-[#2C281F] border-b border-[#373126] px-4 py-3 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[#E3CB80] uppercase tracking-wider flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#C4A657]" />
                  Resistências &amp; Imunidades
                </h4>
                <p className="text-[11px] text-[#989080]">
                  Escolha em cada tipo de dano se o personagem tem Resistência (½) ou Imunidade (0).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResistanceModalDraft(null)}
                className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                aria-label="Fechar janela de resistências"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-1.5 rp-scroll">
              {DAMAGE_TYPES.map((dt) => {
                const current = resistanceModalDraft[dt.key] || 'normal';
                return (
                  <div
                    key={dt.key}
                    data-testid={`resistance-row-${dt.key}`}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border transition-colors ${
                      current === 'imunidade'
                        ? 'bg-[#2C281F] border-[#C4A657]/80'
                        : current === 'resistencia'
                          ? 'bg-[#2C281F] border-[#547C55]/75'
                          : 'bg-[#100F0D] border-[#373126]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: dt.color }}
                      />
                      <span className="text-xs font-semibold text-[#E8E1D2] truncate">
                        {dt.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`resistance-opt-${dt.key}-normal`}
                        onClick={() => handleSetDraftDefense(dt.key, 'normal')}
                        className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          current === 'normal'
                            ? 'bg-[#373126] border-[#989080]/60 text-[#E8E1D2]'
                            : 'bg-[#211E18] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                        }`}
                      >
                        Normal
                      </button>
                      <button
                        type="button"
                        data-testid={`resistance-opt-${dt.key}-resistencia`}
                        onClick={() => handleSetDraftDefense(dt.key, 'resistencia')}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          current === 'resistencia'
                            ? 'bg-[#547C55] border-[#547C55] text-[#E8E1D2]'
                            : 'bg-[#211E18] border-[#373126] text-[#989080] hover:border-[#547C55] hover:text-[#E8E1D2]'
                        }`}
                      >
                        Resistência (½)
                      </button>
                      <button
                        type="button"
                        data-testid={`resistance-opt-${dt.key}-imunidade`}
                        onClick={() => handleSetDraftDefense(dt.key, 'imunidade')}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          current === 'imunidade'
                            ? 'bg-[#C4A657] border-[#C4A657] text-[#100F0D]'
                            : 'bg-[#211E18] border-[#373126] text-[#989080] hover:border-[#C4A657] hover:text-[#E3CB80]'
                        }`}
                      >
                        Imunidade (0)
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="bg-[#2C281F] border-t border-[#373126] px-4 py-3 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setResistanceModalDraft({})}
                className="px-2.5 py-1.5 rounded-lg bg-[#100F0D] border border-[#373126] hover:border-[#843F3A] text-[11px] font-semibold text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                Limpar tudo
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setResistanceModalDraft(null)}
                  className="px-3 py-1.5 rounded-lg bg-[#100F0D] border border-[#373126] text-xs font-semibold text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  data-testid="sheet-resistances-confirm-btn"
                  onClick={handleConfirmResistances}
                  className="px-4 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] cursor-pointer"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
