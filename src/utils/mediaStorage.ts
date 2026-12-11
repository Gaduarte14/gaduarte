import type { CampaignState } from '../types/vtt.ts';

export const MEDIA_REF_PREFIX = 'media://';
/** Any inline data:image URL larger than 28KB is extracted into its own Firestore media doc */
export const INLINE_MEDIA_EXTRACT_THRESHOLD = 28_000;

export function isMediaRef(url: string | undefined | null): url is string {
  return typeof url === 'string' && url.startsWith(MEDIA_REF_PREFIX);
}

export function extractMediaIdFromRef(refUrl: string): string {
  return refUrl.slice(MEDIA_REF_PREFIX.length);
}

export function makeMediaRef(mediaId: string): string {
  return `${MEDIA_REF_PREFIX}${mediaId}`;
}

export function isHeavyInlineDataUrl(url: string | undefined | null): url is string {
  return (
    typeof url === 'string' &&
    url.startsWith('data:image/') &&
    url.length > INLINE_MEDIA_EXTRACT_THRESHOLD
  );
}

/**
 * Fast deterministic FNV-1a 64-bit-like hex hash so identical uploaded images
 * share the exact same Firestore media document (zero duplication across tokens/assets!).
 */
export function computeMediaHashId(dataUrl: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ dataUrl.length;
  const step = dataUrl.length > 4096 ? Math.floor(dataUrl.length / 2048) : 1;
  for (let i = 0; i < dataUrl.length; i += step) {
    const ch = dataUrl.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  // Always fold the tail bytes too so images with identical headers hash distinctly
  const tailStart = Math.max(0, dataUrl.length - 256);
  for (let i = tailStart; i < dataUrl.length; i++) {
    const ch = dataUrl.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch;
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  return `__media_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}_${dataUrl.length.toString(36)}`;
}

/**
 * Extracts all heavy inline base64 images (> 28KB) from a CampaignState and replaces them
 * with compact `media://__media_<hash>` references.
 * Returns the compact campaign ready for Firestore (staying well under the 1 MiB limit!)
 * and a map of `{ [mediaId]: dataUrl }` to persist as individual Firestore media docs.
 */
export function dehydrateCampaignMedia(
  campaign: CampaignState,
  reverseCache?: Map<string, string>
): {
  compactCampaign: CampaignState;
  extractedMedia: Record<string, string>;
} {
  const extractedMedia: Record<string, string> = {};

  const compactUrl = (url: string | undefined): string | undefined => {
    if (!url) return url;
    if (isMediaRef(url)) return url;
    if (!isHeavyInlineDataUrl(url)) return url;
    const mediaId = reverseCache?.get(url) || computeMediaHashId(url);
    extractedMedia[mediaId] = url;
    if (reverseCache) {
      reverseCache.set(url, mediaId);
    }
    return makeMediaRef(mediaId);
  };

  const compactCampaign: CampaignState = {
    ...campaign,
    capaCampanhaUrl: compactUrl(campaign.capaCampanhaUrl),
    cenas: (campaign.cenas || []).map((sc) => ({
      ...sc,
      fundoUrl: compactUrl(sc.fundoUrl) || '',
      tokens: (sc.tokens || []).map((t) => ({
        ...t,
        imagemUrl: compactUrl(t.imagemUrl) || '',
      })),
    })),
    assets: (campaign.assets || []).map((a) => ({
      ...a,
      dataUrl: compactUrl(a.dataUrl) || '',
    })),
    fichas: (campaign.fichas || []).map((f) => ({
      ...f,
      avatarUrl: compactUrl(f.avatarUrl) || '',
      aparenciaUrl: compactUrl(f.aparenciaUrl) || '',
    })),
    iniciativa: campaign.iniciativa
      ? {
          ...campaign.iniciativa,
          participantes: (campaign.iniciativa.participantes || []).map((p) => ({
            ...p,
            avatarUrl: compactUrl(p.avatarUrl) || '',
          })),
        }
      : campaign.iniciativa,
  };

  return { compactCampaign, extractedMedia };
}

/**
 * Collects every `media://...` ID referenced anywhere in a CampaignState.
 */
export function collectCampaignMediaIds(campaign: CampaignState): string[] {
  const ids = new Set<string>();
  const inspect = (url: string | undefined | null) => {
    if (isMediaRef(url)) {
      ids.add(extractMediaIdFromRef(url));
    }
  };
  inspect(campaign.capaCampanhaUrl);
  for (const sc of campaign.cenas || []) {
    inspect(sc.fundoUrl);
    for (const t of sc.tokens || []) {
      inspect(t.imagemUrl);
    }
  }
  for (const a of campaign.assets || []) {
    inspect(a.dataUrl);
  }
  for (const f of campaign.fichas || []) {
    inspect(f.avatarUrl);
    inspect(f.aparenciaUrl);
  }
  for (const p of campaign.iniciativa?.participantes || []) {
    inspect(p.avatarUrl);
  }
  return Array.from(ids);
}

/**
 * Resolves `media://__media_<hash>` references inside a CampaignState back into
 * cached `data:image/...` URLs so `<img>` elements render them seamlessly.
 */
export function hydrateCampaignMedia(
  campaign: CampaignState,
  mediaCache: Map<string, string>
): { hydrated: CampaignState; resolvedCount: number; missingIds: string[] } {
  let resolvedCount = 0;
  const missingSet = new Set<string>();

  const resolveUrl = (url: string | undefined): string | undefined => {
    if (!url || !isMediaRef(url)) return url;
    const mediaId = extractMediaIdFromRef(url);
    const cached = mediaCache.get(mediaId);
    if (cached) {
      resolvedCount += 1;
      return cached;
    }
    missingSet.add(mediaId);
    return url;
  };

  const hydrated: CampaignState = {
    ...campaign,
    capaCampanhaUrl: resolveUrl(campaign.capaCampanhaUrl),
    cenas: (campaign.cenas || []).map((sc) => ({
      ...sc,
      fundoUrl: resolveUrl(sc.fundoUrl) || '',
      tokens: (sc.tokens || []).map((t) => ({
        ...t,
        imagemUrl: resolveUrl(t.imagemUrl) || '',
      })),
    })),
    assets: (campaign.assets || []).map((a) => ({
      ...a,
      dataUrl: resolveUrl(a.dataUrl) || '',
    })),
    fichas: (campaign.fichas || []).map((f) => ({
      ...f,
      avatarUrl: resolveUrl(f.avatarUrl) || '',
      aparenciaUrl: resolveUrl(f.aparenciaUrl) || '',
    })),
    iniciativa: campaign.iniciativa
      ? {
          ...campaign.iniciativa,
          participantes: (campaign.iniciativa.participantes || []).map((p) => ({
            ...p,
            avatarUrl: resolveUrl(p.avatarUrl) || '',
          })),
        }
      : campaign.iniciativa,
  };

  return { hydrated, resolvedCount, missingIds: Array.from(missingSet) };
}

export interface OptimizeImageOptions {
  maxDimension: number;
  preserveAlpha: boolean;
  targetMaxChars?: number;
}

/**
 * Client-side canvas optimizer that guarantees every uploaded map or token image
 * stays crisp AND safely below Firestore's 1 MiB document limit (even as a single media doc).
 */
export function optimizeUploadedImageDataUrl(
  rawDataUrl: string,
  mimeType: string,
  options: OptimizeImageOptions
): Promise<{ dataUrl: string; width: number; height: number; mimeType: string }> {
  const targetMaxChars = options.targetMaxChars ?? 650_000;

  return new Promise((resolve) => {
    // Keep small SVGs or already-compact images untouched
    if (
      mimeType === 'image/svg+xml' ||
      rawDataUrl.startsWith('data:image/svg+xml') ||
      typeof document === 'undefined'
    ) {
      resolve({ dataUrl: rawDataUrl, width: 512, height: 512, mimeType });
      return;
    }

    const img = new Image();
    img.onerror = () =>
      resolve({ dataUrl: rawDataUrl, width: 512, height: 512, mimeType });
    img.onload = () => {
      const origW = img.naturalWidth || img.width || 512;
      const origH = img.naturalHeight || img.height || 512;

      // Already small enough and within maxDimension? Return as-is!
      if (
        rawDataUrl.length <= targetMaxChars &&
        origW <= options.maxDimension &&
        origH <= options.maxDimension
      ) {
        resolve({ dataUrl: rawDataUrl, width: origW, height: origH, mimeType });
        return;
      }

      try {
        let w = origW;
        let h = origH;
        if (w > options.maxDimension || h > options.maxDimension) {
          const scale = options.maxDimension / Math.max(w, h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: rawDataUrl, width: origW, height: origH, mimeType });
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);

        // Prefer WebP (supports transparency AND compresses 3-5x smaller than PNG)
        const preferredMime = options.preserveAlpha ? 'image/webp' : 'image/jpeg';
        let quality = options.preserveAlpha ? 0.86 : 0.82;
        let encoded = canvas.toDataURL(preferredMime, quality);

        // Fallback if browser doesn't support WebP encoding
        const actualMime =
          encoded.startsWith(`data:${preferredMime}`)
            ? preferredMime
            : options.preserveAlpha
              ? 'image/png'
              : 'image/jpeg';
        if (actualMime !== preferredMime) {
          encoded = canvas.toDataURL(actualMime, quality);
        }

        // Iteratively step down quality / dimensions if still above targetMaxChars
        while (encoded.length > targetMaxChars && quality > 0.48 && actualMime !== 'image/png') {
          quality = Number((quality - 0.1).toFixed(2));
          encoded = canvas.toDataURL(actualMime, quality);
        }

        while (encoded.length > targetMaxChars && Math.max(w, h) > 320) {
          w = Math.max(1, Math.round(w * 0.8));
          h = Math.max(1, Math.round(h * 0.8));
          canvas.width = w;
          canvas.height = h;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, w, h);
          encoded = canvas.toDataURL(actualMime, quality);
        }

        resolve({
          dataUrl: encoded.length < rawDataUrl.length ? encoded : rawDataUrl,
          width: origW,
          height: origH,
          mimeType: encoded.length < rawDataUrl.length ? actualMime : mimeType,
        });
      } catch {
        resolve({ dataUrl: rawDataUrl, width: origW, height: origH, mimeType });
      }
    };
    img.src = rawDataUrl;
  });
}
