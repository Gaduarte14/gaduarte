/**
 * Motor Puro de Parsing & Conversão do Bestiário 5e.tools
 * -------------------------------------------------------
 * - Converte marcações internas do 5e.tools ({@atk mw}, {@hit 5}, {@damage 2d6+3}, {@spell ...}, {@dc 15}, etc.)
 *   em texto limpo e seguro (sem HTML bruto).
 * - Resolve herança `_copy` de monstros variantes.
 * - Extrai CA, PV, ND (CR), deslocamento, tamanho no grid, resistências/imunidades de dano,
 *   traços, ações, ações bônus, reações, ações lendárias e magias.
 * - Converte qualquer monstro do 5e.tools em uma QuestPortalNote completa com ficha integrada,
 *   variáveis reativas, botões de rolagem clicáveis e metadados de token para o mapa.
 */

import type {
  DamageDefenseType,
  DamageTypeKey,
  SheetFeatureEntry,
  SpellEntry,
} from '../types/vtt.ts';
import { sanitizeDamageDefenses } from './damageTargeting.ts';
import type { NoteSheetData, QuestPortalNote } from './questPortalNotesEngine.ts';

export type BestiaryEdition = '5e' | '5.5e';
export type BestiaryEditionFilter = 'all' | BestiaryEdition;

const CORE_55E_SOURCES = new Set(['XMM', 'XPHB', 'XDMG']);

/**
 * Classifica um livro/monstro do 5e.tools como D&D 5.5e (regras 2024+) ou 5e (2014).
 * Livros principais 2024 (XMM, XPHB, XDMG) ou publicados a partir de 2024-09-01 são 5.5e.
 */
export function classifyBestiaryEdition(source: string, publishedDate?: string): BestiaryEdition {
  const normalizedSource = (source || '').trim().toUpperCase();
  if (CORE_55E_SOURCES.has(normalizedSource)) {
    return '5.5e';
  }
  if (publishedDate && /^\d{4}-\d{2}-\d{2}/.test(publishedDate.trim())) {
    return publishedDate.trim() >= '2024-09-01' ? '5.5e' : '5e';
  }
  return '5e';
}

/**
 * Define se a barra de PV, valores de PV e CA de um token devem ser exibidos para o papel atual.
 * - O Mestre ('mestre') sempre vê PV e CA.
 * - Jogadores ('jogador') não veem PV nem CA quando `ocultarStatusParaJogadores` está ativo.
 */
export function shouldShowTokenCombatStats(
  token: { ocultarStatusParaJogadores?: boolean } | null | undefined,
  userRole: 'mestre' | 'jogador'
): boolean {
  if (userRole === 'mestre') return true;
  if (!token) return true;
  return !token.ocultarStatusParaJogadores;
}

export interface BestiarySummary {
  id: string;
  name: string;
  source: string;
  edition: BestiaryEdition;
  cr: string;
  crNumeric: number;
  type: string;
  typeLabel: string;
  size: string;
  sizeSquares: number;
  ac: number;
  hp: number;
  hasToken: boolean;
  tokenUrl: string;
  hasSpells: boolean;
}

export interface BestiaryEntryObject {
  name?: string;
  entries?: unknown[];
  items?: unknown[];
  type?: string;
  headerEntries?: unknown[];
  footerEntries?: unknown[];
  caption?: string;
  colLabels?: string[];
  rows?: unknown[][];
}

export interface BestiarySpellcastingBlock {
  name?: string;
  type?: string;
  headerEntries?: unknown[];
  footerEntries?: unknown[];
  will?: unknown[];
  constant?: unknown[];
  ritual?: unknown[];
  daily?: Record<string, unknown[]>;
  rest?: Record<string, unknown[]>;
  spells?: Record<
    string,
    {
      slots?: number;
      lower?: number;
      spells?: unknown[];
    }
  >;
  ability?: string;
}

export interface BestiaryMonsterRaw {
  name: string;
  source: string;
  page?: number;
  size?: string[];
  type?: string | { type?: string; tags?: Array<string | { tag?: string; prefix?: string }> };
  alignment?: unknown[];
  ac?: Array<number | { ac?: number; from?: string[]; condition?: string; special?: string }>;
  hp?: { average?: number; formula?: string; special?: string };
  speed?: Record<string, unknown>;
  str?: number;
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  cha?: number;
  save?: Record<string, string>;
  skill?: Record<string, string>;
  senses?: string[];
  passive?: number;
  languages?: string[];
  cr?: string | { cr?: string; lair?: string; coven?: string; xp?: number };
  resist?: unknown[];
  immune?: unknown[];
  vulnerable?: unknown[];
  conditionImmune?: unknown[];
  trait?: BestiaryEntryObject[];
  action?: BestiaryEntryObject[];
  bonus?: BestiaryEntryObject[];
  reaction?: BestiaryEntryObject[];
  legendary?: BestiaryEntryObject[];
  mythic?: BestiaryEntryObject[];
  spellcasting?: BestiarySpellcastingBlock[];
  hasToken?: boolean;
  tokenUrl?: string;
  _copy?: {
    name?: string;
    source?: string;
    _mod?: Record<string, unknown>;
  };
}

export interface BestiaryMonsterDetail extends BestiaryMonsterRaw {
  tokenProxyUrl: string;
  edition?: BestiaryEdition;
}

