import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  UserPlus,
  MoreVertical,
  Hand,
  CloudFog,
  Pencil,
  Ruler,
  Type,
  Undo2,
  Redo2,
  ChevronDown,
  Flame,
  BrickWall,
  DoorOpen,
  Copy,
  KeyRound,
  Check,
  ChevronUp,
  Eye,
  EyeOff,
  LogIn,
  LogOut,
  Users,
} from 'lucide-react';
import {
  auth,
  db,
  doc,
  onAuthStateChanged,
  onSnapshot,
  setDoc,
  signInWithGoogle,
  logoutFirebase,
  OperationType,
  handleFirestoreError,
  sanitizeForFirestore,
  publishLiveTokenDrag,
  clearLiveTokenDrag,
  subscribeToRoomLiveTokens,
  publishRoomPresence,
  clearRoomPresence,
  subscribeToRoomPresence,
  mediaMemoryCache,
  mediaReverseCache,
  saveMediaDocsToFirestore,
  fetchMediaDocFromFirestore,
  type FirebaseUser,
} from './firebase.ts';
import {
  dehydrateCampaignMedia,
  hydrateCampaignMedia,
} from './utils/mediaStorage.ts';
import {
  shouldAcceptRemoteLivePacket,
  STALE_DRAG_TIMEOUT_MS,
  type LiveTokenDragPacket,
  type AcceptedPacketMeta,
} from './utils/liveTokenSync.ts';
import {
  DEFAULT_CAMPAIGN_COVER_URL,
  INITIAL_CAMPAIGN_STATE,
  SVG_CAMPAIGN_COVER,
  sanitizeLegacyCampaignState,
} from './data/initialCampaign.ts';
import type {
  ActiveDamageTargetLine,
  ActiveHealTargetLine,
  AssetFolder,
  BloodDamageAlertEvent,
  CampaignState,
  CharacterSheet,
  CombatLogEntry,
  DockCategory,
  ExploredFogCircle,
  HealScreenAlertEvent,
  MapDrawing,
  MapScene,
  MapToken,
  MapWallSegment,
  MediaAsset,
  MusicFolder,
  MusicTrack,
} from './types/vtt.ts';
import {
  createInvisibleLightToken,
  evaluateDiceExpression,
  insertWallOrDoorSegment,
  interpolateSheetVariables,
  recordTokenFogMemoryPath,
  recordTokenFogMemoryStep,
  rollTableInitiativeForTokens,
  syncCampaignCharacterNames,
} from './utils/dndRules.ts';
import { rollInput, type ParsedRollGroup } from './utils/engine.ts';
import {
  applyEffect,
  runLine,
  type DamageHistoryEntry,
  type SheetHpAdapter,
} from './utils/dano.ts';
import {
  computeMultiDamageBreakdown,
  formatDamageMultiplierTag,
  pruneStaleTargetLines,
  removeActiveTargetLines,
  resolveInitialAttackerAndTarget,
  resolveTargetDefenses,
  sanitizeDamageDefenses,
  shouldShowBloodOverlayForViewer,
  upsertActiveTargetLine,
  type DamageTypeInputEntry,
} from './utils/damageTargeting.ts';
import {
  applyTargetedHeal,
  pruneStaleHealLines,
  removeActiveHealLines,
  resolveInitialHealerAndTarget,
  shouldShowHealOverlayForViewer,
  upsertActiveHealLine,
} from './utils/healTargeting.ts';
import { shouldShowTokenCombatStats } from './utils/fiveEToolsBestiary.ts';
import { syncTokenHpIntoMemoryNotesCache } from './components/QuestPortalNotesModule.tsx';
import {
  canUserOpenCharacterSheet,
  claimCharacterSheetForPlayer,
  getVisibleSheetsForTabletopPlayer,
  releaseCharacterSheetLock,
  resolveRoomRoleForEntry,
} from './utils/roomAccessEngine.ts';
import {
  TacticalMapCanvas,
  type ActiveMapTool,
  type FpsMode,
} from './components/TacticalMapCanvas.tsx';
import { BottomOwlbearDock } from './components/BottomOwlbearDock.tsx';
import { RightQuestPortalSidebar } from './components/RightQuestPortalSidebar.tsx';
import { CharacterSheetDrawer } from './components/CharacterSheetDrawer.tsx';
import { CampaignHubModal } from './components/CampaignHubModal.tsx';
import { DamageTargetPanel } from './components/DamageTargetPanel.tsx';
import { BloodDamageOverlay } from './components/BloodDamageOverlay.tsx';
import { HealTargetPanel } from './components/HealTargetPanel.tsx';
import { HealCrossesOverlay } from './components/HealCrossesOverlay.tsx';
import {
  loadSavedOwlbearRooms,
  sanitizeSavedRoomsList,
  saveOwlbearRooms,
  type OwlbearRoomItem,
} from './components/OwlbearRoomsScreen.tsx';
import { PersistentAudioEngine } from './components/PersistentAudioEngine.tsx';
import { RollPortalLoadingScreen } from './components/RollPortalLoadingScreen.tsx';
import { RollPortalLoginScreen } from './components/RollPortalLoginScreen.tsx';
import { RollPortalDashboard } from './components/RollPortalDashboard.tsx';
import { RollPortalBrandMark } from './components/RollPortalBrandMark.tsx';
import {
  applyUserPreferencesToDocument,
  loadLocalUserPreferences,
  resolveEffectiveFpsMode,
  sanitizeUserPreferences,
  saveLocalUserPreferences,
  type RollPortalUserPreferences,
} from './utils/userPreferences.ts';
import {
  ONLINE_PRESENCE_STALE_MS,
  buildSheetAvailabilityList,
  mergeOnlinePlayers,
  sanitizePlayerDisplayName,
  type OnlinePlayerPresence,
} from './utils/tabletopPolish.ts';

const USER_ROLE_STORAGE_KEY = 'owlbear_quest_user_role_v1';
const TAB_SESSION_ID_STORAGE_KEY = 'rollportal_tab_session_id_v1';

