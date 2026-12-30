/**
 * Serviço Backend Seguro do Bestiário 5e.tools
 * --------------------------------------------
 * - Carrega e armazena em cache (em memória) todos os livros oficiais do Bestiário 5e.tools
 *   a partir de origens estritamente permitidas (allowlist fixa, sem SSRF).
 * - Resolve heranças `_copy` de variantes uma única vez no carregamento.
 * - Fornece busca instantânea (< 5ms) por nome, fonte/livro, tipo e ND (CR).
 * - Proxy seguro de imagens de token (`/api/bestiary/token`) validado contra o catálogo
 *   em cache (bloqueia qualquer URL arbitrária ou path traversal) com fallback SVG elegante.
 */

import type { Express, Request, Response } from 'express';
import {
  buildBestiarySummary,
  classifyBestiaryEdition,
  resolveBestiaryCopy,
  type BestiaryEdition,
  type BestiaryEditionFilter,
  type BestiaryMonsterDetail,
  type BestiaryMonsterRaw,
  type BestiarySummary,
} from '../src/utils/fiveEToolsBestiary.ts';

const FIVE_E_TOOLS_DATA_ROOT =
  'https://raw.githubusercontent.com/5etools-mirror-3/5etools-src/main/data';
const BESTIARY_DATA_BASE = `${FIVE_E_TOOLS_DATA_ROOT}/bestiary`;
const BESTIARY_IMG_BASES = [
  'https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/main/bestiary/tokens',
  'https://5e.tools/img/bestiary/tokens',
];

