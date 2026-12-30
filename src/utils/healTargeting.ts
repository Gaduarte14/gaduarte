// Regras puras do sistema de Cura por Alvo (tecla "R") e matemática de animação de linha alvo.
// Sem dependência de DOM, rede ou storage: 100% testável via node:test.
import { rollInput } from './engine.ts';
import { applyEffect, type EffectApplicationReport, type SheetHpAdapter } from './dano.ts';
import { shouldShowBloodOverlayForViewer } from './damageTargeting.ts';
import type {
  ActiveHealTargetLine,
  CharacterSheet,
  HealScreenAlertEvent,
  MapToken,
} from '../types/vtt.ts';

export interface EvaluatedHealInput {
  formula: string;
  detail: string;
  rawTotal: number;
}

export interface AppliedHealResult {
  evaluated?: EvaluatedHealInput;
  report?: EffectApplicationReport;
  effectiveHealed: number;
  error?: string;
}

export type TargetLineMotionPhase = 'travel' | 'hold' | 'fade' | 'pause';

export interface TargetLineMotionFrame {
  /** Normalized cycle position [0, 1) */
  cycleT: number;
  /** Fraction of path currently revealed from origin -> target [0, 1] */
  travelProgress: number;
  /** Overall line opacity [0, 1] */
  opacity: number;
  /** Intensity of target impact pulse ring [0, 1] */
  ringPulse: number;
  /** Continuous march offset in pixels for dashes / icons */
  marchPx: number;
  /** Current semantic phase of the animation loop */
  phase: TargetLineMotionPhase;
}

const DEFAULT_CYCLE_MS = 4200;

function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Calcula um frame determinístico da animação periódica da linha alvo (Dano "T" e Cura "R"):
 * 1) Anda suavemente da origem até o alvo (0% -> 46% do ciclo)
 * 2) Pulsa brevemente ao atingir o alvo (46% -> 56%)
 * 3) Desaparece suavemente (56% -> 65%)
 * 4) Fica oculta em pausa por ~1.5s (65% -> 100%) e recomeça o trajeto.
 */
export function computeTargetLineMotionFrame(
  elapsedMs: number,
  cycleMs = DEFAULT_CYCLE_MS
): TargetLineMotionFrame {
  const safeCycle = Number.isFinite(cycleMs) && cycleMs > 0 ? cycleMs : DEFAULT_CYCLE_MS;
  const safeElapsed = Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : 0;
  const cycleT = (safeElapsed % safeCycle) / safeCycle;
  const marchPx = (safeElapsed * 0.065) % 10000;

  if (cycleT < 0.46) {
    const localT = cycleT / 0.46;
    const travelProgress = easeOutCubic(localT);
    return {
      cycleT,
      travelProgress,
      opacity: 1,
      ringPulse: localT > 0.8 ? (localT - 0.8) / 0.2 : 0.2,
      marchPx,
      phase: 'travel',
    };
  }

  if (cycleT < 0.56) {
    return {
      cycleT,
      travelProgress: 1,
      opacity: 1,
      ringPulse: 1,
      marchPx,
      phase: 'hold',
    };
  }

  if (cycleT < 0.66) {
    const fadeT = (cycleT - 0.56) / 0.1;
    const opacity = Math.max(0, 1 - fadeT);
    return {
      cycleT,
      travelProgress: 1,
      opacity,
      ringPulse: opacity * 0.8,
      marchPx,
      phase: 'fade',
    };
  }

  return {
    cycleT,
    travelProgress: 0,
    opacity: 0,
    ringPulse: 0.12,
    marchPx,
    phase: 'pause',
  };
}

/**
 * Avalia um valor de cura (número fixo como "12" ou fórmula Rollem como "2d8+4").
 */
