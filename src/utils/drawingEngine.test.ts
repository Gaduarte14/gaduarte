import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DRAW_STYLE,
  computeDrawingDimensionBadge,
  constrainShapeEndPoint,
  createDrawingFromTool,
  findDrawingAtPoint,
  getEffectiveStrokeOpacity,
  getStrokeDashArray,
  isPointNearDrawing,
  magneticSnapPoint,
  magneticSnapValue,
  parseScaleUnit,
  translateDrawingPoints,
} from './drawingEngine';

test('parseScaleUnit handles ft and metric units cleanly', () => {
  assert.deepEqual(parseScaleUnit('5ft'), { value: 5, suffix: 'ft' });
  assert.deepEqual(parseScaleUnit('1.5m'), { value: 1.5, suffix: 'm' });
  assert.deepEqual(parseScaleUnit('1,5 m'), { value: 1.5, suffix: 'm' });
});

test('stroke styles produce expected dasharrays and marker opacity', () => {
  assert.equal(getStrokeDashArray('solid', 4), undefined);
  assert.ok(getStrokeDashArray('dashed', 4)?.includes(' '));
  assert.ok(getStrokeDashArray('dotted', 4)?.startsWith('0.1 '));
  assert.equal(getEffectiveStrokeOpacity('solid'), 1);
  assert.equal(getEffectiveStrokeOpacity('marker'), 0.42);
});

test('computeDrawingDimensionBadge formats rect, circle, ellipse, line, arrow, and cone measurements', () => {
  // 64px per square, 5ft per square
  const rectBadge = computeDrawingDimensionBadge(
    'rect',
    [
      { x: 100, y: 100 },
      { x: 100 + 64 * 4.2, y: 100 + 64 * 4.4 },
    ],
    64,
    '5ft'
  );
  assert.equal(rectBadge?.label, '21×22ft');
  assert.ok((rectBadge?.badgeX ?? 0) > 360);

  const circleBadge = computeDrawingDimensionBadge(
    'circle',
    [
      { x: 0, y: 0 },
      { x: 256, y: 256 },
    ],
    64,
    '5ft'
  );
  assert.equal(circleBadge?.label, 'Ø 20ft');

  const ellipseBadge = computeDrawingDimensionBadge(
    'circle',
    [
      { x: 0, y: 0 },
      { x: 256, y: 128 },
    ],
    64,
    '5ft'
  );
  assert.equal(ellipseBadge?.label, '20×10ft');

  const lineBadge = computeDrawingDimensionBadge(
    'arrow',
    [
      { x: 0, y: 0 },
      { x: 64 * 6, y: 0 },
    ],
    64,
    '5ft'
  );
  assert.equal(lineBadge?.label, '30ft');

  const coneBadge = computeDrawingDimensionBadge(
    'cone',
    [
      { x: 0, y: 0 },
      { x: 64 * 3, y: 0 },
    ],
    64,
    '5ft'
  );
  assert.equal(coneBadge?.label, 'Cone 15ft');

  const metricRect = computeDrawingDimensionBadge(
    'rect',
    [
      { x: 0, y: 0 },
      { x: 128, y: 128 },
    ],
    64,
    '1.5m'
  );
  assert.equal(metricRect?.label, '3×3m');
});

test('constrainShapeEndPoint locks Shift drags to squares/circles and 45deg angles', () => {
  const sq = constrainShapeEndPoint('rect', { x: 100, y: 100 }, { x: 220, y: 160 }, true);
  assert.equal(Math.abs(sq.x - 100), Math.abs(sq.y - 100));
  assert.equal(sq.x, 220);
  assert.equal(sq.y, 220);

  const free = constrainShapeEndPoint('rect', { x: 100, y: 100 }, { x: 220, y: 160 }, false);
  assert.deepEqual(free, { x: 220, y: 160 });
});

