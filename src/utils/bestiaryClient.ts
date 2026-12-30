/**
 * Cliente Híbrido do Bestiário 5e.tools (Backend + Fallback Direto no Navegador)
 * -----------------------------------------------------------------------------
 * - Tenta primeiro a API backend (`/api/bestiary/*`) quando o servidor Express está ativo.
 * - Se o app estiver hospedado online como SPA estático (onde `/api/*` retorna `<!doctype html>`
 *   ou 404/5xx), detecta automaticamente que a resposta não é JSON válido e alterna para o
 *   carregamento direto no navegador a partir de espelhos públicos com CORS habilitado
 *   (`cdn.jsdelivr.net` / `raw.githubusercontent.com`), mantendo 100% dos filtros 5e / 5.5e,
 *   busca, visualização completa e imagens de tokens funcionando online.
 */

import {
  buildBestiarySummary,
  classifyBestiaryEdition,
  resolveBestiaryCopy,
  type BestiaryEdition,
  type BestiaryEditionFilter,
  type BestiaryMonsterDetail,
  type BestiaryMonsterRaw,
  type BestiarySummary,
} from './fiveEToolsBestiary';

export interface BestiarySearchParams {
  q?: string;
  edition?: BestiaryEditionFilter;
  source?: string;
  type?: string;
  cr?: string;
  spells?: boolean;
  limit?: number;
  offset?: number;
}

export interface BestiarySearchResponse {
  edition: BestiaryEditionFilter;
  countsByEdition: Record<BestiaryEditionFilter, number>;
  totalCatalog: number;
  totalMatches: number;
  loadedBooks: number;
  totalBooks: number;
  sources: string[];
  types: Array<{ key: string; label: string }>;
  offset: number;
  limit: number;
  items: BestiarySummary[];
}

export interface DirectCatalogCache {
  loadedAt: number;
  loadedBooks: number;
  totalBooks: number;
  sources: string[];
  sourcesByEdition: Record<BestiaryEditionFilter, string[]>;
  countsByEdition: Record<BestiaryEditionFilter, number>;
  editionBySource: Map<string, BestiaryEdition>;
  types: Array<{ key: string; label: string }>;
  summaries: BestiarySummary[];
  monstersByKey: Map<string, BestiaryMonsterRaw>;
}

const DATA_ROOT_MIRRORS = [
  'https://cdn.jsdelivr.net/gh/5etools-mirror-3/5etools-src@main/data',
  'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data',
] as const;

export const DIRECT_TOKEN_IMG_ROOTS = [
  'https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/bestiary/tokens',
  'https://cdn.jsdelivr.net/gh/5etools-mirror-3/5etools-img@main/bestiary/tokens',
] as const;

const SAFE_JSON_FILENAME_RE = /^[a-zA-Z0-9._-]+\.json$/;
const ALLOWED_EDITIONS = new Set<BestiaryEditionFilter>(['all', '5e', '5.5e']);
const PRIORITY_SOURCES = ['XMM', 'MM', 'MPMM', 'VGM', 'MTF', 'FTD', 'BGG', 'VRGR', 'FToD'];
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

let backendStatus: 'unknown' | 'available' | 'unavailable' = 'unknown';
let directCatalogCache: DirectCatalogCache | null = null;
let directCatalogPromise: Promise<DirectCatalogCache> | null = null;

function makeMonsterKey(name: string, source: string): string {
  return `${name.trim().toLowerCase()}::${source.trim().toLowerCase()}`;
}