// ============================================================================
// 1. TABELAS DE TRADUÇÃO & MAPEAMENTO 5E.TOOLS -> ROLLPORTAL (PT-BR)
// ============================================================================

const ENGLISH_TO_PT_DAMAGE_TYPE: Record<string, DamageTypeKey> = {
  acid: 'acido',
  bludgeoning: 'contundente',
  cold: 'frio',
  fire: 'fogo',
  force: 'energia',
  lightning: 'eletrico',
  necrotic: 'necrotico',
  piercing: 'perfurante',
  poison: 'veneno',
  psychic: 'psiquico',
  radiant: 'radiante',
  slashing: 'cortante',
  thunder: 'trovejante',
};

const SIZE_MAP: Record<string, { label: string; squares: number }> = {
  T: { label: 'Miúdo (Tiny)', squares: 1 },
  S: { label: 'Pequeno (Small)', squares: 1 },
  M: { label: 'Médio (Medium)', squares: 1 },
  L: { label: 'Grande (Large)', squares: 2 },
  H: { label: 'Enorme (Huge)', squares: 3 },
  G: { label: 'Imenso (Gargantuan)', squares: 4 },
};

const TYPE_PT_MAP: Record<string, string> = {
  aberration: 'Aberração',
  beast: 'Besta',
  celestial: 'Celestial',
  construct: 'Constructo',
  dragon: 'Dragão',
  elemental: 'Elemental',
  fey: 'Fada',
  fiend: 'Corruptor',
  giant: 'Gigante',
  humanoid: 'Humanoide',
  monstrosity: 'Monstruosidade',
  ooze: 'Limo',
  plant: 'Planta',
  undead: 'Morto-vivo',
};

const ATK_TAG_MAP: Record<string, string> = {
  mw: 'Ataque Corpo a Corpo com Arma',
  rw: 'Ataque à Distância com Arma',
  ms: 'Ataque Corpo a Corpo com Magia',
  rs: 'Ataque à Distância com Magia',
  'mw,rw': 'Ataque Corpo a Corpo ou à Distância com Arma',
  'ms,rs': 'Ataque Corpo a Corpo ou à Distância com Magia',
  m: 'Ataque Corpo a Corpo',
  r: 'Ataque à Distância',
  a: 'Ataque de Área',
  aw: 'Ataque com Arma',
};

// ============================================================================
// 2. LIMPEZA DE TAGS DO 5E.TOOLS ({@...}) -> TEXTO LIMPO & SEGURO
// ============================================================================

export function stripFiveEToolsTags(input: string): string {
  if (!input || typeof input !== 'string') return '';

  let result = input;
  // Resolve tags de dentro para fora (suporta tags aninhadas, até 5 passes)
  for (let pass = 0; pass < 5; pass++) {
    const next = result.replace(/\{@([a-zA-Z0-9]+)(?:\s+([^{}]*))?\}/g, (_m, rawTag: string, rawBody?: string) => {
      const tag = rawTag.toLowerCase();
      const body = (rawBody || '').trim();
      const parts = body.split('|').map((p) => p.trim());
      const first = parts[0] || '';

      switch (tag) {
        case 'atk':
        case 'atkr':
          return `${ATK_TAG_MAP[first.toLowerCase()] || 'Ataque'}:`;
        case 'h':
          return 'Acerto: ';
        case 'm':
          return 'Erro: ';
        case 'hit': {
          if (!first) return '+0';
          const num = Number(first);
          if (!Number.isNaN(num)) {
            return num >= 0 ? `+${num}` : String(num);
          }
          return first.startsWith('+') || first.startsWith('-') ? first : `+${first}`;
        }
        case 'dc':
          return `CD ${first}`;
        case 'damage':
        case 'dice':
        case 'scaledamage':
        case 'scaledice':
          return parts[2] || first;
        case 'recharge':
          return first ? `(Recarga ${first}–6)` : '(Recarga 6)';
        case 'actsave':
          return `Teste de Resistência (${first.toUpperCase()}):`;
        case 'actsavefail':
          return 'Fracasso:';
        case 'actsavesuccess':
          return 'Sucesso:';
        case 'actsavefailby':
          return `Fracasso por ${first} ou mais:`;
        case 'actsavesuccessorfail':
          return 'Sucesso ou Fracasso:';
        case 'acttrigger':
          return 'Gatilho:';
        case 'actresponse':
          return 'Resposta:';
        case 'spell':
        case 'condition':
        case 'creature':
        case 'item':
        case 'skill':
        case 'sense':
        case 'action':
        case 'status':
        case 'variantrule':
        case 'book':
        case 'adventure':
        case 'race':
        case 'class':
        case 'feat':
        case 'optfeature':
        case 'hazard':
        case 'disease':
          // Se houver texto de exibição (3ª parte após |), usa ele; caso contrário usa a 1ª parte
          return parts[2] || first;
        case 'b':
        case 'bold':
        case 'i':
        case 'italic':
        case 'u':
        case 'underline':
        case 's':
        case 'strike':
        case 'note':
          return first;
        case 'chance':
          return `${first}%`;
        case 'quickref':
        case 'filter':
          return first;
        case 'hitYourSpellAttack':
        case 'hityourspellattack':
          return first || 'seu modificador de ataque mágico';
        default:
          return parts[2] || first;
      }
    });

    if (next === result) break;
    result = next;
  }

  return result.replace(/\s{2,}/g, ' ').trim();
}

