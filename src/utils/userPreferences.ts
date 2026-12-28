import type { FpsMode } from '../components/TacticalMapCanvas.tsx';

export type UiScaleOption = '90' | '100' | '110';
export type TextSizeOption = 'compacto' | 'normal' | 'grande';
export type AnimationIntensityOption = 'normal' | 'reduzida';
export type PerformanceProfileOption = 'economico' | 'equilibrado' | 'alta';

export interface RollPortalUserPreferences {
  appearance: {
    uiScale: UiScaleOption;
    textSize: TextSizeOption;
    animationIntensity: AnimationIntensityOption;
  };
  audio: {
    masterVolume: number; // 0 - 100
    musicVolume: number; // 0 - 100
    muted: boolean;
  };
  performance: {
    profile: PerformanceProfileOption;
    fpsLimit: FpsMode;
  };
  tabletop: {
    startPlayersPanelOpen: boolean;
    startTopBarCollapsed: boolean;
  };
  accessibility: {
    reducedMotion: boolean;
    highContrast: boolean;
    strongFocus: boolean;
  };
}

export const USER_PREFERENCES_STORAGE_KEY = 'rollportal_user_preferences_v1';

export const DEFAULT_USER_PREFERENCES: RollPortalUserPreferences = {
  appearance: {
    uiScale: '100',
    textSize: 'normal',
    animationIntensity: 'normal',
  },
  audio: {
    masterVolume: 100,
    musicVolume: 100,
    muted: false,
  },
  performance: {
    profile: 'equilibrado',
    fpsLimit: '120',
  },
  tabletop: {
    startPlayersPanelOpen: true,
    startTopBarCollapsed: false,
  },
  accessibility: {
    reducedMotion: false,
    highContrast: false,
    strongFocus: false,
  },
};

function clampPercent(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val) || !Number.isFinite(val)) {
    return fallback;
  }
  return Math.max(0, Math.min(100, Math.round(val)));
}

export function sanitizeUserPreferences(raw: unknown): RollPortalUserPreferences {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const appearance = (
    input.appearance && typeof input.appearance === 'object' ? input.appearance : {}
  ) as Record<string, unknown>;
  const audio = (
    input.audio && typeof input.audio === 'object' ? input.audio : {}
  ) as Record<string, unknown>;
  const performance = (
    input.performance && typeof input.performance === 'object' ? input.performance : {}
  ) as Record<string, unknown>;
  const tabletop = (
    input.tabletop && typeof input.tabletop === 'object' ? input.tabletop : {}
  ) as Record<string, unknown>;
  const accessibility = (
    input.accessibility && typeof input.accessibility === 'object' ? input.accessibility : {}
  ) as Record<string, unknown>;

  const uiScale: UiScaleOption =
    appearance.uiScale === '90' || appearance.uiScale === '100' || appearance.uiScale === '110'
      ? appearance.uiScale
      : DEFAULT_USER_PREFERENCES.appearance.uiScale;

  const textSize: TextSizeOption =
    appearance.textSize === 'compacto' ||
    appearance.textSize === 'normal' ||
    appearance.textSize === 'grande'
      ? appearance.textSize
      : DEFAULT_USER_PREFERENCES.appearance.textSize;

  const animationIntensity: AnimationIntensityOption =
    appearance.animationIntensity === 'normal' || appearance.animationIntensity === 'reduzida'
      ? appearance.animationIntensity
      : DEFAULT_USER_PREFERENCES.appearance.animationIntensity;

  const profile: PerformanceProfileOption =
    performance.profile === 'economico' ||
    performance.profile === 'equilibrado' ||
    performance.profile === 'alta'
      ? performance.profile
      : DEFAULT_USER_PREFERENCES.performance.profile;

  const fpsLimit: FpsMode =
    performance.fpsLimit === '60' ||
    performance.fpsLimit === '120' ||
    performance.fpsLimit === '240' ||
    performance.fpsLimit === 'unlimited'
      ? performance.fpsLimit
      : resolvePerformanceFpsMode(profile);

  return {
    appearance: {
      uiScale,
      textSize,
      animationIntensity,
    },
    audio: {
      masterVolume: clampPercent(audio.masterVolume, DEFAULT_USER_PREFERENCES.audio.masterVolume),
      musicVolume: clampPercent(audio.musicVolume, DEFAULT_USER_PREFERENCES.audio.musicVolume),
      muted: typeof audio.muted === 'boolean' ? audio.muted : DEFAULT_USER_PREFERENCES.audio.muted,
    },
    performance: {
      profile,
      fpsLimit,
    },
    tabletop: {
      startPlayersPanelOpen:
        typeof tabletop.startPlayersPanelOpen === 'boolean'
          ? tabletop.startPlayersPanelOpen
          : DEFAULT_USER_PREFERENCES.tabletop.startPlayersPanelOpen,
      startTopBarCollapsed:
        typeof tabletop.startTopBarCollapsed === 'boolean'
          ? tabletop.startTopBarCollapsed
          : DEFAULT_USER_PREFERENCES.tabletop.startTopBarCollapsed,
    },
    accessibility: {
      reducedMotion:
        typeof accessibility.reducedMotion === 'boolean'
          ? accessibility.reducedMotion
          : DEFAULT_USER_PREFERENCES.accessibility.reducedMotion,
      highContrast:
        typeof accessibility.highContrast === 'boolean'
          ? accessibility.highContrast
          : DEFAULT_USER_PREFERENCES.accessibility.highContrast,
      strongFocus:
        typeof accessibility.strongFocus === 'boolean'
          ? accessibility.strongFocus
          : DEFAULT_USER_PREFERENCES.accessibility.strongFocus,
    },
  };
}