export function evaluateHealInput(raw: string): { item?: EvaluatedHealInput; error?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { error: 'Informe o valor ou fórmula de cura (ex.: 2d8+4 ou 12).' };
  }

  if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) {
    const num = Math.max(0, Math.floor(Number(trimmed.replace(',', '.'))));
    return {
      item: {
        formula: String(num),
        detail: String(num),
        rawTotal: num,
      },
    };
  }

  if (/^\d{1,2}#/.test(trimmed)) {
    return { error: 'Repetição com # não é permitida na cura. Role uma vez por vez.' };
  }

  try {
    const groups = rollInput(trimmed);
    const first = groups[0];
    const res = first?.results?.[0];
    if (!first || !res || !Number.isFinite(res.t)) {
      return { error: `Fórmula de cura inválida ("${trimmed}").` };
    }
    const rawTotal = Math.max(0, Math.floor(res.t));
    return {
      item: {
        formula: first.formula,
        detail: res.d || String(rawTotal),
        rawTotal,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'fórmula inválida';
    return { error: `Cura: ${msg}` };
  }
}

/**
 * Aplica a cura usando exatamente a regra antiga de cura do sistema (`applyEffect` com kind='cura'):
 * - Soma o resultado ao PV atual, limitado ao PV máximo (nunca passa do máximo)
 * - Registra o excedente descartado em `report.perdido`
 * - Mantém PV temporário intacto
 */
export function applyTargetedHeal(adapter: SheetHpAdapter, raw: string): AppliedHealResult {
  const evaluatedRes = evaluateHealInput(raw);
  if (evaluatedRes.error || !evaluatedRes.item) {
    return { effectiveHealed: 0, error: evaluatedRes.error || 'Fórmula de cura inválida.' };
  }

  const item = evaluatedRes.item;
  const report = applyEffect(adapter, {
    kind: 'cura',
    nome: adapter.name.toLowerCase(),
    alvo: adapter.name,
    formula: item.formula,
    terms: [],
    d: item.detail,
    hasR: false,
    bruto: item.rawTotal,
    final: item.rawTotal,
  });

  const effectiveHealed = Math.max(0, report.depois.pv - report.antes.pv);
  return {
    evaluated: item,
    report,
    effectiveHealed,
  };
}

/**
 * Regra visual da linha de cruzes verdes:
 * - Quando cura OUTRO token (healer !== target): renderiza a linha animada de cruzes verdes.
 * - Quando cura o PRÓPRIO token (healer === target ou sem origem distinta): NÃO renderiza linha (somente a aura ao redor do token).
 */
export function shouldRenderHealTravelLine(
  healerTokenId: string | null | undefined,
  targetTokenId: string | null | undefined
): boolean {
  if (!healerTokenId || !targetTokenId) return false;
  return healerTokenId !== targetTokenId;
}

/**
 * Resolve o curandeiro e o alvo inicial ao apertar a tecla "R".
 * - Se o jogador possui ficha ativa (heroToken) e selecionou/passou o mouse sobre outro token, cura do heroToken -> targetToken.
 * - Se selecionou o próprio token, configura autocura (healerTokenId === targetTokenId -> somente aura, sem linha).
 */
export function resolveInitialHealerAndTarget(
  tokens: Array<Pick<MapToken, 'id' | 'fichaId'>>,
  selectedTokenId: string | null,
  hoveredTokenId: string | null,
  activePlayingSheetId: string | null
): { healerTokenId: string | null; targetTokenId: string | null } {
  const heroToken =
    (activePlayingSheetId && tokens.find((t) => t.fichaId === activePlayingSheetId)) || null;
  const targetId = selectedTokenId || hoveredTokenId || heroToken?.id || null;

  if (!targetId) {
    return { healerTokenId: heroToken?.id || null, targetTokenId: null };
  }

  if (heroToken) {
    if (heroToken.id === targetId) {
      return { healerTokenId: heroToken.id, targetTokenId: heroToken.id };
    }
    return { healerTokenId: heroToken.id, targetTokenId: targetId };
  }

  if (selectedTokenId && hoveredTokenId && selectedTokenId !== hoveredTokenId) {
    return { healerTokenId: selectedTokenId, targetTokenId: hoveredTokenId };
  }

  return { healerTokenId: targetId, targetTokenId: targetId };
}

export interface HealOverlayGateInput {
  alert: Pick<
    HealScreenAlertEvent,
    'targetTokenId' | 'targetFichaId' | 'targetName' | 'healedAmount' | 'rawHeal'
  >;
  targetToken?: Pick<MapToken, 'id' | 'fichaId' | 'nome' | 'notaId' | 'notaOwnerSessionId'> | null;
  targetSheet?: Pick<
    CharacterSheet,
    'id' | 'nomePersonagem' | 'ocupadoPorSessionId' | 'ehMestreOculto'
  > | null;
  viewerSessionId: string;
  viewerRole: 'mestre' | 'jogador';
  activePlayingSheetId?: string | null;
  activePlayingSheetName?: string | null;
  onlinePlayerCount: number;
  otherOnlineClaimedSheetIds?: string[];
}

/**
 * Garante que a chuva de cruzes verdes na tela apareça SOMENTE para o jogador dono/controlador do token curado
 * (espelhando rigorosamente a regra de exclusividade do alerta de sangue).
 */
export function shouldShowHealOverlayForViewer(input: HealOverlayGateInput): boolean {
  const effectiveValue = Math.max(input.alert?.healedAmount || 0, input.alert?.rawHeal || 0);
  if (!input.alert || effectiveValue <= 0) return false;
  return shouldShowBloodOverlayForViewer({
    alert: {
      targetTokenId: input.alert.targetTokenId,
      targetFichaId: input.alert.targetFichaId,
      targetName: input.alert.targetName,
      totalDamage: effectiveValue,
    },
    targetToken: input.targetToken,
    targetSheet: input.targetSheet,
    viewerSessionId: input.viewerSessionId,
    viewerRole: input.viewerRole,
    activePlayingSheetId: input.activePlayingSheetId,
    activePlayingSheetName: input.activePlayingSheetName,
    onlinePlayerCount: input.onlinePlayerCount,
    otherOnlineClaimedSheetIds: input.otherOnlineClaimedSheetIds,
  });
}

export function upsertActiveHealLine(
  existing: ActiveHealTargetLine[] | undefined,
  incoming: ActiveHealTargetLine
): ActiveHealTargetLine[] {
  const list = Array.isArray(existing) ? existing : [];
  const filtered = list.filter(
    (line) => line.id !== incoming.id && line.ownerSessionId !== incoming.ownerSessionId
  );
  return [...filtered, incoming];
}

export function removeActiveHealLines(
  existing: ActiveHealTargetLine[] | undefined,
  filter: { lineId?: string; ownerSessionId?: string; tokenId?: string }
): ActiveHealTargetLine[] {
  const list = Array.isArray(existing) ? existing : [];
  return list.filter((line) => {
    if (filter.lineId && line.id === filter.lineId) return false;
    if (filter.ownerSessionId && line.ownerSessionId === filter.ownerSessionId) return false;
    if (
      filter.tokenId &&
      (line.healerTokenId === filter.tokenId || line.targetTokenId === filter.tokenId)
    ) {
      return false;
    }
    return true;
  });
}

export function pruneStaleHealLines(
  existing: ActiveHealTargetLine[] | undefined,
  nowMs: number,
  maxAgeMs = 10 * 60 * 1000
): ActiveHealTargetLine[] {
  const list = Array.isArray(existing) ? existing : [];
  return list.filter((line) => nowMs - line.createdAt < maxAgeMs);
}
