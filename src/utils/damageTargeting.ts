// Regras puras do sistema de Dano por Alvo (tecla "T").
// Sem dependência de DOM, rede ou storage: 100% testável via node:test.
import { rollInput } from './engine.ts';
import type {
  ActiveDamageTargetLine,
  BloodDamageAlertEvent,
  CharacterSheet,
  DamageDefenseType,
  DamageMultiplier,
  DamageTypeKey,
  MapToken,
} from '../types/vtt.ts';

export interface DamageTypeMeta {
  key: DamageTypeKey;
  label: string;
  color: string;
  shortDesc: string;
}

export const DAMAGE_TYPES: DamageTypeMeta[] = [
  { key: 'necrotico', label: 'Necrótico', color: '#8E6B9E', shortDesc: 'Energia da morte e decadência' },
  { key: 'radiante', label: 'Radiante', color: '#E3CB80', shortDesc: 'Luz sagrada e energia celestial' },
  { key: 'fogo', label: 'Fogo', color: '#C96B3B', shortDesc: 'Chamas e calor intenso' },
  { key: 'frio', label: 'Frio', color: '#6FA3B8', shortDesc: 'Gelo e baixas temperaturas' },
  { key: 'eletrico', label: 'Elétrico', color: '#7098D4', shortDesc: 'Raios e descargas elétricas' },
  { key: 'acido', label: 'Ácido', color: '#7BA05B', shortDesc: 'Corrosão química e veneno cáustico' },
  { key: 'veneno', label: 'Veneno', color: '#547C55', shortDesc: 'Toxinas e substâncias nocivas' },
  { key: 'trovejante', label: 'Trovejante', color: '#A191B8', shortDesc: 'Ondas de choque e som violento' },
  { key: 'psiquico', label: 'Psíquico', color: '#B06A8F', shortDesc: 'Ataque mental e emocional' },
  { key: 'energia', label: 'Energia', color: '#C4A657', shortDesc: 'Força arcana pura' },
  { key: 'cortante', label: 'Cortante', color: '#B8A99A', shortDesc: 'Lâminas, garras e cortes' },
  { key: 'perfurante', label: 'Perfurante', color: '#9E9080', shortDesc: 'Flechas, lanças e presas' },
  { key: 'contundente', label: 'Contundente', color: '#8C7A6B', shortDesc: 'Impacto, martelos e quedas' },
];

export const DAMAGE_TYPE_MAP: Record<DamageTypeKey, DamageTypeMeta> = DAMAGE_TYPES.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<DamageTypeKey, DamageTypeMeta>
);

export interface DamageTypeInputEntry {
  type: DamageTypeKey;
  raw: string;
  multiplier?: DamageMultiplier;
}

export interface EvaluatedDamageItem {
  type: DamageTypeKey;
  label: string;
  color: string;
  formula: string;
  detail: string;
  multiplier: DamageMultiplier;
  defenseApplied?: DamageDefenseType | null;
  rawTotal: number;
  finalTotal: number;
}

export interface MultiDamageBreakdownResult {
  items: EvaluatedDamageItem[];
  totalRaw: number;
  totalFinal: number;
  error?: string;
}

export function sanitizeDamageDefenses(
  raw?: Partial<Record<DamageTypeKey, DamageDefenseType>> | null
): Partial<Record<DamageTypeKey, DamageDefenseType>> {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned: Partial<Record<DamageTypeKey, DamageDefenseType>> = {};
  for (const dt of DAMAGE_TYPES) {
    const val = raw[dt.key];
    if (val === 'resistencia' || val === 'imunidade') {
      cleaned[dt.key] = val;
    }
  }
  return cleaned;
}

export function getSheetDefenseForDamageType(
  defenses: Partial<Record<DamageTypeKey, DamageDefenseType>> | null | undefined,
  type: DamageTypeKey
): DamageDefenseType | null {
  const val = defenses?.[type];
  return val === 'resistencia' || val === 'imunidade' ? val : null;
}

/**
 * Resolve as resistências e imunidades ativas de um alvo no mapa:
 * prioriza a ficha vinculada (CharacterSheet), mas também lê defesas sincronizadas
 * de uma Nota vinculada (MapToken.resistenciasDano).
 */
export function resolveTargetDefenses(
  targetToken?: Pick<MapToken, 'resistenciasDano'> | null,
  targetSheet?: Pick<CharacterSheet, 'resistenciasDano'> | null
): Partial<Record<DamageTypeKey, DamageDefenseType>> {
  const merged: Partial<Record<DamageTypeKey, DamageDefenseType>> = {
    ...sanitizeDamageDefenses(targetToken?.resistenciasDano),
    ...sanitizeDamageDefenses(targetSheet?.resistenciasDano),
  };
  return merged;
}

