import type { MapDrawing } from '../types/vtt.ts';

export type DrawBrushMode =
  | 'move'
  | 'freehand'
  | 'line'
  | 'arrow'
  | 'rect'
  | 'circle'
  | 'triangle'
  | 'cone'
  | 'eraser';

export type DrawStrokeStyle = 'solid' | 'dashed' | 'dotted' | 'marker';

export interface DrawStyleConfig {
  mode: DrawBrushMode;
  color: string;
  strokeWidth: number;
  strokeStyle: DrawStrokeStyle;
  filled: boolean;
  fillOpacity: number;
  showDimensions: boolean;
  snapToGrid: boolean;
}

export const DEFAULT_DRAW_STYLE: DrawStyleConfig = {
  mode: 'freehand',
  color: '#C4A657',
  strokeWidth: 4,
  strokeStyle: 'solid',
  filled: false,
  fillOpacity: 0.22,
  showDimensions: true,
  snapToGrid: true,
};

export const MAGNETIC_GRID_SNAP_RATIO = 0.28;

export const DRAW_COLOR_SWATCHES: { hex: string; label: string }[] = [
  { hex: '#C4A657', label: 'Ouro Envelhecido' },
  { hex: '#E3CB80', label: 'Ouro Claro' },
  { hex: '#E8E1D2', label: 'Marfim' },
  { hex: '#843F3A', label: 'Vermelho Vinho' },
  { hex: '#547C55', label: 'Verde Floresta' },
  { hex: '#3B82F6', label: 'Azul Arcano' },
  { hex: '#9333EA', label: 'Púrpura' },
  { hex: '#989080', label: 'Cinza Quente' },
  { hex: '#100F0D', label: 'Preto Quente' },
];

export const STROKE_WIDTH_PRESETS = [2, 4, 8, 14];

export interface ParsedScaleUnit {
  value: number;
  suffix: string;
}

export function parseScaleUnit(escalaUnidade?: string): ParsedScaleUnit {
  const raw = (escalaUnidade || '5ft').trim();
  const match = raw.match(/^([0-9]+(?:[.,][0-9]+)?)\s*(.*)$/);
  if (!match) return { value: 5, suffix: 'ft' };
  const parsed = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) return { value: 5, suffix: 'ft' };
  const suffix = (match[2] || 'ft').trim() || 'ft';
  return { value: parsed, suffix };
}

function formatMeasureNumber(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
    return String(Math.round(rounded));
  }
  return rounded.toFixed(1).replace(/\.0$/, '');
}

export function getStrokeDashArray(
  style: DrawStrokeStyle | undefined,
  strokeWidth: number
): string | undefined {
  const w = Math.max(1, strokeWidth || 2);
  if (style === 'dashed') {
    return `${Math.round(w * 2.8)} ${Math.round(w * 1.9)}`;
  }
  if (style === 'dotted') {
    return `0.1 ${Math.round(w * 2.2)}`;
  }
  return undefined;
}

export function getEffectiveStrokeOpacity(
  style: DrawStrokeStyle | undefined,
  explicitOpacity?: number
): number {
  if (typeof explicitOpacity === 'number' && Number.isFinite(explicitOpacity)) {
    return Math.max(0.05, Math.min(1, explicitOpacity));
  }
  return style === 'marker' ? 0.42 : 1;
}

/**
 * Normalizes a shape drag end point, locking aspect ratio to a square/circle when `shiftKey` is held.
 */
export function constrainShapeEndPoint(
  mode: DrawBrushMode,
  start: { x: number; y: number },
  end: { x: number; y: number },
  shiftKey: boolean
): { x: number; y: number } {
  if (!shiftKey) return end;
  if (mode === 'rect' || mode === 'circle' || mode === 'triangle') {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x: start.x + (dx >= 0 ? size : -size),
      y: start.y + (dy >= 0 ? size : -size),
    };
  }
  if (mode === 'line' || mode === 'arrow' || mode === 'cone') {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return end;
    const snappedAngle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    return {
      x: start.x + Math.cos(snappedAngle) * len,
      y: start.y + Math.sin(snappedAngle) * len,
    };
  }
  return end;
}