test('eraser hit testing detects freehand strokes, outlines, filled shapes, arrows, and cones', () => {
  const rectOutline = createDrawingFromTool({
    mode: 'rect',
    points: [
      { x: 100, y: 100 },
      { x: 300, y: 260 },
    ],
    style: { ...DEFAULT_DRAW_STYLE, filled: false, color: '#843F3A' },
    autor: 'Mestre',
  });
  assert.ok(rectOutline);
  // Hits top edge, misses empty middle
  assert.equal(isPointNearDrawing(200, 102, rectOutline), true);
  assert.equal(isPointNearDrawing(200, 180, rectOutline), false);

  const rectFilled = createDrawingFromTool({
    mode: 'rect',
    points: [
      { x: 100, y: 100 },
      { x: 300, y: 260 },
    ],
    style: { ...DEFAULT_DRAW_STYLE, filled: true, color: '#547C55' },
    autor: 'Mestre',
  });
  assert.ok(rectFilled);
  assert.equal(isPointNearDrawing(200, 180, rectFilled), true);

  const line = createDrawingFromTool({
    mode: 'arrow',
    points: [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ],
    style: DEFAULT_DRAW_STYLE,
    autor: 'Mestre',
  });
  assert.ok(line);
  assert.equal(isPointNearDrawing(100, 4, line), true);
  assert.equal(isPointNearDrawing(100, 40, line), false);

  const freehand = createDrawingFromTool({
    mode: 'freehand',
    points: [
      { x: 400, y: 400 },
      { x: 450, y: 450 },
      { x: 500, y: 400 },
    ],
    style: { ...DEFAULT_DRAW_STYLE, strokeStyle: 'marker', strokeWidth: 10 },
    autor: 'Mestre',
  });
  assert.ok(freehand);
  assert.equal(freehand.opacidade, 0.42);
  assert.equal(findDrawingAtPoint(452, 448, [rectOutline, line, freehand])?.id, freehand.id);
});

test('magneticSnapValue and magneticSnapPoint gently snap only within threshold zone', () => {
  // Grid 64px, threshold = 0.24 * 64 = 15.36px
  assert.deepEqual(magneticSnapValue(138, 64, true), { value: 128, snapped: true });
  assert.deepEqual(magneticSnapValue(155, 64, true), { value: 155, snapped: false });
  assert.deepEqual(magneticSnapValue(138, 64, false), { value: 138, snapped: false });

  const pt = magneticSnapPoint({ x: 121, y: 162 }, 64, true);
  assert.deepEqual(pt, { x: 128, y: 162, snappedX: true, snappedY: false });
});

test('translateDrawingPoints moves shapes accurately and snaps nearest edge when enabled', () => {
  const rect = createDrawingFromTool({
    mode: 'rect',
    points: [
      { x: 64, y: 64 },
      { x: 192, y: 192 },
    ],
    style: DEFAULT_DRAW_STYLE,
    autor: 'Mestre',
  });
  assert.ok(rect);

  // Move by (72, 30): raw top-left = (136, 94). x=136 is 8px from 128 (snaps!), y=94 is 30px from 64/128 (free!).
  const movedSnapped = translateDrawingPoints(rect, 72, 30, 64, true);
  assert.equal(movedSnapped.snappedX, true);
  assert.equal(movedSnapped.snapGuideX, 128);
  assert.equal(movedSnapped.snappedY, false);
  assert.equal(movedSnapped.pontos[0].x, 128);
  assert.equal(movedSnapped.pontos[1].x, 256); // width preserved (128px)!
  assert.equal(movedSnapped.pontos[0].y, 94);
  assert.equal(movedSnapped.pontos[1].y, 222);

  // Disabled snap moves purely by delta
  const movedFree = translateDrawingPoints(rect, 72, 30, 64, false);
  assert.equal(movedFree.snappedX, false);
  assert.equal(movedFree.pontos[0].x, 136);
  assert.equal(movedFree.pontos[0].y, 94);
});