/**
 * Resolve o multiplicador efetivo de dano combinando escolha manual e defesas salvas na ficha (D&D 5e):
 * - Imunidade sempre reduz o dano a 0.
 * - Resistência reduz o dano pela metade (não acumula com outro ½; cancela 2× para 1×).
 */
export function resolveEffectiveDamageMultiplier(
  requestedMultiplier: DamageMultiplier | undefined,
  sheetDefense: DamageDefenseType | null
): { effectiveMultiplier: DamageMultiplier; defenseApplied: DamageDefenseType | null } {
  const manual = requestedMultiplier || 'normal';
  if (sheetDefense === 'imunidade') {
    return { effectiveMultiplier: 'immune', defenseApplied: 'imunidade' };
  }
  if (sheetDefense === 'resistencia') {
    if (manual === 'vuln') {
      return { effectiveMultiplier: 'normal', defenseApplied: 'resistencia' };
    }
    if (manual === 'immune') {
      return { effectiveMultiplier: 'immune', defenseApplied: null };
    }
    return { effectiveMultiplier: 'resist', defenseApplied: 'resistencia' };
  }
  return { effectiveMultiplier: manual, defenseApplied: null };
}

export function applyMultiplierToValue(rawValue: number, multiplier: DamageMultiplier): number {
  const safe = Math.max(0, Number.isFinite(rawValue) ? rawValue : 0);
  if (multiplier === 'immune') return 0;
  if (multiplier === 'resist') return Math.floor(safe / 2);
  if (multiplier === 'vuln') return Math.floor(safe * 2);
  return Math.floor(safe);
}

/**
 * Avalia um único campo de dano (aceita número puro como "12" ou fórmula Rollem como "2d6+4").
 */
