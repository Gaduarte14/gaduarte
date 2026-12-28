import type { CharacterSheet, MapDrawing } from '../types/vtt.ts';

export interface OnlinePlayerPresence {
  sessionId: string;
  nome: string;
  papel: 'mestre' | 'jogador';
  fichaAtivaId?: string | null;
  lastSeen: number;
}

export interface SheetAvailabilityItem {
  id: string;
  nomePersonagem: string;
  classeNivel: string;
  disponivel: boolean;
  ocupadoPorSessionId: string | null;
  ocupadoPorNome: string | null;
  ehMinhaFicha: boolean;
}

export interface MapTextStyleConfig {
  cor: string;
  fonteFamilia: string;
  tamanhoFonte: number;
  negrito: boolean;
  italico: boolean;
  alinhamentoTexto: 'left' | 'center' | 'right';
  corBorda: string;
  larguraBorda: number;
  corFundo: string;
  mostrarFundo: boolean;
  opacidadeFundo: number;
  rotacao: number;
}

export const MAP_TEXT_FONT_OPTIONS: Array<{ label: string; value: string }> = [
  { label: 'Cinzel (Medieval)', value: 'Cinzel, serif' },
  { label: 'Plus Jakarta (Moderna)', value: 'Plus Jakarta Sans, sans-serif' },
  { label: 'Georgia (Clássica)', value: 'Georgia, serif' },
  { label: 'Caveat (Manuscrita)', value: 'Caveat, cursive' },
  { label: 'JetBrains (Mono)', value: 'JetBrains Mono, monospace' },
];

export const MAP_TEXT_SWATCH_COLORS: string[] = [
  '#E8E1D2',
  '#E3CB80',
  '#C4A657',
  '#547C55',
  '#843F3A',
  '#100F0D',
];

export const DEFAULT_MAP_TEXT_STYLE: MapTextStyleConfig = {
  cor: '#E8E1D2',
  fonteFamilia: 'Cinzel, serif',
  tamanhoFonte: 28,
  negrito: true,
  italico: false,
  alinhamentoTexto: 'center',
  corBorda: '#100F0D',
  larguraBorda: 4,
  corFundo: '#100F0D',
  mostrarFundo: false,
  opacidadeFundo: 0.78,
  rotacao: 0,
};

export const ONLINE_PRESENCE_STALE_MS = 45000;

/**
 * Ensures no email address is ever shown in player lists, online indicators, or sheet claims.
 */
export function sanitizePlayerDisplayName(
  rawName?: string | null,
  fallback: string = 'Aventureiro'
): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return fallback;

  // If the entire string is an email address (e.g. "player@gmail.com"), hide the email domain
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    const prefix = trimmed.split('@')[0]?.replace(/[._-]+/g, ' ').trim();
    return prefix || fallback;
  }

  // Strip any embedded email addresses (e.g. "João (joao@gmail.com)" or "joao@gmail.com - Mestre")
  const withoutEmails = trimmed
    .replace(/\(\s*[^\s@()]+@[^\s@()]+\.[^\s@()]+\s*\)/g, '')
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[-–·\s]+|[-–·\s]+$/g, '')
    .trim();

  if (!withoutEmails || withoutEmails.includes('@')) {
    return fallback;
  }
  return withoutEmails;
}

/**
 * Merges the local active player with remote online heartbeats, pruning stale entries
 * and stripping any email addresses.
 */
