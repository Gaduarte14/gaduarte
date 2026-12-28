import React, { useState } from 'react';
import {
  Dices,
  Swords,
  Music,
  EyeOff,
  Send,
  Play,
  Square,
  SkipForward,
  FolderPlus,
  Folder,
  Volume2,
  Repeat,
  Trash2,
  Plus,
  Sparkles,
  Shield,
  Heart,
  FileText,
  Radio,
  AlertCircle,
  Edit3,
  Check,
  Crosshair,
  BookOpen,
} from 'lucide-react';
import type {
  CharacterSheet,
  CombatLogEntry,
  InitiativeState,
  MapToken,
  MusicFolder,
  MusicTrack,
} from '../types/vtt.ts';
import {
  calculateInitiativeModifier,
  extractYouTubeId,
  formatModifier,
  interpolateSheetVariables,
} from '../utils/dndRules.ts';
import { rollInput, type ParsedRollGroup, type RollMode } from '../utils/engine.ts';
import type { DamageHistoryEntry } from '../utils/dano.ts';
import { buildPrivateOwnerKey } from '../utils/questPortalNotesEngine.ts';
import { getVisibleSheetsForTabletopPlayer } from '../utils/roomAccessEngine.ts';
import { QuestPortalNotesModule } from './QuestPortalNotesModule.tsx';

interface RightQuestPortalSidebarProps {
  activeTab: 'chat' | 'iniciativa' | 'musica' | 'fichas' | 'notas';
  onChangeTab: (tab: 'chat' | 'iniciativa' | 'musica' | 'fichas' | 'notas') => void;
  sessionId?: string;
  userName?: string;
  logs: CombatLogEntry[];
  damageHistory: DamageHistoryEntry[];
  sheets: CharacterSheet[];
  activeSheetId: string;
  onSelectActiveSheet: (sheetId: string) => void;
  onOpenFullSheet: (sheetId: string) => void;
  onRenameSheet: (sheetId: string, newName: string) => void;
  onDeleteSheet: (sheetId: string) => void;
  userRole: 'mestre' | 'jogador';
  onPushRoll: (
    rolls: ParsedRollGroup[],
    privadoMestre: boolean,
    rawInput: string
  ) => void;
  onExecuteDamageLine: (rawLine: string, privadoMestre: boolean) => void;
  iniciativa: InitiativeState;
  tokensOnMap: MapToken[];
  onRollTableInitiativeAllTokens: () => void;
  onNextTurn: () => void;
  onFocusTokenOnMap: (tokenId?: string, fichaId?: string) => void;
  onResetInitiative: () => void;
  onUpdateParticipantInitiative: (participantId: string, newTotal: number) => void;
  musicFolders: MusicFolder[];
  musicTracks: MusicTrack[];
  onCreateMusicFolder: (nome: string) => void;
  onAddMusicTrack: (track: Omit<MusicTrack, 'id'>) => void;
  onToggleTrackPlay: (trackId: string) => void;
  onChangeTrackVolume: (trackId: string, volume: number) => void;
  onToggleTrackLoop: (trackId: string) => void;
  onDeleteTrack: (trackId: string) => void;
  onCloseSidebar: () => void;
}

const QUICK_DICE = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd%'] as const;

/**
 * Converte texto de detalhe do Rollem (ex.: "[~3~, 6, 6, 4] + 5") trocando ~valor~ por texto riscado <s>,
 * escapando qualquer conteúdo seguro via nós React (nunca usa dangerouslySetInnerHTML).
 */