export function extractEntriesText(entries: unknown): string {
  if (!entries) return '';
  if (typeof entries === 'string') return stripFiveEToolsTags(entries);
  if (Array.isArray(entries)) {
    return entries
      .map((item) => extractEntriesText(item))
      .filter(Boolean)
      .join('\n');
  }
  if (typeof entries === 'object') {
    const obj = entries as BestiaryEntryObject;
    const parts: string[] = [];
    if (obj.name) {
      parts.push(`${stripFiveEToolsTags(obj.name)}.`);
    }
    if (Array.isArray(obj.entries)) {
      const inner = extractEntriesText(obj.entries);
      if (inner) parts.push(inner);
    }
    if (Array.isArray(obj.items)) {
      const listLines = obj.items
        .map((it) => {
          if (typeof it === 'string') return `• ${stripFiveEToolsTags(it)}`;
          if (it && typeof it === 'object') {
            const itObj = it as BestiaryEntryObject & { entry?: string };
            const title = itObj.name ? `${stripFiveEToolsTags(itObj.name)}: ` : '';
            const body = itObj.entry
              ? stripFiveEToolsTags(itObj.entry)
              : extractEntriesText(itObj.entries);
            return `• ${title}${body}`.trim();
          }
          return '';
        })
        .filter(Boolean);
      if (listLines.length > 0) parts.push(listLines.join('\n'));
    }
    if (Array.isArray(obj.rows)) {
      const tableLines = obj.rows
        .map((row) =>
          Array.isArray(row)
            ? row.map((cell) => extractEntriesText(cell)).join(' | ')
            : extractEntriesText(row)
        )
        .filter(Boolean);
      if (tableLines.length > 0) parts.push(tableLines.join('\n'));
    }
    return parts.join(' ').trim();
  }
  return '';
}

// ============================================================================
// 3. PARSERS DE ATRIBUTOS, CR, CA, PV, VELOCIDADE, TAMANHO, RESISTÊNCIAS & MAGIAS
// ============================================================================

export function parseMonsterCR(cr: BestiaryMonsterRaw['cr']): {
  label: string;
  numeric: number;
  profBonus: number;
  levelEquivalent: number;
} {
  let raw = '0';
  if (typeof cr === 'string') {
    raw = cr.trim() || '0';
  } else if (cr && typeof cr === 'object' && typeof cr.cr === 'string') {
    raw = cr.cr.trim() || '0';
  }

  let numeric = 0;
  if (raw.includes('/')) {
    const [num, den] = raw.split('/').map(Number);
    numeric = den ? num / den : 0;
  } else {
    const parsed = Number(raw);
    numeric = Number.isFinite(parsed) ? parsed : 0;
  }

  // Regra oficial D&D 5e de Bônus de Proficiência por ND (CR)
  let profBonus = 2;
  if (numeric >= 29) profBonus = 9;
  else if (numeric >= 25) profBonus = 8;
  else if (numeric >= 21) profBonus = 7;
  else if (numeric >= 17) profBonus = 6;
  else if (numeric >= 13) profBonus = 5;
  else if (numeric >= 9) profBonus = 4;
  else if (numeric >= 5) profBonus = 3;

  const levelEquivalent = Math.max(1, Math.min(20, Math.round(numeric) || 1));

  return { label: raw, numeric, profBonus, levelEquivalent };
}

export function parseMonsterAC(ac: BestiaryMonsterRaw['ac']): { value: number; note: string } {
  if (!Array.isArray(ac) || ac.length === 0) {
    return { value: 10, note: '' };
  }
  const first = ac[0];
  if (typeof first === 'number') {
    return { value: first, note: '' };
  }
  if (first && typeof first === 'object') {
    const val = typeof first.ac === 'number' ? first.ac : 10;
    const noteParts: string[] = [];
    if (Array.isArray(first.from) && first.from.length > 0) {
      noteParts.push(first.from.map((f) => stripFiveEToolsTags(f)).join(', '));
    }
    if (first.condition) {
      noteParts.push(stripFiveEToolsTags(first.condition));
    }
    return { value: val, note: noteParts.join(' · ') };
  }
  return { value: 10, note: '' };
}

export function parseMonsterHP(hp: BestiaryMonsterRaw['hp']): {
  average: number;
  formula: string;
} {
  if (!hp || typeof hp !== 'object') {
    return { average: 10, formula: '' };
  }
  const average = typeof hp.average === 'number' && hp.average > 0 ? hp.average : 10;
  const formula = typeof hp.formula === 'string' ? hp.formula.trim() : '';
  return { average, formula };
}

