import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code,
  Columns,
  Dices,
  Edit3,
  FilePlus,
  FileText,
  Folder,
  FolderPlus,
  Heart,
  HelpCircle,
  Link2,
  Lock,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sparkles,
  Swords,
  Table,
  Trash2,
  X,
} from 'lucide-react';
import { getNextBestiaryTokenFallbackUrl } from '../utils/bestiaryClient.ts';
import {
  applyLevelChangeToNoteSheet,
  buildNoteSheetFallbackVars,
  buildPrivateOwnerKey,
  createDefaultNoteSheetData,
  createDefaultQuestPortalFolders,
  createDefaultQuestPortalNotes,
  createPrivateFolder,
  deletePrivateFolderAndUnlinkNotes,
  evaluateAllNoteVariables,
  evaluateInlineFormula,
  filterPrivateFoldersByCreator,
  filterPrivateNotesByCreator,
  formatCalculatedNumber,
  getNoteSheetData,
  movePrivateNoteToFolder,
  parseDiscordMarkdownBlocks,
  resolveDiceExpressionWithVariables,
  updateVariableInNotes,
  type EvaluatedVariable,
  type InlineNode,
  type MarkdownBlock,
  type NoteSheetData,
  type OnQuestPortalRollCallback,
  type QuestPortalFolder,
  type QuestPortalNote,
} from '../utils/questPortalNotesEngine.ts';
import type { MapToken } from '../types/vtt.ts';
import { sanitizeDamageDefenses, type MultiDamageBreakdownResult } from '../utils/damageTargeting.ts';
import type { EffectApplicationReport } from '../utils/dano.ts';
import {
  NoteCombatStrip,
  NoteDamageModal,
  NoteFeaturesTab,
  NoteResistancesModal,
  NoteSpellsInventoryTab,
} from './NoteSheetPanels.tsx';
import {
  BestiaryImporterTab,
  type BestiaryImportConfirmPayload,
} from './BestiaryImporterTab.tsx';
import { convertBestiaryMonsterToNote } from '../utils/fiveEToolsBestiary.ts';

import {
  auth,
  db,
  doc,
  onAuthStateChanged,
  onSnapshot,
  setDoc,
  OperationType,
  handleFirestoreError,
  sanitizeForFirestore,
  type FirebaseUser,
} from '../firebase.ts';

export interface QuestPortalNotesModuleProps {
  /** Identificador único do dono (sessão + usuário) garantindo isolamento estrito por criador */
  criadorId?: string;
  /** Nome de exibição do jogador/mestre dono destas notas particulares */
  nomeCriador?: string;
  /** Papel atual (qualquer um — jogador ou mestre — pode criar pastas e notas particulares) */
  userRole?: 'mestre' | 'jogador';
  /** Identificador legado opcional */
  personagemId?: string;
  /** Nome opcional do personagem para inicializar o template padrão */
  nomePersonagem?: string;
  /** Classe opcional do personagem para inicializar o template padrão */
  classePersonagem?: string;
  /** Nível opcional do personagem para inicializar o template padrão */
  nivelPersonagem?: number;
  /**
   * Callback disparado sempre que o usuário clica em uma rolagem inline (ex: `1d20+ 100`)
   * ou em um botão `[rolar: Rótulo | 1d20 + {mod_des}]`.
   */
  onRoll?: OnQuestPortalRollCallback;
  /** Notas iniciais opcionais */
  initialNotes?: QuestPortalNote[];
  /** Callback opcional notificando alterações nas notas */
  onChangeNotes?: (notes: QuestPortalNote[]) => void;
  /** Se verdadeiro, exibe a lista organizada na aba lateral e abre a nota clicada em tela cheia igual à Ficha */
  compactSidebarMode?: boolean;
  /** Se verdadeiro, exibe botão de fechar no cabeçalho */
  onClose?: () => void;
  /** Tokens atualmente na cena ativa para vinculação bidirecional (PV, CA, Resistências, Condições e Dano com tecla T) */
  tokensOnMap?: MapToken[];
  /** Sessão atual do jogador/mestre para marcar propriedade do token criado/vinculado à nota */
  sessionId?: string;
  /** Sincroniza dados da ficha da nota para o token vinculado no mapa */
  onSyncNoteToToken?: (tokenId: string, patch: Partial<MapToken>) => void;
  /** Cria um novo token no mapa vinculado a esta nota e retorna seu ID */
  onCreateTokenFromNote?: (note: QuestPortalNote, sheetData: NoteSheetData) => string | void;
  /** Registra no chat de combate e dispara alerta de sangue quando dano é aplicado direto na nota */
  onApplyNoteDamageLog?: (params: {
    noteId: string;
    noteTitle: string;
    tokenId?: string | null;
    breakdown: MultiDamageBreakdownResult;
    report: EffectApplicationReport;
    sheetData: NoteSheetData;
  }) => void;
}

// Cache em memória por dono para resposta instantânea a 60fps enquanto o Firestore sincroniza via onSnapshot
const memoryNotesCache = new Map<string, QuestPortalNote[]>();
const memoryFoldersCache = new Map<string, QuestPortalFolder[]>();

/**
 * Atualiza imediatamente o PV/Temp PV de qualquer nota em cache vinculada a um token atingido no mapa
 * (mesmo quando a aba "Notas" está fechada).
 */
export function syncTokenHpIntoMemoryNotesCache(
  tokenId: string,
  notaId: string | undefined,
  pvAtual: number,
  pvTemporario: number
) {
  for (const [ownerKey, list] of memoryNotesCache.entries()) {
    let changed = false;
    const nextList = list.map((n) => {
      if (n.linkedTokenId === tokenId || (notaId && n.id === notaId)) {
        const currentSheet = getNoteSheetData(n);
        if (currentSheet.pvAtual !== pvAtual || currentSheet.pvTemporario !== pvTemporario) {
          changed = true;
          return {
            ...n,
            ficha: {
              ...currentSheet,
              pvAtual,
              pvTemporario,
            },
            atualizadoEm: Date.now(),
          };
        }
      }
      return n;
    });
    if (changed) {
      memoryNotesCache.set(ownerKey, nextList);
    }
  }
}