function renderRollemDetailWithStrikethrough(detail: string): React.ReactNode {
  const parts = detail.split(/(~[^~]+~)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('~') && part.endsWith('~') && part.length > 2) {
      const inner = part.slice(1, -1);
      return (
        <s key={idx} className="text-[#843F3A] line-through decoration-[#843F3A] px-0.5">
          {inner}
        </s>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const RightQuestPortalSidebar: React.FC<RightQuestPortalSidebarProps> = ({
  activeTab,
  onChangeTab,
  sessionId = 'local-session',
  userName = 'Jogador',
  logs,
  damageHistory,
  sheets,
  activeSheetId,
  onSelectActiveSheet,
  onOpenFullSheet,
  onRenameSheet,
  onDeleteSheet,
  userRole,
  onPushRoll,
  onExecuteDamageLine,
  iniciativa,
  tokensOnMap,
  onRollTableInitiativeAllTokens,
  onNextTurn,
  onFocusTokenOnMap,
  onResetInitiative,
  onUpdateParticipantInitiative,
  musicFolders,
  musicTracks,
  onCreateMusicFolder,
  onAddMusicTrack,
  onToggleTrackPlay,
  onChangeTrackVolume,
  onToggleTrackLoop,
  onDeleteTrack,
  onCloseSidebar,
}) => {
  // Rollem Dice Chat States (Section 5 & 6)
  const [diceInput, setDiceInput] = useState('');
  const [diceMode, setDiceMode] = useState<RollMode>(null);
  const [rollError, setRollError] = useState<string>('');
  const [rollPrivateGM, setRollPrivateGM] = useState(false);
  const [filterLogType, setFilterLogType] = useState<'todos' | 'combate' | 'privado'>('todos');

  // Damage / Healing / VDT Bar States (dano.ts)
  const [damageInput, setDamageInput] = useState('');
  const [damageError, setDamageError] = useState('');

  // Inline sheet rename state in Fichas tab
  const [renamingSheetId, setRenamingSheetId] = useState<string | null>(null);
  const [renameSheetText, setRenameSheetText] = useState('');

  // Music Player States
  const [selectedMusicFolderId, setSelectedMusicFolderId] = useState<string | null>(null);
  const [newMusicFolderName, setNewMusicFolderName] = useState('');
  const [newTrackTitle, setNewTrackTitle] = useState('');
  const [newTrackUrl, setNewTrackUrl] = useState('');
  const [newTrackType, setNewTrackType] = useState<'musica' | 'ambiente' | 'efeito'>('musica');
  const [musicError, setMusicError] = useState('');

  const visibleSheets = getVisibleSheetsForTabletopPlayer(
    sheets,
    userRole,
    activeSheetId,
    sessionId
  );
  const activeSheet =
    visibleSheets.find((s) => s.id === activeSheetId) ||
    visibleSheets[0] ||
    sheets.find((s) => s.id === activeSheetId) ||
    sheets[0];

  // Toggle Advantage / Disadvantage: NEVER rolls when clicked, only arms/disarms mode!
  const handleToggleMode = (targetMode: 'adv' | 'dis') => {
    setDiceMode((prev) => (prev === targetMode ? null : targetMode));
  };

  // Execute roll via pure engine.ts rollInput(text, mode)
  const executeRollText = (rawText: string) => {
    try {
      const textWithVars =
        rawText.includes('{') && activeSheet
          ? interpolateSheetVariables(rawText, activeSheet)
          : rawText;

      const parsedRolls = rollInput(textWithVars, diceMode);
      setRollError('');
      onPushRoll(parsedRolls, rollPrivateGM, rawText);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'fórmula inválida';
      setRollError(`Não entendi: ${msg}`);
      return false;
    }
  };

  const handleDiceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = executeRollText(diceInput);
    if (ok) {
      setDiceInput('');
    }
  };

  // Execute Damage / Heal (`cu`) / Temporary HP (`vdt`) / Resistance (`R`) line via dano.ts
  const handleDamageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      onExecuteDamageLine(damageInput, rollPrivateGM);
      setDamageError('');
      setDamageInput('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'erro ao aplicar efeito';
      setDamageError(msg);
    }
  };

  // Quick dice buttons (d4, d6, d8, d10, d12, d20, d%) roll immediately on click using current diceMode
  const handleQuickDieClick = (dieToken: string) => {
    executeRollText(dieToken);
  };

  const handleAddTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const ytId = extractYouTubeId(newTrackUrl);
    if (!newTrackTitle.trim() || !ytId) {
      setMusicError(
        'Informe um título e um link válido do YouTube (ex: youtube.com/watch?v=... ou youtu.be/...).'
      );
      return;
    }
    setMusicError('');
    onAddMusicTrack({
      titulo: newTrackTitle.trim(),
      pastaId: selectedMusicFolderId,
      youtubeUrl: newTrackUrl.trim(),
      youtubeId: ytId,
      tipoSom: newTrackType,
      tocando: true,
      volume: 65,
      loop: true,
    });
    setNewTrackTitle('');
    setNewTrackUrl('');
  };

  // Filter & show last 40 rolls ordered by ts
  const visibleLogs = logs
    .filter((log) => {
      if (log.privadoMestre && userRole !== 'mestre') return false;
      if (filterLogType === 'privado') return log.privadoMestre;
      if (filterLogType === 'combate') {
        return [
          'ataque',
          'salvaguarda',
          'iniciativa',
          'magia',
          'dano',
          'cura',
          'macro',
        ].includes(log.tipoAcao);
      }
      return true;
    })
    .slice(0, 40);

  const currentlyPlayingTracks = musicTracks.filter((t) => t.tocando);
  const filteredTracks = musicTracks.filter((t) =>
    selectedMusicFolderId ? t.pastaId === selectedMusicFolderId : true
  );

  return (
    <aside
      className="fixed top-3 right-3 bottom-[60px] w-[392px] max-w-[92vw] z-30 bg-[#211E18]/96 backdrop-blur-md border border-[#373126] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#E8E1D2]"
      aria-label="Painel Lateral RollPortal"
    >
      {/* Top Segmented Navigation */}
      <div className="flex items-center justify-between px-2 py-2 bg-[#2C281F] border-b border-[#373126] gap-1.5">
        <div
          className={`grid ${
            userRole === 'mestre' ? 'grid-cols-5' : 'grid-cols-4'
          } gap-1 bg-[#100F0D] p-1 rounded-xl border border-[#373126] flex-1 min-w-0`}
        >
          <button
            type="button"
            onClick={() => onChangeTab('chat')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'chat'
                ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                : 'text-[#989080] hover:text-[#E8E1D2]'
            }`}
          >
            <Dices className="w-3 h-3 shrink-0" />
            <span>Dados</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('iniciativa')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'iniciativa'
                ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                : 'text-[#989080] hover:text-[#E8E1D2]'
            }`}
          >
            <Swords className="w-3 h-3 shrink-0" />
            <span>Iniciativa</span>
          </button>
          {userRole === 'mestre' && (
            <button
              type="button"
              data-testid="sidebar-tab-musica"
              onClick={() => onChangeTab('musica')}
              className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'musica'
                  ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                  : 'text-[#989080] hover:text-[#E8E1D2]'
              }`}
            >
              <Music className="w-3 h-3 shrink-0" />
              <span>Música</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeTab('fichas')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'fichas'
                ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                : 'text-[#989080] hover:text-[#E8E1D2]'
            }`}
          >
            <FileText className="w-3 h-3 shrink-0" />
            <span>Fichas</span>
          </button>
          <button
            type="button"
            data-testid="sidebar-tab-notas"
            onClick={() => onChangeTab('notas')}
            className={`py-1.5 px-1 rounded-lg text-[10.5px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'notas'
                ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                : 'text-[#989080] hover:text-[#E8E1D2]'
            }`}
            title="Minhas Notas & Pastas Particulares (Visível apenas para você)"
          >
            <BookOpen className="w-3 h-3 shrink-0" />
            <span>Notas</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onCloseSidebar}
          aria-label="Alternar painel lateral RollPortal"
          className="px-2 py-1.5 text-xs text-[#989080] hover:text-[#E3CB80] rounded-lg hover:bg-[#211E18] border border-transparent hover:border-[#373126] cursor-pointer shrink-0 transition-colors"
          title="Recolher Painel Lateral"
        >
          ✕
        </button>
      </div>

      {/* Active Character Quick Bar */}
      {activeSheet && (
        <div className="px-3 py-2 bg-[#211E18] border-b border-[#373126] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] text-[#989080] shrink-0">Rolando como:</span>
            {userRole === 'mestre' ? (
              <select
                aria-label="Selecionar Personagem Ativo para Rolagem"
                value={activeSheet.id}
                onChange={(e) => onSelectActiveSheet(e.target.value)}
                className="bg-[#100F0D] border border-[#373126] rounded-lg px-2 py-1 text-xs font-semibold text-[#E8E1D2] focus:outline-none focus:border-[#C4A657] truncate max-w-[140px]"
              >
                {sheets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nomePersonagem}
                  </option>
                ))}
              </select>
            ) : (
              <span
                data-testid="sidebar-locked-character-name"
                className="bg-[#100F0D] border border-[#547C55]/60 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#E8E1D2] truncate"
                title="Personagem selecionado em Fichas de Personagens Salvas"
              >
                {activeSheet.nomePersonagem}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenFullSheet(activeSheet.id)}
            className="px-2.5 py-1 rounded-lg bg-[#C4A657]/20 hover:bg-[#C4A657] text-[#E3CB80] hover:text-[#100F0D] border border-[#C4A657]/50 text-xs font-bold transition-colors shrink-0 cursor-pointer"
          >
            Abrir Ficha 5e
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: ROLLEM DICE CHAT & DAMAGE / HEAL / VDT ENGINE                  */}
      {/* ===================================================================== */}
      {activeTab === 'chat' && (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Log Filter Bar */}
          <div className="px-3 py-1.5 bg-[#100F0D]/70 border-b border-[#373126] flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setFilterLogType('todos')}
                className={`px-2 py-0.5 rounded font-medium cursor-pointer transition-colors ${
                  filterLogType === 'todos'
                    ? 'bg-[#2C281F] text-[#E3CB80] border border-[#373126]'
                    : 'text-[#989080] hover:text-[#E8E1D2]'
                }`}
              >
                Todos ({visibleLogs.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterLogType('combate')}
                className={`px-2 py-0.5 rounded font-medium cursor-pointer transition-colors ${
                  filterLogType === 'combate'
                    ? 'bg-[#2C281F] text-[#E3CB80] border border-[#373126]'
                    : 'text-[#989080] hover:text-[#E8E1D2]'
                }`}
              >
                Combate
              </button>
              {userRole === 'mestre' && (
                <button
                  type="button"
                  onClick={() => setFilterLogType('privado')}
                  className={`px-2 py-0.5 rounded font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                    filterLogType === 'privado'
                      ? 'bg-[#C4A657]/25 text-[#E3CB80] border border-[#C4A657]/50'
                      : 'text-[#C4A657]/80 hover:text-[#E3CB80]'
                  }`}
                >
                  <EyeOff className="w-3 h-3" /> Ocultos (GM)
                </button>
              )}
            </div>
            <span className="text-[#989080] font-mono text-[10px]">Rollem + Dano</span>
          </div>

          {/* Scrollable Rollem Log List (Last 40 Rolls) */}
          <div
            className="flex-1 overflow-y-auto p-3 space-y-2.5"
            role="log"
            aria-label="Histórico de Rolagens Rollem"
          >
            {visibleLogs.map((entry) => {
              const displayName = entry.name || entry.personagemNome || entry.autorNome;
              const displayColor = entry.color || entry.autorCor || '#C4A657';
              const timeStr = new Date(entry.ts || entry.timestamp).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });

              const rollGroups: ParsedRollGroup[] =
                entry.rolls && entry.rolls.length > 0
                  ? entry.rolls
                  : [
                      {
                        label: entry.titulo || '',
                        formula: entry.formulaResolvida || entry.formulaOriginal,
                        results: [
                          {
                            t: entry.resultadoFinal,
                            d:
                              entry.dadosIndividuais.length > 0
                                ? `[${entry.dadosIndividuais
                                    .map((d) => (d.descartado ? `~${d.valor}~` : String(d.valor)))
                                    .join(', ')}]${
                                    entry.modificadorTotal !== 0
                                      ? entry.modificadorTotal > 0
                                        ? ` + ${entry.modificadorTotal}`
                                        : ` - ${Math.abs(entry.modificadorTotal)}`
                                      : ''
                                  }`
                                : String(entry.resultadoFinal),
                          },
                        ],
                      },
                    ];

              return (
                <div
                  key={entry.id}
                  className={`rounded-xl p-3 border transition-all ${
                    entry.privadoMestre
                      ? 'bg-[#C4A657]/12 border-[#C4A657]/50'
                      : 'bg-[#2C281F] border-[#373126]'
                  }`}
                >
                  {/* Header: Player colored dot + Name + Time + Private GM badge */}
                  <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: displayColor }}
                      />
                      <span className="font-bold text-[#E8E1D2] truncate">{displayName}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {entry.privadoMestre && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#C4A657]/20 text-[#E3CB80] text-[10px] font-semibold">
                          <EyeOff className="w-2.5 h-2.5" /> GM Privado
                        </span>
                      )}
                      <span className="text-[10px] text-[#989080] font-mono">{timeStr}</span>
                    </div>
                  </div>

                  {/* Each Roll Group from rollInput */}
                  <div className="space-y-2">
                    {rollGroups.map((group, gIdx) => (
                      <div
                        key={gIdx}
                        className="bg-[#100F0D]/90 rounded-lg p-2.5 border border-[#373126]"
                      >
                        {group.label && (
                          <div className="text-xs font-bold text-[#E3CB80] mb-1">
                            {group.label}
                          </div>
                        )}

                        <div className="space-y-1">
                          {group.results.map((res, rIdx) => (
                            <div
                              key={rIdx}
                              className="flex items-baseline justify-between gap-2 font-mono"
                            >
                              <div className="flex items-baseline gap-2 min-w-0 flex-wrap">
                                <span className="text-lg font-extrabold text-[#E8E1D2] tabular-nums">
                                  {res.t}
                                </span>
                                <span className="text-xs text-[#989080] break-all">
                                  <span className="font-sans text-[#989080]/70 mr-1" aria-hidden="true">
                                    ←
                                  </span>
                                  {renderRollemDetailWithStrikethrough(res.d)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="mt-1 text-[10px] font-mono text-[#989080]">
                          {group.formula}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Extra Details or Damage Breakdown */}
                  {entry.detalhesTexto && (
                    <div className="mt-1.5 text-[11px] font-mono text-[#E8E1D2] bg-[#547C55]/20 px-2.5 py-1.5 rounded-lg border border-[#547C55]/50">
                      {entry.detalhesTexto}
                    </div>
                  )}

                  {entry.danoExtra && (
                    <div className="mt-2 flex items-center justify-between text-xs bg-[#843F3A]/25 px-2.5 py-1.5 rounded-lg border border-[#843F3A]/60 font-mono">
                      <span className="text-[#E8E1D2]">
                        Dano ({entry.danoExtra.tipo}): {entry.danoExtra.formula}{' '}
                        {entry.danoExtra.detalhe || `[${entry.danoExtra.dados.join(', ')}]`}
                      </span>
                      <span className="font-bold text-[#E3CB80] text-sm">
                        {entry.danoExtra.total}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Rollem Controls Dock + Dano/Cura/VDT Automatic Sheet Applier */}
          <div className="p-2.5 bg-[#2C281F] border-t border-[#373126] space-y-2">
            {/* Row 1: Quick Dice (Roll Immediately) */}
            <div className="grid grid-cols-7 gap-1">
              {QUICK_DICE.map((die) => (
                <button
                  key={die}
                  type="button"
                  onClick={() => handleQuickDieClick(die)}
                  title={`Rolar ${die} agora${
                    diceMode === 'adv'
                      ? ' (com Vantagem)'
                      : diceMode === 'dis'
                        ? ' (com Desvantagem)'
                        : ''
                  }`}
                  className="py-1 rounded-lg bg-[#100F0D] hover:bg-[#C4A657] text-[#E8E1D2] hover:text-[#100F0D] text-[11px] font-mono font-bold border border-[#373126] transition-colors cursor-pointer"
                >
                  {die}
                </button>
              ))}
            </div>

            {/* Row 2: Vantagem & Desvantagem Mode Toggles (Arm Only, Do NOT Roll!) + Private GM Toggle */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                aria-pressed={diceMode === 'adv'}
                onClick={() => handleToggleMode('adv')}
                className={`py-1 px-2 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  diceMode === 'adv'
                    ? 'bg-[#547C55] text-[#E8E1D2] border-[#547C55] shadow-md'
                    : 'bg-[#100F0D] text-[#547C55] border-[#373126] hover:border-[#547C55]'
                }`}
              >
                Vantagem
              </button>

              <button
                type="button"
                aria-pressed={diceMode === 'dis'}
                onClick={() => handleToggleMode('dis')}
                className={`py-1 px-2 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                  diceMode === 'dis'
                    ? 'bg-[#843F3A] text-[#E8E1D2] border-[#843F3A] shadow-md'
                    : 'bg-[#100F0D] text-[#843F3A] border-[#373126] hover:border-[#843F3A]'
                }`}
              >
                Desvantagem
              </button>

              <button
                type="button"
                aria-pressed={rollPrivateGM}
                onClick={() => setRollPrivateGM((prev) => !prev)}
                className={`py-1 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                  rollPrivateGM
                    ? 'bg-[#C4A657]/25 border-[#C4A657] text-[#E3CB80]'
                    : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                }`}
                title="Rolagem Oculta (Apenas o Mestre vê)"
              >
                <EyeOff className="w-3 h-3 shrink-0" />
                <span className="truncate">{rollPrivateGM ? 'GM Oculto' : 'Público'}</span>
              </button>
            </div>

            {/* Row 3: Rollem Formula Input + Rolar Button */}
            <form onSubmit={handleDiceSubmit} className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label="Fórmula de Dados Rollem"
                placeholder="Ex: 4#1d20+10 ataque, 4d6dl1, [d20+5 espada]"
                value={diceInput}
                onChange={(e) => {
                  setDiceInput(e.target.value);
                  if (rollError) setRollError('');
                }}
                className="flex-1 bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Rolar</span>
              </button>
            </form>

            {rollError && (
              <div
                role="alert"
                className="flex items-center gap-1.5 text-xs text-[#E8E1D2] bg-[#843F3A]/30 border border-[#843F3A] rounded-lg px-2 py-1 font-medium"
              >
                <AlertCircle className="w-3.5 h-3.5 text-[#843F3A] shrink-0" />
                <span>{rollError}</span>
              </div>
            )}

            {/* Row 4: Sistema de Dano, Cura (cu), Vida Temporária (vdt) e Resistência (R) direto nas Fichas */}
            <form
              onSubmit={handleDamageSubmit}
              className="pt-1.5 border-t border-[#373126] space-y-1"
            >
              <div className="flex items-center justify-between text-[10px] text-[#989080] px-0.5">
                <span className="font-semibold text-[#E8E1D2] flex items-center gap-1">
                  <Heart className="w-3 h-3 text-[#843F3A]" /> Dano / Cura (cu) / VDT / R
                </span>
                <span className="font-mono text-[#989080]">Ex: 1d10+5 elara R</span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label="Comando de Dano, Cura ou Vida Temporária"
                  placeholder="Ex: 1d10+5 elara R, 1d8+4 cu thorin, 2d6 vdt elara"
                  value={damageInput}
                  onChange={(e) => {
                    setDamageInput(e.target.value);
                    if (damageError) setDamageError('');
                  }}
                  className="flex-1 bg-[#100F0D] border border-[#373126] focus:border-[#843F3A] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-xl bg-[#843F3A] hover:bg-[#843F3A]/85 text-[#E8E1D2] text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  Aplicar
                </button>
              </div>
              {damageError && (
                <div
                  role="alert"
                  className="flex items-center gap-1.5 text-xs text-[#E8E1D2] bg-[#843F3A]/30 border border-[#843F3A] rounded-lg px-2 py-1 font-medium"
                >
                  <AlertCircle className="w-3.5 h-3.5 text-[#843F3A] shrink-0" />
                  <span>{damageError}</span>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: INTEGRATED INITIATIVE TRACKER WITH CAMERA FOCUS & LIGHTBULB 💡 */}
      {/* ===================================================================== */}
      {activeTab === 'iniciativa' && (
        <div className="flex-1 flex flex-col overflow-hidden p-3 space-y-3">
          {/* 1-Click Auto-Add & Roll All Table Tokens Button */}
          <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-[#E8E1D2] uppercase tracking-wider">
                  Ordem de Combate ({iniciativa.participantes.length})
                </h3>
                <p className="text-[11px] text-[#989080]">
                  Rodada {iniciativa.rodada} · Foca câmera em todos + 💡 no turno
                </p>
              </div>
              {iniciativa.ativo && (
                <span className="px-2 py-0.5 rounded-full bg-[#547C55]/25 text-[#E8E1D2] border border-[#547C55] text-[10px] font-bold">
                  Em Combate
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onRollTableInitiativeAllTokens}
              className="w-full py-2.5 px-3 rounded-xl bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Adicionar Tokens da Mesa e Rolar {'{iniciativa}'}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onNextTurn}
                disabled={iniciativa.participantes.length === 0}
                className="flex-1 py-1.5 px-3 rounded-lg bg-[#211E18] hover:bg-[#C4A657] disabled:opacity-40 text-xs font-semibold text-[#E8E1D2] hover:text-[#100F0D] border border-[#373126] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" /> Próximo Turno (Focar 💡)
              </button>
              <button
                type="button"
                onClick={onResetInitiative}
                className="py-1.5 px-2.5 rounded-lg bg-[#211E18] hover:bg-[#843F3A] text-[#989080] hover:text-[#E8E1D2] border border-[#373126] text-xs transition-colors cursor-pointer"
                title="Limpar Iniciativa"
              >
                Limpar
              </button>
            </div>
          </div>

          {/* Sorted Participants List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {iniciativa.participantes.length === 0 ? (
              <div className="text-center py-8 px-4 bg-[#100F0D] rounded-xl border border-[#373126] text-xs text-[#989080]">
                Clique no botão acima para puxar todos os tokens de personagens e monstros da mesa
                ({tokensOnMap.filter((t) => t.categoria === 'character').length} tokens no mapa) e
                rolar automaticamente `1d20 + {'{iniciativa}'}` nas fichas!
              </div>
            ) : (
              iniciativa.participantes.map((part, idx) => {
                const isCurrentTurn = iniciativa.ativo && idx === iniciativa.turnoIndice;
                if (part.oculto && userRole !== 'mestre') return null;

                return (
                  <div
                    key={part.id}
                    onClick={() => onFocusTokenOnMap(part.tokenId, part.fichaId)}
                    className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                      isCurrentTurn
                        ? 'bg-[#C4A657]/15 border-[#E3CB80] ring-1 ring-[#C4A657]/50'
                        : 'bg-[#2C281F] border-[#373126] hover:border-[#C4A657]/50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="relative">
                        <img
                          src={part.avatarUrl}
                          alt={part.nome}
                          className="w-10 h-10 rounded-full object-cover bg-[#100F0D] border-2"
                          style={{ borderColor: part.cor }}
                        />
                        {isCurrentTurn && (
                          <span
                            className="absolute -top-1.5 -right-1.5 text-xs leading-none"
                            title="Vez deste personagem na iniciativa"
                          >
                            💡
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-[#E8E1D2] truncate">{part.nome}</span>
                          {isCurrentTurn && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#C4A657] text-[#100F0D] font-bold">
                              💡 Vez Atual
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#989080] font-mono mt-0.5">
                          <span className="flex items-center gap-0.5 text-[#547C55] font-semibold">
                            <Heart className="w-3 h-3" /> {part.pvAtual}/{part.pvMaximo}
                          </span>
                          <span className="flex items-center gap-0.5 text-[#E3CB80]">
                            <Shield className="w-3 h-3" /> CA {part.ca}
                          </span>
                          {part.dadoRolado > 0 && (
                            <span className="text-[#989080]">
                              (d20:{part.dadoRolado}
                              {formatModifier(part.modificadorIniciativa)})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Total Initiative Score Badge (Editable) */}
                    <div
                      className="flex items-center gap-1.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onFocusTokenOnMap(part.tokenId, part.fichaId)}
                        className="p-1.5 rounded-lg bg-[#100F0D] hover:bg-[#373126] text-[#989080] hover:text-[#E3CB80] border border-[#373126] cursor-pointer"
                        title={`Focar câmera no token de ${part.nome}`}
                        aria-label={`Focar em ${part.nome}`}
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex flex-col items-end">
                        <input
                          type="number"
                          aria-label={`Iniciativa de ${part.nome}`}
                          value={part.iniciativaTotal}
                          onChange={(e) =>
                            onUpdateParticipantInitiative(part.id, Number(e.target.value) || 0)
                          }
                          className="w-12 py-1 text-center rounded-lg bg-[#100F0D] border border-[#373126] font-mono font-bold text-sm text-[#E3CB80] focus:outline-none focus:border-[#C4A657]"
                        />
                        <span className="text-[9px] text-[#989080] uppercase font-mono mt-0.5">
                          Iniciativa
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: BACKGROUND MULTI-TRACK YOUTUBE AUDIO MIXER WITH FOLDERS        */}
      {/* ===================================================================== */}
      {activeTab === 'musica' && userRole === 'mestre' && (
        <div className="flex-1 flex flex-col overflow-hidden p-3 space-y-3">
          <div className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio
                className={`w-4 h-4 ${
                  currentlyPlayingTracks.length > 0
                    ? 'text-[#547C55] animate-pulse'
                    : 'text-[#989080]'
                }`}
              />
              <div>
                <div className="text-xs font-bold text-[#E8E1D2]">Motor de Áudio em Segundo Plano</div>
                <div className="text-[10px] text-[#989080]">
                  Áudio oculto (sem vídeo). Continua tocando se fechar a aba ou painel.
                </div>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded bg-[#547C55]/25 text-[#E8E1D2] border border-[#547C55]/50 font-mono text-[10px] shrink-0">
              {currentlyPlayingTracks.length} ativa(s)
            </span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedMusicFolderId(null)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  selectedMusicFolderId === null
                    ? 'bg-[#C4A657] text-[#100F0D]'
                    : 'bg-[#2C281F] text-[#989080] hover:text-[#E8E1D2] border border-[#373126]'
                }`}
              >
                Todas ({musicTracks.length})
              </button>
              {musicFolders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedMusicFolderId(folder.id)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    selectedMusicFolderId === folder.id
                      ? 'bg-[#C4A657] text-[#100F0D]'
                      : 'bg-[#2C281F] text-[#989080] hover:text-[#E8E1D2] border border-[#373126]'
                  }`}
                >
                  <Folder className={`w-3 h-3 ${selectedMusicFolderId === folder.id ? 'text-[#100F0D]' : 'text-[#C4A657]'}`} />
                  {folder.nome}
                </button>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newMusicFolderName.trim()) return;
                onCreateMusicFolder(newMusicFolderName.trim());
                setNewMusicFolderName('');
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                placeholder="Criar nova pasta de música..."
                value={newMusicFolderName}
                onChange={(e) => setNewMusicFolderName(e.target.value)}
                className="flex-1 bg-[#100F0D] border border-[#373126] rounded-lg px-2.5 py-1.5 text-xs text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none focus:border-[#C4A657]"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-lg bg-[#2C281F] hover:bg-[#C4A657] text-xs font-semibold text-[#E8E1D2] hover:text-[#100F0D] border border-[#373126] flex items-center gap-1 cursor-pointer transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5" /> Nova Pasta
              </button>
            </form>
          </div>

          <form
            onSubmit={handleAddTrackSubmit}
            className="bg-[#2C281F] border border-[#373126] rounded-xl p-2.5 space-y-2"
          >
            <div className="text-[11px] font-bold text-[#E8E1D2]">
              Adicionar Link do YouTube na Pasta
            </div>
            <input
              type="text"
              placeholder="Título da faixa (ex: Chuva na Floresta / Boss Theme)"
              value={newTrackTitle}
              onChange={(e) => setNewTrackTitle(e.target.value)}
              className="w-full bg-[#100F0D] border border-[#373126] rounded-lg px-2.5 py-1.5 text-xs text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none focus:border-[#C4A657]"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Cole o link do YouTube (watch?v=... ou youtu.be/...)"
                value={newTrackUrl}
                onChange={(e) => setNewTrackUrl(e.target.value)}
                className="flex-1 bg-[#100F0D] border border-[#373126] rounded-lg px-2.5 py-1.5 text-xs font-mono text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none focus:border-[#C4A657]"
              />
              <select
                value={newTrackType}
                onChange={(e) =>
                  setNewTrackType(e.target.value as 'musica' | 'ambiente' | 'efeito')
                }
                className="bg-[#100F0D] border border-[#373126] rounded-lg px-2 py-1.5 text-xs text-[#E8E1D2]"
              >
                <option value="musica">Música</option>
                <option value="ambiente">Ambiente</option>
                <option value="efeito">Efeito</option>
              </select>
            </div>
            {musicError && <p className="text-[11px] text-[#E8E1D2] bg-[#843F3A]/30 border border-[#843F3A] rounded px-2 py-1">{musicError}</p>}
            <button
              type="submit"
              className="w-full py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Adicionar Áudio do YouTube
            </button>
          </form>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {filteredTracks.map((track) => (
              <div
                key={track.id}
                className={`rounded-xl p-2.5 border transition-all ${
                  track.tocando
                    ? 'bg-[#C4A657]/12 border-[#C4A657]/60'
                    : 'bg-[#2C281F] border-[#373126]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {track.tocando && (
                        <span className="w-2 h-2 rounded-full bg-[#547C55] animate-ping" />
                      )}
                      <span className="text-xs font-bold text-[#E8E1D2] truncate">{track.titulo}</span>
                    </div>
                    <span className="text-[10px] font-mono uppercase text-[#989080]">
                      Camada: {track.tipoSom} · Áudio em 2º Plano
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleTrackPlay(track.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                        track.tocando
                          ? 'bg-[#547C55] text-[#E8E1D2]'
                          : 'bg-[#100F0D] text-[#E8E1D2] hover:text-[#E3CB80] border border-[#373126]'
                      }`}
                      title={
                        track.tocando ? 'Pausar faixa' : 'Tocar faixa (suporta múltiplas ao mesmo tempo)'
                      }
                    >
                      {track.tocando ? (
                        <>
                          <Square className="w-3 h-3" /> Tocando
                        </>
                      ) : (
                        <>
                          <Play className="w-3 h-3" /> Tocar
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleTrackLoop(track.id)}
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        track.loop
                          ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80]'
                          : 'bg-[#100F0D] border-[#373126] text-[#989080]'
                      }`}
                      title="Repetir em Loop"
                    >
                      <Repeat className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTrack(track.id)}
                      className="p-1.5 rounded-lg text-[#989080] hover:text-[#843F3A] cursor-pointer"
                      title="Remover faixa"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <Volume2 className="w-3.5 h-3.5 text-[#989080] shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={track.volume}
                    onChange={(e) => onChangeTrackVolume(track.id, Number(e.target.value))}
                    className="flex-1 accent-[#C4A657] cursor-pointer"
                  />
                  <span className="text-[10px] font-mono text-[#E8E1D2] w-8 text-right">
                    {track.volume}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SAVED CHARACTER SHEETS, RENAME/DELETE & DAMAGE LOG             */}
      {/* ===================================================================== */}
      {activeTab === 'fichas' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {visibleSheets.map((sheet) => {
            const initMod = calculateInitiativeModifier(sheet);
            const isRenaming = renamingSheetId === sheet.id;
            return (
              <div
                key={sheet.id}
                className="bg-[#2C281F] border border-[#373126] rounded-xl p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <img
                      src={sheet.avatarUrl}
                      alt={sheet.nomePersonagem}
                      className="w-11 h-11 rounded-full object-cover bg-[#100F0D] border-2 shrink-0"
                      style={{ borderColor: sheet.corToken }}
                    />
                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            aria-label="Novo nome do personagem"
                            value={renameSheetText}
                            onChange={(e) => setRenameSheetText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && renameSheetText.trim()) {
                                onRenameSheet(sheet.id, renameSheetText.trim());
                                setRenamingSheetId(null);
                              }
                            }}
                            autoFocus
                            className="w-full bg-[#100F0D] border border-[#C4A657] rounded px-2 py-0.5 text-xs text-[#E8E1D2] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (renameSheetText.trim()) {
                                onRenameSheet(sheet.id, renameSheetText.trim());
                              }
                              setRenamingSheetId(null);
                            }}
                            className="p-1 rounded bg-[#547C55] text-[#E8E1D2] cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-bold text-[#E8E1D2] truncate">
                            {sheet.nomePersonagem}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingSheetId(sheet.id);
                              setRenameSheetText(sheet.nomePersonagem);
                            }}
                            className="p-1 text-[#989080] hover:text-[#E3CB80] cursor-pointer"
                            title="Alterar nome do personagem"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                      <div className="text-xs text-[#989080] truncate">
                        {sheet.raca} · {sheet.classeNivel}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenFullSheet(sheet.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] cursor-pointer transition-colors"
                    >
                      Editar Ficha
                    </button>
                    {userRole === 'mestre' && sheets.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteSheet(sheet.id)}
                        className="p-1.5 rounded-lg bg-[#211E18] hover:bg-[#843F3A] text-[#989080] hover:text-[#E8E1D2] border border-[#373126] cursor-pointer transition-colors"
                        title={`Apagar ficha de ${sheet.nomePersonagem}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-1.5 text-center bg-[#100F0D] p-2 rounded-lg border border-[#373126] text-xs font-mono">
                  <div>
                    <span className="text-[#989080] block text-[10px]">PV</span>
                    <span className="text-[#547C55] font-bold">
                      {sheet.pvAtual}/{sheet.pvMaximo}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#989080] block text-[10px]">PV Temp</span>
                    <span className="text-[#E3CB80] font-bold">+{sheet.pvTemporario || 0}</span>
                  </div>
                  <div>
                    <span className="text-[#989080] block text-[10px]">CA</span>
                    <span className="text-[#E8E1D2] font-bold">{sheet.classeArmadura}</span>
                  </div>
                  <div>
                    <span className="text-[#989080] block text-[10px]">{'{iniciativa}'}</span>
                    <span className="text-[#C4A657] font-bold">{formatModifier(initMod)}</span>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Recent Damage / Healing / VDT Applications History */}
          {damageHistory.length > 0 && (
            <div className="pt-2 border-t border-[#373126] space-y-2">
              <div className="text-xs font-bold text-[#989080] uppercase tracking-wider">
                Últimas Aplicações de Dano / Cura / VDT
              </div>
              {damageHistory.slice(0, 8).map((h) => (
                <div
                  key={h.id}
                  className="bg-[#100F0D] border border-[#373126] rounded-xl p-2.5 text-xs font-mono space-y-1"
                >
                  {h.items.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span className="text-[#E8E1D2] truncate">
                        <strong>{it.targetDisplayName}</strong> ({it.effect.kind.toUpperCase()}){' '}
                        {it.effect.hasR ? '[R]' : ''}
                      </span>
                      <span className="text-[#E3CB80] shrink-0">
                        PV {it.report.antes.pv}→{it.report.depois.pv} · Temp {it.report.antes.temp}→
                        {it.report.depois.temp}
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: ABA SEPARADA DE NOTAS & PASTAS PARTICULARES (SÓ O CRIADOR VÊ)  */}
      {/* ===================================================================== */}
      {activeTab === 'notas' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <QuestPortalNotesModule
            compactSidebarMode
            criadorId={buildPrivateOwnerKey(sessionId, userName)}
            nomeCriador={userName}
            userRole={userRole}
            personagemId={activeSheet?.id || 'default'}
            nomePersonagem={activeSheet?.nomePersonagem || 'Personagem'}
            classePersonagem={activeSheet?.classeNivel || 'Aventureiro'}
            nivelPersonagem={activeSheet?.nivel || 5}
            onRoll={(expressaoResolvida) => {
              executeRollText(expressaoResolvida);
            }}
          />
        </div>
      )}
    </aside>
  );
};
