import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSidePopoverPosition,
  normalizeFogRect,
  computePolygonBounds,
  evaluateManualFogAtPoint,
  evaluateBaseFogAtPoint,
  hasActiveFogCoverage,
  evaluateFogPencilClosure,
  mergeFogPencilStroke,
  moveWallEndpointFree,
  translateWallSegmentFree,
} from './tacticalControlsEngine';
import type { FogPolygon, MapWallSegment } from '../types/vtt';

test('computeSidePopoverPosition places popover to right of token and flips left near sidebar', () => {
  const rightPos = computeSidePopoverPosition({
    anchorLeft: 300,
    anchorTop: 320,
    anchorWidth: 64,
    anchorHeight: 64,
    popoverWidth: 320,
    popoverHeight: 220,
    viewportWidth: 1440,
    viewportHeight: 900,
    rightInset: 420,
  });
  assert.equal(rightPos.placement, 'right');
  assert.equal(rightPos.left, 376);

  const leftPos = computeSidePopoverPosition({
    anchorLeft: 860,
    anchorTop: 320,
    anchorWidth: 64,
    anchorHeight: 64,
    popoverWidth: 320,
    popoverHeight: 220,
    viewportWidth: 1440,
    viewportHeight: 900,
    rightInset: 420,
  });
  assert.equal(leftPos.placement, 'left');
  assert.equal(leftPos.left, 528);
});

test('normalizeFogRect normalizes reverse drag and discards tiny clicks', () => {
  assert.equal(normalizeFogRect(100, 100, 105, 106), null);
  const rect = normalizeFogRect(240, 300, 120, 180);
  assert.deepEqual(rect, { x: 120, y: 180, largura: 120, altura: 120 });
});

test('evaluateManualFogAtPoint and evaluateBaseFogAtPoint unify full-map and manual area fog', () => {
  const polyPoints = [
    { x: 300, y: 100 },
    { x: 500, y: 100 },
    { x: 500, y: 300 },
    { x: 300, y: 300 },
  ];
  const bounds = computePolygonBounds(polyPoints);
  const areas: FogPolygon[] = [
    {
      id: 'fog-rect-1',
      forma: 'rect',
      x: 50,
      y: 50,
      largura: 150,
      altura: 150,
      revelado: false,
    },
    {
      id: 'fog-cut-1',
      forma: 'rect',
      x: 90,
      y: 90,
      largura: 50,
      altura: 50,
      revelado: true,
    },
    {
      id: 'fog-poly-1',
      forma: 'polygon',
      ...bounds,
      pontos: polyPoints,
      revelado: false,
    },
  ];

  // Outside all areas -> untouched (null)
  assert.equal(evaluateManualFogAtPoint(10, 10, areas), null);
  assert.equal(evaluateBaseFogAtPoint(10, 10, false, areas), false);
  assert.equal(evaluateBaseFogAtPoint(10, 10, true, areas), true);
  // Inside fog rect, outside cut -> fogged (true)
  assert.equal(evaluateManualFogAtPoint(65, 65, areas), true);
  assert.equal(evaluateBaseFogAtPoint(65, 65, false, areas), true);
  // Inside reveal cut -> revealed (false), even if fullMapFogActive is true
  assert.equal(evaluateManualFogAtPoint(110, 110, areas), false);
  assert.equal(evaluateBaseFogAtPoint(110, 110, true, areas), false);
  // Inside custom polygon -> fogged (true)
  assert.equal(evaluateManualFogAtPoint(400, 200, areas), true);
  assert.equal(hasActiveFogCoverage(false, areas), true);
  assert.equal(hasActiveFogCoverage(false, []), false);
});

