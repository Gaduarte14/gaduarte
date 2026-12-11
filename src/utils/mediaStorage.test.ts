import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_CAMPAIGN_STATE } from '../data/initialCampaign.ts';
import {
  collectCampaignMediaIds,
  computeMediaHashId,
  dehydrateCampaignMedia,
  hydrateCampaignMedia,
  isMediaRef,
  MEDIA_REF_PREFIX,
} from './mediaStorage.ts';

test('dehydrateCampaignMedia extracts heavy base64 maps and deduplicates token images into compact media:// refs', () => {
  const fakeBigMap = `data:image/jpeg;base64,${'A'.repeat(45_000)}`;
  const fakeBigToken = `data:image/webp;base64,${'B'.repeat(35_000)}`;

  const stateWithUploads = {
    ...INITIAL_CAMPAIGN_STATE,
    cenas: [
      {
        ...INITIAL_CAMPAIGN_STATE.cenas[0],
        fundoUrl: fakeBigMap,
        tokens: [
          {
            ...INITIAL_CAMPAIGN_STATE.cenas[0].tokens[0],
            id: 'tok-custom-1',
            imagemUrl: fakeBigToken,
          },
          {
            ...INITIAL_CAMPAIGN_STATE.cenas[0].tokens[0],
            id: 'tok-custom-2',
            imagemUrl: fakeBigToken,
          },
        ],
      },
    ],
    assets: [
      {
        ...INITIAL_CAMPAIGN_STATE.assets[0],
        id: 'asset-custom-1',
        dataUrl: fakeBigToken,
      },
    ],
  };

  const { compactCampaign, extractedMedia } = dehydrateCampaignMedia(stateWithUploads);

  // Heavy images are replaced by media:// refs
  assert.ok(isMediaRef(compactCampaign.cenas[0].fundoUrl));
  assert.ok(isMediaRef(compactCampaign.cenas[0].tokens[0].imagemUrl));
  assert.equal(
    compactCampaign.cenas[0].tokens[0].imagemUrl,
    compactCampaign.cenas[0].tokens[1].imagemUrl,
    'Duplicate token images must share the same media ref'
  );
  assert.equal(
    compactCampaign.assets[0].dataUrl,
    compactCampaign.cenas[0].tokens[0].imagemUrl,
    'Asset and spawned token must share the same media ref'
  );

  // Only 2 unique media docs extracted (1 map + 1 token)
  assert.equal(Object.keys(extractedMedia).length, 2);

  // Compact campaign JSON is drastically smaller than the original
  assert.ok(
    JSON.stringify(compactCampaign).length < JSON.stringify(stateWithUploads).length / 2
  );

  // collectCampaignMediaIds finds both refs
  const ids = collectCampaignMediaIds(compactCampaign);
  assert.equal(ids.length, 2);

  // Hydrating with cache restores exact original DataURLs
  const cache = new Map<string, string>(Object.entries(extractedMedia));
  const { hydrated, resolvedCount, missingIds } = hydrateCampaignMedia(
    compactCampaign,
    cache
  );
  assert.equal(missingIds.length, 0);
  assert.ok(resolvedCount >= 4);
  assert.equal(hydrated.cenas[0].fundoUrl, fakeBigMap);
  assert.equal(hydrated.cenas[0].tokens[0].imagemUrl, fakeBigToken);
  assert.equal(hydrated.assets[0].dataUrl, fakeBigToken);
});

test('hydrateCampaignMedia reports missing media IDs when cache is empty and leaves ref intact', () => {
  const id = computeMediaHashId(`data:image/png;base64,${'C'.repeat(40_000)}`);
  const ref = `${MEDIA_REF_PREFIX}${id}`;
  const state = {
    ...INITIAL_CAMPAIGN_STATE,
    cenas: [
      {
        ...INITIAL_CAMPAIGN_STATE.cenas[0],
        fundoUrl: ref,
      },
    ],
  };

  const { hydrated, missingIds } = hydrateCampaignMedia(state, new Map());
  assert.deepEqual(missingIds, [id]);
  assert.equal(hydrated.cenas[0].fundoUrl, ref);
});