export const QuestPortalNotesModule: React.FC<QuestPortalNotesModuleProps> = ({
  criadorId,
  nomeCriador = 'Jogador',
  userRole = 'jogador',
  personagemId = 'default-character',
  nomePersonagem = 'Aelar, o Lâmina Sombria',
  classePersonagem = 'Ladino (Assassino)',
  nivelPersonagem = 5,
  onRoll,
  initialNotes,
  onChangeNotes,
  compactSidebarMode = false,
  onClose,
  tokensOnMap = [],
  sessionId,
  onSyncNoteToToken,
  onCreateTokenFromNote,
  onApplyNoteDamageLog,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const isRemoteSnapshotRef = React.useRef<boolean>(false);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
    });
    return () => unsubAuth();
  }, []);

  // Chave estritamente particular do usuário que criou as notas (prioriza UID do Firebase Auth quando logado)
  const effectiveOwnerId = useMemo(
    () =>
      firebaseUser?.uid ||
      criadorId ||
      buildPrivateOwnerKey(personagemId, nomeCriador),
    [firebaseUser?.uid, criadorId, personagemId, nomeCriador]
  );

  // Carrega pastas particulares do criador
  const [folders, setFolders] = useState<QuestPortalFolder[]>(() => {
    const cached = memoryFoldersCache.get(effectiveOwnerId);
    if (cached && cached.length > 0) {
      return filterPrivateFoldersByCreator(cached, effectiveOwnerId);
    }
    return createDefaultQuestPortalFolders(effectiveOwnerId);
  });

  // Carrega notas particulares do criador
  const [notes, setNotes] = useState<QuestPortalNote[]>(() => {
    if (initialNotes && initialNotes.length > 0) {
      return filterPrivateNotesByCreator(initialNotes, effectiveOwnerId);
    }
    const cached = memoryNotesCache.get(effectiveOwnerId);
    if (cached && cached.length > 0) {
      return filterPrivateNotesByCreator(cached, effectiveOwnerId);
    }
    return createDefaultQuestPortalNotes(
      nomePersonagem,
      classePersonagem,
      nivelPersonagem,
      effectiveOwnerId
    );
  });

  // Recarrega quando o criador muda e assina em tempo real no Firestore (onSnapshot)
  useEffect(() => {
    const cachedFolders = memoryFoldersCache.get(effectiveOwnerId);
    if (cachedFolders && cachedFolders.length > 0) {
      setFolders(filterPrivateFoldersByCreator(cachedFolders, effectiveOwnerId));
    } else {
      setFolders(createDefaultQuestPortalFolders(effectiveOwnerId));
    }

    if (initialNotes && initialNotes.length > 0) {
      setNotes(filterPrivateNotesByCreator(initialNotes, effectiveOwnerId));
    } else {
      const cachedNotes = memoryNotesCache.get(effectiveOwnerId);
      if (cachedNotes && cachedNotes.length > 0) {
        setNotes(filterPrivateNotesByCreator(cachedNotes, effectiveOwnerId));
      } else {
        setNotes(
          createDefaultQuestPortalNotes(
            nomePersonagem,
            classePersonagem,
            nivelPersonagem,
            effectiveOwnerId
          )
        );
      }
    }

    if (!firebaseUser) return;

    const noteDocPath = `userNotes/${firebaseUser.uid}`;
    const noteDocRef = doc(db, 'userNotes', firebaseUser.uid);

    const LEGACY_NOTE_FOLDER_IDS = new Set(['pasta-campanha', 'pasta-grimorio']);
    const LEGACY_NOTE_IDS = new Set([
      'nota-diario-campanha',
      'nota-grimorio-magias',
      'qp-note-corvo',
      'qp-note-combate',
    ]);

    const unsub = onSnapshot(
      noteDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        isRemoteSnapshotRef.current = true;
        let legacyCleaned = false;
        let nextFoldersToSave: QuestPortalFolder[] | null = null;
        let nextNotesToSave: QuestPortalNote[] | null = null;

        if (Array.isArray(data.folders)) {
          const rawFolders = data.folders as QuestPortalFolder[];
          const strippedFolders = rawFolders.filter((f) => {
            if (LEGACY_NOTE_FOLDER_IDS.has(f.id)) {
              legacyCleaned = true;
              return false;
            }
            return true;
          });
          const validFolders = filterPrivateFoldersByCreator(
            strippedFolders.length > 0
              ? strippedFolders
              : createDefaultQuestPortalFolders(effectiveOwnerId),
            effectiveOwnerId
          );
          nextFoldersToSave = validFolders;
          memoryFoldersCache.set(effectiveOwnerId, validFolders);
          setFolders(validFolders);
        }
        if (Array.isArray(data.notes) && data.notes.length > 0) {
          const rawNotes = data.notes as QuestPortalNote[];
          const strippedNotes = rawNotes.filter((n) => {
            if (LEGACY_NOTE_IDS.has(n.id)) {
              legacyCleaned = true;
              return false;
            }
            return true;
          });
          const validNotes = filterPrivateNotesByCreator(
            strippedNotes.length > 0
              ? strippedNotes
              : createDefaultQuestPortalNotes(
                  nomePersonagem,
                  classePersonagem,
                  nivelPersonagem,
                  effectiveOwnerId
                ),
            effectiveOwnerId
          );
          if (validNotes.length > 0) {
            nextNotesToSave = validNotes;
            memoryNotesCache.set(effectiveOwnerId, validNotes);
            setNotes(validNotes);
          }
        }
        if (legacyCleaned) {
          setDoc(
            noteDocRef,
            sanitizeForFirestore({
              ownerId: firebaseUser.uid,
              folders: nextFoldersToSave ?? data.folders,
              notes: nextNotesToSave ?? data.notes,
              updatedAt: Date.now(),
            }),
            { merge: true }
          ).catch(() => {});
        }
        window.setTimeout(() => {
          isRemoteSnapshotRef.current = false;
        }, 20);
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, noteDocPath);
      }
    );

    return () => unsub();
  }, [
    effectiveOwnerId,
    firebaseUser,
    nomePersonagem,
    classePersonagem,
    nivelPersonagem,
    initialNotes,
  ]);

  // Persiste pastas e notas particulares no Firestore em tempo real (setDoc)
  useEffect(() => {
    memoryFoldersCache.set(effectiveOwnerId, folders);
    memoryNotesCache.set(effectiveOwnerId, notes);
    onChangeNotes?.(notes);

    if (!firebaseUser || isRemoteSnapshotRef.current) return;

    const timer = window.setTimeout(() => {
      const noteDocPath = `userNotes/${firebaseUser.uid}`;
      const noteDocRef = doc(db, 'userNotes', firebaseUser.uid);
      setDoc(
        noteDocRef,
        sanitizeForFirestore({
          ownerId: firebaseUser.uid,
          folders,
          notes,
          updatedAt: Date.now(),
        }),
        { merge: true }
      ).catch((err) => {
        handleFirestoreError(err, OperationType.WRITE, noteDocPath);
      });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [folders, notes, effectiveOwnerId, firebaseUser, onChangeNotes]);

  // Garante que apenas pastas e notas cujo criadorId pertence ao usuário atual sejam exibidas
  const privateFolders = useMemo(
    () => filterPrivateFoldersByCreator(folders, effectiveOwnerId),
    [folders, effectiveOwnerId]
  );

  const privateNotes = useMemo(
    () => filterPrivateNotesByCreator(notes, effectiveOwnerId),
    [notes, effectiveOwnerId]
  );

  // Filtro de pasta ativa na lista: 'todas' | 'sem-pasta' | folder.id
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>('todas');
  // ID da nota aberta na tela grande (igual à Ficha). Em modo standalone (não-sidebar), já inicia aberta.
  const [openedNoteModalId, setOpenedNoteModalId] = useState<string | null>(() =>
    compactSidebarMode ? null : privateNotes[0]?.id || null
  );

  const [notesSidebarView, setNotesSidebarView] = useState<'minhas' | 'bestiario'>('minhas');
  const [mode, setMode] = useState<'ler' | 'editar'>('ler');
  const [noteSheetTab, setNoteSheetTab] = useState<'combate' | 'habilidades' | 'magias'>('combate');
  const [showCombatStrip, setShowCombatStrip] = useState<boolean>(true);
  const [isResistancesModalOpen, setIsResistancesModalOpen] = useState<boolean>(false);
  const [isDamageModalOpen, setIsDamageModalOpen] = useState<boolean>(false);
  const [splitPreviewInEdit, setSplitPreviewInEdit] = useState<boolean>(true);
  const [showSyntaxHelp, setShowSyntaxHelp] = useState<boolean>(false);
  const [showVariablesPanel, setShowVariablesPanel] = useState<boolean>(false);

  // Estados para criar nova Nota com nome escolhido pelo usuário
  const [isCreatingNote, setIsCreatingNote] = useState<boolean>(false);
  const [newNoteTitle, setNewNoteTitle] = useState<string>('');
  const [newNoteFolderId, setNewNoteFolderId] = useState<string>('');

  // Estados para criar e renomear pastas
  const [isCreatingFolder, setIsCreatingFolder] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState<string>('');

  // Estado para renomear nota na lista
  const [renamingNoteId, setRenamingNoteId] = useState<string | null>(null);
  const [renameTitleInput, setRenameTitleInput] = useState<string>('');

  // Estado para edição rápida de variável clicando no badge no modo "Ler / Jogar"
  const [editingVarKey, setEditingVarKey] = useState<string | null>(null);
  const [editingVarInput, setEditingVarInput] = useState<string>('');

  // Feedback visual instantâneo da última rolagem/cálculo acionado
  const [lastActionFeedback, setLastActionFeedback] = useState<{
    tipo: 'rolagem' | 'calculo' | 'erro';
    rotulo: string;
    expressaoOriginal: string;
    expressaoResolvida: string;
    timestamp: number;
  } | null>(null);

  // Sempre que trocar de criador/usuário, fecha o modal anterior e reseta o filtro para 'todas'
  useEffect(() => {
    setSelectedFolderFilter('todas');
    if (compactSidebarMode) {
      setOpenedNoteModalId(null);
    }
  }, [effectiveOwnerId, compactSidebarMode]);

  // Sincronização bidirecional: se um token vinculado à nota levou dano no mapa (ex.: tecla T),
  // reflete automaticamente o PV atual/temporário de volta na ficha da nota!
  useEffect(() => {
    if (!tokensOnMap || tokensOnMap.length === 0) return;
    setNotes((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        const linkedToken = tokensOnMap.find(
          (t) => (n.linkedTokenId && t.id === n.linkedTokenId) || t.notaId === n.id
        );
        if (!linkedToken) return n;
        const currentSheet = getNoteSheetData(n);
        const tokenPv =
          typeof linkedToken.pvAtual === 'number' ? linkedToken.pvAtual : currentSheet.pvAtual;
        const tokenTemp =
          typeof linkedToken.pvTemporario === 'number'
            ? linkedToken.pvTemporario
            : currentSheet.pvTemporario;
        const needsLinkId = n.linkedTokenId !== linkedToken.id;
        if (
          tokenPv !== currentSheet.pvAtual ||
          tokenTemp !== currentSheet.pvTemporario ||
          needsLinkId
        ) {
          changed = true;
          return {
            ...n,
            linkedTokenId: linkedToken.id,
            ficha: {
              ...currentSheet,
              pvAtual: tokenPv,
              pvTemporario: tokenTemp,
            },
            atualizadoEm: Date.now(),
          };
        }
        return n;
      });
      return changed ? next : prev;
    });
  }, [tokensOnMap]);

  // Se o filtro apontar para uma pasta que não pertence a este usuário, cai para 'todas'
  const effectiveFolderFilter = useMemo(() => {
    if (selectedFolderFilter === 'todas' || selectedFolderFilter === 'sem-pasta') {
      return selectedFolderFilter;
    }
    const exists = privateFolders.some((f) => f.id === selectedFolderFilter);
    return exists ? selectedFolderFilter : 'todas';
  }, [selectedFolderFilter, privateFolders]);

  // Notas visíveis conforme a pasta selecionada
  const visibleNotesInFolder = useMemo(() => {
    if (effectiveFolderFilter === 'todas') return privateNotes;
    if (effectiveFolderFilter === 'sem-pasta') {
      return privateNotes.filter((n) => !n.pastaId);
    }
    return privateNotes.filter((n) => n.pastaId === effectiveFolderFilter);
  }, [privateNotes, effectiveFolderFilter]);

  const activeNote = useMemo(() => {
    if (openedNoteModalId) {
      const found = privateNotes.find((n) => n.id === openedNoteModalId);
      if (found) return found;
    }
    return visibleNotesInFolder[0] || privateNotes[0];
  }, [openedNoteModalId, visibleNotesInFolder, privateNotes]);

  const activeNoteSheet = useMemo(() => getNoteSheetData(activeNote), [activeNote]);

  const activeNoteSheetFallbackVars = useMemo(
    () => buildNoteSheetFallbackVars(activeNoteSheet),
    [activeNoteSheet]
  );

  // Avalia reativamente as variáveis priorizando sempre as definições da nota aberta (activeNote por último)
  // (incluindo fallback automático para {lvl}, {prof}, {ca}, {pv}, {pv_max}, {pv_temp}, {iniciativa})
  const orderedNotesForEval = useMemo(() => {
    if (!activeNote) return privateNotes;
    return [...privateNotes.filter((n) => n.id !== activeNote.id), activeNote];
  }, [privateNotes, activeNote]);

  const evaluatedVariables = useMemo(
    () => evaluateAllNoteVariables(orderedNotesForEval, activeNoteSheetFallbackVars),
    [orderedNotesForEval, activeNoteSheetFallbackVars]
  );

  const variablesList = useMemo(
    () => Array.from(evaluatedVariables.values()),
    [evaluatedVariables]
  );

  const errorVariables = useMemo(
    () => variablesList.filter((v) => v.erro || v.ciclo),
    [variablesList]
  );

  // Faz o parse dos blocos Markdown da nota ativa
  const parsedBlocks = useMemo(
    () => (activeNote ? parseDiscordMarkdownBlocks(activeNote.conteudo) : []),
    [activeNote]
  );

  // Atualiza dados de ficha da nota ativa e sincroniza imediatamente com o token vinculado (se houver)
  const handleUpdateActiveNoteSheet = (updater: (prev: NoteSheetData) => NoteSheetData) => {
    if (!activeNote) return;
    const current = getNoteSheetData(activeNote);
    const updatedSheet = updater(current);
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== activeNote.id) return n;
        let nextNote: QuestPortalNote = {
          ...n,
          ficha: updatedSheet,
          criadorId: effectiveOwnerId,
          atualizadoEm: Date.now(),
        };
        if (updatedSheet.nivel !== current.nivel) {
          nextNote = updateVariableInNotes([nextNote], 'nivel', String(updatedSheet.nivel))[0];
          nextNote = updateVariableInNotes(
            [nextNote],
            'prof',
            String(updatedSheet.bonusProficiencia)
          )[0];
        }
        return nextNote;
      })
    );
    if (activeNote.linkedTokenId && onSyncNoteToToken) {
      onSyncNoteToToken(activeNote.linkedTokenId, {
        nome: activeNote.titulo,
        notaId: activeNote.id,
        notaOwnerSessionId: sessionId || effectiveOwnerId,
        pvAtual: updatedSheet.pvAtual,
        pvMaximo: updatedSheet.pvMaximo,
        pvTemporario: updatedSheet.pvTemporario,
        ca: updatedSheet.classeArmadura,
        condicoes: updatedSheet.condicoes,
        resistenciasDano: sanitizeDamageDefenses(updatedSheet.resistenciasDano),
      });
    }
  };

  // Vincula/desvincula a nota ativa a um token existente no mapa
  const handleLinkActiveNoteToToken = (tokenId: string) => {
    if (!activeNote) return;
    const previousTokenId = activeNote.linkedTokenId;
    const nextTokenId = tokenId || null;
    const currentSheet = getNoteSheetData(activeNote);

    if (previousTokenId && previousTokenId !== nextTokenId && onSyncNoteToToken) {
      onSyncNoteToToken(previousTokenId, {
        notaId: undefined,
        notaOwnerSessionId: undefined,
      });
    }

    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id
          ? {
              ...n,
              linkedTokenId: nextTokenId,
              ficha: currentSheet,
              atualizadoEm: Date.now(),
            }
          : n
      )
    );

    if (nextTokenId && onSyncNoteToToken) {
      onSyncNoteToToken(nextTokenId, {
        notaId: activeNote.id,
        notaOwnerSessionId: sessionId || effectiveOwnerId,
        pvAtual: currentSheet.pvAtual,
        pvMaximo: currentSheet.pvMaximo,
        pvTemporario: currentSheet.pvTemporario,
        ca: currentSheet.classeArmadura,
        condicoes: currentSheet.condicoes,
        resistenciasDano: sanitizeDamageDefenses(currentSheet.resistenciasDano),
      });
    }
  };

  // Coloca um token no grid vinculado a uma nota específica (usado tanto no card da sidebar quanto no cabeçalho da nota)
  const handlePlaceNoteOnGrid = (targetNote: QuestPortalNote) => {
    if (!onCreateTokenFromNote) return;
    const currentSheet = getNoteSheetData(targetNote);
    const createdTokenId = onCreateTokenFromNote(targetNote, currentSheet);
    if (createdTokenId) {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === targetNote.id
            ? {
                ...n,
                linkedTokenId: createdTokenId,
                ficha: currentSheet,
                atualizadoEm: Date.now(),
              }
            : n
        )
      );
      setLastActionFeedback({
        tipo: 'calculo',
        rotulo: 'Token Colocado no Grid',
        expressaoOriginal: targetNote.titulo,
        expressaoResolvida: `Token adicionado ao mapa (PV ${currentSheet.pvAtual}/${currentSheet.pvMaximo} · CA ${currentSheet.classeArmadura} ocultos para jogadores)`,
        timestamp: Date.now(),
      });
    }
  };

  // Cria um novo token no mapa já vinculado à nota atualmente aberta
  const handleCreateLinkedToken = () => {
    if (!activeNote) return;
    handlePlaceNoteOnGrid(activeNote);
  };

  // Importa um monstro completo do Bestiário 5e.tools para as Notas (sem adicionar direto no grid)
  const handleConfirmBestiaryImport = (payload: BestiaryImportConfirmPayload) => {
    let resolvedPastaId: string | null = null;
    if (payload.targetFolderId === '__bestiario__') {
      const existing = privateFolders.find(
        (f) => f.nome.trim().toLowerCase() === 'bestiário' || f.nome.trim().toLowerCase() === 'bestiario'
      );
      if (existing) {
        resolvedPastaId = existing.id;
      } else {
        const { folders: nextFolders, created } = createPrivateFolder(
          privateFolders,
          'Bestiário',
          effectiveOwnerId
        );
        setFolders(nextFolders);
        resolvedPastaId = created.id;
      }
    } else if (payload.targetFolderId && payload.targetFolderId !== '__none__') {
      resolvedPastaId = payload.targetFolderId;
    }

    const importedNote = convertBestiaryMonsterToNote(payload.monster, {
      criadorId: effectiveOwnerId,
      pastaId: resolvedPastaId,
      tituloCustom: payload.tituloCustom,
      tokenImagemUrl: payload.monster.tokenProxyUrl,
      edition: payload.monster.edition,
    });

    const finalNote: QuestPortalNote = {
      ...importedNote,
      linkedTokenId: null,
    };

    setNotes((prev) => [finalNote, ...prev]);
    setNotesSidebarView('minhas');
    setSelectedFolderFilter('todas');
    setOpenedNoteModalId(finalNote.id);
    setNoteSheetTab('combate');
    setMode('ler');
    setLastActionFeedback({
      tipo: 'calculo',
      rotulo: `Importado de 5e.tools · ${payload.monster.edition || '5e'} (${payload.monster.source})`,
      expressaoOriginal: finalNote.titulo,
      expressaoResolvida: `Salvo em Notas com ${finalNote.ficha?.magias.length || 0} magias! Clique em "+ Colocar no Grid" quando quiser inserir o token no mapa.`,
      timestamp: Date.now(),
    });
  };

  // Dispara rolagem de dados via callback `onRoll`
  const handleTriggerRoll = (rawExpr: string, rotulo?: string) => {
    const { expressaoResolvida, erro } = resolveDiceExpressionWithVariables(
      rawExpr,
      evaluatedVariables
    );

    if (erro) {
      setLastActionFeedback({
        tipo: 'erro',
        rotulo: rotulo || 'Erro na Rolagem',
        expressaoOriginal: rawExpr,
        expressaoResolvida: erro,
        timestamp: Date.now(),
      });
      return;
    }

    const finalExprWithComment = rotulo
      ? `${expressaoResolvida} # ${rotulo}`
      : expressaoResolvida;

    setLastActionFeedback({
      tipo: 'rolagem',
      rotulo: rotulo || 'Rolagem de Dados',
      expressaoOriginal: rawExpr,
      expressaoResolvida,
      timestamp: Date.now(),
    });

    onRoll?.(finalExprWithComment, {
      rotulo,
      expressaoOriginal: rawExpr,
      expressaoResolvida,
      notaId: activeNote?.id,
      notaTitulo: activeNote?.titulo,
      personagemId,
    });
  };

  // Dispara botão de cálculo `[calc: Rótulo | Expressão]`
  const handleTriggerCalc = (rawExpr: string, rotulo: string) => {
    const res = evaluateInlineFormula(rawExpr, evaluatedVariables);
    setLastActionFeedback({
      tipo: res.ok ? 'calculo' : 'erro',
      rotulo,
      expressaoOriginal: rawExpr,
      expressaoResolvida: res.ok ? `${rotulo} = ${res.textoFormatado}` : res.erro || '#ERRO!',
      timestamp: Date.now(),
    });
  };

  // Atualiza conteúdo da nota ativa no modo Editar
  const handleUpdateActiveNoteContent = (newContent: string) => {
    if (!activeNote) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id
          ? {
              ...n,
              conteudo: newContent,
              criadorId: effectiveOwnerId,
              atualizadoEm: Date.now(),
            }
          : n
      )
    );
  };

  // Atualiza título da nota ativa
  const handleUpdateNoteTitle = (noteId: string, newTitle: string) => {
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              titulo: newTitle,
              atualizadoEm: Date.now(),
            }
          : n
      )
    );
  };

  // Insere snippet de sintaxe no final da nota ativa
  const handleInsertSnippet = (snippet: string) => {
    if (!activeNote) return;
    const prefix = activeNote.conteudo.endsWith('\n') || !activeNote.conteudo ? '' : '\n';
    handleUpdateActiveNoteContent(`${activeNote.conteudo}${prefix}${snippet}`);
    setMode('editar');
  };

  // Cria uma nova pasta particular para o usuário atual
  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    const { folders: updated, created } = createPrivateFolder(
      privateFolders,
      newFolderName,
      effectiveOwnerId
    );
    setFolders(updated);
    setSelectedFolderFilter(created.id);
    setNewFolderName('');
    setIsCreatingFolder(false);
  };

  // Exclui uma pasta particular (mantendo as notas dela como "Sem Pasta")
  const handleDeleteFolder = (folderId: string) => {
    const { folders: nextFolders, notes: nextNotes } = deletePrivateFolderAndUnlinkNotes(
      privateFolders,
      privateNotes,
      folderId,
      effectiveOwnerId
    );
    setFolders(nextFolders);
    setNotes(nextNotes);
    if (selectedFolderFilter === folderId) {
      setSelectedFolderFilter('todas');
    }
  };

  // Abre o formulário de nova nota já pré-selecionando a pasta atual
  const openCreateNoteForm = () => {
    const defaultFolder =
      effectiveFolderFilter !== 'todas' && effectiveFolderFilter !== 'sem-pasta'
        ? effectiveFolderFilter
        : privateFolders[0]?.id || '';
    setNewNoteFolderId(defaultFolder);
    setNewNoteTitle('');
    setIsCreatingNote(true);
    setIsCreatingFolder(false);
  };

  // Cria a nota com o nome escolhido e já abre em tela cheia igual à Ficha
  const handleCreateNoteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle = newNoteTitle.trim() || `Nova Nota ${privateNotes.length + 1}`;
    const newId = `nota-${Date.now()}`;
    const targetFolderId = newNoteFolderId || null;

    const newNote: QuestPortalNote = {
      id: newId,
      titulo: finalTitle,
      pastaId: targetFolderId,
      criadorId: effectiveOwnerId,
      atualizadoEm: Date.now(),
      ficha: createDefaultNoteSheetData({
        classe: '',
        subclasse: '',
        nivel: 1,
        classeArmadura: 12,
        iniciativaBonus: 0,
        pvAtual: 20,
        pvMaximo: 20,
      }),
      conteudo: `# ${finalTitle}\n-# Nota Particular de ${nomeCriador} • Use {lvl}, {prof}, {ca}, {pv} ou qualquer variável das suas notas!\n\nEscreva suas anotações, segredos, tabelas ou rolagens como 1d20 + {prof} aqui.`,
    };
    setNotes((prev) => [...prev, newNote]);
    setIsCreatingNote(false);
    setNewNoteTitle('');
    setOpenedNoteModalId(newId);
    setNoteSheetTab('combate');
    setMode('editar');
  };

  // Move nota para outra pasta particular
  const handleMoveNoteFolder = (noteId: string, folderIdOrEmpty: string) => {
    const targetFolderId = folderIdOrEmpty === '' ? null : folderIdOrEmpty;
    setNotes((prev) =>
      movePrivateNoteToFolder(prev, noteId, targetFolderId, effectiveOwnerId)
    );
  };

  // Remove nota (mantendo pelo menos 1)
  const handleDeleteNote = (noteId: string) => {
    if (privateNotes.length <= 1) return;
    const remaining = privateNotes.filter((n) => n.id !== noteId);
    setNotes(remaining);
    if (openedNoteModalId === noteId) {
      setOpenedNoteModalId(null);
    }
  };

  // Restaura o template completo de exemplo particular
  const handleResetTemplate = () => {
    const freshFolders = createDefaultQuestPortalFolders(effectiveOwnerId);
    const freshNotes = createDefaultQuestPortalNotes(
      nomePersonagem,
      classePersonagem,
      nivelPersonagem,
      effectiveOwnerId
    );
    setFolders(freshFolders);
    setNotes(freshNotes);
    setSelectedFolderFilter('todas');
    setLastActionFeedback(null);
  };

  // Atualiza rapidamente uma variável numérica (+1 / -1 ou valor digitado) direto no modo Ler / Jogar
  const handleQuickUpdateVar = (varName: string, newExpr: string) => {
    setNotes((prev) => updateVariableInNotes(prev, varName, newExpr));
    setEditingVarKey(null);
  };

  // Extrai uma linha curta de resumo da nota para exibir no card da lista
  const getNoteSummaryLine = (conteudo: string): string => {
    const lines = conteudo
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !l.startsWith('---') && !l.startsWith('|'));
    if (lines.length === 0) return 'Clique para abrir esta nota em tela cheia';
    const first = lines[0].replace(/^-#\s+/, '').replace(/^>\s*/, '');
    return first.length > 68 ? `${first.slice(0, 68)}...` : first;
  };

  // Renderiza nós inline de Markdown + Tokens Reativos
  const renderInlineNodes = (nodes: InlineNode[], keyPrefix: string): React.ReactNode => {
    return nodes.map((node, idx) => {
      const key = `${keyPrefix}-${idx}`;

      switch (node.type) {
        case 'text':
          return <React.Fragment key={key}>{node.text}</React.Fragment>;

        case 'bold':
          return (
            <strong key={key} className="font-bold text-[#E8E1D2]">
              {renderInlineNodes(node.children, key)}
            </strong>
          );

        case 'italic':
          return (
            <em key={key} className="italic text-[#E8E1D2]/90">
              {renderInlineNodes(node.children, key)}
            </em>
          );

        case 'underline':
          return (
            <span key={key} className="underline decoration-[#C4A657] underline-offset-2">
              {renderInlineNodes(node.children, key)}
            </span>
          );

        case 'strike':
          return (
            <s key={key} className="line-through text-[#989080]">
              {renderInlineNodes(node.children, key)}
            </s>
          );

        case 'code':
          return (
            <code
              key={key}
              className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] font-mono text-xs text-[#E3CB80]"
            >
              {node.code}
            </code>
          );

        case 'var_def': {
          const evaluated = evaluatedVariables.get(node.chaveNormalizada);
          const hasError = Boolean(evaluated?.erro || evaluated?.ciclo);
          const isNumericLiteral = /^-?\d+(\.\d+)?$/.test(node.expressaoBruta.trim());
          const isEditingThis = editingVarKey === node.chaveNormalizada;

          if (hasError) {
            return (
              <span
                key={key}
                title={evaluated?.erro || 'Erro na definição da variável'}
                className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-[#843F3A]/30 border border-[#843F3A] text-[#E8E1D2] font-mono text-xs font-bold"
              >
                <AlertTriangle className="w-3 h-3 text-[#843F3A] shrink-0" />
                {node.nomeOriginal}: {evaluated?.ciclo ? '#CICLO!' : '#ERRO!'}
              </span>
            );
          }

          const val = evaluated?.valor ?? 0;

          if (isEditingThis) {
            return (
              <span
                key={key}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-[#100F0D] border border-[#C4A657]"
              >
                <span className="text-[11px] font-mono text-[#989080]">{node.nomeOriginal}=</span>
                <input
                  type="text"
                  aria-label={`Editar variável ${node.nomeOriginal}`}
                  value={editingVarInput}
                  onChange={(e) => setEditingVarInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && editingVarInput.trim()) {
                      handleQuickUpdateVar(node.nomeOriginal, editingVarInput);
                    } else if (e.key === 'Escape') {
                      setEditingVarKey(null);
                    }
                  }}
                  autoFocus
                  className="w-20 bg-[#211E18] text-[#E8E1D2] font-mono text-xs px-1.5 py-0.5 rounded border border-[#373126] focus:outline-none focus:border-[#C4A657]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (editingVarInput.trim()) {
                      handleQuickUpdateVar(node.nomeOriginal, editingVarInput);
                    }
                  }}
                  className="p-0.5 rounded bg-[#547C55] text-[#E8E1D2] hover:bg-[#547C55]/85 cursor-pointer"
                  title="Salvar valor"
                >
                  <Check className="w-3 h-3" />
                </button>
              </span>
            );
          }

          return (
            <span
              key={key}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md bg-[#2C281F] border border-[#C4A657]/60 text-[#E8E1D2] font-mono text-xs"
              title={`Variável [${node.nomeOriginal} = ${node.expressaoBruta}] → Clique para editar`}
            >
              <button
                type="button"
                onClick={() => {
                  setEditingVarKey(node.chaveNormalizada);
                  setEditingVarInput(node.expressaoBruta);
                }}
                className="inline-flex items-center gap-1 hover:text-[#E3CB80] cursor-pointer"
              >
                <span className="text-[#C4A657] text-[11px]">{node.nomeOriginal}:</span>
                <strong className="text-[#E8E1D2] font-bold">{formatCalculatedNumber(val)}</strong>
              </button>
              {isNumericLiteral && (
                <span className="inline-flex items-center gap-0.5 ml-0.5 border-l border-[#373126] pl-1">
                  <button
                    type="button"
                    aria-label={`Diminuir ${node.nomeOriginal}`}
                    onClick={() => handleQuickUpdateVar(node.nomeOriginal, String(val - 1))}
                    className="p-0.5 rounded hover:bg-[#373126] text-[#C4A657] hover:text-[#E3CB80] cursor-pointer"
                    title={`Diminuir ${node.nomeOriginal} (-1)`}
                  >
                    <Minus className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Aumentar ${node.nomeOriginal}`}
                    onClick={() => handleQuickUpdateVar(node.nomeOriginal, String(val + 1))}
                    className="p-0.5 rounded hover:bg-[#373126] text-[#C4A657] hover:text-[#E3CB80] cursor-pointer"
                    title={`Aumentar ${node.nomeOriginal} (+1)`}
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                </span>
              )}
            </span>
          );
        }

        case 'var_ref': {
          const res = evaluateInlineFormula(node.expressaoBruta, evaluatedVariables);
          if (!res.ok) {
            return (
              <span
                key={key}
                title={res.erro || 'Fórmula ou variável inválida'}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded bg-[#843F3A]/30 border border-[#843F3A] text-[#E8E1D2] font-mono text-xs font-bold"
              >
                <AlertTriangle className="w-3 h-3 text-[#843F3A] shrink-0" />
                {res.textoFormatado}
              </span>
            );
          }
          return (
            <span
              key={key}
              title={`Fórmula: {${node.expressaoBruta}} = ${res.textoFormatado}`}
              className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-[#547C55]/25 border border-[#547C55]/60 text-[#E8E1D2] font-mono text-xs font-bold"
            >
              {res.textoFormatado}
            </span>
          );
        }

        case 'roll_button': {
          if (node.kind === 'calc') {
            const calcPreview = evaluateInlineFormula(node.expressao, evaluatedVariables);
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleTriggerCalc(node.expressao, node.rotulo)}
                title={`Calcular: ${node.expressao}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 mx-0.5 my-0.5 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#C4A657]/60 text-[#E3CB80] text-xs font-semibold transition-colors cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
                <span>{node.rotulo}</span>
                <span className="px-1.5 py-0.2 rounded bg-[#100F0D] font-mono text-[11px] text-[#E3CB80]">
                  {calcPreview.textoFormatado}
                </span>
              </button>
            );
          }

          const resolvedPreview = resolveDiceExpressionWithVariables(
            node.expressao,
            evaluatedVariables
          );
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleTriggerRoll(node.expressao, node.rotulo)}
              title={`Rolar ${node.rotulo}: ${resolvedPreview.expressaoResolvida} (Original: ${node.expressao})`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 mx-0.5 my-0.5 rounded-lg bg-[#C4A657]/20 hover:bg-[#C4A657]/35 border border-[#C4A657]/70 text-[#E8E1D2] text-xs font-semibold transition-all shadow-sm cursor-pointer"
            >
              <Dices className="w-3.5 h-3.5 text-[#E3CB80] shrink-0" />
              <span>{node.rotulo}</span>
              <span className="px-1.5 py-0.2 rounded bg-[#100F0D] font-mono text-[11px] text-[#E3CB80] border border-[#373126]">
                {resolvedPreview.expressaoResolvida}
              </span>
            </button>
          );
        }

        case 'inline_dice': {
          const resolvedPreview = resolveDiceExpressionWithVariables(
            node.expressaoOriginal,
            evaluatedVariables
          );
          return (
            <button
              key={key}
              type="button"
              onClick={() =>
                handleTriggerRoll(node.expressaoOriginal, `Rolagem ${node.expressaoOriginal}`)
              }
              title={`Clique para rolar: ${resolvedPreview.expressaoResolvida}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 rounded-md bg-[#2C281F] hover:bg-[#C4A657] border border-[#C4A657]/60 text-[#E3CB80] hover:text-[#100F0D] font-mono text-xs font-semibold transition-colors cursor-pointer"
            >
              <Dices className="w-3 h-3 shrink-0" />
              <span>{resolvedPreview.expressaoResolvida}</span>
            </button>
          );
        }

        default:
          return null;
      }
    });
  };

  // Renderiza um bloco Markdown completo
  const renderBlock = (block: MarkdownBlock, idx: number): React.ReactNode => {
    const key = `block-${idx}`;

    switch (block.type) {
      case 'heading': {
        if (block.level === 1) {
          return (
            <h1
              key={key}
              className="text-xl sm:text-2xl font-extrabold text-[#E8E1D2] tracking-tight border-b border-[#373126] pb-2 mt-2 mb-3"
            >
              {renderInlineNodes(block.children, key)}
            </h1>
          );
        }
        if (block.level === 2) {
          return (
            <h2
              key={key}
              className="text-base sm:text-lg font-bold text-[#E3CB80] tracking-tight mt-5 mb-2 flex items-center gap-2"
            >
              {renderInlineNodes(block.children, key)}
            </h2>
          );
        }
        return (
          <h3 key={key} className="text-sm sm:text-base font-bold text-[#C4A657] mt-4 mb-1.5">
            {renderInlineNodes(block.children, key)}
          </h3>
        );
      }

      case 'subtext':
        return (
          <p key={key} className="text-xs text-[#989080] leading-relaxed -mt-1 mb-2.5">
            {renderInlineNodes(block.children, key)}
          </p>
        );

      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="border-l-4 border-[#C4A657] bg-[#2C281F]/60 pl-3.5 py-2 my-2.5 rounded-r-lg text-sm text-[#E8E1D2]/90 italic"
          >
            {renderInlineNodes(block.children, key)}
          </blockquote>
        );

      case 'hr':
        return <hr key={key} className="border-[#373126] my-4" />;

      case 'code_block':
        return (
          <pre
            key={key}
            className="bg-[#100F0D] border border-[#373126] rounded-xl p-3 my-3 overflow-x-auto font-mono text-xs text-[#E8E1D2] leading-relaxed"
          >
            <code>{block.code}</code>
          </pre>
        );

      case 'ul':
        return (
          <ul key={key} className="list-disc list-inside space-y-1.5 my-2.5 text-sm text-[#E8E1D2]">
            {block.items.map((itemNodes, itemIdx) => (
              <li key={`${key}-li-${itemIdx}`} className="leading-relaxed">
                {renderInlineNodes(itemNodes, `${key}-li-${itemIdx}`)}
              </li>
            ))}
          </ul>
        );

      case 'ol':
        return (
          <ol
            key={key}
            className="list-decimal list-inside space-y-1.5 my-2.5 text-sm text-[#E8E1D2]"
          >
            {block.items.map((itemNodes, itemIdx) => (
              <li key={`${key}-oli-${itemIdx}`} className="leading-relaxed">
                {renderInlineNodes(itemNodes, `${key}-oli-${itemIdx}`)}
              </li>
            ))}
          </ol>
        );

      case 'table':
        return (
          <div
            key={key}
            className="my-3 w-full overflow-x-auto rounded-xl border border-[#373126] bg-[#100F0D]"
          >
            <table className="w-full min-w-[480px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#2C281F] border-b border-[#373126] text-[#E8E1D2]">
                  {block.headers.map((headerNodes, hIdx) => {
                    const align = block.alignments[hIdx] || 'left';
                    const alignClass =
                      align === 'center'
                        ? 'text-center'
                        : align === 'right'
                        ? 'text-right'
                        : 'text-left';
                    return (
                      <th
                        key={`${key}-th-${hIdx}`}
                        className={`px-3 py-2.5 font-bold uppercase tracking-wider text-[11px] text-[#E3CB80] ${alignClass}`}
                      >
                        {renderInlineNodes(headerNodes, `${key}-th-${hIdx}`)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#373126]">
                {block.rows.map((rowCells, rIdx) => (
                  <tr
                    key={`${key}-tr-${rIdx}`}
                    className="hover:bg-[#2C281F]/50 transition-colors"
                  >
                    {rowCells.map((cellNodes, cIdx) => {
                      const align = block.alignments[cIdx] || 'left';
                      const alignClass =
                        align === 'center'
                          ? 'text-center'
                          : align === 'right'
                          ? 'text-right'
                          : 'text-left';
                      return (
                        <td
                          key={`${key}-td-${rIdx}-${cIdx}`}
                          className={`px-3 py-2 text-[#E8E1D2] align-middle ${alignClass}`}
                        >
                          {renderInlineNodes(cellNodes, `${key}-td-${rIdx}-${cIdx}`)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'paragraph':
        return (
          <p key={key} className="text-sm text-[#E8E1D2] leading-relaxed my-2">
            {renderInlineNodes(block.children, key)}
          </p>
        );

      default:
        return null;
    }
  };

  const unfiledCount = privateNotes.filter((n) => !n.pastaId).length;

  // =========================================================================
  // MODAL EM TELA CHEIA (IGUAL À TELA DA FICHA D&D 5E) QUANDO CLICA NA NOTA
  // =========================================================================
  const renderFullScreenNoteModal = () => {
    if (!activeNote) return null;
    const currentFolder = privateFolders.find((f) => f.id === activeNote.pastaId);

    const modalNode = (
      <div
        className="fixed inset-0 z-[100] bg-[#100F0D]/85 backdrop-blur-xs flex items-center justify-center p-2 md:p-5 overflow-y-auto"
        role="dialog"
        aria-label={`Nota Particular: ${activeNote.titulo}`}
      >
        <div className="w-full max-w-6xl bg-[#211E18] border border-[#373126] rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[92vh] max-h-[94vh]">
          {/* TOP BANNER IGUAL AO CABEÇALHO DA FICHA D&D 5E (COM NÍVEL, CLASSE/SUBCLASSE E TOKEN) */}
          <div className="bg-[#2C281F] border-b border-[#373126] px-5 py-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {activeNoteSheet.tokenImagemUrl ? (
                  <div className="w-12 h-12 rounded-full bg-[#100F0D] border-2 border-[#C4A657] overflow-hidden shrink-0 shadow">
                    <img
                      src={activeNoteSheet.tokenImagemUrl}
                      alt={`Token de ${activeNote.titulo}`}
                      onError={(e) => {
                        const img = e.currentTarget;
                        const next = getNextBestiaryTokenFallbackUrl(img.src, activeNote.titulo);
                        if (next && img.src !== next) img.src = next;
                      }}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#C4A657]/15 border-2 border-[#C4A657]/60 flex items-center justify-center shrink-0">
                    <BookOpen className="w-6 h-6 text-[#E3CB80]" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      aria-label="Nome da Nota"
                      value={activeNote.titulo}
                      onChange={(e) => {
                        const nextTitle = e.target.value;
                        handleUpdateNoteTitle(activeNote.id, nextTitle);
                        if (activeNote.linkedTokenId && onSyncNoteToToken) {
                          onSyncNoteToToken(activeNote.linkedTokenId, { nome: nextTitle });
                        }
                      }}
                      className="text-xl font-bold text-[#E8E1D2] bg-transparent border-b border-transparent hover:border-[#373126] focus:border-[#C4A657] focus:outline-none w-48 sm:w-64"
                      style={{ fontFamily: 'Cinzel, serif' }}
                    />

                    {/* Classe e Subclasse (igual à ficha) */}
                    <div className="flex items-center gap-1.5 text-xs">
                      <input
                        type="text"
                        aria-label="Classe da Nota"
                        value={activeNoteSheet.classe}
                        onChange={(e) =>
                          handleUpdateActiveNoteSheet((prev) => ({
                            ...prev,
                            classe: e.target.value,
                          }))
                        }
                        placeholder="Classe"
                        className="w-36 bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2 py-1 text-xs text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
                      />
                      <span className="text-[#989080]">/</span>
                      <input
                        type="text"
                        aria-label="Subclasse da Nota"
                        value={activeNoteSheet.subclasse}
                        onChange={(e) =>
                          handleUpdateActiveNoteSheet((prev) => ({
                            ...prev,
                            subclasse: e.target.value,
                          }))
                        }
                        placeholder="Subclasse"
                        className="w-32 bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2 py-1 text-xs text-[#E3CB80] placeholder-[#989080] focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Sub-linha: Pasta, Alternar Nota, Vincular Token no Mapa */}
                  <div className="flex items-center gap-2.5 mt-1.5 text-xs flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-[#989080] uppercase font-semibold">
                        PASTA:
                      </span>
                      <select
                        aria-label="Pasta da nota aberta"
                        value={activeNote.pastaId || ''}
                        onChange={(e) => handleMoveNoteFolder(activeNote.id, e.target.value)}
                        className="bg-[#100F0D] border border-[#373126] rounded px-2 py-0.5 text-[#E8E1D2] text-xs focus:outline-none focus:border-[#C4A657]"
                      >
                        <option value="">Sem Pasta</option>
                        {privateFolders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.nome}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-[#989080] uppercase font-semibold">
                        NOTA:
                      </span>
                      <select
                        aria-label="Alternar para outra nota particular"
                        value={activeNote.id}
                        onChange={(e) => setOpenedNoteModalId(e.target.value)}
                        className="bg-[#100F0D] border border-[#373126] rounded px-2 py-0.5 text-[#E3CB80] font-semibold text-xs focus:outline-none focus:border-[#C4A657]"
                      >
                        {privateNotes.map((n) => {
                          const fName = privateFolders.find((f) => f.id === n.pastaId)?.nome;
                          return (
                            <option key={n.id} value={n.id}>
                              {n.titulo} {fName ? `(${fName})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Vinculação com Token no Mapa */}
                    <div className="flex items-center gap-1.5">
                      <Link2 className="w-3 h-3 text-[#C4A657]" />
                      <select
                        aria-label="Token vinculado à nota no mapa"
                        data-testid="note-token-link-select"
                        value={activeNote.linkedTokenId || ''}
                        onChange={(e) => handleLinkActiveNoteToToken(e.target.value)}
                        className="bg-[#100F0D] border border-[#373126] rounded px-2 py-0.5 text-[#E8E1D2] text-xs focus:outline-none focus:border-[#C4A657]"
                      >
                        <option value="">Sem Token no Mapa</option>
                        {tokensOnMap.map((tok) => (
                          <option key={tok.id} value={tok.id}>
                            Token: {tok.nome}
                          </option>
                        ))}
                      </select>
                      {onCreateTokenFromNote &&
                        !(
                          activeNote.linkedTokenId &&
                          tokensOnMap.some((t) => t.id === activeNote.linkedTokenId)
                        ) && (
                          <button
                            type="button"
                            data-testid="note-create-token-btn"
                            onClick={handleCreateLinkedToken}
                            className="px-2.5 py-0.5 rounded bg-[#C4A657] hover:bg-[#E3CB80] border border-[#E3CB80]/70 text-[#100F0D] text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-sm"
                            title="Colocar este token no grid (com PV e CA ocultos para os jogadores)"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>+ Colocar no Grid</span>
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              </div>

              {/* ESPAÇO PRÓPRIO PARA NÍVEL (LVL) + PROFICIÊNCIA + FECHAR */}
              <div className="flex items-center gap-2.5 flex-wrap">
                <div
                  data-testid="note-level-box"
                  className="bg-[#100F0D] border border-[#C4A657]/50 rounded-xl px-2.5 py-1.5 flex items-center gap-2"
                >
                  <div className="text-center">
                    <div className="text-[9px] font-bold uppercase tracking-wider text-[#E3CB80]">
                      Nível (LVL)
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      <button
                        type="button"
                        aria-label="Diminuir nível da nota"
                        onClick={() =>
                          handleUpdateActiveNoteSheet((prev) =>
                            applyLevelChangeToNoteSheet(prev, prev.nivel - 1)
                          )
                        }
                        className="w-5 h-5 rounded bg-[#2C281F] hover:bg-[#373126] text-[#E8E1D2] flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        aria-label="Nível da Nota"
                        min={1}
                        max={20}
                        value={activeNoteSheet.nivel}
                        onChange={(e) =>
                          handleUpdateActiveNoteSheet((prev) =>
                            applyLevelChangeToNoteSheet(prev, Number(e.target.value) || 1)
                          )
                        }
                        className="w-9 text-center font-mono text-sm font-bold text-[#E8E1D2] bg-transparent focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Aumentar nível da nota"
                        onClick={() =>
                          handleUpdateActiveNoteSheet((prev) =>
                            applyLevelChangeToNoteSheet(prev, prev.nivel + 1)
                          )
                        }
                        className="w-5 h-5 rounded bg-[#2C281F] hover:bg-[#373126] text-[#E8E1D2] flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="pl-2 border-l border-[#373126] text-center">
                    <div className="text-[9px] font-bold uppercase text-[#989080]">Prof.</div>
                    <div
                      data-testid="note-prof-display"
                      className="text-sm font-mono font-bold text-[#547C55]"
                    >
                      +{activeNoteSheet.bonusProficiencia}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (compactSidebarMode) {
                      setOpenedNoteModalId(null);
                    } else {
                      onClose?.();
                    }
                  }}
                  aria-label="Fechar tela da nota"
                  className="px-3 py-2 rounded-xl bg-[#211E18] border border-[#373126] hover:bg-[#843F3A] hover:border-[#843F3A] text-[#E8E1D2] text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Fechar tela da nota e voltar"
                >
                  <X className="w-4 h-4" />
                  <span>Fechar</span>
                </button>
              </div>
            </div>

            {/* BARRA DE ABAS DA FICHA + CONTROLES DO EDITOR DE NOTAS */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#373126]/80">
              {/* Hotbar de Abas estilo Ficha D&D 5e */}
              <div className="flex items-center gap-1.5 flex-wrap" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={noteSheetTab === 'combate'}
                  data-testid="note-tab-combate"
                  onClick={() => setNoteSheetTab('combate')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    noteSheetTab === 'combate'
                      ? 'bg-[#C4A657] text-[#100F0D] shadow'
                      : 'bg-[#100F0D] border border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>1. Nota & Combate</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={noteSheetTab === 'habilidades'}
                  data-testid="note-tab-habilidades"
                  onClick={() => setNoteSheetTab('habilidades')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    noteSheetTab === 'habilidades'
                      ? 'bg-[#C4A657] text-[#100F0D] shadow'
                      : 'bg-[#100F0D] border border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>2. Habilidades & Talentos</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={noteSheetTab === 'magias'}
                  data-testid="note-tab-magias"
                  onClick={() => setNoteSheetTab('magias')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    noteSheetTab === 'magias'
                      ? 'bg-[#C4A657] text-[#100F0D] shadow'
                      : 'bg-[#100F0D] border border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                  }`}
                >
                  <Swords className="w-3.5 h-3.5" />
                  <span>3. Magias & Inventário</span>
                </button>
              </div>

              {/* Controles específicos do texto/fórmulas (visíveis na aba Nota & Combate) */}
              {noteSheetTab === 'combate' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setShowCombatStrip((prev) => !prev)}
                    className="px-2.5 py-1.5 rounded-xl bg-[#100F0D] border border-[#373126] hover:border-[#C4A657]/50 text-[11px] font-semibold text-[#E8E1D2] flex items-center gap-1 cursor-pointer"
                    title="Mostrar ou recolher painel de Combate e Resistências"
                  >
                    {showCombatStrip ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5 text-[#E3CB80]" />
                        <span>Recolher Combate</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5 text-[#E3CB80]" />
                        <span>Painel Combate (PV {activeNoteSheet.pvAtual}/{activeNoteSheet.pvMaximo})</span>
                      </>
                    )}
                  </button>

                  <div className="inline-flex rounded-xl bg-[#100F0D] p-0.5 border border-[#373126]">
                    <button
                      type="button"
                      onClick={() => setMode('ler')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                        mode === 'ler'
                          ? 'bg-[#C4A657] text-[#100F0D] shadow'
                          : 'text-[#989080] hover:text-[#E8E1D2]'
                      }`}
                    >
                      <Sparkles className="w-3 h-3" />
                      Ler / Jogar
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('editar')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                        mode === 'editar'
                          ? 'bg-[#E3CB80] text-[#100F0D] shadow'
                          : 'text-[#989080] hover:text-[#E8E1D2]'
                      }`}
                    >
                      <Edit3 className="w-3 h-3" />
                      Editar Texto
                    </button>
                  </div>

                  {mode === 'editar' && (
                    <button
                      type="button"
                      onClick={() => setSplitPreviewInEdit((prev) => !prev)}
                      className={`hidden lg:flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                        splitPreviewInEdit
                          ? 'bg-[#C4A657]/20 border-[#C4A657]/60 text-[#E3CB80]'
                          : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                      }`}
                    >
                      <Columns className="w-3.5 h-3.5" />
                      <span>Lado a Lado</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowVariablesPanel((prev) => !prev)}
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1 cursor-pointer ${
                      showVariablesPanel || errorVariables.length > 0
                        ? 'bg-[#C4A657]/20 border-[#C4A657]/60 text-[#E3CB80]'
                        : 'bg-[#100F0D] border-[#373126] text-[#E8E1D2] hover:border-[#C4A657]/50'
                    }`}
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>Variáveis ({variablesList.length})</span>
                    {errorVariables.length > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-[#843F3A] text-[#E8E1D2] text-[10px] font-bold">
                        {errorVariables.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSyntaxHelp((prev) => !prev)}
                    className={`p-1.5 rounded-xl border cursor-pointer ${
                      showSyntaxHelp
                        ? 'bg-[#C4A657]/20 border-[#C4A657] text-[#E3CB80]'
                        : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                    }`}
                    title="Guia rápido de sintaxe (Markdown Discord, Variáveis e Botões)"
                  >
                    <HelpCircle className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* FEEDBACK DA ÚLTIMA ROLAGEM / CÁLCULO */}
          {lastActionFeedback && (
            <div
              className={`flex items-center justify-between gap-2 px-5 py-2 text-xs border-b ${
                lastActionFeedback.tipo === 'erro'
                  ? 'bg-[#843F3A]/25 border-[#843F3A]/60 text-[#E8E1D2]'
                  : lastActionFeedback.tipo === 'calculo'
                  ? 'bg-[#C4A657]/20 border-[#C4A657]/50 text-[#E3CB80]'
                  : 'bg-[#547C55]/25 border-[#547C55]/60 text-[#E8E1D2]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Dices className="w-4 h-4 shrink-0" />
                {lastActionFeedback.tipo === 'rolagem' ? (
                  <span className="truncate">
                    <strong>{lastActionFeedback.rotulo}:</strong> rolagem enviada para o chat de dados{' '}
                    <code className="px-1.5 py-0.5 rounded bg-[#100F0D]/70 font-mono text-[#E3CB80]">
                      {lastActionFeedback.expressaoResolvida}
                    </code>{' '}
                    <span className="text-[#989080]">
                      (fórmula original: {lastActionFeedback.expressaoOriginal})
                    </span>
                  </span>
                ) : (
                  <span className="truncate">
                    <strong>{lastActionFeedback.rotulo}:</strong>{' '}
                    <span className="text-[#E8E1D2]">{lastActionFeedback.expressaoResolvida}</span>
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLastActionFeedback(null)}
                className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* GUIA RÁPIDO DE SINTAXE */}
          {showSyntaxHelp && (
            <div className="px-5 py-3.5 bg-[#100F0D] border-b border-[#373126] text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#E3CB80] uppercase tracking-wider">
                  Como Usar Fórmulas, Variáveis e Botões nas Notas
                </span>
                <button
                  type="button"
                  onClick={() => setShowSyntaxHelp(false)}
                  className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 font-mono text-[11px] text-[#E8E1D2]">
                <div className="bg-[#2C281F] p-3 rounded-xl border border-[#373126] space-y-1">
                  <div className="text-[#E3CB80] font-bold font-sans">1. Variáveis & Fórmulas</div>
                  <div>
                    <code className="text-[#C4A657]">[destreza = 18]</code> → cria atributo
                  </div>
                  <div>
                    <code className="text-[#C4A657]">[mod_des = floor((destreza - 10) / 2)]</code>
                  </div>
                  <div>
                    <code className="text-[#547C55]">{'{+mod_des}'}</code> → exibe{' '}
                    <strong>+4</strong>
                  </div>
                </div>
                <div className="bg-[#2C281F] p-3 rounded-xl border border-[#373126] space-y-1">
                  <div className="text-[#E3CB80] font-bold font-sans">
                    2. Botões & Dados no Texto
                  </div>
                  <div>
                    <code className="text-[#E3CB80]">[rolar: Ataque | 1d20 + {'{mod_des}'}]</code>
                  </div>
                  <div>
                    <code className="text-[#E3CB80]">[calc: CD Magia | 8 + prof + mod_int]</code>
                  </div>
                  <div>
                    Dados diretos: <code className="text-[#E3CB80]">1d20-100</code> ou{' '}
                    <code className="text-[#E3CB80]">1d20+ 100</code>
                  </div>
                </div>
                <div className="bg-[#2C281F] p-3 rounded-xl border border-[#373126] space-y-1">
                  <div className="text-[#E3CB80] font-bold font-sans">3. Markdown do Discord</div>
                  <div>
                    <code># Título</code> • <code>-# Subtexto pequeno cinza</code>
                  </div>
                  <div>
                    <code>**negrito**</code> • <code>*itálico*</code> • <code>__sublinhado__</code>{' '}
                    • <code>~~riscado~~</code>
                  </div>
                  <div>
                    <code>| Col 1 | Col 2 |</code> → Tabelas organizadas
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* CORPO PRINCIPAL DA TELA DA NOTA (3 ABAS ESTILO FICHA D&D 5E) */}
          {noteSheetTab === 'habilidades' ? (
            <NoteFeaturesTab
              sheetData={activeNoteSheet}
              onUpdateSheet={handleUpdateActiveNoteSheet}
            />
          ) : noteSheetTab === 'magias' ? (
            <NoteSpellsInventoryTab
              sheetData={activeNoteSheet}
              onUpdateSheet={handleUpdateActiveNoteSheet}
              onRollFormula={(label, formula) => handleTriggerRoll(formula, label)}
            />
          ) : (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
              {/* PAINEL DE COMBATE, PV, RESISTÊNCIAS (+) E CONDIÇÕES */}
              {showCombatStrip && (
                <NoteCombatStrip
                  sheetData={activeNoteSheet}
                  noteTitle={activeNote.titulo}
                  onUpdateSheet={handleUpdateActiveNoteSheet}
                  onRollFormula={(label, formula) => handleTriggerRoll(formula, label)}
                  onOpenResistancesModal={() => setIsResistancesModalOpen(true)}
                  onOpenDamageModal={() => setIsDamageModalOpen(true)}
                />
              )}

              {/* ESSÊNCIA DO BLOCO DE NOTAS: MARKDOWN DISCORD + VARIÁVEIS REATIVAS + DADOS INLINE */}
              <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
                <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                  {mode === 'editar' ? (
                    <div className="flex-1 flex flex-col min-h-0 p-4 sm:p-5 space-y-3">
                      {/* Barra de Inserção Rápida */}
                      <div className="flex items-center gap-2 flex-wrap bg-[#100F0D] p-2.5 rounded-xl border border-[#373126] text-xs">
                        <span className="text-[#989080] font-semibold mr-1">Inserir rápido:</span>
                        <button
                          type="button"
                          onClick={() => handleInsertSnippet('[novo_atributo = 16]')}
                          className="px-2.5 py-1 rounded-lg bg-[#2C281F] hover:bg-[#C4A657]/20 border border-[#373126] hover:border-[#C4A657]/60 text-[#E3CB80] font-mono text-xs cursor-pointer"
                        >
                          [var = valor]
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleInsertSnippet('[mod_atr = floor((novo_atributo - 10) / 2)]')
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#2C281F] hover:bg-[#547C55]/25 border border-[#373126] hover:border-[#547C55] text-[#547C55] font-mono text-xs cursor-pointer"
                        >
                          floor((x-10)/2)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleInsertSnippet('[rolar: Ataque | 1d20 + {mod_des} + {prof}]')
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#2C281F] hover:bg-[#C4A657]/20 border border-[#373126] hover:border-[#C4A657]/60 text-[#C4A657] font-mono text-xs cursor-pointer"
                        >
                          [rolar: Rótulo | 1d20]
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInsertSnippet('-# Subtexto pequeno estilo Discord')}
                          className="px-2.5 py-1 rounded-lg bg-[#2C281F] hover:bg-[#C4A657]/20 border border-[#373126] text-[#989080] hover:text-[#E8E1D2] font-mono text-xs cursor-pointer"
                        >
                          -# subtexto
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleInsertSnippet(
                              '\n| Habilidade | Bônus | Ação |\n| :--- | :---: | :--- |\n| Golpe Rápido | {+mod_des} | [rolar: Golpe Rápido | 1d20 + {mod_des}] |'
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#2C281F] hover:bg-[#C4A657]/20 border border-[#373126] hover:border-[#C4A657]/60 text-[#E3CB80] font-mono text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Table className="w-3.5 h-3.5" /> Tabela
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInsertSnippet('\n```\nBloco de código\n```')}
                          className="px-2.5 py-1 rounded-lg bg-[#2C281F] hover:bg-[#C4A657]/20 border border-[#373126] text-[#E8E1D2] font-mono text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Code className="w-3.5 h-3.5" /> Código
                        </button>
                      </div>

                      {/* Área de Edição (Com suporte Lado a Lado no Desktop) */}
                      <div
                        className={`flex-1 grid gap-4 min-h-0 ${
                          splitPreviewInEdit ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        <textarea
                          aria-label="Editor de texto da nota"
                          value={activeNote.conteudo}
                          onChange={(e) => handleUpdateActiveNoteContent(e.target.value)}
                          placeholder="Digite sua nota particular usando Markdown do Discord, [variavel = valor], {formulas} e [rolar: Rótulo | 1d20 + {mod}]..."
                          className="w-full h-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-xl p-4 font-mono text-sm text-[#E8E1D2] placeholder-[#989080] leading-relaxed resize-none focus:outline-none"
                        />

                        {splitPreviewInEdit && (
                          <div className="hidden lg:flex flex-col h-full bg-[#100F0D] border border-[#373126] rounded-xl overflow-hidden">
                            <div className="px-4 py-2 bg-[#2C281F] border-b border-[#373126] text-[11px] font-bold uppercase tracking-wider text-[#989080]">
                              Pré-visualização Interativa em Tempo Real
                            </div>
                            <div className="flex-1 overflow-y-auto p-5 space-y-1">
                              {parsedBlocks.map((block, idx) => renderBlock(block, idx))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 overflow-y-auto px-6 py-5 sm:px-8 sm:py-6 space-y-1.5">
                      {parsedBlocks.length === 0 ? (
                        <div className="text-center py-12 text-[#989080] text-sm">
                          Nota vazia. Clique em <strong className="text-[#E3CB80]">Editar Texto</strong> no topo para escrever.
                        </div>
                      ) : (
                        parsedBlocks.map((block, idx) => renderBlock(block, idx))
                      )}
                    </div>
                  )}
                </div>

                {/* PAINEL LATERAL DE VARIÁVEIS DENTRO DO MODAL */}
                {showVariablesPanel && (
                  <div className="w-full lg:w-80 border-t lg:border-t-0 lg:border-l border-[#373126] bg-[#100F0D] flex flex-col max-h-64 lg:max-h-none overflow-y-auto p-4 space-y-3 shrink-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#E3CB80]">
                        Suas Variáveis ({variablesList.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowVariablesPanel(false)}
                        className="text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-[#989080] leading-relaxed">
                      Variáveis definidas nas suas notas ou na ficha ({'{lvl}'}, {'{prof}'}, {'{ca}'}, {'{pv}'}) funcionam em todas as pastas.
                    </p>

                    <div className="space-y-2">
                      {variablesList.map((v: EvaluatedVariable) => (
                        <div
                          key={v.chaveNormalizada}
                          className={`p-2.5 rounded-xl border text-xs font-mono flex items-center justify-between gap-2 ${
                            v.erro || v.ciclo
                              ? 'bg-[#843F3A]/20 border-[#843F3A]/60 text-[#E8E1D2]'
                              : 'bg-[#2C281F] border-[#373126] text-[#E8E1D2]'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-[#E3CB80] truncate">{`{${v.chaveNormalizada}}`}</div>
                            <div className="text-[10px] text-[#989080] truncate" title={v.expressaoBruta}>
                              = {v.expressaoBruta} ({v.notaTitulo})
                            </div>
                            {v.erro && <div className="text-[10px] text-[#843F3A]">{v.erro}</div>}
                          </div>
                          <div className="shrink-0 font-bold text-sm">
                            {v.ciclo ? (
                              <span className="text-[#843F3A]">#CICLO!</span>
                            ) : v.erro || v.valor === null ? (
                              <span className="text-[#843F3A]">#ERRO!</span>
                            ) : (
                              <span className="text-[#547C55]">
                                {formatCalculatedNumber(
                                  v.valor,
                                  v.chaveNormalizada.startsWith('mod_')
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MODAL RESISTÊNCIAS & IMUNIDADES (+) */}
          <NoteResistancesModal
            isOpen={isResistancesModalOpen}
            initialDefenses={activeNoteSheet.resistenciasDano}
            onClose={() => setIsResistancesModalOpen(false)}
            onConfirm={(nextDefenses) => {
              handleUpdateActiveNoteSheet((prev) => ({
                ...prev,
                resistenciasDano: nextDefenses,
              }));
              setIsResistancesModalOpen(false);
            }}
          />

          {/* MODAL APLICAR DANO DIRETO NA NOTA */}
          <NoteDamageModal
            isOpen={isDamageModalOpen}
            noteTitle={activeNote.titulo}
            sheetData={activeNoteSheet}
            onClose={() => setIsDamageModalOpen(false)}
            onDamageApplied={({ updatedSheet, breakdown, report }) => {
              handleUpdateActiveNoteSheet(() => updatedSheet);
              setLastActionFeedback({
                tipo: 'calculo',
                rotulo: `Dano Aplicado (${activeNote.titulo})`,
                expressaoOriginal: breakdown.items
                  .map(
                    (it) =>
                      `${it.label} ${it.rawTotal}${
                        it.defenseApplied === 'imunidade'
                          ? ' [Imune·0]'
                          : it.defenseApplied === 'resistencia'
                          ? ' [Resist·½]'
                          : ''
                      }`
                  )
                  .join(' + '),
                expressaoResolvida: `-${breakdown.totalFinal} PV (PV ${updatedSheet.pvAtual}/${updatedSheet.pvMaximo})`,
                timestamp: Date.now(),
              });
              onApplyNoteDamageLog?.({
                noteId: activeNote.id,
                noteTitle: activeNote.titulo,
                tokenId: activeNote.linkedTokenId,
                breakdown,
                report,
                sheetData: updatedSheet,
              });
            }}
          />
        </div>
      </div>
    );

    if (typeof document !== 'undefined') {
      return createPortal(modalNode, document.body);
    }
    return modalNode;
  };

  // Se não estiver em modo sidebar compacta, renderiza direto a tela grande
  if (!compactSidebarMode) {
    return renderFullScreenNoteModal();
  }

  // =========================================================================
  // VISÃO NA ABA LATERAL "NOTAS": LISTA ORGANIZADA DE PASTAS E NOTAS
  // (Ao clicar no nome da nota ou em "Abrir Nota", abre a tela igual à Ficha)
  // =========================================================================
  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#211E18]">
      {/* Sub-abas do Bloco de Notas: Minhas Notas | Bestiário 5e.tools */}
      <div className="px-2.5 pt-2.5 pb-2 bg-[#181510] border-b border-[#373126] grid grid-cols-2 gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="notes-subtab-minhas"
          onClick={() => setNotesSidebarView('minhas')}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
            notesSidebarView === 'minhas'
              ? 'bg-[#C4A657] border-[#E3CB80] text-[#100F0D]'
              : 'bg-[#211E18] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>Minhas Notas ({privateNotes.length})</span>
        </button>
        <button
          type="button"
          data-testid="notes-subtab-bestiario"
          onClick={() => setNotesSidebarView('bestiario')}
          className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${
            notesSidebarView === 'bestiario'
              ? 'bg-[#C4A657] border-[#E3CB80] text-[#100F0D]'
              : 'bg-[#211E18] border-[#373126] text-[#E3CB80] hover:bg-[#2C281F]'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>Bestiário 5e / 5.5e</span>
        </button>
      </div>

      {notesSidebarView === 'bestiario' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <BestiaryImporterTab
            folders={privateFolders}
            onConfirmImport={handleConfirmBestiaryImport}
          />
          {openedNoteModalId && renderFullScreenNoteModal()}
        </div>
      ) : (
        <>
      {/* Cabeçalho limpo da aba Notas */}
      <div className="p-3 bg-[#2C281F] border-b border-[#373126] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#547C55] shrink-0" />
              <h3 className="text-xs font-bold text-[#E8E1D2] truncate">
                Minhas Pastas & Notas
              </h3>
            </div>
            <p
              data-testid="private-notes-badge"
              className="text-[11px] text-[#989080] truncate mt-0.5"
            >
              Particular ({nomeCriador}) · Só você vê o que criou
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetTemplate}
            className="p-1.5 rounded-lg bg-[#100F0D] border border-[#373126] text-[#989080] hover:text-[#E3CB80] hover:border-[#C4A657]/50 cursor-pointer shrink-0"
            title="Restaurar pastas e notas de exemplo padrão"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Botões principais de ação: Criar Nova Nota e Criar Nova Pasta */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="btn-new-private-note"
            onClick={openCreateNoteForm}
            className="py-2 px-3 rounded-xl bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold flex items-center justify-center gap-1.5 shadow transition-colors cursor-pointer"
          >
            <FilePlus className="w-3.5 h-3.5" />
            <span>+ Nova Nota</span>
          </button>

          <button
            type="button"
            data-testid="btn-new-note-folder"
            onClick={() => {
              setIsCreatingFolder((prev) => !prev);
              setIsCreatingNote(false);
            }}
            className="py-2 px-3 rounded-xl bg-[#211E18] hover:bg-[#373126] border border-[#373126] text-[#E3CB80] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>+ Nova Pasta</span>
          </button>
        </div>

        {/* Formulário para dar o nome e criar uma Nova Nota */}
        {isCreatingNote && (
          <form
            onSubmit={handleCreateNoteSubmit}
            className="bg-[#100F0D] border border-[#C4A657]/50 rounded-xl p-2.5 space-y-2"
          >
            <div className="text-[11px] font-bold text-[#E3CB80]">
              Criar Nova Nota Particular
            </div>
            <input
              type="text"
              aria-label="Nome da nova nota particular"
              placeholder="Nome que você vai dar à nota..."
              value={newNoteTitle}
              onChange={(e) => setNewNoteTitle(e.target.value)}
              autoFocus
              className="w-full bg-[#2C281F] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2.5 py-1.5 text-xs text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Escolher pasta da nova nota"
                value={newNoteFolderId}
                onChange={(e) => setNewNoteFolderId(e.target.value)}
                className="flex-1 bg-[#2C281F] border border-[#373126] rounded-lg px-2 py-1.5 text-xs text-[#E8E1D2] focus:outline-none focus:border-[#C4A657]"
              >
                <option value="">Sem Pasta</option>
                {privateFolders.map((f) => (
                  <option key={f.id} value={f.id}>
                    Pasta: {f.nome}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold cursor-pointer shrink-0"
              >
                Criar e Abrir
              </button>
              <button
                type="button"
                onClick={() => setIsCreatingNote(false)}
                className="p-1.5 text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {/* Formulário para criar uma Nova Pasta */}
        {isCreatingFolder && (
          <form
            onSubmit={handleCreateFolderSubmit}
            className="bg-[#100F0D] border border-[#C4A657]/50 rounded-xl p-2.5 space-y-2"
          >
            <div className="text-[11px] font-bold text-[#E3CB80]">
              Criar Nova Pasta Particular
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label="Nome da nova pasta particular"
                placeholder="Nome da pasta (ex: Magias, Pistas)..."
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                autoFocus
                className="flex-1 bg-[#2C281F] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2.5 py-1.5 text-xs text-[#E8E1D2] placeholder-[#989080] focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold cursor-pointer shrink-0"
              >
                Criar
              </button>
              <button
                type="button"
                onClick={() => setIsCreatingFolder(false)}
                className="p-1.5 text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        )}

        {/* Filtro de Pastas */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setSelectedFolderFilter('todas')}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
              effectiveFolderFilter === 'todas'
                ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                : 'bg-[#100F0D] text-[#989080] hover:text-[#E8E1D2] border border-[#373126]'
            }`}
          >
            Todas ({privateNotes.length})
          </button>

          {privateFolders.map((folder) => {
            const count = privateNotes.filter((n) => n.pastaId === folder.id).length;
            const isSelected = effectiveFolderFilter === folder.id;
            const isRenamingThis = renamingFolderId === folder.id;

            return (
              <div
                key={folder.id}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                    : 'bg-[#100F0D] text-[#989080] hover:text-[#E8E1D2] border border-[#373126]'
                }`}
              >
                <Folder className={`w-3 h-3 shrink-0 ${isSelected ? 'text-[#100F0D]' : 'text-[#C4A657]'}`} />
                {isRenamingThis ? (
                  <input
                    type="text"
                    aria-label="Renomear pasta"
                    value={renameFolderInput}
                    onChange={(e) => setRenameFolderInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && renameFolderInput.trim()) {
                        setFolders((prev) =>
                          prev.map((f) =>
                            f.id === folder.id ? { ...f, nome: renameFolderInput.trim() } : f
                          )
                        );
                        setRenamingFolderId(null);
                      } else if (e.key === 'Escape') {
                        setRenamingFolderId(null);
                      }
                    }}
                    autoFocus
                    className="w-24 bg-[#100F0D] border border-[#E3CB80] rounded px-1 py-0.2 text-xs text-[#E8E1D2] focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedFolderFilter(folder.id)}
                    onDoubleClick={() => {
                      setRenamingFolderId(folder.id);
                      setRenameFolderInput(folder.nome);
                    }}
                    className="cursor-pointer"
                  >
                    {folder.nome} ({count})
                  </button>
                )}

                {isSelected && !isRenamingThis && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingFolderId(folder.id);
                        setRenameFolderInput(folder.nome);
                      }}
                      className="text-[#100F0D]/80 hover:text-[#100F0D] ml-0.5 cursor-pointer"
                      title="Renomear pasta"
                    >
                      <Edit3 className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFolder(folder.id)}
                      className="text-[#100F0D]/80 hover:text-[#843F3A] cursor-pointer"
                      title={`Excluir pasta ${folder.nome}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            );
          })}

          {unfiledCount > 0 && (
            <button
              type="button"
              onClick={() => setSelectedFolderFilter('sem-pasta')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                effectiveFolderFilter === 'sem-pasta'
                  ? 'bg-[#C4A657] text-[#100F0D] font-bold'
                  : 'bg-[#100F0D] text-[#989080] hover:text-[#E8E1D2] border border-[#373126]'
              }`}
            >
              Sem Pasta ({unfiledCount})
            </button>
          )}
        </div>
      </div>

      {/* LISTA DE NOTAS (CARDS IGUAIS AOS DA ABA DE FICHAS) */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {visibleNotesInFolder.length === 0 ? (
          <div className="text-center py-10 px-4 bg-[#100F0D] rounded-xl border border-[#373126] space-y-2">
            <Folder className="w-7 h-7 text-[#C4A657]/60 mx-auto" />
            <div className="text-xs text-[#989080]">
              Nenhuma nota nesta pasta ainda.
            </div>
            <button
              type="button"
              onClick={openCreateNoteForm}
              className="px-3 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FilePlus className="w-3.5 h-3.5" /> Criar Nota Aqui
            </button>
          </div>
        ) : (
          visibleNotesInFolder.map((note) => {
            const folderObj = privateFolders.find((f) => f.id === note.pastaId);
            const isRenaming = renamingNoteId === note.id;

            return (
              <div
                key={note.id}
                onClick={() => {
                  if (!isRenaming) {
                    setOpenedNoteModalId(note.id);
                  }
                }}
                data-testid={`note-card-${note.id}`}
                className="bg-[#2C281F] hover:bg-[#373126]/80 border border-[#373126] hover:border-[#C4A657]/60 rounded-xl p-3 space-y-2 transition-all cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {note.ficha?.tokenImagemUrl ? (
                      <div className="w-10 h-10 rounded-full bg-[#100F0D] border border-[#C4A657]/70 overflow-hidden shrink-0">
                        <img
                          src={note.ficha.tokenImagemUrl}
                          alt={`Token de ${note.titulo}`}
                          onError={(e) => {
                            const img = e.currentTarget;
                            const next = getNextBestiaryTokenFallbackUrl(img.src, note.titulo);
                            if (next && img.src !== next) img.src = next;
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-[#C4A657]/15 border border-[#C4A657]/40 flex items-center justify-center shrink-0 group-hover:bg-[#C4A657]/25 transition-colors">
                        <FileText className="w-5 h-5 text-[#E3CB80]" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      {isRenaming ? (
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="text"
                            aria-label="Novo nome da nota"
                            value={renameTitleInput}
                            onChange={(e) => setRenameTitleInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && renameTitleInput.trim()) {
                                handleUpdateNoteTitle(note.id, renameTitleInput.trim());
                                setRenamingNoteId(null);
                              } else if (e.key === 'Escape') {
                                setRenamingNoteId(null);
                              }
                            }}
                            autoFocus
                            className="w-full bg-[#100F0D] border border-[#C4A657] rounded px-2 py-0.5 text-xs text-[#E8E1D2] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (renameTitleInput.trim()) {
                                handleUpdateNoteTitle(note.id, renameTitleInput.trim());
                              }
                              setRenamingNoteId(null);
                            }}
                            className="p-1 rounded bg-[#547C55] text-[#E8E1D2] cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-bold text-[#E8E1D2] truncate">
                            {note.titulo}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenamingNoteId(note.id);
                              setRenameTitleInput(note.titulo);
                            }}
                            className="p-1 text-[#989080] hover:text-[#E3CB80] cursor-pointer"
                            title="Renomear nota"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      <div className="text-[11px] text-[#989080] truncate">
                        {folderObj ? `Pasta: ${folderObj.nome}` : 'Sem Pasta'}
                      </div>
                    </div>
                  </div>

                  {/* Botões de Ação do Card (Igual ao Editar Ficha + Excluir) */}
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenedNoteModalId(note.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#C4A657] hover:bg-[#E3CB80] text-xs font-bold text-[#100F0D] flex items-center gap-1 cursor-pointer"
                    >
                      <span>Abrir Nota</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {privateNotes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note.id)}
                        className="p-1.5 rounded-lg bg-[#211E18] border border-[#373126] hover:bg-[#843F3A] hover:border-[#843F3A] text-[#989080] hover:text-[#E8E1D2] cursor-pointer"
                        title={`Apagar nota ${note.titulo}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Resumo estilo Ficha (PV, CA, Nível, Resistências) + botão Colocar no Grid + prévia da nota */}
                {(() => {
                  const noteSheet = getNoteSheetData(note);
                  const defCount = Object.keys(sanitizeDamageDefenses(noteSheet.resistenciasDano)).length;
                  const linkedTokenExists = Boolean(
                    note.linkedTokenId && tokensOnMap.some((t) => t.id === note.linkedTokenId)
                  );
                  return (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                          <span className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] text-[#E3CB80] font-bold">
                            Nv.{noteSheet.nivel}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] text-[#E8E1D2] flex items-center gap-1">
                            <Heart className="w-2.5 h-2.5 text-[#843F3A]" />
                            {noteSheet.pvAtual}/{noteSheet.pvMaximo}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#100F0D] border border-[#373126] text-[#E8E1D2] flex items-center gap-1">
                            <Shield className="w-2.5 h-2.5 text-[#C4A657]" />
                            CA {noteSheet.classeArmadura}
                          </span>
                          {defCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#C4A657]/15 border border-[#C4A657]/50 text-[#E3CB80] flex items-center gap-1">
                              <ShieldAlert className="w-2.5 h-2.5" />
                              {defCount} resist.
                            </span>
                          )}
                          {linkedTokenExists && (
                            <span className="px-1.5 py-0.5 rounded bg-[#547C55]/20 border border-[#547C55]/60 text-[#E8E1D2] flex items-center gap-1">
                              <Link2 className="w-2.5 h-2.5 text-[#547C55]" />
                              No Grid
                            </span>
                          )}
                        </div>

                        {onCreateTokenFromNote && !linkedTokenExists && (
                          <button
                            type="button"
                            data-testid="note-card-place-grid-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlaceNoteOnGrid(note);
                            }}
                            className="px-2 py-0.5 rounded-lg bg-[#C4A657]/20 hover:bg-[#C4A657] border border-[#C4A657]/60 text-[#E3CB80] hover:text-[#100F0D] text-[10.5px] font-bold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                            title="Colocar este token no grid (PV e CA ocultos para os jogadores)"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>Colocar no Grid</span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 bg-[#100F0D] px-2.5 py-1.5 rounded-lg border border-[#373126] text-[11px] text-[#989080]">
                        <span className="truncate">{getNoteSummaryLine(note.conteudo)}</span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            );
          })
        )}
      </div>

      {/* Quando o usuário clica em qualquer nota da lista, abre a tela grande igual à Ficha */}
      {openedNoteModalId && renderFullScreenNoteModal()}
        </>
      )}
    </div>
  );
};
