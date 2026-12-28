import React, { useState } from 'react';
import {
  Accessibility,
  Cpu,
  Gauge,
  Info,
  Keyboard,
  LogOut,
  Map,
  Palette,
  RotateCcw,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FirebaseUser } from '../firebase.ts';
import {
  DEFAULT_USER_PREFERENCES,
  resolveEffectiveFpsMode,
  resolvePerformanceFpsMode,
  type AnimationIntensityOption,
  type PerformanceProfileOption,
  type RollPortalUserPreferences,
  type TextSizeOption,
  type UiScaleOption,
} from '../utils/userPreferences.ts';
import type { FpsMode } from './TacticalMapCanvas.tsx';
import { RollPortalBrandMark } from './RollPortalBrandMark.tsx';

export type SettingsCategory =
  | 'conta'
  | 'aparencia'
  | 'audio'
  | 'desempenho'
  | 'mesa'
  | 'atalhos'
  | 'acessibilidade'
  | 'sobre';

interface DashboardSettingsViewProps {
  initialCategory?: SettingsCategory;
  firebaseUser?: FirebaseUser | null;
  preferences: RollPortalUserPreferences;
  onUpdatePreferences: (next: RollPortalUserPreferences) => void;
  onGoogleLogout: () => void;
}

const SETTINGS_CATEGORIES: Array<{
  id: SettingsCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'conta', label: 'Conta', icon: User },
  { id: 'aparencia', label: 'Aparência', icon: Palette },
  { id: 'audio', label: 'Áudio', icon: Volume2 },
  { id: 'desempenho', label: 'Desempenho', icon: Gauge },
  { id: 'mesa', label: 'Mesa virtual', icon: Map },
  { id: 'atalhos', label: 'Atalhos de teclado', icon: Keyboard },
  { id: 'acessibilidade', label: 'Acessibilidade', icon: Accessibility },
  { id: 'sobre', label: 'Sobre', icon: Info },
];

const SHORTCUTS_LIST: Array<{ keys: string; action: string; scope: string }> = [
  { keys: 'Roda do mouse', action: 'Aproximar ou afastar o zoom do mapa tático', scope: 'Todos' },
  { keys: 'Arrastar (Ferramenta Mão)', action: 'Mover a câmera sobre o mapa', scope: 'Todos' },
  { keys: 'Shift + Lápis de Parede', action: 'Traçar segmentos retos de parede ou porta', scope: 'Mestre' },
  { keys: 'Ctrl + Z', action: 'Desfazer último traço de parede na cena ativa', scope: 'Mestre' },
  { keys: 'Esc', action: 'Fechar janelas e modais ativos', scope: 'Todos' },
];

