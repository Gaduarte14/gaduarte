import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_USER_PREFERENCES,
  MAX_COVER_IMAGE_BYTES,
  computeEffectiveTrackVolume,
  extractFirstName,
  resolvePerformanceFpsMode,
  sanitizeUserPreferences,
  selectFeaturedCampaign,
  validateCoverImageFile,
} from './userPreferences.ts';

test('sanitizeUserPreferences returns defaults for invalid or missing input', () => {
  const sanitized = sanitizeUserPreferences(null);
  assert.deepEqual(sanitized, DEFAULT_USER_PREFERENCES);
});

test('sanitizeUserPreferences clamps audio volumes and preserves valid enum options', () => {
  const sanitized = sanitizeUserPreferences({
    appearance: { uiScale: '110', textSize: 'grande', animationIntensity: 'reduzida' },
    audio: { masterVolume: 145, musicVolume: -12, muted: true },
    performance: { profile: 'economico' },
    tabletop: { startPlayersPanelOpen: false, startTopBarCollapsed: true },
    accessibility: { reducedMotion: true, highContrast: true, strongFocus: true },
  });

  assert.equal(sanitized.appearance.uiScale, '110');
  assert.equal(sanitized.appearance.textSize, 'grande');
  assert.equal(sanitized.appearance.animationIntensity, 'reduzida');
  assert.equal(sanitized.audio.masterVolume, 100);
  assert.equal(sanitized.audio.musicVolume, 0);
  assert.equal(sanitized.audio.muted, true);
  assert.equal(sanitized.performance.profile, 'economico');
  assert.equal(sanitized.tabletop.startPlayersPanelOpen, false);
  assert.equal(sanitized.tabletop.startTopBarCollapsed, true);
  assert.equal(sanitized.accessibility.highContrast, true);
});

test('computeEffectiveTrackVolume applies master, music, and mute accurately', () => {
  assert.equal(
    computeEffectiveTrackVolume(80, { masterVolume: 50, musicVolume: 50, muted: false }),
    20
  );
  assert.equal(
    computeEffectiveTrackVolume(80, { masterVolume: 100, musicVolume: 100, muted: true }),
    0
  );
  assert.equal(
    computeEffectiveTrackVolume(100, { masterVolume: 100, musicVolume: 100, muted: false }),
    100
  );
});

test('resolvePerformanceFpsMode maps profiles to expected FPS modes', () => {
  assert.equal(resolvePerformanceFpsMode('economico'), '60');
  assert.equal(resolvePerformanceFpsMode('equilibrado'), '120');
  assert.equal(resolvePerformanceFpsMode('alta'), 'unlimited');
});

test('selectFeaturedCampaign picks most recently accessed campaign without fabricating data', () => {
  assert.equal(selectFeaturedCampaign([]), null);

  const featured = selectFeaturedCampaign([
    {
      id: 'r1',
      nome: 'Primeira',
      codigo: 'RPT-1111',
      imagemMesaUrl: '',
      papel: 'mestre',
      criadoEm: 1000,
      ultimoAcessoEm: 2000,
    },
    {
      id: 'r2',
      nome: 'Mais Recente',
      codigo: 'RPT-2222',
      imagemMesaUrl: '',
      papel: 'jogador',
      criadoEm: 500,
      ultimoAcessoEm: 9000,
    },
  ]);

  assert.equal(featured?.id, 'r2');
  assert.equal(featured?.nome, 'Mais Recente');
});

test('validateCoverImageFile accepts PNG/JPEG/WebP under 8MB and rejects invalid files', () => {
  assert.equal(validateCoverImageFile({ type: 'image/png', size: 1024 }).ok, true);
  assert.equal(validateCoverImageFile({ type: 'image/jpeg', size: 2048 }).ok, true);
  assert.equal(validateCoverImageFile({ type: 'image/webp', size: 4096 }).ok, true);

  const badType = validateCoverImageFile({ type: 'image/gif', size: 1024 });
  assert.equal(badType.ok, false);
  assert.ok(badType.error && badType.error.includes('PNG'));

  const tooBig = validateCoverImageFile({ type: 'image/png', size: MAX_COVER_IMAGE_BYTES + 1 });
  assert.equal(tooBig.ok, false);
  assert.ok(tooBig.error && tooBig.error.includes('8 MB'));
});

test('extractFirstName derives clean greeting name from displayName or email', () => {
  assert.equal(extractFirstName('Rafael Silva', 'rafa@example.com'), 'Rafael');
  assert.equal(extractFirstName('', 'mestre.mesa@example.com'), 'mestre.mesa');
  assert.equal(extractFirstName(null, null), 'Aventureiro');
});