export function parseMonsterSpeed(speed: BestiaryMonsterRaw['speed']): string {
  if (!speed || typeof speed !== 'object') return '9m (30ft)';

  const labels: Record<string, string> = {
    walk: '',
    fly: 'voo ',
    swim: 'natação ',
    climb: 'escalada ',
    burrow: 'escavação ',
  };

  const parts: string[] = [];
  for (const key of ['walk', 'fly', 'swim', 'climb', 'burrow']) {
    const val = speed[key];
    if (val === undefined || val === null) continue;
    let ft: number | null = null;
    let cond = '';
    if (typeof val === 'number') {
      ft = val;
    } else if (typeof val === 'object' && val !== null) {
      const obj = val as { number?: number; condition?: string };
      if (typeof obj.number === 'number') ft = obj.number;
      if (typeof obj.condition === 'string') cond = ` ${stripFiveEToolsTags(obj.condition)}`;
    }
    if (ft !== null) {
      const meters = Number((ft * 0.3).toFixed(1)).toString().replace('.', ',');
      parts.push(`${labels[key]}${meters}m (${ft}ft)${cond}`);
    }
  }

  return parts.length > 0 ? parts.join(', ') : '9m (30ft)';
}

export function parseMonsterType(type: BestiaryMonsterRaw['type']): {
  rawType: string;
  label: string;
  subtype: string;
} {
  if (typeof type === 'string') {
    const rawType = type.toLowerCase().trim();
    return {
      rawType,
      label: TYPE_PT_MAP[rawType] || type,
      subtype: '',
    };
  }
  if (type && typeof type === 'object') {
    let rawTypeStr = 'monstrosity';
    const innerType = (type as { type?: unknown }).type;
    if (typeof innerType === 'string' && innerType.trim()) {
      rawTypeStr = innerType.toLowerCase().trim();
    } else if (innerType && typeof innerType === 'object') {
      const chooseList = (innerType as { choose?: unknown[] }).choose;
      if (Array.isArray(chooseList) && chooseList.length > 0 && typeof chooseList[0] === 'string') {
        rawTypeStr = chooseList[0].toLowerCase().trim();
      }
    }
    const tags = Array.isArray(type.tags)
      ? type.tags
          .map((t) =>
            typeof t === 'string'
              ? t
              : t && typeof t === 'object'
                ? [t.prefix, t.tag].filter((p) => typeof p === 'string').join(' ')
                : ''
          )
          .filter(Boolean)
      : [];
    return {
      rawType: rawTypeStr,
      label: TYPE_PT_MAP[rawTypeStr] || rawTypeStr,
      subtype: tags.join(', '),
    };
  }
  return { rawType: 'creature', label: 'Criatura', subtype: '' };
}

export function parseMonsterSizeToSquares(size: BestiaryMonsterRaw['size']): {
  code: string;
  label: string;
  squares: number;
} {
  const code = Array.isArray(size) && size.length > 0 ? String(size[0]).toUpperCase() : 'M';
  const entry = SIZE_MAP[code] || SIZE_MAP.M;
  return { code, label: entry.label, squares: entry.squares };
}

function collectDamageKeysFromMixedArray(list: unknown[] | undefined, nestedProp: 'resist' | 'immune'): DamageTypeKey[] {
  if (!Array.isArray(list)) return [];
  const found: DamageTypeKey[] = [];

  for (const entry of list) {
    if (typeof entry === 'string') {
      const mapped = ENGLISH_TO_PT_DAMAGE_TYPE[entry.toLowerCase().trim()];
      if (mapped) found.push(mapped);
    } else if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>;
      const nested = obj[nestedProp];
      if (Array.isArray(nested)) {
        found.push(...collectDamageKeysFromMixedArray(nested, nestedProp));
      }
    }
  }
  return found;
}

/**
 * Converte resistências e imunidades do formato 5e.tools para o formato nativo do RollPortal.
 * Imunidade sempre tem precedência sobre resistência se o mesmo tipo aparecer em ambos.
 */
export function parseMonsterDamageDefenses(
  raw: BestiaryMonsterRaw
): Partial<Record<DamageTypeKey, DamageDefenseType>> {
  const defenses: Partial<Record<DamageTypeKey, DamageDefenseType>> = {};

  for (const key of collectDamageKeysFromMixedArray(raw.resist, 'resist')) {
    defenses[key] = 'resistencia';
  }
  for (const key of collectDamageKeysFromMixedArray(raw.immune, 'immune')) {
    defenses[key] = 'imunidade';
  }

  return sanitizeDamageDefenses(defenses);
}

/**
 * Extrai a primeira fórmula de ataque ou dano encontrada em uma entrada do 5e.tools
 * para gerar botões clicáveis no Markdown e fórmulas nas magias.
 */
function extractFirstDiceFormula(rawEntries: unknown): string | undefined {
  const rawText = JSON.stringify(rawEntries || '');
  const dmgMatch = rawText.match(/\{@damage\s+([^}|]+)/i);
  if (dmgMatch) return dmgMatch[1].trim();
  const diceMatch = rawText.match(/\{@dice\s+([^}|]+)/i);
  if (diceMatch) return diceMatch[1].trim();
  return undefined;
}

function extractHitBonus(rawEntries: unknown): string | undefined {
  const rawText = JSON.stringify(rawEntries || '');
  const hitMatch = rawText.match(/\{@hit\s+([+-]?\d+)\}/i);
  if (!hitMatch) return undefined;
  const num = Number(hitMatch[1]);
  if (Number.isNaN(num)) return undefined;
  return num >= 0 ? `+${num}` : String(num);
}