export function sanitizeTokenFileBase(name: string): string {
  return (name || '').replace(/["<>|?*:/\\]/g, '').trim();
}

export function buildDirectBestiaryTokenUrl(
  source: string,
  name: string,
  ext: 'webp' | 'png' = 'webp',
  mirrorIdx = 0
): string {
  const root = DIRECT_TOKEN_IMG_ROOTS[mirrorIdx] || DIRECT_TOKEN_IMG_ROOTS[0];
  const cleanName = sanitizeTokenFileBase(name);
  return `${root}/${encodeURIComponent(source.trim())}/${encodeURIComponent(cleanName)}.${ext}`;
}

export function buildBestiaryMonogramDataUrl(name: string): string {
  const safeChars =
    (name || 'M')
      .replace(/[^a-zA-Z0-9À-ÿ\s]/g, '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2) || 'M';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><radialGradient id="bg" cx="50%" cy="38%" r="62%"><stop offset="0%" stop-color="#843F3A"/><stop offset="100%" stop-color="#1C1914"/></radialGradient></defs><circle cx="60" cy="60" r="56" fill="url(#bg)" stroke="#C4A657" stroke-width="5"/><text x="60" y="73" text-anchor="middle" font-family="Georgia,serif" font-size="42" font-weight="bold" fill="#E8E1D2">${safeChars}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Valida se uma URL de token de monstro é segura (proxy local, espelho oficial 5e.tools ou data URL SVG/imagem).
 */
export function isTrustedBestiaryTokenUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('/api/bestiary/token?')) return true;
  if (trimmed.startsWith('data:image/')) return true;
  return DIRECT_TOKEN_IMG_ROOTS.some((root) => trimmed.startsWith(`${root}/`));
}

/**
 * Retorna a próxima URL de fallback quando uma imagem de token do Bestiário falha ao carregar
 * (ex.: proxy `/api/bestiary/token?...` indisponível online -> `.webp` direto -> `.png` direto -> monograma SVG).
 */
export function getNextBestiaryTokenFallbackUrl(
  currentSrc: string,
  monsterName: string,
  sourceHint?: string
): string | null {
  const src = (currentSrc || '').trim();
  if (!src || src.startsWith('data:image/svg+xml')) {
    return null;
  }

  // 1. Proxy backend `/api/bestiary/token?source=...&name=...` falhou (ex.: deploy estático)
  const proxyIdx = src.indexOf('/api/bestiary/token?');
  if (proxyIdx >= 0) {
    try {
      const qs = src.slice(proxyIdx + '/api/bestiary/token?'.length);
      const params = new URLSearchParams(qs);
      const parsedSource = params.get('source') || sourceHint || '';
      const parsedName = params.get('name') || monsterName || '';
      if (parsedSource && parsedName) {
        return buildDirectBestiaryTokenUrl(parsedSource, parsedName, 'webp', 0);
      }
    } catch {
      // ignora e cai para monograma
    }
  }

  // 2. `.webp` no espelho 0 -> tenta `.png` no espelho 0
  if (src.startsWith(`${DIRECT_TOKEN_IMG_ROOTS[0]}/`) && src.endsWith('.webp')) {
    return `${src.slice(0, -5)}.png`;
  }

  // 3. `.png` no espelho 0 -> tenta `.webp` no espelho 1 (jsDelivr)
  if (src.startsWith(`${DIRECT_TOKEN_IMG_ROOTS[0]}/`) && src.endsWith('.png')) {
    const rel = src.slice(DIRECT_TOKEN_IMG_ROOTS[0].length + 1, -4);
    return `${DIRECT_TOKEN_IMG_ROOTS[1]}/${rel}.webp`;
  }

  // 4. `.webp` no espelho 1 -> tenta `.png` no espelho 1
  if (src.startsWith(`${DIRECT_TOKEN_IMG_ROOTS[1]}/`) && src.endsWith('.webp')) {
    return `${src.slice(0, -5)}.png`;
  }

  // 5. Fallback final garantido (monograma SVG local)
  return buildBestiaryMonogramDataUrl(monsterName);
}

/**
 * Verifica se a resposta HTTP realmente contém JSON (e não HTML `<!doctype html>` de SPA fallback).
 */
export async function parseJsonResponseSafely<T>(res: Response): Promise<T | null> {
  if (!res.ok) return null;
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) return null;

  const text = await res.text();
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('<')) {
    return null;
  }
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return null;
  }
}

