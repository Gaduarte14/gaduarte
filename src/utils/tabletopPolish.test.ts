import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizePlayerDisplayName,
  mergeOnlinePlayers,
  buildSheetAvailabilityList,
  normalizeMapTextStyle,
  createMapTextDrawing,
  DEFAULT_MAP_TEXT_STYLE,
} from './tabletopPolish.ts';
import {
  resolveEffectiveFpsMode,
  sanitizeUserPreferences,
} from './userPreferences.ts';
import type { CharacterSheet } from '../types/vtt.ts';

test('sanitizePlayerDisplayName never exposes email addresses', () => {
  assert.equal(sanitizePlayerDisplayName('josinogabrield@gmail.com'), 'josinogabrield');
  assert.equal(sanitizePlayerDisplayName('Gabriel (gabriel@example.com)'), 'Gabriel');
  assert.equal(sanitizePlayerDisplayName('Maria maria.silva@hotmail.com'), 'Maria');
  assert.equal(sanitizePlayerDisplayName('   '), 'Aventureiro');
  assert.equal(sanitizePlayerDisplayName('Elara Sombralua'), 'Elara Sombralua');
  assert.equal(sanitizePlayerDisplayName('josinogabrield@gmail.com').includes('@'), false);
});

test('mergeOnlinePlayers merges local and remote players, prunes stale entries, and strips emails', () => {
  const now = 100000;
  const merged = mergeOnlinePlayers(
    {
      sessionId: 'sess-local',
      nome: 'mestre@gmail.com',
      papel: 'mestre',
      fichaAtivaId: null,
      lastSeen: now,
    },
    {
      'sess-remote-1': {
        sessionId: 'sess-remote-1',
        nome: 'Ana (ana@test.com)',
        papel: 'jogador',
        fichaAtivaId: 'char-1',
        lastSeen: now - 5000,
      },
      'sess-stale': {
        sessionId: 'sess-stale',
        nome: 'OfflineUser',
        papel: 'jogador',
        fichaAtivaId: null,
        lastSeen: now - 60000,
      },
    },
    now,
    45000
  );

  assert.equal(merged.length, 2);
  assert.equal(merged[0].sessionId, 'sess-local');
  assert.equal(merged[0].nome, 'mestre');
  assert.equal(merged[1].sessionId, 'sess-remote-1');
  assert.equal(merged[1].nome, 'Ana');
  assert.equal(merged.some((p) => p.nome.includes('@')), false);
});

test('buildSheetAvailabilityList separates available and claimed sheets without emails', () => {
  const sheets = [
    {
      id: 's1',
      nomePersonagem: 'Elara Sombralua',
      classeNivel: 'Mago 8',
      ocupadoPorSessionId: null,
      ocupadoPorNome: null,
    },
    {
      id: 's2',
      nomePersonagem: 'Thorin Escudo',
      classeNivel: 'Guerreiro 5',
      ocupadoPorSessionId: 'sess-other',
      ocupadoPorNome: 'carlos@gmail.com',
    },
    {
      id: 's3',
      nomePersonagem: 'Lyra Vento',
      classeNivel: 'Ladino 4',
      ocupadoPorSessionId: 'sess-me',
      ocupadoPorNome: 'Eu',
    },
  ] as unknown as CharacterSheet[];

  const list = buildSheetAvailabilityList(sheets, 'sess-me');
  assert.equal(list[0].disponivel, true);
  assert.equal(list[0].ocupadoPorNome, null);
  assert.equal(list[1].disponivel, false);
  assert.equal(list[1].ocupadoPorNome, 'carlos');
  assert.equal(list[1].ehMinhaFicha, false);
  assert.equal(list[2].disponivel, false);
  assert.equal(list[2].ehMinhaFicha, true);
});

test('normalizeMapTextStyle and createMapTextDrawing clamp values and preserve full typography/border config', () => {
  const created = createMapTextDrawing({
    x: 240.4,
    y: 180.7,
    texto: 'Sala do Trono',
    autor: 'mestre@gmail.com',
    style: {
      cor: '#E3CB80',
      fonteFamilia: 'Georgia, serif',
      tamanhoFonte: 999,
      larguraBorda: 20,
      corBorda: '#843F3A',
      negrito: true,
      italico: true,
      mostrarFundo: true,
      corFundo: '#100F0D',
      opacidadeFundo: 0.85,
      rotacao: -15,
    },
  });

  assert.equal(created.tipo, 'text');
  assert.equal(created.pontos[0].x, 240);
  assert.equal(created.pontos[0].y, 181);
  assert.equal(created.tamanhoFonte, 140);
  assert.equal(created.larguraBorda, 14);
  assert.equal(created.corBorda, '#843F3A');
  assert.equal(created.autor, 'mestre');
  assert.equal(created.mostrarFundo, true);

  const normalizedDefault = normalizeMapTextStyle({});
  assert.equal(normalizedDefault.tamanhoFonte, DEFAULT_MAP_TEXT_STYLE.tamanhoFonte);
  assert.equal(normalizedDefault.larguraBorda, DEFAULT_MAP_TEXT_STYLE.larguraBorda);
});

test('resolveEffectiveFpsMode and sanitizeUserPreferences support explicit FPS selection in Settings', () => {
  const sanitized = sanitizeUserPreferences({
    performance: { profile: 'equilibrado', fpsLimit: '240' },
  });
  assert.equal(sanitized.performance.fpsLimit, '240');
  assert.equal(resolveEffectiveFpsMode(sanitized.performance), '240');

  const fallback = sanitizeUserPreferences({
    performance: { profile: 'economico' },
  });
  assert.equal(fallback.performance.fpsLimit, '60');
  assert.equal(resolveEffectiveFpsMode(fallback.performance), '60');
});