function parseSpellNameFromTag(rawItem: unknown): { name: string; note: string } {
  const text = typeof rawItem === 'string' ? rawItem : extractEntriesText(rawItem);
  const spellMatch = text.match(/\{@spell\s+([^}|]+)(?:\|[^}]*)?\}/i);
  const cleanFull = stripFiveEToolsTags(text);
  if (spellMatch) {
    const spellName = spellMatch[1].trim();
    const extra = cleanFull.replace(new RegExp(spellName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim();
    const formattedName = spellName.replace(/\b\w/g, (c) => c.toUpperCase());
    return { name: formattedName, note: extra };
  }
  return { name: cleanFull.trim(), note: '' };
}

export function parseMonsterSpells(raw: BestiaryMonsterRaw): SpellEntry[] {
  if (!Array.isArray(raw.spellcasting) || raw.spellcasting.length === 0) return [];

  const spells: SpellEntry[] = [];
  const seen = new Set<string>();

  const pushSpell = (
    name: string,
    nivel: number,
    usageDesc: string,
    sourceBlockTitle: string,
    headerSummary: string
  ) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const dedupKey = `${trimmed.toLowerCase()}::${nivel}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);

    const descParts = [
      sourceBlockTitle ? `Origem: ${sourceBlockTitle}` : '',
      usageDesc,
      headerSummary,
    ].filter(Boolean);

    spells.push({
      id: `spell-5et-${spells.length + 1}-${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      nome: trimmed,
      nivel: Math.max(0, Math.min(9, nivel)),
      preparada: true,
      descricao: descParts.join('\n\n'),
    });
  };

  for (const block of raw.spellcasting) {
    const blockTitle = block.name || 'Conjuração';
    const headerSummary = extractEntriesText(block.headerEntries);

    // 1. Magias por círculo (0..9)
    if (block.spells && typeof block.spells === 'object') {
      for (const [lvlKey, lvlData] of Object.entries(block.spells)) {
        const nivel = Number(lvlKey);
        if (!Number.isFinite(nivel) || !lvlData || !Array.isArray(lvlData.spells)) continue;
        const slotsNote =
          nivel === 0
            ? 'Truque (à vontade)'
            : lvlData.slots
              ? `${nivel}º Círculo (${lvlData.slots} espaços)`
              : `${nivel}º Círculo`;
        for (const item of lvlData.spells) {
          const { name, note } = parseSpellNameFromTag(item);
          pushSpell(name, nivel, [slotsNote, note].filter(Boolean).join(' · '), blockTitle, headerSummary);
        }
      }
    }

    // 2. À vontade (will)
    if (Array.isArray(block.will)) {
      for (const item of block.will) {
        const { name, note } = parseSpellNameFromTag(item);
        pushSpell(name, 0, ['À vontade', note].filter(Boolean).join(' · '), blockTitle, headerSummary);
      }
    }

    // 3. Constante (constant)
    if (Array.isArray(block.constant)) {
      for (const item of block.constant) {
        const { name, note } = parseSpellNameFromTag(item);
        pushSpell(name, 0, ['Constante', note].filter(Boolean).join(' · '), blockTitle, headerSummary);
      }
    }

    // 4. Usos por dia (daily: { "1e": [...], "3": [...] })
    if (block.daily && typeof block.daily === 'object') {
      for (const [freqKey, items] of Object.entries(block.daily)) {
        if (!Array.isArray(items)) continue;
        const uses = freqKey.replace(/[^0-9]/g, '') || '1';
        const eachSuffix = freqKey.endsWith('e') ? '/dia cada' : '/dia';
        for (const item of items) {
          const { name, note } = parseSpellNameFromTag(item);
          pushSpell(
            name,
            1,
            [`${uses}${eachSuffix}`, note].filter(Boolean).join(' · '),
            blockTitle,
            headerSummary
          );
        }
      }
    }

    // 5. Por descanso (rest)
    if (block.rest && typeof block.rest === 'object') {
      for (const [freqKey, items] of Object.entries(block.rest)) {
        if (!Array.isArray(items)) continue;
        const uses = freqKey.replace(/[^0-9]/g, '') || '1';
        for (const item of items) {
          const { name, note } = parseSpellNameFromTag(item);
          pushSpell(
            name,
            1,
            [`${uses}/descanso`, note].filter(Boolean).join(' · '),
            blockTitle,
            headerSummary
          );
        }
      }
    }
  }

  return spells;
}

/**
 * Resolve herança `_copy` de monstros variantes no formato 5e.tools.
 */