/**
 * Computes the effective YouTube player volume (0..100) for a given track,
 * combining the GM's track volume with the local user's personal audio preferences.
 */
export function computeEffectiveTrackVolume(
  trackVolume: number,
  audioPrefs: RollPortalUserPreferences['audio']
): number {
  if (audioPrefs.muted) return 0;
  const safeTrack = clampPercent(trackVolume, 50);
  const safeMaster = clampPercent(audioPrefs.masterVolume, 100);
  const safeMusic = clampPercent(audioPrefs.musicVolume, 100);
  return Math.max(
    0,
    Math.min(100, Math.round((safeTrack * safeMaster * safeMusic) / 10000))
  );
}

/**
 * Maps local performance profile to the tactical canvas FPS limit.
 */
export function resolvePerformanceFpsMode(profile: PerformanceProfileOption): FpsMode {
  if (profile === 'economico') return '60';
  if (profile === 'equilibrado') return '120';
  return 'unlimited';
}

export function resolveEffectiveFpsMode(
  perf?: Partial<RollPortalUserPreferences['performance']> | null
): FpsMode {
  if (
    perf?.fpsLimit === '60' ||
    perf?.fpsLimit === '120' ||
    perf?.fpsLimit === '240' ||
    perf?.fpsLimit === 'unlimited'
  ) {
    return perf.fpsLimit;
  }
  return resolvePerformanceFpsMode(perf?.profile || DEFAULT_USER_PREFERENCES.performance.profile);
}

export interface CampaignRoomSummary {
  id: string;
  nome: string;
  codigo: string;
  imagemMesaUrl: string;
  papel: 'mestre' | 'jogador';
  criadoEm: number;
  ultimoAcessoEm?: number;
}

/**
 * Selects the genuinely most recently accessed campaign for the Home hero card.
 * Never fabricates a campaign when the list is empty.
 */
export function selectFeaturedCampaign<T extends CampaignRoomSummary>(rooms: T[]): T | null {
  if (!Array.isArray(rooms) || rooms.length === 0) {
    return null;
  }
  const sorted = [...rooms].sort((a, b) => {
    const aTime = typeof a.ultimoAcessoEm === 'number' ? a.ultimoAcessoEm : 0;
    const bTime = typeof b.ultimoAcessoEm === 'number' ? b.ultimoAcessoEm : 0;
    if (bTime !== aTime) return bTime - aTime;
    return (b.criadoEm || 0) - (a.criadoEm || 0);
  });
  return sorted[0] ?? null;
}

const ALLOWED_COVER_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
export const MAX_COVER_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

export function validateCoverImageFile(file: {
  type: string;
  size: number;
  name?: string;
}): { ok: boolean; error?: string } {
  if (!ALLOWED_COVER_MIME_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Formato não suportado. Envie uma imagem PNG, JPEG ou WebP.',
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      error: 'O arquivo selecionado está vazio.',
    };
  }
  if (file.size > MAX_COVER_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'A imagem excede o limite de 8 MB. Escolha um arquivo menor.',
    };
  }
  return { ok: true };
}

/**
 * Extracts a clean display first name from real user account metadata.
 */
export function extractFirstName(
  displayName?: string | null,
  email?: string | null
): string {
  const trimmedName = (displayName || '').trim();
  if (trimmedName.length > 0) {
    const first = trimmedName.split(/\s+/)[0];
    if (first) return first;
  }
  const trimmedEmail = (email || '').trim();
  if (trimmedEmail.includes('@')) {
    const prefix = trimmedEmail.split('@')[0]?.trim();
    if (prefix) return prefix;
  }
  return 'Aventureiro';
}

export function loadLocalUserPreferences(): RollPortalUserPreferences {
  try {
    const raw = localStorage.getItem(USER_PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_USER_PREFERENCES;
    return sanitizeUserPreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_USER_PREFERENCES;
  }
}

export function saveLocalUserPreferences(prefs: RollPortalUserPreferences): void {
  try {
    localStorage.setItem(USER_PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function applyUserPreferencesToDocument(prefs: RollPortalUserPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-ui-scale', prefs.appearance.uiScale);
  root.setAttribute('data-text-size', prefs.appearance.textSize);
  root.setAttribute('data-perf', prefs.performance.profile);

  const shouldReduceMotion =
    prefs.accessibility.reducedMotion || prefs.appearance.animationIntensity === 'reduzida';
  if (shouldReduceMotion) {
    root.setAttribute('data-reduced-motion', 'true');
  } else {
    root.removeAttribute('data-reduced-motion');
  }

  if (prefs.accessibility.highContrast) {
    root.setAttribute('data-high-contrast', 'true');
  } else {
    root.removeAttribute('data-high-contrast');
  }

  if (prefs.accessibility.strongFocus) {
    root.setAttribute('data-strong-focus', 'true');
  } else {
    root.removeAttribute('data-strong-focus');
  }
}
