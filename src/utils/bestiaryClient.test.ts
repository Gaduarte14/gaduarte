import test from 'node:test';
import assert from 'node:assert/strict';
import {
  __resetBestiaryClientCacheForTests,
  buildBestiaryMonogramDataUrl,
  buildDirectBestiaryTokenUrl,
  fetchBestiaryMonsterDetail,
  getNextBestiaryTokenFallbackUrl,
  isTrustedBestiaryTokenUrl,
  parseJsonResponseSafely,
  searchBestiaryMonsters,
} from './bestiaryClient';

function makeResponse(body: string, status = 200, contentType = 'application/json'): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': contentType },
  });
}

test('parseJsonResponseSafely rejeita HTML <!doctype html> retornado por hospedagem estática', async () => {
  const htmlRes = makeResponse('<!doctype html><html><body>SPA</body></html>', 200, 'text/html; charset=utf-8');
  assert.equal(await parseJsonResponseSafely(htmlRes), null);

  const disguisedHtml = makeResponse('<!doctype html><html></html>', 200, 'application/json');
  assert.equal(await parseJsonResponseSafely(disguisedHtml), null);

  const validJson = makeResponse(JSON.stringify({ ok: true }), 200, 'application/json');
  assert.deepEqual(await parseJsonResponseSafely(validJson), { ok: true });
});

test('searchBestiaryMonsters e fetchBestiaryMonsterDetail fazem fallback automático quando /api/bestiary retorna <!doctype html>', async () => {
  __resetBestiaryClientCacheForTests();

  const mockFetch: typeof fetch = async (input) => {
    const url = String(input);
    // Simula deploy estático online onde /api/* devolve index.html
    if (url.startsWith('/api/bestiary/')) {
      return makeResponse('<!doctype html><html><body>RollPortal SPA</body></html>', 200, 'text/html');
    }
    if (url.endsWith('/bestiary/index.json')) {
      return makeResponse(JSON.stringify({ MM: 'bestiary-mm.json', XMM: 'bestiary-xmm.json' }));
    }
    if (url.endsWith('/books.json')) {
      return makeResponse(
        JSON.stringify({
          book: [
            { id: 'MM', published: '2014-09-30' },
            { id: 'XMM', published: '2025-02-18' },
          ],
        })
      );
    }
    if (url.endsWith('/adventures.json')) {
      return makeResponse(JSON.stringify({ adventure: [] }));
    }
    if (url.endsWith('/bestiary/bestiary-mm.json')) {
      return makeResponse(
        JSON.stringify({
          monster: [
            {
              name: 'Goblin',
              source: 'MM',
              size: ['S'],
              type: 'humanoid',
              ac: [15],
              hp: { average: 7, formula: '2d6' },
              cr: '1/4',
              str: 8,
              dex: 14,
              con: 10,
              int: 10,
              wis: 8,
              cha: 8,
            },
            {
              name: 'Lich',
              source: 'MM',
              size: ['M'],
              type: 'undead',
              ac: [17],
              hp: { average: 135 },
              cr: '21',
              spellcasting: [{ name: 'Spellcasting', headerEntries: ['18th-level spellcaster'] }],
            },
          ],
        })
      );
    }
    if (url.endsWith('/bestiary/bestiary-xmm.json')) {
      return makeResponse(
        JSON.stringify({
          monster: [
            {
              name: 'Goblin Warrior',
              source: 'XMM',
              size: ['S'],
              type: 'fey',
              ac: [15],
              hp: { average: 10 },
              cr: '1/4',
            },
          ],
        })
      );
    }
    return makeResponse('Not Found', 404, 'text/plain');
  };

  // 1. Pesquisa em 5e (2014) deve cair pro fallback direto sem erro de JSON!
  const res5e = await searchBestiaryMonsters({ edition: '5e' }, { fetchImpl: mockFetch });
  assert.equal(res5e.edition, '5e');
  assert.equal(res5e.countsByEdition['5e'], 2);
  assert.equal(res5e.countsByEdition['5.5e'], 1);
  assert.equal(res5e.items.length, 2);
  assert.ok(res5e.items[0].tokenUrl.startsWith('https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/'));

  // 2. Filtro 5.5e (2024) e busca por texto
  const res55e = await searchBestiaryMonsters({ edition: '5.5e', q: 'goblin' }, { fetchImpl: mockFetch });
  assert.equal(res55e.totalMatches, 1);
  assert.equal(res55e.items[0].name, 'Goblin Warrior');
  assert.equal(res55e.items[0].edition, '5.5e');

  // 3. Filtro apenas conjuradores
  const resSpells = await searchBestiaryMonsters({ edition: 'all', spells: true }, { fetchImpl: mockFetch });
  assert.equal(resSpells.totalMatches, 1);
  assert.equal(resSpells.items[0].name, 'Lich');

  // 4. Detalhes completos de um monstro em modo fallback direto
  const detail = await fetchBestiaryMonsterDetail('Goblin', 'MM', { fetchImpl: mockFetch });
  assert.equal(detail.name, 'Goblin');
  assert.equal(detail.edition, '5e');
  assert.equal(detail.tokenProxyUrl, buildDirectBestiaryTokenUrl('MM', 'Goblin', 'webp', 0));
});

test('isTrustedBestiaryTokenUrl e cadeia de fallback de tokens funcionam online e offline', () => {
  const proxyUrl = '/api/bestiary/token?source=MM&name=Goblin';
  const directWebp = buildDirectBestiaryTokenUrl('MM', 'Goblin', 'webp', 0);
  const directPng = buildDirectBestiaryTokenUrl('MM', 'Goblin', 'png', 0);
  const cdnWebp = buildDirectBestiaryTokenUrl('MM', 'Goblin', 'webp', 1);
  const cdnPng = buildDirectBestiaryTokenUrl('MM', 'Goblin', 'png', 1);

  assert.equal(isTrustedBestiaryTokenUrl(proxyUrl), true);
  assert.equal(isTrustedBestiaryTokenUrl(directWebp), true);
  assert.equal(isTrustedBestiaryTokenUrl(cdnWebp), true);
  assert.equal(isTrustedBestiaryTokenUrl(buildBestiaryMonogramDataUrl('Goblin')), true);
  assert.equal(isTrustedBestiaryTokenUrl('https://evil.example.com/x.png'), false);

  // Cadeia completa: /api/bestiary/token -> raw .webp -> raw .png -> jsdelivr .webp -> jsdelivr .png -> monogram SVG -> null
  const step1 = getNextBestiaryTokenFallbackUrl(proxyUrl, 'Goblin');
  assert.equal(step1, directWebp);
  const step2 = getNextBestiaryTokenFallbackUrl(step1!, 'Goblin');
  assert.equal(step2, directPng);
  const step3 = getNextBestiaryTokenFallbackUrl(step2!, 'Goblin');
  assert.equal(step3, cdnWebp);
  const step4 = getNextBestiaryTokenFallbackUrl(step3!, 'Goblin');
  assert.equal(step4, cdnPng);
  const step5 = getNextBestiaryTokenFallbackUrl(step4!, 'Goblin');
  assert.ok(step5?.startsWith('data:image/svg+xml;utf8,'));
  const step6 = getNextBestiaryTokenFallbackUrl(step5!, 'Goblin');
  assert.equal(step6, null);
});