test('evaluateFogPencilClosure strictly requires closing the contour back onto the starting tip', () => {
  // 1. Open U-shape (does NOT close on starting tip) -> rejected
  const openArc = [
    { x: 200, y: 200 },
    { x: 280, y: 180 },
    { x: 340, y: 240 },
    { x: 320, y: 320 },
    { x: 240, y: 330 },
  ];
  const openResult = evaluateFogPencilClosure(openArc, 28);
  assert.equal(openResult.isClosed, false);
  assert.equal(openResult.reason, 'not-closed');

  // 2. Tiny accidental click -> rejected as too-short
  const tiny = [
    { x: 200, y: 200 },
    { x: 204, y: 202 },
    { x: 201, y: 201 },
  ];
  assert.equal(evaluateFogPencilClosure(tiny, 28).isClosed, false);
  assert.equal(evaluateFogPencilClosure(tiny, 28).reason, 'too-short');

  // 3. Collapsed out-and-back line touching start with zero enclosed area -> rejected
  const collapsed = [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 300, y: 100 },
    { x: 200, y: 100 },
    { x: 102, y: 100 },
  ];
  const collapsedResult = evaluateFogPencilClosure(collapsed, 28);
  assert.equal(collapsedResult.isClosed, false);
  assert.equal(collapsedResult.reason, 'no-area');

  // 4. Closed circle returning within tolerance of starting tip -> accepted!
  const circle: { x: number; y: number }[] = [];
  for (let i = 0; i <= 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    circle.push({
      x: 300 + Math.cos(angle) * 80,
      y: 300 + Math.sin(angle) * 80,
    });
  }
  // Slightly offset final point (within 28px tolerance)
  circle[circle.length - 1] = { x: circle[0].x + 8, y: circle[0].y - 6 };
  const closedResult = evaluateFogPencilClosure(circle, 28);
  assert.equal(closedResult.isClosed, true);
  assert.equal(closedResult.reason, 'closed');
  assert.ok(closedResult.closedPoints.length >= 6);
  assert.ok(closedResult.enclosedAreaPx2 > 15000);
});

test('mergeFogPencilStroke chains a second stroke from the open tail to close the loop', () => {
  const firstHalf = [
    { x: 200, y: 200 },
    { x: 320, y: 200 },
    { x: 320, y: 320 },
  ];
  const secondHalf = [
    { x: 315, y: 324 },
    { x: 200, y: 320 },
    { x: 203, y: 204 },
  ];
  const merged = mergeFogPencilStroke(firstHalf, secondHalf, 40);
  const closure = evaluateFogPencilClosure(merged, 28);
  assert.equal(closure.isClosed, true);
});

test('moveWallEndpointFree moves endpoints to exact fractional coordinates without grid snapping', () => {
  const walls: MapWallSegment[] = [
    { id: 'w-1', x1: 2, y1: 2, x2: 6, y2: 2, tipo: 'parede' },
  ];

  const shortened = moveWallEndpointFree(walls, 'w-1', 'end', 4.372, 2.819, 24, 18);
  assert.equal(shortened[0].x1, 2);
  assert.equal(shortened[0].y1, 2);
  assert.equal(shortened[0].x2, 4.372);
  assert.equal(shortened[0].y2, 2.819);

  // Enforces minimum length so wall never collapses to zero
  const minClamped = moveWallEndpointFree(walls, 'w-1', 'end', 2.01, 2.0, 24, 18, 0.15);
  assert.ok(Math.hypot(minClamped[0].x2 - minClamped[0].x1, minClamped[0].y2 - minClamped[0].y1) >= 0.149);
});

test('translateWallSegmentFree drags whole wall freely and clamps inside map bounds', () => {
  const walls: MapWallSegment[] = [
    { id: 'w-2', x1: 3.1, y1: 4.2, x2: 7.1, y2: 4.2, tipo: 'parede' },
  ];
  const moved = translateWallSegmentFree(walls, 'w-2', 1.337, -0.624, 24, 18);
  assert.equal(moved[0].x1, 4.437);
  assert.equal(moved[0].y1, 3.576);
  assert.equal(moved[0].x2, 8.437);
  assert.equal(moved[0].y2, 3.576);
});
