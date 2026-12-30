import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DAMAGE_TYPES,
  applyMultiplierToValue,
  computeMultiDamageBreakdown,
  evaluateDamageTypeInput,
  formatDamageMultiplierTag,
  getSheetDefenseForDamageType,
  pruneStaleTargetLines,
  removeActiveTargetLines,
  resolveEffectiveDamageMultiplier,
  resolveInitialAttackerAndTarget,
  resolveTargetDefenses,
  resolveTargetLineEndpoints,
  sanitizeDamageDefenses,
  shouldShowBloodOverlayForViewer,
  upsertActiveTargetLine,
} from './damageTargeting.ts';

describe('damageTargeting', () => {
  it('defines all 13 D&D 5e damage types in Portuguese', () => {
    assert.equal(DAMAGE_TYPES.length, 13);
    const keys = DAMAGE_TYPES.map((d) => d.key);
    assert.ok(keys.includes('necrotico'));
    assert.ok(keys.includes('radiante'));
    assert.ok(keys.includes('cortante'));
    assert.ok(keys.includes('contundente'));
    assert.ok(keys.includes('energia'));
  });

  it('applies normal, resistance (half floor), and vulnerability (2x) multipliers', () => {
    assert.equal(applyMultiplierToValue(11, 'normal'), 11);
    assert.equal(applyMultiplierToValue(11, 'resist'), 5);
    assert.equal(applyMultiplierToValue(11, 'vuln'), 22);
    assert.equal(applyMultiplierToValue(-4, 'vuln'), 0);
  });

  it('evaluates plain numbers and Rollem dice formulas', () => {
    const plain = evaluateDamageTypeInput('radiante', '12', 'normal');
    assert.equal(plain.error, undefined);
    assert.equal(plain.item?.rawTotal, 12);
    assert.equal(plain.item?.finalTotal, 12);

    const dice = evaluateDamageTypeInput('necrotico', '2d4+3', 'resist');
    assert.equal(dice.error, undefined);
    assert.ok(dice.item);
    assert.ok(dice.item.rawTotal >= 5 && dice.item.rawTotal <= 11);
    assert.equal(dice.item.finalTotal, Math.floor(dice.item.rawTotal / 2));

    const fixed = evaluateDamageTypeInput('fogo', '8', 'vuln');
    assert.equal(fixed.item?.finalTotal, 16);
  });

  it('rejects empty, # repetition, and invalid formulas', () => {
    assert.ok(evaluateDamageTypeInput('fogo', '   ').error);
    assert.ok(evaluateDamageTypeInput('fogo', '2#1d6').error);
    assert.ok(evaluateDamageTypeInput('frio', 'abcxyz').error);
  });

  it('computes itemized multi-damage totals atomically', () => {
    const ok = computeMultiDamageBreakdown([
      { type: 'necrotico', raw: '10', multiplier: 'resist' },
      { type: 'radiante', raw: '7', multiplier: 'vuln' },
      { type: 'cortante', raw: '4', multiplier: 'normal' },
    ]);
    assert.equal(ok.error, undefined);
    assert.equal(ok.items.length, 3);
    assert.equal(ok.totalRaw, 21);
    assert.equal(ok.totalFinal, 5 + 14 + 4);

    const fail = computeMultiDamageBreakdown([
      { type: 'necrotico', raw: '10' },
      { type: 'radiante', raw: '' },
    ]);
    assert.ok(fail.error);
    assert.equal(fail.items.length, 0);

    const empty = computeMultiDamageBreakdown([]);
    assert.ok(empty.error);
  });

  it('calculates exact center-to-center endpoints and rejects same/missing tokens', () => {
    const tokens = [
      { id: 'a', x: 2, y: 3, larguraQuadrados: 1, alturaQuadrados: 1 },
      { id: 'b', x: 6, y: 5, larguraQuadrados: 2, alturaQuadrados: 2 },
    ];
    const pts = resolveTargetLineEndpoints(tokens, 'a', 'b', 50);
    assert.deepEqual(pts, { x1: 125, y1: 175, x2: 350, y2: 300 });
    assert.equal(resolveTargetLineEndpoints(tokens, 'a', 'a', 50), null);
    assert.equal(resolveTargetLineEndpoints(tokens, 'a', 'missing', 50), null);
  });

  it('resolves initial attacker and target correctly on T press', () => {
    const tokens = [
      { id: 'tok-hero', fichaId: 'sheet-hero' },
      { id: 'tok-goblin', fichaId: undefined },
    ];
    assert.deepEqual(
      resolveInitialAttackerAndTarget(tokens, 'tok-goblin', null, 'sheet-hero'),
      { attackerTokenId: 'tok-hero', targetTokenId: 'tok-goblin' }
    );
    assert.deepEqual(
      resolveInitialAttackerAndTarget(tokens, 'tok-hero', 'tok-goblin', 'sheet-hero'),
      { attackerTokenId: 'tok-hero', targetTokenId: 'tok-goblin' }
    );
    assert.deepEqual(
      resolveInitialAttackerAndTarget(tokens, 'tok-hero', null, 'sheet-hero'),
      { attackerTokenId: 'tok-hero', targetTokenId: 'tok-hero' }
    );
  });

  it('gates blood overlay strictly to the damaged token owner session', () => {
    const alert = {
      targetTokenId: 'tok-elara',
      targetFichaId: 'ficha-elara',
      targetName: 'Elara Sombralua',
      totalDamage: 9,
    };

    // Claimed by player session 'sess-p1'
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert,
        targetToken: { id: 'tok-elara', fichaId: 'ficha-elara', nome: 'Elara Sombralua' },
        targetSheet: {
          id: 'ficha-elara',
          nomePersonagem: 'Elara Sombralua',
          ocupadoPorSessionId: 'sess-p1',
        },
        viewerSessionId: 'sess-p1',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 3,
      }),
      true
    );

    // Player refreshed tab (new sessionId) but still actively controlling ficha-elara: MUST still see blood!
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert,
        targetToken: { id: 'tok-elara', fichaId: 'ficha-elara', nome: 'Elara Sombralua' },
        targetSheet: {
          id: 'ficha-elara',
          nomePersonagem: 'Elara Sombralua',
          ocupadoPorSessionId: 'sess-old-tab',
        },
        viewerSessionId: 'sess-new-tab',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 3,
      }),
      true
    );

    // Another player or GM MUST NOT see it when claimed by 'sess-p1'
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert,
        targetToken: { id: 'tok-elara', fichaId: 'ficha-elara', nome: 'Elara Sombralua' },
        targetSheet: {
          id: 'ficha-elara',
          nomePersonagem: 'Elara Sombralua',
          ocupadoPorSessionId: 'sess-p1',
        },
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 3,
      }),
      false
    );
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert,
        targetToken: { id: 'tok-elara', fichaId: 'ficha-elara', nome: 'Elara Sombralua' },
        targetSheet: {
          id: 'ficha-elara',
          nomePersonagem: 'Elara Sombralua',
          ocupadoPorSessionId: 'sess-p1',
        },
        viewerSessionId: 'sess-p2',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-thorin',
        onlinePlayerCount: 3,
      }),
      false
    );

    // Another player online actively holding ficha-elara via presence (even without lock): GM MUST NOT see blood
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert,
        targetToken: { id: 'tok-elara', fichaId: 'ficha-elara', nome: 'Elara Sombralua' },
        targetSheet: { id: 'ficha-elara', nomePersonagem: 'Elara Sombralua' },
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 2,
        otherOnlineClaimedSheetIds: ['ficha-elara'],
      }),
      false
    );

    // Unclaimed sheetless NPC: GM never sees blood even solo
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: { targetTokenId: 'tok-goblin', targetName: 'Goblin', totalDamage: 12 },
        targetToken: { id: 'tok-goblin', nome: 'Goblin' },
        targetSheet: null,
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 1,
      }),
      false
    );

    // Hidden GM monster sheet: never shows blood even solo
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: {
          targetTokenId: 'tok-boss',
          targetFichaId: 'ficha-boss',
          targetName: 'Lich',
          totalDamage: 15,
        },
        targetToken: { id: 'tok-boss', fichaId: 'ficha-boss', nome: 'Lich' },
        targetSheet: { id: 'ficha-boss', nomePersonagem: 'Lich', ehMestreOculto: true },
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 1,
      }),
      false
    );

    // Solo GM testing when a visible sheet has a stale ocupadoPorSessionId from a past offline session: allowed
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert,
        targetToken: { id: 'tok-elara', fichaId: 'ficha-elara', nome: 'Elara Sombralua' },
        targetSheet: {
          id: 'ficha-elara',
          nomePersonagem: 'Elara Sombralua',
          ocupadoPorSessionId: 'sess-offline-yesterday',
          ehMestreOculto: false,
        },
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        activePlayingSheetId: 'ficha-thorin',
        onlinePlayerCount: 1,
      }),
      true
    );

    // Solo GM testing on a visible character sheet (even if dropdown had another sheet): allowed
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: {
          targetTokenId: 'tok-thorin',
          targetFichaId: 'ficha-thorin',
          targetName: 'Thorin',
          totalDamage: 7,
        },
        targetToken: { id: 'tok-thorin', fichaId: 'ficha-thorin', nome: 'Thorin' },
        targetSheet: { id: 'ficha-thorin', nomePersonagem: 'Thorin', ehMestreOculto: false },
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 1,
      }),
      true
    );

    // Unlinked token whose name matches the player's active sheet: player sees blood
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: { targetTokenId: 'tok-img-elara', targetName: 'Elara Sombralua', totalDamage: 5 },
        targetToken: { id: 'tok-img-elara', nome: 'Elara Sombralua' },
        targetSheet: null,
        viewerSessionId: 'sess-p1',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-elara',
        activePlayingSheetName: 'Elara Sombralua',
        onlinePlayerCount: 2,
      }),
      true
    );

    // Zero damage never triggers blood
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: { ...alert, totalDamage: 0 },
        targetToken: { id: 'tok-elara', fichaId: 'ficha-elara', nome: 'Elara Sombralua' },
        targetSheet: {
          id: 'ficha-elara',
          nomePersonagem: 'Elara Sombralua',
          ocupadoPorSessionId: 'sess-p1',
        },
        viewerSessionId: 'sess-p1',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 2,
      }),
      false
    );
  });

  it('upserts, removes, and prunes active target lines cleanly', () => {
    const line1 = {
      id: 'l1',
      sceneId: 's1',
      attackerTokenId: 'a',
      targetTokenId: 'b',
      ownerSessionId: 'u1',
      ownerName: 'Ana',
      color: '#843F3A',
      createdAt: 1000,
    };
    const line2 = {
      ...line1,
      id: 'l2',
      targetTokenId: 'c',
      createdAt: 2000,
    };
    const lineOther = {
      ...line1,
      id: 'l3',
      ownerSessionId: 'u2',
      ownerName: 'Bob',
      attackerTokenId: 'x',
      targetTokenId: 'y',
      createdAt: 500000,
    };

    const up1 = upsertActiveTargetLine([], line1);
    assert.equal(up1.length, 1);
    const up2 = upsertActiveTargetLine(up1, line2);
    assert.equal(up2.length, 1);
    assert.equal(up2[0].id, 'l2');

    const up3 = upsertActiveTargetLine(up2, lineOther);
    assert.equal(up3.length, 2);

    assert.equal(removeActiveTargetLines(up3, { ownerSessionId: 'u1' }).length, 1);
    assert.equal(removeActiveTargetLines(up3, { tokenId: 'y' }).length, 1);
    assert.equal(pruneStaleTargetLines(up3, 600000, 200000).length, 1);
  });

  it('automatically applies sheet resistances (1/2) and immunities (0) during damage calculation', () => {
    assert.equal(applyMultiplierToValue(18, 'immune'), 0);
    assert.equal(formatDamageMultiplierTag('immune'), 'Imune · 0');

    const cleaned = sanitizeDamageDefenses({
      fogo: 'resistencia',
      veneno: 'imunidade',
      cortante: 'invalido' as unknown as 'resistencia',
    });
    assert.deepEqual(cleaned, { fogo: 'resistencia', veneno: 'imunidade' });
    assert.equal(getSheetDefenseForDamageType(cleaned, 'fogo'), 'resistencia');
    assert.equal(getSheetDefenseForDamageType(cleaned, 'veneno'), 'imunidade');
    assert.equal(getSheetDefenseForDamageType(cleaned, 'cortante'), null);

    // Non-stacking resistance & vulnerability cancellation (D&D 5e)
    assert.deepEqual(resolveEffectiveDamageMultiplier('normal', 'resistencia'), {
      effectiveMultiplier: 'resist',
      defenseApplied: 'resistencia',
    });
    assert.deepEqual(resolveEffectiveDamageMultiplier('resist', 'resistencia'), {
      effectiveMultiplier: 'resist',
      defenseApplied: 'resistencia',
    });
    assert.deepEqual(resolveEffectiveDamageMultiplier('vuln', 'resistencia'), {
      effectiveMultiplier: 'normal',
      defenseApplied: 'resistencia',
    });
    assert.deepEqual(resolveEffectiveDamageMultiplier('vuln', 'imunidade'), {
      effectiveMultiplier: 'immune',
      defenseApplied: 'imunidade',
    });

    // Multi-type attack against target with Fire Resistance and Poison Immunity
    const res = computeMultiDamageBreakdown(
      [
        { type: 'fogo', raw: '11' }, // floor(11/2) = 5
        { type: 'veneno', raw: '14' }, // immune -> 0
        { type: 'cortante', raw: '6' }, // normal -> 6
      ],
      cleaned
    );
    assert.equal(res.error, undefined);
    assert.equal(res.totalRaw, 31);
    assert.equal(res.totalFinal, 11);
    assert.equal(res.items[0].finalTotal, 5);
    assert.equal(res.items[0].defenseApplied, 'resistencia');
    assert.equal(res.items[1].finalTotal, 0);
    assert.equal(res.items[1].defenseApplied, 'imunidade');
    assert.equal(res.items[2].finalTotal, 6);
    assert.equal(res.items[2].defenseApplied, null);

    // Purely immune hit deals 0 totalFinal damage
    const immuneOnly = computeMultiDamageBreakdown(
      [{ type: 'veneno', raw: '20' }],
      cleaned
    );
    assert.equal(immuneOnly.totalRaw, 20);
    assert.equal(immuneOnly.totalFinal, 0);
  });

  it('resolves defenses from Note-linked tokens and gates blood overlay for Note token owners', () => {
    const defenses = resolveTargetDefenses(
      { resistenciasDano: { fogo: 'resistencia', veneno: 'imunidade' } },
      null
    );
    assert.deepEqual(defenses, { fogo: 'resistencia', veneno: 'imunidade' });

    // CharacterSheet defense overrides token defense if both exist for same key
    const merged = resolveTargetDefenses(
      { resistenciasDano: { fogo: 'resistencia', frio: 'imunidade' } },
      { resistenciasDano: { fogo: 'imunidade' } }
    );
    assert.deepEqual(merged, { fogo: 'imunidade', frio: 'imunidade' });

    const noteToken = {
      id: 'tok-note-1',
      nome: 'Aelar (Nota)',
      notaId: 'nota-1',
      notaOwnerSessionId: 'sess-p1',
    };
    const noteAlert = {
      targetTokenId: 'tok-note-1',
      targetName: 'Aelar (Nota)',
      totalDamage: 8,
    };

    // Owner player sees blood on their Note-linked token
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: noteAlert,
        targetToken: noteToken,
        targetSheet: null,
        viewerSessionId: 'sess-p1',
        viewerRole: 'jogador',
        onlinePlayerCount: 2,
      }),
      true
    );

    // GM does NOT see blood when another online player owns the Note-linked token
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: noteAlert,
        targetToken: noteToken,
        targetSheet: null,
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        onlinePlayerCount: 2,
      }),
      false
    );

    // Solo GM testing their own Note-linked token sees blood
    assert.equal(
      shouldShowBloodOverlayForViewer({
        alert: noteAlert,
        targetToken: noteToken,
        targetSheet: null,
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        onlinePlayerCount: 1,
      }),
      true
    );
  });
});

