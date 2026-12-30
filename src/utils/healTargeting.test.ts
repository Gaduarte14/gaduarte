import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTargetedHeal,
  computeTargetLineMotionFrame,
  evaluateHealInput,
  pruneStaleHealLines,
  removeActiveHealLines,
  resolveInitialHealerAndTarget,
  shouldRenderHealTravelLine,
  shouldShowHealOverlayForViewer,
  upsertActiveHealLine,
} from './healTargeting.ts';

describe('healTargeting & target line motion', () => {
  it('computes repeating travel -> hold -> fade -> pause animation frames', () => {
    const start = computeTargetLineMotionFrame(0, 4000);
    const mid = computeTargetLineMotionFrame(900, 4000);
    const hold = computeTargetLineMotionFrame(2000, 4000);
    const fade = computeTargetLineMotionFrame(2440, 4000);
    const pause = computeTargetLineMotionFrame(3200, 4000);
    const nextCycle = computeTargetLineMotionFrame(4900, 4000);

    assert.equal(start.phase, 'travel');
    assert.equal(start.travelProgress, 0);
    assert.equal(start.opacity, 1);

    assert.equal(mid.phase, 'travel');
    assert.ok(mid.travelProgress > 0.4 && mid.travelProgress < 0.99);
    assert.ok(mid.marchPx > start.marchPx);

    assert.equal(hold.phase, 'hold');
    assert.equal(hold.travelProgress, 1);
    assert.equal(hold.opacity, 1);
    assert.equal(hold.ringPulse, 1);

    assert.equal(fade.phase, 'fade');
    assert.ok(fade.opacity > 0 && fade.opacity < 1);

    assert.equal(pause.phase, 'pause');
    assert.equal(pause.opacity, 0);

    // Next cycle matches exact travelProgress at same phase offset
    assert.equal(nextCycle.phase, 'travel');
    assert.ok(Math.abs(nextCycle.travelProgress - mid.travelProgress) < 1e-6);
  });

  it('evaluates plain heal values and Rollem dice expressions', () => {
    const fixed = evaluateHealInput('14');
    assert.equal(fixed.error, undefined);
    assert.equal(fixed.item?.rawTotal, 14);
    assert.equal(fixed.item?.formula, '14');

    const dice = evaluateHealInput('2d8+4');
    assert.equal(dice.error, undefined);
    assert.ok(dice.item);
    assert.ok(dice.item.rawTotal >= 6 && dice.item.rawTotal <= 20);

    assert.ok(evaluateHealInput('').error);
    assert.ok(evaluateHealInput('2#1d8').error);
    assert.ok(evaluateHealInput('nao_existe').error);
  });

  it('applies healing using existing applyEffect rules (caps at pvMax, keeps pvTemp intact, tracks overflow)', () => {
    const sheet = { id: 'f1', name: 'Elara', pv: 20, pvMax: 35, pvTemp: 5 };
    const r1 = applyTargetedHeal(sheet, '10');
    assert.equal(r1.error, undefined);
    assert.equal(r1.effectiveHealed, 10);
    assert.equal(sheet.pv, 30);
    assert.equal(sheet.pvTemp, 5);
    assert.equal(r1.report?.perdido, 0);

    // Overheal caps at pvMax=35 and records overflow in perdido
    const r2 = applyTargetedHeal(sheet, '12');
    assert.equal(r2.error, undefined);
    assert.equal(r2.effectiveHealed, 5);
    assert.equal(sheet.pv, 35);
    assert.equal(sheet.pvTemp, 5);
    assert.equal(r2.report?.perdido, 7);
  });

  it('renders traveling green cross line ONLY when healing another token, never on self-heal', () => {
    assert.equal(shouldRenderHealTravelLine('tok-cleric', 'tok-warrior'), true);
    assert.equal(shouldRenderHealTravelLine('tok-cleric', 'tok-cleric'), false);
    assert.equal(shouldRenderHealTravelLine(null, 'tok-cleric'), false);
    assert.equal(shouldRenderHealTravelLine('tok-cleric', null), false);
  });

  it('resolves initial healer and target for self-heal vs ally-heal on R press', () => {
    const tokens = [
      { id: 'tok-cleric', fichaId: 'ficha-cleric' },
      { id: 'tok-ally', fichaId: 'ficha-ally' },
    ];

    // Selecting own token -> self-heal (no travel line, aura around own token)
    assert.deepEqual(
      resolveInitialHealerAndTarget(tokens, 'tok-cleric', null, 'ficha-cleric'),
      { healerTokenId: 'tok-cleric', targetTokenId: 'tok-cleric' }
    );

    // Selecting ally token -> ally-heal (travel line from hero -> ally + aura around ally)
    assert.deepEqual(
      resolveInitialHealerAndTarget(tokens, 'tok-ally', null, 'ficha-cleric'),
      { healerTokenId: 'tok-cleric', targetTokenId: 'tok-ally' }
    );
  });

  it('gates full-screen green crosses overlay strictly to the healed token owner', () => {
    const alert = {
      targetTokenId: 'tok-ally',
      targetFichaId: 'ficha-ally',
      targetName: 'Thorin',
      healedAmount: 11,
      rawHeal: 11,
    };
    const token = { id: 'tok-ally', fichaId: 'ficha-ally', nome: 'Thorin' };
    const sheet = {
      id: 'ficha-ally',
      nomePersonagem: 'Thorin',
      ocupadoPorSessionId: 'sess-ally',
    };

    // Healed player sees the crosses overlay
    assert.equal(
      shouldShowHealOverlayForViewer({
        alert,
        targetToken: token,
        targetSheet: sheet,
        viewerSessionId: 'sess-ally',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-ally',
        onlinePlayerCount: 2,
      }),
      true
    );

    // Healer / GM / other players MUST NOT see the full-screen crosses when another player owns the healed token
    assert.equal(
      shouldShowHealOverlayForViewer({
        alert,
        targetToken: token,
        targetSheet: sheet,
        viewerSessionId: 'sess-gm',
        viewerRole: 'mestre',
        activePlayingSheetId: 'ficha-elara',
        onlinePlayerCount: 2,
      }),
      false
    );
    assert.equal(
      shouldShowHealOverlayForViewer({
        alert,
        targetToken: token,
        targetSheet: sheet,
        viewerSessionId: 'sess-cleric',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-cleric',
        onlinePlayerCount: 2,
      }),
      false
    );

    // Zero heal never shows overlay
    assert.equal(
      shouldShowHealOverlayForViewer({
        alert: { ...alert, healedAmount: 0, rawHeal: 0 },
        targetToken: token,
        targetSheet: sheet,
        viewerSessionId: 'sess-ally',
        viewerRole: 'jogador',
        activePlayingSheetId: 'ficha-ally',
        onlinePlayerCount: 2,
      }),
      false
    );
  });

  it('upserts, removes, and prunes active heal lines cleanly', () => {
    const h1 = {
      id: 'h1',
      sceneId: 's1',
      healerTokenId: 'tok-a',
      targetTokenId: 'tok-b',
      ownerSessionId: 'u1',
      ownerName: 'Clérigo',
      createdAt: 1000,
    };
    const h2 = {
      ...h1,
      id: 'h2',
      targetTokenId: 'tok-a',
      createdAt: 2000,
    };
    const hOther = {
      ...h1,
      id: 'h3',
      ownerSessionId: 'u2',
      healerTokenId: 'tok-c',
      targetTokenId: 'tok-d',
      createdAt: 500000,
    };

    const list1 = upsertActiveHealLine([], h1);
    assert.equal(list1.length, 1);
    const list2 = upsertActiveHealLine(list1, h2);
    assert.equal(list2.length, 1);
    assert.equal(list2[0].id, 'h2');

    const list3 = upsertActiveHealLine(list2, hOther);
    assert.equal(list3.length, 2);
    assert.equal(removeActiveHealLines(list3, { ownerSessionId: 'u1' }).length, 1);
    assert.equal(removeActiveHealLines(list3, { tokenId: 'tok-d' }).length, 1);
    assert.equal(pruneStaleHealLines(list3, 600000, 200000).length, 1);
  });
});