async function fetchJsonMirror<T>(
  relPath: string,
  fetchImpl: typeof fetch,
  timeoutMs = 15000,
  preferredMirrorIdx = 0
): Promise<{ data: T; mirrorIdx: number } | null> {
  const order = [
    preferredMirrorIdx,
    ...DATA_ROOT_MIRRORS.map((_, idx) => idx).filter((idx) => idx !== preferredMirrorIdx),
  ];

  for (const idx of order) {
    const root = DATA_ROOT_MIRRORS[idx];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${root}/${relPath}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json, text/plain, */*' },
      });
      const parsed = await parseJsonResponseSafely<T>(res);
      if (parsed !== null) {
        return { data: parsed, mirrorIdx: idx };
      }
    } catch {
      // tenta próximo espelho
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

export async function loadDirectBestiaryCatalog(
  fetchImpl: typeof fetch = fetch
): Promise<DirectCatalogCache> {
  if (directCatalogCache && Date.now() - directCatalogCache.loadedAt < CACHE_TTL_MS) {
    return directCatalogCache;
  }

  if (!directCatalogPromise) {
    directCatalogPromise = (async () => {
      const indexResult = await fetchJsonMirror<Record<string, string>>(
        'bestiary/index.json',
        fetchImpl,
        15000,
        0
      );
      if (!indexResult || !indexResult.data || typeof indexResult.data !== 'object') {
        throw new Error('Não foi possível acessar o catálogo online do Bestiário 5e.tools.');
      }

      const preferredMirror = indexResult.mirrorIdx;
      const [booksRes, adventuresRes] = await Promise.all([
        fetchJsonMirror<{ book?: Array<{ id?: string; published?: string }> }>(
          'books.json',
          fetchImpl,
          12000,
          preferredMirror
        ),
        fetchJsonMirror<{ adventure?: Array<{ id?: string; published?: string }> }>(
          'adventures.json',
          fetchImpl,
          12000,
          preferredMirror
        ),
      ]);

      const publishedBySource = new Map<string, string>();
      for (const b of booksRes?.data?.book || []) {
        if (b && typeof b.id === 'string' && typeof b.published === 'string') {
          publishedBySource.set(b.id.toUpperCase(), b.published);
        }
      }
      for (const a of adventuresRes?.data?.adventure || []) {
        if (a && typeof a.id === 'string' && typeof a.published === 'string') {
          publishedBySource.set(a.id.toUpperCase(), a.published);
        }
      }

      const validEntries = Object.entries(indexResult.data).filter(
        ([src, filename]) =>
          typeof src === 'string' &&
          src.length > 0 &&
          typeof filename === 'string' &&
          SAFE_JSON_FILENAME_RE.test(filename) &&
          !filename.includes('..')
      );

      const rawMonsters: BestiaryMonsterRaw[] = [];
      let loadedBooks = 0;

      const BATCH_SIZE = 18;
      for (let i = 0; i < validEntries.length; i += BATCH_SIZE) {
        const batch = validEntries.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async ([_src, filename]) => {
            const bookRes = await fetchJsonMirror<{ monster?: BestiaryMonsterRaw[] }>(
              `bestiary/${encodeURIComponent(filename)}`,
              fetchImpl,
              15000,
              preferredMirror
            );
            if (bookRes?.data && Array.isArray(bookRes.data.monster)) {
              loadedBooks++;
              for (const m of bookRes.data.monster) {
                if (m && typeof m.name === 'string' && typeof m.source === 'string') {
                  rawMonsters.push(m);
                }
              }
            }
          })
        );
      }

      if (rawMonsters.length === 0) {
        throw new Error('Nenhum monstro foi carregado do Bestiário 5e.tools.');
      }

      const rawLookup = new Map<string, BestiaryMonsterRaw>();
      for (const m of rawMonsters) {
        rawLookup.set(makeMonsterKey(m.name, m.source), m);
      }

      const sourceRank = (src: string) => {
        const idx = PRIORITY_SOURCES.indexOf(src);
        return idx >= 0 ? idx : 999;
      };

      const monstersByKey = new Map<string, BestiaryMonsterRaw>();
      const summaries: BestiarySummary[] = [];
      const sourceSetAll = new Set<string>();
      const sourceSet5e = new Set<string>();
      const sourceSet55e = new Set<string>();
      const editionBySource = new Map<string, BestiaryEdition>();
      const typeMap = new Map<string, string>();
      let count5e = 0;
      let count55e = 0;

      for (const m of rawMonsters) {
        const resolved = resolveBestiaryCopy(m, rawLookup);
        const key = makeMonsterKey(resolved.name, resolved.source);
        if (monstersByKey.has(key)) continue;

        monstersByKey.set(key, resolved);
        const edition = classifyBestiaryEdition(
          resolved.source,
          publishedBySource.get(resolved.source.toUpperCase())
        );
        editionBySource.set(resolved.source.toUpperCase(), edition);
        sourceSetAll.add(resolved.source);
        if (edition === '5.5e') {
          sourceSet55e.add(resolved.source);
          count55e++;
        } else {
          sourceSet5e.add(resolved.source);
          count5e++;
        }

        const summary = buildBestiarySummary(
          resolved,
          buildDirectBestiaryTokenUrl(resolved.source, resolved.name, 'webp', 0),
          edition
        );
        summaries.push(summary);
        if (summary.type && !typeMap.has(summary.type)) {
          typeMap.set(summary.type, summary.typeLabel);
        }
      }

      summaries.sort((a, b) => {
        const nameCmp = a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
        if (nameCmp !== 0) return nameCmp;
        return sourceRank(a.source) - sourceRank(b.source);
      });

      const sortSources = (set: Set<string>) =>
        Array.from(set).sort((a, b) => {
          const rDiff = sourceRank(a) - sourceRank(b);
          if (rDiff !== 0) return rDiff;
          return a.localeCompare(b);
        });

      const sourcesAll = sortSources(sourceSetAll);
      const sourcesByEdition: Record<BestiaryEditionFilter, string[]> = {
        all: sourcesAll,
        '5e': sortSources(sourceSet5e),
        '5.5e': sortSources(sourceSet55e),
      };

      const types = Array.from(typeMap.entries())
        .map(([key, label]) => ({ key, label }))
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));

      return {
        loadedAt: Date.now(),
        loadedBooks,
        totalBooks: validEntries.length,
        sources: sourcesAll,
        sourcesByEdition,
        countsByEdition: {
          all: summaries.length,
          '5e': count5e,
          '5.5e': count55e,
        },
        editionBySource,
        types,
        summaries,
        monstersByKey,
      };
    })()
      .then((catalog) => {
        directCatalogCache = catalog;
        directCatalogPromise = null;
        return catalog;
      })
      .catch((err) => {
        directCatalogPromise = null;
        if (directCatalogCache) return directCatalogCache;
        throw err;
      });
  }

  return directCatalogPromise;
}

export function queryDirectBestiaryCatalog(
  catalog: DirectCatalogCache,
  params: BestiarySearchParams
): BestiarySearchResponse {
  const q = (params.q || '').trim().toLowerCase();
  const rawEdition = (params.edition || 'all').trim().toLowerCase() as BestiaryEditionFilter;
  const edition: BestiaryEditionFilter = ALLOWED_EDITIONS.has(rawEdition) ? rawEdition : 'all';
  const source = (params.source || '').trim().toUpperCase();
  const type = (params.type || '').trim().toLowerCase();
  const crParam = (params.cr || '').trim();
  const onlySpells = Boolean(params.spells);

  const rawLimit = Number(params.limit);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 40;
  const rawOffset = Number(params.offset);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;

  let filtered = catalog.summaries;
  if (edition !== 'all') {
    filtered = filtered.filter((m) => m.edition === edition);
  }
  if (source && source !== 'ALL') {
    filtered = filtered.filter((m) => m.source.toUpperCase() === source);
  }
  if (type && type !== 'all') {
    filtered = filtered.filter((m) => m.type === type);
  }
  if (crParam && crParam !== 'all') {
    filtered = filtered.filter((m) => m.cr === crParam);
  }
  if (onlySpells) {
    filtered = filtered.filter((m) => m.hasSpells);
  }
  if (q) {
    const terms = q.split(/\s+/).filter(Boolean);
    filtered = filtered.filter((m) => {
      const hay = `${m.name} ${m.source} ${m.edition} ${m.type} ${m.typeLabel} cr ${m.cr} nd ${m.cr}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    filtered = [...filtered].sort((a, b) => {
      const aName = a.name.toLowerCase();
      const bName = b.name.toLowerCase();
      const aExact = aName === q ? 0 : aName.startsWith(q) ? 1 : 2;
      const bExact = bName === q ? 0 : bName.startsWith(q) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  }

  const editionSources = catalog.sourcesByEdition[edition] || catalog.sources;
  const items = filtered.slice(offset, offset + limit);

  return {
    edition,
    countsByEdition: catalog.countsByEdition,
    totalCatalog: catalog.countsByEdition[edition] ?? catalog.summaries.length,
    totalMatches: filtered.length,
    loadedBooks: editionSources.length,
    totalBooks: catalog.totalBooks,
    sources: editionSources,
    types: catalog.types,
    offset,
    limit,
    items,
  };
}

/**
 * Busca monstros no Bestiário 5e.tools:
 * usa `/api/bestiary/search` se disponível e cai automaticamente para o catálogo direto
 * quando o app está hospedado em modo estático/online sem backend Express.
 */
export async function searchBestiaryMonsters(
  params: BestiarySearchParams,
  options?: { signal?: AbortSignal; fetchImpl?: typeof fetch }
): Promise<BestiarySearchResponse> {
  const fetchImpl = options?.fetchImpl || fetch;
  const signal = options?.signal;

  if (backendStatus !== 'unavailable') {
    const qs = new URLSearchParams({
      limit: String(params.limit ?? 40),
      offset: String(params.offset ?? 0),
      edition: params.edition || 'all',
    });
    if (params.q?.trim()) qs.set('q', params.q.trim());
    if (params.source && params.source !== 'ALL') qs.set('source', params.source);
    if (params.type && params.type !== 'all') qs.set('type', params.type);
    if (params.cr && params.cr !== 'all') qs.set('cr', params.cr);
    if (params.spells) qs.set('spells', '1');

    try {
      const res = await fetchImpl(`/api/bestiary/search?${qs.toString()}`, { signal });
      const parsed = await parseJsonResponseSafely<BestiarySearchResponse>(res);
      if (parsed && Array.isArray(parsed.items)) {
        backendStatus = 'available';
        return parsed;
      }
      backendStatus = 'unavailable';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
      backendStatus = 'unavailable';
    }
  }

  if (signal?.aborted) {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  const catalog = await loadDirectBestiaryCatalog(fetchImpl);
  if (signal?.aborted) {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    throw abortErr;
  }
  return queryDirectBestiaryCatalog(catalog, params);
}

/**
 * Carrega os detalhes completos de um monstro (preview + importação):
 * tenta `/api/bestiary/monster` e faz fallback transparente para o catálogo direto.
 */
export async function fetchBestiaryMonsterDetail(
  name: string,
  source: string,
  options?: { fetchImpl?: typeof fetch }
): Promise<BestiaryMonsterDetail> {
  const fetchImpl = options?.fetchImpl || fetch;

  if (backendStatus !== 'unavailable') {
    const qs = new URLSearchParams({ name, source });
    try {
      const res = await fetchImpl(`/api/bestiary/monster?${qs.toString()}`);
      const parsed = await parseJsonResponseSafely<BestiaryMonsterDetail>(res);
      if (parsed && typeof parsed.name === 'string' && typeof parsed.source === 'string') {
        backendStatus = 'available';
        return parsed;
      }
      backendStatus = 'unavailable';
    } catch {
      backendStatus = 'unavailable';
    }
  }

  const catalog = await loadDirectBestiaryCatalog(fetchImpl);
  const monster = catalog.monstersByKey.get(makeMonsterKey(name, source));
  if (!monster) {
    throw new Error('Monstro não encontrado no Bestiário 5e.tools.');
  }

  return {
    ...monster,
    edition:
      catalog.editionBySource.get(monster.source.toUpperCase()) ||
      classifyBestiaryEdition(monster.source),
    tokenProxyUrl: buildDirectBestiaryTokenUrl(monster.source, monster.name, 'webp', 0),
  };
}

/** Reset para testes unitários isolados */
export function __resetBestiaryClientCacheForTests(): void {
  backendStatus = 'unknown';
  directCatalogCache = null;
  directCatalogPromise = null;
}
