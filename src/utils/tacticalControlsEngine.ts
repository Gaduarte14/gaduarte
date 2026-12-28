import type { FogPolygon, MapWallSegment } from '../types/vtt.ts';

export interface SidePopoverPosition {
  left: number;
  top: number;
  placement: 'right' | 'left';
}

/**
 * Computes screen coordinates for a popover or context menu anchored directly next
 * to a token (preferring the right side, flipping to the left if near the right edge/sidebar),
 * clamped neatly inside the visible viewport.
 */
export function computeSidePopoverPosition(params: {
  anchorLeft: number;
  anchorTop: number;
  anchorWidth: number;
  anchorHeight: number;
  popoverWidth: number;
  popoverHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  rightInset?: number;
  gap?: number;
  margin?: number;
}): SidePopoverPosition {
  const {
    anchorLeft,
    anchorTop,
    anchorWidth,
    anchorHeight,
    popoverWidth,
    popoverHeight,
    viewportWidth,
    viewportHeight,
    rightInset = 0,
    gap = 12,
    margin = 12,
  } = params;

  const usableRight = Math.max(margin + popoverWidth, viewportWidth - rightInset - margin);
  const candidateRightLeft = anchorLeft + anchorWidth + gap;
  const candidateLeftSide = anchorLeft - popoverWidth - gap;

  let placement: 'right' | 'left' = 'right';
  let left = candidateRightLeft;

  if (candidateRightLeft + popoverWidth > usableRight && candidateLeftSide >= margin) {
    placement = 'left';
    left = candidateLeftSide;
  } else {
    left = Math.max(margin, Math.min(usableRight - popoverWidth, candidateRightLeft));
  }

  const idealTop = anchorTop + anchorHeight / 2 - popoverHeight / 2;
  const maxTop = Math.max(margin, viewportHeight - popoverHeight - margin);
  const top = Math.max(margin, Math.min(maxTop, idealTop));

  return {
    left: Math.round(left),
    top: Math.round(top),
    placement,
  };
}

/**
 * Normalizes a dragged fog rectangle in map pixels, returning null if smaller than `minSizePx`.
 */
export function normalizeFogRect(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  minSizePx: number = 12
): { x: number; y: number; largura: number; altura: number } | null {
  const x = Math.min(startX, endX);
  const y = Math.min(startY, endY);
  const largura = Math.abs(endX - startX);
  const altura = Math.abs(endY - startY);
  if (largura < minSizePx || altura < minSizePx) {
    return null;
  }
  return {
    x: Math.round(x),
    y: Math.round(y),
    largura: Math.round(largura),
    altura: Math.round(altura),
  };
}

/**
 * Computes the bounding box of a polygon's vertices.
 */