export interface DrawingDimensionBadge {
  label: string;
  badgeX: number;
  badgeY: number;
}

/**
 * Computes the `ft` (or custom scene unit) dimension readout badge for preset shapes,
 * matching the bottom-right readout badge style (e.g. `21x22ft`).
 */
export function computeDrawingDimensionBadge(
  tipo: MapDrawing['tipo'],
  pontos: { x: number; y: number }[],
  gridSizePx: number,
  escalaUnidade?: string
): DrawingDimensionBadge | null {
  if (tipo === 'freehand' || tipo === 'text' || pontos.length < 2) {
    return null;
  }
  const safeGrid = Math.max(8, gridSizePx || 64);
  const { value: unitVal, suffix } = parseScaleUnit(escalaUnidade);
  const p1 = pontos[0];
  const p2 = pontos[pontos.length - 1];

  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);
  const widthPx = maxX - minX;
  const heightPx = maxY - minY;

  if (tipo === 'line' || tipo === 'arrow' || tipo === 'cone') {
    const distPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    if (distPx < 6) return null;
    const distUnits = (distPx / safeGrid) * unitVal;
    const label = `${formatMeasureNumber(distUnits)}${suffix}`;
    const midX = tipo === 'cone' ? p2.x : (p1.x + p2.x) / 2;
    const midY = tipo === 'cone' ? p2.y : (p1.y + p2.y) / 2;
    return {
      label: tipo === 'cone' ? `Cone ${label}` : label,
      badgeX: Math.round(midX + 10),
      badgeY: Math.round(midY + 14),
    };
  }

  if (widthPx < 6 && heightPx < 6) return null;
  const wUnits = (widthPx / safeGrid) * unitVal;
  const hUnits = (heightPx / safeGrid) * unitVal;

  if (tipo === 'circle') {
    const wStr = formatMeasureNumber(wUnits);
    const hStr = formatMeasureNumber(hUnits);
    const label =
      Math.abs(wUnits - hUnits) < 0.6
        ? `Ø ${wStr}${suffix}`
        : `${wStr}×${hStr}${suffix}`;
    return {
      label,
      badgeX: Math.round(maxX),
      badgeY: Math.round(maxY + 12),
    };
  }

  // rect / triangle
  return {
    label: `${formatMeasureNumber(wUnits)}×${formatMeasureNumber(hUnits)}${suffix}`,
    badgeX: Math.round(maxX),
    badgeY: Math.round(maxY + 12),
  };
}

/**
 * Returns the 3 triangle vertices inscribed inside the drag bounding box.
 */