export function evaluateDamageTypeInput(
  type: DamageTypeKey,
  raw: string,
  multiplier: DamageMultiplier = 'normal'
): { item?: EvaluatedDamageItem; error?: string } {
  const meta = DAMAGE_TYPE_MAP[type];
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { error: `Informe o dano de ${meta.label} (ex.: 2d6+3 ou 8).` };
  }

  // Número puro (inteiro ou decimal positivo)
  if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) {
    const num = Math.max(0, Math.floor(Number(trimmed.replace(',', '.'))));
    const finalTotal = applyMultiplierToValue(num, multiplier);
    return {
      item: {
        type,
        label: meta.label,
        color: meta.color,
        formula: String(num),
        detail: String(num),
        multiplier,
        rawTotal: num,
        finalTotal,
      },
    };
  }

  if (/^\d{1,2}#/.test(trimmed)) {
    return { error: `${meta.label}: repetição com # não é permitida aqui.` };
  }

  try {
    const groups = rollInput(trimmed);
    const first = groups[0];
    const res = first?.results?.[0];
    if (!first || !res || !Number.isFinite(res.t)) {
      return { error: `${meta.label}: fórmula inválida ("${trimmed}").` };
    }
    const rawTotal = Math.max(0, Math.floor(res.t));
    const finalTotal = applyMultiplierToValue(rawTotal, multiplier);
    return {
      item: {
        type,
        label: meta.label,
        color: meta.color,
        formula: first.formula,
        detail: res.d || String(rawTotal),
        multiplier,
        rawTotal,
        finalTotal,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'fórmula inválida';
    return { error: `${meta.label}: ${msg}` };
  }
}

/**
 * Avalia todos os tipos de dano selecionados aplicando automaticamente Resistências (½) e Imunidades (0) da ficha alvo.
 * Se qualquer caixa tiver erro, retorna erro e não aplica nada.
 */
export function computeMultiDamageBreakdown(
  entries: DamageTypeInputEntry[],
  targetDefenses?: Partial<Record<DamageTypeKey, DamageDefenseType>> | null
): MultiDamageBreakdownResult {
  if (!entries.length) {
    return {
      items: [],
      totalRaw: 0,
      totalFinal: 0,
      error: 'Selecione pelo menos um tipo de dano.',
    };
  }

  const items: EvaluatedDamageItem[] = [];
  for (const entry of entries) {
    const sheetDefense = getSheetDefenseForDamageType(targetDefenses, entry.type);
    const { effectiveMultiplier, defenseApplied } = resolveEffectiveDamageMultiplier(
      entry.multiplier,
      sheetDefense
    );
    const evaluated = evaluateDamageTypeInput(entry.type, entry.raw, effectiveMultiplier);
    if (evaluated.error || !evaluated.item) {
      return {
        items: [],
        totalRaw: 0,
        totalFinal: 0,
        error: evaluated.error || 'Erro ao calcular o dano.',
      };
    }
    items.push({
      ...evaluated.item,
      defenseApplied,
    });
  }

  const totalRaw = items.reduce((sum, it) => sum + it.rawTotal, 0);
  const totalFinal = items.reduce((sum, it) => sum + it.finalTotal, 0);
  return { items, totalRaw, totalFinal };
}

export function resolveTargetLineEndpoints(
  tokens: Array<Pick<MapToken, 'id' | 'x' | 'y' | 'larguraQuadrados' | 'alturaQuadrados'>>,
  attackerTokenId: string,
  targetTokenId: string,
  gridSize: number
): { x1: number; y1: number; x2: number; y2: number } | null {
  if (!attackerTokenId || !targetTokenId || attackerTokenId === targetTokenId) return null;
  if (!Number.isFinite(gridSize) || gridSize <= 0) return null;
  const attacker = tokens.find((t) => t.id === attackerTokenId);
  const target = tokens.find((t) => t.id === targetTokenId);
  if (!attacker || !target) return null;

  const aw = attacker.larguraQuadrados > 0 ? attacker.larguraQuadrados : 1;
  const ah = attacker.alturaQuadrados > 0 ? attacker.alturaQuadrados : 1;
  const tw = target.larguraQuadrados > 0 ? target.larguraQuadrados : 1;
  const th = target.alturaQuadrados > 0 ? target.alturaQuadrados : 1;

  return {
    x1: (attacker.x + aw / 2) * gridSize,
    y1: (attacker.y + ah / 2) * gridSize,
    x2: (target.x + tw / 2) * gridSize,
    y2: (target.y + th / 2) * gridSize,
  };
}

const normName = (s: string): string =>
  (s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export interface BloodOverlayGateInput {
  alert: Pick<BloodDamageAlertEvent, 'targetTokenId' | 'targetFichaId' | 'targetName' | 'totalDamage'>;
  targetToken?: Pick<MapToken, 'id' | 'fichaId' | 'nome' | 'notaId' | 'notaOwnerSessionId'> | null;
  targetSheet?: Pick<CharacterSheet, 'id' | 'nomePersonagem' | 'ocupadoPorSessionId' | 'ehMestreOculto'> | null;
  viewerSessionId: string;
  viewerRole: 'mestre' | 'jogador';
  activePlayingSheetId?: string | null;
  activePlayingSheetName?: string | null;
  onlinePlayerCount: number;
  otherOnlineClaimedSheetIds?: string[];
}

/**
 * Garante que o sangue pingando apareça SOMENTE na tela do jogador dono do token atingido
 * (seja ficha tradicional ou Nota vinculada), ou na tela do Mestre quando testando sozinho.
 */
export function shouldShowBloodOverlayForViewer({
  alert,
  targetToken,
  targetSheet,
  viewerSessionId,
  viewerRole,
  activePlayingSheetId,
  activePlayingSheetName,
  onlinePlayerCount,
  otherOnlineClaimedSheetIds = [],
}: BloodOverlayGateInput): boolean {
  if (!alert || alert.totalDamage <= 0) return false;
  const fichaId = alert.targetFichaId || targetToken?.fichaId || targetSheet?.id;

  const isOwnedNoteToken = Boolean(
    targetToken?.notaId &&
      targetToken.notaOwnerSessionId &&
      viewerSessionId &&
      targetToken.notaOwnerSessionId === viewerSessionId
  );

  const isNoteOwnedByAnotherOnlinePlayer = Boolean(
    targetToken?.notaId &&
      targetToken.notaOwnerSessionId &&
      viewerSessionId &&
      onlinePlayerCount > 1 &&
      targetToken.notaOwnerSessionId !== viewerSessionId
  );

  const isClaimedByViewer = Boolean(
    (targetSheet?.ocupadoPorSessionId &&
      viewerSessionId &&
      targetSheet.ocupadoPorSessionId === viewerSessionId) ||
      isOwnedNoteToken
  );

  const isClaimedByAnotherOnlinePlayer = Boolean(
    (fichaId && otherOnlineClaimedSheetIds.includes(fichaId)) ||
      (onlinePlayerCount > 1 &&
        targetSheet?.ocupadoPorSessionId &&
        viewerSessionId &&
        targetSheet.ocupadoPorSessionId !== viewerSessionId) ||
      isNoteOwnedByAnotherOnlinePlayer
  );

  const targetDisplayName = alert.targetName || targetToken?.nome || targetSheet?.nomePersonagem || '';
  const matchesActiveSheet = Boolean(
    (activePlayingSheetId && fichaId && activePlayingSheetId === fichaId) ||
      (!fichaId &&
        activePlayingSheetName &&
        targetDisplayName &&
        normName(activePlayingSheetName) === normName(targetDisplayName))
  );

  // Jogador: vê sangue se a ficha/nota estiver ocupada por sua sessão OU se estiver controlando exatamente essa ficha/token.
  if (viewerRole === 'jogador') {
    return isClaimedByViewer || matchesActiveSheet;
  }

  // Mestre: NUNCA vê na própria tela quando o token pertence a outro jogador online.
  if (isClaimedByAnotherOnlinePlayer) {
    return false;
  }

  // Mestre testando sozinho (sem outros jogadores na sala): permite ver o efeito ao atingir fichas de personagem (não ocultas)
  // ou tokens vinculados ao seu Bloco de Notas.
  if (onlinePlayerCount <= 1) {
    if (matchesActiveSheet || isOwnedNoteToken) return true;
    if (targetToken?.notaId) return true;
    if (targetSheet && !targetSheet.ehMestreOculto) return true;
    return false;
  }

  // Com vários jogadores online: Mestre só vê se estiver controlando diretamente essa ficha/nota desocupada.
  return matchesActiveSheet || isOwnedNoteToken;
}

export function upsertActiveTargetLine(
  existing: ActiveDamageTargetLine[] | undefined,
  incoming: ActiveDamageTargetLine
): ActiveDamageTargetLine[] {
  const list = Array.isArray(existing) ? existing : [];
  // Cada sessão mantém apenas uma linha ativa por vez na mesa.
  const filtered = list.filter(
    (line) => line.id !== incoming.id && line.ownerSessionId !== incoming.ownerSessionId
  );
  return [...filtered, incoming];
}

export function removeActiveTargetLines(
  existing: ActiveDamageTargetLine[] | undefined,
  filter: { lineId?: string; ownerSessionId?: string; tokenId?: string }
): ActiveDamageTargetLine[] {
  const list = Array.isArray(existing) ? existing : [];
  return list.filter((line) => {
    if (filter.lineId && line.id === filter.lineId) return false;
    if (filter.ownerSessionId && line.ownerSessionId === filter.ownerSessionId) return false;
    if (
      filter.tokenId &&
      (line.attackerTokenId === filter.tokenId || line.targetTokenId === filter.tokenId)
    ) {
      return false;
    }
    return true;
  });
}

export function pruneStaleTargetLines(
  existing: ActiveDamageTargetLine[] | undefined,
  nowMs: number,
  maxAgeMs = 10 * 60 * 1000
): ActiveDamageTargetLine[] {
  const list = Array.isArray(existing) ? existing : [];
  return list.filter((line) => nowMs - line.createdAt < maxAgeMs);
}

export function formatDamageMultiplierTag(multiplier: DamageMultiplier): string {
  if (multiplier === 'immune') return 'Imune · 0';
  if (multiplier === 'resist') return '½';
  if (multiplier === 'vuln') return '2×';
  return '';
}

export function resolveInitialAttackerAndTarget(
  tokens: Array<Pick<MapToken, 'id' | 'fichaId'>>,
  selectedTokenId: string | null,
  hoveredTokenId: string | null,
  activePlayingSheetId: string | null
): { attackerTokenId: string | null; targetTokenId: string | null } {
  const heroToken =
    (activePlayingSheetId && tokens.find((t) => t.fichaId === activePlayingSheetId)) || null;
  const targetId = hoveredTokenId || selectedTokenId;

  if (!targetId) {
    return { attackerTokenId: heroToken?.id || null, targetTokenId: null };
  }

  if (heroToken && heroToken.id !== targetId) {
    return { attackerTokenId: heroToken.id, targetTokenId: targetId };
  }

  if (selectedTokenId && hoveredTokenId && selectedTokenId !== hoveredTokenId) {
    return { attackerTokenId: selectedTokenId, targetTokenId: hoveredTokenId };
  }

  // Fallback: abre o painel com o mesmo token selecionado; o usuário pode trocar atacante/alvo no cabeçalho.
  return { attackerTokenId: targetId, targetTokenId: targetId };
}