export const DashboardSettingsView: React.FC<DashboardSettingsViewProps> = ({
  initialCategory = 'conta',
  firebaseUser,
  preferences,
  onUpdatePreferences,
  onGoogleLogout,
}) => {
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>(initialCategory);

  const isAuthenticated = Boolean(firebaseUser);
  const userName = firebaseUser?.displayName || (isAuthenticated ? 'Aventureiro' : 'Visitante');
  const userEmail =
    firebaseUser?.email || (isAuthenticated ? 'Conta Google conectada' : 'Acesso local sem conta');
  const userPhoto = firebaseUser?.photoURL || '';
  const initials = userName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const updateAppearance = <K extends keyof RollPortalUserPreferences['appearance']>(
    key: K,
    value: RollPortalUserPreferences['appearance'][K]
  ) => {
    onUpdatePreferences({
      ...preferences,
      appearance: {
        ...preferences.appearance,
        [key]: value,
      },
    });
  };

  const updateAudio = <K extends keyof RollPortalUserPreferences['audio']>(
    key: K,
    value: RollPortalUserPreferences['audio'][K]
  ) => {
    onUpdatePreferences({
      ...preferences,
      audio: {
        ...preferences.audio,
        [key]: value,
      },
    });
  };

  const updatePerformanceProfile = (profile: PerformanceProfileOption) => {
    onUpdatePreferences({
      ...preferences,
      performance: {
        profile,
        fpsLimit: resolvePerformanceFpsMode(profile),
      },
    });
  };

  const updatePerformanceFpsLimit = (fpsLimit: FpsMode) => {
    onUpdatePreferences({
      ...preferences,
      performance: {
        ...preferences.performance,
        fpsLimit,
      },
    });
  };

  const updateTabletop = <K extends keyof RollPortalUserPreferences['tabletop']>(
    key: K,
    value: RollPortalUserPreferences['tabletop'][K]
  ) => {
    onUpdatePreferences({
      ...preferences,
      tabletop: {
        ...preferences.tabletop,
        [key]: value,
      },
    });
  };

  const updateAccessibility = <K extends keyof RollPortalUserPreferences['accessibility']>(
    key: K,
    value: RollPortalUserPreferences['accessibility'][K]
  ) => {
    onUpdatePreferences({
      ...preferences,
      accessibility: {
        ...preferences.accessibility,
        [key]: value,
      },
    });
  };

  return (
    <div data-testid="dashboard-settings-view" className="w-full max-w-5xl mx-auto">
      <header className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.02em] text-[var(--rp-text)]">
          Configurações
        </h1>
        <p className="mt-1 text-sm text-[var(--rp-text-muted)]">
          Ajuste suas preferências pessoais de conta, interface, áudio, desempenho e acessibilidade.
        </p>
      </header>

      {/* Seletor de categoria no mobile */}
      <div className="md:hidden mb-4">
        <label htmlFor="rp-settings-category-select" className="sr-only">
          Categoria de configuração
        </label>
        <select
          id="rp-settings-category-select"
          value={activeCategory}
          onChange={(e) => setActiveCategory(e.target.value as SettingsCategory)}
          className="w-full rounded-md bg-[var(--rp-surface)] border border-[var(--rp-border)] px-3.5 py-2.5 text-sm text-[var(--rp-text)] outline-none focus:border-[var(--rp-gold)]"
        >
          {SETTINGS_CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.label}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 items-start">
        {/* Sub-navegação lateral em desktop */}
        <nav
          aria-label="Categorias de configurações"
          className="hidden md:flex flex-col gap-1 rounded-lg bg-[var(--rp-surface)] border border-[var(--rp-border)] p-2"
        >
          {SETTINGS_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const active = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                data-testid={`settings-cat-${cat.id}`}
                onClick={() => setActiveCategory(cat.id)}
                className={`flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--rp-surface-2)] text-[var(--rp-gold-light)] border border-[var(--rp-gold)]/40'
                    : 'text-[var(--rp-text-muted)] hover:bg-[var(--rp-surface-2)]/60 hover:text-[var(--rp-text)] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[var(--rp-gold)]' : 'text-[var(--rp-text-muted)]'
                  }`}
                />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Painel da categoria selecionada */}
        <section className="rounded-lg bg-[var(--rp-surface)] border border-[var(--rp-border)] p-5 sm:p-7 space-y-6">
          {/* CONTA */}
          {activeCategory === 'conta' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">Conta</h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                  {isAuthenticated
                    ? 'Informações da conta Google autenticada no RollPortal.'
                    : 'Você está navegando no modo sem conta (sessão local temporária).'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] p-4">
                {userPhoto ? (
                  <img
                    src={userPhoto}
                    alt={userName}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-full object-cover border border-[var(--rp-gold)]/45 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[var(--rp-surface-2)] border border-[var(--rp-gold)]/45 flex items-center justify-center font-display text-lg font-semibold text-[var(--rp-gold-light)] shrink-0">
                    {initials || 'RP'}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-[var(--rp-text)] truncate">
                    {userName}
                  </div>
                  <div className="text-sm text-[var(--rp-text-muted)] truncate">{userEmail}</div>
                  <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-[var(--rp-gold)]">
                    <span>
                      {isAuthenticated
                        ? 'Provedor de autenticação: Google'
                        : 'Sem sincronização na nuvem'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-[var(--rp-border)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium text-[var(--rp-text)]">
                    {isAuthenticated ? 'Sessão ativa' : 'Acesso sem conta'}
                  </div>
                  <p className="text-xs text-[var(--rp-text-muted)]">
                    {isAuthenticated
                      ? 'Encerra sua autenticação neste navegador e retorna à tela de login.'
                      : 'Retorna à tela inicial para entrar com sua conta Google.'}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="settings-logout-btn"
                  onClick={onGoogleLogout}
                  className="inline-flex items-center gap-2 rounded-md border border-[#843F3A] bg-[#843F3A]/18 hover:bg-[#843F3A]/32 px-4 py-2 text-sm font-medium text-[#F0D4D2] transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>{isAuthenticated ? 'Encerrar sessão' : 'Voltar ao login'}</span>
                </button>
              </div>
            </div>
          )}

          {/* APARÊNCIA */}
          {activeCategory === 'aparencia' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                    Aparência
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                    Personalize a escala de leitura e o ritmo das animações da interface externa.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePreferences({
                      ...preferences,
                      appearance: { ...DEFAULT_USER_PREFERENCES.appearance },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--rp-border)] bg-[var(--rp-surface-2)] hover:bg-[#383327] px-3 py-1.5 text-xs font-medium text-[var(--rp-text)] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restaurar padrão</span>
                </button>
              </div>

              {/* Escala da interface */}
              <div className="space-y-2">
                <div className="text-sm font-medium text-[var(--rp-text)]">Escala da interface</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(['90', '100', '110'] as UiScaleOption[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      data-testid={`settings-scale-${opt}`}
                      onClick={() => updateAppearance('uiScale', opt)}
                      className={`rounded-md border px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        preferences.appearance.uiScale === opt
                          ? 'bg-[var(--rp-surface-2)] border-[var(--rp-gold)] text-[var(--rp-gold-light)]'
                          : 'bg-[var(--rp-bg)] border-[var(--rp-border)] text-[var(--rp-text-muted)] hover:text-[var(--rp-text)]'
                      }`}
                    >
                      {opt}%
                    </button>
                  ))}
                </div>
              </div>

              {/* Tamanho do texto */}
              <div className="space-y-2">
                <div className="text-sm font-medium text-[var(--rp-text)]">Tamanho do texto</div>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'compacto', label: 'Compacto' },
                      { id: 'normal', label: 'Normal' },
                      { id: 'grande', label: 'Grande' },
                    ] as Array<{ id: TextSizeOption; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAppearance('textSize', opt.id)}
                      className={`rounded-md border px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        preferences.appearance.textSize === opt.id
                          ? 'bg-[var(--rp-surface-2)] border-[var(--rp-gold)] text-[var(--rp-gold-light)]'
                          : 'bg-[var(--rp-bg)] border-[var(--rp-border)] text-[var(--rp-text-muted)] hover:text-[var(--rp-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Intensidade das animações */}
              <div className="space-y-2">
                <div className="text-sm font-medium text-[var(--rp-text)]">
                  Intensidade das animações
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { id: 'normal', label: 'Normal' },
                      { id: 'reduzida', label: 'Reduzida' },
                    ] as Array<{ id: AnimationIntensityOption; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAppearance('animationIntensity', opt.id)}
                      className={`rounded-md border px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        preferences.appearance.animationIntensity === opt.id
                          ? 'bg-[var(--rp-surface-2)] border-[var(--rp-gold)] text-[var(--rp-gold-light)]'
                          : 'bg-[var(--rp-bg)] border-[var(--rp-border)] text-[var(--rp-text-muted)] hover:text-[var(--rp-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ÁUDIO */}
          {activeCategory === 'audio' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">Áudio</h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                  Controla o volume local das músicas reproduzidas na sua sessão sem alterar o áudio
                  dos demais participantes.
                </p>
              </div>

              {/* Volume geral */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="rp-audio-master" className="font-medium text-[var(--rp-text)]">
                    Volume geral
                  </label>
                  <span className="font-mono text-xs text-[var(--rp-gold-light)]">
                    {preferences.audio.muted ? '0%' : `${preferences.audio.masterVolume}%`}
                  </span>
                </div>
                <input
                  id="rp-audio-master"
                  data-testid="settings-audio-master"
                  type="range"
                  min={0}
                  max={100}
                  value={preferences.audio.masterVolume}
                  disabled={preferences.audio.muted}
                  onChange={(e) => updateAudio('masterVolume', Number(e.target.value))}
                  className="w-full accent-[#C4A657] cursor-pointer disabled:opacity-40"
                />
              </div>

              {/* Volume de música */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <label htmlFor="rp-audio-music" className="font-medium text-[var(--rp-text)]">
                    Volume de música
                  </label>
                  <span className="font-mono text-xs text-[var(--rp-gold-light)]">
                    {preferences.audio.muted ? '0%' : `${preferences.audio.musicVolume}%`}
                  </span>
                </div>
                <input
                  id="rp-audio-music"
                  data-testid="settings-audio-music"
                  type="range"
                  min={0}
                  max={100}
                  value={preferences.audio.musicVolume}
                  disabled={preferences.audio.muted}
                  onChange={(e) => updateAudio('musicVolume', Number(e.target.value))}
                  className="w-full accent-[#C4A657] cursor-pointer disabled:opacity-40"
                />
              </div>

              {/* Silenciar tudo */}
              <div className="flex items-center justify-between gap-4 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] p-4">
                <div className="flex items-center gap-3">
                  {preferences.audio.muted ? (
                    <VolumeX className="w-5 h-5 text-[#E18E87] shrink-0" />
                  ) : (
                    <Volume2 className="w-5 h-5 text-[var(--rp-gold)] shrink-0" />
                  )}
                  <div>
                    <div className="text-sm font-medium text-[var(--rp-text)]">
                      Silenciar áudio da mesa
                    </div>
                    <p className="text-xs text-[var(--rp-text-muted)]">
                      Silencia imediatamente todas as faixas musicais ativas neste dispositivo.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={preferences.audio.muted}
                  data-testid="settings-audio-mute-toggle"
                  onClick={() => updateAudio('muted', !preferences.audio.muted)}
                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                    preferences.audio.muted
                      ? 'bg-[var(--rp-gold)] border-[var(--rp-gold)]'
                      : 'bg-[var(--rp-surface-2)] border-[var(--rp-border)]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-[#100F0D] transition-transform ${
                      preferences.audio.muted ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="rounded-md bg-[var(--rp-bg)]/70 border border-[var(--rp-border)] px-4 py-3 text-xs text-[var(--rp-text-muted)]">
                Controles individuais para efeitos sonoros, rolagem de dados e sons de interface
                serão habilitados quando o motor de efeitos sonoros da mesa for implementado.
              </div>
            </div>
          )}

          {/* DESEMPENHO */}
          {activeCategory === 'desempenho' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                  Desempenho
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                  O perfil escolhido é aplicado apenas neste dispositivo e define o limite de FPS e
                  efeitos visuais.
                </p>
              </div>

              {/* Limite de FPS da Mesa Tática */}
              <div className="space-y-2.5 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[var(--rp-text)]">
                      Taxa de quadros da mesa tática (FPS)
                    </div>
                    <p className="text-xs text-[var(--rp-text-muted)]">
                      Define o limite real de atualização da movimentação de tokens e iluminação no mapa.
                    </p>
                  </div>
                  <span className="font-mono text-xs text-[var(--rp-gold-light)]">
                    {resolveEffectiveFpsMode(preferences.performance) === 'unlimited'
                      ? 'Ilimitado'
                      : `${resolveEffectiveFpsMode(preferences.performance)} FPS`}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: '60', label: '60 FPS', hint: 'Estável' },
                      { id: '120', label: '120 FPS', hint: 'Fluido' },
                      { id: '240', label: '240 FPS', hint: 'Ultra' },
                      { id: 'unlimited', label: 'Ilimitado', hint: 'Máximo' },
                    ] as Array<{ id: FpsMode; label: string; hint: string }>
                  ).map((opt) => {
                    const activeFps = resolveEffectiveFpsMode(preferences.performance) === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`settings-fps-${opt.id}`}
                        aria-pressed={activeFps}
                        onClick={() => updatePerformanceFpsLimit(opt.id)}
                        className={`rounded-md border px-3 py-2 text-left transition-colors cursor-pointer ${
                          activeFps
                            ? 'bg-[var(--rp-surface-2)] border-[var(--rp-gold)] text-[var(--rp-gold-light)]'
                            : 'bg-[var(--rp-surface)] border-[var(--rp-border)] text-[var(--rp-text-muted)] hover:text-[var(--rp-text)] hover:border-[#514735]'
                        }`}
                      >
                        <div className="text-sm font-mono font-bold">{opt.label}</div>
                        <div className="text-[11px] opacity-80">{opt.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-sm font-medium text-[var(--rp-text)]">
                  Perfis predefinidos
                </div>
                <div className="grid grid-cols-1 gap-3">
                  {(
                    [
                      {
                        id: 'economico',
                        title: 'Econômico',
                        meta: '60 FPS · Efeitos reduzidos',
                        desc: 'Reduz desfoques e animações decorativas para priorizar estabilidade em computadores mais modestos.',
                      },
                      {
                        id: 'equilibrado',
                        title: 'Equilibrado',
                        meta: '120 FPS · Qualidade padrão',
                        desc: 'Equilíbrio ideal entre fluidez no mapa tático e consumo de bateria ou GPU.',
                      },
                      {
                        id: 'alta',
                        title: 'Alta qualidade',
                        meta: 'FPS ilimitado · Efeitos completos',
                        desc: 'Libera a taxa de quadros máxima do monitor com todos os efeitos atmosféricos ativos.',
                      },
                    ] as Array<{
                      id: PerformanceProfileOption;
                      title: string;
                      meta: string;
                      desc: string;
                    }>
                  ).map((item) => {
                    const selected = preferences.performance.profile === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-testid={`settings-perf-${item.id}`}
                        onClick={() => updatePerformanceProfile(item.id)}
                        className={`text-left rounded-md border p-4 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[var(--rp-surface-2)] border-[var(--rp-gold)]'
                            : 'bg-[var(--rp-bg)] border-[var(--rp-border)] hover:border-[#514735]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Cpu
                              className={`w-4 h-4 ${
                                selected ? 'text-[var(--rp-gold)]' : 'text-[var(--rp-text-muted)]'
                              }`}
                            />
                            <span className="text-sm font-semibold text-[var(--rp-text)]">
                              {item.title}
                            </span>
                          </div>
                          <span className="font-mono text-xs text-[var(--rp-gold-light)]">
                            {item.meta}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs text-[var(--rp-text-muted)]">{item.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* MESA VIRTUAL */}
          {activeCategory === 'mesa' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                  Mesa virtual
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                  Preferências iniciais da sua área de mesa tática ao abrir uma campanha.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] p-4">
                  <div>
                    <div className="text-sm font-medium text-[var(--rp-text)]">
                      Mostrar painel de jogadores ao entrar
                    </div>
                    <p className="text-xs text-[var(--rp-text-muted)]">
                      Exibe automaticamente a lista de jogadores no canto superior esquerdo da mesa.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.tabletop.startPlayersPanelOpen}
                    onClick={() =>
                      updateTabletop(
                        'startPlayersPanelOpen',
                        !preferences.tabletop.startPlayersPanelOpen
                      )
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                      preferences.tabletop.startPlayersPanelOpen
                        ? 'bg-[var(--rp-gold)] border-[var(--rp-gold)]'
                        : 'bg-[var(--rp-surface-2)] border-[var(--rp-border)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-[#100F0D] transition-transform ${
                        preferences.tabletop.startPlayersPanelOpen
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] p-4">
                  <div>
                    <div className="text-sm font-medium text-[var(--rp-text)]">
                      Iniciar barra superior recolhida
                    </div>
                    <p className="text-xs text-[var(--rp-text-muted)]">
                      Mantém a barra superior da mesa minimizada para ampliar a visão do mapa.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferences.tabletop.startTopBarCollapsed}
                    onClick={() =>
                      updateTabletop(
                        'startTopBarCollapsed',
                        !preferences.tabletop.startTopBarCollapsed
                      )
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                      preferences.tabletop.startTopBarCollapsed
                        ? 'bg-[var(--rp-gold)] border-[var(--rp-gold)]'
                        : 'bg-[var(--rp-surface-2)] border-[var(--rp-border)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-[#100F0D] transition-transform ${
                        preferences.tabletop.startTopBarCollapsed
                          ? 'translate-x-5'
                          : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="rounded-md bg-[var(--rp-bg)]/70 border border-[var(--rp-border)] px-4 py-3 text-xs text-[var(--rp-text-muted)]">
                Ajustes avançados de sensibilidade de zoom, movimentação de câmera, grade e
                comportamento de tokens serão integrados na próxima etapa de reformulação interna da
                mesa.
              </div>
            </div>
          )}

          {/* ATALHOS DE TECLADO */}
          {activeCategory === 'atalhos' && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                  Atalhos de teclado
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                  Atalhos ativos atualmente na mesa tática do RollPortal.
                </p>
              </div>

              <div className="overflow-x-auto rounded-md border border-[var(--rp-border)]">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--rp-bg)] text-xs uppercase tracking-[0.06em] text-[var(--rp-text-muted)] border-b border-[var(--rp-border)]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Atalho</th>
                      <th className="px-4 py-3 font-medium">Ação</th>
                      <th className="px-4 py-3 font-medium">Escopo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--rp-border)]">
                    {SHORTCUTS_LIST.map((item) => (
                      <tr key={item.keys} className="bg-[var(--rp-surface)]">
                        <td className="px-4 py-3 whitespace-nowrap">
                          <kbd className="inline-block rounded bg-[var(--rp-bg)] border border-[var(--rp-border)] px-2 py-0.5 font-mono text-xs text-[var(--rp-gold-light)]">
                            {item.keys}
                          </kbd>
                        </td>
                        <td className="px-4 py-3 text-[var(--rp-text)]">{item.action}</td>
                        <td className="px-4 py-3 text-xs text-[var(--rp-text-muted)] whitespace-nowrap">
                          {item.scope}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-md bg-[var(--rp-bg)]/70 border border-[var(--rp-border)] px-4 py-3 text-xs text-[var(--rp-text-muted)]">
                A personalização livre de teclas será habilitada na etapa dedicada à reformulação da
                mesa virtual.
              </div>
            </div>
          )}

          {/* ACESSIBILIDADE */}
          {activeCategory === 'acessibilidade' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                  Acessibilidade
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                  Recursos imediatos para conforto visual e navegação por teclado.
                </p>
              </div>

              <div className="space-y-3">
                {(
                  [
                    {
                      key: 'reducedMotion',
                      title: 'Reduzir movimentos',
                      desc: 'Desativa transições e animações decorativas em toda a interface.',
                    },
                    {
                      key: 'highContrast',
                      title: 'Alto contraste',
                      desc: 'Aumenta o contraste entre bordas, textos secundários e superfícies.',
                    },
                    {
                      key: 'strongFocus',
                      title: 'Foco visível reforçado',
                      desc: 'Destaca com contorno dourado ampliado o elemento focado pelo teclado.',
                    },
                  ] as Array<{
                    key: keyof RollPortalUserPreferences['accessibility'];
                    title: string;
                    desc: string;
                  }>
                ).map((item) => {
                  const checked = preferences.accessibility[item.key];
                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-4 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] p-4"
                    >
                      <div>
                        <div className="text-sm font-medium text-[var(--rp-text)]">
                          {item.title}
                        </div>
                        <p className="text-xs text-[var(--rp-text-muted)]">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        data-testid={`settings-a11y-${item.key}`}
                        onClick={() => updateAccessibility(item.key, !checked)}
                        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border transition-colors cursor-pointer ${
                          checked
                            ? 'bg-[var(--rp-gold)] border-[var(--rp-gold)]'
                            : 'bg-[var(--rp-surface-2)] border-[var(--rp-border)]'
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-[#100F0D] transition-transform ${
                            checked ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SOBRE */}
          {activeCategory === 'sobre' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                  Sobre o RollPortal
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                  Identidade oficial e informações da plataforma.
                </p>
              </div>

              <div className="rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] p-6 flex flex-col items-start gap-4">
                <RollPortalBrandMark variant="horizontal" className="h-12 w-auto" />
                <div className="space-y-1.5">
                  <div className="text-sm font-semibold text-[var(--rp-text)]">
                    RollPortal — Mesa Virtual de RPG
                  </div>
                  <div className="font-mono text-xs text-[var(--rp-gold-light)]">
                    Versão 1.0.0
                  </div>
                  <p className="text-sm text-[var(--rp-text-muted)] max-w-xl leading-relaxed">
                    Plataforma de RPG de mesa virtual com gerenciamento de campanhas para Mestres e
                    Jogadores, mapa tático com névoa dinâmica e iluminação por token, fichas D&amp;D
                    5e, rolagem de dados, iniciativa e áudio sincronizado em tempo real.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