export function getTriangleVertices(
  p1: { x: number; y: number },
  p2: { x: number; y: number }
): { x: number; y: number }[] {
  const minX = Math.min(p1.x, p2.x);
  const maxX = Math.max(p1.x, p2.x);
  const minY = Math.min(p1.y, p2.y);
  const maxY = Math.max(p1.y, p2.y);
  return [
    { x: (minX + maxX) / 2, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}

/**
 * Returns a D&D 5e cone polygon (origin at p1, length = distance(p1,p2), base width = length).
 */
export function getConeVertices(
  p1: { x: number; y: number },
  p2: { x: number; y: number }
): { x: number; y: number }[] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return [p1, p1, p1];
  const halfBase = len * 0.5;
  const nx = -dy / len;
  const ny = dx / len;
  return [
    p1,
    { x: p2.x + nx * halfBase, y: p2.y + ny * halfBase },
    { x: p2.x - nx * halfBase, y: p2.y - ny * halfBase },
  ];
}

/**
 * Returns the arrowhead triangle points pointing from `p1` to `p2`.
 */
export function getArrowHeadPoints(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  strokeWidth: number
): { x: number; y: number }[] {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return [p2, p2, p2];
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const headLen = Math.min(len * 0.45, Math.max(14, strokeWidth * 3.4));
  const headHalfW = headLen * 0.48;
  return [
    p2,
    { x: p2.x - ux * headLen + nx * headHalfW, y: p2.y - uy * headLen + ny * headHalfW },
    { x: p2.x - ux * headLen - nx * headHalfW, y: p2.y - uy * headLen - ny * headHalfW },
  ];
}

export function getDrawingBoundingBox(
  drawing: Pick<MapDrawing, 'tipo' | 'pontos' | 'espessura'>
): { x: number; y: number; width: number; height: number } | null {
  if (!drawing.pontos || drawing.pontos.length === 0) return null;
  let pts = drawing.pontos;
  if (drawing.tipo === 'cone' && drawing.pontos.length >= 2) {
    pts = getConeVertices(drawing.pontos[0], drawing.pontos[drawing.pontos.length - 1]);
  }
  let minX = pts[0].x;
  let maxX = pts[0].x;
  let minY = pts[0].y;
  let maxY = pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].x < minX) minX = pts[i].x;
    if (pts[i].x > maxX) maxX = pts[i].x;
    if (pts[i].y < minY) minY = pts[i].y;
    if (pts[i].y > maxY) maxY = pts[i].y;
  }
  const pad = Math.max(6, (drawing.espessura || 4) / 2 + 4);
  return {
    x: minX - pad,
    y: minY - pad,
    width: Math.max(12, maxX - minX + pad * 2),
    height: Math.max(12, maxY - minY + pad * 2),
  };
}

function distToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function pointInPoly(
  px: number,
  py: number,
  verts: { x: number; y: number }[]
): boolean {
  let inside = false;
  for (let i = 0, j = verts.length - 1; i < verts.length; j = i++) {
    const xi = verts[i].x;
    const yi = verts[i].y;
    const xj = verts[j].x;
    const yj = verts[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Checks whether a map point `(px, py)` hits a drawing for Eraser or Selection.
 */
export function isPointNearDrawing(
  px: number,
  py: number,
  drawing: MapDrawing,
  extraPaddingPx: number = 10
): boolean {
  if (drawing.tipo === 'text' || !drawing.pontos || drawing.pontos.length === 0) {
    return false;
  }
  const threshold = Math.max(extraPaddingPx, (drawing.espessura || 4) / 2 + extraPaddingPx);

  if (drawing.tipo === 'freehand') {
    if (drawing.pontos.length === 1) {
      return Math.hypot(px - drawing.pontos[0].x, py - drawing.pontos[0].y) <= threshold;
    }
    for (let i = 1; i < drawing.pontos.length; i++) {
      const a = drawing.pontos[i - 1];
      const b = drawing.pontos[i];
      if (distToSegment(px, py, a.x, a.y, b.x, b.y) <= threshold) return true;
    }
    return false;
  }

  if (drawing.pontos.length < 2) return false;
  const p1 = drawing.pontos[0];
  const p2 = drawing.pontos[drawing.pontos.length - 1];

  if (drawing.tipo === 'line' || drawing.tipo === 'arrow') {
    return distToSegment(px, py, p1.x, p1.y, p2.x, p2.y) <= threshold;
  }

  if (drawing.tipo === 'rect') {
    const minX = Math.min(p1.x, p2.x);
    const maxX = Math.max(p1.x, p2.x);
    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    if (drawing.preenchido) {
      return (
        px >= minX - threshold &&
        px <= maxX + threshold &&
        py >= minY - threshold &&
        py <= maxY + threshold
      );
    }
    return (
      distToSegment(px, py, minX, minY, maxX, minY) <= threshold ||
      distToSegment(px, py, maxX, minY, maxX, maxY) <= threshold ||
      distToSegment(px, py, maxX, maxY, minX, maxY) <= threshold ||
      distToSegment(px, py, minX, maxY, minX, minY) <= threshold
    );
  }

  if (drawing.tipo === 'circle') {
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const rx = Math.max(1, Math.abs(p2.x - p1.x) / 2);
    const ry = Math.max(1, Math.abs(p2.y - p1.y) / 2);
    const norm = ((px - cx) * (px - cx)) / (rx * rx) + ((py - cy) * (py - cy)) / (ry * ry);
    if (drawing.preenchido && norm <= 1) return true;
    const avgR = (rx + ry) / 2;
    const distNorm = Math.sqrt(norm);
    return Math.abs(distNorm - 1) * avgR <= threshold;
  }

  if (drawing.tipo === 'triangle' || drawing.tipo === 'cone') {
    const verts =
      drawing.tipo === 'triangle'
        ? getTriangleVertices(p1, p2)
        : getConeVertices(p1, p2);
    if (drawing.preenchido && pointInPoly(px, py, verts)) return true;
    for (let i = 0; i < verts.length; i++) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      if (distToSegment(px, py, a.x, a.y, b.x, b.y) <= threshold) return true;
    }
    return false;
  }

  return false;
}

/**
 * Finds the topmost non-text drawing hit by `(px, py)` (searches backwards from latest drawn).
 */
export function findDrawingAtPoint(
  px: number,
  py: number,
  drawings: MapDrawing[],
  extraPaddingPx: number = 10
): MapDrawing | null {
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];
    if (d.tipo === 'text') continue;
    if (isPointNearDrawing(px, py, d, extraPaddingPx)) return d;
  }
  return null;
}