const clientSessionIdSingleton = (() => {
  try {
    const existing = sessionStorage.getItem(TAB_SESSION_ID_STORAGE_KEY);
    if (existing) return existing;
    const generated = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(TAB_SESSION_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
})();

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(() => auth.currentUser);
  const [authError, setAuthError] = useState<string>('');
  // Always keep a unique sessionId per browser tab/monitor so two windows logged into the same Google account sync live token drags!
  const [sessionId] = useState<string>(() => clientSessionIdSingleton);

  // Initial campaign state seeded and synchronized in real-time via Firestore onSnapshot
  const [campaign, setCampaign] = useState<CampaignState>(() => ({
    ...INITIAL_CAMPAIGN_STATE,
    mestreSessionId: null,
    mestreNome: 'Phap La (you)',
  }));

  // Owlbear Rodeo Rooms State (Tela Inicial de Salas) synchronized via Firestore onSnapshot
  const [owlbearRooms, setOwlbearRooms] = useState<OwlbearRoomItem[]>(() =>
    loadSavedOwlbearRooms(
      campaign.nomeCampanha,
      campaign.codigoSala,
      campaign.capaCampanhaUrl
    )
  );

  // Personal user preferences (localStorage + synced to /users/{uid}.preferences when signed in)
  const [userPreferences, setUserPreferences] = useState<RollPortalUserPreferences>(() =>
    loadLocalUserPreferences()
  );

  // Toggle to hide/show the top-left Players & Mestre/Jogador panel
  const [playersPanelOpen, setPlayersPanelOpen] = useState<boolean>(
    () => userPreferences.tabletop.startPlayersPanelOpen
  );
  // Toggle to minimize/collapse the top-left HUD bar so it never obstructs map view
  const [topBarCollapsed, setTopBarCollapsed] = useState<boolean>(
    () => userPreferences.tabletop.startTopBarCollapsed
  );

  // Real readiness flags for the RollPortal loading screen
  const [authInitialized, setAuthInitialized] = useState<boolean>(false);
  const [roomsHydrated, setRoomsHydrated] = useState<boolean>(false);

  // Launch query flags (automated tabletop tests & localhost-only dev preview)
  const [isDirectTabletopLaunch] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('autostart') === '1' ||
      params.get('tabletop') === '1' ||
      params.get('hub') === '1'
    );
  });
  const [isLocalDashboardPreview] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    const isLocalhost =
      window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    return isLocalhost && params.get('previewDashboard') === '1';
  });

  // Temporary guest access option from Login screen ("Acessar sem conta")
  const [guestAccess, setGuestAccess] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('rollportal_guest_access_v1') === '1';
    } catch {
      return false;
    }
  });
  const guestAccessRef = useRef<boolean>(guestAccess);
  guestAccessRef.current = guestAccess;

  // RollPortal loading screen (shown during authenticated boot / post-login hydration ~7s)
  const [showIntroLoading, setShowIntroLoading] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('skipIntro') !== '1';
  });

  // Room entry loading screen (~5.5s with GM's campaign cover + "Sua aventura começa aqui!!")
  // Triggered when clicking "Entrar na sala" or "Continuar aventura" in the dashboard
  const [roomEntryLoading, setRoomEntryLoading] = useState<{
    roomCode: string;
    title: string;
    coverUrl: string;
  } | null>(null);

  // Configurable FPS Mode driven directly by Configurações -> Desempenho
  const fpsMode: FpsMode = resolveEffectiveFpsMode(userPreferences.performance);

  // Apply appearance, accessibility, and performance attributes to <html>
  useEffect(() => {
    applyUserPreferencesToDocument(userPreferences);
  }, [userPreferences]);

  const handleUpdateUserPreferences = useCallback(
    (nextPrefs: RollPortalUserPreferences) => {
      const sanitized = sanitizeUserPreferences(nextPrefs);
      setUserPreferences(sanitized);
      saveLocalUserPreferences(sanitized);
      setPlayersPanelOpen(sanitized.tabletop.startPlayersPanelOpen);
      setTopBarCollapsed(sanitized.tabletop.startTopBarCollapsed);

      const currentUser = auth.currentUser;
      if (currentUser) {
        setDoc(
          doc(db, 'users', currentUser.uid),
          sanitizeForFirestore({
            ownerId: currentUser.uid,
            preferences: sanitized,
            updatedAt: Date.now(),
          }),
          { merge: true }
        ).catch((err) => {
          handleFirestoreError(err, OperationType.WRITE, `users/${currentUser.uid}`);
        });
      }
    },
    []
  );

  // UI Navigation States:
  // Normal flow: Tela Inicial de Salas (`showRoomsScreen`) -> Campaign Hub (`showCampaignHub`) -> Mesa Tática
  const [showRoomsScreen, setShowRoomsScreen] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (
      params.get('autostart') === '1' ||
      params.get('tabletop') === '1' ||
      params.get('hub') === '1'
    ) {
      return false;
    }
    return true;
  });

  const [showCampaignHub, setShowCampaignHub] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1' || params.get('tabletop') === '1') return false;
    if (params.get('hub') === '1') return true;
    return false;
  });

  const [activeSheetModalId, setActiveSheetModalId] = useState<string | null>(null);
  const [activePlayingSheetId, setActivePlayingSheetId] = useState<string>(
    INITIAL_CAMPAIGN_STATE.fichas[0]?.id || 'char-elara'
  );
  const [damageHistory, setDamageHistory] = useState<DamageHistoryEntry[]>([]);
  const [sheetClaimError, setSheetClaimError] = useState<string>('');
  const [copiedTabletopCode, setCopiedTabletopCode] = useState<boolean>(false);

  const [userRole, setUserRoleState] = useState<'mestre' | 'jogador'>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('role') === 'jogador') return 'jogador';
    if (params.get('role') === 'mestre') return 'mestre';
    try {
      const savedRole = sessionStorage.getItem(USER_ROLE_STORAGE_KEY);
      if (savedRole === 'jogador' || savedRole === 'mestre') {
        return savedRole;
      }
    } catch {
      // ignore
    }
    return 'mestre';
  });

  const [userName, setUserName] = useState<string>('Phap La (you)');

  // Tabletop Tool & Viewport States
  const [activeMapTool, setActiveMapTool] = useState<ActiveMapTool>('hand');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 60, y: 40 });
  const [selectedTokenId, setSelectedTokenId] = useState<string | null>('tok-elara');
  const hoveredTokenIdRef = useRef<string | null>(null);
  const [damagePanelState, setDamagePanelState] = useState<{
    attackerTokenId: string | null;
    targetTokenId: string | null;
    lineId: string;
  } | null>(null);
  const damagePanelStateRef = useRef(damagePanelState);
  damagePanelStateRef.current = damagePanelState;
  const [activeBloodAlert, setActiveBloodAlert] = useState<BloodDamageAlertEvent | null>(null);
  const seenBloodAlertIdsRef = useRef<Set<string>>(new Set());
  const handleBloodOverlayDone = useCallback(() => {
    setActiveBloodAlert(null);
  }, []);
  const [healPanelState, setHealPanelState] = useState<{
    healerTokenId: string | null;
    targetTokenId: string | null;
    lineId: string;
  } | null>(null);
  const healPanelStateRef = useRef(healPanelState);
  healPanelStateRef.current = healPanelState;
  const [activeHealAlert, setActiveHealAlert] = useState<HealScreenAlertEvent | null>(null);
  const seenHealAlertIdsRef = useRef<Set<string>>(new Set());
  const handleHealOverlayDone = useCallback(() => {
    setActiveHealAlert(null);
  }, []);

  // Bottom Owlbear Dock States
  const [activeDockCategory, setActiveDockCategory] = useState<DockCategory | null>(null);
  const [dockSearchQuery, setDockSearchQuery] = useState<string>('');

  // Right Quest Portal Sidebar States
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(true);
  const [sidebarTab, setSidebarTab] = useState<
    'chat' | 'iniciativa' | 'musica' | 'fichas' | 'notas'
  >('chat');

  // Undo/Redo Drawing Stack & Single-Step Wall Batch Undo Stack (Ctrl+Z)
  const [redoDrawings, setRedoDrawings] = useState<MapDrawing[]>([]);
  const [wallUndoStack, setWallUndoStack] = useState<
    Array<{ sceneId: string; previousWalls: MapWallSegment[] }>
  >([]);

  // WebSocket & BroadcastChannel Real-Time Sync Refs
  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const isRemoteUpdateRef = useRef<boolean>(false);

  // Ephemeral Live Token Drag State (received from Firebase RTDB / BroadcastChannel / WS)
  const [remoteLiveDrags, setRemoteLiveDrags] = useState<Record<string, LiveTokenDragPacket>>({});
  // Online players presence map for the active room (never stores or exposes emails)
  const [remoteRoomPresences, setRemoteRoomPresences] = useState<
    Record<string, OnlinePlayerPresence>
  >({});
  const lastAcceptedPacketRef = useRef<Record<string, AcceptedPacketMeta>>({});
  const currentlyDraggingTokenIdRef = useRef<string | null>(null);
  const sessionIdRef = useRef<string>(sessionId);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  const sanitizedLocalUserName = useMemo(
    () => sanitizePlayerDisplayName(userName, 'Aventureiro'),
    [userName]
  );

  const onlinePlayersInRoom = useMemo(
    () =>
      mergeOnlinePlayers(
        {
          sessionId,
          nome: sanitizedLocalUserName,
          papel: userRole,
          fichaAtivaId: userRole === 'jogador' ? activePlayingSheetId : null,
          lastSeen: Date.now(),
        },
        remoteRoomPresences,
        Date.now(),
        ONLINE_PRESENCE_STALE_MS
      ),
    [sessionId, sanitizedLocalUserName, userRole, activePlayingSheetId, remoteRoomPresences]
  );

  const sheetAvailabilityList = useMemo(
    () => buildSheetAvailabilityList(campaign.fichas, sessionId),
    [campaign.fichas, sessionId]
  );

  // Keep activePlayingSheetId synchronized whenever a cloud campaign loads with different character sheets
  useEffect(() => {
    if (!campaign.fichas.length) return;
    if (campaign.fichas.some((f) => f.id === activePlayingSheetId)) return;
    const ownedByMe = campaign.fichas.find((f) => f.ocupadoPorSessionId === sessionId);
    const fallbackSheet =
      ownedByMe ||
      campaign.fichas.find((f) => !f.ehMestreOculto) ||
      campaign.fichas[0];
    if (fallbackSheet) {
      setActivePlayingSheetId(fallbackSheet.id);
    }
  }, [campaign.fichas, activePlayingSheetId, sessionId]);

  const activeScene: MapScene =
    campaign.cenas.find((c) => c.id === campaign.cenaAtivaId) || campaign.cenas[0];

  const openedSheetModal = activeSheetModalId
    ? campaign.fichas.find((f) => f.id === activeSheetModalId) || null
    : null;

  // Identify current turn participant & corresponding token on the active map
  const activeTurnParticipant =
    campaign.iniciativa.ativo && campaign.iniciativa.participantes.length > 0
      ? campaign.iniciativa.participantes[
          campaign.iniciativa.turnoIndice % campaign.iniciativa.participantes.length
        ] || null
      : null;

  const activeTurnToken = activeTurnParticipant
    ? activeScene.tokens.find(
        (t) =>
          (activeTurnParticipant.tokenId && t.id === activeTurnParticipant.tokenId) ||
          (activeTurnParticipant.fichaId && t.fichaId === activeTurnParticipant.fichaId) ||
          t.nome.toLowerCase() === activeTurnParticipant.nome.toLowerCase()
      ) || null
    : null;

  // Camera Focus Helper: smoothly centers viewport on a target token
  const focusCameraOnToken = useCallback(
    (token: MapToken | undefined | null) => {
      if (!token) return;
      const gridSize = activeScene.tamanhoGradePx || 64;
      const tokenCenterX = (token.x + token.larguraQuadrados / 2) * gridSize;
      const tokenCenterY = (token.y + token.alturaQuadrados / 2) * gridSize;
      const usableWidth = Math.max(360, window.innerWidth - (sidebarOpen ? 390 : 0));
      const usableHeight = Math.max(360, window.innerHeight);
      setPan({
        x: Math.round(usableWidth / 2 - tokenCenterX * zoom),
        y: Math.round(usableHeight / 2 - tokenCenterY * zoom),
      });
      setSelectedTokenId(token.id);
    },
    [activeScene.tamanhoGradePx, sidebarOpen, zoom]
  );

  // Automatically pan/focus everyone's screen when Initiative Turn changes!
  const lastFocusedTurnKeyRef = useRef<string>('');
  useEffect(() => {
    if (!campaign.iniciativa.ativo || !activeTurnParticipant || !activeTurnToken) {
      lastFocusedTurnKeyRef.current = '';
      return;
    }
    const turnKey = `${campaign.iniciativa.rodada}-${campaign.iniciativa.turnoIndice}-${activeTurnToken.id}`;
    if (lastFocusedTurnKeyRef.current !== turnKey) {
      lastFocusedTurnKeyRef.current = turnKey;
      focusCameraOnToken(activeTurnToken);
    }
  }, [
    campaign.iniciativa.ativo,
    campaign.iniciativa.rodada,
    campaign.iniciativa.turnoIndice,
    activeTurnParticipant,
    activeTurnToken,
    focusCameraOnToken,
  ]);

  // Role Change Handler: Freely switch between Mestre and Jogador without any blocking lock
  const handleChangeUserRole = (targetRole: 'mestre' | 'jogador') => {
    setUserRoleState(targetRole);
    try {
      sessionStorage.setItem(USER_ROLE_STORAGE_KEY, targetRole);
    } catch {
      // ignore
    }
    if (targetRole === 'mestre') {
      setCampaign((prev) => ({
        ...prev,
        mestreSessionId: sessionId,
        mestreNome: userName,
      }));
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'gm:claim', payload: { sessionId, userName } })
        );
      }
    } else {
      setActiveDockCategory(null);
      setSidebarTab((prev) => (prev === 'musica' ? 'chat' : prev));
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'gm:release', payload: { sessionId } })
        );
      }
    }
  };

  // Firebase Auth listener + Google Login / Logout handlers
  const prevAuthUidRef = useRef<string | null>(auth.currentUser?.uid || null);
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      const prevUid = prevAuthUidRef.current;
      const nextUid = u?.uid || null;
      prevAuthUidRef.current = nextUid;

      setFirebaseUser(u);
      setAuthInitialized(true);

      if (!u) {
        setRoomsHydrated(true);
        if (!isDirectTabletopLaunch && !isLocalDashboardPreview && !guestAccessRef.current) {
          setShowIntroLoading(false);
          setShowCampaignHub(false);
          setShowRoomsScreen(true);
        }
      } else {
        setGuestAccess(false);
        try {
          sessionStorage.removeItem('rollportal_guest_access_v1');
        } catch {
          // ignore
        }
        if (u.displayName) {
          setUserName(sanitizePlayerDisplayName(u.displayName, 'Aventureiro'));
        }
        // When transitioning from unauthenticated login screen -> signed in, show loading while rooms hydrate
        if (!prevUid && !isDirectTabletopLaunch) {
          const skipIntro = new URLSearchParams(window.location.search).get('skipIntro') === '1';
          setRoomsHydrated(false);
          setShowRoomsScreen(true);
          setShowCampaignHub(false);
          if (!skipIntro) {
            setShowIntroLoading(true);
          }
        }
      }
    });
    return () => unsubAuth();
  }, [isDirectTabletopLaunch, isLocalDashboardPreview]);

  const handleContinueWithoutAccount = () => {
    setAuthError('');
    guestAccessRef.current = true;
    setGuestAccess(true);
    try {
      sessionStorage.setItem('rollportal_guest_access_v1', '1');
    } catch {
      // ignore
    }
    setRoomsHydrated(true);
    setShowCampaignHub(false);
    setShowRoomsScreen(true);
    const skipIntro = new URLSearchParams(window.location.search).get('skipIntro') === '1';
    if (!skipIntro) {
      setShowIntroLoading(true);
    }
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuthError(`Aviso ao autenticar com Google: ${msg}`);
    }
  };

  const handleGoogleLogout = async () => {
    setAuthError('');
    guestAccessRef.current = false;
    setGuestAccess(false);
    try {
      sessionStorage.removeItem('rollportal_guest_access_v1');
    } catch {
      // ignore
    }
    try {
      if (auth.currentUser) {
        await logoutFirebase();
      }
      setShowCampaignHub(false);
      setShowRoomsScreen(true);
      setShowIntroLoading(false);
      setRoomEntryLoading(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuthError(`Erro ao sair: ${msg}`);
    }
  };

  // Real-time Firestore listener (onSnapshot) for User Rooms & Preferences (/users/{uid})
  useEffect(() => {
    if (!firebaseUser) return;
    const userDocPath = `users/${firebaseUser.uid}`;
    const userDocRef = doc(db, 'users', firebaseUser.uid);

    const unsub = onSnapshot(
      userDocRef,
      (snap) => {
        setRoomsHydrated(true);
        if (!snap.exists()) {
          // Seed initial user profile & rooms in Firestore
          saveOwlbearRooms(owlbearRooms);
          return;
        }
        const data = snap.data();
        if (Array.isArray(data.rooms) && data.rooms.length > 0) {
          const { cleaned, didChange } = sanitizeSavedRoomsList(
            data.rooms as OwlbearRoomItem[]
          );
          setOwlbearRooms(cleaned);
          if (didChange) {
            saveOwlbearRooms(cleaned);
          }
        }
        if (data.preferences && typeof data.preferences === 'object') {
          const syncedPrefs = sanitizeUserPreferences(data.preferences);
          setUserPreferences(syncedPrefs);
          saveLocalUserPreferences(syncedPrefs);
        }
      },
      (err) => {
        setRoomsHydrated(true);
        handleFirestoreError(err, OperationType.GET, userDocPath);
      }
    );

    return () => unsub();
  }, [firebaseUser]);

  // Real-time Firestore listener (onSnapshot) for active Campaign Room (/campaigns/{codigoSala})
  const isFirestoreCampaignSnapshotRef = useRef<boolean>(false);
  const lastLocalCampaignWriteTsRef = useRef<number>(0);
  const lastLocalMutationTsRef = useRef<number>(0);
  const lastPersistedMutationTsRef = useRef<number>(0);
  const lastServerUpdatedAtRef = useRef<number>(0);
  const roomOwnerIdRef = useRef<string | null>(null);
  const roomHydratedFromCloudRef = useRef<boolean>(!auth.currentUser);
  const pendingRoleOnHydrateRef = useRef<'mestre' | 'jogador' | null>(null);
  const activeRoomCodeRef = useRef<string>(campaign.codigoSala);
  const activeSceneIdRef = useRef<string>(activeScene.id);
  const firebaseUserRef = useRef<FirebaseUser | null>(firebaseUser);
  const userRoleRef = useRef<'mestre' | 'jogador'>(userRole);
  const userNameRef = useRef<string>(userName);
  const latestCampaignRef = useRef<CampaignState>(campaign);
  const campaignRef = latestCampaignRef;
  const activePlayingSheetIdRef = useRef<string | null>(activePlayingSheetId);
  const onlinePlayerCountRef = useRef<number>(onlinePlayersInRoom.length);
  const onlinePlayersRef = useRef<OnlinePlayerPresence[]>(onlinePlayersInRoom);

  activeRoomCodeRef.current = campaign.codigoSala;
  activeSceneIdRef.current = activeScene.id;
  firebaseUserRef.current = firebaseUser;
  userRoleRef.current = userRole;
  userNameRef.current = userName;
  latestCampaignRef.current = campaign;
  activePlayingSheetIdRef.current = activePlayingSheetId;
  onlinePlayerCountRef.current = onlinePlayersInRoom.length;
  onlinePlayersRef.current = onlinePlayersInRoom;

  const localTokenCommitsRef = useRef<
    Record<
      string,
      {
        sceneId: string;
        x: number;
        y: number;
        memoriaExplorada?: ExploredFogCircle[];
        ts: number;
      }
    >
  >({});

  // Ensures any incoming snapshot or broadcast never reverts a token currently being dragged or dropped within the last 1.6s
  const preserveRecentLocalTokens = useCallback((scenes: MapScene[]): MapScene[] => {
    const now = Date.now();
    const activeDragId = currentlyDraggingTokenIdRef.current;
    const commits = localTokenCommitsRef.current;
    return scenes.map((sc) => ({
      ...sc,
      tokens: sc.tokens.map((tok) => {
        const recent = commits[tok.id];
        if (
          recent &&
          recent.sceneId === sc.id &&
          (tok.id === activeDragId || now - recent.ts < 1600)
        ) {
          return {
            ...tok,
            x: recent.x,
            y: recent.y,
            memoriaExplorada: recent.memoriaExplorada ?? tok.memoriaExplorada,
          };
        }
        return tok;
      }),
    }));
  }, []);

  useEffect(() => {
    if (!firebaseUser || !campaign.codigoSala) {
      roomHydratedFromCloudRef.current = true;
      return;
    }

    const roomCode = campaign.codigoSala;
    const roomDocPath = `campaigns/${roomCode}`;
    const roomDocRef = doc(db, 'campaigns', roomCode);
    let cancelled = false;

    roomHydratedFromCloudRef.current = false;
    lastServerUpdatedAtRef.current = 0;
    roomOwnerIdRef.current = null;

    const unsub = onSnapshot(
      roomDocRef,
      (snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          roomHydratedFromCloudRef.current = true;
          // Seed brand-new room document to Firestore if we are the GM
          if (userRoleRef.current === 'mestre') {
            const seedCampaign = latestCampaignRef.current;
            if (seedCampaign.codigoSala === roomCode) {
              const { compactCampaign, extractedMedia } = dehydrateCampaignMedia(
                seedCampaign,
                mediaReverseCache
              );
              const writeTs = Date.now();
              lastLocalCampaignWriteTsRef.current = writeTs;
              lastServerUpdatedAtRef.current = writeTs;
              saveMediaDocsToFirestore(extractedMedia)
                .then(() =>
                  setDoc(
                    roomDocRef,
                    sanitizeForFirestore({
                      ownerId: firebaseUser.uid,
                      updatedBySessionId: sessionIdRef.current,
                      codigoSala: roomCode,
                      nomeCampanha: seedCampaign.nomeCampanha,
                      campaign: compactCampaign,
                      updatedAt: writeTs,
                    }),
                    { merge: true }
                  )
                )
                .catch((err) => {
                  handleFirestoreError(err, OperationType.WRITE, roomDocPath);
                });
            }
          }
          return;
        }

        // Ignore our own local latency-compensated echo so it never interrupts an active drag or edit!
        if (snap.metadata.hasPendingWrites) return;

        const data = snap.data();
        if (typeof data.ownerId === 'string' && data.ownerId) {
          roomOwnerIdRef.current = data.ownerId;
        }

        const remoteCampaign = data.campaign as CampaignState | undefined;
        if (
          !remoteCampaign ||
          !Array.isArray(remoteCampaign.cenas) ||
          !Array.isArray(remoteCampaign.fichas)
        ) {
          roomHydratedFromCloudRef.current = true;
          return;
        }

        const wasInitialHydration = !roomHydratedFromCloudRef.current;
        roomHydratedFromCloudRef.current = true;

        const hasPendingLocalEdit =
          lastLocalMutationTsRef.current > lastPersistedMutationTsRef.current;
        const isOwnRecentEcho =
          !wasInitialHydration &&
          data.updatedBySessionId === sessionIdRef.current &&
          (hasPendingLocalEdit || Date.now() - lastLocalCampaignWriteTsRef.current < 4500);

        const { cleaned, didChange: legacyWasCleaned } =
          sanitizeLegacyCampaignState(remoteCampaign);

        if (isOwnRecentEcho && !legacyWasCleaned) {
          if (typeof data.updatedAt === 'number' && data.updatedAt > lastServerUpdatedAtRef.current) {
            lastServerUpdatedAtRef.current = data.updatedAt;
          }
          return;
        }

        // Reject out-of-order older snapshots so tokens & maps never teleport backwards!
        if (typeof data.updatedAt === 'number') {
          if (!wasInitialHydration && data.updatedAt < lastServerUpdatedAtRef.current) {
            return;
          }
          lastServerUpdatedAtRef.current = data.updatedAt;
        }

        const { hydrated: hydratedCampaign, missingIds } = hydrateCampaignMedia(
          cleaned,
          mediaMemoryCache
        );

        let nextFichas = hydratedCampaign.fichas;
        let shouldPersistPlayerClaim = false;
        if (pendingRoleOnHydrateRef.current === 'jogador') {
          pendingRoleOnHydrateRef.current = null;
          const alreadyOwned = hydratedCampaign.fichas.find(
            (f) => f.ocupadoPorSessionId === sessionIdRef.current
          );
          const targetSheet =
            alreadyOwned ||
            hydratedCampaign.fichas.find(
              (f) =>
                !f.ehMestreOculto &&
                (!f.ocupadoPorSessionId || f.ocupadoPorSessionId === sessionIdRef.current)
            );
          if (targetSheet) {
            setActivePlayingSheetId(targetSheet.id);
            const claimRes = claimCharacterSheetForPlayer(
              hydratedCampaign.fichas,
              targetSheet.id,
              sessionIdRef.current,
              userNameRef.current,
              'jogador'
            );
            if (claimRes.claimed) {
              nextFichas = claimRes.updatedSheets;
              shouldPersistPlayerClaim = !alreadyOwned;
            }
          }
        } else if (wasInitialHydration) {
          pendingRoleOnHydrateRef.current = null;
        }

        isFirestoreCampaignSnapshotRef.current = true;
        isRemoteUpdateRef.current = true;
        setCampaign((prev) => ({
          ...hydratedCampaign,
          fichas: nextFichas,
          cenas: preserveRecentLocalTokens(hydratedCampaign.cenas),
          logsCombate:
            Array.isArray(hydratedCampaign.logsCombate) &&
            hydratedCampaign.logsCombate.length > 0
              ? hydratedCampaign.logsCombate
              : prev.logsCombate,
        }));

        if (hydratedCampaign.ultimoAlertaSangue) {
          const incomingAlert = hydratedCampaign.ultimoAlertaSangue;
          if (wasInitialHydration && Date.now() - incomingAlert.ts > 8000) {
            seenBloodAlertIdsRef.current.add(incomingAlert.id);
          } else {
            maybeTriggerLocalBloodOverlay(incomingAlert, {
              ...hydratedCampaign,
              fichas: nextFichas,
            });
          }
        }
        if (hydratedCampaign.ultimoAlertaCura) {
          const incomingHeal = hydratedCampaign.ultimoAlertaCura;
          if (wasInitialHydration && Date.now() - incomingHeal.ts > 8000) {
            seenHealAlertIdsRef.current.add(incomingHeal.id);
          } else {
            maybeTriggerLocalHealOverlay(incomingHeal, {
              ...hydratedCampaign,
              fichas: nextFichas,
            });
          }
        }

        // Fetch any externalized map/token images in parallel and hydrate seamlessly once downloaded
        if (missingIds.length > 0) {
          Promise.all(missingIds.map((id) => fetchMediaDocFromFirestore(id))).then(() => {
            if (cancelled || activeRoomCodeRef.current !== roomCode) return;
            isFirestoreCampaignSnapshotRef.current = true;
            isRemoteUpdateRef.current = true;
            setCampaign((prev) => {
              if (prev.codigoSala !== roomCode) return prev;
              const { hydrated: resolved } = hydrateCampaignMedia(
                prev,
                mediaMemoryCache
              );
              return resolved;
            });
            window.setTimeout(() => {
              isRemoteUpdateRef.current = false;
              isFirestoreCampaignSnapshotRef.current = false;
            }, 25);
          });
        }

        if (shouldPersistPlayerClaim) {
          lastLocalMutationTsRef.current = Date.now();
        }

        // Permanently persist the sanitized state back to Firestore if legacy demo items/walls were removed!
        if (legacyWasCleaned) {
          const { compactCampaign, extractedMedia } = dehydrateCampaignMedia(
            cleaned,
            mediaReverseCache
          );
          const cleanTs = Date.now();
          lastLocalCampaignWriteTsRef.current = cleanTs;
          saveMediaDocsToFirestore(extractedMedia)
            .then(() =>
              setDoc(
                roomDocRef,
                sanitizeForFirestore({
                  ownerId: roomOwnerIdRef.current || firebaseUser.uid,
                  updatedBySessionId: sessionIdRef.current,
                  codigoSala: cleaned.codigoSala,
                  nomeCampanha: cleaned.nomeCampanha,
                  campaign: compactCampaign,
                  updatedAt: cleanTs,
                }),
                { merge: true }
              )
            )
            .catch(() => {});
        }

        window.setTimeout(() => {
          isRemoteUpdateRef.current = false;
          isFirestoreCampaignSnapshotRef.current = false;
        }, 25);
      },
      (err) => {
        roomHydratedFromCloudRef.current = true;
        handleFirestoreError(err, OperationType.GET, roomDocPath);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [firebaseUser, campaign.codigoSala, preserveRecentLocalTokens]);

  // Debounced Firestore write (setDoc) ONLY after room hydration and ONLY on genuine local mutations!
  // Heavy base64 maps/tokens are automatically externalized into campaigns/__media_{hash} so the main
  // room document NEVER exceeds Firestore's 1 MiB limit and maps/tokens never fail to save or revert!
  useEffect(() => {
    if (
      !firebaseUser ||
      !campaign.codigoSala ||
      !roomHydratedFromCloudRef.current ||
      isFirestoreCampaignSnapshotRef.current ||
      lastLocalMutationTsRef.current <= lastPersistedMutationTsRef.current
    ) {
      return;
    }
    const mutationToPersist = lastLocalMutationTsRef.current;
    const roomCodeSnap = campaign.codigoSala;
    const campaignSnapshot = campaign;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      if (cancelled || activeRoomCodeRef.current !== roomCodeSnap) return;
      (async () => {
        try {
          lastPersistedMutationTsRef.current = mutationToPersist;
          lastLocalCampaignWriteTsRef.current = Date.now();

          const { compactCampaign, extractedMedia } = dehydrateCampaignMedia(
            campaignSnapshot,
            mediaReverseCache
          );
          await saveMediaDocsToFirestore(extractedMedia);
          if (cancelled || activeRoomCodeRef.current !== roomCodeSnap) return;

          const writeTs = Date.now();
          lastLocalCampaignWriteTsRef.current = writeTs;
          if (writeTs > lastServerUpdatedAtRef.current) {
            lastServerUpdatedAtRef.current = writeTs;
          }

          const roomDocPath = `campaigns/${roomCodeSnap}`;
          const roomDocRef = doc(db, 'campaigns', roomCodeSnap);
          await setDoc(
            roomDocRef,
            sanitizeForFirestore({
              ownerId: roomOwnerIdRef.current || firebaseUser.uid,
              updatedBySessionId: sessionIdRef.current,
              codigoSala: roomCodeSnap,
              nomeCampanha: campaignSnapshot.nomeCampanha,
              campaign: compactCampaign,
              updatedAt: writeTs,
            }),
            { merge: true }
          );
          lastLocalCampaignWriteTsRef.current = Date.now();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `campaigns/${roomCodeSnap}`);
        }
      })();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [campaign, firebaseUser]);

  // Sync state to BroadcastChannel + WebSocket (Firestore is persisted asynchronously above for locked Unlimited FPS)
  const commitCampaignState = (updater: (prev: CampaignState) => CampaignState) => {
    lastLocalMutationTsRef.current = Date.now();
    setCampaign((prev) => {
      const next = updater(prev);
      next.nomesCampanha = syncCampaignCharacterNames(next.nomesCampanha || [], next.fichas || []);
      const roomCode = next.codigoSala || activeRoomCodeRef.current;
      if (!isRemoteUpdateRef.current) {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'campaign:update', roomCode, payload: next })
          );
        }
        if (bcRef.current) {
          bcRef.current.postMessage({ type: 'campaign:state', roomCode, payload: next });
        }
      }
      return next;
    });
  };

  // Single-step Undo for Wall Batches & Manual Wall edits (Ctrl+Z)
  const handleUndoWalls = useCallback(() => {
    if (userRole !== 'mestre') return;
    setWallUndoStack((prevStack) => {
      if (prevStack.length === 0) return prevStack;
      const lastEntry = prevStack[prevStack.length - 1];
      commitCampaignState((prev) => ({
        ...prev,
        cenas: prev.cenas.map((c) =>
          c.id === lastEntry.sceneId
            ? { ...c, paredes: lastEntry.previousWalls }
            : c
        ),
      }));
      return prevStack.slice(0, -1);
    });
  }, [userRole]);

  const broadcastDamageTargetLine = useCallback((line: ActiveDamageTargetLine) => {
    const roomCode = activeRoomCodeRef.current;
    if (bcRef.current) {
      bcRef.current.postMessage({ type: 'damage:target_line', roomCode, payload: line });
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: 'damage:target_line', roomCode, payload: line })
      );
    }
  }, []);

  const broadcastDamageTargetClear = useCallback(
    (filter: { lineId?: string; ownerSessionId?: string; tokenId?: string }) => {
      const roomCode = activeRoomCodeRef.current;
      if (bcRef.current) {
        bcRef.current.postMessage({ type: 'damage:target_clear', roomCode, payload: filter });
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'damage:target_clear', roomCode, payload: filter })
        );
      }
    },
    []
  );

  const maybeTriggerLocalBloodOverlay = useCallback(
    (alert: BloodDamageAlertEvent, overrideCampaign?: CampaignState) => {
      if (!alert?.id || alert.totalDamage <= 0) return;
      if (Date.now() - alert.ts > 15000) return;
      if (seenBloodAlertIdsRef.current.has(alert.id)) return;
      seenBloodAlertIdsRef.current.add(alert.id);
      if (seenBloodAlertIdsRef.current.size > 60) {
        const recent = Array.from(seenBloodAlertIdsRef.current).slice(-30);
        seenBloodAlertIdsRef.current = new Set(recent);
      }

      const normalizeName = (value?: string | null) =>
        (value || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();

      const snap = overrideCampaign || campaignRef.current;
      const scene = snap.cenas.find((c) => c.id === alert.sceneId) || snap.cenas[0];
      const targetToken = scene?.tokens.find((t) => t.id === alert.targetTokenId) || null;
      const fichaId = alert.targetFichaId || targetToken?.fichaId;
      const targetNameNorm = normalizeName(alert.targetName || targetToken?.nome);
      const targetSheet =
        (fichaId ? snap.fichas.find((f) => f.id === fichaId) || null : null) ||
        (targetNameNorm
          ? snap.fichas.find(
              (f) => !f.ehMestreOculto && normalizeName(f.nomePersonagem) === targetNameNorm
            ) || null
          : null);

      const activeSheet = snap.fichas.find((f) => f.id === activePlayingSheetIdRef.current) || null;
      const otherOnlineClaimedSheetIds = onlinePlayersRef.current
        .filter((p) => p.sessionId !== sessionIdRef.current && Boolean(p.fichaAtivaId))
        .map((p) => p.fichaAtivaId as string);

      if (
        shouldShowBloodOverlayForViewer({
          alert,
          targetToken,
          targetSheet,
          viewerSessionId: sessionIdRef.current,
          viewerRole: userRoleRef.current,
          activePlayingSheetId: activePlayingSheetIdRef.current,
          activePlayingSheetName: activeSheet?.nomePersonagem || null,
          onlinePlayerCount: onlinePlayerCountRef.current,
          otherOnlineClaimedSheetIds,
        })
      ) {
        setActiveBloodAlert(alert);
      }
    },
    []
  );

  const handleCloseDamagePanel = useCallback(() => {
    const prev = damagePanelStateRef.current;
    if (prev?.lineId) {
      const filter = { lineId: prev.lineId, ownerSessionId: sessionIdRef.current };
      commitCampaignState((curr) => ({
        ...curr,
        linhasAlvoAtivas: removeActiveTargetLines(curr.linhasAlvoAtivas, filter),
      }));
      broadcastDamageTargetClear(filter);
    }
    setDamagePanelState(null);
  }, [broadcastDamageTargetClear]);

  const publishActiveDamagePair = useCallback(
    (lineId: string, attackerTokenId: string | null, targetTokenId: string | null) => {
      const snap = campaignRef.current;
      const activeSc =
        snap.cenas.find((c) => c.id === snap.cenaAtivaId) || snap.cenas[0];
      if (!activeSc) return;
      if (!attackerTokenId || !targetTokenId || attackerTokenId === targetTokenId) {
        const filter = { lineId, ownerSessionId: sessionIdRef.current };
        commitCampaignState((curr) => ({
          ...curr,
          linhasAlvoAtivas: removeActiveTargetLines(curr.linhasAlvoAtivas, filter),
        }));
        broadcastDamageTargetClear(filter);
        return;
      }
      const line: ActiveDamageTargetLine = {
        id: lineId,
        sceneId: activeSc.id,
        attackerTokenId,
        targetTokenId,
        ownerSessionId: sessionIdRef.current,
        ownerName: userNameRef.current,
        color: '#C43E37',
        createdAt: Date.now(),
      };
      commitCampaignState((curr) => ({
        ...curr,
        linhasAlvoAtivas: upsertActiveTargetLine(curr.linhasAlvoAtivas, line),
      }));
      broadcastDamageTargetLine(line);
    },
    [broadcastDamageTargetClear, broadcastDamageTargetLine]
  );

  const broadcastHealTargetLine = useCallback((line: ActiveHealTargetLine) => {
    const roomCode = activeRoomCodeRef.current;
    if (bcRef.current) {
      bcRef.current.postMessage({ type: 'heal:target_line', roomCode, payload: line });
    }
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'heal:target_line', roomCode, payload: line }));
    }
  }, []);

  const broadcastHealTargetClear = useCallback(
    (filter: { lineId?: string; ownerSessionId?: string; tokenId?: string }) => {
      const roomCode = activeRoomCodeRef.current;
      if (bcRef.current) {
        bcRef.current.postMessage({ type: 'heal:target_clear', roomCode, payload: filter });
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'heal:target_clear', roomCode, payload: filter })
        );
      }
    },
    []
  );

  const maybeTriggerLocalHealOverlay = useCallback(
    (alert: HealScreenAlertEvent, overrideCampaign?: CampaignState) => {
      if (!alert?.id || Math.max(alert.healedAmount || 0, alert.rawHeal || 0) <= 0) return;
      if (Date.now() - alert.ts > 15000) return;
      if (seenHealAlertIdsRef.current.has(alert.id)) return;
      seenHealAlertIdsRef.current.add(alert.id);
      if (seenHealAlertIdsRef.current.size > 60) {
        const recent = Array.from(seenHealAlertIdsRef.current).slice(-30);
        seenHealAlertIdsRef.current = new Set(recent);
      }

      const normalizeName = (value?: string | null) =>
        (value || '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();

      const snap = overrideCampaign || campaignRef.current;
      const scene = snap.cenas.find((c) => c.id === alert.sceneId) || snap.cenas[0];
      const targetToken = scene?.tokens.find((t) => t.id === alert.targetTokenId) || null;
      const fichaId = alert.targetFichaId || targetToken?.fichaId;
      const targetNameNorm = normalizeName(alert.targetName || targetToken?.nome);
      const targetSheet =
        (fichaId ? snap.fichas.find((f) => f.id === fichaId) || null : null) ||
        (targetNameNorm
          ? snap.fichas.find(
              (f) => !f.ehMestreOculto && normalizeName(f.nomePersonagem) === targetNameNorm
            ) || null
          : null);

      const activeSheet = snap.fichas.find((f) => f.id === activePlayingSheetIdRef.current) || null;
      const otherOnlineClaimedSheetIds = onlinePlayersRef.current
        .filter((p) => p.sessionId !== sessionIdRef.current && Boolean(p.fichaAtivaId))
        .map((p) => p.fichaAtivaId as string);

      if (
        shouldShowHealOverlayForViewer({
          alert,
          targetToken,
          targetSheet,
          viewerSessionId: sessionIdRef.current,
          viewerRole: userRoleRef.current,
          activePlayingSheetId: activePlayingSheetIdRef.current,
          activePlayingSheetName: activeSheet?.nomePersonagem || null,
          onlinePlayerCount: onlinePlayerCountRef.current,
          otherOnlineClaimedSheetIds,
        })
      ) {
        setActiveHealAlert(alert);
      }
    },
    []
  );

  const handleCloseHealPanel = useCallback(() => {
    const prev = healPanelStateRef.current;
    if (prev?.lineId) {
      const filter = { lineId: prev.lineId, ownerSessionId: sessionIdRef.current };
      commitCampaignState((curr) => ({
        ...curr,
        linhasCuraAtivas: removeActiveHealLines(curr.linhasCuraAtivas, filter),
      }));
      broadcastHealTargetClear(filter);
    }
    setHealPanelState(null);
  }, [broadcastHealTargetClear]);

  const publishActiveHealPair = useCallback(
    (lineId: string, healerTokenId: string | null, targetTokenId: string | null) => {
      const snap = campaignRef.current;
      const activeSc =
        snap.cenas.find((c) => c.id === snap.cenaAtivaId) || snap.cenas[0];
      if (!activeSc) return;
      if (!targetTokenId) {
        const filter = { lineId, ownerSessionId: sessionIdRef.current };
        commitCampaignState((curr) => ({
          ...curr,
          linhasCuraAtivas: removeActiveHealLines(curr.linhasCuraAtivas, filter),
        }));
        broadcastHealTargetClear(filter);
        return;
      }
      const line: ActiveHealTargetLine = {
        id: lineId,
        sceneId: activeSc.id,
        healerTokenId,
        targetTokenId,
        ownerSessionId: sessionIdRef.current,
        ownerName: userNameRef.current,
        createdAt: Date.now(),
      };
      commitCampaignState((curr) => ({
        ...curr,
        linhasCuraAtivas: upsertActiveHealLine(curr.linhasCuraAtivas, line),
      }));
      broadcastHealTargetLine(line);
    },
    [broadcastHealTargetClear, broadcastHealTargetLine]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape' && damagePanelState) {
        e.preventDefault();
        handleCloseDamagePanel();
        return;
      }

      if (e.key === 'Escape' && healPanelState) {
        e.preventDefault();
        handleCloseHealPanel();
        return;
      }

      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'z' &&
        !e.shiftKey &&
        userRole === 'mestre' &&
        wallUndoStack.length > 0
      ) {
        if (isTyping) return;
        e.preventDefault();
        handleUndoWalls();
        return;
      }

      if (
        !isTyping &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !showRoomsScreen &&
        !showCampaignHub &&
        !roomEntryLoading &&
        e.key.toLowerCase() === 't'
      ) {
        const snap = campaignRef.current;
        const activeSc =
          snap.cenas.find((c) => c.id === snap.cenaAtivaId) || snap.cenas[0];
        if (!activeSc) return;
        const { attackerTokenId, targetTokenId } = resolveInitialAttackerAndTarget(
          activeSc.tokens.filter((t) => !t.ehFonteDeLuz),
          selectedTokenId,
          hoveredTokenIdRef.current,
          activePlayingSheetIdRef.current
        );
        if (!targetTokenId && !attackerTokenId) return;
        e.preventDefault();
        if (healPanelStateRef.current) {
          handleCloseHealPanel();
        }
        const lineId =
          damagePanelState?.lineId || `tgt-${sessionIdRef.current}-${Date.now()}`;
        setDamagePanelState({ attackerTokenId, targetTokenId, lineId });
        publishActiveDamagePair(lineId, attackerTokenId, targetTokenId);
        return;
      }

      if (
        !isTyping &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !showRoomsScreen &&
        !showCampaignHub &&
        !roomEntryLoading &&
        e.key.toLowerCase() === 'r'
      ) {
        const snap = campaignRef.current;
        const activeSc =
          snap.cenas.find((c) => c.id === snap.cenaAtivaId) || snap.cenas[0];
        if (!activeSc) return;
        const { healerTokenId, targetTokenId } = resolveInitialHealerAndTarget(
          activeSc.tokens.filter((t) => !t.ehFonteDeLuz),
          selectedTokenId,
          hoveredTokenIdRef.current,
          activePlayingSheetIdRef.current
        );
        if (!targetTokenId) return;
        e.preventDefault();
        if (damagePanelStateRef.current) {
          handleCloseDamagePanel();
        }
        const lineId =
          healPanelState?.lineId || `heal-${sessionIdRef.current}-${Date.now()}`;
        setHealPanelState({ healerTokenId, targetTokenId, lineId });
        publishActiveHealPair(lineId, healerTokenId, targetTokenId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    userRole,
    wallUndoStack.length,
    handleUndoWalls,
    damagePanelState,
    handleCloseDamagePanel,
    publishActiveDamagePair,
    healPanelState,
    handleCloseHealPanel,
    publishActiveHealPair,
    selectedTokenId,
    showRoomsScreen,
    showCampaignHub,
    roomEntryLoading,
  ]);

  /**
   * Section 7: Isolated pushRoll(entry) function.
   * Appends the roll entry to the table state and broadcasts it over the real-time sync channel.
   */
  const pushRoll = (entry: CombatLogEntry) => {
    lastLocalMutationTsRef.current = Date.now();
    const roomCode = activeRoomCodeRef.current;
    setCampaign((prev) => {
      if (prev.logsCombate.some((l) => l.id === entry.id)) return prev;
      return {
        ...prev,
        logsCombate: [entry, ...prev.logsCombate].slice(0, 40),
      };
    });

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'roll:push', roomCode, payload: entry }));
    }
    if (bcRef.current) {
      bcRef.current.postMessage({ type: 'roll:pushed', roomCode, payload: entry });
    }
  };

  // Process incoming ephemeral live token drag packet (validates scene, echo, sequence, and staleness)
  const handleIncomingLivePacket = useCallback((packet: LiveTokenDragPacket) => {
    if (packet.sceneId && packet.sceneId !== activeSceneIdRef.current) {
      return;
    }
    const myMoverId = sessionIdRef.current;
    const myDraggingTokenId = currentlyDraggingTokenIdRef.current;
    const lastAccepted = lastAcceptedPacketRef.current[packet.tokenId] || null;

    if (!shouldAcceptRemoteLivePacket(packet, myMoverId, myDraggingTokenId, lastAccepted)) {
      return;
    }

    // Clear any local commit lock for this token because another window/player is now moving it!
    delete localTokenCommitsRef.current[packet.tokenId];

    lastAcceptedPacketRef.current[packet.tokenId] = {
      movedBy: packet.movedBy,
      seq: packet.seq,
      ts: packet.ts,
    };

    setRemoteLiveDrags((prev) => ({
      ...prev,
      [packet.tokenId]: packet,
    }));
  }, []);

  const handleRemoteTokenDragCleared = useCallback((tokenId: string) => {
    delete lastAcceptedPacketRef.current[tokenId];
    setRemoteLiveDrags((prev) => {
      if (!(tokenId in prev)) return prev;
      const next = { ...prev };
      delete next[tokenId];
      return next;
    });
  }, []);

  // Subscribe to Firebase Realtime Database + Firestore Live-Drag fallback (/live/{roomCode}/{sceneId})
  // CRITICAL: depends on `firebaseUser` so subscription activates immediately once Firebase Auth resolves!
  useEffect(() => {
    if (!campaign.codigoSala || !activeScene.id) return;
    setRemoteLiveDrags({});
    const unsubLive = firebaseUser
      ? subscribeToRoomLiveTokens(
          campaign.codigoSala,
          activeScene.id,
          handleIncomingLivePacket,
          handleRemoteTokenDragCleared
        )
      : () => {};

    const pruneTimer = window.setInterval(() => {
      const now = Date.now();
      setRemoteLiveDrags((prev) => {
        let changed = false;
        const next: Record<string, LiveTokenDragPacket> = {};
        for (const [tokenId, pkt] of Object.entries(prev)) {
          if (now - pkt.ts <= STALE_DRAG_TIMEOUT_MS) {
            next[tokenId] = pkt;
          } else {
            delete lastAcceptedPacketRef.current[tokenId];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);

    return () => {
      unsubLive();
      window.clearInterval(pruneTimer);
    };
  }, [
    firebaseUser,
    campaign.codigoSala,
    activeScene.id,
    handleIncomingLivePacket,
    handleRemoteTokenDragCleared,
  ]);

  // Real-time online players presence heartbeat & subscription (privacy-safe: zero emails)
  useEffect(() => {
    const roomCode = campaign.codigoSala;
    if (!roomCode) return;

    const buildLocalPresence = (): OnlinePlayerPresence => ({
      sessionId,
      nome: sanitizePlayerDisplayName(userName, 'Aventureiro'),
      papel: userRole,
      fichaAtivaId: userRole === 'jogador' ? activePlayingSheetId : null,
      lastSeen: Date.now(),
    });

    const emitPresence = () => {
      const payload = buildLocalPresence();
      if (firebaseUser) {
        publishRoomPresence(roomCode, payload);
      }
      if (bcRef.current) {
        try {
          bcRef.current.postMessage({
            type: 'presence:ping',
            roomCode,
            payload,
          });
        } catch {
          // ignore
        }
      }
    };

    emitPresence();
    const unsubPresence = firebaseUser
      ? subscribeToRoomPresence(roomCode, (remoteMap) => {
          setRemoteRoomPresences((prev) => ({
            ...prev,
            ...remoteMap,
          }));
        })
      : () => {};

    const heartbeatId = window.setInterval(() => {
      emitPresence();
      const now = Date.now();
      setRemoteRoomPresences((prev) => {
        let changed = false;
        const next: Record<string, OnlinePlayerPresence> = {};
        for (const [sid, p] of Object.entries(prev)) {
          if (now - p.lastSeen <= ONLINE_PRESENCE_STALE_MS) {
            next[sid] = p;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 15000);

    const handleBeforeUnload = () => {
      if (firebaseUser) {
        clearRoomPresence(roomCode, sessionId);
      }
      if (bcRef.current) {
        try {
          bcRef.current.postMessage({
            type: 'presence:leave',
            roomCode,
            payload: { sessionId },
          });
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.clearInterval(heartbeatId);
      unsubPresence();
      handleBeforeUnload();
    };
  }, [firebaseUser, campaign.codigoSala, sessionId, userName, userRole, activePlayingSheetId]);

  // Re-register room on WebSocket whenever user switches room
  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && campaign.codigoSala) {
      wsRef.current.send(
        JSON.stringify({
          type: 'session:register',
          roomCode: campaign.codigoSala,
          payload: {
            sessionId: sessionIdRef.current,
            userName: userNameRef.current,
            requestedRole: userRoleRef.current,
            roomCode: campaign.codigoSala,
          },
        })
      );
    }
  }, [campaign.codigoSala]);

  // Connect to Real-Time WebSocket + BroadcastChannel (strictly scoped by roomCode)
  useEffect(() => {
    const matchesCurrentRoom = (msgRoomCode?: unknown): boolean => {
      if (typeof msgRoomCode !== 'string' || !msgRoomCode.trim()) return true;
      return msgRoomCode.trim().toUpperCase() === activeRoomCodeRef.current.trim().toUpperCase();
    };

    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('owlbear_quest_vtt_channel');
      bc.onmessage = (ev) => {
        const msgRoom = ev.data?.roomCode || ev.data?.payload?.codigoSala || ev.data?.payload?.roomCode;
        if (!matchesCurrentRoom(msgRoom)) return;

        if (ev.data?.type === 'presence:ping' && ev.data.payload?.sessionId) {
          const incoming = ev.data.payload as OnlinePlayerPresence;
          if (incoming.sessionId !== sessionIdRef.current) {
            setRemoteRoomPresences((prev) => ({
              ...prev,
              [incoming.sessionId]: {
                ...incoming,
                nome: sanitizePlayerDisplayName(incoming.nome),
                lastSeen: Date.now(),
              },
            }));
          }
        } else if (ev.data?.type === 'presence:leave' && ev.data.payload?.sessionId) {
          const leftSid = ev.data.payload.sessionId as string;
          setRemoteRoomPresences((prev) => {
            if (!(leftSid in prev)) return prev;
            const next = { ...prev };
            delete next[leftSid];
            return next;
          });
        } else if (ev.data?.type === 'token:live_drag' && ev.data.payload) {
          handleIncomingLivePacket(ev.data.payload as LiveTokenDragPacket);
        } else if (ev.data?.type === 'token:live_clear' && ev.data.payload?.tokenId) {
          handleRemoteTokenDragCleared(ev.data.payload.tokenId);
        } else if (ev.data?.type === 'token:moved' && ev.data.payload) {
          const { sceneId, tokenId, x, y, memoriaExplorada } = ev.data.payload;
          delete localTokenCommitsRef.current[tokenId];
          isRemoteUpdateRef.current = true;
          isFirestoreCampaignSnapshotRef.current = true;
          setCampaign((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === sceneId
                ? {
                    ...c,
                    tokens: c.tokens.map((t) =>
                      t.id === tokenId
                        ? {
                            ...t,
                            x,
                            y,
                            memoriaExplorada:
                              memoriaExplorada ??
                              recordTokenFogMemoryPath(
                                t.memoriaExplorada,
                                { ...t, x, y },
                                { x: t.x, y: t.y }
                              ),
                          }
                        : t
                    ),
                  }
                : c
            ),
          }));
          handleRemoteTokenDragCleared(tokenId);
          window.setTimeout(() => {
            isRemoteUpdateRef.current = false;
            isFirestoreCampaignSnapshotRef.current = false;
          }, 30);
        } else if (ev.data?.type === 'campaign:state' && ev.data.payload) {
          isRemoteUpdateRef.current = true;
          isFirestoreCampaignSnapshotRef.current = true;
          const { cleaned: incomingPayload } = sanitizeLegacyCampaignState(
            ev.data.payload as CampaignState
          );
          const { hydrated: hydratedCampaign } = hydrateCampaignMedia(
            incomingPayload,
            mediaMemoryCache
          );
          setCampaign((prev) => ({
            ...hydratedCampaign,
            cenas: Array.isArray(hydratedCampaign.cenas)
              ? preserveRecentLocalTokens(hydratedCampaign.cenas)
              : prev.cenas,
          }));
          if (hydratedCampaign.ultimoAlertaSangue) {
            maybeTriggerLocalBloodOverlay(hydratedCampaign.ultimoAlertaSangue, hydratedCampaign);
          }
          if (hydratedCampaign.ultimoAlertaCura) {
            maybeTriggerLocalHealOverlay(hydratedCampaign.ultimoAlertaCura, hydratedCampaign);
          }
          window.setTimeout(() => {
            isRemoteUpdateRef.current = false;
            isFirestoreCampaignSnapshotRef.current = false;
          }, 30);
        } else if (ev.data?.type === 'roll:pushed' && ev.data.payload) {
          const incoming: CombatLogEntry = ev.data.payload;
          setCampaign((prev) => {
            if (prev.logsCombate.some((l) => l.id === incoming.id)) return prev;
            return {
              ...prev,
              logsCombate: [incoming, ...prev.logsCombate].slice(0, 40),
            };
          });
        } else if (ev.data?.type === 'damage:target_line' && ev.data.payload) {
          const incoming = ev.data.payload as ActiveDamageTargetLine;
          setCampaign((prev) => ({
            ...prev,
            linhasAlvoAtivas: upsertActiveTargetLine(prev.linhasAlvoAtivas, incoming),
          }));
        } else if (ev.data?.type === 'damage:target_clear' && ev.data.payload) {
          const filter = ev.data.payload as {
            lineId?: string;
            ownerSessionId?: string;
            tokenId?: string;
          };
          setCampaign((prev) => ({
            ...prev,
            linhasAlvoAtivas: removeActiveTargetLines(prev.linhasAlvoAtivas, filter),
          }));
        } else if (ev.data?.type === 'damage:blood_alert' && ev.data.payload) {
          maybeTriggerLocalBloodOverlay(ev.data.payload as BloodDamageAlertEvent);
        } else if (ev.data?.type === 'heal:target_line' && ev.data.payload) {
          const incoming = ev.data.payload as ActiveHealTargetLine;
          setCampaign((prev) => ({
            ...prev,
            linhasCuraAtivas: upsertActiveHealLine(prev.linhasCuraAtivas, incoming),
          }));
        } else if (ev.data?.type === 'heal:target_clear' && ev.data.payload) {
          const filter = ev.data.payload as {
            lineId?: string;
            ownerSessionId?: string;
            tokenId?: string;
          };
          setCampaign((prev) => ({
            ...prev,
            linhasCuraAtivas: removeActiveHealLines(prev.linhasCuraAtivas, filter),
          }));
        } else if (ev.data?.type === 'heal:screen_alert' && ev.data.payload) {
          maybeTriggerLocalHealOverlay(ev.data.payload as HealScreenAlertEvent);
        }
      };
      bcRef.current = bc;
    }

    const customWsUrl = import.meta.env.VITE_WS_URL as string | undefined;
    const isStaticGithubPages =
      typeof window !== 'undefined' &&
      window.location.hostname.endsWith('.github.io') &&
      !customWsUrl;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = customWsUrl || `${protocol}//${window.location.host}/ws`;
    let ws: WebSocket | null = null;

    if (!isStaticGithubPages) {
      try {
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          ws?.send(
            JSON.stringify({
              type: 'session:register',
              roomCode: activeRoomCodeRef.current,
              payload: {
                sessionId: sessionIdRef.current,
                userName: userNameRef.current,
                requestedRole: userRoleRef.current,
                roomCode: activeRoomCodeRef.current,
              },
            })
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            const msgRoom = msg.roomCode || msg.payload?.codigoSala || msg.payload?.roomCode;
            if (!matchesCurrentRoom(msgRoom)) return;

            if (msg.type === 'token:live_drag' && msg.payload) {
              handleIncomingLivePacket(msg.payload as LiveTokenDragPacket);
            } else if (msg.type === 'token:live_clear' && msg.payload?.tokenId) {
              handleRemoteTokenDragCleared(msg.payload.tokenId);
            } else if (msg.type === 'campaign:init' || msg.type === 'campaign:state') {
              // When signed into Firebase, Firestore is the authoritative cloud database:
              // never allow ephemeral WebSocket `campaign:init` on reconnect to overwrite cloud maps/tokens!
              if (msg.type === 'campaign:init' && firebaseUserRef.current) {
                return;
              }
              if (msg.payload) {
                isRemoteUpdateRef.current = true;
                isFirestoreCampaignSnapshotRef.current = true;
                const { cleaned } = sanitizeLegacyCampaignState(
                  msg.payload as CampaignState
                );
                const { hydrated: hydratedCampaign } = hydrateCampaignMedia(
                  cleaned,
                  mediaMemoryCache
                );
                const incomingCenas = Array.isArray(hydratedCampaign.cenas)
                  ? hydratedCampaign.cenas
                  : [];
                setCampaign((prev) => ({
                  ...hydratedCampaign,
                  cenas:
                    incomingCenas.length > 0
                      ? preserveRecentLocalTokens(incomingCenas)
                      : prev.cenas,
                  mestreSessionId: hydratedCampaign.mestreSessionId ?? prev.mestreSessionId,
                  mestreNome: hydratedCampaign.mestreNome ?? prev.mestreNome,
                }));
                if (msg.type === 'campaign:state' && hydratedCampaign.ultimoAlertaSangue) {
                  maybeTriggerLocalBloodOverlay(hydratedCampaign.ultimoAlertaSangue, hydratedCampaign);
                }
                if (msg.type === 'campaign:state' && hydratedCampaign.ultimoAlertaCura) {
                  maybeTriggerLocalHealOverlay(hydratedCampaign.ultimoAlertaCura, hydratedCampaign);
                }
                window.setTimeout(() => {
                  isRemoteUpdateRef.current = false;
                  isFirestoreCampaignSnapshotRef.current = false;
                }, 30);
              }
            } else if (msg.type === 'token:moved' && msg.payload) {
              const { sceneId, tokenId, x, y, memoriaExplorada } = msg.payload;
              delete localTokenCommitsRef.current[tokenId];
              isRemoteUpdateRef.current = true;
              isFirestoreCampaignSnapshotRef.current = true;
              setCampaign((prev) => ({
                ...prev,
                cenas: prev.cenas.map((c) =>
                  c.id === sceneId
                    ? {
                        ...c,
                        tokens: c.tokens.map((t) =>
                          t.id === tokenId
                            ? {
                                ...t,
                                x,
                                y,
                                memoriaExplorada:
                                  memoriaExplorada ??
                                  recordTokenFogMemoryPath(
                                    t.memoriaExplorada,
                                    { ...t, x, y },
                                    { x: t.x, y: t.y }
                                  ),
                              }
                            : t
                        ),
                      }
                    : c
                ),
              }));
              handleRemoteTokenDragCleared(tokenId);
              window.setTimeout(() => {
                isRemoteUpdateRef.current = false;
                isFirestoreCampaignSnapshotRef.current = false;
              }, 30);
            } else if ((msg.type === 'roll:pushed' || msg.type === 'log:added') && msg.payload) {
              isRemoteUpdateRef.current = true;
              setCampaign((prev) => {
                if (prev.logsCombate.some((l) => l.id === msg.payload.id)) return prev;
                return {
                  ...prev,
                  logsCombate: [msg.payload, ...prev.logsCombate].slice(0, 40),
                };
              });
              isRemoteUpdateRef.current = false;
            } else if (msg.type === 'damage:target_line' && msg.payload) {
              const incoming = msg.payload as ActiveDamageTargetLine;
              setCampaign((prev) => ({
                ...prev,
                linhasAlvoAtivas: upsertActiveTargetLine(prev.linhasAlvoAtivas, incoming),
              }));
            } else if (msg.type === 'damage:target_clear' && msg.payload) {
              const filter = msg.payload as {
                lineId?: string;
                ownerSessionId?: string;
                tokenId?: string;
              };
              setCampaign((prev) => ({
                ...prev,
                linhasAlvoAtivas: removeActiveTargetLines(prev.linhasAlvoAtivas, filter),
              }));
            } else if (msg.type === 'damage:blood_alert' && msg.payload) {
              maybeTriggerLocalBloodOverlay(msg.payload as BloodDamageAlertEvent);
            } else if (msg.type === 'heal:target_line' && msg.payload) {
              const incoming = msg.payload as ActiveHealTargetLine;
              setCampaign((prev) => ({
                ...prev,
                linhasCuraAtivas: upsertActiveHealLine(prev.linhasCuraAtivas, incoming),
              }));
            } else if (msg.type === 'heal:target_clear' && msg.payload) {
              const filter = msg.payload as {
                lineId?: string;
                ownerSessionId?: string;
                tokenId?: string;
              };
              setCampaign((prev) => ({
                ...prev,
                linhasCuraAtivas: removeActiveHealLines(prev.linhasCuraAtivas, filter),
              }));
            } else if (msg.type === 'heal:screen_alert' && msg.payload) {
              maybeTriggerLocalHealOverlay(msg.payload as HealScreenAlertEvent);
            }
          } catch {
            // ignore malformed messages
          }
        };
      } catch {
        // fallback to localStorage/BroadcastChannel if running purely static
      }
    }

    return () => {
      ws?.close();
      bcRef.current?.close();
    };
  }, [
    handleIncomingLivePacket,
    handleRemoteTokenDragCleared,
    preserveRecentLocalTokens,
    maybeTriggerLocalBloodOverlay,
    maybeTriggerLocalHealOverlay,
  ]);

  // Cancel / cleanup live token drag on pointercancel or mid-drag abort
  const handleCancelLiveTokenDrag = useCallback(
    (tokenId: string) => {
      if (currentlyDraggingTokenIdRef.current === tokenId) {
        currentlyDraggingTokenIdRef.current = null;
      }
      const roomCode = campaign.codigoSala;
      clearLiveTokenDrag(roomCode, activeScene.id, tokenId);
      if (bcRef.current) {
        bcRef.current.postMessage({
          type: 'token:live_clear',
          roomCode,
          payload: { sceneId: activeScene.id, tokenId },
        });
      }
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'token:live_clear',
            roomCode,
            payload: { sceneId: activeScene.id, tokenId },
          })
        );
      }
    },
    [campaign.codigoSala, activeScene.id]
  );

  // Two-Path Real-Time Token Movement Handler:
  // 1. Live Drag (isLiveDrag === true): sends ~164-byte packet via Firebase RTDB (+ automatic Firestore live fallback) + BroadcastChannel + WS.
  // 2. Final Drop (isLiveDrag === false): commits final position + Fog Memory trail BEFORE clearing live drag so tokens NEVER snap back!
  const handleMoveToken = (
    tokenId: string,
    newX: number,
    newY: number,
    isLiveDrag?: boolean,
    seq?: number,
    updatedMemory?: ExploredFogCircle[]
  ) => {
    const nowTs = Date.now();
    const roomCode = campaign.codigoSala;
    localTokenCommitsRef.current[tokenId] = {
      sceneId: activeScene.id,
      x: newX,
      y: newY,
      memoriaExplorada:
        updatedMemory ?? localTokenCommitsRef.current[tokenId]?.memoriaExplorada,
      ts: nowTs,
    };

    if (isLiveDrag) {
      currentlyDraggingTokenIdRef.current = tokenId;
      const packet: LiveTokenDragPacket = {
        tokenId,
        sceneId: activeScene.id,
        x: Math.round(newX * 1000) / 1000,
        y: Math.round(newY * 1000) / 1000,
        movedBy: sessionId,
        moverName: userName,
        role: userRole,
        seq: seq ?? nowTs,
        ts: nowTs,
        active: true,
      };

      // 1. Firebase Realtime Database + automatic Firestore live-drag channel
      publishLiveTokenDrag(roomCode, packet);

      // 2. BroadcastChannel (instant cross-tab sync in same browser)
      if (bcRef.current) {
        bcRef.current.postMessage({ type: 'token:live_drag', roomCode, payload: packet });
      }

      // 3. WebSocket (instant LAN/server sync)
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'token:live_drag', roomCode, payload: packet })
        );
      }
      return;
    }

    // Final release (pointerup):
    currentlyDraggingTokenIdRef.current = null;
    lastLocalMutationTsRef.current = nowTs;
    lastLocalCampaignWriteTsRef.current = nowTs;

    const currentTok = activeScene.tokens.find((t) => t.id === tokenId);
    const resolvedMemoryPayload: ExploredFogCircle[] | undefined =
      updatedMemory ??
      (currentTok
        ? recordTokenFogMemoryStep(
            recordTokenFogMemoryPath(
              currentTok.memoriaExplorada,
              { ...currentTok, x: newX, y: newY },
              { x: currentTok.x, y: currentTok.y }
            ),
            { ...currentTok, x: newX, y: newY }
          )
        : undefined);

    localTokenCommitsRef.current[tokenId] = {
      sceneId: activeScene.id,
      x: newX,
      y: newY,
      memoriaExplorada: resolvedMemoryPayload,
      ts: nowTs,
    };

    // 1. Update local campaign state FIRST so scene.tokens already has (newX, newY)
    setCampaign((prev) => ({
      ...prev,
      cenas: prev.cenas.map((c) =>
        c.id === activeScene.id
          ? {
              ...c,
              tokens: c.tokens.map((t) =>
                t.id === tokenId
                  ? {
                      ...t,
                      x: newX,
                      y: newY,
                      memoriaExplorada: resolvedMemoryPayload ?? t.memoriaExplorada,
                    }
                  : t
              ),
            }
          : c
      ),
    }));

    // 2. Broadcast final position BEFORE clearing live drag so remote screens never revert to old position!
    if (bcRef.current) {
      bcRef.current.postMessage({
        type: 'token:moved',
        roomCode,
        payload: {
          sceneId: activeScene.id,
          tokenId,
          x: newX,
          y: newY,
          memoriaExplorada: resolvedMemoryPayload,
        },
      });
    }

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'token:move',
          roomCode,
          payload: {
            sceneId: activeScene.id,
            tokenId,
            x: newX,
            y: newY,
            memoriaExplorada: resolvedMemoryPayload,
          },
        })
      );
    }

    // 3. Flush final snapped position immediately to live channel and clean up after Firestore syncs
    const finalPacket: LiveTokenDragPacket = {
      tokenId,
      sceneId: activeScene.id,
      x: Math.round(newX * 1000) / 1000,
      y: Math.round(newY * 1000) / 1000,
      movedBy: sessionId,
      moverName: userName,
      role: userRole,
      seq: seq ?? nowTs,
      ts: nowTs,
      active: true,
    };
    publishLiveTokenDrag(roomCode, finalPacket, true);

    const sceneIdSnap = activeScene.id;
    window.setTimeout(() => {
      if (currentlyDraggingTokenIdRef.current !== tokenId) {
        clearLiveTokenDrag(roomCode, sceneIdSnap, tokenId);
      }
    }, 750);
  };

  const handleUpdateToken = (updatedToken: MapToken) => {
    const tokenWithMemory: MapToken = {
      ...updatedToken,
      memoriaExplorada: recordTokenFogMemoryStep(
        updatedToken.memoriaExplorada,
        updatedToken
      ),
    };
    commitCampaignState((prev) => ({
      ...prev,
      cenas: prev.cenas.map((c) =>
        c.id === activeScene.id
          ? {
              ...c,
              tokens: c.tokens.map((t) => (t.id === tokenWithMemory.id ? tokenWithMemory : t)),
            }
          : c
      ),
      fichas: prev.fichas.map((f) =>
        f.id === tokenWithMemory.fichaId
          ? {
              ...f,
              nomePersonagem: tokenWithMemory.nome || f.nomePersonagem,
              pvAtual: tokenWithMemory.pvAtual ?? f.pvAtual,
              visaoAlcanceQuadrados: tokenWithMemory.visaoQuadrados,
              luzAlcanceQuadrados: tokenWithMemory.luzQuadrados,
            }
          : f
      ),
    }));
  };

  const handleDeleteToken = (tokenId: string) => {
    const targetTok = activeScene.tokens.find((t) => t.id === tokenId);
    if (userRole !== 'mestre' && !targetTok?.ehFonteDeLuz) return;
    commitCampaignState((prev) => ({
      ...prev,
      cenas: prev.cenas.map((c) =>
        c.id === activeScene.id
          ? { ...c, tokens: c.tokens.filter((t) => t.id !== tokenId) }
          : c
      ),
      iniciativa: {
        ...prev.iniciativa,
        participantes: prev.iniciativa.participantes.filter((p) => p.tokenId !== tokenId),
      },
      linhasAlvoAtivas: removeActiveTargetLines(prev.linhasAlvoAtivas, { tokenId }),
      linhasCuraAtivas: removeActiveHealLines(prev.linhasCuraAtivas, { tokenId }),
    }));
    broadcastDamageTargetClear({ tokenId });
    broadcastHealTargetClear({ tokenId });
    if (
      damagePanelState &&
      (damagePanelState.attackerTokenId === tokenId || damagePanelState.targetTokenId === tokenId)
    ) {
      setDamagePanelState(null);
    }
    if (
      healPanelState &&
      (healPanelState.healerTokenId === tokenId || healPanelState.targetTokenId === tokenId)
    ) {
      setHealPanelState(null);
    }
    if (selectedTokenId === tokenId) setSelectedTokenId(null);
  };

  const handleUpdateCharacterSheet = (updatedSheet: CharacterSheet) => {
    commitCampaignState((prev) => ({
      ...prev,
      fichas: prev.fichas.map((f) => (f.id === updatedSheet.id ? updatedSheet : f)),
      cenas: prev.cenas.map((scene) => ({
        ...scene,
        tokens: scene.tokens.map((tok) =>
          tok.fichaId === updatedSheet.id
            ? {
                ...tok,
                nome: updatedSheet.nomePersonagem,
                pvAtual: updatedSheet.pvAtual,
                pvMaximo: updatedSheet.pvMaximo,
                ca: updatedSheet.classeArmadura,
                visaoQuadrados: updatedSheet.visaoAlcanceQuadrados,
                luzQuadrados: updatedSheet.luzAlcanceQuadrados,
                imagemUrl: updatedSheet.avatarUrl || tok.imagemUrl,
              }
            : tok
        ),
      })),
      iniciativa: {
        ...prev.iniciativa,
        participantes: prev.iniciativa.participantes.map((p) =>
          p.fichaId === updatedSheet.id
            ? {
                ...p,
                nome: updatedSheet.nomePersonagem,
                pvAtual: updatedSheet.pvAtual,
                pvMaximo: updatedSheet.pvMaximo,
                ca: updatedSheet.classeArmadura,
              }
            : p
        ),
      },
    }));
  };

  const handleRenameCharacterSheet = (sheetId: string, newName: string) => {
    const target = campaign.fichas.find((f) => f.id === sheetId);
    if (!target || !newName.trim()) return;
    handleUpdateCharacterSheet({
      ...target,
      nomePersonagem: newName.trim(),
      atualizadoEm: Date.now(),
    });
  };

  const handleOpenSheetGuarded = (sheetId: string) => {
    const targetSheet = campaign.fichas.find((f) => f.id === sheetId);
    if (!canUserOpenCharacterSheet(targetSheet, userRole, activePlayingSheetId, sessionId)) {
      return;
    }
    setActiveSheetModalId(sheetId);
  };

  const handleSelectAndClaimSheet = (sheetId: string) => {
    const cleanClaimerName = sanitizePlayerDisplayName(userName, 'Jogador');
    const claimResult = claimCharacterSheetForPlayer(
      campaign.fichas,
      sheetId,
      sessionId,
      cleanClaimerName,
      userRole
    );
    if (!claimResult.claimed) {
      setSheetClaimError(claimResult.error || 'Esta ficha já está ocupada por outro jogador.');
      return;
    }
    setSheetClaimError('');
    setActivePlayingSheetId(sheetId);
    const ownTok = activeScene.tokens.find((t) => t.fichaId === sheetId);
    if (ownTok) {
      setSelectedTokenId(ownTok.id);
    }
    if (userRole === 'jogador') {
      commitCampaignState((prev) => {
        const res = claimCharacterSheetForPlayer(
          prev.fichas,
          sheetId,
          sessionId,
          cleanClaimerName,
          userRole
        );
        return res.claimed ? { ...prev, fichas: res.updatedSheets } : prev;
      });
    }
  };

  const handleReleaseSheetLock = (sheetId: string) => {
    setSheetClaimError('');
    commitCampaignState((prev) => ({
      ...prev,
      fichas: releaseCharacterSheetLock(prev.fichas, sheetId),
    }));
  };

  const handleCreateCharacterFromHub = (newSheet: CharacterSheet, spawnToken: boolean) => {
    const sheetWithClaim: CharacterSheet =
      userRole === 'jogador'
        ? {
            ...newSheet,
            ocupadoPorSessionId: sessionId,
            ocupadoPorNome: userName,
          }
        : newSheet;

    const newToken: MapToken | null =
      spawnToken && userRole === 'mestre'
        ? {
            id: `tok-${Date.now()}`,
            nome: sheetWithClaim.nomePersonagem,
            categoria: 'character',
            fichaId: newSheet.id,
            x: 8,
            y: 8,
            larguraQuadrados: 1,
            alturaQuadrados: 1,
            rotacao: 0,
            cor: newSheet.corToken || '#8b5cf6',
            imagemUrl: newSheet.avatarUrl,
            pvAtual: newSheet.pvAtual,
            pvMaximo: newSheet.pvMaximo,
            ca: newSheet.classeArmadura,
            visaoQuadrados: newSheet.visaoAlcanceQuadrados,
            luzQuadrados: newSheet.luzAlcanceQuadrados,
            luzCor: '#f59e0b',
            ocultoParaJogadores: false,
            bloqueado: false,
            condicoes: [],
          }
        : null;

    const newAsset: MediaAsset = {
      id: `asset-${newSheet.id}`,
      nome: `${newSheet.nomePersonagem} (${newSheet.classeNivel})`,
      categoria: 'character',
      pastaId: 'folder-char-1',
      dataUrl: newSheet.avatarUrl,
      larguraOriginal: 512,
      alturaOriginal: 512,
      mimeType: 'image/svg+xml',
      tamanhoBytes: 1200,
      padraoQuadrados: 1,
      fichaPersonagemId: newSheet.id,
    };

    commitCampaignState((prev) => {
      const baseFichas =
        userRole === 'jogador'
          ? prev.fichas.map((f) =>
              f.ocupadoPorSessionId === sessionId
                ? { ...f, ocupadoPorSessionId: null, ocupadoPorNome: null }
                : f
            )
          : prev.fichas;
      return {
        ...prev,
        fichas: [sheetWithClaim, ...baseFichas],
        assets: [newAsset, ...prev.assets],
        nomesCampanha: syncCampaignCharacterNames(
          [...prev.nomesCampanha, sheetWithClaim.nomePersonagem],
          [sheetWithClaim, ...baseFichas]
        ),
        cenas: newToken
          ? prev.cenas.map((c) =>
              c.id === prev.cenaAtivaId ? { ...c, tokens: [...c.tokens, newToken] } : c
            )
          : prev.cenas,
      };
    });

    setSheetClaimError('');
    setActivePlayingSheetId(sheetWithClaim.id);
    if (newToken) setSelectedTokenId(newToken.id);
  };

  const handleDeleteCharacter = (sheetId: string) => {
    if (userRole !== 'mestre') return;
    commitCampaignState((prev) => {
      const remaining = prev.fichas.filter((f) => f.id !== sheetId);
      const removedSheet = prev.fichas.find((f) => f.id === sheetId);
      return {
        ...prev,
        fichas: remaining,
        nomesCampanha: prev.nomesCampanha.filter(
          (n) => n.toLowerCase() !== removedSheet?.nomePersonagem.toLowerCase()
        ),
      };
    });
  };

  /**
   * Executes Damage / Healing (cu) / Temporary HP (vdt) / Resistance (R) via pure dano.ts runLine()
   * Atomically updates character sheets, map tokens, and initiative tracker, and logs full breakdown.
   */
  const handleExecuteDamageLine = (rawLine: string, privadoMestre: boolean) => {
    const adapters: Array<SheetHpAdapter & { id: string }> = campaign.fichas.map((f) => ({
      id: f.id,
      name: f.nomePersonagem,
      pv: f.pvAtual,
      pvMax: f.pvMaximo,
      pvTemp: f.pvTemporario || 0,
    }));

    // Throws error in Portuguese if any segment is invalid or sheet not found (atomic: nothing changes)
    const appliedList = runLine(rawLine, adapters);

    const updatedAdapterMap = new Map<string, SheetHpAdapter & { id: string }>();
    for (const a of adapters) {
      updatedAdapterMap.set(a.id, a);
    }

    commitCampaignState((prev) => {
      const nextFichas = prev.fichas.map((f) => {
        const mod = updatedAdapterMap.get(f.id);
        if (!mod) return f;
        if (mod.pv === f.pvAtual && mod.pvTemp === (f.pvTemporario || 0)) return f;
        return {
          ...f,
          pvAtual: mod.pv,
          pvTemporario: mod.pvTemp,
          atualizadoEm: Date.now(),
        };
      });

      const nextCenas = prev.cenas.map((scene) => ({
        ...scene,
        tokens: scene.tokens.map((tok) => {
          if (!tok.fichaId) return tok;
          const mod = updatedAdapterMap.get(tok.fichaId);
          return mod ? { ...tok, pvAtual: mod.pv } : tok;
        }),
      }));

      const nextParticipantes = prev.iniciativa.participantes.map((p) => {
        if (!p.fichaId) return p;
        const mod = updatedAdapterMap.get(p.fichaId);
        return mod ? { ...p, pvAtual: mod.pv } : p;
      });

      return {
        ...prev,
        fichas: nextFichas,
        cenas: nextCenas,
        iniciativa: {
          ...prev.iniciativa,
          participantes: nextParticipantes,
        },
      };
    });

    const now = Date.now();
    const historyEntry: DamageHistoryEntry = {
      id: `dmg-${now}-${Math.random().toString(36).slice(2, 6)}`,
      ts: now,
      items: appliedList.map((it) => ({
        effect: it.effect,
        report: it.report,
        targetDisplayName: it.target.name,
      })),
    };
    setDamageHistory((prev) => [historyEntry, ...prev].slice(0, 30));

    // Also push a detailed CombatLogEntry so everyone sees the exact damage/healing/tempHP report in the main log
    const rollsForLog: ParsedRollGroup[] = appliedList.map(({ effect, report, target }) => {
      const kindTitle =
        effect.kind === 'dano'
          ? `Dano em ${target.name}${effect.hasR ? ' [Resistência R]' : ''}`
          : effect.kind === 'cura'
            ? `Cura (cu) em ${target.name}`
            : `Vida Temporária (vdt) em ${target.name}`;

      let detailStr = '';
      if (effect.kind === 'dano') {
        const termsStr = effect.terms
          .map(
            (t, idx) =>
              `${idx > 0 ? ` ${t.sign} ` : t.sign === '-' ? '-' : ''}${t.d}${t.res ? ' [R]' : ''}`
          )
          .join('');
        const resInfo = effect.hasR
          ? ` (resistido ${effect.resSum} → ${effect.halved})`
          : '';
        const absInfo =
          report.absorvido > 0 ? ` · Temp absorveu ${report.absorvido}` : '';
        detailStr = `${termsStr}${resInfo} · PV ${report.antes.pv}→${report.depois.pv} (Temp ${report.antes.temp}→${report.depois.temp})${absInfo}`;
      } else if (effect.kind === 'cura') {
        const lostInfo = report.perdido > 0 ? ` (${report.perdido} excedente)` : '';
        detailStr = `${effect.d || effect.final} · PV ${report.antes.pv}→${report.depois.pv}${lostInfo}`;
      } else {
        detailStr = `${effect.d || effect.final} · PV Temp ${report.antes.temp}→${report.depois.temp}`;
      }

      return {
        label: kindTitle,
        formula: effect.formula,
        results: [
          {
            t: effect.final,
            d: detailStr,
          },
        ],
      };
    });

    const activeSheet = campaign.fichas.find((f) => f.id === activePlayingSheetId);
    const displayName = activeSheet?.nomePersonagem || userName;
    const displayColor = activeSheet?.corToken || '#f43f5e';

    const logEntry: CombatLogEntry = {
      id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ts: now,
      autorNome: userName,
      name: displayName,
      autorCor: displayColor,
      color: displayColor,
      personagemId: activeSheet?.id,
      personagemNome: displayName,
      tipoAcao: appliedList[0]?.effect.kind === 'cura' ? 'cura' : 'dano',
      titulo: rollsForLog[0]?.label || 'Efeito de Vida',
      formulaOriginal: rawLine,
      formulaResolvida: rollsForLog[0]?.formula || rawLine,
      dadosIndividuais: [],
      modificadorTotal: 0,
      resultadoFinal: rollsForLog[0]?.results[0]?.t ?? 0,
      criticoSucesso: false,
      criticoFalha: false,
      rolls: rollsForLog,
      privadoMestre,
    };

    pushRoll(logEntry);
  };

  /**
   * Aplica dano multi-tipo selecionado no painel da tecla "T":
   * - Rola/avalia cada caixa de dano atomicamente
   * - Reduz PV usando a mesma regra de applyEffect (PV Temporário absorve primeiro)
   * - Registra histórico & breakdown por tipo no log de dados
   * - Limpa a linha pontilhada para todos
   * - Dispara o alerta de sangue pingando somente na tela do jogador dono do token
   */
  const handleApplyTargetedDamage = (
    entries: DamageTypeInputEntry[]
  ): { ok: boolean; error?: string } => {
    if (!damagePanelState?.targetTokenId) {
      return { ok: false, error: 'Selecione um token alvo.' };
    }
    const targetToken = activeScene.tokens.find((t) => t.id === damagePanelState.targetTokenId);
    if (!targetToken) {
      return { ok: false, error: 'Token alvo não encontrado nesta cena.' };
    }

    const normalizeName = (value?: string | null) =>
      (value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    const targetTokenNameNorm = normalizeName(targetToken.nome);
    const targetSheet =
      (targetToken.fichaId
        ? campaign.fichas.find((f) => f.id === targetToken.fichaId) || null
        : null) ||
      (targetTokenNameNorm
        ? campaign.fichas.find(
            (f) => !f.ehMestreOculto && normalizeName(f.nomePersonagem) === targetTokenNameNorm
          ) || null
        : null);

    const effectiveDefenses = resolveTargetDefenses(targetToken, targetSheet);
    const breakdown = computeMultiDamageBreakdown(entries, effectiveDefenses);
    if (breakdown.error) {
      return { ok: false, error: breakdown.error };
    }

    const adapter: SheetHpAdapter = {
      id: targetSheet?.id,
      name: targetSheet?.nomePersonagem || targetToken.nome,
      pv: targetSheet?.pvAtual ?? targetToken.pvAtual ?? 0,
      pvMax: targetSheet?.pvMaximo ?? targetToken.pvMaximo ?? 0,
      pvTemp: targetSheet?.pvTemporario ?? targetToken.pvTemporario ?? 0,
    };

    const summaryParts = breakdown.items.map((it) => {
      const multTag = formatDamageMultiplierTag(it.multiplier);
      return `${it.label}${multTag ? ` (${multTag})` : ''}: ${it.finalTotal}`;
    });
    const breakdownSummary = summaryParts.join(' · ');

    const report = applyEffect(adapter, {
      kind: 'dano',
      nome: adapter.name.toLowerCase(),
      alvo: adapter.name,
      formula: breakdown.items.map((i) => i.formula).join(' + '),
      terms: breakdown.items.map((i) => ({
        sign: '+',
        body: i.formula,
        v: i.rawTotal,
        d: `${i.label}: ${i.detail}${i.multiplier !== 'normal' ? ` (${formatDamageMultiplierTag(i.multiplier)})` : ''}`,
        res: i.multiplier === 'resist',
      })),
      hasR: breakdown.items.some((i) => i.multiplier === 'resist'),
      bruto: breakdown.totalRaw,
      final: breakdown.totalFinal,
    });

    const lineFilter = { lineId: damagePanelState.lineId, ownerSessionId: sessionIdRef.current };
    const now = Date.now();
    const bloodAlert: BloodDamageAlertEvent | null =
      breakdown.totalFinal > 0
        ? {
            id: `blood-${now}-${Math.random().toString(36).slice(2, 6)}`,
            roomCode: activeRoomCodeRef.current,
            sceneId: activeScene.id,
            targetTokenId: targetToken.id,
            targetFichaId: targetSheet?.id,
            targetName: adapter.name,
            totalDamage: breakdown.totalFinal,
            breakdownSummary,
            ts: now,
          }
        : null;

    commitCampaignState((prev) => {
      const nextFichas = targetSheet
        ? prev.fichas.map((f) =>
            f.id === targetSheet.id
              ? {
                  ...f,
                  pvAtual: adapter.pv,
                  pvTemporario: adapter.pvTemp,
                  atualizadoEm: now,
                }
              : f
          )
        : prev.fichas;

      const nextCenas = prev.cenas.map((scene) => ({
        ...scene,
        tokens: scene.tokens.map((tok) => {
          const matchesSheet = Boolean(targetSheet && tok.fichaId === targetSheet.id);
          const matchesTok = tok.id === targetToken.id;
          if (!matchesSheet && !matchesTok) return tok;
          return { ...tok, pvAtual: adapter.pv, pvTemporario: adapter.pvTemp };
        }),
      }));

      const nextParticipantes = prev.iniciativa.participantes.map((p) => {
        const matchesSheet = Boolean(targetSheet && p.fichaId === targetSheet.id);
        const matchesTok = p.tokenId === targetToken.id;
        if (!matchesSheet && !matchesTok) return p;
        return { ...p, pvAtual: adapter.pv };
      });

      return {
        ...prev,
        fichas: nextFichas,
        cenas: nextCenas,
        iniciativa: { ...prev.iniciativa, participantes: nextParticipantes },
        linhasAlvoAtivas: removeActiveTargetLines(prev.linhasAlvoAtivas, lineFilter),
        ...(bloodAlert ? { ultimoAlertaSangue: bloodAlert } : {}),
      };
    });

    broadcastDamageTargetClear(lineFilter);

    // Sincroniza imediatamente PV/Temp PV na memória do Bloco de Notas (mesmo se a aba Notas estiver fechada)
    if (targetToken.notaId || !targetSheet) {
      syncTokenHpIntoMemoryNotesCache(targetToken.id, targetToken.notaId, adapter.pv, adapter.pvTemp);
    }

    const attackerTok = damagePanelState.attackerTokenId
      ? activeScene.tokens.find((t) => t.id === damagePanelState.attackerTokenId) || null
      : null;

    if (targetSheet) {
      const historyEntry: DamageHistoryEntry = {
        id: `dmg-${now}-${Math.random().toString(36).slice(2, 6)}`,
        ts: now,
        items: [
          {
            effect: {
              kind: 'dano',
              nome: adapter.name.toLowerCase(),
              alvo: adapter.name,
              formula: breakdown.items.map((i) => i.formula).join(' + '),
              terms: [],
              hasR: breakdown.items.some((i) => i.multiplier === 'resist'),
              bruto: breakdown.totalRaw,
              final: breakdown.totalFinal,
            },
            report,
            targetDisplayName: targetSheet.nomePersonagem,
          },
        ],
      };
      setDamageHistory((prev) => [historyEntry, ...prev].slice(0, 30));
    }

    const activeSheet = campaign.fichas.find((f) => f.id === activePlayingSheetId);
    const displayName = attackerTok?.nome || activeSheet?.nomePersonagem || userName;
    const displayColor = activeSheet?.corToken || '#843F3A';
    const absInfo = report.absorvido > 0 ? ` · Temp absorveu ${report.absorvido}` : '';

    const rollsForLog: ParsedRollGroup[] = [
      ...breakdown.items.map((it) => {
        const multTag = formatDamageMultiplierTag(it.multiplier);
        const defenseLabel =
          it.defenseApplied === 'imunidade'
            ? 'Imune · 0'
            : it.defenseApplied === 'resistencia'
              ? 'Resistência · ½'
              : multTag;
        return {
          label: `${it.label}${defenseLabel ? ` [${defenseLabel}]` : ''}`,
          formula: it.formula,
          results: [
            {
              t: it.finalTotal,
              d:
                it.detail !== String(it.finalTotal) || Boolean(defenseLabel)
                  ? `${it.detail}${defenseLabel ? ` → ${it.finalTotal}` : ''}`
                  : String(it.finalTotal),
            },
          ],
        };
      }),
      {
        label: `Total em ${adapter.name}`,
        formula: breakdown.items.map((i) => i.formula).join(' + '),
        results: [
          {
            t: breakdown.totalFinal,
            d: `PV ${report.antes.pv}→${report.depois.pv} (Temp ${report.antes.temp}→${report.depois.temp})${absInfo}`,
          },
        ],
      },
    ];

    const logEntry: CombatLogEntry = {
      id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ts: now,
      autorNome: userName,
      name: displayName,
      autorCor: displayColor,
      color: displayColor,
      personagemId: activeSheet?.id,
      personagemNome: displayName,
      tipoAcao: 'dano',
      titulo: `Dano em ${adapter.name}`,
      formulaOriginal: breakdownSummary,
      formulaResolvida: breakdown.items.map((i) => i.formula).join(' + '),
      dadosIndividuais: [],
      modificadorTotal: 0,
      resultadoFinal: breakdown.totalFinal,
      criticoSucesso: false,
      criticoFalha: false,
      rolls: rollsForLog,
      privadoMestre: false,
    };
    pushRoll(logEntry);

    if (bloodAlert) {
      maybeTriggerLocalBloodOverlay(bloodAlert);
      const roomCode = activeRoomCodeRef.current;
      if (bcRef.current) {
        bcRef.current.postMessage({ type: 'damage:blood_alert', roomCode, payload: bloodAlert });
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'damage:blood_alert', roomCode, payload: bloodAlert })
        );
      }
    }

    setDamagePanelState(null);
    return { ok: true };
  };

  /**
   * Aplica cura selecionada no painel da tecla "R":
   * - Rola/avalia o dado ou valor fixo de cura
   * - Usa exatamente a regra antiga de cura (`applyEffect` com kind='cura' -> respeita PV máximo)
   * - Sincroniza PV na ficha, token, iniciativa e Bloco de Notas vinculado
   * - Remove imediatamente a aura e a linha de cruzes verdes para toda a mesa
   * - Dispara o efeito de cruzes verdes animadas SOMENTE na tela do jogador dono do token curado
   */
  const handleApplyTargetedHeal = (rawFormula: string): { ok: boolean; error?: string } => {
    if (!healPanelState?.targetTokenId) {
      return { ok: false, error: 'Selecione o token que receberá a cura.' };
    }
    const targetToken = activeScene.tokens.find((t) => t.id === healPanelState.targetTokenId);
    if (!targetToken) {
      return { ok: false, error: 'Token alvo não encontrado nesta cena.' };
    }

    const normalizeName = (value?: string | null) =>
      (value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();

    const targetTokenNameNorm = normalizeName(targetToken.nome);
    const targetSheet =
      (targetToken.fichaId
        ? campaign.fichas.find((f) => f.id === targetToken.fichaId) || null
        : null) ||
      (targetTokenNameNorm
        ? campaign.fichas.find(
            (f) => !f.ehMestreOculto && normalizeName(f.nomePersonagem) === targetTokenNameNorm
          ) || null
        : null);

    const adapter: SheetHpAdapter = {
      id: targetSheet?.id,
      name: targetSheet?.nomePersonagem || targetToken.nome,
      pv: targetSheet?.pvAtual ?? targetToken.pvAtual ?? 0,
      pvMax: targetSheet?.pvMaximo ?? targetToken.pvMaximo ?? 0,
      pvTemp: targetSheet?.pvTemporario ?? targetToken.pvTemporario ?? 0,
    };

    const applied = applyTargetedHeal(adapter, rawFormula);
    if (applied.error || !applied.evaluated || !applied.report) {
      return { ok: false, error: applied.error || 'Fórmula de cura inválida.' };
    }

    const { evaluated, report, effectiveHealed } = applied;
    const lineFilter = { lineId: healPanelState.lineId, ownerSessionId: sessionIdRef.current };
    const now = Date.now();
    const healAlert: HealScreenAlertEvent | null =
      evaluated.rawTotal > 0
        ? {
            id: `heal-alert-${now}-${Math.random().toString(36).slice(2, 6)}`,
            roomCode: activeRoomCodeRef.current,
            sceneId: activeScene.id,
            targetTokenId: targetToken.id,
            targetFichaId: targetSheet?.id,
            targetName: adapter.name,
            healedAmount: effectiveHealed,
            rawHeal: evaluated.rawTotal,
            overflowAmount: report.perdido,
            formulaSummary: evaluated.formula,
            ts: now,
          }
        : null;

    commitCampaignState((prev) => {
      const nextFichas = targetSheet
        ? prev.fichas.map((f) =>
            f.id === targetSheet.id
              ? {
                  ...f,
                  pvAtual: adapter.pv,
                  pvTemporario: adapter.pvTemp,
                  atualizadoEm: now,
                }
              : f
          )
        : prev.fichas;

      const nextCenas = prev.cenas.map((scene) => ({
        ...scene,
        tokens: scene.tokens.map((tok) => {
          const matchesSheet = Boolean(targetSheet && tok.fichaId === targetSheet.id);
          const matchesTok = tok.id === targetToken.id;
          if (!matchesSheet && !matchesTok) return tok;
          return { ...tok, pvAtual: adapter.pv, pvTemporario: adapter.pvTemp };
        }),
      }));

      const nextParticipantes = prev.iniciativa.participantes.map((p) => {
        const matchesSheet = Boolean(targetSheet && p.fichaId === targetSheet.id);
        const matchesTok = p.tokenId === targetToken.id;
        if (!matchesSheet && !matchesTok) return p;
        return { ...p, pvAtual: adapter.pv };
      });

      return {
        ...prev,
        fichas: nextFichas,
        cenas: nextCenas,
        iniciativa: { ...prev.iniciativa, participantes: nextParticipantes },
        linhasCuraAtivas: removeActiveHealLines(prev.linhasCuraAtivas, lineFilter),
        ...(healAlert ? { ultimoAlertaCura: healAlert } : {}),
      };
    });

    broadcastHealTargetClear(lineFilter);

    if (targetToken.notaId || !targetSheet) {
      syncTokenHpIntoMemoryNotesCache(targetToken.id, targetToken.notaId, adapter.pv, adapter.pvTemp);
    }

    const healerTok = healPanelState.healerTokenId
      ? activeScene.tokens.find((t) => t.id === healPanelState.healerTokenId) || null
      : null;
    const activeSheet = campaign.fichas.find((f) => f.id === activePlayingSheetId);
    const displayName = healerTok?.nome || activeSheet?.nomePersonagem || userName;
    const displayColor = '#547C55';
    const overflowInfo = report.perdido > 0 ? ` · ${report.perdido} excedente` : '';

    const rollsForLog: ParsedRollGroup[] = [
      {
        label: `Cura em ${adapter.name}`,
        formula: evaluated.formula,
        results: [
          {
            t: evaluated.rawTotal,
            d: `${evaluated.detail} · PV ${report.antes.pv}→${report.depois.pv}${overflowInfo}`,
          },
        ],
      },
    ];

    const logEntry: CombatLogEntry = {
      id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ts: now,
      autorNome: userName,
      name: displayName,
      autorCor: displayColor,
      color: displayColor,
      personagemId: activeSheet?.id,
      personagemNome: displayName,
      tipoAcao: 'cura',
      titulo: `Cura em ${adapter.name}`,
      formulaOriginal: rawFormula.trim(),
      formulaResolvida: evaluated.formula,
      dadosIndividuais: [],
      modificadorTotal: 0,
      resultadoFinal: evaluated.rawTotal,
      criticoSucesso: false,
      criticoFalha: false,
      rolls: rollsForLog,
      privadoMestre: false,
    };
    pushRoll(logEntry);

    if (healAlert) {
      maybeTriggerLocalHealOverlay(healAlert);
      const roomCode = activeRoomCodeRef.current;
      if (bcRef.current) {
        bcRef.current.postMessage({ type: 'heal:screen_alert', roomCode, payload: healAlert });
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'heal:screen_alert', roomCode, payload: healAlert })
        );
      }
    }

    setHealPanelState(null);
    return { ok: true };
  };

  // Handler for Rollem rolls from RightQuestPortalSidebar -> calls isolated pushRoll(entry)
  const handlePushRollemRoll = (
    rolls: ParsedRollGroup[],
    privadoMestre: boolean,
    rawInput: string
  ) => {
    const activeSheet = campaign.fichas.find((f) => f.id === activePlayingSheetId);
    const firstGroup = rolls[0];
    const firstRes = firstGroup?.results[0];
    const now = Date.now();
    const displayName = activeSheet?.nomePersonagem || userName;
    const displayColor = activeSheet?.corToken || '#8b5cf6';

    const entry: CombatLogEntry = {
      id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ts: now,
      autorNome: userName,
      name: displayName,
      autorCor: displayColor,
      color: displayColor,
      personagemId: activeSheet?.id,
      personagemNome: displayName,
      tipoAcao: 'rolagem_livre',
      titulo: firstGroup?.label || `Rolagem (${firstGroup?.formula || rawInput})`,
      formulaOriginal: rawInput,
      formulaResolvida: firstGroup?.formula || rawInput,
      dadosIndividuais: [],
      modificadorTotal: 0,
      resultadoFinal: firstRes?.t ?? 0,
      criticoSucesso: false,
      criticoFalha: false,
      rolls,
      privadoMestre,
    };

    pushRoll(entry);
  };

  // Handler for rolls triggered from the 3-page D&D 5e Character Sheet -> uses rollInput + pushRoll
  const handleRollFromSheet = (params: {
    sheet: CharacterSheet;
    tipoAcao: 'ataque' | 'salvaguarda' | 'pericia' | 'atributo' | 'iniciativa' | 'magia' | 'macro';
    titulo: string;
    formula: string;
    danoFormula?: string;
    tipoDano?: string;
    privadoMestre: boolean;
    detalhesTexto?: string;
  }) => {
    const resolvedFormula = interpolateSheetVariables(params.formula, params.sheet);
    const rollText = `${resolvedFormula} ${params.titulo}`.trim();

    let parsedGroups: ParsedRollGroup[];
    try {
      parsedGroups = rollInput(rollText, null);
    } catch {
      const fallback = evaluateDiceExpression(params.formula, params.sheet);
      parsedGroups = [
        {
          label: fallback.rotulo || params.titulo,
          formula: fallback.formulaResolvida,
          results: [{ t: fallback.resultadoFinal, d: String(fallback.resultadoFinal) }],
        },
      ];
    }

    const firstRes = parsedGroups[0]?.results[0];
    const isCrit20 = Boolean(firstRes && /\[20\]/.test(firstRes.d));

    let danoExtra: CombatLogEntry['danoExtra'] | undefined;
    if (params.danoFormula) {
      const resolvedDmg = interpolateSheetVariables(params.danoFormula, params.sheet);
      const dmgFormula = isCrit20
        ? resolvedDmg.replace(/^(\d+)d(\d+)/i, (_, c, f) => `${Number(c) * 2}d${f}`)
        : resolvedDmg;
      try {
        const dmgGroups = rollInput(dmgFormula, null);
        const dmgRes = dmgGroups[0]?.results[0];
        if (dmgRes) {
          danoExtra = {
            formula: dmgGroups[0].formula,
            total: dmgRes.t,
            tipo: params.tipoDano || 'Dano',
            dados: [],
            detalhe: dmgRes.d,
          };
        }
      } catch {
        // ignore damage parse error
      }
    }

    const now = Date.now();
    const newEntry: CombatLogEntry = {
      id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: now,
      ts: now,
      autorNome: params.sheet.nomeJogador || userName,
      name: params.sheet.nomePersonagem,
      autorCor: params.sheet.corToken || '#8b5cf6',
      color: params.sheet.corToken || '#8b5cf6',
      personagemId: params.sheet.id,
      personagemNome: params.sheet.nomePersonagem,
      tipoAcao: params.tipoAcao,
      titulo: parsedGroups[0]?.label || params.titulo,
      formulaOriginal: params.formula,
      formulaResolvida: parsedGroups[0]?.formula || resolvedFormula,
      dadosIndividuais: [],
      modificadorTotal: 0,
      resultadoFinal: firstRes?.t ?? 0,
      criticoSucesso: isCrit20,
      criticoFalha: false,
      rolls: parsedGroups,
      danoExtra,
      privadoMestre: params.privadoMestre,
      detalhesTexto: params.detalhesTexto,
    };

    pushRoll(newEntry);
    setSidebarOpen(true);
    setSidebarTab('chat');
  };

  const handleRollTableInitiativeAllTokens = () => {
    const { participantes, logs } = rollTableInitiativeForTokens(
      activeScene.tokens,
      campaign.fichas
    );
    commitCampaignState((prev) => ({
      ...prev,
      iniciativa: {
        ativo: true,
        rodada: 1,
        turnoIndice: 0,
        participantes,
      },
      logsCombate: [...logs, ...prev.logsCombate].slice(0, 40),
    }));
    setSidebarOpen(true);
    setSidebarTab('iniciativa');
  };

  const handleNextInitiativeTurn = () => {
    commitCampaignState((prev) => {
      const count = prev.iniciativa.participantes.length;
      if (count === 0) return prev;
      const nextIdx = (prev.iniciativa.turnoIndice + 1) % count;
      const nextRound = nextIdx === 0 ? prev.iniciativa.rodada + 1 : prev.iniciativa.rodada;
      return {
        ...prev,
        iniciativa: {
          ...prev.iniciativa,
          turnoIndice: nextIdx,
          rodada: nextRound,
        },
      };
    });
  };

  const mustShowLoginScreen =
    authInitialized &&
    !firebaseUser &&
    !guestAccess &&
    !isDirectTabletopLaunch &&
    !isLocalDashboardPreview;

  const shouldShowLoadingOverlay =
    showIntroLoading &&
    !mustShowLoginScreen &&
    (!authInitialized ||
      Boolean(firebaseUser) ||
      guestAccess ||
      isDirectTabletopLaunch ||
      isLocalDashboardPreview);

  const activeRoomEntryBackdrop = roomEntryLoading
    ? campaign.codigoSala === roomEntryLoading.roomCode &&
      campaign.capaCampanhaUrl &&
      campaign.capaCampanhaUrl !== SVG_CAMPAIGN_COVER
      ? campaign.capaCampanhaUrl
      : roomEntryLoading.coverUrl || DEFAULT_CAMPAIGN_COVER_URL
    : DEFAULT_CAMPAIGN_COVER_URL;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#100F0D] text-[#E8E1D2] select-none">
      {/* TELA DE CARREGAMENTO PÓS-LOGIN ROLLPORTAL (~7s) */}
      {shouldShowLoadingOverlay && (
        <RollPortalLoadingScreen
          authReady={authInitialized}
          dataReady={authInitialized && (!firebaseUser || roomsHydrated)}
          minDisplayMs={6550}
          maxWaitMs={7000}
          message="Preparando sua aventura..."
          onFinish={() => setShowIntroLoading(false)}
        />
      )}

      {/* TELA DE CARREGAMENTO AO ENTRAR NA SALA / CONTINUAR AVENTURA (~5.5s COM CAPA DO RPG) */}
      {roomEntryLoading && (
        <RollPortalLoadingScreen
          testId="room-entry-loading-screen"
          authReady={true}
          dataReady={true}
          minDisplayMs={5100}
          maxWaitMs={5600}
          customBackdropSrc={activeRoomEntryBackdrop}
          campaignTitle={
            campaign.codigoSala === roomEntryLoading.roomCode && campaign.nomeCampanha
              ? campaign.nomeCampanha
              : roomEntryLoading.title
          }
          message="Sua aventura começa aqui!!"
          onFinish={() => setRoomEntryLoading(null)}
        />
      )}

      {/* PERSISTENT BACKGROUND AUDIO ENGINE (Plays audio invisibly even when tab or sidebar is closed) */}
      <PersistentAudioEngine
        tracks={campaign.faixasMusica}
        audioPrefs={userPreferences.audio}
      />

      {/* MAIN TACTICAL MAP CANVAS WITH DYNAMIC FOG, LIGHT & ACTIVE TURN LIGHTBULB 💡 */}
      <TacticalMapCanvas
        scene={activeScene}
        sheets={campaign.fichas}
        userRole={userRole}
        currentMoverId={sessionId}
        activePlayingSheetId={activePlayingSheetId}
        fpsMode={fpsMode}
        activeTool={activeMapTool}
        sidebarOpen={sidebarOpen}
        playersPanelOpen={playersPanelOpen}
        zoom={zoom}
        pan={pan}
        onChangePan={setPan}
        onChangeZoom={setZoom}
        selectedTokenId={selectedTokenId}
        activeTurnTokenId={activeTurnToken?.id || null}
        activeTurnFichaId={activeTurnParticipant?.fichaId || null}
        activeTargetLines={pruneStaleTargetLines(campaign.linhasAlvoAtivas, Date.now())}
        activeHealLines={pruneStaleHealLines(campaign.linhasCuraAtivas, Date.now())}
        onHoverToken={(tokId) => {
          hoveredTokenIdRef.current = tokId;
        }}
        remoteLiveDrags={remoteLiveDrags}
        onSelectToken={setSelectedTokenId}
        onMoveToken={handleMoveToken}
        onCancelLiveTokenDrag={handleCancelLiveTokenDrag}
        onUpdateToken={handleUpdateToken}
        onDeleteToken={handleDeleteToken}
        onPlaceLightToken={(gridX, gridY) => {
          const newLight = createInvisibleLightToken(gridX, gridY, 4);
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? { ...c, tokens: [...c.tokens, newLight] }
                : c
            ),
          }));
          setSelectedTokenId(newLight.id);
          setActiveMapTool('hand');
        }}
        onAddWallSegment={(newSegment) => {
          if (userRole !== 'mestre') return;
          setWallUndoStack((prev) => [
            ...prev.slice(-19),
            { sceneId: activeScene.id, previousWalls: [...(activeScene.paredes || [])] },
          ]);
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    colisaoParedesAtiva: true,
                    paredes: insertWallOrDoorSegment(c.paredes, newSegment),
                  }
                : c
            ),
          }));
        }}
        onCommitWallBatch={(mergedWalls) => {
          if (userRole !== 'mestre') return;
          setWallUndoStack((prev) => [
            ...prev.slice(-19),
            { sceneId: activeScene.id, previousWalls: [...(activeScene.paredes || [])] },
          ]);
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    colisaoParedesAtiva: true,
                    paredes: mergedWalls,
                  }
                : c
            ),
          }));
        }}
        canUndoWallBatch={wallUndoStack.length > 0}
        onUndoWallBatch={handleUndoWalls}
        onToggleDoorSegment={(segmentId) => {
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    paredes: (c.paredes || []).map((seg) =>
                      seg.id === segmentId && seg.tipo === 'porta'
                        ? { ...seg, aberta: !seg.aberta }
                        : seg
                    ),
                  }
                : c
            ),
          }));
        }}
        onDeleteWallSegment={(segmentId) => {
          if (userRole !== 'mestre') return;
          setWallUndoStack((prev) => [
            ...prev.slice(-19),
            { sceneId: activeScene.id, previousWalls: [...(activeScene.paredes || [])] },
          ]);
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    paredes: (c.paredes || []).filter((seg) => seg.id !== segmentId),
                  }
                : c
            ),
          }));
        }}
        currentUserName={sanitizedLocalUserName}
        onOpenSheet={(sheetId) => handleOpenSheetGuarded(sheetId)}
        onAddDrawing={(drawing) => {
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id ? { ...c, desenhos: [...c.desenhos, drawing] } : c
            ),
          }));
          setRedoDrawings([]);
        }}
        onUpdateDrawing={(updatedDrawing) => {
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    desenhos: c.desenhos.map((d) =>
                      d.id === updatedDrawing.id ? updatedDrawing : d
                    ),
                  }
                : c
            ),
          }));
        }}
        onDeleteDrawing={(drawingId) => {
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    desenhos: c.desenhos.filter((d) => d.id !== drawingId),
                  }
                : c
            ),
          }));
        }}
        onClearNonTextDrawings={() => {
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    desenhos: c.desenhos.filter((d) => d.tipo === 'text'),
                  }
                : c
            ),
          }));
          setRedoDrawings([]);
        }}
        onChangeActiveTool={setActiveMapTool}
        onToggleSceneFog={() => {
          if (userRole !== 'mestre') return;
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id ? { ...c, nevoaAtiva: !c.nevoaAtiva } : c
            ),
          }));
        }}
        onAddFogArea={(newArea) => {
          if (userRole !== 'mestre') return;
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? { ...c, nevoaAreasManuais: [...(c.nevoaAreasManuais || []), newArea] }
                : c
            ),
          }));
        }}
        onDeleteFogArea={(areaId) => {
          if (userRole !== 'mestre') return;
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    nevoaAreasManuais: (c.nevoaAreasManuais || []).filter(
                      (a) => a.id !== areaId
                    ),
                  }
                : c
            ),
          }));
        }}
        onUndoFogArea={() => {
          if (userRole !== 'mestre') return;
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id
                ? {
                    ...c,
                    nevoaAreasManuais: (c.nevoaAreasManuais || []).slice(0, -1),
                  }
                : c
            ),
          }));
        }}
        onClearFogAreas={() => {
          if (userRole !== 'mestre') return;
          commitCampaignState((prev) => ({
            ...prev,
            cenas: prev.cenas.map((c) =>
              c.id === activeScene.id ? { ...c, nevoaAreasManuais: [] } : c
            ),
          }));
        }}
      />

      {/* TOP-LEFT ROLLPORTAL HUD BAR + PLAYERS PANEL */}
      <div className="fixed top-3 left-3 z-30 flex flex-col gap-2.5 pointer-events-none">
        {topBarCollapsed ? (
          <button
            type="button"
            data-testid="expand-top-bar-btn"
            onClick={() => setTopBarCollapsed(false)}
            title="Expandir barra superior do RollPortal"
            aria-label="Expandir barra superior"
            className="w-fit bg-[#211E18]/95 hover:bg-[#2C281F] border border-[#373126] rounded-2xl px-2.5 py-1.5 shadow-2xl pointer-events-auto flex items-center gap-1.5 text-xs font-bold text-[#E3CB80] hover:text-[#E8E1D2] transition-colors cursor-pointer"
          >
            <RollPortalBrandMark variant="symbol" className="w-5 h-5" />
            <span>RollPortal</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#C4A657]" />
          </button>
        ) : (
        <div className="flex items-center gap-1.5 bg-[#211E18]/95 border border-[#373126] rounded-2xl px-2.5 py-1.5 shadow-2xl pointer-events-auto">
          <button
            type="button"
            data-testid="hud-campaign-hub-logo-btn"
            onClick={() => setShowCampaignHub(true)}
            aria-label="Abrir Tela Inicial de Personagens e Campanha"
            title="Tela Inicial da Campanha (Nome, Foto de Capa & Fichas)"
            className="w-8 h-8 rounded-xl bg-[#100F0D]/90 border border-[#C4A657]/55 flex items-center justify-center hover:bg-[#2C281F] hover:border-[#E3CB80] transition-colors cursor-pointer p-1 shrink-0"
          >
            <RollPortalBrandMark variant="symbol" className="w-6 h-6" />
          </button>

          <div
            data-testid="hud-fixed-role-badge"
            title={
              userRole === 'mestre'
                ? 'Você é o Mestre (Criador da Sala)'
                : 'Você entrou na sala como Jogador'
            }
            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold uppercase flex items-center gap-1 select-none whitespace-nowrap ${
              userRole === 'mestre'
                ? 'bg-[#C4A657]/18 text-[#E3CB80] border border-[#C4A657]/50'
                : 'bg-[#547C55]/25 text-[#E8E1D2] border border-[#547C55]/60'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>{userRole === 'mestre' ? 'Mestre' : 'Jogador'}</span>
          </div>

          <button
            type="button"
            data-testid="toggle-players-panel-btn"
            onClick={() => setPlayersPanelOpen((prev) => !prev)}
            aria-label={
              playersPanelOpen
                ? 'Ocultar aba de Players e Mestre'
                : 'Mostrar aba de Players e Mestre'
            }
            title={
              playersPanelOpen
                ? 'Ocultar aba de Players'
                : 'Mostrar aba de Players'
            }
            className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              playersPanelOpen
                ? 'bg-[#2C281F] text-[#E3CB80] border border-[#C4A657]/45'
                : 'bg-[#100F0D] text-[#E8E1D2] border border-[#373126] hover:bg-[#2C281F] hover:text-[#E3CB80]'
            }`}
          >
            {playersPanelOpen ? (
              <EyeOff className="w-3.5 h-3.5" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-[#C4A657]" />
            )}
            <span>{playersPanelOpen ? 'Ocultar Players' : 'Mostrar Players'}</span>
          </button>

          <button
            type="button"
            data-testid="toggle-top-bar-collapse-btn"
            onClick={() => setTopBarCollapsed(true)}
            aria-label="Diminuir barra superior"
            title="Diminuir / Minimizar barra superior"
            className="p-1.5 rounded-xl text-[#989080] hover:bg-[#2C281F] hover:text-[#E8E1D2] transition-colors cursor-pointer border-l border-[#373126] pl-2"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
        )}

        {/* RollPortal "Players" Card + Room Code + Online Players (Zero Emails!) + Available Sheets */}
        {playersPanelOpen && (
          <div
            data-testid="tabletop-players-panel"
            className="w-[276px] bg-[#211E18]/95 border border-[#373126] rounded-2xl p-3.5 shadow-2xl pointer-events-auto block"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-[#373126]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Users className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
                <span className="text-sm font-bold text-[#E8E1D2] shrink-0">Players</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#547C55]/20 border border-[#547C55]/50 text-[#E8E1D2] font-mono whitespace-nowrap">
                  {onlinePlayersInRoom.length} online
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCampaignHub(true)}
                  aria-label="Criar ou adicionar personagem à campanha"
                  title="Abrir Tela Inicial da Campanha"
                  className="p-1 rounded-lg text-[#989080] hover:text-[#E3CB80] hover:bg-[#2C281F] transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  data-testid="hide-players-panel-btn"
                  onClick={() => setPlayersPanelOpen(false)}
                  aria-label="Ocultar aba de Players e Mestre"
                  title="Ocultar aba de Players e Mestre"
                  className="px-1.5 py-1 rounded-lg bg-[#2C281F] hover:bg-[#373126] text-[#989080] hover:text-[#E8E1D2] text-[10px] font-semibold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Ocultar</span>
                </button>
              </div>
            </div>

            {/* Prominent Unique Room Code + Copy Button */}
            <div
              data-testid="tabletop-room-code-badge"
              className="mb-2.5 px-2.5 py-2 rounded-xl bg-[#100F0D] border border-[#C4A657]/40 flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2 min-w-0">
                <KeyRound className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
                <div className="min-w-0">
                  <span className="block text-[9px] uppercase tracking-wider text-[#989080] font-semibold leading-none mb-0.5">
                    Código da Sala
                  </span>
                  <span className="text-xs font-mono font-extrabold text-[#E3CB80] tracking-wider">
                    {campaign.codigoSala}
                  </span>
                </div>
              </div>
              <button
                type="button"
                data-testid="tabletop-copy-room-code-btn"
                onClick={() => {
                  navigator.clipboard?.writeText(campaign.codigoSala).catch(() => {});
                  setCopiedTabletopCode(true);
                  window.setTimeout(() => setCopiedTabletopCode(false), 1800);
                }}
                className="px-2 py-1 rounded-lg bg-[#2C281F] hover:bg-[#C4A657] text-[#E3CB80] hover:text-[#100F0D] border border-[#C4A657]/45 text-[10px] font-semibold flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                title="Copiar código único desta sala para convidar jogadores"
              >
                {copiedTabletopCode ? (
                  <>
                    <Check className="w-3 h-3 text-[#547C55]" />
                    <span>Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>Copiar</span>
                  </>
                )}
              </button>
            </div>

            {/* Jogadores Online (Zero Emails Ever Shown!) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#989080]">
                <span>Jogadores Online</span>
                <span className="font-mono text-[#547C55]">{onlinePlayersInRoom.length}</span>
              </div>

              <div
                data-testid="online-players-list"
                className="space-y-1 max-h-32 overflow-y-auto pr-0.5"
              >
                {onlinePlayersInRoom.map((player) => {
                  const isSelf = player.sessionId === sessionId;
                  const activeChar = player.fichaAtivaId
                    ? campaign.fichas.find((f) => f.id === player.fichaAtivaId)
                    : null;
                  return (
                    <div
                      key={player.sessionId}
                      data-testid={`online-player-row-${isSelf ? 'self' : player.sessionId}`}
                      className="flex items-center justify-between py-1 px-2 rounded-lg bg-[#100F0D] border border-[#373126]/80 gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <span
                          className="w-2 h-2 rounded-full bg-[#547C55] shrink-0"
                          title="Online agora"
                        />
                        {isSelf ? (
                          <input
                            type="text"
                            aria-label="Meu Nome de Jogador"
                            data-testid="player-identity-input"
                            value={userName}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setUserName(raw.includes('@') ? sanitizePlayerDisplayName(raw, '') : raw);
                            }}
                            onBlur={() =>
                              setUserName((prev) => sanitizePlayerDisplayName(prev, 'Aventureiro'))
                            }
                            title="Seu nome visível na mesa (e-mails nunca são exibidos)"
                            className="w-full bg-transparent hover:bg-[#211E18] focus:bg-[#211E18] border border-transparent focus:border-[#C4A657]/60 rounded px-1 py-0.5 text-xs font-medium text-[#E8E1D2] focus:outline-none truncate"
                          />
                        ) : (
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-[#E8E1D2] truncate">
                              {player.nome}
                            </div>
                            {activeChar && (
                              <div className="text-[10px] text-[#989080] truncate">
                                {activeChar.nomePersonagem}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <span
                        data-testid={isSelf ? 'players-card-role-badge' : undefined}
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 select-none whitespace-nowrap ${
                          player.papel === 'mestre'
                            ? 'bg-[#C4A657]/20 text-[#E3CB80] border border-[#C4A657]/45'
                            : 'bg-[#547C55]/25 text-[#E8E1D2] border border-[#547C55]/60'
                        }`}
                      >
                        {player.papel === 'mestre' ? 'Mestre' : 'Jogador'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Compact Firebase Google Auth status (ZERO email shown!) */}
            <div className="mt-2 pt-2 border-t border-[#373126] flex items-center justify-between gap-2">
              {firebaseUser ? (
                <>
                  <span className="text-[10px] text-[#547C55] font-medium truncate flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#547C55] shrink-0" />
                    <span>Conta sincronizada</span>
                  </span>
                  <button
                    type="button"
                    data-testid="tabletop-google-logout-btn"
                    onClick={handleGoogleLogout}
                    className="px-2 py-0.5 rounded bg-[#2C281F] hover:bg-[#843F3A] border border-[#373126] text-[10px] font-semibold text-[#E8E1D2] flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                    title="Sair da conta Google"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Sair</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  data-testid="tabletop-google-login-btn"
                  onClick={handleGoogleLogin}
                  className="w-full py-1.5 px-2.5 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] hover:border-[#C4A657]/55 text-[11px] font-semibold text-[#E8E1D2] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  title="Conectar com Google para sincronizar a sala em tempo real"
                >
                  <LogIn className="w-3 h-3 text-[#C4A657]" />
                  <span>Conectar com Google</span>
                </button>
              )}
            </div>

            {/* Fichas Disponíveis na Campanha */}
            <div className="mt-2.5 pt-2.5 border-t border-[#373126] space-y-1.5">
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#989080]">
                <span>Fichas Disponíveis</span>
                <span className="font-mono text-[#547C55]">
                  {sheetAvailabilityList.filter((s) => s.disponivel).length}/
                  {sheetAvailabilityList.length}
                </span>
              </div>

              {sheetClaimError && (
                <div className="text-[10px] text-[#E8E1D2] bg-[#843F3A]/25 border border-[#843F3A]/60 rounded-lg px-2 py-1">
                  {sheetClaimError}
                </div>
              )}

              <div
                data-testid="available-sheets-list"
                className="space-y-1 max-h-36 overflow-y-auto pr-0.5"
              >
                {sheetAvailabilityList.length === 0 ? (
                  <div className="text-[11px] text-[#989080] text-center py-2">
                    Nenhuma ficha criada ainda.
                  </div>
                ) : (
                  sheetAvailabilityList.map((item) => {
                    const canClick =
                      userRole === 'mestre' || item.ehMinhaFicha || item.disponivel;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`players-sheet-row-${item.id}`}
                        disabled={!canClick}
                        onClick={() => {
                          if (userRole === 'mestre') {
                            handleOpenSheetGuarded(item.id);
                          } else if (item.ehMinhaFicha) {
                            handleOpenSheetGuarded(item.id);
                          } else if (item.disponivel) {
                            handleSelectAndClaimSheet(item.id);
                          }
                        }}
                        className={`w-full text-left flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                          item.ehMinhaFicha
                            ? 'bg-[#547C55]/18 border-[#547C55]/60 hover:bg-[#547C55]/28 cursor-pointer'
                            : item.disponivel
                              ? 'bg-[#100F0D] border-[#373126]/80 hover:bg-[#2C281F] hover:border-[#C4A657]/50 cursor-pointer'
                              : userRole === 'mestre'
                                ? 'bg-[#100F0D] border-[#373126]/70 hover:bg-[#2C281F] cursor-pointer'
                                : 'bg-[#100F0D]/60 border-[#373126]/50 opacity-70 cursor-not-allowed'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-[#E8E1D2]">
                            {item.nomePersonagem}
                          </div>
                          {item.classeNivel && (
                            <div className="truncate text-[10px] text-[#989080]">
                              {item.classeNivel}
                            </div>
                          )}
                        </div>
                        {item.ehMinhaFicha ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#547C55]/30 text-[#E8E1D2] border border-[#547C55]/60 shrink-0">
                            Sua Ficha
                          </span>
                        ) : item.disponivel ? (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#547C55]/20 text-[#547C55] border border-[#547C55]/45 shrink-0">
                            Disponível
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#2C281F] text-[#E3CB80] border border-[#373126] shrink-0 max-w-[96px] truncate">
                            {item.ocupadoPorNome}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* RIGHT VERTICAL TACTICAL TOOL PALETTE (Aligned cleanly alongside the Right Sidebar) */}
      <div
        className={`fixed top-3 z-30 flex flex-col items-center gap-2 pointer-events-none transition-all ${
          sidebarOpen ? 'right-[416px]' : 'right-3'
        }`}
      >
        {!sidebarOpen && (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Alternar painel lateral RollPortal"
            title="Abrir Painel Lateral (Dados, Iniciativa, Fichas e Notas)"
            className="w-10 h-10 rounded-2xl bg-[#211E18]/95 hover:bg-[#2C281F] border border-[#C4A657]/55 flex items-center justify-center text-[#E3CB80] hover:text-[#E8E1D2] shadow-xl pointer-events-auto cursor-pointer transition-colors"
          >
            <ChevronDown className="w-4 h-4 -rotate-90" />
          </button>
        )}

        <div
          className="flex flex-col items-center gap-1 bg-[#211E18]/95 border border-[#373126] rounded-2xl p-1.5 shadow-2xl pointer-events-auto"
          role="toolbar"
          aria-label="Ferramentas do Mapa Tático"
        >
          <button
            type="button"
            onClick={() => setActiveMapTool('hand')}
            aria-label="Ferramenta Mão (Mover Mapa e Tokens)"
            title="Mão — Mover Mapa e Arrastar Tokens"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              activeMapTool === 'hand'
                ? 'bg-[#C4A657]/20 text-[#E3CB80] border border-[#C4A657]/60'
                : 'text-[#989080] hover:bg-[#2C281F] hover:text-[#E8E1D2]'
            }`}
          >
            <Hand className="w-4 h-4" />
          </button>

          {userRole === 'mestre' && (
            <button
              type="button"
              data-testid="tool-fog-area-btn"
              onClick={() =>
                setActiveMapTool(activeMapTool === 'fog' ? 'hand' : 'fog')
              }
              aria-label="Ferramenta Névoa de Guerra por Área"
              title="Névoa de Guerra — Coloque névoa em áreas específicas (estilo Owlbear) ou alterne o mapa inteiro"
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                activeMapTool === 'fog'
                  ? 'bg-[#C4A657] text-[#100F0D] shadow-lg ring-1 ring-[#E3CB80]'
                  : activeScene.nevoaAtiva || (activeScene.nevoaAreasManuais?.length || 0) > 0
                    ? 'bg-[#C4A657]/20 text-[#E3CB80] border border-[#C4A657]/55'
                    : 'text-[#989080] hover:bg-[#2C281F] hover:text-[#E8E1D2]'
              }`}
            >
              <CloudFog className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            data-testid="tool-draw-pencil-btn"
            onClick={() => setActiveMapTool('draw')}
            aria-label="Ferramenta Pincel Tático"
            title="Desenhar no Mapa"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              activeMapTool === 'draw'
                ? 'bg-[#C4A657] text-[#100F0D]'
                : 'text-[#989080] hover:bg-[#2C281F] hover:text-[#E8E1D2]'
            }`}
          >
            <Pencil className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveMapTool('measure')}
            aria-label="Ferramenta Régua de Distância (5ft)"
            title="Medir Distância e Alcance (5ft / 1,5m)"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              activeMapTool === 'measure'
                ? 'bg-[#C4A657] text-[#100F0D]'
                : 'text-[#989080] hover:bg-[#2C281F] hover:text-[#E8E1D2]'
            }`}
          >
            <Ruler className="w-4 h-4" />
          </button>

          <button
            type="button"
            data-testid="tool-add-light-btn"
            onClick={() =>
              setActiveMapTool(activeMapTool === 'light' ? 'hand' : 'light')
            }
            aria-label="Adicionar Luz no Mapa"
            title="Adicionar [Luz] no Mapa — Clique aqui e depois clique no mapa para colocar um ponto de iluminação invisível"
            className={`w-full px-1.5 py-1.5 rounded-xl transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
              activeMapTool === 'light'
                ? 'bg-[#C4A657] text-[#100F0D] font-bold shadow-lg ring-1 ring-[#E3CB80]'
                : 'text-[#E3CB80] hover:bg-[#2C281F]'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span className="text-[9px] font-bold uppercase leading-none">Luz</span>
          </button>

          {userRole === 'mestre' && (
            <>
              <button
                type="button"
                data-testid="tool-toggle-wall-collision-btn"
                onClick={() => {
                  commitCampaignState((prev) => ({
                    ...prev,
                    cenas: prev.cenas.map((c) => {
                      if (c.id !== activeScene.id) return c;
                      const nextActive = !c.colisaoParedesAtiva;
                      return {
                        ...c,
                        colisaoParedesAtiva: nextActive,
                        paredes: c.paredes || [],
                      };
                    }),
                  }));
                }}
                aria-label="Ativar ou Desativar Colisão de Paredes e Luz Raycasting"
                title={`Colisão de Paredes & Sombra de Luz (${
                  activeScene.colisaoParedesAtiva ? 'Ativada' : 'Desativada'
                }) — Clique para alternar a qualquer momento`}
                className={`w-full px-1.5 py-1.5 rounded-xl transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
                  activeScene.colisaoParedesAtiva
                    ? 'bg-[#C4A657]/20 text-[#E3CB80] border border-[#C4A657]/55 font-bold'
                    : 'text-[#989080] hover:bg-[#2C281F] hover:text-[#E8E1D2]'
                }`}
              >
                <BrickWall className="w-4 h-4" />
                <span className="text-[8px] font-bold uppercase leading-none">
                  {activeScene.colisaoParedesAtiva ? 'Colisão' : 'Sem Col.'}
                </span>
              </button>

              <button
                type="button"
                data-testid="tool-draw-wall-btn"
                onClick={() =>
                  setActiveMapTool(activeMapTool === 'wall' ? 'hand' : 'wall')
                }
                aria-label="Desenhar Parede no Mapa"
                title="Desenhar Parede (Bloqueia passagem de tokens e luz) — Arraste no mapa para criar parede"
                className={`w-full px-1.5 py-1.5 rounded-xl transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
                  activeMapTool === 'wall'
                    ? 'bg-[#C4A657] text-[#100F0D] font-bold shadow-lg ring-1 ring-[#E3CB80]'
                    : 'text-[#E8E1D2] hover:bg-[#2C281F] hover:text-[#E3CB80]'
                }`}
              >
                <BrickWall className="w-4 h-4" />
                <span className="text-[8px] font-bold uppercase leading-none">Parede</span>
              </button>

              <button
                type="button"
                data-testid="tool-add-door-btn"
                onClick={() =>
                  setActiveMapTool(activeMapTool === 'door' ? 'hand' : 'door')
                }
                aria-label="Adicionar Porta no Mapa"
                title="Adicionar Porta (Abrir/Fechar no mapa: aberta passa luz e token, fechada bloqueia tudo) — Arraste no mapa para criar porta"
                className={`w-full px-1.5 py-1.5 rounded-xl transition-colors cursor-pointer flex flex-col items-center gap-0.5 ${
                  activeMapTool === 'door'
                    ? 'bg-[#547C55] text-[#E8E1D2] font-bold shadow-lg ring-1 ring-[#547C55]'
                    : 'text-[#547C55] hover:bg-[#2C281F] hover:text-[#E8E1D2]'
                }`}
              >
                <DoorOpen className="w-4 h-4" />
                <span className="text-[8px] font-bold uppercase leading-none">Porta</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="tool-text-map-btn"
            onClick={() =>
              setActiveMapTool(activeMapTool === 'text' ? 'hand' : 'text')
            }
            aria-label="Ferramenta Texto no Mapa"
            title="Inserir e Editar Texto Personalizado no Mapa"
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              activeMapTool === 'text'
                ? 'bg-[#C4A657] text-[#100F0D]'
                : 'text-[#989080] hover:bg-[#2C281F] hover:text-[#E8E1D2]'
            }`}
          >
            <Type className="w-4 h-4" />
          </button>

          <div className="w-6 h-px bg-[#373126] my-0.5" />

          <button
            type="button"
            onClick={() => {
              if (activeScene.desenhos.length === 0) return;
              const last = activeScene.desenhos[activeScene.desenhos.length - 1];
              setRedoDrawings((r) => [...r, last]);
              commitCampaignState((prev) => ({
                ...prev,
                cenas: prev.cenas.map((c) =>
                  c.id === activeScene.id
                    ? { ...c, desenhos: c.desenhos.slice(0, -1) }
                    : c
                ),
              }));
            }}
            aria-label="Desfazer desenho"
            title="Desfazer"
            className="p-2 rounded-xl text-[#989080] hover:text-[#E8E1D2] hover:bg-[#2C281F] transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (redoDrawings.length === 0) return;
              const nextDraw = redoDrawings[redoDrawings.length - 1];
              setRedoDrawings((r) => r.slice(0, -1));
              commitCampaignState((prev) => ({
                ...prev,
                cenas: prev.cenas.map((c) =>
                  c.id === activeScene.id
                    ? { ...c, desenhos: [...c.desenhos, nextDraw] }
                    : c
                ),
              }));
            }}
            aria-label="Refazer desenho"
            title="Refazer"
            className="p-2 rounded-xl text-[#989080] hover:text-[#E8E1D2] hover:bg-[#2C281F] transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* BOTTOM-LEFT OPTIONS BUTTON & BOTTOM-RIGHT "5ft" SCALE HUD (FPS is controlled in Configurações -> Desempenho) */}
      <button
        type="button"
        onClick={() => setShowCampaignHub(true)}
        aria-label="Abrir Gerenciador Geral da Campanha"
        title="Abrir Tela Inicial & Gerenciador de Campanha"
        className="fixed bottom-3 left-3 z-30 w-10 h-10 rounded-full bg-[#211E18]/95 hover:bg-[#2C281F] border border-[#373126] hover:border-[#C4A657]/60 flex items-center justify-center text-[#989080] hover:text-[#E3CB80] shadow-xl cursor-pointer transition-colors"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      <div className="fixed bottom-3 right-3 z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setZoom(1)}
          aria-label="Escala da grade 5ft"
          title="Escala Tática: 1 Quadrado = 5ft (1,5m) · Clique para resetar zoom"
          className="px-3.5 py-2 rounded-full bg-[#211E18]/95 hover:bg-[#2C281F] border border-[#373126] hover:border-[#C4A657]/60 text-xs font-mono font-semibold text-[#E8E1D2] hover:text-[#E3CB80] shadow-xl cursor-pointer tabular-nums transition-colors"
        >
          {activeScene.escalaUnidade} · {Math.round(zoom * 100)}%
        </button>
      </div>

      {/* BOTTOM-CENTER ROLLPORTAL RESOURCE DOCK — Exclusivo do Mestre */}
      {userRole === 'mestre' && (
        <BottomOwlbearDock
          userRole={userRole}
          sidebarOpen={sidebarOpen}
          activeCategory={activeDockCategory}
          onSelectCategory={setActiveDockCategory}
          searchQuery={dockSearchQuery}
          onChangeSearch={setDockSearchQuery}
          folders={campaign.pastasAssets}
          assets={campaign.assets}
          scenes={campaign.cenas}
          activeSceneId={activeScene.id}
          sheets={campaign.fichas}
          onSelectScene={(sceneId) => {
            commitCampaignState((prev) => ({ ...prev, cenaAtivaId: sceneId }));
          }}
          onCreateScene={(
            nome,
            pastaId,
            bgDataUrl,
            larguraQuadrados,
            alturaQuadrados,
            tamanhoGradePx,
            extraConfig
          ) => {
            if (userRole !== 'mestre') return;
            const novaCena: MapScene = {
              id: `scene-${Date.now()}`,
              nome,
              pastaId,
              fundoUrl: bgDataUrl || '',
              larguraQuadrados: larguraQuadrados || 24,
              alturaQuadrados: alturaQuadrados || 16,
              tamanhoGradePx: tamanhoGradePx || 64,
              escalaUnidade: extraConfig?.escalaUnidade || '5ft',
              proporcaoAspecto: extraConfig?.proporcaoAspecto,
              proporcaoTrancada: extraConfig?.proporcaoTrancada ?? true,
              corGrade: extraConfig?.corGrade || '#ffffff',
              opacidadeGrade: extraConfig?.opacidadeGrade ?? 0.22,
              espessuraLinhaPx: extraConfig?.espessuraLinhaPx ?? 2,
              tipoGrade: extraConfig?.tipoGrade || 'square',
              estiloLinha: extraConfig?.estiloLinha || 'solid',
              snappingAtivo: extraConfig?.snappingAtivo ?? true,
              nevoaAtiva: extraConfig?.nevoaAtiva ?? true,
              iluminacaoDinamicaAtiva: true,
              colisaoParedesAtiva: extraConfig?.colisaoParedesAtiva ?? true,
              paredes: extraConfig?.paredes || [],
              nevoaAreasManuais: [],
              tokens: [],
              desenhos: [],
            };
            commitCampaignState((prev) => ({
              ...prev,
              cenaAtivaId: novaCena.id,
              cenas: [...prev.cenas, novaCena],
            }));
          }}
          onUpdateSceneDimensions={(
            sceneId,
            larguraQuadrados,
            alturaQuadrados,
            tamanhoGradePx,
            extraConfig
          ) => {
            if (userRole !== 'mestre') return;
            commitCampaignState((prev) => ({
              ...prev,
              cenas: prev.cenas.map((c) =>
                c.id === sceneId
                  ? {
                      ...c,
                      ...extraConfig,
                      larguraQuadrados,
                      alturaQuadrados,
                      tamanhoGradePx,
                    }
                  : c
              ),
            }));
          }}
          onDeleteScene={(sceneId) => {
            if (userRole !== 'mestre') return;
            commitCampaignState((prev) => {
              const remaining = prev.cenas.filter((c) => c.id !== sceneId);
              if (remaining.length === 0) {
                const fallbackScene: MapScene = {
                  id: `scene-${Date.now()}`,
                  nome: 'Mapa Tático Principal',
                  pastaId: null,
                  fundoUrl: '',
                  larguraQuadrados: 24,
                  alturaQuadrados: 16,
                  tamanhoGradePx: 64,
                  escalaUnidade: '5ft',
                  nevoaAtiva: true,
                  iluminacaoDinamicaAtiva: true,
                  nevoaAreasManuais: [],
                  tokens: [],
                  desenhos: [],
                };
                return {
                  ...prev,
                  cenaAtivaId: fallbackScene.id,
                  cenas: [fallbackScene],
                };
              }
              const nextActiveId =
                prev.cenaAtivaId === sceneId ? remaining[0].id : prev.cenaAtivaId;
              return {
                ...prev,
                cenaAtivaId: nextActiveId,
                cenas: remaining,
              };
            });
          }}
          onCreateFolder={(nome, categoria) => {
            if (userRole !== 'mestre') return;
            const novaPasta: AssetFolder = {
              id: `folder-${Date.now()}`,
              nome,
              categoria,
              ordem: campaign.pastasAssets.length + 1,
            };
            commitCampaignState((prev) => ({
              ...prev,
              pastasAssets: [...prev.pastasAssets, novaPasta],
            }));
          }}
          onRenameFolder={(folderId, novoNome) => {
            if (userRole !== 'mestre') return;
            commitCampaignState((prev) => ({
              ...prev,
              pastasAssets: prev.pastasAssets.map((f) =>
                f.id === folderId ? { ...f, nome: novoNome } : f
              ),
            }));
          }}
          onDeleteFolder={(folderId) => {
            if (userRole !== 'mestre') return;
            commitCampaignState((prev) => ({
              ...prev,
              pastasAssets: prev.pastasAssets.filter((f) => f.id !== folderId),
              assets: prev.assets.map((a) =>
                a.pastaId === folderId ? { ...a, pastaId: null } : a
              ),
              cenas: prev.cenas.map((c) =>
                c.pastaId === folderId ? { ...c, pastaId: null } : c
              ),
            }));
          }}
          onUploadAssetLossless={(newAsset) => {
            if (userRole !== 'mestre') return;
            commitCampaignState((prev) => ({
              ...prev,
              assets: [newAsset, ...prev.assets],
            }));
          }}
          onUpdateAsset={(updatedAsset) => {
            if (userRole !== 'mestre') return;
            commitCampaignState((prev) => ({
              ...prev,
              assets: prev.assets.map((a) => (a.id === updatedAsset.id ? updatedAsset : a)),
            }));
          }}
          onDeleteAsset={(assetId) => {
            if (userRole !== 'mestre') return;
            commitCampaignState((prev) => ({
              ...prev,
              assets: prev.assets.filter((a) => a.id !== assetId),
            }));
          }}
          onSpawnAssetToMap={(asset) => {
            if (userRole !== 'mestre') return;
            const linkedSheet = asset.fichaPersonagemId
              ? campaign.fichas.find((f) => f.id === asset.fichaPersonagemId)
              : undefined;
            const newTok: MapToken = {
              id: `tok-${Date.now()}`,
              nome: linkedSheet?.nomePersonagem || asset.nome,
              categoria: asset.categoria,
              fichaId: linkedSheet?.id,
              x: 10,
              y: 7,
              larguraQuadrados: asset.padraoQuadrados || 1,
              alturaQuadrados: asset.padraoQuadrados || 1,
              rotacao: 0,
              cor: linkedSheet?.corToken || '#8b5cf6',
              imagemUrl: asset.dataUrl,
              pvAtual: linkedSheet?.pvAtual ?? (asset.categoria === 'character' ? 20 : undefined),
              pvMaximo: linkedSheet?.pvMaximo ?? (asset.categoria === 'character' ? 20 : undefined),
              ca: linkedSheet?.classeArmadura ?? (asset.categoria === 'character' ? 14 : undefined),
              visaoQuadrados:
                linkedSheet?.visaoAlcanceQuadrados ?? (asset.categoria === 'character' ? 6 : 0),
              luzQuadrados:
                linkedSheet?.luzAlcanceQuadrados ?? (asset.categoria === 'prop' ? 4 : 0),
              luzCor: '#f59e0b',
              ocultoParaJogadores: false,
              bloqueado: false,
              condicoes: [],
            };
            commitCampaignState((prev) => ({
              ...prev,
              cenas: prev.cenas.map((c) =>
                c.id === activeScene.id ? { ...c, tokens: [...c.tokens, newTok] } : c
              ),
            }));
            setSelectedTokenId(newTok.id);
          }}
          onOpenSheetById={(sheetId) => handleOpenSheetGuarded(sheetId)}
        />
      )}

      {/* RIGHT QUEST PORTAL SIDEBAR */}
      {sidebarOpen && (
        <RightQuestPortalSidebar
          activeTab={sidebarTab}
          onChangeTab={setSidebarTab}
          sessionId={sessionId}
          userName={userName}
          logs={campaign.logsCombate}
          damageHistory={damageHistory}
          sheets={campaign.fichas}
          activeSheetId={activePlayingSheetId}
          onSelectActiveSheet={handleSelectAndClaimSheet}
          onOpenFullSheet={(sheetId) => handleOpenSheetGuarded(sheetId)}
          onRenameSheet={handleRenameCharacterSheet}
          onDeleteSheet={handleDeleteCharacter}
          userRole={userRole}
          onPushRoll={handlePushRollemRoll}
          onExecuteDamageLine={handleExecuteDamageLine}
          iniciativa={campaign.iniciativa}
          tokensOnMap={activeScene.tokens}
          onRollTableInitiativeAllTokens={handleRollTableInitiativeAllTokens}
          onNextTurn={handleNextInitiativeTurn}
          onFocusTokenOnMap={(tokenId, fichaId) => {
            const targetTok = activeScene.tokens.find(
              (t) => (tokenId && t.id === tokenId) || (fichaId && t.fichaId === fichaId)
            );
            if (targetTok) focusCameraOnToken(targetTok);
          }}
          onResetInitiative={() => {
            commitCampaignState((prev) => ({
              ...prev,
              iniciativa: { ativo: false, rodada: 1, turnoIndice: 0, participantes: [] },
            }));
          }}
          onUpdateParticipantInitiative={(participantId, newTotal) => {
            commitCampaignState((prev) => {
              const updated = prev.iniciativa.participantes
                .map((p) => (p.id === participantId ? { ...p, iniciativaTotal: newTotal } : p))
                .sort((a, b) => b.iniciativaTotal - a.iniciativaTotal);
              return {
                ...prev,
                iniciativa: { ...prev.iniciativa, participantes: updated },
              };
            });
          }}
          musicFolders={campaign.pastasMusica}
          musicTracks={campaign.faixasMusica}
          onCreateMusicFolder={(nome) => {
            const nf: MusicFolder = {
              id: `mfolder-${Date.now()}`,
              nome,
              ordem: campaign.pastasMusica.length + 1,
            };
            commitCampaignState((prev) => ({
              ...prev,
              pastasMusica: [...prev.pastasMusica, nf],
            }));
          }}
          onAddMusicTrack={(trackData) => {
            const nt: MusicTrack = {
              ...trackData,
              id: `track-${Date.now()}`,
            };
            commitCampaignState((prev) => ({
              ...prev,
              faixasMusica: [nt, ...prev.faixasMusica],
            }));
          }}
          onToggleTrackPlay={(trackId) => {
            commitCampaignState((prev) => ({
              ...prev,
              faixasMusica: prev.faixasMusica.map((t) =>
                t.id === trackId ? { ...t, tocando: !t.tocando } : t
              ),
            }));
          }}
          onChangeTrackVolume={(trackId, volume) => {
            commitCampaignState((prev) => ({
              ...prev,
              faixasMusica: prev.faixasMusica.map((t) =>
                t.id === trackId ? { ...t, volume } : t
              ),
            }));
          }}
          onToggleTrackLoop={(trackId) => {
            commitCampaignState((prev) => ({
              ...prev,
              faixasMusica: prev.faixasMusica.map((t) =>
                t.id === trackId ? { ...t, loop: !t.loop } : t
              ),
            }));
          }}
          onDeleteTrack={(trackId) => {
            commitCampaignState((prev) => ({
              ...prev,
              faixasMusica: prev.faixasMusica.filter((t) => t.id !== trackId),
            }));
          }}
          onSyncNoteToToken={(tokenId, patch) => {
            commitCampaignState((prev) => ({
              ...prev,
              cenas: prev.cenas.map((scene) => ({
                ...scene,
                tokens: scene.tokens.map((tok) =>
                  tok.id === tokenId ? { ...tok, ...patch } : tok
                ),
              })),
            }));
          }}
          onCreateTokenFromNote={(note, sheetData) => {
            const newTokId = `tok-note-${Date.now()}`;
            const initials = (note.titulo || 'N').trim().slice(0, 2).toUpperCase();
            const svgAvatar = `data:image/svg+xml;utf8,${encodeURIComponent(
              `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><radialGradient id="g" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#C4A657"/><stop offset="100%" stop-color="#2C281F"/></radialGradient></defs><circle cx="60" cy="60" r="56" fill="url(#g)" stroke="#E3CB80" stroke-width="5"/><text x="60" y="73" text-anchor="middle" font-family="Georgia,serif" font-size="42" font-weight="bold" fill="#100F0D">${initials}</text></svg>`
            )}`;
            const footprint = Math.max(1, Math.min(4, sheetData.tokenTamanhoQuadrados || 1));
            const isBestiaryMonster = Boolean(sheetData.origemBestiario);
            const resolvedImageUrl =
              sheetData.tokenImagemUrl &&
              (sheetData.tokenImagemUrl.startsWith('/api/bestiary/token?') ||
                sheetData.tokenImagemUrl.startsWith('data:image/'))
                ? sheetData.tokenImagemUrl
                : svgAvatar;
            const existingNoteTokens = activeScene.tokens.filter((t) => Boolean(t.notaId)).length;
            const centerX = 10 + (existingNoteTokens % 4);
            const centerY = 7 + Math.floor(existingNoteTokens / 4);
            const newTok: MapToken = {
              id: newTokId,
              nome: note.titulo || 'Nota',
              categoria: 'character',
              notaId: note.id,
              notaOwnerSessionId: sessionIdRef.current,
              x: centerX,
              y: centerY,
              larguraQuadrados: footprint,
              alturaQuadrados: footprint,
              rotacao: 0,
              cor: isBestiaryMonster ? '#843F3A' : '#C4A657',
              imagemUrl: resolvedImageUrl,
              pvAtual: sheetData.pvAtual,
              pvMaximo: sheetData.pvMaximo,
              pvTemporario: sheetData.pvTemporario,
              ca: sheetData.classeArmadura,
              resistenciasDano: sanitizeDamageDefenses(sheetData.resistenciasDano),
              visaoQuadrados: 6,
              luzQuadrados: 0,
              luzCor: '#f59e0b',
              ocultoParaJogadores: false,
              ocultarStatusParaJogadores: true,
              bloqueado: false,
              condicoes: [...sheetData.condicoes],
            };
            commitCampaignState((prev) => ({
              ...prev,
              cenas: prev.cenas.map((c) =>
                c.id === activeScene.id ? { ...c, tokens: [...c.tokens, newTok] } : c
              ),
            }));
            setSelectedTokenId(newTokId);
            return newTokId;
          }}
          onApplyNoteDamageLog={({ noteTitle, tokenId, breakdown, report }) => {
            const now = Date.now();
            const absInfo = report.absorvido > 0 ? ` · Temp absorveu ${report.absorvido}` : '';
            const summaryParts = breakdown.items.map((it) => {
              const multTag = formatDamageMultiplierTag(it.multiplier);
              return `${it.label}${multTag ? ` (${multTag})` : ''}: ${it.finalTotal}`;
            });
            const breakdownSummary = summaryParts.join(' · ');

            const rollsForLog: ParsedRollGroup[] = [
              ...breakdown.items.map((it) => {
                const multTag = formatDamageMultiplierTag(it.multiplier);
                const defenseLabel =
                  it.defenseApplied === 'imunidade'
                    ? 'Imune · 0'
                    : it.defenseApplied === 'resistencia'
                      ? 'Resistência · ½'
                      : multTag;
                return {
                  label: `${it.label}${defenseLabel ? ` [${defenseLabel}]` : ''}`,
                  formula: it.formula,
                  results: [
                    {
                      t: it.finalTotal,
                      d:
                        it.detail !== String(it.finalTotal) || Boolean(defenseLabel)
                          ? `${it.detail}${defenseLabel ? ` → ${it.finalTotal}` : ''}`
                          : String(it.finalTotal),
                    },
                  ],
                };
              }),
              {
                label: `Total em ${noteTitle}`,
                formula: breakdown.items.map((i) => i.formula).join(' + '),
                results: [
                  {
                    t: breakdown.totalFinal,
                    d: `PV ${report.antes.pv}→${report.depois.pv} (Temp ${report.antes.temp}→${report.depois.temp})${absInfo}`,
                  },
                ],
              },
            ];

            pushRoll({
              id: `log-note-dmg-${now}-${Math.random().toString(36).slice(2, 6)}`,
              timestamp: now,
              ts: now,
              autorNome: userName,
              name: noteTitle,
              autorCor: '#C4A657',
              color: '#C4A657',
              personagemNome: noteTitle,
              tipoAcao: 'dano',
              titulo: `Dano na Nota: ${noteTitle}`,
              formulaOriginal: breakdownSummary,
              formulaResolvida: breakdown.items.map((i) => i.formula).join(' + '),
              dadosIndividuais: [],
              modificadorTotal: 0,
              resultadoFinal: breakdown.totalFinal,
              criticoSucesso: false,
              criticoFalha: false,
              rolls: rollsForLog,
              privadoMestre: false,
            });

            if (breakdown.totalFinal > 0) {
              const bloodAlert: BloodDamageAlertEvent = {
                id: `blood-note-${now}-${Math.random().toString(36).slice(2, 6)}`,
                roomCode: activeRoomCodeRef.current,
                sceneId: activeScene.id,
                targetTokenId: tokenId || `note-self-${now}`,
                targetName: noteTitle,
                totalDamage: breakdown.totalFinal,
                breakdownSummary,
                ts: now,
              };
              seenBloodAlertIdsRef.current.add(bloodAlert.id);
              setActiveBloodAlert(bloodAlert);
            }
          }}
          onCloseSidebar={() => setSidebarOpen(false)}
        />
      )}

      {/* FULL 3-PAGE D&D 5E CHARACTER SHEET DRAWER MODAL */}
      {openedSheetModal && (
        <CharacterSheetDrawer
          sheet={openedSheetModal}
          onUpdateSheet={handleUpdateCharacterSheet}
          onRollFromSheet={handleRollFromSheet}
          onClose={() => setActiveSheetModalId(null)}
        />
      )}

      {/* INITIAL CAMPAIGN HUB & QUICK CHARACTER CREATOR MODAL */}
      {showCampaignHub && !showRoomsScreen && (
        <CampaignHubModal
          campaign={campaign}
          activeSheetId={activePlayingSheetId}
          sessionId={sessionId}
          userRole={userRole}
          userName={userName}
          sheetClaimError={sheetClaimError}
          onChangeUserName={setUserName}
          onUpdateCampaignMeta={(nomeCampanha, capaCampanhaUrl) => {
            const nextCover = capaCampanhaUrl ?? campaign.capaCampanhaUrl;
            commitCampaignState((prev) => ({
              ...prev,
              nomeCampanha,
              capaCampanhaUrl: nextCover,
            }));
            setOwlbearRooms((prevRooms) => {
              const updated = prevRooms.map((r) =>
                r.codigo === campaign.codigoSala
                  ? {
                      ...r,
                      nome: nomeCampanha,
                      imagemMesaUrl: nextCover || r.imagemMesaUrl,
                    }
                  : r
              );
              saveOwlbearRooms(updated);
              return updated;
            });
          }}
          onSelectSheet={handleSelectAndClaimSheet}
          onReleaseSheetLock={handleReleaseSheetLock}
          onOpenFullSheet={(sheetId) => {
            const targetSheet = campaign.fichas.find((f) => f.id === sheetId);
            if (!canUserOpenCharacterSheet(targetSheet, userRole, activePlayingSheetId, sessionId)) {
              return;
            }
            setShowCampaignHub(false);
            setActiveSheetModalId(sheetId);
          }}
          onCreateCharacter={handleCreateCharacterFromHub}
          onDeleteCharacter={handleDeleteCharacter}
          onAddCampaignNameOnly={(name) => {
            commitCampaignState((prev) => ({
              ...prev,
              nomesCampanha: syncCampaignCharacterNames([...prev.nomesCampanha, name], prev.fichas),
            }));
          }}
          onRemoveCampaignName={(name) => {
            commitCampaignState((prev) => ({
              ...prev,
              nomesCampanha: prev.nomesCampanha.filter((n) => n !== name),
            }));
          }}
          onEnterTabletop={() => {
            setShowCampaignHub(false);
          }}
          onBackToRooms={() => {
            setShowCampaignHub(false);
            setShowRoomsScreen(true);
          }}
          onImportCampaignJson={(importedState) => {
            const { cleaned } = sanitizeLegacyCampaignState(importedState);
            commitCampaignState(() => cleaned);
          }}
        />
      )}

      {/* TELA DE LOGIN OFICIAL DO ROLLPORTAL (USUÁRIO NÃO AUTENTICADO) */}
      {mustShowLoginScreen && (
        <RollPortalLoginScreen
          authError={authError}
          onGoogleLogin={handleGoogleLogin}
          onContinueWithoutAccount={handleContinueWithoutAccount}
        />
      )}

      {/* DASHBOARD EXTERNO DO ROLLPORTAL (INÍCIO, SALAS, CONFIGURAÇÕES, FEEDBACK) */}
      {showRoomsScreen && !mustShowLoginScreen && (
        <RollPortalDashboard
          rooms={owlbearRooms}
          maxGmRooms={2}
          firebaseUser={firebaseUser}
          preferences={userPreferences}
          onUpdatePreferences={handleUpdateUserPreferences}
          onGoogleLogout={handleGoogleLogout}
          onUpdateRooms={(nextRooms) => {
            setOwlbearRooms(nextRooms);
            saveOwlbearRooms(nextRooms);
          }}
          onSyncGmRoomMeta={(roomCode, nome, imagemMesaUrl) => {
            if (roomCode === campaign.codigoSala) {
              commitCampaignState((prev) => ({
                ...prev,
                nomeCampanha: nome,
                capaCampanhaUrl: imagemMesaUrl || prev.capaCampanhaUrl,
              }));
            }
          }}
          onOpenRoomHub={(room) => {
            const enforcedRole = resolveRoomRoleForEntry(room);
            handleChangeUserRole(enforcedRole);
            setSheetClaimError('');

            // Registra acesso real mais recente para o destaque da página Início
            const accessTs = Date.now();
            setOwlbearRooms((prevRooms) => {
              const stamped = prevRooms.map((r) =>
                r.id === room.id ? { ...r, ultimoAcessoEm: accessTs } : r
              );
              saveOwlbearRooms(stamped);
              return stamped;
            });

            const targetCode = room.codigo;
            const isSwitchingRoom = targetCode !== campaign.codigoSala;

            if (isSwitchingRoom) {
              activeRoomCodeRef.current = targetCode;
              roomHydratedFromCloudRef.current = !firebaseUser;
              lastServerUpdatedAtRef.current = 0;
              lastLocalMutationTsRef.current = 0;
              lastPersistedMutationTsRef.current = 0;
              roomOwnerIdRef.current = null;
              setRemoteLiveDrags({});
              if (firebaseUser) {
                pendingRoleOnHydrateRef.current = enforcedRole;
              }
            }

            // NEVER call commitCampaignState here when switching rooms — doing so would
            // overwrite the cloud Firestore room with INITIAL_CAMPAIGN_STATE before onSnapshot loads it!
            if (isSwitchingRoom && firebaseUser) {
              setCampaign({
                ...INITIAL_CAMPAIGN_STATE,
                nomeCampanha: room.nome,
                codigoSala: targetCode,
                capaCampanhaUrl: room.imagemMesaUrl || INITIAL_CAMPAIGN_STATE.capaCampanhaUrl,
                mestreSessionId: enforcedRole === 'mestre' ? sessionId : null,
                mestreNome: enforcedRole === 'mestre' ? userName : 'Mestre',
              });
            } else {
              let claimedSheetForLocal = false;
              setCampaign((prev) => {
                let nextFichas = prev.fichas;
                if (enforcedRole === 'jogador') {
                  const alreadyOwned = prev.fichas.find(
                    (f) => f.ocupadoPorSessionId === sessionId
                  );
                  const targetSheet =
                    alreadyOwned ||
                    prev.fichas.find(
                      (f) =>
                        !f.ehMestreOculto &&
                        (!f.ocupadoPorSessionId || f.ocupadoPorSessionId === sessionId)
                    );
                  if (targetSheet) {
                    setActivePlayingSheetId(targetSheet.id);
                    const claimRes = claimCharacterSheetForPlayer(
                      prev.fichas,
                      targetSheet.id,
                      sessionId,
                      userName,
                      'jogador'
                    );
                    if (claimRes.claimed) {
                      nextFichas = claimRes.updatedSheets;
                      claimedSheetForLocal = !alreadyOwned;
                    }
                  }
                }
                return {
                  ...prev,
                  fichas: nextFichas,
                  nomeCampanha: room.nome,
                  codigoSala: targetCode,
                  capaCampanhaUrl: room.imagemMesaUrl || prev.capaCampanhaUrl,
                };
              });
              if (claimedSheetForLocal) {
                lastLocalMutationTsRef.current = Date.now();
              }
            }

            const resolvedEntryCover =
              room.imagemMesaUrl && room.imagemMesaUrl !== SVG_CAMPAIGN_COVER
                ? room.imagemMesaUrl
                : !isSwitchingRoom &&
                    campaign.capaCampanhaUrl &&
                    campaign.capaCampanhaUrl !== SVG_CAMPAIGN_COVER
                  ? campaign.capaCampanhaUrl
                  : DEFAULT_CAMPAIGN_COVER_URL;

            setRoomEntryLoading({
              roomCode: targetCode,
              title: room.nome,
              coverUrl: resolvedEntryCover,
            });
            setShowRoomsScreen(false);
            setShowCampaignHub(true);
          }}
        />
      )}

      {/* T-Key Floating Targeted Damage Panel */}
      {damagePanelState && !showRoomsScreen && !showCampaignHub && !roomEntryLoading && (() => {
        const panelTargetToken = damagePanelState.targetTokenId
          ? activeScene.tokens.find((t) => t.id === damagePanelState.targetTokenId) || null
          : null;
        const norm = (v?: string | null) =>
          (v || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
        const panelTargetSheet = panelTargetToken
          ? (panelTargetToken.fichaId
              ? campaign.fichas.find((f) => f.id === panelTargetToken.fichaId) || null
              : null) ||
            (norm(panelTargetToken.nome)
              ? campaign.fichas.find(
                  (f) => !f.ehMestreOculto && norm(f.nomePersonagem) === norm(panelTargetToken.nome)
                ) || null
              : null)
          : null;
        return (
          <DamageTargetPanel
            tokens={activeScene.tokens}
            attackerTokenId={damagePanelState.attackerTokenId}
            targetTokenId={damagePanelState.targetTokenId}
            targetDefenses={resolveTargetDefenses(panelTargetToken, panelTargetSheet)}
            sidebarOpen={sidebarOpen}
            onChangeAttacker={(tokId) => {
              setDamagePanelState((prev) => {
                if (!prev) return prev;
                publishActiveDamagePair(prev.lineId, tokId, prev.targetTokenId);
                return { ...prev, attackerTokenId: tokId };
              });
            }}
            onChangeTarget={(tokId) => {
              setDamagePanelState((prev) => {
                if (!prev) return prev;
                publishActiveDamagePair(prev.lineId, prev.attackerTokenId, tokId);
                return { ...prev, targetTokenId: tokId };
              });
            }}
            onApply={handleApplyTargetedDamage}
            onClose={handleCloseDamagePanel}
          />
        );
      })()}

      {/* Targeted Healing Floating Panel (opened by pressing "R" on a token) */}
      {healPanelState && !showRoomsScreen && !showCampaignHub && !roomEntryLoading && (() => {
        const panelTargetToken = healPanelState.targetTokenId
          ? activeScene.tokens.find((t) => t.id === healPanelState.targetTokenId) || null
          : null;
        const norm = (v?: string | null) =>
          (v || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim();
        const panelTargetSheet = panelTargetToken
          ? (panelTargetToken.fichaId
              ? campaign.fichas.find((f) => f.id === panelTargetToken.fichaId) || null
              : null) ||
            (norm(panelTargetToken.nome)
              ? campaign.fichas.find(
                  (f) => !f.ehMestreOculto && norm(f.nomePersonagem) === norm(panelTargetToken.nome)
                ) || null
              : null)
          : null;
        const canSeeHp = panelTargetToken
          ? shouldShowTokenCombatStats(panelTargetToken, userRole)
          : false;
        const hpPreview =
          canSeeHp && (panelTargetSheet || panelTargetToken)
            ? {
                pvAtual: panelTargetSheet?.pvAtual ?? panelTargetToken?.pvAtual ?? 0,
                pvMaximo: panelTargetSheet?.pvMaximo ?? panelTargetToken?.pvMaximo ?? 0,
                pvTemporario: panelTargetSheet?.pvTemporario ?? panelTargetToken?.pvTemporario ?? 0,
              }
            : null;
        return (
          <HealTargetPanel
            tokens={activeScene.tokens}
            healerTokenId={healPanelState.healerTokenId}
            targetTokenId={healPanelState.targetTokenId}
            targetHpPreview={hpPreview}
            sidebarOpen={sidebarOpen}
            onChangeHealer={(tokId) => {
              setHealPanelState((prev) => {
                if (!prev) return prev;
                publishActiveHealPair(prev.lineId, tokId, prev.targetTokenId);
                return { ...prev, healerTokenId: tokId };
              });
            }}
            onChangeTarget={(tokId) => {
              setHealPanelState((prev) => {
                if (!prev) return prev;
                publishActiveHealPair(prev.lineId, prev.healerTokenId, tokId);
                return { ...prev, targetTokenId: tokId };
              });
            }}
            onApply={handleApplyTargetedHeal}
            onClose={handleCloseHealPanel}
          />
        );
      })()}

      {/* Dripping Blood Overlay — rendered strictly only on the damaged token owner's screen */}
      <BloodDamageOverlay
        alert={activeBloodAlert}
        onDone={handleBloodOverlayDone}
      />

      {/* Animated Green Crosses Overlay — rendered strictly only on the healed token owner's screen */}
      <HealCrossesOverlay
        alert={activeHealAlert}
        onDone={handleHealOverlayDone}
      />
    </div>
  );
}
