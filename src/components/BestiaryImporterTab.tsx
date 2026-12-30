import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Heart,
  Loader2,
  MapPin,
  Search,
  Shield,
  ShieldAlert,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import {
  extractEntriesText,
  parseMonsterAC,
  parseMonsterCR,
  parseMonsterDamageDefenses,
  parseMonsterHP,
  parseMonsterSizeToSquares,
  parseMonsterSpeed,
  parseMonsterSpells,
  parseMonsterType,
  stripFiveEToolsTags,
  type BestiaryEditionFilter,
  type BestiaryMonsterDetail,
  type BestiarySummary,
} from '../utils/fiveEToolsBestiary.ts';
import type { QuestPortalFolder } from '../utils/questPortalNotesEngine.ts';
import { DAMAGE_TYPE_MAP } from '../utils/damageTargeting.ts';
import type { DamageTypeKey } from '../types/vtt.ts';

interface BestiarySearchResponse {
  edition?: BestiaryEditionFilter;
  countsByEdition?: Record<BestiaryEditionFilter, number>;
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

export interface BestiaryImportConfirmPayload {
  monster: BestiaryMonsterDetail;
  tituloCustom: string;
  targetFolderId: string; // '__bestiario__' | '__none__' | folder.id
  createTokenOnMap: boolean;
}

interface BestiaryImporterTabProps {
  folders: QuestPortalFolder[];
  onConfirmImport: (payload: BestiaryImportConfirmPayload) => void;
}

const CR_FILTER_OPTIONS = [
  'all',
  '0',
  '1/8',
  '1/4',
  '1/2',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24',
  '25',
  '26',
  '27',
  '28',
  '29',
  '30',
];

function fmtAbilityMod(score?: number): string {
  const val = typeof score === 'number' ? score : 10;
  const mod = Math.floor((val - 10) / 2);
  return mod >= 0 ? `+${mod}` : String(mod);
}

export const BestiaryImporterTab: React.FC<BestiaryImporterTabProps> = ({
  folders,
  onConfirmImport,
}) => {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [editionFilter, setEditionFilter] = useState<BestiaryEditionFilter>('all');
  const [countsByEdition, setCountsByEdition] = useState<Record<BestiaryEditionFilter, number>>({
    all: 0,
    '5e': 0,
    '5.5e': 0,
  });
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('all');
  const [crFilter, setCrFilter] = useState('all');
  const [onlySpells, setOnlySpells] = useState(false);

  const [items, setItems] = useState<BestiarySummary[]>([]);
  const [totalCatalog, setTotalCatalog] = useState(0);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loadedBooks, setLoadedBooks] = useState(0);
  const [sources, setSources] = useState<string[]>([]);
  const [types, setTypes] = useState<Array<{ key: string; label: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  // Modal de confirmação & pré-visualização do monstro selecionado
  const [selectedSummary, setSelectedSummary] = useState<BestiarySummary | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<BestiaryMonsterDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [targetFolderId, setTargetFolderId] = useState('__bestiario__');

  const handleSelectEdition = (nextEdition: BestiaryEditionFilter) => {
    setEditionFilter(nextEdition);
    setSourceFilter('ALL');
  };

  // Debounce da pesquisa (180ms)
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => window.clearTimeout(t);
  }, [query]);

  // Busca monstros na API backend
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');

    const params = new URLSearchParams({
      limit: '40',
      offset: '0',
      edition: editionFilter,
    });
    if (debouncedQuery) params.set('q', debouncedQuery);
    if (sourceFilter !== 'ALL') params.set('source', sourceFilter);
    if (typeFilter !== 'all') params.set('type', typeFilter);
    if (crFilter !== 'all') params.set('cr', crFilter);
    if (onlySpells) params.set('spells', '1');

    fetch(`/api/bestiary/search?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Falha ao carregar o Bestiário 5e.tools.');
        }
        return (await res.json()) as BestiarySearchResponse;
      })
      .then((data) => {
        setItems(data.items || []);
        setTotalCatalog(data.totalCatalog || 0);
        setTotalMatches(data.totalMatches || 0);
        setLoadedBooks(data.loadedBooks || 0);
        if (data.countsByEdition) {
          setCountsByEdition(data.countsByEdition);
        }
        if (Array.isArray(data.sources)) setSources(data.sources);
        if (Array.isArray(data.types) && data.types.length > 0) setTypes(data.types);
      })
      .catch((err) => {
        if ((err as Error).name === 'AbortError') return;
        setError((err as Error).message || 'Erro ao buscar monstros do Bestiário.');
      })
      .finally(() => {
        setLoading(false);
      });

    return () => controller.abort();
  }, [debouncedQuery, editionFilter, sourceFilter, typeFilter, crFilter, onlySpells]);

  const handleLoadMore = async () => {
    if (loadingMore || items.length >= totalMatches) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({
        limit: '40',
        offset: String(items.length),
        edition: editionFilter,
      });
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (sourceFilter !== 'ALL') params.set('source', sourceFilter);
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (crFilter !== 'all') params.set('cr', crFilter);
      if (onlySpells) params.set('spells', '1');

      const res = await fetch(`/api/bestiary/search?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as BestiarySearchResponse;
        setItems((prev) => [...prev, ...(data.items || [])]);
      }
    } finally {
      setLoadingMore(false);
    }
  };

  // Abre pré-visualização & confirmação de um monstro
  const handleSelectMonster = async (summary: BestiarySummary) => {
    setSelectedSummary(summary);
    setSelectedDetail(null);
    setDetailError('');
    setLoadingDetail(true);
    setCustomTitle(summary.name);

    const existingBestiaryFolder = folders.find(
      (f) => f.nome.trim().toLowerCase() === 'bestiário' || f.nome.trim().toLowerCase() === 'bestiario'
    );
    setTargetFolderId(existingBestiaryFolder ? existingBestiaryFolder.id : '__bestiario__');

    try {
      const params = new URLSearchParams({
        name: summary.name,
        source: summary.source,
      });
      const res = await fetch(`/api/bestiary/monster?${params.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Não foi possível carregar os detalhes deste monstro.');
      }
      const detail = (await res.json()) as BestiaryMonsterDetail;
      setSelectedDetail(detail);
    } catch (err) {
      setDetailError((err as Error).message || 'Erro ao carregar detalhes do monstro.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const closeModal = () => {
    setSelectedSummary(null);
    setSelectedDetail(null);
    setDetailError('');
  };

  // Dados pré-computados do monstro selecionado para o modal de confirmação
  const previewStats = useMemo(() => {
    if (!selectedDetail) return null;
    const cr = parseMonsterCR(selectedDetail.cr);
    const ac = parseMonsterAC(selectedDetail.ac);
    const hp = parseMonsterHP(selectedDetail.hp);
    const speed = parseMonsterSpeed(selectedDetail.speed);
    const type = parseMonsterType(selectedDetail.type);
    const size = parseMonsterSizeToSquares(selectedDetail.size);
    const defenses = parseMonsterDamageDefenses(selectedDetail);
    const spells = parseMonsterSpells(selectedDetail);
    const traits = Array.isArray(selectedDetail.trait) ? selectedDetail.trait : [];
    const actions = [
      ...(Array.isArray(selectedDetail.action) ? selectedDetail.action : []),
      ...(Array.isArray(selectedDetail.bonus) ? selectedDetail.bonus : []),
      ...(Array.isArray(selectedDetail.reaction) ? selectedDetail.reaction : []),
    ];
    const legendaries = [
      ...(Array.isArray(selectedDetail.legendary) ? selectedDetail.legendary : []),
      ...(Array.isArray(selectedDetail.mythic) ? selectedDetail.mythic : []),
    ];
    const defenseEntries = (Object.entries(defenses) as Array<[DamageTypeKey, 'resistencia' | 'imunidade']>).map(
      ([key, def]) => ({
        key,
        def,
        meta: DAMAGE_TYPE_MAP[key],
      })
    );
    return {
      cr,
      ac,
      hp,
      speed,
      type,
      size,
      defenseEntries,
      spells,
      traits,
      actions,
      legendaries,
    };
  }, [selectedDetail]);

  const handleConfirmClick = () => {
    if (!selectedDetail) return;
    onConfirmImport({
      monster: selectedDetail,
      tituloCustom: customTitle.trim() || selectedDetail.name,
      targetFolderId,
      createTokenOnMap: false,
    });
    closeModal();
  };

  const hasActiveFilters =
    Boolean(debouncedQuery) ||
    sourceFilter !== 'ALL' ||
    typeFilter !== 'all' ||
    crFilter !== 'all' ||
    onlySpells;

  return (
    <div data-testid="bestiary-importer-tab" className="flex flex-col h-full min-h-0">
      {/* Barra de busca e filtros */}
      <div className="px-3 py-2.5 bg-[#181510] border-b border-[#373126] space-y-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <BookOpen className="w-3.5 h-3.5 text-[#E3CB80] shrink-0" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#E3CB80] truncate">
              Bestiário 5e.tools
            </span>
          </div>
          <span
            data-testid="bestiary-total-count"
            className="text-[10px] font-mono text-[#989080] shrink-0"
          >
            {totalCatalog > 0
              ? `${totalMatches.toLocaleString('pt-BR')} / ${totalCatalog.toLocaleString('pt-BR')}`
              : 'Carregando...'}
          </span>
        </div>

        {/* Seletor de Edição: 5e (2014) | 5.5e (2024) | Todas */}
        <div
          role="group"
          aria-label="Selecionar edição do Bestiário (5e ou 5.5e)"
          className="grid grid-cols-3 gap-1 bg-[#100F0D] p-1 rounded-xl border border-[#373126]"
        >
          {(
            [
              { key: '5e', label: '5e (2014)', count: countsByEdition['5e'] },
              { key: '5.5e', label: '5.5e (2024)', count: countsByEdition['5.5e'] },
              { key: 'all', label: 'Todas', count: countsByEdition.all },
            ] as Array<{ key: BestiaryEditionFilter; label: string; count: number }>
          ).map((opt) => {
            const active = editionFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                data-testid={`bestiary-edition-${opt.key}`}
                aria-pressed={active}
                onClick={() => handleSelectEdition(opt.key)}
                className={`py-1 px-1.5 rounded-lg text-[10.5px] font-bold transition-colors cursor-pointer flex flex-col items-center leading-tight ${
                  active
                    ? 'bg-[#C4A657] text-[#100F0D] shadow'
                    : 'text-[#989080] hover:text-[#E8E1D2] hover:bg-[#211E18]'
                }`}
              >
                <span>{opt.label}</span>
                {opt.count > 0 && (
                  <span
                    className={`text-[9px] font-mono ${
                      active ? 'text-[#100F0D]/80' : 'text-[#989080]/80'
                    }`}
                  >
                    {opt.count.toLocaleString('pt-BR')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Input de pesquisa */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#989080] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-testid="bestiary-search-input"
            aria-label="Pesquisar monstros no Bestiário 5e.tools"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar monstro (ex.: Lich, Goblin, Dragon)..."
            className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg pl-8 pr-7 py-1.5 text-xs text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca do Bestiário"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Filtros compactos (Fonte, Tipo, ND, Magias) */}
        <div className="grid grid-cols-3 gap-1.5">
          <select
            aria-label="Filtrar por livro"
            data-testid="bestiary-source-filter"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-1.5 py-1 text-[10.5px] text-[#E8E1D2] focus:outline-none"
          >
            <option value="ALL">Livro: Todos ({loadedBooks || '…'})</option>
            {sources.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por tipo de criatura"
            data-testid="bestiary-type-filter"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-1.5 py-1 text-[10.5px] text-[#E8E1D2] focus:outline-none"
          >
            <option value="all">Tipo: Todos</option>
            {types.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por Nível de Desafio (ND)"
            data-testid="bestiary-cr-filter"
            value={crFilter}
            onChange={(e) => setCrFilter(e.target.value)}
            className="bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-1.5 py-1 text-[10.5px] text-[#E8E1D2] focus:outline-none"
          >
            <option value="all">ND: Todos</option>
            {CR_FILTER_OPTIONS.filter((c) => c !== 'all').map((cr) => (
              <option key={cr} value={cr}>
                ND {cr}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            data-testid="bestiary-spells-only-toggle"
            onClick={() => setOnlySpells((prev) => !prev)}
            className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
              onlySpells
                ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80]'
                : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Apenas Conjuradores</span>
          </button>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSourceFilter('ALL');
                setTypeFilter('all');
                setCrFilter('all');
                setOnlySpells(false);
              }}
              className="text-[10.5px] text-[#C4A657] hover:text-[#E3CB80] font-semibold cursor-pointer"
            >
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Lista de monstros */}
      <div className="flex-1 overflow-y-auto rp-scroll p-2.5 space-y-2">
        {loading ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-center text-[#989080]">
            <Loader2 className="w-6 h-6 text-[#C4A657] animate-spin" />
            <p className="text-xs font-medium text-[#E8E1D2]">Carregando Bestiário 5e.tools...</p>
            <p className="text-[10.5px] text-[#989080]">
              Indexando monstros oficiais, magias e tokens.
            </p>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-[#843F3A] bg-[#843F3A]/20 p-3 space-y-2 text-xs text-[#E8E1D2]">
            <div className="flex items-center gap-1.5 font-bold text-[#F2D5D2]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Erro ao carregar o Bestiário</span>
            </div>
            <p className="text-[11px] text-[#E8E1D2]/85">{error}</p>
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center space-y-1.5 text-[#989080]">
            <Search className="w-6 h-6 mx-auto opacity-50" />
            <p className="text-xs font-semibold text-[#E8E1D2]">Nenhum monstro encontrado</p>
            <p className="text-[11px]">Tente outro nome (em inglês) ou limpe os filtros.</p>
          </div>
        ) : (
          <>
            {items.map((m) => (
              <button
                key={m.id}
                type="button"
                data-testid={`bestiary-item-${m.source}-${m.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                onClick={() => handleSelectMonster(m)}
                className="w-full text-left bg-[#2C281F] hover:bg-[#373126] border border-[#373126] hover:border-[#C4A657]/70 rounded-xl p-2.5 flex items-center gap-2.5 transition-colors cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-full bg-[#100F0D] border border-[#C4A657]/55 overflow-hidden shrink-0 flex items-center justify-center">
                  <img
                    src={m.tokenUrl}
                    alt={`Token de ${m.name}`}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[#E8E1D2] group-hover:text-[#E3CB80] truncate">
                      {m.name}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9px] font-mono font-bold ${
                          m.edition === '5.5e'
                            ? 'bg-[#547C55]/25 border-[#547C55]/70 text-[#B8DFB9]'
                            : 'bg-[#100F0D] border-[#373126] text-[#989080]'
                        }`}
                      >
                        {m.edition}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] text-[9.5px] font-mono font-bold text-[#C4A657]">
                        {m.source}
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[#989080]">
                    <span className="px-1.5 py-0.5 rounded bg-[#843F3A]/25 border border-[#843F3A]/50 text-[#E8E1D2] font-bold">
                      ND {m.cr}
                    </span>
                    <span className="truncate font-sans">{m.typeLabel}</span>
                    <span>· CA {m.ac}</span>
                    <span>· PV {m.hp}</span>
                    {m.hasSpells && (
                      <span
                        title="Possui magias"
                        className="text-[#E3CB80] inline-flex items-center"
                      >
                        <Sparkles className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))}

            {items.length < totalMatches && (
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="w-full py-2 rounded-xl bg-[#181510] hover:bg-[#2C281F] border border-[#373126] hover:border-[#C4A657]/50 text-xs font-semibold text-[#E3CB80] flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {loadingMore ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Carregando mais...</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>
                      Carregar mais ({(totalMatches - items.length).toLocaleString('pt-BR')} restantes)
                    </span>
                  </>
                )}
              </button>
            )}
          </>
        )}
      </div>

      {/* Modal de Confirmação & Pré-Visualização da Importação */}
      {selectedSummary &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
            onClick={closeModal}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Confirmar importação de ${selectedSummary.name}`}
              data-testid="bestiary-confirm-modal"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] bg-[#211E18] border border-[#C4A657]/70 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#E8E1D2]"
            >
              {/* Cabeçalho com Token + Nome + ND */}
              <div className="px-5 py-4 bg-[#181510] border-b border-[#373126] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-16 h-16 rounded-full bg-[#100F0D] border-2 border-[#C4A657] overflow-hidden shrink-0 shadow-lg">
                    <img
                      src={selectedSummary.tokenUrl}
                      alt={`Token de ${selectedSummary.name}`}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-lg font-bold text-[#E3CB80] truncate">
                        {selectedSummary.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${
                          selectedSummary.edition === '5.5e'
                            ? 'bg-[#547C55]/25 border-[#547C55]/70 text-[#B8DFB9]'
                            : 'bg-[#2C281F] border-[#C4A657]/40 text-[#E3CB80]'
                        }`}
                      >
                        {selectedSummary.edition} · {selectedSummary.source}
                      </span>
                    </div>
                    <p className="text-xs text-[#989080] mt-0.5">
                      {previewStats
                        ? `${previewStats.size.label} · ${previewStats.type.label}${previewStats.type.subtype ? ` (${previewStats.type.subtype})` : ''} · Grid ${previewStats.size.squares}×${previewStats.size.squares}`
                        : `${selectedSummary.typeLabel} · ND ${selectedSummary.cr}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Fechar confirmação de importação"
                  className="w-8 h-8 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Corpo rolável: preview completo de status, resistências, habilidades e magias */}
              <div className="flex-1 overflow-y-auto rp-scroll p-5 space-y-4">
                {loadingDetail ? (
                  <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#989080]">
                    <Loader2 className="w-6 h-6 text-[#C4A657] animate-spin" />
                    <span className="text-xs">Carregando ficha completa do monstro...</span>
                  </div>
                ) : detailError ? (
                  <div className="rounded-xl border border-[#843F3A] bg-[#843F3A]/20 p-3 text-xs text-[#F2D5D2]">
                    {detailError}
                  </div>
                ) : selectedDetail && previewStats ? (
                  <>
                    {/* Barra de Status Principais */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 text-center">
                        <div className="text-[10px] font-bold uppercase text-[#E3CB80] flex items-center justify-center gap-1">
                          <Shield className="w-3 h-3" /> CA
                        </div>
                        <div className="text-lg font-mono font-bold text-[#E8E1D2]">
                          {previewStats.ac.value}
                        </div>
                      </div>
                      <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 text-center">
                        <div className="text-[10px] font-bold uppercase text-[#E3CB80] flex items-center justify-center gap-1">
                          <Heart className="w-3 h-3 text-[#843F3A]" /> PV
                        </div>
                        <div className="text-lg font-mono font-bold text-[#E8E1D2]">
                          {previewStats.hp.average}
                        </div>
                        {previewStats.hp.formula && (
                          <div className="text-[9.5px] font-mono text-[#989080]">
                            {previewStats.hp.formula}
                          </div>
                        )}
                      </div>
                      <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 text-center">
                        <div className="text-[10px] font-bold uppercase text-[#E3CB80]">ND / Prof.</div>
                        <div className="text-lg font-mono font-bold text-[#E3CB80]">
                          {previewStats.cr.label}{' '}
                          <span className="text-xs text-[#547C55]">
                            (+{previewStats.cr.profBonus})
                          </span>
                        </div>
                      </div>
                      <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 text-center">
                        <div className="text-[10px] font-bold uppercase text-[#989080]">Desloc.</div>
                        <div className="text-xs font-semibold text-[#E8E1D2] mt-1 leading-tight">
                          {previewStats.speed}
                        </div>
                      </div>
                    </div>

                    {/* 6 Atributos */}
                    <div className="grid grid-cols-6 gap-1.5">
                      {(
                        [
                          ['FOR', selectedDetail.str],
                          ['DES', selectedDetail.dex],
                          ['CON', selectedDetail.con],
                          ['INT', selectedDetail.int],
                          ['SAB', selectedDetail.wis],
                          ['CAR', selectedDetail.cha],
                        ] as Array<[string, number | undefined]>
                      ).map(([abbr, val]) => (
                        <div
                          key={abbr}
                          className="bg-[#181510] border border-[#373126] rounded-lg py-1.5 text-center"
                        >
                          <div className="text-[9.5px] font-bold text-[#989080]">{abbr}</div>
                          <div className="text-sm font-mono font-bold text-[#E8E1D2]">
                            {val ?? 10}
                          </div>
                          <div className="text-[10px] font-mono text-[#E3CB80]">
                            {fmtAbilityMod(val)}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Resistências & Imunidades (sincronizam com o sistema de dano!) */}
                    {previewStats.defenseEntries.length > 0 && (
                      <div className="bg-[#181510] border border-[#373126] rounded-xl p-3 space-y-1.5">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#E3CB80] flex items-center gap-1.5">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Resistências &amp; Imunidades Automáticas ({previewStats.defenseEntries.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {previewStats.defenseEntries.map(({ key, def, meta }) => (
                            <span
                              key={key}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold ${
                                def === 'imunidade'
                                  ? 'bg-[#843F3A]/20 border-[#843F3A]/70 text-[#E8E1D2]'
                                  : 'bg-[#C4A657]/15 border-[#C4A657]/60 text-[#E3CB80]'
                              }`}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: meta.color }}
                              />
                              <span>{meta.label}</span>
                              <span className="font-mono text-[9.5px]">
                                {def === 'imunidade' ? '(Imune · 0)' : '(Resist. · ½)'}
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Prévia de Habilidades, Ações, Lendárias e Magias */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="bg-[#181510] border border-[#373126] rounded-xl p-3 space-y-1.5">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#E3CB80] flex items-center gap-1.5">
                          <Swords className="w-3.5 h-3.5" />
                          <span>
                            Traços ({previewStats.traits.length}) &amp; Ações (
                            {previewStats.actions.length + previewStats.legendaries.length})
                          </span>
                        </div>
                        <div className="space-y-1 max-h-32 overflow-y-auto rp-scroll pr-1 text-[11px] text-[#E8E1D2]/90">
                          {[
                            ...previewStats.traits,
                            ...previewStats.actions,
                            ...previewStats.legendaries,
                          ]
                            .slice(0, 12)
                            .map((entry, idx) => (
                              <div key={idx} className="truncate">
                                <strong className="text-[#E3CB80]">
                                  {stripFiveEToolsTags(entry.name || 'Habilidade')}:
                                </strong>{' '}
                                <span className="text-[#989080]">
                                  {extractEntriesText(entry.entries).slice(0, 80)}
                                </span>
                              </div>
                            ))}
                          {previewStats.traits.length +
                            previewStats.actions.length +
                            previewStats.legendaries.length ===
                            0 && (
                            <span className="text-[#989080]">Nenhuma ação especial listada.</span>
                          )}
                        </div>
                      </div>

                      <div className="bg-[#181510] border border-[#373126] rounded-xl p-3 space-y-1.5">
                        <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#E3CB80] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Magias ({previewStats.spells.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto rp-scroll pr-1">
                          {previewStats.spells.length > 0 ? (
                            previewStats.spells.map((sp) => (
                              <span
                                key={sp.id}
                                className="px-2 py-0.5 rounded bg-[#2C281F] border border-[#373126] text-[10.5px] text-[#E8E1D2]"
                              >
                                <span className="font-mono text-[#E3CB80] mr-1">
                                  {sp.nivel === 0 ? 'Trq' : `N${sp.nivel}`}
                                </span>
                                {sp.nome}
                              </span>
                            ))
                          ) : (
                            <span className="text-[11px] text-[#989080]">
                              Esta criatura não possui magias.
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Opções de Importação */}
                    <div className="bg-[#181510] border border-[#C4A657]/40 rounded-xl p-3.5 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <label className="block space-y-1">
                          <span className="text-[10px] font-bold uppercase text-[#989080]">
                            Nome na Nota e no Token
                          </span>
                          <input
                            type="text"
                            data-testid="bestiary-import-title-input"
                            value={customTitle}
                            onChange={(e) => setCustomTitle(e.target.value)}
                            className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#E8E1D2] focus:outline-none"
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="text-[10px] font-bold uppercase text-[#989080]">
                            Salvar na Pasta
                          </span>
                          <select
                            aria-label="Pasta de destino da nota importada"
                            value={targetFolderId}
                            onChange={(e) => setTargetFolderId(e.target.value)}
                            className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2.5 py-1.5 text-xs text-[#E8E1D2] focus:outline-none"
                          >
                            <option value="__bestiario__">📁 Bestiário (auto-criar se precisar)</option>
                            {folders.map((f) => (
                              <option key={f.id} value={f.id}>
                                📁 {f.nome}
                              </option>
                            ))}
                            <option value="__none__">Sem Pasta</option>
                          </select>
                        </label>
                      </div>

                      <div className="flex items-start gap-2 rounded-lg bg-[#100F0D] border border-[#373126] px-2.5 py-2 text-[11px] text-[#989080] leading-relaxed">
                        <MapPin className="w-3.5 h-3.5 text-[#E3CB80] shrink-0 mt-0.5" />
                        <span>
                          A ficha completa (status, habilidades, magias e arte do token{' '}
                          <span className="font-mono text-[#E3CB80]">
                            {previewStats.size.squares}×{previewStats.size.squares}
                          </span>
                          ) será salva em <strong className="text-[#E8E1D2]">Notas</strong> sem adicionar ao mapa ainda. Quando quiser usá-lo, clique em{' '}
                          <strong className="text-[#E3CB80]">Colocar no Grid</strong> (PV e CA ficam ocultos para os jogadores).
                        </span>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>

              {/* Rodapé fixo de confirmação */}
              <div className="px-5 py-3 bg-[#181510] border-t border-[#373126] flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-3.5 py-1.5 rounded-xl bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-xs font-semibold text-[#E8E1D2] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  data-testid="bestiary-confirm-import-btn"
                  disabled={loadingDetail || !selectedDetail}
                  onClick={handleConfirmClick}
                  className="px-4 py-1.5 rounded-xl bg-[#C4A657] hover:bg-[#E3CB80] disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold text-[#100F0D] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {loadingDetail ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <Download className="w-3.5 h-3.5" />
                  <span>Confirmar Importação</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