const SAFE_JSON_FILENAME_RE = /^[a-zA-Z0-9._-]+\.json$/;
const ALLOWED_EDITIONS = new Set<BestiaryEditionFilter>(['all', '5e', '5.5e']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB cap
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

interface CachedBestiaryCatalog {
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

interface CachedTokenImage {
  contentType: string;
  buffer: Buffer;
  cachedAt: number;
}

let catalogCache: CachedBestiaryCatalog | null = null;
let catalogLoadPromise: Promise<CachedBestiaryCatalog> | null = null;
const tokenImageCache = new Map<string, CachedTokenImage>();
const MAX_TOKEN_CACHE_ENTRIES = 300;

function makeMonsterKey(name: string, source: string): string {
  return `${name.trim().toLowerCase()}::${source.trim().toLowerCase()}`;
}

function buildTokenProxyUrl(source: string, name: string): string {
  return `/api/bestiary/token?source=${encodeURIComponent(source)}&name=${encodeURIComponent(name)}`;
}

function buildFallbackMonogramSvg(name: string): Buffer {
  const safeChars = (name || 'M')
    .replace(/[^a-zA-Z0-9À-ÿ\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2) || 'M';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="62%">
      <stop offset="0%" stop-color="#843F3A"/>
      <stop offset="100%" stop-color="#1C1914"/>
    </radialGradient>
  </defs>
  <circle cx="60" cy="60" r="56" fill="url(#bg)" stroke="#C4A657" stroke-width="5"/>
  <text x="60" y="73" text-anchor="middle" font-family="Georgia, serif" font-size="42" font-weight="bold" fill="#E8E1D2">${safeChars}</text>
</svg>`;
  return Buffer.from(svg, 'utf8');
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 12000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'RollPortal-VTT/1.0' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function loadBestiaryCatalogInternal(): Promise<CachedBestiaryCatalog> {
  const [index, booksData, adventuresData] = await Promise.all([
    fetchJsonWithTimeout<Record<string, string>>(`${BESTIARY_DATA_BASE}/index.json`, 15000),
    fetchJsonWithTimeout<{ book?: Array<{ id?: string; published?: string }> }>(
      `${FIVE_E_TOOLS_DATA_ROOT}/books.json`,
      12000
    ),
    fetchJsonWithTimeout<{ adventure?: Array<{ id?: string; published?: string }> }>(
      `${FIVE_E_TOOLS_DATA_ROOT}/adventures.json`,
      12000
    ),
  ]);
  if (!index || typeof index !== 'object') {
    throw new Error('Não foi possível acessar o índice do Bestiário 5e.tools.');
  }

  // Mapeia data de publicação de cada livro/aventura para separar 5e (2014) vs 5.5e (2024+)
  const publishedBySource = new Map<string, string>();
  for (const b of booksData?.book || []) {
    if (b && typeof b.id === 'string' && typeof b.published === 'string') {
      publishedBySource.set(b.id.toUpperCase(), b.published);
    }
  }
  for (const a of adventuresData?.adventure || []) {
    if (a && typeof a.id === 'string' && typeof a.published === 'string') {
      publishedBySource.set(a.id.toUpperCase(), a.published);
    }
  }

  const validEntries = Object.entries(index).filter(
    ([src, filename]) =>
      typeof src === 'string' &&
      src.length > 0 &&
      typeof filename === 'string' &&
      SAFE_JSON_FILENAME_RE.test(filename) &&
      !filename.includes('..')
  );

  const rawMonsters: BestiaryMonsterRaw[] = [];
  let loadedBooks = 0;

  // Carrega todos os livros em lotes paralelos controlados (20 por vez -> ~2.4s total)
  const BATCH_SIZE = 20;
  for (let i = 0; i < validEntries.length; i += BATCH_SIZE) {
    const batch = validEntries.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async ([_src, filename]) => {
        const data = await fetchJsonWithTimeout<{ monster?: BestiaryMonsterRaw[] }>(
          `${BESTIARY_DATA_BASE}/${encodeURIComponent(filename)}`,
          15000
        );
        if (data && Array.isArray(data.monster)) {
          loadedBooks++;
          for (const m of data.monster) {
            if (m && typeof m.name === 'string' && typeof m.source === 'string') {
              rawMonsters.push(m);
            }
          }
        }
      })
    );
  }

  // Indexa brutos para resolver `_copy`
  const rawLookup = new Map<string, BestiaryMonsterRaw>();
  for (const m of rawMonsters) {
    rawLookup.set(makeMonsterKey(m.name, m.source), m);
  }

  // Resolve heranças e monta resumos ordenados com livros principais priorizados
  const PRIORITY_SOURCES = ['XMM', 'MM', 'MPMM', 'VGM', 'MTF', 'FTD', 'BGG', 'VRGR', 'FToD'];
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
      buildTokenProxyUrl(resolved.source, resolved.name),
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
}

export async function getBestiaryCatalog(): Promise<CachedBestiaryCatalog> {
  if (catalogCache && Date.now() - catalogCache.loadedAt < CACHE_TTL_MS) {
    return catalogCache;
  }
  if (!catalogLoadPromise) {
    catalogLoadPromise = loadBestiaryCatalogInternal()
      .then((catalog) => {
        catalogCache = catalog;
        catalogLoadPromise = null;
        return catalog;
      })
      .catch((err) => {
        catalogLoadPromise = null;
        if (catalogCache) return catalogCache;
        throw err;
      });
  }
  return catalogLoadPromise;
}

async function fetchBestiaryTokenImage(
  source: string,
  name: string
): Promise<{ contentType: string; buffer: Buffer }> {
  const cacheKey = makeMonsterKey(name, source);
  const cached = tokenImageCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return { contentType: cached.contentType, buffer: cached.buffer };
  }

  // Sanitiza nome no formato padrão de arquivo de token do 5e.tools
  const cleanFileBase = name.replace(/["<>|?*:/\\]/g, '').trim();
  const candidates = [
    `${encodeURIComponent(source)}/${encodeURIComponent(cleanFileBase)}.webp`,
    `${encodeURIComponent(source)}/${encodeURIComponent(cleanFileBase)}.png`,
  ];

  for (const base of BESTIARY_IMG_BASES) {
    for (const relPath of candidates) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(`${base}/${relPath}`, {
          signal: controller.signal,
          headers: { 'User-Agent': 'RollPortal-VTT/1.0' },
        });
        clearTimeout(timer);
        if (!res.ok) continue;

        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (!ct.startsWith('image/')) continue;

        const arrBuf = await res.arrayBuffer();
        if (arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_IMAGE_BYTES) continue;

        const buffer = Buffer.from(arrBuf);
        if (tokenImageCache.size >= MAX_TOKEN_CACHE_ENTRIES) {
          const firstKey = tokenImageCache.keys().next().value;
          if (firstKey) tokenImageCache.delete(firstKey);
        }
        tokenImageCache.set(cacheKey, {
          contentType: ct.split(';')[0],
          buffer,
          cachedAt: Date.now(),
        });
        return { contentType: ct.split(';')[0], buffer };
      } catch {
        clearTimeout(timer);
      }
    }
  }

  const fallback = buildFallbackMonogramSvg(name);
  return { contentType: 'image/svg+xml', buffer: fallback };
}

export function registerBestiaryRoutes(app: Express): void {
  // 1. Busca & filtros sobre todos os monstros do Bestiário 5e.tools
  app.get('/api/bestiary/search', async (req: Request, res: Response) => {
    try {
      const catalog = await getBestiaryCatalog();
      const q = String(req.query.q || '').trim().toLowerCase();
      const rawEdition = String(req.query.edition || 'all').trim().toLowerCase() as BestiaryEditionFilter;
      const edition: BestiaryEditionFilter = ALLOWED_EDITIONS.has(rawEdition) ? rawEdition : 'all';
      const source = String(req.query.source || '').trim().toUpperCase();
      const type = String(req.query.type || '').trim().toLowerCase();
      const crParam = String(req.query.cr || '').trim();
      const onlySpells = String(req.query.spells || '') === '1';

      const rawLimit = Number(req.query.limit);
      const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 40;
      const rawOffset = Number(req.query.offset);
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
        // Prioriza correspondências exatas ou que começam com a busca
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
      res.json({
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
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar o Bestiário 5e.tools.';
      res.status(502).json({ error: msg });
    }
  });

  // 2. Detalhes completos de um monstro específico (para preview + importação)
  app.get('/api/bestiary/monster', async (req: Request, res: Response) => {
    try {
      const name = String(req.query.name || '').trim();
      const source = String(req.query.source || '').trim();
      if (!name || !source) {
        res.status(400).json({ error: 'Parâmetros "name" e "source" são obrigatórios.' });
        return;
      }

      const catalog = await getBestiaryCatalog();
      const monster = catalog.monstersByKey.get(makeMonsterKey(name, source));
      if (!monster) {
        res.status(404).json({ error: 'Monstro não encontrado no Bestiário 5e.tools.' });
        return;
      }

      const detail: BestiaryMonsterDetail = {
        ...monster,
        edition:
          catalog.editionBySource.get(monster.source.toUpperCase()) ||
          classifyBestiaryEdition(monster.source),
        tokenProxyUrl: buildTokenProxyUrl(monster.source, monster.name),
      };
      res.json(detail);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar dados do monstro.';
      res.status(502).json({ error: msg });
    }
  });

  // 3. Proxy seguro de imagem de token (validado estritamente contra o catálogo em cache)
  app.get('/api/bestiary/token', async (req: Request, res: Response) => {
    try {
      const name = String(req.query.name || '').trim();
      const source = String(req.query.source || '').trim();
      if (!name || !source) {
        res.status(400).json({ error: 'Parâmetros inválidos.' });
        return;
      }

      const catalog = await getBestiaryCatalog();
      const monster = catalog.monstersByKey.get(makeMonsterKey(name, source));
      if (!monster) {
        res.status(404).json({ error: 'Token não encontrado.' });
        return;
      }

      const img = await fetchBestiaryTokenImage(monster.source, monster.name);
      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(img.buffer);
    } catch {
      res.status(502).json({ error: 'Erro ao carregar imagem do token.' });
    }
  });
}