export function resolveBestiaryCopy(
  monster: BestiaryMonsterRaw,
  lookup: Map<string, BestiaryMonsterRaw>,
  depth = 0
): BestiaryMonsterRaw {
  if (!monster._copy || depth > 4) return monster;
  const baseName = monster._copy.name;
  const baseSource = monster._copy.source;
  if (!baseName || !baseSource) return monster;

  const baseKey = `${baseName.toLowerCase()}::${baseSource.toLowerCase()}`;
  const rawBase = lookup.get(baseKey);
  if (!rawBase) return monster;

  const resolvedBase = resolveBestiaryCopy(rawBase, lookup, depth + 1);
  return {
    ...resolvedBase,
    ...monster,
    // Mantém campos do base se não foram sobrescritos explicitamente
    ac: monster.ac ?? resolvedBase.ac,
    hp: monster.hp ?? resolvedBase.hp,
    speed: monster.speed ?? resolvedBase.speed,
    str: monster.str ?? resolvedBase.str,
    dex: monster.dex ?? resolvedBase.dex,
    con: monster.con ?? resolvedBase.con,
    int: monster.int ?? resolvedBase.int,
    wis: monster.wis ?? resolvedBase.wis,
    cha: monster.cha ?? resolvedBase.cha,
    resist: monster.resist ?? resolvedBase.resist,
    immune: monster.immune ?? resolvedBase.immune,
    conditionImmune: monster.conditionImmune ?? resolvedBase.conditionImmune,
    trait: monster.trait ?? resolvedBase.trait,
    action: monster.action ?? resolvedBase.action,
    bonus: monster.bonus ?? resolvedBase.bonus,
    reaction: monster.reaction ?? resolvedBase.reaction,
    legendary: monster.legendary ?? resolvedBase.legendary,
    spellcasting: monster.spellcasting ?? resolvedBase.spellcasting,
  };
}

export function buildBestiarySummary(
  monster: BestiaryMonsterRaw,
  tokenProxyUrl: string,
  edition?: BestiaryEdition
): BestiarySummary {
  const crInfo = parseMonsterCR(monster.cr);
  const acInfo = parseMonsterAC(monster.ac);
  const hpInfo = parseMonsterHP(monster.hp);
  const typeInfo = parseMonsterType(monster.type);
  const sizeInfo = parseMonsterSizeToSquares(monster.size);

  return {
    id: `${monster.source}::${monster.name}`,
    name: monster.name,
    source: monster.source,
    edition: edition || classifyBestiaryEdition(monster.source),
    cr: crInfo.label,
    crNumeric: crInfo.numeric,
    type: typeInfo.rawType,
    typeLabel: typeInfo.label,
    size: sizeInfo.code,
    sizeSquares: sizeInfo.squares,
    ac: acInfo.value,
    hp: hpInfo.average,
    hasToken: monster.hasToken !== false,
    tokenUrl: tokenProxyUrl,
    hasSpells: Array.isArray(monster.spellcasting) && monster.spellcasting.length > 0,
  };
}

// ============================================================================
// 4. CONVERSOR COMPLETO: MONSTRO 5E.TOOLS -> QUESTPORTALNOTE (FICHA + MARKDOWN)
// ============================================================================

function toFeatureEntries(
  list: BestiaryEntryObject[] | undefined,
  prefix: string,
  tagPrefix?: string
): SheetFeatureEntry[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((item, idx) => {
      const rawName = stripFiveEToolsTags(item.name || `Habilidade ${idx + 1}`);
      const nome = tagPrefix ? `[${tagPrefix}] ${rawName}` : rawName;
      const descricao = extractEntriesText(item.entries) || 'Sem descrição adicional.';
      return {
        id: `${prefix}-${idx + 1}-${Date.now()}`,
        nome,
        descricao,
      };
    })
    .filter((f) => Boolean(f.nome));
}

function calcMod(score: number): number {
  return Math.floor((score - 10) / 2);
}

function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : String(mod);
}