export interface MagneticSnapResult {
  x: number;
  y: number;
  snappedX: boolean;
  snappedY: boolean;
}

/**
 * Gently pulls a coordinate onto the nearest grid line when within `thresholdRatio` of a tile.
 * Outside that magnetic zone, returns the exact raw coordinate for smooth placement.
 */
export function magneticSnapValue(
  value: number,
  gridSizePx: number,
  enabled: boolean,
  thresholdRatio: number = MAGNETIC_GRID_SNAP_RATIO
): { value: number; snapped: boolean } {
  if (!enabled || !Number.isFinite(gridSizePx) || gridSizePx <= 0) {
    return { value, snapped: false };
  }
  const nearest = Math.round(value / gridSizePx) * gridSizePx;
  const threshold = Math.max(4, gridSizePx * thresholdRatio);
  if (Math.abs(value - nearest) <= threshold) {
    return { value: nearest, snapped: true };
  }
  return { value, snapped: false };
}

export function magneticSnapPoint(
  pt: { x: number; y: number },
  gridSizePx: number,
  enabled: boolean,
  thresholdRatio: number = MAGNETIC_GRID_SNAP_RATIO
): MagneticSnapResult {
  const sx = magneticSnapValue(pt.x, gridSizePx, enabled, thresholdRatio);
  const sy = magneticSnapValue(pt.y, gridSizePx, enabled, thresholdRatio);
  return {
    x: sx.value,
    y: sy.value,
    snappedX: sx.snapped,
    snappedY: sy.snapped,
  };
}

export interface TranslatedDrawingResult {
  pontos: { x: number; y: number }[];
  snappedX: boolean;
  snappedY: boolean;
  snapGuideX: number | null;
  snapGuideY: number | null;
}

/**
 * Translates all points of a drawing by `(dx, dy)` and optionally applies a light magnetic snap
 * against the closest edge (for boxes/shapes) or anchor point (for lines/arrows/cones).
 */
