import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  EyeOff,
  Trash2,
  Plus,
  Minus,
  DoorOpen,
  DoorClosed,
  Move,
} from 'lucide-react';
import type {
  ActiveDamageTargetLine,
  CharacterSheet,
  ExploredFogCircle,
  FogPolygon,
  MapDrawing,
  MapScene,
  MapToken,
  MapWallSegment,
} from '../types/vtt.ts';
import { resolveTargetLineEndpoints } from '../utils/damageTargeting.ts';
import {
  buildSmoothFalloffGradientStops,
  computeDynamicTokenVisionCircles,
  computePlayerExploredMemoryCircles,
  computeVisibilityPolygon,
  getBlockingWallsPx,
  getConditionMeta,
  isPlayerTokenTouchingDoor,
  isTokenInsideFog,
  recordTokenFogMemoryPath,
  recordTokenFogMemoryStep,
  resolveTokenMovementWithWalls,
} from '../utils/dndRules.ts';
import {
  DEFAULT_WALL_PENCIL_CONFIG,
  organizePencilStrokesToWalls,
  snapPointToLocalImageEdge,
  type GridPoint,
  type WallPencilConfig,
} from '../utils/wallPencilEngine.ts';
import {
  WallPencilToolOverlay,
  type WallDrawSubMode,
} from './WallPencilToolOverlay.tsx';
import {
  LIVE_SEND_THROTTLE_MS,
  canUserStartDraggingToken,
  stepTokenInterpolation,
  type LiveTokenDragPacket,
} from '../utils/liveTokenSync.ts';
import {
  DEFAULT_MAP_TEXT_STYLE,
  createMapTextDrawing,
  normalizeMapTextStyle,
  type MapTextStyleConfig,
} from '../utils/tabletopPolish.ts';
import { MapTextStyleToolbar } from './MapTextStyleToolbar.tsx';
import { TokenContextMenu } from './TokenContextMenu.tsx';
import { TokenInfoPopover } from './TokenInfoPopover.tsx';
import { FogToolOverlay, type FogBrushMode } from './FogToolOverlay.tsx';
import { DrawToolOverlay } from './DrawToolOverlay.tsx';
import {
  DEFAULT_DRAW_STYLE,
  computeDrawingDimensionBadge,
  constrainShapeEndPoint,
  createDrawingFromTool,
  findDrawingAtPoint,
  getArrowHeadPoints,
  getConeVertices,
  getDrawingBoundingBox,
  getEffectiveStrokeOpacity,
  getStrokeDashArray,
  getTriangleVertices,
  magneticSnapPoint,
  translateDrawingPoints,
  type DrawStyleConfig,
} from '../utils/drawingEngine.ts';
import {
  computePolygonBounds,
  evaluateBaseFogAtPoint,
  evaluateFogPencilClosure,
  hasActiveFogCoverage,
  mergeFogPencilStroke,
  moveWallEndpointFree,
  normalizeFogRect,
  translateWallSegmentFree,
} from '../utils/tacticalControlsEngine.ts';

export type ActiveMapTool =
  | 'hand'
  | 'select'
  | 'fog'
  | 'light'
  | 'wall'
  | 'door'
  | 'draw'
  | 'measure'
  | 'pointer'
  | 'text';

export type FpsMode = '60' | '120' | '240' | 'unlimited';

interface TacticalMapCanvasProps {
  scene: MapScene;
  sheets: CharacterSheet[];
  userRole: 'mestre' | 'jogador';
  currentMoverId?: string;
  activePlayingSheetId?: string | null;
  remoteLiveDrags?: Record<string, LiveTokenDragPacket>;
  fpsMode?: FpsMode;
  activeTool: ActiveMapTool;
  sidebarOpen?: boolean;
  playersPanelOpen?: boolean;
  zoom: number;
  pan: { x: number; y: number };
  onChangePan: (pan: { x: number; y: number }) => void;
  onChangeZoom: (zoom: number) => void;
  selectedTokenId: string | null;
  activeTurnTokenId?: string | null;
  activeTurnFichaId?: string | null;
  activeTargetLines?: ActiveDamageTargetLine[];
  onHoverToken?: (tokenId: string | null) => void;
  onSelectToken: (tokenId: string | null) => void;
  onMoveToken: (
    tokenId: string,
    newX: number,
    newY: number,
    isLiveDrag?: boolean,
    seq?: number,
    updatedMemory?: ExploredFogCircle[]
  ) => void;
  onCancelLiveTokenDrag?: (tokenId: string) => void;
  onUpdateToken: (updated: MapToken) => void;
  onDeleteToken: (tokenId: string) => void;
  onPlaceLightToken?: (gridX: number, gridY: number) => void;
  onAddWallSegment?: (segment: MapWallSegment) => void;
  onCommitWallBatch?: (mergedWalls: MapWallSegment[]) => void;
  canUndoWallBatch?: boolean;
  onUndoWallBatch?: () => void;
  onToggleDoorSegment?: (segmentId: string) => void;
  onDeleteWallSegment?: (segmentId: string) => void;
  currentUserName?: string;
  onOpenSheet: (sheetId: string) => void;
  onAddDrawing: (drawing: MapDrawing) => void;
  onUpdateDrawing?: (drawing: MapDrawing) => void;
  onDeleteDrawing?: (drawingId: string) => void;
  onClearNonTextDrawings?: () => void;
  onChangeActiveTool?: (tool: ActiveMapTool) => void;
  onToggleSceneFog: () => void;
  onAddFogArea?: (area: FogPolygon) => void;
  onDeleteFogArea?: (areaId: string) => void;
  onUndoFogArea?: () => void;
  onClearFogAreas?: () => void;
}

function hexColorToRgbString(hex: string): string {
  const clean = (hex || '#C4A657').replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16) || 196;
    const g = parseInt(clean.slice(2, 4), 16) || 166;
    const b = parseInt(clean.slice(4, 6), 16) || 87;
    return `${r}, ${g}, ${b}`;
  }
  return '196, 166, 87';
}