export function computePolygonBounds(
  pontos: { x: number; y: number }[]
): { x: number; y: number; largura: number; altura: number } {
  if (!pontos.length) {
    return { x: 0, y: 0, largura: 0, altura: 0 };
  }
  let minX = pontos[0].x;
  let maxX = pontos[0].x;
  let minY = pontos[0].y;
  let maxY = pontos[0].y;
  for (let i = 1; i < pontos.length; i++) {
    const p = pontos[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    x: Math.round(minX),
    y: Math.round(minY),
    largura: Math.round(maxX - minX),
    altura: Math.round(maxY - minY),
  };
}

/**
 * Ray-casting point-in-polygon check for 2D map coordinates.
 */
export function isPointInPolygon2D(
  px: number,
  py: number,
  pontos: { x: number; y: number }[]
): boolean {
  if (!pontos || pontos.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pontos.length - 1; i < pontos.length; j = i++) {
    const xi = pontos[i].x;
    const yi = pontos[i].y;
    const xj = pontos[j].x;
    const yj = pontos[j].y;

    const intersects =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Checks if a map point `(px, py)` lies inside a single FogPolygon (rectangle or custom polygon).
 */
export function isPointInFogArea(px: number, py: number, area: FogPolygon): boolean {
  if (area.forma === 'polygon' && area.pontos && area.pontos.length >= 3) {
    return isPointInPolygon2D(px, py, area.pontos);
  }
  return (
    px >= area.x &&
    px <= area.x + area.largura &&
    py >= area.y &&
    py <= area.y + area.altura
  );
}

/**
 * Evaluates manual Owlbear-style fog areas in chronological order for a map pixel point `(px, py)`:
 * - `revelado: false` covers the point with fog.
 * - `revelado: true` cuts/reveals fog at the point.
 * Returns `true` if covered by manual fog, `false` if explicitly revealed, or `null` if untouched.
 */
export function evaluateManualFogAtPoint(
  px: number,
  py: number,
  areas: FogPolygon[] | undefined
): boolean | null {
  if (!areas || areas.length === 0) return null;
  let state: boolean | null = null;
  for (const area of areas) {
    if (isPointInFogArea(px, py, area)) {
      state = !area.revelado;
    }
  }
  return state;
}

/**
 * Resolves whether base fog (before dynamic token vision / torch light reveals) covers
 * a map point `(px, py)`, unifying full-map fog and Owlbear-style manual fog areas.
 */
export function evaluateBaseFogAtPoint(
  px: number,
  py: number,
  fullMapFogActive: boolean,
  manualAreas: FogPolygon[] | undefined
): boolean {
  const manualState = evaluateManualFogAtPoint(px, py, manualAreas);
  if (manualState === true) return true;
  if (manualState === false) return false;
  return Boolean(fullMapFogActive);
}

/**
 * Returns true if the scene has any fog coverage that requires dynamic fog + vision/light rendering.
 */
export function hasActiveFogCoverage(
  fullMapFogActive: boolean,
  manualAreas: FogPolygon[] | undefined
): boolean {
  if (fullMapFogActive) return true;
  if (!manualAreas || manualAreas.length === 0) return false;
  return manualAreas.some((area) => !area.revelado);
}

export function computePolylineLength2D(points: { x: number; y: number }[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

export function computePolygonArea2D(points: { x: number; y: number }[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}

function pointToSegmentDist2D(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Simplifies a freehand contour using Ramer-Douglas-Peucker while preserving smooth curves.
 */
export function simplifyFreehandPath(
  points: { x: number; y: number }[],
  tolerancePx: number = 3.5
): { x: number; y: number }[] {
  if (points.length <= 2) return points.slice();
  let maxDist = 0;
  let maxIdx = 0;
  const first = points[0];
  const last = points[points.length - 1];
  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentDist2D(points[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > tolerancePx) {
    const left = simplifyFreehandPath(points.slice(0, maxIdx + 1), tolerancePx);
    const right = simplifyFreehandPath(points.slice(maxIdx), tolerancePx);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export interface FogPencilClosureResult {
  isClosed: boolean;
  reason: 'empty' | 'too-short' | 'not-closed' | 'no-area' | 'closed';
  distanceToStartPx: number;
  pathLengthPx: number;
  enclosedAreaPx2: number;
  closedPoints: { x: number; y: number }[];
}

/**
 * Strictly validates whether a freehand fog pencil contour has closed back onto its starting tip.
 * Users can only conclude and convert the circled area into fog when `isClosed === true`.
 */
export function evaluateFogPencilClosure(
  points: { x: number; y: number }[],
  closeTolerancePx: number = 28
): FogPencilClosureResult {
  if (!points || points.length < 3) {
    return {
      isClosed: false,
      reason: 'empty',
      distanceToStartPx: Infinity,
      pathLengthPx: computePolylineLength2D(points || []),
      enclosedAreaPx2: 0,
      closedPoints: [],
    };
  }

  const pathLengthPx = computePolylineLength2D(points);
  const start = points[0];
  const end = points[points.length - 1];
  const distanceToStartPx = Math.hypot(end.x - start.x, end.y - start.y);

  if (pathLengthPx < 48) {
    return {
      isClosed: false,
      reason: 'too-short',
      distanceToStartPx,
      pathLengthPx,
      enclosedAreaPx2: 0,
      closedPoints: [],
    };
  }

  if (distanceToStartPx > closeTolerancePx) {
    return {
      isClosed: false,
      reason: 'not-closed',
      distanceToStartPx,
      pathLengthPx,
      enclosedAreaPx2: 0,
      closedPoints: [],
    };
  }

  // Simplify open chain (excluding the closing tip duplicate) to build a clean closed polygon
  const body = points.slice(0, -1);
  const simplified = simplifyFreehandPath([...body, start], 3.5);
  // Drop trailing duplicate of start point so polygon vertices don't repeat start
  const closedPoints =
    simplified.length > 3 &&
    Math.hypot(
      simplified[simplified.length - 1].x - simplified[0].x,
      simplified[simplified.length - 1].y - simplified[0].y
    ) < 1
      ? simplified.slice(0, -1)
      : simplified;

  const enclosedAreaPx2 = computePolygonArea2D(closedPoints);
  if (closedPoints.length < 3 || enclosedAreaPx2 < 200) {
    return {
      isClosed: false,
      reason: 'no-area',
      distanceToStartPx,
      pathLengthPx,
      enclosedAreaPx2,
      closedPoints: [],
    };
  }

  return {
    isClosed: true,
    reason: 'closed',
    distanceToStartPx,
    pathLengthPx,
    enclosedAreaPx2,
    closedPoints: closedPoints.map((p) => ({
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
    })),
  };
}

/**
 * Combines a new freehand stroke with an existing open fog pencil path:
 * - If the new stroke begins near the open tail, it continues the existing path so the user can close the loop.
 * - If the new stroke starts far away (or existing is empty), it starts a fresh contour.
 */
export function mergeFogPencilStroke(
  existingPoints: { x: number; y: number }[],
  newStroke: { x: number; y: number }[],
  chainTolerancePx: number = 42
): { x: number; y: number }[] {
  if (!newStroke.length) return existingPoints.slice();
  if (!existingPoints.length) return newStroke.slice();

  const tail = existingPoints[existingPoints.length - 1];
  const head = existingPoints[0];
  const strokeStart = newStroke[0];

  if (Math.hypot(strokeStart.x - tail.x, strokeStart.y - tail.y) <= chainTolerancePx) {
    return [...existingPoints, ...newStroke.slice(1)];
  }
  if (Math.hypot(strokeStart.x - head.x, strokeStart.y - head.y) <= chainTolerancePx) {
    return [...newStroke.slice().reverse(), ...existingPoints.slice(1)];
  }
  return newStroke.slice();
}

/**
 * Moves a single endpoint (`start` or `end`) of a wall segment freely with ZERO grid snapping,
 * clamping strictly to map bounds and preserving a minimum non-zero length (`0.15` grid squares).
 */
export function moveWallEndpointFree(
  walls: MapWallSegment[],
  wallId: string,
  endpoint: 'start' | 'end',
  rawGridX: number,
  rawGridY: number,
  mapWidthSquares: number,
  mapHeightSquares: number,
  minLengthSquares: number = 0.15
): MapWallSegment[] {
  const clampedX =
    Math.round(Math.max(0, Math.min(mapWidthSquares, rawGridX)) * 1000) / 1000;
  const clampedY =
    Math.round(Math.max(0, Math.min(mapHeightSquares, rawGridY)) * 1000) / 1000;

  return walls.map((seg) => {
    if (seg.id !== wallId) return seg;
    const otherX = endpoint === 'start' ? seg.x2 : seg.x1;
    const otherY = endpoint === 'start' ? seg.y2 : seg.y1;
    const dist = Math.hypot(clampedX - otherX, clampedY - otherY);

    let finalX = clampedX;
    let finalY = clampedY;
    if (dist < minLengthSquares) {
      const safeDist = dist > 1e-6 ? dist : 1;
      const ux = dist > 1e-6 ? (clampedX - otherX) / safeDist : 1;
      const uy = dist > 1e-6 ? (clampedY - otherY) / safeDist : 0;
      finalX =
        Math.round(
          Math.max(0, Math.min(mapWidthSquares, otherX + ux * minLengthSquares)) * 1000
        ) / 1000;
      finalY =
        Math.round(
          Math.max(0, Math.min(mapHeightSquares, otherY + uy * minLengthSquares)) * 1000
        ) / 1000;
    }

    return endpoint === 'start'
      ? { ...seg, x1: finalX, y1: finalY }
      : { ...seg, x2: finalX, y2: finalY };
  });
}

/**
 * Translates an entire wall segment by `(deltaGridX, deltaGridY)` smoothly without grid snapping,
 * keeping both endpoints strictly inside the map bounds.
 */
export function translateWallSegmentFree(
  walls: MapWallSegment[],
  wallId: string,
  deltaGridX: number,
  deltaGridY: number,
  mapWidthSquares: number,
  mapHeightSquares: number
): MapWallSegment[] {
  return walls.map((seg) => {
    if (seg.id !== wallId) return seg;
    const minDx = Math.max(-seg.x1, -seg.x2);
    const maxDx = Math.min(mapWidthSquares - seg.x1, mapWidthSquares - seg.x2);
    const minDy = Math.max(-seg.y1, -seg.y2);
    const maxDy = Math.min(mapHeightSquares - seg.y1, mapHeightSquares - seg.y2);

    const dx = Math.max(minDx, Math.min(maxDx, deltaGridX));
    const dy = Math.max(minDy, Math.min(maxDy, deltaGridY));

    return {
      ...seg,
      x1: Math.round((seg.x1 + dx) * 1000) / 1000,
      y1: Math.round((seg.y1 + dy) * 1000) / 1000,
      x2: Math.round((seg.x2 + dx) * 1000) / 1000,
      y2: Math.round((seg.y2 + dy) * 1000) / 1000,
    };
  });
}