export function convertBestiaryMonsterToNote(
  rawMonster: BestiaryMonsterRaw,
  options: {
    criadorId: string;
    pastaId: string | null;
    tituloCustom?: string;
    tokenImagemUrl?: string;
    edition?: BestiaryEdition;
  }
): QuestPortalNote {
  const name = (options.tituloCustom || rawMonster.name || 'Monstro').trim();
  const editionLabel = options.edition || classifyBestiaryEdition(rawMonster.source);
  const crInfo = parseMonsterCR(rawMonster.cr);
  const acInfo = parseMonsterAC(rawMonster.ac);
  const hpInfo = parseMonsterHP(rawMonster.hp);
  const speedText = parseMonsterSpeed(rawMonster.speed);
  const typeInfo = parseMonsterType(rawMonster.type);
  const sizeInfo = parseMonsterSizeToSquares(rawMonster.size);
  const defenses = parseMonsterDamageDefenses(rawMonster);

  const str = typeof rawMonster.str === 'number' ? rawMonster.str : 10;
  const dex = typeof rawMonster.dex === 'number' ? rawMonster.dex : 10;
  const con = typeof rawMonster.con === 'number' ? rawMonster.con : 10;
  const int = typeof rawMonster.int === 'number' ? rawMonster.int : 10;
  const wis = typeof rawMonster.wis === 'number' ? rawMonster.wis : 10;
  const cha = typeof rawMonster.cha === 'number' ? rawMonster.cha : 10;

  const dexMod = calcMod(dex);

  // Habilidades da Classe -> Traços do Monstro (+ cabeçalho de conjuração se houver)
  const traitFeatures = toFeatureEntries(rawMonster.trait, 'trait');
  if (Array.isArray(rawMonster.spellcasting)) {
    rawMonster.spellcasting.forEach((sc, idx) => {
      const header = extractEntriesText(sc.headerEntries);
      if (header) {
        traitFeatures.push({
          id: `spellcast-hdr-${idx + 1}-${Date.now()}`,
          nome: stripFiveEToolsTags(sc.name || 'Conjuração'),
          descricao: header,
        });
      }
    });
  }

  // Habilidades da Subclasse -> Ações, Ações Bônus & Reações
  const actionFeatures: SheetFeatureEntry[] = [
    ...toFeatureEntries(rawMonster.action, 'action'),
    ...toFeatureEntries(rawMonster.bonus, 'bonus', 'Ação Bônus'),
    ...toFeatureEntries(rawMonster.reaction, 'reaction', 'Reação'),
  ];

  // Talentos -> Ações Lendárias & Míticas
  const legendaryFeatures: SheetFeatureEntry[] = [
    ...toFeatureEntries(rawMonster.legendary, 'legendary', 'Lendária'),
    ...toFeatureEntries(rawMonster.mythic, 'mythic', 'Mítica'),
  ];

  // Magias extraídas com descrições para botão "!"
  const magias = parseMonsterSpells(rawMonster);

  // Traço da Espécie (Tipo, Tamanho, Sentidos, Imunidades a Condição)
  const condImmunities = Array.isArray(rawMonster.conditionImmune)
    ? rawMonster.conditionImmune
        .map((c) => (typeof c === 'string' ? stripFiveEToolsTags(c) : extractEntriesText(c)))
        .filter(Boolean)
    : [];

  const sensesText = [
    ...(Array.isArray(rawMonster.senses) ? rawMonster.senses.map((s) => stripFiveEToolsTags(s)) : []),
    typeof rawMonster.passive === 'number' ? `Percepção Passiva ${rawMonster.passive}` : '',
  ]
    .filter(Boolean)
    .join(', ');

  const tracoParts = [
    `${sizeInfo.label} · ${typeInfo.label}${typeInfo.subtype ? ` (${typeInfo.subtype})` : ''}`,
    `ND (CR): ${crInfo.label} · Fonte: ${rawMonster.source} (5e.tools)`,
    acInfo.note ? `CA: ${acInfo.value} (${acInfo.note})` : '',
    hpInfo.formula ? `Dados de Vida: ${hpInfo.formula}` : '',
    sensesText ? `Sentidos: ${sensesText}` : '',
    condImmunities.length > 0 ? `Imune a Condições: ${condImmunities.join(', ')}` : '',
  ].filter(Boolean);

  const idiomas =
    Array.isArray(rawMonster.languages) && rawMonster.languages.length > 0
      ? rawMonster.languages.map((l) => stripFiveEToolsTags(l)).join(', ')
      : '—';

  const ficha: NoteSheetData = {
    classe: `${typeInfo.label} · ND ${crInfo.label}`,
    subclasse: rawMonster.source || '5e.tools',
    raca: sizeInfo.label,
    nivel: crInfo.levelEquivalent,
    bonusProficiencia: crInfo.profBonus,
    classeArmadura: acInfo.value,
    iniciativaBonus: dexMod,
    deslocamento: speedText,
    pvAtual: hpInfo.average,
    pvMaximo: hpInfo.average,
    pvTemporario: 0,
    sucessosMorte: 0,
    fracassosMorte: 0,
    resistenciasDano: defenses,
    condicoes: [],
    habilidadesClasse: traitFeatures,
    habilidadesSubclasse: actionFeatures,
    talentos: legendaryFeatures,
    magias,
    moedas: { pc: 0, pp: 0, pe: 0, po: 0, pl: 0 },
    tracoEspecie: tracoParts.join('\n'),
    idiomas,
    tokenImagemUrl: options.tokenImagemUrl,
    tokenTamanhoQuadrados: sizeInfo.squares,
    origemBestiario: `5e.tools · ${editionLabel} (${rawMonster.source})`,
  };

  // Monta Markdown interativo estilo Quest Portal com variáveis reativas e rolagens clicáveis
  const mdLines: string[] = [
    `# ${name}`,
    `-# ${sizeInfo.label} · ${typeInfo.label}${typeInfo.subtype ? ` (${typeInfo.subtype})` : ''} · **ND ${crInfo.label}** · Edição **${editionLabel}** · Fonte: \`${rawMonster.source}\` (5e.tools)`,
    `Nível Equiv. [nivel = ${crInfo.levelEquivalent}] • Proficiência [prof = ${crInfo.profBonus}] • Iniciativa [rolar: Iniciativa | 1d20 + {mod_des}]`,
    '',
    '## Atributos & Testes Rápidos',
    '| Atributo | Valor | Modificador | Rolagem |',
    '| :--- | :---: | :---: | :--- |',
    `| **Força** | [forca = ${str}] | [mod_for = mod(forca)] ({mod_for}) | [rolar: Teste de Força | 1d20 + {mod_for}] |`,
    `| **Destreza** | [destreza = ${dex}] | [mod_des = mod(destreza)] ({mod_des}) | [rolar: Teste de Destreza | 1d20 + {mod_des}] |`,
    `| **Constituição** | [constituicao = ${con}] | [mod_con = mod(constituicao)] ({mod_con}) | [rolar: Teste de Constituição | 1d20 + {mod_con}] |`,
    `| **Inteligência** | [inteligencia = ${int}] | [mod_int = mod(inteligencia)] ({mod_int}) | [rolar: Teste de Inteligência | 1d20 + {mod_int}] |`,
    `| **Sabedoria** | [sabedoria = ${wis}] | [mod_sab = mod(sabedoria)] ({mod_sab}) | [rolar: Teste de Sabedoria | 1d20 + {mod_sab}] |`,
    `| **Carisma** | [carisma = ${cha}] | [mod_car = mod(carisma)] ({mod_car}) | [rolar: Teste de Carisma | 1d20 + {mod_car}] |`,
    '',
  ];

  // Salvaguardas & Perícias (se existirem)
  const saveEntries = rawMonster.save
    ? Object.entries(rawMonster.save).filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
    : [];
  const skillEntries = rawMonster.skill
    ? Object.entries(rawMonster.skill).filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
    : [];
  if (saveEntries.length > 0 || skillEntries.length > 0) {
    mdLines.push('## Salvaguardas & Perícias');
    if (saveEntries.length > 0) {
      const btns = saveEntries.map(([k, v]) => {
        const cleanVal = String(v).trim();
        const signExpr = cleanVal.startsWith('-') ? cleanVal : `+ ${cleanVal.replace(/^\+/, '')}`;
        return `[rolar: Save ${k.toUpperCase()} (${cleanVal}) | 1d20 ${signExpr}]`;
      });
      mdLines.push(`**Salvaguardas:** ${btns.join(' · ')}`);
    }
    if (skillEntries.length > 0) {
      const btns = skillEntries.map(([k, v]) => {
        const cleanVal = String(v).trim();
        const label = k.charAt(0).toUpperCase() + k.slice(1);
        const signExpr = cleanVal.startsWith('-') ? cleanVal : `+ ${cleanVal.replace(/^\+/, '')}`;
        return `[rolar: ${label} (${cleanVal}) | 1d20 ${signExpr}]`;
      });
      mdLines.push(`**Perícias:** ${btns.join(' · ')}`);
    }
    mdLines.push('');
  }

  // Sentidos, Idiomas e Dados de Vida
  mdLines.push('## Detalhes da Criatura');
  mdLines.push(`- **CA:** ${acInfo.value}${acInfo.note ? ` (${acInfo.note})` : ''} · **PV:** ${hpInfo.average}${hpInfo.formula ? ` ([rolar: Rolar PV | ${hpInfo.formula}])` : ''}`);
  mdLines.push(`- **Deslocamento:** ${speedText} · **Tamanho no Grid:** ${sizeInfo.squares}×${sizeInfo.squares}`);
  if (sensesText) mdLines.push(`- **Sentidos:** ${sensesText}`);
  if (condImmunities.length > 0) mdLines.push(`- **Imune a Condições:** ${condImmunities.join(', ')}`);
  mdLines.push(`- **Idiomas:** ${idiomas}`);
  mdLines.push('');

  // Ações com botões de ataque e dano clicáveis
  const appendActionSection = (title: string, items: BestiaryEntryObject[] | undefined) => {
    if (!Array.isArray(items) || items.length === 0) return;
    mdLines.push(`## ${title}`);
    for (const item of items) {
      const itemName = stripFiveEToolsTags(item.name || 'Ação');
      const desc = extractEntriesText(item.entries);
      const hitBonus = extractHitBonus(item.entries);
      const dmgFormula = extractFirstDiceFormula(item.entries);
      const rollParts: string[] = [];
      if (hitBonus) {
        const expr = hitBonus.startsWith('-') ? `1d20 ${hitBonus}` : `1d20 + ${hitBonus.replace(/^\+/, '')}`;
        rollParts.push(`[rolar: Atacar (${hitBonus}) | ${expr}]`);
      }
      if (dmgFormula) {
        rollParts.push(`[rolar: Dano (${dmgFormula}) | ${dmgFormula}]`);
      }
      mdLines.push(`**${itemName}**${rollParts.length > 0 ? ` — ${rollParts.join(' ')}` : ''}`);
      if (desc) mdLines.push(desc);
      mdLines.push('');
    }
  };

  appendActionSection('Traços & Habilidades', rawMonster.trait);
  appendActionSection('Ações', rawMonster.action);
  appendActionSection('Ações Bônus', rawMonster.bonus);
  appendActionSection('Reações', rawMonster.reaction);
  appendActionSection('Ações Lendárias', rawMonster.legendary);
  appendActionSection('Ações Míticas', rawMonster.mythic);

  if (magias.length > 0) {
    mdLines.push(`## Conjuração (${magias.length} magias)`);
    mdLines.push(`-# Todas as ${magias.length} magias também foram importadas na aba **3. Magias & Inventário** com botão \`!\` de detalhes.`);
    const grouped = new Map<number, string[]>();
    for (const sp of magias) {
      const arr = grouped.get(sp.nivel) || [];
      arr.push(sp.nome);
      grouped.set(sp.nivel, arr);
    }
    for (const [lvl, list] of Array.from(grouped.entries()).sort((a, b) => a[0] - b[0])) {
      mdLines.push(`- **${lvl === 0 ? 'Truques / À Vontade' : `${lvl}º Círculo`}:** ${list.join(', ')}`);
    }
    mdLines.push('');
  }

  // Também garante que modificadores básicos existam como referência visual no resumo
  void formatMod;

  return {
    id: `nota-5et-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    titulo: name,
    conteudo: mdLines.join('\n').trim(),
    atualizadoEm: Date.now(),
    pastaId: options.pastaId,
    criadorId: options.criadorId,
    ficha,
    linkedTokenId: null,
  };
}