export function mergeOnlinePlayers(
  localPlayer: OnlinePlayerPresence,
  remotePresences: Record<string, OnlinePlayerPresence>,
  nowTs: number = Date.now(),
  staleMs: number = ONLINE_PRESENCE_STALE_MS
): OnlinePlayerPresence[] {
  const map = new Map<string, OnlinePlayerPresence>();

  for (const entry of Object.values(remotePresences || {})) {
    if (!entry || !entry.sessionId) continue;
    if (entry.sessionId === localPlayer.sessionId) continue;
    if (typeof entry.lastSeen === 'number' && nowTs - entry.lastSeen > staleMs) continue;
    map.set(entry.sessionId, {
      ...entry,
      nome: sanitizePlayerDisplayName(entry.nome),
    });
  }

  map.set(localPlayer.sessionId, {
    ...localPlayer,
    nome: sanitizePlayerDisplayName(localPlayer.nome),
    lastSeen: nowTs,
  });

  return Array.from(map.values()).sort((a, b) => {
    if (a.sessionId === localPlayer.sessionId) return -1;
    if (b.sessionId === localPlayer.sessionId) return 1;
    if (a.papel !== b.papel) return a.papel === 'mestre' ? -1 : 1;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

/**
 * Computes availability for every character sheet in the room, using sanitized owner names.
 */
export function buildSheetAvailabilityList(
  sheets: CharacterSheet[],
  currentSessionId: string
): SheetAvailabilityItem[] {
  return (sheets || []).map((sheet) => {
    const ownerSid = sheet.ocupadoPorSessionId || null;
    const ehMinhaFicha = Boolean(ownerSid && ownerSid === currentSessionId);
    const disponivel = !ownerSid;
    return {
      id: sheet.id,
      nomePersonagem: sheet.nomePersonagem,
      classeNivel: sheet.classeNivel || '',
      disponivel,
      ocupadoPorSessionId: ownerSid,
      ocupadoPorNome: ownerSid
        ? sanitizePlayerDisplayName(sheet.ocupadoPorNome, 'Jogador')
        : null,
      ehMinhaFicha,
    };
  });
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, val));
}

export function normalizeMapTextStyle(
  partial?: Partial<MapTextStyleConfig> | Partial<MapDrawing>
): MapTextStyleConfig {
  const input = partial || {};
  const align =
    input.alinhamentoTexto === 'left' ||
    input.alinhamentoTexto === 'center' ||
    input.alinhamentoTexto === 'right'
      ? input.alinhamentoTexto
      : DEFAULT_MAP_TEXT_STYLE.alinhamentoTexto;

  return {
    cor:
      typeof input.cor === 'string' && input.cor.trim()
        ? input.cor.trim()
        : DEFAULT_MAP_TEXT_STYLE.cor,
    fonteFamilia:
      typeof input.fonteFamilia === 'string' && input.fonteFamilia.trim()
        ? input.fonteFamilia.trim()
        : DEFAULT_MAP_TEXT_STYLE.fonteFamilia,
    tamanhoFonte: Math.round(
      clampNum(input.tamanhoFonte, 10, 140, DEFAULT_MAP_TEXT_STYLE.tamanhoFonte)
    ),
    negrito:
      typeof input.negrito === 'boolean' ? input.negrito : DEFAULT_MAP_TEXT_STYLE.negrito,
    italico:
      typeof input.italico === 'boolean' ? input.italico : DEFAULT_MAP_TEXT_STYLE.italico,
    alinhamentoTexto: align,
    corBorda:
      typeof input.corBorda === 'string' && input.corBorda.trim()
        ? input.corBorda.trim()
        : DEFAULT_MAP_TEXT_STYLE.corBorda,
    larguraBorda: Math.round(
      clampNum(input.larguraBorda, 0, 14, DEFAULT_MAP_TEXT_STYLE.larguraBorda)
    ),
    corFundo:
      typeof input.corFundo === 'string' && input.corFundo.trim()
        ? input.corFundo.trim()
        : DEFAULT_MAP_TEXT_STYLE.corFundo,
    mostrarFundo:
      typeof input.mostrarFundo === 'boolean'
        ? input.mostrarFundo
        : DEFAULT_MAP_TEXT_STYLE.mostrarFundo,
    opacidadeFundo: clampNum(
      input.opacidadeFundo,
      0.1,
      1,
      DEFAULT_MAP_TEXT_STYLE.opacidadeFundo
    ),
    rotacao: Math.round(clampNum(input.rotacao, -180, 180, DEFAULT_MAP_TEXT_STYLE.rotacao)),
  };
}

export function createMapTextDrawing(params: {
  x: number;
  y: number;
  texto?: string;
  autor: string;
  style?: Partial<MapTextStyleConfig>;
  id?: string;
}): MapDrawing {
  const style = normalizeMapTextStyle(params.style);
  return {
    id: params.id || `text-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo: 'text',
    pontos: [{ x: Math.round(params.x), y: Math.round(params.y) }],
    texto: params.texto !== undefined ? params.texto : 'Novo Texto',
    espessura: style.larguraBorda,
    autor: sanitizePlayerDisplayName(params.autor, 'Mesa'),
    ...style,
  };
}