export const TacticalMapCanvas: React.FC<TacticalMapCanvasProps> = ({
  scene,
  sheets,
  userRole,
  currentMoverId = 'local-user',
  activePlayingSheetId,
  remoteLiveDrags = {},
  fpsMode = 'unlimited',
  activeTool,
  sidebarOpen = true,
  playersPanelOpen = true,
  zoom,
  pan,
  onChangePan,
  onChangeZoom,
  selectedTokenId,
  activeTurnTokenId,
  activeTurnFichaId,
  activeTargetLines = [],
  onHoverToken,
  onSelectToken,
  onMoveToken,
  onCancelLiveTokenDrag,
  onUpdateToken,
  onDeleteToken,
  onPlaceLightToken,
  onAddWallSegment,
  onCommitWallBatch,
  canUndoWallBatch = false,
  onUndoWallBatch,
  onToggleDoorSegment,
  onDeleteWallSegment,
  currentUserName = 'Mesa',
  onOpenSheet,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onClearNonTextDrawings,
  onChangeActiveTool,
  onToggleSceneFog,
  onAddFogArea,
  onDeleteFogArea,
  onUndoFogArea,
  onClearFogAreas,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseFogCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const memoryCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafMoveRef = useRef<number | null>(null);
  const tokenDomNodesRef = useRef<Record<string, HTMLDivElement | null>>({});
  const lastReactFogSyncRef = useRef<{ x: number; y: number; ts: number }>({
    x: -999,
    y: -999,
    ts: 0,
  });
  const renderedMemoryCountRef = useRef<number>(0);
  const renderedMemoryContextKeyRef = useRef<string>('');

  // Dragging state & synchronous refs for zero-lag Unlimited FPS token movement
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [draggingTokenId, setDraggingTokenId] = useState<string | null>(null);
  const draggingTokenIdRef = useRef<string | null>(null);
  const dragOffsetGridRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [liveDragPos, setLiveDragPos] = useState<{
    tokenId: string;
    x: number;
    y: number;
    memoriaExplorada?: ExploredFogCircle[];
  } | null>(null);
  const liveDragPosRef = useRef<{
    tokenId: string;
    x: number;
    y: number;
    memoriaExplorada?: ExploredFogCircle[];
  } | null>(null);
  const dragOriginRef = useRef<{ tokenId: string; origX: number; origY: number } | null>(
    null
  );
  // Monotonically increasing sequence counter across the whole session (never reset to 1!)
  const dragSeqRef = useRef<number>(1);
  const lastLiveBroadcastRef = useRef<number>(0);
  const lastRecordedMemPosRef = useRef<{ x: number; y: number }>({ x: -999, y: -999 });
  const memoryPolygonCacheRef = useRef<Map<string, Array<{ x: number; y: number }>>>(
    new Map()
  );
  const [wallCollisionFlash, setWallCollisionFlash] = useState<boolean>(false);
  const [conflictLockNotice, setConflictLockNotice] = useState<string>('');

  // Smooth high-FPS interpolation state for remote tokens being dragged by other players
  const [interpolatedRemotePos, setInterpolatedRemotePos] = useState<
    Record<string, { x: number; y: number; moverName: string; pinnedUntilTs?: number }>
  >({});
  const remoteTargetsRef = useRef<
    Record<string, { targetX: number; targetY: number; moverName: string }>
  >({});

  // Wall / Door live drawing state (for GM)
  const [wallDraft, setWallDraft] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    tipo: 'parede' | 'porta';
  } | null>(null);

  // Freehand Wall Pencil (Riscar e Concluir) state
  const [wallSubMode, setWallSubMode] = useState<WallDrawSubMode>('pencil');
  const [wallPencilConfig, setWallPencilConfig] = useState<WallPencilConfig>(
    DEFAULT_WALL_PENCIL_CONFIG
  );
  const [wallPencilStrokes, setWallPencilStrokes] = useState<GridPoint[][]>([]);
  const [activeWallPencilStroke, setActiveWallPencilStroke] = useState<GridPoint[]>([]);
  const activeWallPencilStrokeRef = useRef<GridPoint[]>([]);
  const [shiftHeldDuringPencil, setShiftHeldDuringPencil] = useState<boolean>(false);
  const mapImageBufferRef = useRef<{
    url: string;
    width: number;
    height: number;
    data: Uint8ClampedArray;
  } | null>(null);

  // Live free (non-grid-snapping) endpoint/segment dragging state for concluded walls & doors
  const [liveWallEdit, setLiveWallEdit] = useState<{
    wallId: string;
    mode: 'start' | 'end' | 'move';
    startGridX: number;
    startGridY: number;
    origWalls: MapWallSegment[];
    currentWalls: MapWallSegment[];
  } | null>(null);
  const liveWallEditRef = useRef<{
    wallId: string;
    mode: 'start' | 'end' | 'move';
    startGridX: number;
    startGridY: number;
    origWalls: MapWallSegment[];
    currentWalls: MapWallSegment[];
  } | null>(null);

  // Owlbear-style manual area fog tool state (defaults to freehand Lápis Circular with mandatory tip-closure)
  const [fogBrushMode, setFogBrushMode] = useState<FogBrushMode>('add-pencil');
  const [fogRectDraft, setFogRectDraft] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    revelado: boolean;
  } | null>(null);
  const fogRectDraftRef = useRef<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    revelado: boolean;
  } | null>(null);
  const [fogPolyPoints, setFogPolyPoints] = useState<{ x: number; y: number }[]>([]);
  const [fogPolyCursor, setFogPolyCursor] = useState<{ x: number; y: number } | null>(null);
  const [fogPencilPoints, setFogPencilPoints] = useState<{ x: number; y: number }[]>([]);
  const [activeFogPencilStroke, setActiveFogPencilStroke] = useState<{ x: number; y: number }[]>([]);
  const activeFogPencilStrokeRef = useRef<{ x: number; y: number }[]>([]);
  const fogPencilPointsRef = useRef<{ x: number; y: number }[]>([]);
  useEffect(() => {
    fogPencilPointsRef.current = fogPencilPoints;
  }, [fogPencilPoints]);

  // Right-click vertical context menu & side-anchored "Ver informação" popover for tokens
  const [contextMenuTokenId, setContextMenuTokenId] = useState<string | null>(null);
  const [infoPopoverTokenId, setInfoPopoverTokenId] = useState<string | null>(null);

  // Ruler measurement state
  const [measurePoints, setMeasurePoints] = useState<{
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);

  // Freehand, preset shape & eraser drawing state
  const [drawStyle, setDrawStyle] = useState<DrawStyleConfig>(DEFAULT_DRAW_STYLE);
  const [currentStroke, setCurrentStroke] = useState<{ x: number; y: number }[]>([]);
  const currentStrokeRef = useRef<{ x: number; y: number }[]>([]);
  const [drawShapeDraft, setDrawShapeDraft] = useState<{
    mode: Exclude<DrawStyleConfig['mode'], 'freehand' | 'eraser' | 'move'>;
    start: { x: number; y: number };
    end: { x: number; y: number };
  } | null>(null);
  const drawShapeDraftRef = useRef<{
    mode: Exclude<DrawStyleConfig['mode'], 'freehand' | 'eraser' | 'move'>;
    start: { x: number; y: number };
    end: { x: number; y: number };
  } | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hoveredEraseDrawingId, setHoveredEraseDrawingId] = useState<string | null>(null);
  const [hoveredMoveDrawingId, setHoveredMoveDrawingId] = useState<string | null>(null);
  const [drawSnapGuides, setDrawSnapGuides] = useState<{ x: number | null; y: number | null } | null>(null);
  const isErasingDragRef = useRef<boolean>(false);
  const [draggingDrawing, setDraggingDrawing] = useState<{
    id: string;
    original: MapDrawing;
    startPointer: { x: number; y: number };
    livePoints: { x: number; y: number }[];
  } | null>(null);
  const draggingDrawingRef = useRef<{
    id: string;
    original: MapDrawing;
    startPointer: { x: number; y: number };
    livePoints: { x: number; y: number }[];
  } | null>(null);

  // Interactive Tactical Map Text Tool state
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [draftTextStyle, setDraftTextStyle] = useState<MapTextStyleConfig>(DEFAULT_MAP_TEXT_STYLE);
  const [focusTextInputTrigger, setFocusTextInputTrigger] = useState<number>(0);
  const [draggingText, setDraggingText] = useState<{
    id: string;
    offsetX: number;
    offsetY: number;
    liveX: number;
    liveY: number;
  } | null>(null);
  const draggingTextRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
    liveX: number;
    liveY: number;
  } | null>(null);

  const selectedTextDrawing = useMemo(
    () =>
      selectedTextId
        ? scene.desenhos.find((d) => d.id === selectedTextId && d.tipo === 'text') || null
        : null,
    [scene.desenhos, selectedTextId]
  );

  // Sync draft style whenever a different text item is selected
  useEffect(() => {
    if (selectedTextDrawing) {
      setDraftTextStyle(normalizeMapTextStyle(selectedTextDrawing));
    }
  }, [selectedTextDrawing?.id]);

  // Clear text selection if switching to another non-hand/non-text tool or selecting a token
  useEffect(() => {
    if (selectedTokenId) {
      setSelectedTextId(null);
    }
  }, [selectedTokenId]);

  useEffect(() => {
    if (activeTool === 'text') {
      onSelectToken(null);
      setContextMenuTokenId(null);
      setInfoPopoverTokenId(null);
    } else if (activeTool !== 'hand' && activeTool !== 'select') {
      setSelectedTextId(null);
      setContextMenuTokenId(null);
      setInfoPopoverTokenId(null);
    }
    if (activeTool !== 'fog') {
      setFogRectDraft(null);
      fogRectDraftRef.current = null;
      setFogPolyPoints([]);
      setFogPolyCursor(null);
      setFogPencilPoints([]);
      fogPencilPointsRef.current = [];
      setActiveFogPencilStroke([]);
      activeFogPencilStrokeRef.current = [];
    }
  }, [activeTool, onSelectToken]);

  const fogPencilCloseTolerancePx = Math.max(20, 28 / Math.max(0.45, zoom));
  const fogPencilDisplayPoints = useMemo(() => {
    if (activeFogPencilStroke.length > 0) {
      return mergeFogPencilStroke(
        fogPencilPoints,
        activeFogPencilStroke,
        Math.max(32, 44 / Math.max(0.45, zoom))
      );
    }
    return fogPencilPoints;
  }, [fogPencilPoints, activeFogPencilStroke, zoom]);

  const fogPencilClosure = useMemo(
    () => evaluateFogPencilClosure(fogPencilDisplayPoints, fogPencilCloseTolerancePx),
    [fogPencilDisplayPoints, fogPencilCloseTolerancePx]
  );

  // Keyboard Escape / Delete / Enter support for map text, token popovers, and fog polygons/pencil
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (ev.key === 'Escape') {
        if (contextMenuTokenId || infoPopoverTokenId) {
          setContextMenuTokenId(null);
          setInfoPopoverTokenId(null);
        }
        if (fogPolyPoints.length > 0) {
          setFogPolyPoints([]);
          setFogPolyCursor(null);
        }
        if (fogPencilPoints.length > 0 || activeFogPencilStrokeRef.current.length > 0) {
          setFogPencilPoints([]);
          fogPencilPointsRef.current = [];
          setActiveFogPencilStroke([]);
          activeFogPencilStrokeRef.current = [];
          return;
        }
        if (selectedTextId) {
          setSelectedTextId(null);
        }
        if (activeTool === 'text' || activeTool === 'fog') {
          onChangeActiveTool?.('hand');
        }
      } else if (
        ev.key === 'Enter' &&
        activeTool === 'fog' &&
        fogBrushMode === 'add-pencil' &&
        fogPencilClosure.isClosed &&
        !isEditingInput
      ) {
        ev.preventDefault();
        const bounds = computePolygonBounds(fogPencilClosure.closedPoints);
        onAddFogArea?.({
          id: `fog-pencil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          forma: 'polygon',
          ...bounds,
          pontos: fogPencilClosure.closedPoints,
          revelado: false,
        });
        setFogPencilPoints([]);
        fogPencilPointsRef.current = [];
        setActiveFogPencilStroke([]);
        activeFogPencilStrokeRef.current = [];
      } else if (
        ev.key === 'Enter' &&
        activeTool === 'fog' &&
        fogBrushMode === 'add-poly' &&
        fogPolyPoints.length >= 3 &&
        !isEditingInput
      ) {
        ev.preventDefault();
        const bounds = computePolygonBounds(fogPolyPoints);
        onAddFogArea?.({
          id: `fog-poly-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          forma: 'polygon',
          ...bounds,
          pontos: fogPolyPoints.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
          revelado: false,
        });
        setFogPolyPoints([]);
        setFogPolyCursor(null);
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedTextId && !isEditingInput) {
        ev.preventDefault();
        onDeleteDrawing?.(selectedTextId);
        setSelectedTextId(null);
      } else if (
        (ev.key === 'Delete' || ev.key === 'Backspace') &&
        selectedDrawingId &&
        !isEditingInput
      ) {
        ev.preventDefault();
        onDeleteDrawing?.(selectedDrawingId);
        setSelectedDrawingId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedTextId,
    selectedDrawingId,
    activeTool,
    contextMenuTokenId,
    infoPopoverTokenId,
    fogBrushMode,
    fogPolyPoints,
    fogPencilPoints,
    fogPencilClosure,
    onAddFogArea,
    onDeleteDrawing,
    onChangeActiveTool,
  ]);

  useEffect(() => {
    if (activeTool !== 'draw') {
      setDrawShapeDraft(null);
      drawShapeDraftRef.current = null;
      setCurrentStroke([]);
      currentStrokeRef.current = [];
      setHoveredEraseDrawingId(null);
      setHoveredMoveDrawingId(null);
      setDrawSnapGuides(null);
      setDraggingDrawing(null);
      draggingDrawingRef.current = null;
      setSelectedDrawingId(null);
      isErasingDragRef.current = false;
    }
  }, [activeTool]);

  const gridSize = scene.tamanhoGradePx || 64;
  const mapWidthPx = scene.larguraQuadrados * gridSize;
  const mapHeightPx = scene.alturaQuadrados * gridSize;

  // Lazy-load image pixel buffer ONLY when Optional Magnetic Pencil is enabled on a map with an image
  useEffect(() => {
    if (!wallPencilConfig.magneticEnabled || !scene.fundoUrl) return;
    if (
      mapImageBufferRef.current &&
      mapImageBufferRef.current.url === scene.fundoUrl &&
      mapImageBufferRef.current.width === mapWidthPx &&
      mapImageBufferRef.current.height === mapHeightPx
    ) {
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      try {
        const off = document.createElement('canvas');
        off.width = mapWidthPx;
        off.height = mapHeightPx;
        const c2d = off.getContext('2d');
        if (!c2d) return;
        c2d.drawImage(img, 0, 0, mapWidthPx, mapHeightPx);
        const imgData = c2d.getImageData(0, 0, mapWidthPx, mapHeightPx);
        mapImageBufferRef.current = {
          url: scene.fundoUrl,
          width: mapWidthPx,
          height: mapHeightPx,
          data: imgData.data,
        };
      } catch {
        // Ignore CORS tainted canvas if external
      }
    };
    img.src = scene.fundoUrl;
    return () => {
      cancelled = true;
    };
  }, [wallPencilConfig.magneticEnabled, scene.fundoUrl, mapWidthPx, mapHeightPx]);

  // All current raw strokes for the Wall Pencil tool (completed strokes + active stroke being drawn)
  const allWallPencilStrokes = useMemo(() => {
    if (activeWallPencilStroke.length >= 2) {
      return [...wallPencilStrokes, activeWallPencilStroke];
    }
    return wallPencilStrokes;
  }, [wallPencilStrokes, activeWallPencilStroke]);

  // Real-time 5-step organization preview for the Wall Pencil tool
  const wallPencilOrganized = useMemo(() => {
    if (allWallPencilStrokes.length === 0) {
      return {
        previewSegments: [] as MapWallSegment[],
        mergedWalls: scene.paredes || [],
        cleanedPolylines: [] as GridPoint[][],
      };
    }
    return organizePencilStrokesToWalls(allWallPencilStrokes, scene.paredes || [], {
      ...wallPencilConfig,
      forceStraightLine: wallPencilConfig.forceStraightLine || shiftHeldDuringPencil,
    });
  }, [allWallPencilStrokes, scene.paredes, wallPencilConfig, shiftHeldDuringPencil]);

  const handleConcludeWallPencil = () => {
    if (wallPencilOrganized.previewSegments.length === 0) return;
    if (onCommitWallBatch) {
      onCommitWallBatch(wallPencilOrganized.mergedWalls);
    } else if (onAddWallSegment) {
      for (const seg of wallPencilOrganized.previewSegments) {
        onAddWallSegment(seg);
      }
    }
    setWallPencilStrokes([]);
    setActiveWallPencilStroke([]);
  };

  // Keep local liveDragPos pinned after pointerup until scene.tokens catches up to the new coordinates
  // so the token NEVER snaps back to its old position on release!
  useEffect(() => {
    if (draggingTokenId !== null || !liveDragPos) return;
    const tokInScene = scene.tokens.find((t) => t.id === liveDragPos.tokenId);
    if (
      !tokInScene ||
      (Math.abs(tokInScene.x - liveDragPos.x) <= 0.02 &&
        Math.abs(tokInScene.y - liveDragPos.y) <= 0.02)
    ) {
      setLiveDragPos(null);
    }
  }, [scene.tokens, liveDragPos, draggingTokenId]);

  // Sync incoming remoteLiveDrags into remoteTargetsRef and keep released tokens pinned until scene.tokens updates
  useEffect(() => {
    const nextTargets: Record<
      string,
      { targetX: number; targetY: number; moverName: string }
    > = {};
    for (const [tokId, pkt] of Object.entries(remoteLiveDrags)) {
      if (!pkt || !pkt.active) continue;
      // Ignore echo if we are dragging this token ourselves
      if (pkt.movedBy === currentMoverId || tokId === draggingTokenId) continue;
      nextTargets[tokId] = {
        targetX: pkt.x,
        targetY: pkt.y,
        moverName: pkt.moverName || 'Jogador',
      };
    }
    remoteTargetsRef.current = nextTargets;

    const now = Date.now();
    setInterpolatedRemotePos((prev) => {
      let changed = false;
      const copy = { ...prev };
      for (const k of Object.keys(copy)) {
        const entry = copy[k];
        if (!nextTargets[k]) {
          const sceneTok = scene.tokens.find((tok) => tok.id === k);
          const sceneCaughtUp =
            sceneTok &&
            Math.abs(sceneTok.x - entry.x) <= 0.05 &&
            Math.abs(sceneTok.y - entry.y) <= 0.05;
          if (sceneCaughtUp || (entry.pinnedUntilTs && now > entry.pinnedUntilTs)) {
            delete copy[k];
            changed = true;
          } else if (!entry.pinnedUntilTs || entry.moverName !== '') {
            copy[k] = {
              ...entry,
              moverName: '',
              pinnedUntilTs: entry.pinnedUntilTs || now + 2500,
            };
            changed = true;
          }
        }
      }
      for (const [k, t] of Object.entries(nextTargets)) {
        if (!copy[k]) {
          copy[k] = {
            x: t.targetX,
            y: t.targetY,
            moverName: t.moverName,
          };
          changed = true;
        } else if (copy[k].pinnedUntilTs) {
          copy[k] = {
            ...copy[k],
            moverName: t.moverName,
            pinnedUntilTs: undefined,
          };
          changed = true;
        }
      }
      return changed ? copy : prev;
    });
  }, [remoteLiveDrags, currentMoverId, draggingTokenId, scene.tokens]);

  const hasActiveRemoteTargets =
    Object.keys(remoteLiveDrags).length > 0 || Object.keys(interpolatedRemotePos).length > 0;

  useEffect(() => {
    if (!hasActiveRemoteTargets) {
      return;
    }

    let rafId: number | null = null;
    let active = true;
    const lerpAlpha = fpsMode === 'unlimited' || fpsMode === '240' ? 0.72 : 0.58;

    const stepFrame = () => {
      if (!active) return;
      const targets = remoteTargetsRef.current;
      const now = Date.now();
      setInterpolatedRemotePos((prev) => {
        let anyChanged = false;
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          const entry = next[k];
          const target = targets[k];
          if (!target) {
            if (entry.pinnedUntilTs && now > entry.pinnedUntilTs) {
              delete next[k];
              anyChanged = true;
            }
            continue;
          }
          const stepped = stepTokenInterpolation(
            entry.x,
            entry.y,
            target.targetX,
            target.targetY,
            lerpAlpha,
            0.002
          );
          const domEl = tokenDomNodesRef.current[k];
          if (domEl) {
            domEl.style.transform = `translate3d(${stepped.x * gridSize}px, ${stepped.y * gridSize}px, 0)`;
          }
          if (
            Math.abs(stepped.x - entry.x) > 0.0005 ||
            Math.abs(stepped.y - entry.y) > 0.0005 ||
            entry.moverName !== target.moverName
          ) {
            next[k] = {
              x: stepped.x,
              y: stepped.y,
              moverName: target.moverName,
            };
            anyChanged = true;
          }
        }
        return anyChanged ? next : prev;
      });
      rafId = requestAnimationFrame(stepFrame);
    };

    rafId = requestAnimationFrame(stepFrame);
    return () => {
      active = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [hasActiveRemoteTargets, fpsMode, gridSize]);

  // Combine scene tokens with 60fps local liveDragPos AND 60fps interpolated remote drags
  const effectiveTokens = useMemo(() => {
    const hasRemote = Object.keys(interpolatedRemotePos).length > 0;
    if (!liveDragPos && !hasRemote) return scene.tokens;
    return scene.tokens.map((t) => {
      if (liveDragPos && t.id === liveDragPos.tokenId) {
        return {
          ...t,
          x: liveDragPos.x,
          y: liveDragPos.y,
          memoriaExplorada: liveDragPos.memoriaExplorada ?? t.memoriaExplorada,
        };
      }
      const remotePos = interpolatedRemotePos[t.id];
      if (remotePos) {
        return {
          ...t,
          x: remotePos.x,
          y: remotePos.y,
        };
      }
      return t;
    });
  }, [scene.tokens, liveDragPos, interpolatedRemotePos]);

  // Quantize dragged token position to 0.5-grid steps for heavy raycasting & fog-of-war calculations
  // so sub-pixel mouse movement never stalls the main thread at 60fps
  const quantizedDragX = liveDragPos ? Math.round(liveDragPos.x * 2) / 2 : null;
  const quantizedDragY = liveDragPos ? Math.round(liveDragPos.y * 2) / 2 : null;
  const quantizedDragTokenId = liveDragPos ? liveDragPos.tokenId : null;
  const quantizedDragMemCount = liveDragPos?.memoriaExplorada?.length ?? 0;

  const remoteQuantizedKey = useMemo(() => {
    const entries = Object.entries(interpolatedRemotePos);
    if (entries.length === 0) return '';
    return entries
      .map(
        ([id, p]) =>
          `${id}:${Math.round(p.x * 2) / 2},${Math.round(p.y * 2) / 2}`
      )
      .join('|');
  }, [interpolatedRemotePos]);

  const fogTokens = useMemo(() => {
    if (!quantizedDragTokenId && !remoteQuantizedKey) {
      return scene.tokens;
    }
    return scene.tokens.map((t) => {
      if (
        quantizedDragTokenId &&
        t.id === quantizedDragTokenId &&
        quantizedDragX !== null &&
        quantizedDragY !== null
      ) {
        return {
          ...t,
          x: quantizedDragX,
          y: quantizedDragY,
          memoriaExplorada: liveDragPos?.memoriaExplorada ?? t.memoriaExplorada,
        };
      }
      const rem = interpolatedRemotePos[t.id];
      if (rem) {
        return {
          ...t,
          x: Math.round(rem.x * 2) / 2,
          y: Math.round(rem.y * 2) / 2,
        };
      }
      return t;
    });
  }, [
    scene.tokens,
    quantizedDragTokenId,
    quantizedDragX,
    quantizedDragY,
    quantizedDragMemCount,
    remoteQuantizedKey,
  ]);

  const fogViewerOptions = useMemo(
    () => ({
      viewerRole: userRole,
      viewerSheetId: activePlayingSheetId || null,
      viewerTokenId: userRole === 'jogador' ? null : selectedTokenId || null,
      paredes: scene.paredes,
      colisaoParedesAtiva: Boolean(scene.colisaoParedesAtiva),
    }),
    [
      userRole,
      activePlayingSheetId,
      selectedTokenId,
      scene.paredes,
      scene.colisaoParedesAtiva,
    ]
  );

  // Active walls list: uses liveWallEdit while dragging an endpoint/segment for silky 60fps feedback
  const displayedWalls = useMemo(
    () => (liveWallEdit ? liveWallEdit.currentWalls : scene.paredes || []),
    [liveWallEdit, scene.paredes]
  );

  const blockingWallsPx = useMemo(
    () => getBlockingWallsPx(displayedWalls, gridSize, Boolean(scene.colisaoParedesAtiva)),
    [displayedWalls, gridSize, scene.colisaoParedesAtiva]
  );

  // Precompute token fog visibility only when quantized fogTokens change (includes Owlbear-style manual area fog)
  const tokenFogVisibilityMap = useMemo(() => {
    const map = new Map<
      string,
      { insidePlayerFog: boolean; insideGlobalFogForGmBadge: boolean }
    >();
    const gmOptions = {
      paredes: displayedWalls,
      colisaoParedesAtiva: Boolean(scene.colisaoParedesAtiva),
    };
    const manualAreas = scene.nevoaAreasManuais || [];

    for (const token of fogTokens) {
      const tokenCenterXPx = (token.x + (token.larguraQuadrados || 1) / 2) * gridSize;
      const tokenCenterYPx = (token.y + (token.alturaQuadrados || 1) / 2) * gridSize;
      const hasBaseFogAtToken = evaluateBaseFogAtPoint(
        tokenCenterXPx,
        tokenCenterYPx,
        scene.nevoaAtiva,
        manualAreas
      );
      const isOwnedByCurrentPlayer = Boolean(
        activePlayingSheetId && token.fichaId === activePlayingSheetId
      );

      // Manual fog areas behave identically to normal Fog of War:
      // if base fog covers the token, dynamic player vision & torch light (with wall raycasting) reveal it!
      let insidePlayerFog = false;
      if (userRole === 'jogador') {
        if (token.ocultoParaJogadores) {
          insidePlayerFog = true;
        } else if (isOwnedByCurrentPlayer) {
          insidePlayerFog = false;
        } else if (hasBaseFogAtToken) {
          insidePlayerFog = isTokenInsideFog(
            token,
            fogTokens,
            sheets,
            true,
            gridSize,
            fogViewerOptions
          );
        }
      }

      let insideGlobalFogForGmBadge = false;
      if (userRole === 'mestre') {
        if (hasBaseFogAtToken) {
          insideGlobalFogForGmBadge = isTokenInsideFog(
            token,
            fogTokens,
            sheets,
            true,
            gridSize,
            gmOptions
          );
        } else {
          insideGlobalFogForGmBadge = Boolean(token.ocultoParaJogadores);
        }
      }

      map.set(token.id, { insidePlayerFog, insideGlobalFogForGmBadge });
    }
    return map;
  }, [
    fogTokens,
    sheets,
    scene.nevoaAtiva,
    scene.nevoaAreasManuais,
    displayedWalls,
    scene.colisaoParedesAtiva,
    gridSize,
    userRole,
    activePlayingSheetId,
    fogViewerOptions,
  ]);

  // Clear cached memory visibility polygons whenever walls or doors change state
  useEffect(() => {
    memoryPolygonCacheRef.current.clear();
    renderedMemoryCountRef.current = 0;
  }, [blockingWallsPx]);

  // Render Dynamic Fog of War + Owlbear-Style Manual Area Fog + Smooth Falloff Torch Light on Canvas:
  useEffect(() => {
    const canvas = fogCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, mapWidthPx, mapHeightPx);

    const manualAreas = scene.nevoaAreasManuais || [];
    const hasFog = hasActiveFogCoverage(scene.nevoaAtiva, manualAreas);
    if (!hasFog) return;

    ctx.save();

    // 1. Unified Base Fog Mask (Whole Map and/or Manual Fog Areas + Reveal Cuts)
    // Composed on an offscreen mask at solid opacity first so overlapping areas never double-darken for the GM,
    // then blitted onto the fog canvas at the exact same opacity as normal Fog of War!
    if (!baseFogCanvasRef.current) {
      baseFogCanvasRef.current = document.createElement('canvas');
    }
    const baseCanvas = baseFogCanvasRef.current;
    if (baseCanvas.width !== mapWidthPx || baseCanvas.height !== mapHeightPx) {
      baseCanvas.width = mapWidthPx;
      baseCanvas.height = mapHeightPx;
    }
    const baseCtx = baseCanvas.getContext('2d');
    if (!baseCtx) {
      ctx.restore();
      return;
    }
    baseCtx.clearRect(0, 0, mapWidthPx, mapHeightPx);
    const baseRgb = userRole === 'mestre' ? 'rgb(8, 9, 14)' : 'rgb(3, 4, 7)';

    if (scene.nevoaAtiva) {
      baseCtx.globalCompositeOperation = 'source-over';
      baseCtx.fillStyle = baseRgb;
      baseCtx.fillRect(0, 0, mapWidthPx, mapHeightPx);
    }

    for (const poly of manualAreas) {
      baseCtx.globalCompositeOperation = poly.revelado ? 'destination-out' : 'source-over';
      baseCtx.fillStyle = poly.revelado ? 'rgba(0, 0, 0, 1)' : baseRgb;
      if (poly.forma === 'polygon' && poly.pontos && poly.pontos.length >= 3) {
        baseCtx.beginPath();
        baseCtx.moveTo(poly.pontos[0].x, poly.pontos[0].y);
        for (let i = 1; i < poly.pontos.length; i++) {
          baseCtx.lineTo(poly.pontos[i].x, poly.pontos[i].y);
        }
        baseCtx.closePath();
        baseCtx.fill();
      } else {
        baseCtx.fillRect(poly.x, poly.y, poly.largura, poly.altura);
      }
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = userRole === 'mestre' ? 0.72 : 1.0;
    ctx.drawImage(baseCanvas, 0, 0);
    ctx.globalAlpha = 1.0;

    // 2. Token Memory Layer (Works identically for both Whole-Map Fog and Manual Area Fog!)
    const memoryCircles = computePlayerExploredMemoryCircles(
      fogTokens,
      gridSize,
      fogViewerOptions
    );
    if (memoryCircles.length > 0) {
      if (!memoryCanvasRef.current) {
        memoryCanvasRef.current = document.createElement('canvas');
      }
      const memCanvas = memoryCanvasRef.current;
      const contextKey = `${scene.id}:${mapWidthPx}x${mapHeightPx}:${userRole}:${activePlayingSheetId || ''}:${blockingWallsPx.length}`;
      const sizeChanged =
        memCanvas.width !== mapWidthPx || memCanvas.height !== mapHeightPx;
      if (sizeChanged) {
        memCanvas.width = mapWidthPx;
        memCanvas.height = mapHeightPx;
      }
      const memCtx = memCanvas.getContext('2d');
      if (memCtx) {
        let startIdx = renderedMemoryCountRef.current;
        if (
          sizeChanged ||
          renderedMemoryContextKeyRef.current !== contextKey ||
          memoryCircles.length < startIdx
        ) {
          memCtx.clearRect(0, 0, mapWidthPx, mapHeightPx);
          startIdx = 0;
          renderedMemoryContextKeyRef.current = contextKey;
        }
        memCtx.globalCompositeOperation = 'source-over';

        for (let idx = startIdx; idx < memoryCircles.length; idx++) {
          const mc = memoryCircles[idx];
          if (mc.radiusPx <= 0) continue;

          if (blockingWallsPx.length > 0) {
            const cacheKey = `${Math.round(mc.xPx)},${Math.round(mc.yPx)},${Math.round(mc.radiusPx)}`;
            let memPoly = memoryPolygonCacheRef.current.get(cacheKey);
            if (!memPoly) {
              memPoly = computeVisibilityPolygon(
                mc.xPx,
                mc.yPx,
                mc.radiusPx,
                blockingWallsPx
              );
              memoryPolygonCacheRef.current.set(cacheKey, memPoly);
            }
            if (memPoly.length < 3) continue;
            memCtx.save();
            memCtx.beginPath();
            memCtx.moveTo(memPoly[0].x, memPoly[0].y);
            for (let i = 1; i < memPoly.length; i++) {
              memCtx.lineTo(memPoly[i].x, memPoly[i].y);
            }
            memCtx.closePath();
            memCtx.clip();
          }

          const memGrad = memCtx.createRadialGradient(
            mc.xPx,
            mc.yPx,
            0,
            mc.xPx,
            mc.yPx,
            mc.radiusPx
          );
          memGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
          memGrad.addColorStop(0.65, 'rgba(0, 0, 0, 0.92)');
          memGrad.addColorStop(0.85, 'rgba(0, 0, 0, 0.55)');
          memGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

          memCtx.fillStyle = memGrad;
          memCtx.beginPath();
          memCtx.arc(mc.xPx, mc.yPx, mc.radiusPx, 0, Math.PI * 2);
          memCtx.fill();

          if (blockingWallsPx.length > 0) {
            memCtx.restore();
          }
        }
        renderedMemoryCountRef.current = memoryCircles.length;

        // Cut out explored memory from fog (leaving a ~40% dimmed "shroud of memory" over explored areas)
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = userRole === 'mestre' ? 0.62 : 0.58;
        ctx.drawImage(memCanvas, 0, 0);
        ctx.globalAlpha = 1.0;
      }
    } else {
      renderedMemoryCountRef.current = 0;
    }

    // 3. Active Vision & Active Light Cutout with Smooth Natural Falloff & Wall Raycasting
    // Carves out BOTH Whole-Map Fog and Manual Area Fog identically!
    const circles = computeDynamicTokenVisionCircles(
      fogTokens,
      gridSize,
      fogViewerOptions
    );
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1.0;

    // Cache visibility polygons per circle so step 3 and step 4 don't raycast twice for the same light source
    const circlePolys = new Map<number, { x: number; y: number }[]>();

    for (let idx = 0; idx < circles.length; idx++) {
      const c = circles[idx];
      if (c.effectiveRadiusPx <= 0) continue;

      if (blockingWallsPx.length > 0) {
        const cacheKey = `${Math.round(c.xPx)},${Math.round(c.yPx)},${Math.round(c.effectiveRadiusPx)}`;
        let poly = memoryPolygonCacheRef.current.get(cacheKey);
        if (!poly) {
          poly = computeVisibilityPolygon(
            c.xPx,
            c.yPx,
            c.effectiveRadiusPx,
            blockingWallsPx
          );
          memoryPolygonCacheRef.current.set(cacheKey, poly);
        }
        circlePolys.set(idx, poly);
        if (poly.length < 3) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          ctx.lineTo(poly[i].x, poly[i].y);
        }
        ctx.closePath();
        ctx.clip();
      }

      const stops = buildSmoothFalloffGradientStops(c.falloff ?? 0.5);
      const grad = ctx.createRadialGradient(
        c.xPx,
        c.yPx,
        0,
        c.xPx,
        c.yPx,
        c.effectiveRadiusPx
      );
      for (const stop of stops) {
        grad.addColorStop(stop.offset, `rgba(0, 0, 0, ${stop.intensity})`);
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(c.xPx, c.yPx, c.effectiveRadiusPx, 0, Math.PI * 2);
      ctx.fill();

      if (blockingWallsPx.length > 0) {
        ctx.restore();
      }
    }

    // 4. Draw warm ambient torch/arcane light tint with Smooth Falloff
    ctx.globalCompositeOperation = 'source-over';
    for (let idx = 0; idx < circles.length; idx++) {
      const c = circles[idx];
      if (c.lightRadiusPx <= 0) continue;
      if (blockingWallsPx.length > 0) {
        const lightPoly =
          c.lightRadiusPx === c.effectiveRadiusPx && circlePolys.has(idx)
            ? circlePolys.get(idx)!
            : computeVisibilityPolygon(
                c.xPx,
                c.yPx,
                c.lightRadiusPx,
                blockingWallsPx
              );
        if (lightPoly.length < 3) continue;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(lightPoly[0].x, lightPoly[0].y);
        for (let i = 1; i < lightPoly.length; i++) {
          ctx.lineTo(lightPoly[i].x, lightPoly[i].y);
        }
        ctx.closePath();
        ctx.clip();
      }

      const rgb = hexColorToRgbString(c.lightColor);
      const tintStops = buildSmoothFalloffGradientStops(c.falloff ?? 0.5);
      const lightGrad = ctx.createRadialGradient(
        c.xPx,
        c.yPx,
        0,
        c.xPx,
        c.yPx,
        c.lightRadiusPx
      );
      for (const stop of tintStops) {
        const alpha = Number((0.24 * stop.intensity).toFixed(4));
        lightGrad.addColorStop(stop.offset, `rgba(${rgb}, ${alpha})`);
      }
      ctx.fillStyle = lightGrad;
      ctx.beginPath();
      ctx.arc(c.xPx, c.yPx, c.lightRadiusPx, 0, Math.PI * 2);
      ctx.fill();

      if (blockingWallsPx.length > 0) {
        ctx.restore();
      }
    }

    ctx.restore();
  }, [
    fogTokens,
    scene.nevoaAtiva,
    scene.nevoaAreasManuais,
    sheets,
    mapWidthPx,
    mapHeightPx,
    gridSize,
    userRole,
    fogViewerOptions,
    blockingWallsPx,
  ]);

  // Convert client mouse coordinates to map pixel coordinates
  const clientToMapCoords = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const x = (clientX - rect.left - pan.x) / zoom;
    const y = (clientY - rect.top - pan.y) / zoom;
    return { x, y };
  };

  // Convert pixel coordinate to grid coordinate with optional local magnetic edge pull
  const mapCoordsToPencilGridPoint = (pxX: number, pxY: number): GridPoint => {
    let effX = pxX;
    let effY = pxY;
    if (wallPencilConfig.magneticEnabled && mapImageBufferRef.current) {
      const snapped = snapPointToLocalImageEdge(
        pxX,
        pxY,
        mapImageBufferRef.current,
        wallPencilConfig.magneticRadiusPx
      );
      effX = snapped.xPx;
      effY = snapped.yPx;
    }
    return {
      x: Math.max(0, Math.min(scene.larguraQuadrados, effX / gridSize)),
      y: Math.max(0, Math.min(scene.alturaQuadrados, effY / gridSize)),
    };
  };

  const finishFogPolygon = () => {
    if (fogPolyPoints.length < 3) return;
    const bounds = computePolygonBounds(fogPolyPoints);
    onAddFogArea?.({
      id: `fog-poly-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      forma: 'polygon',
      ...bounds,
      pontos: fogPolyPoints.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
      revelado: false,
    });
    setFogPolyPoints([]);
    setFogPolyCursor(null);
  };

  const concludeFogPencil = () => {
    if (!fogPencilClosure.isClosed || fogPencilClosure.closedPoints.length < 3) return;
    const bounds = computePolygonBounds(fogPencilClosure.closedPoints);
    onAddFogArea?.({
      id: `fog-pencil-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      forma: 'polygon',
      ...bounds,
      pontos: fogPencilClosure.closedPoints,
      revelado: false,
    });
    setFogPencilPoints([]);
    fogPencilPointsRef.current = [];
    setActiveFogPencilStroke([]);
    activeFogPencilStrokeRef.current = [];
  };

  const startEditingWallHandle = (
    e: React.PointerEvent,
    seg: MapWallSegment,
    mode: 'start' | 'end' | 'move'
  ) => {
    if (e.button !== 0 || userRole !== 'mestre') return;
    e.stopPropagation();
    const coords = clientToMapCoords(e.clientX, e.clientY);
    const editState = {
      wallId: seg.id,
      mode,
      startGridX: coords.x / gridSize,
      startGridY: coords.y / gridSize,
      origWalls: [...(scene.paredes || [])],
      currentWalls: [...(scene.paredes || [])],
    };
    liveWallEditRef.current = editState;
    setLiveWallEdit(editState);
  };

  const handleMouseDownCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    const targetEl = e.target as HTMLElement | null;
    if (
      targetEl?.closest(
        '[role="toolbar"], [role="menu"], [role="dialog"], button, input, select, textarea, label'
      )
    ) {
      return;
    }

    // Dismiss any open token right-click menu or side info popover when clicking the map
    if (contextMenuTokenId) setContextMenuTokenId(null);
    if (infoPopoverTokenId) setInfoPopoverTokenId(null);

    const coords = clientToMapCoords(e.clientX, e.clientY);

    // Owlbear-style Manual Area Fog drawing (Pencil Lasso with tip-closure, Rectangle, Polygon, Reveal)
    if (activeTool === 'fog' && userRole === 'mestre') {
      const clampedX = Math.max(0, Math.min(mapWidthPx, coords.x));
      const clampedY = Math.max(0, Math.min(mapHeightPx, coords.y));
      if (fogBrushMode === 'add-pencil') {
        const startPt = { x: clampedX, y: clampedY };
        activeFogPencilStrokeRef.current = [startPt];
        setActiveFogPencilStroke([startPt]);
        return;
      }
      if (fogBrushMode === 'add-poly') {
        // Clicking near first vertex closes polygon automatically
        if (
          fogPolyPoints.length >= 3 &&
          Math.hypot(
            clampedX - fogPolyPoints[0].x,
            clampedY - fogPolyPoints[0].y
          ) <= 18 / zoom
        ) {
          finishFogPolygon();
          return;
        }
        setFogPolyPoints((prev) => [...prev, { x: clampedX, y: clampedY }]);
        setFogPolyCursor({ x: clampedX, y: clampedY });
        return;
      }

      const draft = {
        startX: clampedX,
        startY: clampedY,
        endX: clampedX,
        endY: clampedY,
        revelado: fogBrushMode === 'cut-rect',
      };
      fogRectDraftRef.current = draft;
      setFogRectDraft(draft);
      return;
    }

    if (activeTool === 'light') {
      const gridX = Math.max(
        0,
        Math.min(scene.larguraQuadrados - 1, coords.x / gridSize - 0.5)
      );
      const gridY = Math.max(
        0,
        Math.min(scene.alturaQuadrados - 1, coords.y / gridSize - 0.5)
      );
      onPlaceLightToken?.(gridX, gridY);
      return;
    }

    if (activeTool === 'wall' && userRole === 'mestre' && wallSubMode === 'pencil') {
      setShiftHeldDuringPencil(Boolean(e.shiftKey));
      const pt = mapCoordsToPencilGridPoint(coords.x, coords.y);
      activeWallPencilStrokeRef.current = [pt];
      setActiveWallPencilStroke([pt]);
      return;
    }

    if (activeTool === 'wall' || activeTool === 'door') {
      if (userRole === 'mestre') {
        // Free continuous coordinates by default (NO forced grid snapping!)
        const rawX = Math.max(
          0,
          Math.min(
            scene.larguraQuadrados,
            wallPencilConfig.snapToGrid
              ? Math.round((coords.x / gridSize) * 2) / 2
              : Math.round((coords.x / gridSize) * 1000) / 1000
          )
        );
        const rawY = Math.max(
          0,
          Math.min(
            scene.alturaQuadrados,
            wallPencilConfig.snapToGrid
              ? Math.round((coords.y / gridSize) * 2) / 2
              : Math.round((coords.y / gridSize) * 1000) / 1000
          )
        );
        setWallDraft({
          x1: rawX,
          y1: rawY,
          x2: rawX,
          y2: rawY,
          tipo: activeTool === 'door' ? 'porta' : 'parede',
        });
      }
      return;
    }

    if (activeTool === 'measure') {
      setMeasurePoints({
        startX: coords.x,
        startY: coords.y,
        endX: coords.x,
        endY: coords.y,
      });
      return;
    }

    if (activeTool === 'draw') {
      if (drawStyle.mode === 'move') {
        const hit = findDrawingAtPoint(coords.x, coords.y, scene.desenhos, 12 / Math.max(0.5, zoom));
        if (hit) {
          setSelectedDrawingId(hit.id);
          const dragState = {
            id: hit.id,
            original: hit,
            startPointer: { x: coords.x, y: coords.y },
            livePoints: hit.pontos.map((p) => ({ ...p })),
          };
          draggingDrawingRef.current = dragState;
          setDraggingDrawing(dragState);
          setDrawSnapGuides(null);
        } else {
          setSelectedDrawingId(null);
        }
        return;
      }
      if (drawStyle.mode === 'eraser') {
        isErasingDragRef.current = true;
        const hit = findDrawingAtPoint(coords.x, coords.y, scene.desenhos, 12 / Math.max(0.5, zoom));
        if (hit) {
          onDeleteDrawing?.(hit.id);
          if (selectedDrawingId === hit.id) setSelectedDrawingId(null);
          setHoveredEraseDrawingId(null);
        }
        return;
      }
      if (drawStyle.mode === 'freehand') {
        setSelectedDrawingId(null);
        const startPt = { x: coords.x, y: coords.y };
        currentStrokeRef.current = [startPt];
        setCurrentStroke([startPt]);
        return;
      }
      setSelectedDrawingId(null);
      const snapStart = magneticSnapPoint(
        { x: coords.x, y: coords.y },
        gridSize,
        drawStyle.snapToGrid && !e.altKey
      );
      const startPt = { x: snapStart.x, y: snapStart.y };
      const draft = {
        mode: drawStyle.mode,
        start: startPt,
        end: startPt,
      };
      drawShapeDraftRef.current = draft;
      setDrawShapeDraft(draft);
      setDrawSnapGuides(
        snapStart.snappedX || snapStart.snappedY
          ? {
              x: snapStart.snappedX ? snapStart.x : null,
              y: snapStart.snappedY ? snapStart.y : null,
            }
          : null
      );
      return;
    }

    if (activeTool === 'text') {
      const newTextDrawing = createMapTextDrawing({
        x: coords.x,
        y: coords.y,
        texto: 'Novo Texto',
        autor: currentUserName,
        style: draftTextStyle,
      });
      onAddDrawing(newTextDrawing);
      onSelectToken(null);
      setSelectedTextId(newTextDrawing.id);
      setFocusTextInputTrigger((n) => n + 1);
      return;
    }

    // Default: in Hand mode, clicking directly on a preset shape drags it with magnetic snap;
    // otherwise pan the map as usual.
    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.mapSurface === 'true') {
      if (activeTool === 'hand') {
        const presetDrawings = scene.desenhos.filter(
          (d) => d.tipo !== 'text' && d.tipo !== 'freehand'
        );
        const hitShape = findDrawingAtPoint(
          coords.x,
          coords.y,
          presetDrawings,
          10 / Math.max(0.5, zoom)
        );
        if (hitShape) {
          onSelectToken(null);
          setSelectedTextId(null);
          setSelectedDrawingId(hitShape.id);
          const dragState = {
            id: hitShape.id,
            original: hitShape,
            startPointer: { x: coords.x, y: coords.y },
            livePoints: hitShape.pontos.map((p) => ({ ...p })),
          };
          draggingDrawingRef.current = dragState;
          setDraggingDrawing(dragState);
          setDrawSnapGuides(null);
          return;
        }
      }
      onSelectToken(null);
      setSelectedTextId(null);
      setSelectedDrawingId(null);
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handleMouseMoveCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    const clientX = e.clientX;
    const clientY = e.clientY;
    const coords = clientToMapCoords(clientX, clientY);

    // 1. Live free wall endpoint or segment dragging (zero grid snapping!)
    if (liveWallEditRef.current) {
      const edit = liveWallEditRef.current;
      const gx = coords.x / gridSize;
      const gy = coords.y / gridSize;
      let nextWalls: MapWallSegment[];
      if (edit.mode === 'move') {
        nextWalls = translateWallSegmentFree(
          edit.origWalls,
          edit.wallId,
          gx - edit.startGridX,
          gy - edit.startGridY,
          scene.larguraQuadrados,
          scene.alturaQuadrados
        );
      } else {
        nextWalls = moveWallEndpointFree(
          edit.origWalls,
          edit.wallId,
          edit.mode,
          gx,
          gy,
          scene.larguraQuadrados,
          scene.alturaQuadrados
        );
      }
      const updated = { ...edit, currentWalls: nextWalls };
      liveWallEditRef.current = updated;
      setLiveWallEdit(updated);
      return;
    }

    // 2. Owlbear-style manual fog pencil / rectangle / polygon cursor preview
    if (activeFogPencilStrokeRef.current.length > 0) {
      const clampedX = Math.max(0, Math.min(mapWidthPx, coords.x));
      const clampedY = Math.max(0, Math.min(mapHeightPx, coords.y));
      const curr = activeFogPencilStrokeRef.current;
      const last = curr[curr.length - 1];
      const minStep = Math.max(3, 4 / Math.max(0.5, zoom));
      if (!last || Math.hypot(clampedX - last.x, clampedY - last.y) >= minStep) {
        const nextStroke = [...curr, { x: clampedX, y: clampedY }];
        activeFogPencilStrokeRef.current = nextStroke;
        setActiveFogPencilStroke(nextStroke);
      }
      return;
    }
    if (fogRectDraftRef.current) {
      const clampedX = Math.max(0, Math.min(mapWidthPx, coords.x));
      const clampedY = Math.max(0, Math.min(mapHeightPx, coords.y));
      const nextDraft = {
        ...fogRectDraftRef.current,
        endX: clampedX,
        endY: clampedY,
      };
      fogRectDraftRef.current = nextDraft;
      setFogRectDraft(nextDraft);
      return;
    }
    if (activeTool === 'fog' && fogBrushMode === 'add-poly' && fogPolyPoints.length > 0) {
      setFogPolyCursor({
        x: Math.max(0, Math.min(mapWidthPx, coords.x)),
        y: Math.max(0, Math.min(mapHeightPx, coords.y)),
      });
    }

    if (draggingTextRef.current) {
      const nextLiveX = Math.max(16, Math.min(mapWidthPx - 16, coords.x - draggingTextRef.current.offsetX));
      const nextLiveY = Math.max(16, Math.min(mapHeightPx - 16, coords.y - draggingTextRef.current.offsetY));
      const updatedDrag = {
        ...draggingTextRef.current,
        liveX: Math.round(nextLiveX),
        liveY: Math.round(nextLiveY),
      };
      draggingTextRef.current = updatedDrag;
      setDraggingText(updatedDrag);
      return;
    }

    if (activeWallPencilStrokeRef.current.length > 0) {
      if (e.shiftKey !== shiftHeldDuringPencil) {
        setShiftHeldDuringPencil(Boolean(e.shiftKey));
      }
      const pt = mapCoordsToPencilGridPoint(coords.x, coords.y);
      const curr = activeWallPencilStrokeRef.current;
      const last = curr[curr.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.03) {
        const nextStroke = [...curr, pt];
        activeWallPencilStrokeRef.current = nextStroke;
        setActiveWallPencilStroke(nextStroke);
      }
      return;
    }

    if (wallDraft) {
      const rawX = Math.max(
        0,
        Math.min(
          scene.larguraQuadrados,
          wallPencilConfig.snapToGrid
            ? Math.round((coords.x / gridSize) * 2) / 2
            : Math.round((coords.x / gridSize) * 1000) / 1000
        )
      );
      const rawY = Math.max(
        0,
        Math.min(
          scene.alturaQuadrados,
          wallPencilConfig.snapToGrid
            ? Math.round((coords.y / gridSize) * 2) / 2
            : Math.round((coords.y / gridSize) * 1000) / 1000
        )
      );
      setWallDraft((prev) =>
        prev ? { ...prev, x2: rawX, y2: rawY } : null
      );
      return;
    }

    const activeDragId = draggingTokenIdRef.current;
    if (activeDragId) {
      const token = scene.tokens.find((t) => t.id === activeDragId);
      if (token && !token.bloqueado) {
        const rawGridX = coords.x / gridSize - dragOffsetGridRef.current.dx;
        const rawGridY = coords.y / gridSize - dragOffsetGridRef.current.dy;
        const clampedX = Math.max(
          0,
          Math.min(scene.larguraQuadrados - token.larguraQuadrados, rawGridX)
        );
        const clampedY = Math.max(
          0,
          Math.min(scene.alturaQuadrados - token.alturaQuadrados, rawGridY)
        );

        const prevPos = liveDragPosRef.current || {
          tokenId: activeDragId,
          x: token.x,
          y: token.y,
          memoriaExplorada: token.memoriaExplorada,
        };

        // Resolve wall and closed-door collision synchronously!
        const resolved = token.ehFonteDeLuz
          ? { x: clampedX, y: clampedY, collided: false }
          : resolveTokenMovementWithWalls(
              prevPos.x,
              prevPos.y,
              clampedX,
              clampedY,
              token.larguraQuadrados || 1,
              token.alturaQuadrados || 1,
              scene.paredes,
              Boolean(scene.colisaoParedesAtiva)
            );

        // Record live Fog of War Memory trail only when token has moved >= 0.45 grid squares from the last recorded memory position!
        const memStepDist = Math.hypot(
          resolved.x - lastRecordedMemPosRef.current.x,
          resolved.y - lastRecordedMemPosRef.current.y
        );
        let nextMem = prevPos.memoriaExplorada ?? token.memoriaExplorada;
        if (!token.ehFonteDeLuz && memStepDist >= 0.45) {
          nextMem = recordTokenFogMemoryPath(
            nextMem,
            {
              ...token,
              x: resolved.x,
              y: resolved.y,
            },
            {
              x: lastRecordedMemPosRef.current.x,
              y: lastRecordedMemPosRef.current.y,
            }
          );
          lastRecordedMemPosRef.current = { x: resolved.x, y: resolved.y };
        }

        const nextLiveDrag = {
          tokenId: activeDragId,
          x: resolved.x,
          y: resolved.y,
          memoriaExplorada: nextMem,
        };
        liveDragPosRef.current = nextLiveDrag;

        // 0ms Latency Direct GPU DOM Transform: moves token at native pointer rate (Unlimited FPS!)
        // without waiting for React reconciliation or Fog Canvas redraws!
        const domEl = tokenDomNodesRef.current[activeDragId];
        if (domEl) {
          domEl.style.transform = `translate3d(${resolved.x * gridSize}px, ${resolved.y * gridSize}px, 0)`;
        }

        // Send { tokenId, x, y, seq } over the low-latency live channel
        const now = performance.now();
        const sendIntervalMs =
          fpsMode === 'unlimited' || fpsMode === '240'
            ? 16
            : LIVE_SEND_THROTTLE_MS;
        if (now - lastLiveBroadcastRef.current >= sendIntervalMs) {
          lastLiveBroadcastRef.current = now;
          dragSeqRef.current += 1;
          onMoveToken(
            activeDragId,
            Math.round(resolved.x * 100) / 100,
            Math.round(resolved.y * 100) / 100,
            true,
            dragSeqRef.current
          );
        }

        // Only trigger React state update for Fog of War / HUD when position moves >= 0.16 grid squares
        const fogDelta = Math.hypot(
          resolved.x - lastReactFogSyncRef.current.x,
          resolved.y - lastReactFogSyncRef.current.y
        );
        const minFrameIntervalMs =
          fpsMode === 'unlimited'
            ? 0
            : fpsMode === '240'
              ? 4
              : fpsMode === '120'
                ? 8
                : 16;

        if (
          fogDelta >= 0.16 ||
          Boolean(resolved.collided) !== wallCollisionFlash
        ) {
          if (
            fpsMode === 'unlimited' &&
            now - lastReactFogSyncRef.current.ts >= 14
          ) {
            lastReactFogSyncRef.current = {
              x: resolved.x,
              y: resolved.y,
              ts: now,
            };
            setWallCollisionFlash(Boolean(resolved.collided));
            setLiveDragPos(nextLiveDrag);
          } else if (
            rafMoveRef.current === null &&
            now - lastReactFogSyncRef.current.ts >= minFrameIntervalMs
          ) {
            rafMoveRef.current = requestAnimationFrame(() => {
              rafMoveRef.current = null;
              const latest = liveDragPosRef.current;
              if (latest) {
                lastReactFogSyncRef.current = {
                  x: latest.x,
                  y: latest.y,
                  ts: performance.now(),
                };
                setWallCollisionFlash(Boolean(resolved.collided));
                setLiveDragPos(latest);
              }
            });
          }
        }
      }
      return;
    }

    if (measurePoints) {
      setMeasurePoints((prev) =>
        prev ? { ...prev, endX: coords.x, endY: coords.y } : null
      );
      return;
    }

    if (draggingDrawingRef.current) {
      const drag = draggingDrawingRef.current;
      const dx = coords.x - drag.startPointer.x;
      const dy = coords.y - drag.startPointer.y;
      const snapEnabled = drawStyle.snapToGrid && !e.altKey;
      const moved = translateDrawingPoints(drag.original, dx, dy, gridSize, snapEnabled);
      const nextDrag = { ...drag, livePoints: moved.pontos };
      draggingDrawingRef.current = nextDrag;
      setDraggingDrawing(nextDrag);
      setDrawSnapGuides(
        moved.snappedX || moved.snappedY
          ? { x: moved.snapGuideX, y: moved.snapGuideY }
          : null
      );
      return;
    }

    if (activeTool === 'draw' && drawStyle.mode === 'move') {
      const hit = findDrawingAtPoint(coords.x, coords.y, scene.desenhos, 12 / Math.max(0.5, zoom));
      setHoveredMoveDrawingId(hit ? hit.id : null);
      return;
    }

    if (activeTool === 'draw' && drawStyle.mode === 'eraser') {
      const hit = findDrawingAtPoint(coords.x, coords.y, scene.desenhos, 12 / Math.max(0.5, zoom));
      setHoveredEraseDrawingId(hit ? hit.id : null);
      if (isErasingDragRef.current && hit) {
        onDeleteDrawing?.(hit.id);
        if (selectedDrawingId === hit.id) setSelectedDrawingId(null);
        setHoveredEraseDrawingId(null);
      }
      return;
    }

    if (drawShapeDraftRef.current) {
      const curr = drawShapeDraftRef.current;
      const snapEnabled = drawStyle.snapToGrid && !e.altKey;
      const isAngularShift =
        Boolean(e.shiftKey) &&
        (curr.mode === 'line' || curr.mode === 'arrow' || curr.mode === 'cone');
      let targetEnd = { x: coords.x, y: coords.y };
      let guideX: number | null = null;
      let guideY: number | null = null;

      if (snapEnabled && !isAngularShift) {
        const snappedEnd = magneticSnapPoint(targetEnd, gridSize, true);
        targetEnd = { x: snappedEnd.x, y: snappedEnd.y };
        guideX = snappedEnd.snappedX ? snappedEnd.x : null;
        guideY = snappedEnd.snappedY ? snappedEnd.y : null;
      }

      const constrained = constrainShapeEndPoint(
        curr.mode,
        curr.start,
        targetEnd,
        Boolean(e.shiftKey)
      );
      const next = { ...curr, end: constrained };
      drawShapeDraftRef.current = next;
      setDrawShapeDraft(next);
      setDrawSnapGuides(
        guideX !== null || guideY !== null ? { x: guideX, y: guideY } : null
      );
      return;
    }

    if (currentStrokeRef.current.length > 0) {
      const nextStroke = [...currentStrokeRef.current, { x: coords.x, y: coords.y }];
      currentStrokeRef.current = nextStroke;
      setCurrentStroke(nextStroke);
      return;
    }

    if (activeTool === 'hand' && !isPanning && !draggingTokenIdRef.current) {
      const presetDrawings = scene.desenhos.filter(
        (d) => d.tipo !== 'text' && d.tipo !== 'freehand'
      );
      const hitShape = findDrawingAtPoint(
        coords.x,
        coords.y,
        presetDrawings,
        10 / Math.max(0.5, zoom)
      );
      const nextHover = hitShape ? hitShape.id : null;
      if (nextHover !== hoveredMoveDrawingId) {
        setHoveredMoveDrawingId(nextHover);
      }
    }

    if (isPanning) {
      if (rafMoveRef.current !== null) {
        cancelAnimationFrame(rafMoveRef.current);
      }
      const nextPanX = clientX - panStart.x;
      const nextPanY = clientY - panStart.y;
      rafMoveRef.current = requestAnimationFrame(() => {
        rafMoveRef.current = null;
        onChangePan({
          x: nextPanX,
          y: nextPanY,
        });
      });
    }
  };

  const startDraggingToken = (
    e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>,
    token: MapToken
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (contextMenuTokenId) setContextMenuTokenId(null);
    if (infoPopoverTokenId && infoPopoverTokenId !== token.id) {
      setInfoPopoverTokenId(null);
    }
    const activeRemote = remoteLiveDrags[token.id] || null;
    const check = canUserStartDraggingToken(
      token,
      currentMoverId,
      userRole,
      activePlayingSheetId,
      activeRemote,
      Date.now()
    );

    if (
      userRole === 'mestre' ||
      token.ehFonteDeLuz ||
      Boolean(activePlayingSheetId && token.fichaId === activePlayingSheetId)
    ) {
      onSelectToken(token.id);
    }

    if (!check.allowed) {
      if (check.lockedBy) {
        setConflictLockNotice(`🔒 ${token.nome} está sendo movido por ${check.lockedBy}`);
        window.setTimeout(() => setConflictLockNotice(''), 2200);
      }
      return;
    }

    const coords = clientToMapCoords(e.clientX, e.clientY);
    const offset = {
      dx: coords.x / gridSize - token.x,
      dy: coords.y / gridSize - token.y,
    };
    const initialMem = token.ehFonteDeLuz
      ? token.memoriaExplorada
      : recordTokenFogMemoryStep(token.memoriaExplorada, token);

    dragOriginRef.current = {
      tokenId: token.id,
      origX: token.x,
      origY: token.y,
    };
    draggingTokenIdRef.current = token.id;
    dragOffsetGridRef.current = offset;
    const initialLive = {
      tokenId: token.id,
      x: token.x,
      y: token.y,
      memoriaExplorada: initialMem,
    };
    liveDragPosRef.current = initialLive;
    lastRecordedMemPosRef.current = { x: token.x, y: token.y };
    lastReactFogSyncRef.current = {
      x: token.x,
      y: token.y,
      ts: performance.now(),
    };

    // Monotonic sequence increment (never reset to 1 so subsequent drags are never dropped!)
    dragSeqRef.current += 1;
    lastLiveBroadcastRef.current = performance.now();

    setDraggingTokenId(token.id);
    setLiveDragPos(initialLive);

    // Send initial live drag packet immediately so other players see the drag start right away
    onMoveToken(
      token.id,
      Math.round(token.x * 100) / 100,
      Math.round(token.y * 100) / 100,
      true,
      dragSeqRef.current
    );
  };

  const cancelDragIfActive = () => {
    if (rafMoveRef.current !== null) {
      cancelAnimationFrame(rafMoveRef.current);
      rafMoveRef.current = null;
    }
    const activeDragId = draggingTokenIdRef.current || draggingTokenId;
    draggingTokenIdRef.current = null;
    liveDragPosRef.current = null;
    dragOriginRef.current = null;
    if (activeDragId) {
      onCancelLiveTokenDrag?.(activeDragId);
    }
    setDraggingTokenId(null);
    setLiveDragPos(null);
    setWallCollisionFlash(false);
  };

  const finishDragIfActive = () => {
    if (rafMoveRef.current !== null) {
      cancelAnimationFrame(rafMoveRef.current);
      rafMoveRef.current = null;
    }
    const activeDragId = draggingTokenIdRef.current || draggingTokenId;
    const currentDrag = liveDragPosRef.current || liveDragPos;
    draggingTokenIdRef.current = null;
    liveDragPosRef.current = null;
    dragOriginRef.current = null;

    if (activeDragId && currentDrag) {
      const snapEnabled = scene.snappingAtivo !== false;
      const rawSnapX = snapEnabled
        ? Math.round(currentDrag.x * 2) / 2
        : Math.round(currentDrag.x * 100) / 100;
      const rawSnapY = snapEnabled
        ? Math.round(currentDrag.y * 2) / 2
        : Math.round(currentDrag.y * 100) / 100;
      const origToken = scene.tokens.find((t) => t.id === activeDragId);

      // Ensure final snap also respects walls/closed doors
      const resolvedFinal =
        origToken && !origToken.ehFonteDeLuz
          ? resolveTokenMovementWithWalls(
              currentDrag.x,
              currentDrag.y,
              rawSnapX,
              rawSnapY,
              origToken.larguraQuadrados || 1,
              origToken.alturaQuadrados || 1,
              scene.paredes,
              Boolean(scene.colisaoParedesAtiva)
            )
          : { x: rawSnapX, y: rawSnapY, collided: false };

      const finalX = resolvedFinal.x;
      const finalY = resolvedFinal.y;

      let finalMem = currentDrag.memoriaExplorada ?? origToken?.memoriaExplorada;
      if (origToken && !origToken.ehFonteDeLuz) {
        const pathMem = recordTokenFogMemoryPath(
          finalMem,
          {
            ...origToken,
            x: finalX,
            y: finalY,
          },
          { x: currentDrag.x, y: currentDrag.y }
        );
        finalMem = recordTokenFogMemoryStep(pathMem, {
          ...origToken,
          x: finalX,
          y: finalY,
        });
      }

      // Immediately lock the DOM node and liveDragPos to (finalX, finalY) so it NEVER snaps back to old coords!
      const domEl = tokenDomNodesRef.current[activeDragId];
      if (domEl) {
        domEl.style.transform = `translate3d(${finalX * gridSize}px, ${finalY * gridSize}px, 0)`;
      }
      setLiveDragPos({
        tokenId: activeDragId,
        x: finalX,
        y: finalY,
        memoriaExplorada: finalMem,
      });

      dragSeqRef.current += 1;
      // Single atomic commit of final position + accumulated Fog Memory trail!
      onMoveToken(activeDragId, finalX, finalY, false, dragSeqRef.current, finalMem);
    } else {
      setLiveDragPos(null);
    }
    setDraggingTokenId(null);
    setWallCollisionFlash(false);
  };

  const handleMouseUpCanvas = () => {
    if (liveWallEditRef.current) {
      const finishedEdit = liveWallEditRef.current;
      liveWallEditRef.current = null;
      setLiveWallEdit(null);
      onCommitWallBatch?.(finishedEdit.currentWalls);
    }
    if (activeFogPencilStrokeRef.current.length > 0) {
      const finishedStroke = activeFogPencilStrokeRef.current;
      activeFogPencilStrokeRef.current = [];
      setActiveFogPencilStroke([]);
      if (finishedStroke.length >= 2) {
        const merged = mergeFogPencilStroke(
          fogPencilPointsRef.current,
          finishedStroke,
          Math.max(32, 44 / Math.max(0.45, zoom))
        );
        const evalRes = evaluateFogPencilClosure(merged, fogPencilCloseTolerancePx);
        const finalized =
          evalRes.isClosed && merged.length >= 3
            ? [...merged.slice(0, -1), merged[0]]
            : merged;
        fogPencilPointsRef.current = finalized;
        setFogPencilPoints(finalized);
      }
    }
    if (fogRectDraftRef.current) {
      const draft = fogRectDraftRef.current;
      fogRectDraftRef.current = null;
      setFogRectDraft(null);
      const normalized = normalizeFogRect(
        draft.startX,
        draft.startY,
        draft.endX,
        draft.endY,
        12
      );
      if (normalized && onAddFogArea) {
        onAddFogArea({
          id: `fog-rect-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          forma: 'rect',
          ...normalized,
          revelado: draft.revelado,
        });
      }
    }
    if (activeWallPencilStrokeRef.current.length > 0) {
      const finished = activeWallPencilStrokeRef.current;
      activeWallPencilStrokeRef.current = [];
      if (finished.length >= 2) {
        setWallPencilStrokes((prev) => [...prev, finished]);
      }
      setActiveWallPencilStroke([]);
      setShiftHeldDuringPencil(false);
    }
    if (wallDraft) {
      const len = Math.hypot(wallDraft.x2 - wallDraft.x1, wallDraft.y2 - wallDraft.y1);
      if (len >= 0.2 && onAddWallSegment) {
        onAddWallSegment({
          id: `${wallDraft.tipo}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          x1: wallDraft.x1,
          y1: wallDraft.y1,
          x2: wallDraft.x2,
          y2: wallDraft.y2,
          tipo: wallDraft.tipo,
          aberta: wallDraft.tipo === 'porta' ? false : undefined,
        });
      }
      setWallDraft(null);
    }
    if (draggingTextRef.current) {
      const finished = draggingTextRef.current;
      draggingTextRef.current = null;
      setDraggingText(null);
      const targetText = scene.desenhos.find(
        (d) => d.id === finished.id && d.tipo === 'text'
      );
      if (targetText && onUpdateDrawing) {
        onUpdateDrawing({
          ...targetText,
          pontos: [{ x: finished.liveX, y: finished.liveY }],
        });
      }
    }
    if (draggingTokenIdRef.current || draggingTokenId) {
      finishDragIfActive();
    }
    if (measurePoints) {
      setMeasurePoints(null);
    }
    isErasingDragRef.current = false;
    if (draggingDrawingRef.current) {
      const finishedDrag = draggingDrawingRef.current;
      draggingDrawingRef.current = null;
      setDraggingDrawing(null);
      setDrawSnapGuides(null);
      const movedDist = Math.hypot(
        (finishedDrag.livePoints[0]?.x ?? 0) - (finishedDrag.original.pontos[0]?.x ?? 0),
        (finishedDrag.livePoints[0]?.y ?? 0) - (finishedDrag.original.pontos[0]?.y ?? 0)
      );
      if (movedDist > 0.5 && onUpdateDrawing) {
        onUpdateDrawing({
          ...finishedDrag.original,
          pontos: finishedDrag.livePoints,
        });
      }
    }
    if (drawShapeDraftRef.current) {
      const finishedShape = drawShapeDraftRef.current;
      drawShapeDraftRef.current = null;
      setDrawShapeDraft(null);
      setDrawSnapGuides(null);
      const created = createDrawingFromTool({
        mode: finishedShape.mode,
        points: [finishedShape.start, finishedShape.end],
        style: drawStyle,
        autor: currentUserName,
      });
      if (created) {
        onAddDrawing(created);
        setSelectedDrawingId(created.id);
      }
    }
    if (currentStrokeRef.current.length > 1) {
      const created = createDrawingFromTool({
        mode: 'freehand',
        points: currentStrokeRef.current,
        style: drawStyle,
        autor: currentUserName,
      });
      if (created) {
        onAddDrawing(created);
      }
      currentStrokeRef.current = [];
      setCurrentStroke([]);
    } else if (currentStrokeRef.current.length > 0) {
      currentStrokeRef.current = [];
      setCurrentStroke([]);
    }
    setIsPanning(false);
  };

  const handleWheelCanvas = (e: React.WheelEvent<HTMLDivElement>) => {
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    const nextZoom = Math.min(2.2, Math.max(0.45, Number((zoom + delta).toFixed(2))));
    onChangeZoom(nextZoom);
  };

  const getTokenViewportAnchorRect = (token: MapToken) => {
    const domNode = tokenDomNodesRef.current[token.id];
    if (domNode) {
      const rect = domNode.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        };
      }
    }
    const containerRect = containerRef.current?.getBoundingClientRect();
    const baseLeft = containerRect ? containerRect.left : 0;
    const baseTop = containerRect ? containerRect.top : 0;
    return {
      left: baseLeft + pan.x + token.x * gridSize * zoom,
      top: baseTop + pan.y + token.y * gridSize * zoom,
      width: (token.larguraQuadrados || 1) * gridSize * zoom,
      height: (token.alturaQuadrados || 1) * gridSize * zoom,
    };
  };

  const contextMenuToken = contextMenuTokenId
    ? effectiveTokens.find((t) => t.id === contextMenuTokenId) || null
    : null;
  const infoPopoverToken = infoPopoverTokenId
    ? effectiveTokens.find((t) => t.id === infoPopoverTokenId) || null
    : null;

  // Calculate distance in feet (5ft per square) when using Measure tool
  const measureDistanceFt = measurePoints
    ? Math.round(
        (Math.hypot(
          measurePoints.endX - measurePoints.startX,
          measurePoints.endY - measurePoints.startY
        ) /
          gridSize) *
          5
      )
    : 0;

  // Keep pointer tracking active on window during token drag / pan / wall draw / fog draw so moving over HUD overlays never drops the drag!
  const windowMoveHandlerRef = useRef(handleMouseMoveCanvas);
  windowMoveHandlerRef.current = handleMouseMoveCanvas;
  const windowUpHandlerRef = useRef(handleMouseUpCanvas);
  windowUpHandlerRef.current = handleMouseUpCanvas;

  useEffect(() => {
    if (
      !draggingTokenId &&
      !draggingText &&
      !isPanning &&
      !wallDraft &&
      !liveWallEdit &&
      !fogRectDraft &&
      !drawShapeDraft &&
      activeFogPencilStroke.length === 0 &&
      activeWallPencilStroke.length === 0 &&
      !measurePoints &&
      currentStroke.length === 0 &&
      !isErasingDragRef.current
    ) {
      return;
    }
    const onWinPointerMove = (ev: PointerEvent) => {
      windowMoveHandlerRef.current(ev as unknown as React.MouseEvent<HTMLDivElement>);
    };
    const onWinPointerUp = () => {
      windowUpHandlerRef.current();
    };
    window.addEventListener('pointermove', onWinPointerMove, { passive: true });
    window.addEventListener('pointerup', onWinPointerUp);
    return () => {
      window.removeEventListener('pointermove', onWinPointerMove);
      window.removeEventListener('pointerup', onWinPointerUp);
    };
  }, [
    draggingTokenId,
    draggingText,
    isPanning,
    wallDraft,
    liveWallEdit,
    fogRectDraft,
    drawShapeDraft,
    activeFogPencilStroke.length,
    activeWallPencilStroke.length,
    measurePoints,
    currentStroke.length,
  ]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handleMouseDownCanvas}
      onPointerMove={handleMouseMoveCanvas}
      onPointerUp={handleMouseUpCanvas}
      onPointerCancel={cancelDragIfActive}
      onDoubleClick={() => {
        if (activeTool === 'fog' && fogBrushMode === 'add-poly' && fogPolyPoints.length >= 3) {
          finishFogPolygon();
        }
      }}
      onWheel={handleWheelCanvas}
      data-testid="tactical-map-viewport"
      data-map-surface="true"
      className="fixed inset-0 bg-[#100F0D] overflow-hidden select-none touch-none"
      style={{
        touchAction: 'none',
        cursor:
          draggingTokenId || draggingText || liveWallEdit || draggingDrawing
            ? 'grabbing'
            : activeTool === 'text'
              ? 'text'
              : (activeTool === 'draw' && drawStyle.mode === 'move') || hoveredMoveDrawingId
                ? 'grab'
                : activeTool === 'hand' || isPanning
                  ? 'grab'
                  : activeTool === 'measure' ||
                      activeTool === 'draw' ||
                      activeTool === 'wall' ||
                      activeTool === 'door' ||
                      activeTool === 'fog' ||
                      activeTool === 'light'
                    ? 'crosshair'
                    : 'default',
      }}
    >
      {/* Transformed Map Plane (60 FPS GPU-Composited) */}
      <div
        data-map-surface="true"
        style={{
          width: `${mapWidthPx}px`,
          height: `${mapHeightPx}px`,
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          transformOrigin: '0 0',
          willChange: 'transform',
          transition:
            isPanning || draggingTokenId || wallDraft
              ? 'none'
              : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
          backgroundImage: `
            linear-gradient(to right, rgba(232, 225, 210, 0.055) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(232, 225, 210, 0.055) 1px, transparent 1px)
          `,
          backgroundSize: `${gridSize}px ${gridSize}px`,
        }}
        className="relative bg-[#171410] shadow-2xl border border-[#373126]"
      >
        {/* Lossless Map Background Image if uploaded */}
        {scene.fundoUrl && (
          <img
            src={scene.fundoUrl}
            alt={scene.nome}
            data-map-surface="true"
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
        )}

        {/* Symmetrical Tactical Chamber Architecture overlay when no custom background is set */}
        {!scene.fundoUrl && (
          <svg
            viewBox={`0 0 ${mapWidthPx} ${mapHeightPx}`}
            className="absolute inset-0 w-full h-full pointer-events-none opacity-40"
          >
            <rect
              x={gridSize * 2}
              y={gridSize * 2}
              width={Math.max(gridSize * 2, mapWidthPx - gridSize * 4)}
              height={Math.max(gridSize * 2, mapHeightPx - gridSize * 4)}
              fill="none"
              stroke="#373126"
              strokeWidth="4"
              strokeDasharray="16 6"
            />
            <circle
              cx={mapWidthPx / 2}
              cy={mapHeightPx / 2}
              r={gridSize * 1.5}
              fill="none"
              stroke="#C4A657"
              strokeWidth="2"
              strokeDasharray="8 6"
              opacity="0.55"
            />
          </svg>
        )}

        {/* Structural Walls (`parede`), Doors (`porta`) & Live Semi-Transparent Previews — EXCLUSIVO DO MESTRE */}
        {userRole === 'mestre' &&
          (activeTool === 'wall' ||
            activeTool === 'door' ||
            (scene.colisaoParedesAtiva && displayedWalls.length > 0)) && (
          <svg
            data-testid="gm-structural-walls-svg"
            viewBox={`0 0 ${mapWidthPx} ${mapHeightPx}`}
            className="absolute inset-0 w-full h-full pointer-events-none z-[25]"
          >
            {displayedWalls.map((seg) => {
              const x1 = seg.x1 * gridSize;
              const y1 = seg.y1 * gridSize;
              const x2 = seg.x2 * gridSize;
              const y2 = seg.y2 * gridSize;
              const isBeingEdited = liveWallEdit?.wallId === seg.id;

              if (seg.tipo === 'porta') {
                return (
                  <g key={seg.id} data-testid={`wall-segment-${seg.id}`}>
                    {/* Door Frame Shadow */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#100F0D"
                      strokeWidth={seg.aberta ? 6 : 10}
                      strokeLinecap="round"
                    />
                    {/* Door Leaf */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={seg.aberta ? '#547C55' : '#C4A657'}
                      strokeWidth={seg.aberta ? 4 : 6}
                      strokeDasharray={seg.aberta ? '6 8' : undefined}
                      strokeLinecap="round"
                    />
                  </g>
                );
              }

              return (
                <g key={seg.id} data-testid={`wall-segment-${seg.id}`}>
                  {/* Stone Wall Outer Shadow */}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#100F0D"
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  {/* Stone Wall Inner Ridge */}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isBeingEdited ? '#E3CB80' : '#989080'}
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {/* Semi-Transparent Raw Pencil Guide Strokes (Visible live while drawing before concluding) */}
            {allWallPencilStrokes.map((stroke, sIdx) => {
              if (stroke.length < 2) return null;
              const pathD = stroke
                .map(
                  (pt, idx) =>
                    `${idx === 0 ? 'M' : 'L'} ${pt.x * gridSize} ${pt.y * gridSize}`
                )
                .join(' ');
              return (
                <path
                  key={`pencil-raw-${sIdx}`}
                  data-testid="wall-pencil-raw-preview"
                  d={pathD}
                  fill="none"
                  stroke="#E3CB80"
                  strokeOpacity="0.38"
                  strokeWidth="4"
                  strokeDasharray="6 6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })}

            {/* Semi-Transparent Organized Wall Preview (Real-time preview BEFORE clicking Concluir!) */}
            {wallPencilOrganized.previewSegments.map((seg) => {
              const x1 = seg.x1 * gridSize;
              const y1 = seg.y1 * gridSize;
              const x2 = seg.x2 * gridSize;
              const y2 = seg.y2 * gridSize;
              return (
                <g
                  key={`preview-${seg.id}`}
                  data-testid="wall-pencil-preview-segment"
                  opacity="0.58"
                >
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#100F0D"
                    strokeWidth="12"
                    strokeLinecap="round"
                  />
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#E3CB80"
                    strokeWidth="6"
                    strokeDasharray="10 6"
                    strokeLinecap="round"
                  />
                  <circle cx={x1} cy={y1} r="5.5" fill="#E3CB80" stroke="#100F0D" strokeWidth="2" />
                  <circle cx={x2} cy={y2} r="5.5" fill="#E3CB80" stroke="#100F0D" strokeWidth="2" />
                </g>
              );
            })}

            {/* Semi-Transparent Live GM Straight Wall/Door Draft Preview */}
            {wallDraft && (
              <g data-testid="wall-line-draft-preview" opacity="0.62">
                <line
                  x1={wallDraft.x1 * gridSize}
                  y1={wallDraft.y1 * gridSize}
                  x2={wallDraft.x2 * gridSize}
                  y2={wallDraft.y2 * gridSize}
                  stroke="#100F0D"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                <line
                  x1={wallDraft.x1 * gridSize}
                  y1={wallDraft.y1 * gridSize}
                  x2={wallDraft.x2 * gridSize}
                  y2={wallDraft.y2 * gridSize}
                  stroke={wallDraft.tipo === 'porta' ? '#547C55' : '#E3CB80'}
                  strokeWidth="6"
                  strokeDasharray="10 6"
                  strokeLinecap="round"
                />
                <circle
                  cx={wallDraft.x1 * gridSize}
                  cy={wallDraft.y1 * gridSize}
                  r="5.5"
                  fill="#E3CB80"
                  stroke="#100F0D"
                  strokeWidth="2"
                />
                <circle
                  cx={wallDraft.x2 * gridSize}
                  cy={wallDraft.y2 * gridSize}
                  r="5.5"
                  fill="#E3CB80"
                  stroke="#100F0D"
                  strokeWidth="2"
                />
              </g>
            )}
          </svg>
        )}

        {/* Freehand & Tactical Preset Shapes SVG Layer */}
        <svg
          data-testid="tactical-drawings-svg"
          viewBox={`0 0 ${mapWidthPx} ${mapHeightPx}`}
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
        >
          {scene.desenhos.map((rawDrawing) => {
            if (rawDrawing.tipo === 'text' || rawDrawing.pontos.length === 0) {
              return null;
            }
            const d =
              draggingDrawing && draggingDrawing.id === rawDrawing.id
                ? { ...rawDrawing, pontos: draggingDrawing.livePoints }
                : rawDrawing;
            const isHoveredErase = hoveredEraseDrawingId === d.id;
            const isHoveredMove = hoveredMoveDrawingId === d.id && !isHoveredErase;
            const isSelectedDraw =
              (activeTool === 'draw' || activeTool === 'hand') && selectedDrawingId === d.id;
            const strokeColor = isHoveredErase ? '#843F3A' : d.cor;
            const strokeW = isHoveredErase ? d.espessura + 3 : d.espessura;
            const strokeOpacity = isHoveredErase
              ? 0.95
              : getEffectiveStrokeOpacity(d.estiloTraco, d.opacidade);
            const dash = getStrokeDashArray(d.estiloTraco, d.espessura);
            const fillColor = d.preenchido ? d.corPreenchimento || d.cor : 'none';
            const fillOpacity = d.preenchido ? d.opacidadePreenchimento ?? 0.22 : 0;

            const badge =
              d.mostrarMedida && d.tipo !== 'freehand'
                ? computeDrawingDimensionBadge(
                    d.tipo,
                    d.pontos,
                    gridSize,
                    scene.escalaUnidade
                  )
                : null;
            const bbox =
              isSelectedDraw || isHoveredErase || isHoveredMove
                ? getDrawingBoundingBox(d)
                : null;

            const renderShapeNode = () => {
              if (d.tipo === 'freehand') {
                const pathData = d.pontos
                  .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`)
                  .join(' ');
                return (
                  <path
                    data-testid={`map-drawing-${d.id}`}
                    d={pathData}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    strokeOpacity={strokeOpacity}
                    strokeDasharray={dash}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              }
              if (d.pontos.length < 2) return null;
              const p1 = d.pontos[0];
              const p2 = d.pontos[d.pontos.length - 1];

              if (d.tipo === 'line') {
                return (
                  <line
                    data-testid={`map-drawing-${d.id}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    strokeOpacity={strokeOpacity}
                    strokeDasharray={dash}
                    strokeLinecap="round"
                  />
                );
              }
              if (d.tipo === 'arrow') {
                const head = getArrowHeadPoints(p1, p2, d.espessura);
                return (
                  <g data-testid={`map-drawing-${d.id}`} opacity={strokeOpacity}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={strokeColor}
                      strokeWidth={strokeW}
                      strokeDasharray={dash}
                      strokeLinecap="round"
                    />
                    <polygon
                      points={head.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                      fill={strokeColor}
                    />
                  </g>
                );
              }
              if (d.tipo === 'rect') {
                return (
                  <rect
                    data-testid={`map-drawing-${d.id}`}
                    x={Math.min(p1.x, p2.x)}
                    y={Math.min(p1.y, p2.y)}
                    width={Math.abs(p2.x - p1.x)}
                    height={Math.abs(p2.y - p1.y)}
                    rx={2}
                    fill={fillColor}
                    fillOpacity={fillOpacity}
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    strokeOpacity={strokeOpacity}
                    strokeDasharray={dash}
                  />
                );
              }
              if (d.tipo === 'circle') {
                return (
                  <ellipse
                    data-testid={`map-drawing-${d.id}`}
                    cx={(p1.x + p2.x) / 2}
                    cy={(p1.y + p2.y) / 2}
                    rx={Math.abs(p2.x - p1.x) / 2}
                    ry={Math.abs(p2.y - p1.y) / 2}
                    fill={fillColor}
                    fillOpacity={fillOpacity}
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    strokeOpacity={strokeOpacity}
                    strokeDasharray={dash}
                  />
                );
              }
              if (d.tipo === 'triangle') {
                const verts = getTriangleVertices(p1, p2);
                return (
                  <polygon
                    data-testid={`map-drawing-${d.id}`}
                    points={verts.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    fill={fillColor}
                    fillOpacity={fillOpacity}
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    strokeOpacity={strokeOpacity}
                    strokeDasharray={dash}
                    strokeLinejoin="round"
                  />
                );
              }
              if (d.tipo === 'cone') {
                const verts = getConeVertices(p1, p2);
                return (
                  <polygon
                    data-testid={`map-drawing-${d.id}`}
                    points={verts.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    fill={fillColor}
                    fillOpacity={fillOpacity}
                    stroke={strokeColor}
                    strokeWidth={strokeW}
                    strokeOpacity={strokeOpacity}
                    strokeDasharray={dash}
                    strokeLinejoin="round"
                  />
                );
              }
              return null;
            };

            return (
              <g key={d.id}>
                {renderShapeNode()}
                {bbox && (
                  <rect
                    x={bbox.x}
                    y={bbox.y}
                    width={bbox.width}
                    height={bbox.height}
                    rx={4}
                    fill={isHoveredErase ? 'rgba(132, 63, 58, 0.14)' : 'none'}
                    stroke={isHoveredErase ? '#843F3A' : '#E3CB80'}
                    strokeWidth={1.8}
                    strokeDasharray="6 4"
                  />
                )}
                {badge && (
                  <g data-testid={`drawing-badge-${d.id}`}>
                    <rect
                      x={badge.badgeX - Math.max(46, badge.label.length * 7.6 + 14)}
                      y={badge.badgeY - 12}
                      width={Math.max(46, badge.label.length * 7.6 + 14)}
                      height={22}
                      rx={6}
                      fill="rgba(16, 15, 13, 0.9)"
                      stroke="rgba(196, 166, 87, 0.65)"
                      strokeWidth={1.2}
                    />
                    <text
                      x={badge.badgeX - Math.max(46, badge.label.length * 7.6 + 14) / 2}
                      y={badge.badgeY + 3}
                      textAnchor="middle"
                      fill="#E8E1D2"
                      fontSize="11"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {badge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Live Freehand Pencil Preview */}
          {currentStroke.length > 1 && (
            <path
              data-testid="draw-freehand-draft"
              d={currentStroke.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ')}
              fill="none"
              stroke={drawStyle.color}
              strokeWidth={drawStyle.strokeWidth}
              strokeOpacity={getEffectiveStrokeOpacity(drawStyle.strokeStyle)}
              strokeDasharray={getStrokeDashArray(drawStyle.strokeStyle, drawStyle.strokeWidth)}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Live Preset Shape Drag Preview + Live ft Dimension Badge (e.g. 21×22ft) */}
          {drawShapeDraft && (() => {
            const p1 = drawShapeDraft.start;
            const p2 = drawShapeDraft.end;
            const dash = getStrokeDashArray(drawStyle.strokeStyle, drawStyle.strokeWidth);
            const strokeOp = getEffectiveStrokeOpacity(drawStyle.strokeStyle);
            const fillCol = drawStyle.filled ? drawStyle.color : 'none';
            const fillOp = drawStyle.filled ? drawStyle.fillOpacity : 0;
            const liveBadge = drawStyle.showDimensions
              ? computeDrawingDimensionBadge(
                  drawShapeDraft.mode,
                  [p1, p2],
                  gridSize,
                  scene.escalaUnidade
                )
              : null;

            return (
              <g data-testid="draw-shape-draft">
                {drawShapeDraft.mode === 'line' && (
                  <line
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={drawStyle.color}
                    strokeWidth={drawStyle.strokeWidth}
                    strokeOpacity={strokeOp}
                    strokeDasharray={dash}
                    strokeLinecap="round"
                  />
                )}
                {drawShapeDraft.mode === 'arrow' && (
                  <g opacity={strokeOp}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={drawStyle.color}
                      strokeWidth={drawStyle.strokeWidth}
                      strokeDasharray={dash}
                      strokeLinecap="round"
                    />
                    <polygon
                      points={getArrowHeadPoints(p1, p2, drawStyle.strokeWidth)
                        .map((pt) => `${pt.x},${pt.y}`)
                        .join(' ')}
                      fill={drawStyle.color}
                    />
                  </g>
                )}
                {drawShapeDraft.mode === 'rect' && (
                  <rect
                    x={Math.min(p1.x, p2.x)}
                    y={Math.min(p1.y, p2.y)}
                    width={Math.abs(p2.x - p1.x)}
                    height={Math.abs(p2.y - p1.y)}
                    rx={2}
                    fill={fillCol}
                    fillOpacity={fillOp}
                    stroke={drawStyle.color}
                    strokeWidth={drawStyle.strokeWidth}
                    strokeOpacity={strokeOp}
                    strokeDasharray={dash}
                  />
                )}
                {drawShapeDraft.mode === 'circle' && (
                  <ellipse
                    cx={(p1.x + p2.x) / 2}
                    cy={(p1.y + p2.y) / 2}
                    rx={Math.abs(p2.x - p1.x) / 2}
                    ry={Math.abs(p2.y - p1.y) / 2}
                    fill={fillCol}
                    fillOpacity={fillOp}
                    stroke={drawStyle.color}
                    strokeWidth={drawStyle.strokeWidth}
                    strokeOpacity={strokeOp}
                    strokeDasharray={dash}
                  />
                )}
                {drawShapeDraft.mode === 'triangle' && (
                  <polygon
                    points={getTriangleVertices(p1, p2)
                      .map((pt) => `${pt.x},${pt.y}`)
                      .join(' ')}
                    fill={fillCol}
                    fillOpacity={fillOp}
                    stroke={drawStyle.color}
                    strokeWidth={drawStyle.strokeWidth}
                    strokeOpacity={strokeOp}
                    strokeDasharray={dash}
                    strokeLinejoin="round"
                  />
                )}
                {drawShapeDraft.mode === 'cone' && (
                  <polygon
                    points={getConeVertices(p1, p2)
                      .map((pt) => `${pt.x},${pt.y}`)
                      .join(' ')}
                    fill={fillCol}
                    fillOpacity={fillOp}
                    stroke={drawStyle.color}
                    strokeWidth={drawStyle.strokeWidth}
                    strokeOpacity={strokeOp}
                    strokeDasharray={dash}
                    strokeLinejoin="round"
                  />
                )}
                {liveBadge && (
                  <g data-testid="draw-live-dimension-badge">
                    <rect
                      x={liveBadge.badgeX - Math.max(52, liveBadge.label.length * 7.8 + 16)}
                      y={liveBadge.badgeY - 12}
                      width={Math.max(52, liveBadge.label.length * 7.8 + 16)}
                      height={24}
                      rx={6}
                      fill="rgba(16, 15, 13, 0.94)"
                      stroke="#C4A657"
                      strokeWidth={1.4}
                    />
                    <text
                      x={
                        liveBadge.badgeX -
                        Math.max(52, liveBadge.label.length * 7.8 + 16) / 2
                      }
                      y={liveBadge.badgeY + 4}
                      textAnchor="middle"
                      fill="#E3CB80"
                      fontSize="12"
                      fontWeight="700"
                      fontFamily="monospace"
                    >
                      {liveBadge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })()}

          {/* Subtle Magnetic Grid Snap Guides (active when drawing or dragging shapes near a grid line) */}
          {drawSnapGuides && (
            <g className="pointer-events-none">
              {drawSnapGuides.x !== null && (
                <line
                  data-testid="draw-snap-guide-x"
                  x1={drawSnapGuides.x}
                  y1={0}
                  x2={drawSnapGuides.x}
                  y2={mapHeightPx}
                  stroke="#E3CB80"
                  strokeWidth={1.2}
                  strokeOpacity={0.55}
                  strokeDasharray="6 6"
                />
              )}
              {drawSnapGuides.y !== null && (
                <line
                  data-testid="draw-snap-guide-y"
                  x1={0}
                  y1={drawSnapGuides.y}
                  x2={mapWidthPx}
                  y2={drawSnapGuides.y}
                  stroke="#E3CB80"
                  strokeWidth={1.2}
                  strokeOpacity={0.55}
                  strokeDasharray="6 6"
                />
              )}
            </g>
          )}

          {/* Ruler / Measure Line */}
          {measurePoints && (
            <g>
              <line
                x1={measurePoints.startX}
                y1={measurePoints.startY}
                x2={measurePoints.endX}
                y2={measurePoints.endY}
                stroke="#E3CB80"
                strokeWidth="3"
                strokeDasharray="8 6"
              />
              <rect
                x={(measurePoints.startX + measurePoints.endX) / 2 - 46}
                y={(measurePoints.startY + measurePoints.endY) / 2 - 28}
                width="92"
                height="24"
                rx="6"
                fill="#211E18"
                stroke="#C4A657"
              />
              <text
                x={(measurePoints.startX + measurePoints.endX) / 2}
                y={(measurePoints.startY + measurePoints.endY) / 2 - 12}
                textAnchor="middle"
                fill="#E3CB80"
                fontSize="12"
                fontFamily="JetBrains Mono, monospace"
                fontWeight="bold"
              >
                {measureDistanceFt} ft ({(measureDistanceFt * 0.3).toFixed(1)}m)
              </text>
            </g>
          )}
        </svg>

        {/* Animated Targeted Damage Dotted Lines Layer (visible to all players) */}
        <svg
          data-testid="damage-target-lines-svg"
          viewBox={`0 0 ${mapWidthPx} ${mapHeightPx}`}
          className="absolute inset-0 w-full h-full pointer-events-none z-[35]"
        >
          {activeTargetLines.map((line) => {
            if (line.sceneId !== scene.id) return null;
            const endpoints = resolveTargetLineEndpoints(
              scene.tokens,
              line.attackerTokenId,
              line.targetTokenId,
              gridSize
            );
            if (!endpoints) return null;
            const { x1, y1, x2, y2 } = endpoints;
            const maskId = `target-line-mask-${line.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
            const lineColor = line.color || '#C43E37';
            const targetTok = scene.tokens.find((t) => t.id === line.targetTokenId);
            const targetRadius =
              Math.max(targetTok?.larguraQuadrados || 1, targetTok?.alturaQuadrados || 1) *
              gridSize *
              0.52;

            return (
              <g key={line.id} data-testid={`damage-target-line-${line.id}`}>
                <defs>
                  <mask
                    id={maskId}
                    maskUnits="userSpaceOnUse"
                    x={0}
                    y={0}
                    width={mapWidthPx}
                    height={mapHeightPx}
                  >
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      pathLength={100}
                      stroke="white"
                      strokeWidth={24}
                      strokeLinecap="round"
                      strokeDasharray="100 100"
                      className="target-line-mask-reveal"
                    />
                  </mask>
                </defs>

                {/* Marching dotted line revealed from attacker -> target, fades out, pauses, repeats */}
                <g mask={`url(#${maskId})`}>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#100F0D"
                    strokeWidth={8}
                    strokeOpacity={0.75}
                    strokeLinecap="round"
                    strokeDasharray="2 13"
                    className="target-line-dots-march"
                  />
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="#E3CB80"
                    strokeWidth={4.5}
                    strokeLinecap="round"
                    strokeDasharray="2 13"
                    className="target-line-dots-march"
                  />
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={lineColor}
                    strokeWidth={3}
                    strokeOpacity={0.9}
                    strokeLinecap="round"
                    strokeDasharray="7 8"
                    className="target-line-dots-march"
                  />
                </g>

                {/* Traveling bright crimson/gold spearhead dot at the leading tip */}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  pathLength={100}
                  stroke="#E3CB80"
                  strokeWidth={11}
                  strokeLinecap="round"
                  strokeDasharray="0.01 100"
                  className="target-line-dot-travel"
                />

                {/* Pulsing ring around target token when the traveling line arrives */}
                <circle
                  cx={x2}
                  cy={y2}
                  r={targetRadius}
                  fill="none"
                  stroke={lineColor}
                  strokeWidth={3.5}
                  strokeDasharray="7 5"
                  className="target-line-ring-pulse"
                />
              </g>
            );
          })}
        </svg>

        {/* Dynamic Fog of War & Owlbear-Style Manual Area Fog Canvas Layer */}
        <canvas
          ref={fogCanvasRef}
          data-testid="tactical-fog-canvas"
          width={mapWidthPx}
          height={mapHeightPx}
          className="absolute inset-0 pointer-events-none z-20"
        />

        {/* GM Manual Area Fog Outlines & Live Drag Preview (Visible when Fog Tool is active) */}
        {userRole === 'mestre' && activeTool === 'fog' && (
          <>
            <svg
              data-testid="gm-manual-fog-preview-svg"
              viewBox={`0 0 ${mapWidthPx} ${mapHeightPx}`}
              className="absolute inset-0 w-full h-full pointer-events-none z-[24]"
            >
              {(scene.nevoaAreasManuais || []).map((area) => {
                const strokeColor = area.revelado ? '#547C55' : '#C4A657';
                if (area.forma === 'polygon' && area.pontos && area.pontos.length >= 3) {
                  const ptsStr = area.pontos.map((p) => `${p.x},${p.y}`).join(' ');
                  return (
                    <polygon
                      key={`outline-${area.id}`}
                      data-testid={`manual-fog-area-${area.id}`}
                      points={ptsStr}
                      fill={area.revelado ? 'rgba(84, 124, 85, 0.12)' : 'rgba(196, 166, 87, 0.08)'}
                      stroke={strokeColor}
                      strokeWidth="2"
                      strokeDasharray="8 5"
                    />
                  );
                }
                return (
                  <rect
                    key={`outline-${area.id}`}
                    data-testid={`manual-fog-area-${area.id}`}
                    x={area.x}
                    y={area.y}
                    width={area.largura}
                    height={area.altura}
                    fill={area.revelado ? 'rgba(84, 124, 85, 0.12)' : 'rgba(196, 166, 87, 0.08)'}
                    stroke={strokeColor}
                    strokeWidth="2"
                    strokeDasharray="8 5"
                  />
                );
              })}

              {/* Live Rectangle Fog / Reveal Drag Preview */}
              {fogRectDraft && (
                <rect
                  data-testid="fog-rect-draft-preview"
                  x={Math.min(fogRectDraft.startX, fogRectDraft.endX)}
                  y={Math.min(fogRectDraft.startY, fogRectDraft.endY)}
                  width={Math.abs(fogRectDraft.endX - fogRectDraft.startX)}
                  height={Math.abs(fogRectDraft.endY - fogRectDraft.startY)}
                  fill={
                    fogRectDraft.revelado
                      ? 'rgba(84, 124, 85, 0.28)'
                      : 'rgba(8, 9, 14, 0.55)'
                  }
                  stroke={fogRectDraft.revelado ? '#547C55' : '#E3CB80'}
                  strokeWidth="2.5"
                  strokeDasharray="8 5"
                />
              )}

              {/* Live Custom Polygon Fog Vertices Preview */}
              {fogPolyPoints.length > 0 && (
                <g data-testid="fog-poly-draft-preview">
                  <polygon
                    points={[
                      ...fogPolyPoints,
                      ...(fogPolyCursor ? [fogPolyCursor] : []),
                    ]
                      .map((p) => `${p.x},${p.y}`)
                      .join(' ')}
                    fill="rgba(8, 9, 14, 0.48)"
                    stroke="#E3CB80"
                    strokeWidth="2.5"
                    strokeDasharray="8 5"
                  />
                  {fogPolyPoints.map((pt, idx) => (
                    <circle
                      key={`fog-v-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={idx === 0 ? 7 : 5}
                      fill={idx === 0 ? '#547C55' : '#E3CB80'}
                      stroke="#100F0D"
                      strokeWidth="2"
                    />
                  ))}
                </g>
              )}

              {/* Live Freehand Fog Pencil Preview (Requires closing back onto the starting tip) */}
              {fogPencilDisplayPoints.length > 0 && (
                <g data-testid="fog-pencil-draft-preview">
                  {fogPencilClosure.isClosed ? (
                    <polygon
                      data-testid="fog-pencil-closed-preview"
                      points={fogPencilClosure.closedPoints
                        .map((p) => `${p.x},${p.y}`)
                        .join(' ')}
                      fill="rgba(8, 9, 14, 0.56)"
                      stroke="#547C55"
                      strokeWidth={Math.max(2.5, 3 / Math.max(0.5, zoom))}
                    />
                  ) : (
                    <polyline
                      data-testid="fog-pencil-open-path"
                      points={fogPencilDisplayPoints
                        .map((p) => `${p.x},${p.y}`)
                        .join(' ')}
                      fill="none"
                      stroke="#E3CB80"
                      strokeWidth={Math.max(2.5, 3 / Math.max(0.5, zoom))}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeDasharray="9 5"
                    />
                  )}

                  {/* Starting Tip Closure Target Ring ("Ponta Inicial") */}
                  <circle
                    data-testid="fog-pencil-start-tip-ring"
                    cx={fogPencilDisplayPoints[0].x}
                    cy={fogPencilDisplayPoints[0].y}
                    r={fogPencilCloseTolerancePx}
                    fill={
                      fogPencilClosure.isClosed
                        ? 'rgba(84, 124, 85, 0.22)'
                        : 'rgba(196, 166, 87, 0.14)'
                    }
                    stroke={fogPencilClosure.isClosed ? '#547C55' : '#E3CB80'}
                    strokeWidth={Math.max(1.5, 2 / Math.max(0.5, zoom))}
                    strokeDasharray="5 4"
                  />
                  <circle
                    data-testid="fog-pencil-start-tip"
                    cx={fogPencilDisplayPoints[0].x}
                    cy={fogPencilDisplayPoints[0].y}
                    r={Math.max(6, 7 / Math.max(0.5, zoom))}
                    fill={fogPencilClosure.isClosed ? '#547C55' : '#E3CB80'}
                    stroke="#100F0D"
                    strokeWidth={Math.max(2, 2.2 / Math.max(0.5, zoom))}
                  />

                  {/* Open Tail Tip Indicator (while still unclosed) */}
                  {!fogPencilClosure.isClosed && fogPencilDisplayPoints.length > 1 && (
                    <circle
                      data-testid="fog-pencil-end-tip"
                      cx={fogPencilDisplayPoints[fogPencilDisplayPoints.length - 1].x}
                      cy={fogPencilDisplayPoints[fogPencilDisplayPoints.length - 1].y}
                      r={Math.max(4.5, 5 / Math.max(0.5, zoom))}
                      fill="#843F3A"
                      stroke="#E8E1D2"
                      strokeWidth={Math.max(1.5, 1.8 / Math.max(0.5, zoom))}
                    />
                  )}
                </g>
              )}
            </svg>

            {/* Quick Delete Button for Each Manual Fog Area */}
            {(scene.nevoaAreasManuais || []).map((area) => (
              <button
                key={`del-fog-${area.id}`}
                type="button"
                data-testid={`delete-fog-area-${area.id}`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteFogArea?.(area.id);
                }}
                style={{
                  left: `${area.x + area.largura}px`,
                  top: `${area.y}px`,
                }}
                title={
                  area.revelado
                    ? 'Remover esta área revelada'
                    : 'Remover esta área de névoa'
                }
                aria-label="Remover área de névoa"
                className="absolute -translate-x-1/2 -translate-y-1/2 z-[36] w-5 h-5 rounded-full bg-[#211E18]/95 border border-[#C4A657] text-[#E3CB80] hover:bg-[#843F3A] hover:border-[#843F3A] hover:text-[#E8E1D2] flex items-center justify-center shadow-lg cursor-pointer"
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>
            ))}
          </>
        )}

        {/* Interactive Rich Text Annotations Layer (Editable, Draggable, Styled) */}
        {scene.desenhos
          .filter((d) => d.tipo === 'text' && d.pontos[0])
          .map((d) => {
            const styleCfg = normalizeMapTextStyle(d);
            const isSelected = selectedTextId === d.id;
            const isDraggingThis = draggingText?.id === d.id;
            const posX = isDraggingThis ? draggingText.liveX : d.pontos[0].x;
            const posY = isDraggingThis ? draggingText.liveY : d.pontos[0].y;
            const canInteract =
              activeTool === 'text' || activeTool === 'hand' || activeTool === 'select';
            const displayLabel = d.texto && d.texto.length > 0 ? d.texto : 'Novo Texto';
            const bgRgb = hexColorToRgbString(styleCfg.corFundo);

            return (
              <div
                key={d.id}
                data-testid={`map-text-item-${d.id}`}
                role="button"
                tabIndex={canInteract ? 0 : -1}
                aria-label={`Texto no mapa: ${displayLabel}`}
                onPointerDown={(e) => {
                  if (!canInteract) return;
                  e.stopPropagation();
                  const coords = clientToMapCoords(e.clientX, e.clientY);
                  onSelectToken(null);
                  setSelectedTextId(d.id);
                  const startDrag = {
                    id: d.id,
                    offsetX: coords.x - d.pontos[0].x,
                    offsetY: coords.y - d.pontos[0].y,
                    liveX: d.pontos[0].x,
                    liveY: d.pontos[0].y,
                  };
                  draggingTextRef.current = startDrag;
                  setDraggingText(startDrag);
                }}
                onDoubleClick={(e) => {
                  if (!canInteract) return;
                  e.stopPropagation();
                  onSelectToken(null);
                  setSelectedTextId(d.id);
                  setFocusTextInputTrigger((n) => n + 1);
                }}
                style={{
                  left: `${posX}px`,
                  top: `${posY}px`,
                  transform: `translate(-50%, -50%) rotate(${styleCfg.rotacao}deg)`,
                  backgroundColor: styleCfg.mostrarFundo
                    ? `rgba(${bgRgb}, ${styleCfg.opacidadeFundo})`
                    : 'transparent',
                  padding: styleCfg.mostrarFundo ? '6px 12px' : '2px 6px',
                }}
                className={`absolute rounded-lg whitespace-pre-wrap select-none transition-shadow ${
                  isSelected ? 'z-[35]' : 'z-[26]'
                } ${
                  canInteract ? 'pointer-events-auto cursor-move' : 'pointer-events-none'
                } ${
                  isSelected
                    ? 'ring-2 ring-[#E3CB80] ring-dashed shadow-xl'
                    : canInteract
                      ? 'hover:ring-1 hover:ring-[#C4A657]/70'
                      : ''
                }`}
              >
                <span
                  className="relative inline-block leading-tight"
                  style={{
                    fontFamily: styleCfg.fonteFamilia,
                    fontSize: `${styleCfg.tamanhoFonte}px`,
                    fontWeight: styleCfg.negrito ? 700 : 400,
                    fontStyle: styleCfg.italico ? 'italic' : 'normal',
                    textAlign: styleCfg.alinhamentoTexto,
                  }}
                >
                  {styleCfg.larguraBorda > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        color: styleCfg.corBorda,
                        WebkitTextStroke: `${styleCfg.larguraBorda * 2}px ${styleCfg.corBorda}`,
                        paintOrder: 'stroke fill',
                      }}
                    >
                      {displayLabel}
                    </span>
                  )}
                  <span className="relative" style={{ color: styleCfg.cor }}>
                    {displayLabel}
                  </span>
                </span>
              </div>
            );
          })}

        {/* Interactive Doors (`Porta`) & Post-Conclude Free Wall Endpoint Handles ("Bolinhas") */}
        {(scene.colisaoParedesAtiva || (userRole === 'mestre' && (activeTool === 'wall' || activeTool === 'door'))) &&
          displayedWalls.map((seg) => {
            const x1Px = seg.x1 * gridSize;
            const y1Px = seg.y1 * gridSize;
            const x2Px = seg.x2 * gridSize;
            const y2Px = seg.y2 * gridSize;
            const midXPx = (x1Px + x2Px) / 2;
            const midYPx = (y1Px + y2Px) / 2;
            const showGmHandles =
              userRole === 'mestre' && (activeTool === 'wall' || activeTool === 'door');

            if (seg.tipo === 'porta') {
              const playerTouchingDoor = isPlayerTokenTouchingDoor(
                effectiveTokens,
                seg,
                fogViewerOptions
              );
              if (userRole === 'jogador' && !playerTouchingDoor) {
                return null;
              }

              return (
                <React.Fragment key={`door-ctrl-${seg.id}`}>
                  <div
                    style={{
                      left: `${midXPx}px`,
                      top: `${midYPx}px`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-30 flex items-center gap-1"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      data-testid={`map-door-toggle-${seg.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleDoorSegment?.(seg.id);
                      }}
                      title={
                        seg.aberta
                          ? 'Porta Aberta (Luz e Tokens passam) — Clique para Fechar'
                          : 'Porta Fechada (Bloqueia Luz e Tokens) — Clique para Abrir'
                      }
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold flex items-center gap-1 shadow-xl border transition-all cursor-pointer ${
                        seg.aberta
                          ? 'bg-[#211E18]/95 border-[#547C55] text-[#E8E1D2] hover:bg-[#547C55]'
                          : 'bg-[#211E18]/95 border-[#C4A657] text-[#E3CB80] hover:bg-[#C4A657] hover:text-[#100F0D]'
                      } ${userRole === 'jogador' ? 'ring-2 ring-[#E3CB80]/80 animate-pulse' : ''}`}
                    >
                      {seg.aberta ? (
                        <>
                          <DoorOpen className="w-3.5 h-3.5 text-[#547C55]" />
                          <span>{userRole === 'jogador' ? 'Fechar Porta' : 'Aberta'}</span>
                        </>
                      ) : (
                        <>
                          <DoorClosed className="w-3.5 h-3.5 text-[#C4A657]" />
                          <span>{userRole === 'jogador' ? 'Abrir Porta' : 'Fechada'}</span>
                        </>
                      )}
                    </button>

                    {showGmHandles && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteWallSegment?.(seg.id);
                        }}
                        title="Remover esta porta"
                        className="w-5 h-5 rounded-full bg-[#843F3A] border border-[#E8E1D2]/30 text-[#E8E1D2] flex items-center justify-center hover:bg-[#843F3A]/85 cursor-pointer"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>

                  {showGmHandles && (
                    <>
                      <button
                        type="button"
                        data-testid={`wall-handle-start-${seg.id}`}
                        aria-label={`Ajustar ponta inicial da porta ${seg.id}`}
                        title="Arraste livremente para encurtar, alongar ou mover a ponta da porta"
                        onPointerDown={(e) => startEditingWallHandle(e, seg, 'start')}
                        style={{ left: `${x1Px}px`, top: `${y1Px}px` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 z-[38] w-4 h-4 rounded-full bg-[#E3CB80] border-2 border-[#100F0D] shadow-lg hover:scale-125 hover:bg-[#E8E1D2] cursor-grab active:cursor-grabbing transition-transform"
                      />
                      <button
                        type="button"
                        data-testid={`wall-handle-end-${seg.id}`}
                        aria-label={`Ajustar ponta final da porta ${seg.id}`}
                        title="Arraste livremente para encurtar, alongar ou mover a ponta da porta"
                        onPointerDown={(e) => startEditingWallHandle(e, seg, 'end')}
                        style={{ left: `${x2Px}px`, top: `${y2Px}px` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 z-[38] w-4 h-4 rounded-full bg-[#E3CB80] border-2 border-[#100F0D] shadow-lg hover:scale-125 hover:bg-[#E8E1D2] cursor-grab active:cursor-grabbing transition-transform"
                      />
                    </>
                  )}
                </React.Fragment>
              );
            }

            // Solid walls (`parede`): circular endpoint handles ("bolinhas") + free sideways move handle + delete
            if (showGmHandles) {
              return (
                <React.Fragment key={`wall-ctrl-${seg.id}`}>
                  {/* Endpoint Start Handle ("Bolinha" 1) */}
                  <button
                    type="button"
                    data-testid={`wall-handle-start-${seg.id}`}
                    aria-label={`Ajustar ponta inicial da parede ${seg.id}`}
                    title="Arraste livremente (sem agarrar no grid) para encurtar, alongar ou girar a parede"
                    onPointerDown={(e) => startEditingWallHandle(e, seg, 'start')}
                    style={{ left: `${x1Px}px`, top: `${y1Px}px` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-[38] w-4 h-4 rounded-full bg-[#E3CB80] border-2 border-[#100F0D] shadow-lg hover:scale-125 hover:bg-[#E8E1D2] cursor-grab active:cursor-grabbing transition-transform"
                  />

                  {/* Endpoint End Handle ("Bolinha" 2) */}
                  <button
                    type="button"
                    data-testid={`wall-handle-end-${seg.id}`}
                    aria-label={`Ajustar ponta final da parede ${seg.id}`}
                    title="Arraste livremente (sem agarrar no grid) para encurtar, alongar ou girar a parede"
                    onPointerDown={(e) => startEditingWallHandle(e, seg, 'end')}
                    style={{ left: `${x2Px}px`, top: `${y2Px}px` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-[38] w-4 h-4 rounded-full bg-[#E3CB80] border-2 border-[#100F0D] shadow-lg hover:scale-125 hover:bg-[#E8E1D2] cursor-grab active:cursor-grabbing transition-transform"
                  />

                  {/* Midpoint Controls: Drag Wall Sideways + Delete Wall */}
                  <div
                    style={{ left: `${midXPx}px`, top: `${midYPx}px` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-[36] flex items-center gap-1"
                  >
                    <button
                      type="button"
                      data-testid={`wall-handle-move-${seg.id}`}
                      aria-label={`Mover parede ${seg.id}`}
                      title="Arrastar a parede inteira livremente para o lado"
                      onPointerDown={(e) => startEditingWallHandle(e, seg, 'move')}
                      className="w-5 h-5 rounded-full bg-[#211E18]/95 border border-[#C4A657]/80 text-[#E3CB80] hover:bg-[#C4A657] hover:text-[#100F0D] flex items-center justify-center shadow cursor-move transition-colors"
                    >
                      <Move className="w-2.5 h-2.5" />
                    </button>

                    <button
                      type="button"
                      data-testid={`wall-delete-${seg.id}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteWallSegment?.(seg.id);
                      }}
                      title="Remover este segmento de parede"
                      aria-label={`Remover parede ${seg.id}`}
                      className="w-5 h-5 rounded-full bg-[#211E18]/95 border border-[#C4A657]/70 text-[#E3CB80] hover:bg-[#843F3A] hover:border-[#843F3A] hover:text-[#E8E1D2] flex items-center justify-center shadow cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </React.Fragment>
              );
            }

            return null;
          })}

        {/* Interactive Tokens Layer — Hides tokens outside the Player's OWN token illumination (Only GM sees everything!) */}
        {effectiveTokens.map((token) => {
          const fogVis = tokenFogVisibilityMap.get(token.id);
          const insidePlayerFog = fogVis?.insidePlayerFog ?? false;
          const insideGlobalFogForGmBadge = fogVis?.insideGlobalFogForGmBadge ?? false;

          // If the user is a Player ('jogador') and the token is outside their OWN token's illumination, hide it!
          if (userRole === 'jogador' && insidePlayerFog) {
            return null;
          }

          const isSelected = token.id === selectedTokenId;
          const isTurnToken = Boolean(
            (activeTurnTokenId && token.id === activeTurnTokenId) ||
              (activeTurnFichaId && token.fichaId === activeTurnFichaId)
          );
          const linkedSheet = token.fichaId
            ? sheets.find((s) => s.id === token.fichaId)
            : undefined;
          const hpCur = linkedSheet?.pvAtual ?? token.pvAtual;
          const hpMax = linkedSheet?.pvMaximo ?? token.pvMaximo;
          const hpTemp = linkedSheet?.pvTemporario ?? 0;
          const acVal = linkedSheet?.classeArmadura ?? token.ca;
          const activeConditions =
            linkedSheet?.condicoes !== undefined
              ? linkedSheet.condicoes
              : token.condicoes || [];
          const hpPercent =
            hpCur !== undefined && hpMax
              ? Math.max(0, Math.min(100, Math.round((hpCur / hpMax) * 100)))
              : null;

          // Special rendering for 100% invisible placed Light Source tokens (`ehFonteDeLuz: true`)
          if (token.ehFonteDeLuz) {
            return (
              <div
                key={token.id}
                ref={(el) => {
                  tokenDomNodesRef.current[token.id] = el;
                }}
                data-testid={`light-token-${token.id}`}
                onPointerDown={(e) => startDraggingToken(e, token)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectToken(token.id);
                  setInfoPopoverTokenId(null);
                  setContextMenuTokenId(token.id);
                }}
                style={{
                  left: 0,
                  top: 0,
                  transform: `translate3d(${(liveDragPosRef.current?.tokenId === token.id ? liveDragPosRef.current.x : token.x) * gridSize}px, ${(liveDragPosRef.current?.tokenId === token.id ? liveDragPosRef.current.y : token.y) * gridSize}px, 0)`,
                  width: `${token.larguraQuadrados * gridSize}px`,
                  height: `${token.alturaQuadrados * gridSize}px`,
                  willChange: 'transform',
                }}
                className={`absolute z-30 group cursor-pointer active:cursor-grabbing flex items-center justify-center touch-none ${
                  activeTool === 'wall' ||
                  activeTool === 'door' ||
                  activeTool === 'fog' ||
                  activeTool === 'draw' ||
                  activeTool === 'measure'
                    ? 'pointer-events-none'
                    : ''
                }`}
                role="button"
                tabIndex={0}
                title={`Luz (${Math.round((token.luzQuadrados || 0) * 5)}ft) — Botão direito para opções`}
                aria-label={`Fonte de Luz invisível (${Math.round((token.luzQuadrados || 0) * 5)}ft)`}
              >
                {/* 100% Invisible Token body when unselected; shows dashed selection ring when selected or hovered */}
                <div
                  className={`w-full h-full rounded-full transition-opacity flex items-center justify-center ${
                    isSelected
                      ? 'opacity-100 ring-2 ring-[#E3CB80] bg-[#C4A657]/20 shadow-lg'
                      : activeTool === 'light'
                        ? 'opacity-70 ring-1 ring-[#C4A657]/60 bg-[#C4A657]/10'
                        : 'opacity-0 group-hover:opacity-60 ring-1 ring-[#C4A657]/50 bg-[#C4A657]/10'
                  }`}
                >
                  <Flame className="w-4 h-4 text-[#E3CB80] drop-shadow" />
                </div>

                {/* Floating On-Map +/- Light Radius Controls when this invisible Light is selected */}
                {isSelected && (
                  <div
                    onPointerDown={(e) => e.stopPropagation()}
                    data-testid="selected-light-floating-controls"
                    className="absolute -top-11 left-1/2 -translate-x-1/2 z-50 bg-[#211E18]/95 border border-[#C4A657]/70 rounded-xl px-2 py-1 shadow-2xl flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <button
                      type="button"
                      data-testid="light-decrease-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateToken({
                          ...token,
                          luzQuadrados: Math.max(0, (token.luzQuadrados || 0) - 1),
                        });
                      }}
                      title="Diminuir alcance da Luz (-5ft)"
                      className="w-6 h-6 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#E3CB80] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-[11px] font-mono font-bold text-[#E3CB80] px-1">
                      💡 {Math.round((token.luzQuadrados || 0) * 5)}ft
                    </span>
                    <button
                      type="button"
                      data-testid="light-increase-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateToken({
                          ...token,
                          luzQuadrados: Math.min(24, (token.luzQuadrados || 0) + 1),
                        });
                      }}
                      title="Aumentar alcance da Luz (+5ft)"
                      className="w-6 h-6 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#E3CB80] flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      data-testid="light-delete-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteToken(token.id);
                      }}
                      title="Apagar este ponto de Luz"
                      className="w-6 h-6 rounded-lg bg-[#2C281F] hover:bg-[#843F3A] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] flex items-center justify-center cursor-pointer transition-colors ml-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          }

          const remoteMover = interpolatedRemotePos[token.id]?.moverName;

          return (
            <div
              key={token.id}
              ref={(el) => {
                tokenDomNodesRef.current[token.id] = el;
              }}
              data-testid={`map-token-${token.id}`}
              onPointerEnter={() => onHoverToken?.(token.id)}
              onPointerLeave={() => onHoverToken?.(null)}
              onPointerDown={(e) => startDraggingToken(e, token)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (
                  userRole === 'mestre' ||
                  Boolean(activePlayingSheetId && token.fichaId === activePlayingSheetId)
                ) {
                  onSelectToken(token.id);
                  setInfoPopoverTokenId(null);
                  setContextMenuTokenId(token.id);
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (
                  token.fichaId &&
                  (userRole === 'mestre' || token.fichaId === activePlayingSheetId)
                ) {
                  onOpenSheet(token.fichaId);
                }
              }}
              style={{
                left: 0,
                top: 0,
                transform: `translate3d(${(liveDragPosRef.current?.tokenId === token.id ? liveDragPosRef.current.x : token.x) * gridSize}px, ${(liveDragPosRef.current?.tokenId === token.id ? liveDragPosRef.current.y : token.y) * gridSize}px, 0)`,
                width: `${token.larguraQuadrados * gridSize}px`,
                height: `${token.alturaQuadrados * gridSize}px`,
                willChange: 'transform',
              }}
              className={`absolute z-30 group cursor-grab active:cursor-grabbing touch-none ${
                activeTool === 'wall' ||
                activeTool === 'door' ||
                activeTool === 'fog' ||
                activeTool === 'draw' ||
                activeTool === 'measure'
                  ? 'pointer-events-none'
                  : ''
              } ${
                isSelected ? 'ring-3 ring-[#E3CB80] rounded-full shadow-2xl' : ''
              } ${
                remoteMover ? 'ring-3 ring-[#C4A657] rounded-full shadow-xl' : ''
              } ${isTurnToken ? 'ring-3 ring-[#E3CB80] rounded-full' : ''} ${
                insideGlobalFogForGmBadge && userRole === 'mestre'
                  ? 'opacity-75 ring-2 ring-[#C4A657]/80 rounded-full'
                  : ''
              }`}
              role="button"
              tabIndex={0}
              aria-label={`Token ${token.nome} em (${Math.round(token.x)}, ${Math.round(token.y)})`}
            >
              {/* Live Remote Dragging Badge when another player is moving this token */}
              {remoteMover && (
                <div
                  data-testid={`remote-dragging-badge-${token.id}`}
                  className="absolute -top-10 left-1/2 -translate-x-1/2 z-50 px-2 py-0.5 rounded-full bg-[#211E18]/95 border border-[#C4A657] text-[9px] font-mono font-bold text-[#E3CB80] whitespace-nowrap pointer-events-none shadow-lg"
                >
                  ↔ {remoteMover}
                </div>
              )}
              {/* Small Lightbulb Emoji (💡) Above Token When It Is This Token's Turn in Initiative */}
              {isTurnToken && (
                <div
                  className="absolute -top-9 left-1/2 -translate-x-1/2 z-40 px-1.5 py-0.5 rounded-full bg-[#211E18]/95 border border-[#C4A657] text-[11px] leading-none shadow-lg flex items-center gap-0.5 pointer-events-none animate-bounce"
                  title={`Vez de ${token.nome} na Iniciativa!`}
                  data-testid="turn-lightbulb-indicator"
                >
                  <span>💡</span>
                </div>
              )}

              {/* Token Torch / Light Ring Indicator */}
              {token.luzQuadrados > 0 && (
                <div className="absolute inset-0 rounded-full pointer-events-none ring-2 ring-[#C4A657]/75" />
              )}

              {/* GM-only Badge when token is hidden inside the Fog of War */}
              {insideGlobalFogForGmBadge && userRole === 'mestre' && !isTurnToken && (
                <div
                  className="absolute -top-9 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#211E18]/95 border border-[#C4A657]/60 text-[9px] font-mono text-[#E3CB80] flex items-center gap-0.5 whitespace-nowrap pointer-events-none shadow"
                  title="Este token está dentro da Névoa de Guerra: Oculto para Jogadores (Somente o Mestre vê)"
                >
                  <EyeOff className="w-2.5 h-2.5" /> Na Névoa (Só GM)
                </div>
              )}

              {/* Token Avatar */}
              <img
                src={token.imagemUrl}
                alt={token.nome}
                draggable={false}
                className="w-full h-full rounded-full object-cover border-2 shadow-lg pointer-events-none"
                style={{ borderColor: token.cor || '#C4A657' }}
              />

              {/* Visual D&D 5e Status Condition Badges Overlay on Token */}
              {activeConditions.length > 0 && (
                <div
                  className="absolute -right-2 -bottom-1 z-40 flex flex-wrap justify-end gap-0.5 max-w-[78px] pointer-events-auto"
                  data-testid={`token-conditions-${token.id}`}
                >
                  {activeConditions.map((condStr) => {
                    const meta = getConditionMeta(condStr);
                    return (
                      <span
                        key={meta.key}
                        title={`${meta.label} (${meta.englishName}): ${meta.resumo}`}
                        data-testid={`token-condition-badge-${meta.key}`}
                        className="w-5 h-5 rounded-full bg-[#100F0D]/95 border flex items-center justify-center text-[11px] leading-none shadow-md"
                        style={{
                          borderColor: meta.color,
                          boxShadow: `0 0 6px ${meta.color}88`,
                        }}
                      >
                        {meta.icon}
                      </span>
                    );
                  })}
                </div>
              )}

              {/* HP Bar & AC Badge Above Token */}
              {hpPercent !== null && (
                <div className="absolute -top-6 left-1/2 -translate-x-1/2 w-16 flex flex-col items-center pointer-events-none">
                  <div className="w-full h-2 bg-[#100F0D]/95 rounded-full overflow-hidden border border-[#373126]">
                    <div
                      className={`h-full ${
                        hpPercent > 50
                          ? 'bg-[#547C55]'
                          : hpPercent > 25
                            ? 'bg-[#C4A657]'
                            : 'bg-[#843F3A]'
                      }`}
                      style={{ width: `${hpPercent}%` }}
                    />
                  </div>
                  <span className="text-[9px] font-mono font-bold text-[#E8E1D2] bg-[#100F0D]/90 border border-[#373126]/80 px-1 rounded mt-0.5 tabular-nums whitespace-nowrap">
                    {hpCur}/{hpMax}
                    {hpTemp > 0 ? `+${hpTemp}` : ''} {acVal ? `· CA ${acVal}` : ''}
                  </span>
                </div>
              )}

              {/* Token Name Plate Below */}
              <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 whitespace-nowrap px-2 py-0.5 rounded bg-[#100F0D]/92 border border-[#373126] text-[10px] font-semibold text-[#E8E1D2] shadow pointer-events-none">
                {token.nome}
              </div>
            </div>
          );
        })}
      </div>

      {/* Simultaneous Token Drag Conflict Lock Notice */}
      {conflictLockNotice && (
        <div
          data-testid="token-conflict-lock-banner"
          className={`fixed top-16 z-40 bg-[#211E18]/95 border border-[#843F3A] text-[#E8E1D2] px-4 py-1.5 rounded-full text-xs font-semibold shadow-2xl flex items-center gap-2 pointer-events-none -translate-x-1/2 ${
            sidebarOpen ? 'left-1/2 lg:left-[calc((100vw-404px)/2)]' : 'left-1/2'
          }`}
        >
          <span>{conflictLockNotice}</span>
        </div>
      )}

      {/* Active Light Placement Tool Banner */}
      {activeTool === 'light' && (
        <div
          data-testid="active-light-tool-banner"
          className={`fixed top-16 z-30 bg-[#211E18]/95 border border-[#C4A657] text-[#E3CB80] px-4 py-1.5 rounded-full text-xs font-semibold shadow-2xl flex items-center gap-2 pointer-events-none -translate-x-1/2 ${
            sidebarOpen ? 'left-1/2 lg:left-[calc((100vw-404px)/2)]' : 'left-1/2'
          }`}
        >
          <Flame className="w-4 h-4 text-[#C4A657] animate-pulse" />
          <span>
            Modo Adicionar [Luz]: Clique em qualquer lugar do mapa para colocar uma iluminação invisível
          </span>
        </div>
      )}

      {/* Active Wall Pencil Tool Overlay (Riscar e Concluir) for GM */}
      {userRole === 'mestre' && activeTool === 'wall' && (
        <WallPencilToolOverlay
          sidebarOpen={sidebarOpen}
          subMode={wallSubMode}
          onChangeSubMode={setWallSubMode}
          config={wallPencilConfig}
          onChangeConfig={setWallPencilConfig}
          strokeCount={allWallPencilStrokes.length}
          previewSegmentCount={wallPencilOrganized.previewSegments.length}
          hasBackgroundImage={Boolean(scene.fundoUrl)}
          canUndoCommittedBatch={canUndoWallBatch}
          onConcludeStrokes={handleConcludeWallPencil}
          onUndoLastStroke={() =>
            setWallPencilStrokes((prev) => prev.slice(0, -1))
          }
          onCancelStrokes={() => {
            setWallPencilStrokes([]);
            setActiveWallPencilStroke([]);
          }}
          onUndoCommittedWalls={() => onUndoWallBatch?.()}
        />
      )}

      {/* Active Manual Door Drawing Tool Banner (GM only) */}
      {userRole === 'mestre' && activeTool === 'door' && (
        <div
          data-testid="active-wall-tool-banner"
          className={`fixed top-16 z-30 bg-[#211E18]/95 border border-[#547C55] text-[#E8E1D2] px-4 py-1.5 rounded-full text-xs font-semibold shadow-2xl flex items-center gap-2 pointer-events-none -translate-x-1/2 ${
            sidebarOpen ? 'left-1/2 lg:left-[calc((100vw-404px)/2)]' : 'left-1/2'
          }`}
        >
          <DoorOpen className="w-4 h-4 text-[#547C55]" />
          <span>
            Modo Adicionar [Porta]: Clique e arraste no mapa para criar uma porta manual
          </span>
        </div>
      )}

      {/* Interactive Map Text Style Toolbar — Shown when Text tool is active or a text item is selected */}
      <MapTextStyleToolbar
        activeToolIsText={activeTool === 'text'}
        selectedText={selectedTextDrawing}
        draftStyle={draftTextStyle}
        playersPanelOpen={playersPanelOpen}
        sidebarOpen={sidebarOpen}
        focusInputTrigger={focusTextInputTrigger}
        onChangeDraftStyle={(patch) =>
          setDraftTextStyle((prev) => normalizeMapTextStyle({ ...prev, ...patch }))
        }
        onUpdateSelectedText={(updated) => {
          onUpdateDrawing?.(updated);
        }}
        onDuplicateSelectedText={(drawing) => {
          const basePt = drawing.pontos[0] || { x: mapWidthPx / 2, y: mapHeightPx / 2 };
          const copy = createMapTextDrawing({
            x: basePt.x + 28,
            y: basePt.y + 28,
            texto: drawing.texto || 'Novo Texto',
            autor: currentUserName,
            style: normalizeMapTextStyle(drawing),
          });
          onAddDrawing(copy);
          setSelectedTextId(copy.id);
        }}
        onDeleteSelectedText={(drawingId) => {
          onDeleteDrawing?.(drawingId);
          setSelectedTextId(null);
        }}
        onCloseToolbar={() => {
          setSelectedTextId(null);
          if (activeTool === 'text') {
            onChangeActiveTool?.('hand');
          }
        }}
      />

      {/* Owlbear-Style Manual Area Fog Toolbar (GM only) */}
      {userRole === 'mestre' && activeTool === 'fog' && (
        <FogToolOverlay
          sidebarOpen={sidebarOpen}
          playersPanelOpen={playersPanelOpen}
          brushMode={fogBrushMode}
          onChangeBrushMode={(mode) => {
            setFogBrushMode(mode);
            setFogPolyPoints([]);
            setFogPolyCursor(null);
            setFogRectDraft(null);
            fogRectDraftRef.current = null;
            setFogPencilPoints([]);
            fogPencilPointsRef.current = [];
            setActiveFogPencilStroke([]);
            activeFogPencilStrokeRef.current = [];
          }}
          fullMapFogActive={Boolean(scene.nevoaAtiva)}
          onToggleFullMapFog={onToggleSceneFog}
          manualAreaCount={(scene.nevoaAreasManuais || []).length}
          polyVertexCount={fogPolyPoints.length}
          onFinishPolygon={finishFogPolygon}
          onCancelPolygon={() => {
            setFogPolyPoints([]);
            setFogPolyCursor(null);
          }}
          pencilHasStroke={fogPencilDisplayPoints.length > 0}
          pencilClosure={fogPencilClosure}
          onConcludePencil={concludeFogPencil}
          onCancelPencil={() => {
            setFogPencilPoints([]);
            fogPencilPointsRef.current = [];
            setActiveFogPencilStroke([]);
            activeFogPencilStrokeRef.current = [];
          }}
          onUndoLastArea={() => onUndoFogArea?.()}
          onClearAllAreas={() => onClearFogAreas?.()}
          onCloseTool={() => onChangeActiveTool?.('hand')}
        />
      )}

      {/* Tactical Pencil & Preset Shapes Toolbar (Color, Width, Brush Style, Shapes, Measurements, Eraser) */}
      {activeTool === 'draw' && (
        <DrawToolOverlay
          sidebarOpen={sidebarOpen}
          playersPanelOpen={playersPanelOpen}
          styleConfig={drawStyle}
          onChangeStyle={(next) => {
            setDrawStyle(next);
            if (next.mode !== 'eraser') {
              setHoveredEraseDrawingId(null);
            }
            if (next.mode !== 'move') {
              setHoveredMoveDrawingId(null);
              setDrawSnapGuides(null);
            }
          }}
          drawingCount={scene.desenhos.filter((d) => d.tipo !== 'text').length}
          selectedDrawingId={selectedDrawingId}
          onDeleteSelected={() => {
            if (!selectedDrawingId) return;
            onDeleteDrawing?.(selectedDrawingId);
            setSelectedDrawingId(null);
          }}
          onClearAllDrawings={() => {
            setSelectedDrawingId(null);
            setHoveredEraseDrawingId(null);
            setHoveredMoveDrawingId(null);
            setDrawSnapGuides(null);
            onClearNonTextDrawings?.();
          }}
          onCloseTool={() => onChangeActiveTool?.('hand')}
        />
      )}

      {/* Right-Click Vertical Token Context Menu (Ver informação, Ver ficha, Bloquear, Apagar) */}
      {contextMenuToken && (
        <TokenContextMenu
          token={contextMenuToken}
          anchorRect={getTokenViewportAnchorRect(contextMenuToken)}
          sidebarOpen={sidebarOpen}
          userRole={userRole}
          canOpenSheet={Boolean(
            contextMenuToken.fichaId &&
              (userRole === 'mestre' || contextMenuToken.fichaId === activePlayingSheetId)
          )}
          canManageLockAndDelete={Boolean(
            userRole === 'mestre' || contextMenuToken.ehFonteDeLuz
          )}
          onOpenInfo={() => {
            setInfoPopoverTokenId(contextMenuToken.id);
            setContextMenuTokenId(null);
          }}
          onOpenSheet={() => {
            if (contextMenuToken.fichaId) {
              onOpenSheet(contextMenuToken.fichaId);
            }
          }}
          onToggleLock={() =>
            onUpdateToken({
              ...contextMenuToken,
              bloqueado: !contextMenuToken.bloqueado,
            })
          }
          onDelete={() => {
            onDeleteToken(contextMenuToken.id);
            setContextMenuTokenId(null);
            setInfoPopoverTokenId(null);
          }}
          onClose={() => setContextMenuTokenId(null)}
        />
      )}

      {/* Side-Anchored Token Info Popover (Opened ONLY when clicking "Ver informação" in right-click menu) */}
      {infoPopoverToken && (
        <TokenInfoPopover
          token={infoPopoverToken}
          anchorRect={getTokenViewportAnchorRect(infoPopoverToken)}
          sidebarOpen={sidebarOpen}
          userRole={userRole}
          onUpdateToken={onUpdateToken}
          onClose={() => setInfoPopoverTokenId(null)}
        />
      )}
    </div>
  );
};