export function translateDrawingPoints(
  drawing: Pick<MapDrawing, 'tipo' | 'pontos'>,
  dx: number,
  dy: number,
  gridSizePx: number,
  snapEnabled: boolean,
  thresholdRatio: number = MAGNETIC_GRID_SNAP_RATIO
): TranslatedDrawingResult {
  const rawPts = drawing.pontos.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  if (rawPts.length === 0) {
    return { pontos: [], snappedX: false, snappedY: false, snapGuideX: null, snapGuideY: null };
  }

  let snapDeltaX = 0;
  let snapDeltaY = 0;
  let snappedX = false;
  let snappedY = false;
  let snapGuideX: number | null = null;
  let snapGuideY: number | null = null;

  if (snapEnabled && Number.isFinite(gridSizePx) && gridSizePx > 0) {
    let candidateXs: number[];
    let candidateYs: number[];

    if (drawing.tipo === 'line' || drawing.tipo === 'arrow' || drawing.tipo === 'cone') {
      candidateXs = [rawPts[0].x];
      candidateYs = [rawPts[0].y];
    } else {
      let minX = rawPts[0].x;
      let maxX = rawPts[0].x;
      let minY = rawPts[0].y;
      let maxY = rawPts[0].y;
      for (let i = 1; i < rawPts.length; i++) {
        if (rawPts[i].x < minX) minX = rawPts[i].x;
        if (rawPts[i].x > maxX) maxX = rawPts[i].x;
        if (rawPts[i].y < minY) minY = rawPts[i].y;
        if (rawPts[i].y > maxY) maxY = rawPts[i].y;
      }
      candidateXs = [minX, maxX];
      candidateYs = [minY, maxY];
    }

    const threshold = Math.max(4, gridSizePx * thresholdRatio);
    let bestDistX = threshold + 1;
    for (const cx of candidateXs) {
      const nearest = Math.round(cx / gridSizePx) * gridSizePx;
      const dist = Math.abs(cx - nearest);
      if (dist <= threshold && dist < bestDistX) {
        bestDistX = dist;
        snapDeltaX = nearest - cx;
        snappedX = true;
        snapGuideX = nearest;
      }
    }

    let bestDistY = threshold + 1;
    for (const cy of candidateYs) {
      const nearest = Math.round(cy / gridSizePx) * gridSizePx;
      const dist = Math.abs(cy - nearest);
      if (dist <= threshold && dist < bestDistY) {
        bestDistY = dist;
        snapDeltaY = nearest - cy;
        snappedY = true;
        snapGuideY = nearest;
      }
    }
  }

  return {
    pontos: rawPts.map((p) => ({
      x: Math.round((p.x + snapDeltaX) * 10) / 10,
      y: Math.round((p.y + snapDeltaY) * 10) / 10,
    })),
    snappedX,
    snappedY,
    snapGuideX,
    snapGuideY,
  };
}

export function createDrawingFromTool(params: {
  mode: Exclude<DrawBrushMode, 'eraser' | 'move'>;
  points: { x: number; y: number }[];
  style: DrawStyleConfig;
  autor: string;
}): MapDrawing | null {
  const { mode, points, style, autor } = params;
  if (points.length < 2) return null;

  const isClosedShape =
    mode === 'rect' || mode === 'circle' || mode === 'triangle' || mode === 'cone';
  if (mode !== 'freehand') {
    const dist = Math.hypot(
      points[points.length - 1].x - points[0].x,
      points[points.length - 1].y - points[0].y
    );
    if (dist < 6) return null;
  }

  const finalPoints =
    mode === 'freehand'
      ? points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }))
      : [
          { x: Math.round(points[0].x * 10) / 10, y: Math.round(points[0].y * 10) / 10 },
          {
            x: Math.round(points[points.length - 1].x * 10) / 10,
            y: Math.round(points[points.length - 1].y * 10) / 10,
          },
        ];

  return {
    id: `draw-${mode}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    tipo: mode,
    pontos: finalPoints,
    cor: style.color,
    espessura: Math.max(1, Math.min(32, style.strokeWidth)),
    estiloTraco: style.strokeStyle,
    opacidade: style.strokeStyle === 'marker' ? 0.42 : 1,
    preenchido: isClosedShape ? Boolean(style.filled) : false,
    corPreenchimento: style.color,
    opacidadePreenchimento: Math.max(0.05, Math.min(0.85, style.fillOpacity)),
    mostrarMedida: mode !== 'freehand' ? Boolean(style.showDimensions) : false,
    autor,
  };
}
