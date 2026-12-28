import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Compass,
  Copy,
  Crown,
  DoorOpen,
  Home,
  KeyRound,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import type { FirebaseUser } from '../firebase.ts';
import type { OwlbearRoomItem } from './OwlbearRoomsScreen.tsx';
import { generateUniqueRoomCode } from '../utils/roomAccessEngine.ts';
import {
  extractFirstName,
  selectFeaturedCampaign,
  type RollPortalUserPreferences,
} from '../utils/userPreferences.ts';
import { RollPortalBrandMark } from './RollPortalBrandMark.tsx';
import {
  DEFAULT_MEDIEVAL_COVER_JPG,
  DEFAULT_MEDIEVAL_COVER_WEBP,
  RoomOptionsView,
} from './RoomOptionsView.tsx';
import {
  DashboardSettingsView,
  type SettingsCategory,
} from './DashboardSettingsView.tsx';
import { SVG_CAMPAIGN_COVER } from '../data/initialCampaign.ts';
import { DashboardFeedbackView } from './DashboardFeedbackView.tsx';

export type DashboardSection =
  | 'inicio'
  | 'salas'
  | 'room-create'
  | 'room-edit'
  | 'configuracoes'
  | 'feedback';

interface RollPortalDashboardProps {
  rooms: OwlbearRoomItem[];
  maxGmRooms?: number;
  firebaseUser?: FirebaseUser | null;
  preferences: RollPortalUserPreferences;
  onUpdatePreferences: (next: RollPortalUserPreferences) => void;
  onGoogleLogout: () => void;
  onUpdateRooms: (nextRooms: OwlbearRoomItem[]) => void;
  onSyncGmRoomMeta?: (roomCode: string, nome: string, imagemMesaUrl: string) => void;
  onOpenRoomHub: (room: OwlbearRoomItem) => void;
}

const SIDEBAR_COLLAPSE_KEY = 'rollportal_sidebar_collapsed_v1';

const CoverPicture: React.FC<{
  src?: string;
  alt: string;
  lazy?: boolean;
  className?: string;
}> = ({ src, alt, lazy = false, className = '' }) => {
  const hasCustomCover = Boolean(src && src !== SVG_CAMPAIGN_COVER);
  if (hasCustomCover && src) {
    return (
      <img
        src={src}
        alt={alt}
        loading={lazy ? 'lazy' : 'eager'}
        decoding="async"
        className={`w-full h-full object-cover object-center ${className}`}
      />
    );
  }
  return (
    <picture className="w-full h-full block">
      <source srcSet={DEFAULT_MEDIEVAL_COVER_WEBP} type="image/webp" />
      <img
        src={DEFAULT_MEDIEVAL_COVER_JPG}
        alt={alt}
        loading={lazy ? 'lazy' : 'eager'}
        decoding="async"
        className={`w-full h-full object-cover object-center ${className}`}
      />
    </picture>
  );
};

export const RollPortalDashboard: React.FC<RollPortalDashboardProps> = ({
  rooms,
  maxGmRooms = 2,
  firebaseUser,
  preferences,
  onUpdatePreferences,
  onGoogleLogout,
  onUpdateRooms,
  onSyncGmRoomMeta,
  onOpenRoomHub,
}) => {
  const [section, setSection] = useState<DashboardSection>('inicio');
  const [roomsTab, setRoomsTab] = useState<'mestre' | 'jogador'>('mestre');
  const [settingsInitialCategory, setSettingsInitialCategory] =
    useState<SettingsCategory>('conta');
  const [editingRoomId, setEditingRoomId] = useState<string | null>(null);
  const [createPreviewCode, setCreatePreviewCode] = useState<string>('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  // Salas -> Jogador: join room by code
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [joinNameInput, setJoinNameInput] = useState<string>('');
  const [joinError, setJoinError] = useState<string>('');
  const [copiedCodeRoomId, setCopiedCodeRoomId] = useState<string | null>(null);
  const joinCodeInputRef = useRef<HTMLInputElement | null>(null);

  const gmRooms = useMemo(() => rooms.filter((r) => r.papel === 'mestre'), [rooms]);
  const playerRooms = useMemo(() => rooms.filter((r) => r.papel === 'jogador'), [rooms]);
  const isGmLimitReached = gmRooms.length >= maxGmRooms;
  const featuredRoom = useMemo(() => selectFeaturedCampaign(rooms), [rooms]);
  const editingRoom = useMemo(
    () => (editingRoomId ? rooms.find((r) => r.id === editingRoomId) || null : null),
    [editingRoomId, rooms]
  );

  const firstName = extractFirstName(firebaseUser?.displayName, firebaseUser?.email);
  const fullName = firebaseUser?.displayName || firstName;
  const userPhoto = firebaseUser?.photoURL || '';
  const userInitials = fullName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const navigateTo = (target: DashboardSection) => {
    setSection(target);
    setMobileMenuOpen(false);
  };

  const handleStartCreateCampaign = () => {
    if (isGmLimitReached) {
      setRoomsTab('mestre');
      navigateTo('salas');
      return;
    }
    const existingCodes = rooms.map((r) => r.codigo);
    setCreatePreviewCode(generateUniqueRoomCode(existingCodes));
    navigateTo('room-create');
  };

  const handleStartJoinWithCode = () => {
    setRoomsTab('jogador');
    setJoinError('');
    navigateTo('salas');
    window.setTimeout(() => {
      joinCodeInputRef.current?.focus();
    }, 80);
  };

  const handleStartEditRoom = (room: OwlbearRoomItem) => {
    setEditingRoomId(room.id);
    navigateTo('room-edit');
  };

  const handleCopyRoomCode = (e: React.MouseEvent, code: string, roomId: string) => {
    e.stopPropagation();
    try {
      navigator.clipboard?.writeText(code);
    } catch {
      // ignore
    }
    setCopiedCodeRoomId(roomId);
    window.setTimeout(() => {
      setCopiedCodeRoomId((prev) => (prev === roomId ? null : prev));
    }, 1800);
  };

  const handleCreateCampaignSave = (payload: { nome: string; imagemMesaUrl: string }) => {
    if (isGmLimitReached) return;
    const existingCodes = rooms.map((r) => r.codigo);
    const code =
      createPreviewCode && !existingCodes.includes(createPreviewCode)
        ? createPreviewCode
        : generateUniqueRoomCode(existingCodes);
    const now = Date.now();
    const created: OwlbearRoomItem = {
      id: `room-${now}-${Math.random().toString(36).slice(2, 6)}`,
      nome: payload.nome,
      codigo: code,
      imagemMesaUrl: payload.imagemMesaUrl,
      papel: 'mestre',
      criadoEm: now,
      ultimoAcessoEm: now,
    };
    onUpdateRooms([...rooms, created]);
    setRoomsTab('mestre');
    navigateTo('salas');
  };

  const handleEditRoomSave = (payload: { nome: string; imagemMesaUrl: string }) => {
    if (!editingRoom) return;
    const updatedRooms = rooms.map((r) =>
      r.id === editingRoom.id
        ? {
            ...r,
            nome: payload.nome,
            imagemMesaUrl: payload.imagemMesaUrl,
          }
        : r
    );
    onUpdateRooms(updatedRooms);
    // Only GM edits propagate to the shared campaign document; player edits remain strictly personal
    if (editingRoom.papel === 'mestre' && onSyncGmRoomMeta) {
      onSyncGmRoomMeta(editingRoom.codigo, payload.nome, payload.imagemMesaUrl);
    }
    setEditingRoomId(null);
    setRoomsTab(editingRoom.papel);
    navigateTo('salas');
  };

  const handleDeleteRoom = (roomId: string) => {
    const target = rooms.find((r) => r.id === roomId);
    onUpdateRooms(rooms.filter((r) => r.id !== roomId));
    setEditingRoomId(null);
    if (target) {
      setRoomsTab(target.papel);
    }
    navigateTo('salas');
  };

  const handleJoinRoomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedCode = joinCodeInput
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9-]/g, '');
    if (cleanedCode.length < 3) {
      setJoinError('Informe um código de sala válido (ex.: RPT-5E26).');
      return;
    }

    const existing = rooms.find((r) => r.codigo.toUpperCase() === cleanedCode);
    if (existing) {
      setJoinCodeInput('');
      setJoinNameInput('');
      setJoinError('');
      onOpenRoomHub(existing);
      return;
    }

    const now = Date.now();
    const newPlayerRoom: OwlbearRoomItem = {
      id: `room-join-${now}-${Math.random().toString(36).slice(2, 6)}`,
      nome: joinNameInput.trim() || `Aventura ${cleanedCode}`,
      codigo: cleanedCode,
      imagemMesaUrl: '',
      papel: 'jogador',
      criadoEm: now,
      ultimoAcessoEm: now,
    };

    onUpdateRooms([...rooms, newPlayerRoom]);
    setJoinCodeInput('');
    setJoinNameInput('');
    setJoinError('');
    onOpenRoomHub(newPlayerRoom);
  };

  const renderSidebarContent = (isCollapsedDesktop: boolean) => (
    <div className="flex flex-col h-full">
      {/* Cabeçalho compacto quando sidebar está recolhida (exibe o símbolo isolado oficial) */}
      <div
        className={`flex items-center border-b border-[var(--rp-border)] h-14 px-3 shrink-0 ${
          isCollapsedDesktop ? 'justify-center' : 'justify-between'
        }`}
      >
        {isCollapsedDesktop ? (
          <button
            type="button"
            onClick={() => navigateTo('inicio')}
            title="RollPortal — Início"
            aria-label="Ir para Início"
            className="p-1 rounded-md hover:bg-[var(--rp-surface-2)] transition-colors cursor-pointer"
          >
            <RollPortalBrandMark variant="symbol" className="w-8 h-8" />
          </button>
        ) : (
          <>
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--rp-text-muted)] px-1">
              Menu
            </span>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title="Recolher barra lateral"
              aria-label="Recolher barra lateral"
              className="hidden md:inline-flex items-center justify-center p-1.5 rounded-md text-[var(--rp-text-muted)] hover:text-[var(--rp-text)] hover:bg-[var(--rp-surface-2)] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fechar menu"
              className="md:hidden inline-flex items-center justify-center p-1.5 rounded-md text-[var(--rp-text-muted)] hover:text-[var(--rp-text)] hover:bg-[var(--rp-surface-2)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </>
        )}
      </div>

      {/* Expandir sidebar quando recolhida */}
      {isCollapsedDesktop && (
        <div className="flex justify-center pt-2.5 pb-1">
          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            title="Expandir barra lateral"
            aria-label="Expandir barra lateral"
            className="p-1.5 rounded-md text-[var(--rp-text-muted)] hover:text-[var(--rp-gold-light)] hover:bg-[var(--rp-surface-2)] transition-colors cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Navegação principal */}
      <div className="flex-1 overflow-y-auto rp-scroll px-2.5 py-4 space-y-6">
        <div>
          {!isCollapsedDesktop && (
            <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--rp-text-muted)]">
              Navegação
            </div>
          )}
          <nav aria-label="Navegação principal" className="space-y-1">
            <button
              type="button"
              data-testid="nav-inicio"
              onClick={() => navigateTo('inicio')}
              title={isCollapsedDesktop ? 'Início' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                isCollapsedDesktop ? 'justify-center' : ''
              } ${
                section === 'inicio'
                  ? 'bg-[var(--rp-surface-2)] text-[var(--rp-gold-light)] border border-[var(--rp-gold)]/40'
                  : 'text-[var(--rp-text-muted)] hover:bg-[var(--rp-surface-2)]/65 hover:text-[var(--rp-text)] border border-transparent'
              }`}
            >
              <Home
                className={`w-4 h-4 shrink-0 ${
                  section === 'inicio' ? 'text-[var(--rp-gold)]' : ''
                }`}
              />
              {!isCollapsedDesktop && <span>Início</span>}
            </button>

            <button
              type="button"
              data-testid="nav-salas"
              onClick={() => navigateTo('salas')}
              title={isCollapsedDesktop ? 'Salas' : undefined}
              className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
                isCollapsedDesktop ? 'justify-center' : ''
              } ${
                section === 'salas' || section === 'room-create' || section === 'room-edit'
                  ? 'bg-[var(--rp-surface-2)] text-[var(--rp-gold-light)] border border-[var(--rp-gold)]/40'
                  : 'text-[var(--rp-text-muted)] hover:bg-[var(--rp-surface-2)]/65 hover:text-[var(--rp-text)] border border-transparent'
              }`}
            >
              <DoorOpen
                className={`w-4 h-4 shrink-0 ${
                  section === 'salas' || section === 'room-create' || section === 'room-edit'
                    ? 'text-[var(--rp-gold)]'
                    : ''
                }`}
              />
              {!isCollapsedDesktop && <span>Salas</span>}
            </button>
          </nav>
        </div>

        {/* Minhas Aventuras (somente salas reais do usuário) */}
        {!isCollapsedDesktop && (
          <div>
            <div className="px-2.5 mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--rp-text-muted)]">
              <span>Minhas aventuras</span>
              <span className="font-mono text-[10px]">{rooms.length}</span>
            </div>
            {rooms.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-[var(--rp-text-muted)]/75">
                Nenhuma sala salva ainda.
              </div>
            ) : (
              <div className="space-y-1">
                {rooms.map((room) => (
                  <button
                    key={room.id}
                    type="button"
                    data-testid={`sidebar-room-${room.id}`}
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onOpenRoomHub(room);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-[var(--rp-text)]/90 hover:bg-[var(--rp-surface-2)] hover:text-[var(--rp-gold-light)] transition-colors cursor-pointer group"
                  >
                    {room.papel === 'mestre' ? (
                      <Crown className="w-3.5 h-3.5 text-[var(--rp-gold)] shrink-0" />
                    ) : (
                      <Shield className="w-3.5 h-3.5 text-[var(--rp-text-muted)] group-hover:text-[var(--rp-gold)] shrink-0" />
                    )}
                    <span className="truncate flex-1 text-[13px]">{room.nome}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Rodapé da barra lateral: Feedback, Configurações, Sair */}
      <div className="mt-auto border-t border-[var(--rp-border)] p-2.5 space-y-1 shrink-0">
        <button
          type="button"
          data-testid="nav-feedback"
          onClick={() => navigateTo('feedback')}
          title={isCollapsedDesktop ? 'Feedback' : undefined}
          className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
            isCollapsedDesktop ? 'justify-center' : ''
          } ${
            section === 'feedback'
              ? 'bg-[var(--rp-surface-2)] text-[var(--rp-gold-light)] border border-[var(--rp-gold)]/40'
              : 'text-[var(--rp-text-muted)] hover:bg-[var(--rp-surface-2)]/65 hover:text-[var(--rp-text)] border border-transparent'
          }`}
        >
          <MessageSquare
            className={`w-4 h-4 shrink-0 ${
              section === 'feedback' ? 'text-[var(--rp-gold)]' : ''
            }`}
          />
          {!isCollapsedDesktop && <span>Feedback</span>}
        </button>

        <button
          type="button"
          data-testid="nav-configuracoes"
          onClick={() => {
            setSettingsInitialCategory('conta');
            navigateTo('configuracoes');
          }}
          title={isCollapsedDesktop ? 'Configurações' : undefined}
          className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors cursor-pointer ${
            isCollapsedDesktop ? 'justify-center' : ''
          } ${
            section === 'configuracoes'
              ? 'bg-[var(--rp-surface-2)] text-[var(--rp-gold-light)] border border-[var(--rp-gold)]/40'
              : 'text-[var(--rp-text-muted)] hover:bg-[var(--rp-surface-2)]/65 hover:text-[var(--rp-text)] border border-transparent'
          }`}
        >
          <Settings
            className={`w-4 h-4 shrink-0 ${
              section === 'configuracoes' ? 'text-[var(--rp-gold)]' : ''
            }`}
          />
          {!isCollapsedDesktop && <span>Configurações</span>}
        </button>

        <button
          type="button"
          data-testid="nav-sair"
          onClick={onGoogleLogout}
          title={isCollapsedDesktop ? 'Sair' : undefined}
          className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium text-[var(--rp-text-muted)] hover:bg-[#843F3A]/20 hover:text-[#F0D4D2] transition-colors cursor-pointer ${
            isCollapsedDesktop ? 'justify-center' : ''
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!isCollapsedDesktop && <span>Sair</span>}
        </button>
      </div>
    </div>
  );

  const renderRoomCard = (room: OwlbearRoomItem) => {
    const isCopied = copiedCodeRoomId === room.id;
    return (
      <article
        key={room.id}
        data-testid={`room-card-${room.id}`}
        className="group rounded-lg overflow-hidden bg-[var(--rp-surface)] border border-[var(--rp-border)] hover:border-[var(--rp-gold)]/60 transition-colors flex flex-col"
      >
        <button
          type="button"
          onClick={() => onOpenRoomHub(room)}
          className="relative aspect-video w-full overflow-hidden bg-[var(--rp-bg)] text-left cursor-pointer focus-visible:outline-none"
        >
          <CoverPicture
            src={room.imagemMesaUrl}
            alt={`Capa da campanha ${room.nome}`}
            lazy
            className="transition-transform duration-300 group-hover:scale-[1.02]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none"
          />
        </button>

        <div className="p-4 flex-1 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--rp-text)] leading-snug line-clamp-2">
              {room.nome}
            </h3>
            <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--rp-text-muted)]">
              <span className="inline-flex items-center gap-1">
                {room.papel === 'mestre' ? (
                  <Crown className="w-3.5 h-3.5 text-[var(--rp-gold)]" />
                ) : (
                  <Shield className="w-3.5 h-3.5 text-[var(--rp-text-muted)]" />
                )}
                <span>{room.papel === 'mestre' ? 'Mestre' : 'Jogador'}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[var(--rp-gold-light)] tracking-[0.06em]">
                {room.codigo}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid={`room-enter-${room.id}`}
              onClick={() => onOpenRoomHub(room)}
              className="flex-1 rounded-md bg-[var(--rp-gold)] hover:bg-[var(--rp-gold-light)] text-[#16130E] font-semibold text-xs sm:text-sm py-2 px-3 transition-colors cursor-pointer"
            >
              Entrar na sala
            </button>

            <button
              type="button"
              data-testid={`room-copy-${room.id}`}
              onClick={(e) => handleCopyRoomCode(e, room.codigo, room.id)}
              title={isCopied ? 'Código copiado' : `Copiar código ${room.codigo}`}
              aria-label={`Copiar código ${room.codigo}`}
              className={`inline-flex items-center justify-center rounded-md border p-2 transition-colors cursor-pointer ${
                isCopied
                  ? 'bg-[#547C55]/20 border-[#547C55] text-[#C8E4C9]'
                  : 'bg-[var(--rp-surface-2)] hover:bg-[#383327] border-[var(--rp-border)] text-[var(--rp-text-muted)] hover:text-[var(--rp-text)]'
              }`}
            >
              {isCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>

            <button
              type="button"
              data-testid={`room-edit-${room.id}`}
              onClick={() => handleStartEditRoom(room)}
              title={
                room.papel === 'mestre'
                  ? 'Editar opções da campanha'
                  : 'Personalizar nome e capa na sua lista'
              }
              aria-label={`Editar ${room.nome}`}
              className="inline-flex items-center justify-center rounded-md border border-[var(--rp-border)] bg-[var(--rp-surface-2)] hover:bg-[#383327] p-2 text-[var(--rp-text-muted)] hover:text-[var(--rp-gold-light)] transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div
      data-testid="rollportal-dashboard"
      className="rp-shell rp-shell-scale fixed inset-0 z-40 flex flex-col bg-[var(--rp-bg)] text-[var(--rp-text)]"
    >
      {/* CABEÇALHO SUPERIOR */}
      <header className="h-14 sm:h-16 bg-[var(--rp-surface)] border-b border-[var(--rp-border)] px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            data-testid="mobile-menu-toggle"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menu de navegação"
            className="md:hidden inline-flex items-center justify-center p-2 -ml-1 rounded-md text-[var(--rp-text)] hover:bg-[var(--rp-surface-2)] transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('inicio')}
            aria-label="RollPortal — Ir para Início"
            className="inline-flex items-center cursor-pointer focus-visible:outline-none"
          >
            <RollPortalBrandMark variant="horizontal" priority className="h-8 sm:h-9 w-auto" />
          </button>
        </div>

        {/* Conta do usuário autenticado */}
        <button
          type="button"
          data-testid="header-account-btn"
          onClick={() => {
            setSettingsInitialCategory('conta');
            navigateTo('configuracoes');
          }}
          title="Abrir configurações da conta"
          className="inline-flex items-center gap-2.5 rounded-md border border-[var(--rp-border)] bg-[var(--rp-bg)] hover:border-[var(--rp-gold)]/55 px-2.5 py-1.5 transition-colors cursor-pointer max-w-[220px]"
        >
          {userPhoto ? (
            <img
              src={userPhoto}
              alt={fullName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-cover border border-[var(--rp-gold)]/45 shrink-0"
            />
          ) : (
            <span className="w-7 h-7 rounded-full bg-[var(--rp-surface-2)] border border-[var(--rp-gold)]/45 flex items-center justify-center font-display text-xs font-semibold text-[var(--rp-gold-light)] shrink-0">
              {userInitials || 'RP'}
            </span>
          )}
          <span className="hidden sm:block text-xs font-medium text-[var(--rp-text)] truncate">
            {fullName}
          </span>
        </button>
      </header>

      {/* CORPO PRINCIPAL: SIDEBAR + CONTEÚDO */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Sidebar Desktop */}
        <aside
          aria-label="Menu lateral"
          className={`hidden md:flex flex-col bg-[var(--rp-surface)] border-r border-[var(--rp-border)] shrink-0 transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[68px]' : 'w-[240px]'
          }`}
        >
          {renderSidebarContent(sidebarCollapsed)}
        </aside>

        {/* Drawer Mobile */}
        {mobileMenuOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex">
            <div
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/70"
            />
            <aside className="relative z-10 w-[264px] max-w-[82vw] bg-[var(--rp-surface)] border-r border-[var(--rp-border)] h-full shadow-2xl">
              {renderSidebarContent(false)}
            </aside>
          </div>
        )}

        {/* Área de conteúdo principal */}
        <main className="flex-1 min-w-0 overflow-y-auto rp-scroll px-4 py-6 sm:px-8 sm:py-8 lg:px-10">
          {/* ==================== INÍCIO ==================== */}
          {section === 'inicio' && (
            <div data-testid="dashboard-home-view" className="w-full max-w-5xl mx-auto space-y-8">
              <header>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.02em] text-[var(--rp-text)]">
                  Bem-vindo, {firstName}
                </h1>
                <p className="mt-1 text-sm text-[var(--rp-text-muted)]">
                  Suas aventuras aguardam.
                </p>
              </header>

              {/* Cartão principal de destaque: última campanha acessada */}
              {featuredRoom ? (
                <section
                  data-testid="home-featured-campaign"
                  className="relative overflow-hidden rounded-lg border border-[var(--rp-border)] bg-[var(--rp-surface)] min-h-[260px] sm:min-h-[320px] flex flex-col justify-end"
                >
                  <div className="absolute inset-0">
                    <CoverPicture
                      src={featuredRoom.imagemMesaUrl}
                      alt={`Capa de ${featuredRoom.nome}`}
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#100F0D] via-[#100F0D]/68 to-[#100F0D]/18"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-r from-[#100F0D]/88 via-[#100F0D]/35 to-transparent"
                    />
                  </div>

                  <div className="relative z-10 p-6 sm:p-8 max-w-xl">
                    <div className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--rp-gold)]">
                      Continue sua aventura
                    </div>
                    <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-[var(--rp-text)] leading-tight">
                      {featuredRoom.nome}
                    </h2>
                    <div className="mt-2 flex items-center gap-2 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                      <span className="inline-flex items-center gap-1 text-[var(--rp-text)]/90">
                        {featuredRoom.papel === 'mestre' ? (
                          <Crown className="w-3.5 h-3.5 text-[var(--rp-gold)]" />
                        ) : (
                          <Shield className="w-3.5 h-3.5 text-[var(--rp-gold)]" />
                        )}
                        <span>{featuredRoom.papel === 'mestre' ? 'Mestre' : 'Jogador'}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[var(--rp-gold-light)]">
                        {featuredRoom.codigo}
                      </span>
                    </div>

                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        data-testid="home-continue-adventure-btn"
                        onClick={() => onOpenRoomHub(featuredRoom)}
                        className="inline-flex items-center gap-2 rounded-md bg-[var(--rp-gold)] hover:bg-[var(--rp-gold-light)] text-[#16130E] font-semibold text-sm px-5 py-2.5 transition-colors cursor-pointer"
                      >
                        <span>Continuar aventura</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateTo('salas')}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#100F0D]/75 hover:bg-[var(--rp-surface-2)] border border-[var(--rp-border)] text-sm font-medium text-[var(--rp-text)] px-4 py-2.5 transition-colors cursor-pointer"
                      >
                        <span>Ver todas as salas</span>
                      </button>
                    </div>
                  </div>
                </section>
              ) : (
                <section className="rounded-lg border border-dashed border-[var(--rp-border)] bg-[var(--rp-surface)] p-8 text-center">
                  <Compass className="w-8 h-8 text-[var(--rp-gold)] mx-auto mb-3" />
                  <h2 className="font-display text-xl font-semibold text-[var(--rp-text)]">
                    Nenhuma campanha iniciada ainda
                  </h2>
                  <p className="mt-1.5 text-sm text-[var(--rp-text-muted)] max-w-md mx-auto">
                    Crie sua primeira sala como Mestre ou informe o código de uma mesa existente
                    para entrar como Jogador.
                  </p>
                </section>
              )}

              {/* Acesso rápido */}
              <section aria-labelledby="quick-access-heading">
                <h2
                  id="quick-access-heading"
                  className="font-display text-lg font-semibold text-[var(--rp-text)] mb-3.5"
                >
                  Acesso rápido
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    data-testid="quick-create-campaign-btn"
                    onClick={handleStartCreateCampaign}
                    className="group text-left rounded-lg bg-[var(--rp-surface)] hover:bg-[var(--rp-surface-2)] border border-[var(--rp-border)] hover:border-[var(--rp-gold)]/55 p-5 transition-colors flex items-start gap-4 cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] flex items-center justify-center shrink-0">
                      <Plus className="w-5 h-5 text-[var(--rp-gold)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-base font-semibold text-[var(--rp-text)] group-hover:text-[var(--rp-gold-light)] transition-colors">
                        Criar campanha
                      </div>
                      <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                        {isGmLimitReached
                          ? `Você já utiliza ${gmRooms.length} de ${maxGmRooms} salas como Mestre.`
                          : 'Abra uma nova sala de RPG com controle de Mestre.'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    data-testid="quick-join-code-btn"
                    onClick={handleStartJoinWithCode}
                    className="group text-left rounded-lg bg-[var(--rp-surface)] hover:bg-[var(--rp-surface-2)] border border-[var(--rp-border)] hover:border-[var(--rp-gold)]/55 p-5 transition-colors flex items-start gap-4 cursor-pointer"
                  >
                    <div className="w-10 h-10 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] flex items-center justify-center shrink-0">
                      <KeyRound className="w-5 h-5 text-[var(--rp-gold)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-base font-semibold text-[var(--rp-text)] group-hover:text-[var(--rp-gold-light)] transition-colors">
                        Entrar com código
                      </div>
                      <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                        Digite o código da sala para participar como Jogador.
                      </p>
                    </div>
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* ==================== SALAS ==================== */}
          {section === 'salas' && (
            <div data-testid="dashboard-salas-view" className="w-full max-w-5xl mx-auto space-y-6">
              <header>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.02em] text-[var(--rp-text)]">
                  Salas
                </h1>
                <p className="mt-1 text-sm text-[var(--rp-text-muted)]">
                  Gerencie suas campanhas como Mestre ou acesse mesas salvas como Jogador.
                </p>
              </header>

              {/* Abas obrigatórias: Mestre | Jogador */}
              <div
                role="tablist"
                aria-label="Modo de acesso às salas"
                className="grid grid-cols-2 gap-2 rounded-lg bg-[var(--rp-surface)] border border-[var(--rp-border)] p-1.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={roomsTab === 'mestre'}
                  data-testid="salas-tab-mestre"
                  onClick={() => setRoomsTab('mestre')}
                  className={`flex items-center justify-center gap-2 rounded-md py-2.5 px-4 text-sm font-semibold transition-colors cursor-pointer ${
                    roomsTab === 'mestre'
                      ? 'bg-[var(--rp-surface-2)] text-[var(--rp-gold-light)] border border-[var(--rp-gold)]/70'
                      : 'text-[var(--rp-text-muted)] hover:text-[var(--rp-text)] border border-transparent'
                  }`}
                >
                  <Crown
                    className={`w-4 h-4 ${
                      roomsTab === 'mestre' ? 'text-[var(--rp-gold)]' : ''
                    }`}
                  />
                  <span>Mestre</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={roomsTab === 'jogador'}
                  data-testid="salas-tab-jogador"
                  onClick={() => setRoomsTab('jogador')}
                  className={`flex items-center justify-center gap-2 rounded-md py-2.5 px-4 text-sm font-semibold transition-colors cursor-pointer ${
                    roomsTab === 'jogador'
                      ? 'bg-[var(--rp-surface-2)] text-[var(--rp-gold-light)] border border-[var(--rp-gold)]/70'
                      : 'text-[var(--rp-text-muted)] hover:text-[var(--rp-text)] border border-transparent'
                  }`}
                >
                  <Shield
                    className={`w-4 h-4 ${
                      roomsTab === 'jogador' ? 'text-[var(--rp-gold)]' : ''
                    }`}
                  />
                  <span>Jogador</span>
                </button>
              </div>

              {/* ABA MESTRE */}
              {roomsTab === 'mestre' && (
                <section data-testid="salas-mestre-panel" className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                      Minhas campanhas
                    </h2>
                    <span className="font-mono text-xs text-[var(--rp-text-muted)]">
                      {gmRooms.length} de {maxGmRooms} salas
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {gmRooms.map(renderRoomCard)}

                    {/* Card de criação "Nova campanha" */}
                    {!isGmLimitReached ? (
                      <button
                        type="button"
                        data-testid="salas-new-campaign-card"
                        onClick={handleStartCreateCampaign}
                        className="group min-h-[260px] rounded-lg border border-dashed border-[var(--rp-border)] hover:border-[var(--rp-gold)] bg-[var(--rp-surface)]/55 hover:bg-[var(--rp-surface)] p-6 flex flex-col items-center justify-center text-center transition-colors cursor-pointer"
                      >
                        <div className="w-12 h-12 rounded-md bg-[var(--rp-surface-2)] border border-[var(--rp-border)] group-hover:border-[var(--rp-gold)]/60 flex items-center justify-center mb-3 transition-colors">
                          <Plus className="w-6 h-6 text-[var(--rp-gold)]" />
                        </div>
                        <span className="font-display text-base font-semibold text-[var(--rp-text)] group-hover:text-[var(--rp-gold-light)] transition-colors">
                          Nova campanha
                        </span>
                        <span className="mt-1 text-xs text-[var(--rp-text-muted)]">
                          Crie sua próxima aventura
                        </span>
                      </button>
                    ) : (
                      <div className="min-h-[260px] rounded-lg border border-dashed border-[var(--rp-border)] bg-[var(--rp-surface)]/35 p-6 flex flex-col items-center justify-center text-center">
                        <Crown className="w-7 h-7 text-[var(--rp-text-muted)]/60 mb-3" />
                        <span className="font-display text-sm font-semibold text-[var(--rp-text)]">
                          Limite de campanhas atingido
                        </span>
                        <span className="mt-1.5 text-xs text-[var(--rp-text-muted)] max-w-[220px]">
                          Você já possui {gmRooms.length} de {maxGmRooms} salas como Mestre. Exclua
                          uma sala existente para criar outra.
                        </span>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* ABA JOGADOR */}
              {roomsTab === 'jogador' && (
                <section data-testid="salas-jogador-panel" className="space-y-8">
                  {/* Card: Entrar em uma sala */}
                  <form
                    onSubmit={handleJoinRoomSubmit}
                    className="rounded-lg bg-[var(--rp-surface)] border border-[var(--rp-border)] p-5 sm:p-6 space-y-4"
                  >
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                        Entrar em uma sala
                      </h2>
                      <p className="mt-1 text-xs sm:text-sm text-[var(--rp-text-muted)]">
                        Informe o código compartilhado pelo Mestre para ingressar e salvar esta
                        aventura na sua conta.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="rp-join-code"
                          className="block text-xs font-medium text-[var(--rp-text)] mb-1.5"
                        >
                          Código da sala
                        </label>
                        <input
                          ref={joinCodeInputRef}
                          id="rp-join-code"
                          data-testid="jogador-join-code-input"
                          type="text"
                          value={joinCodeInput}
                          onChange={(e) => {
                            setJoinCodeInput(e.target.value.toUpperCase());
                            if (joinError) setJoinError('');
                          }}
                          placeholder="RPT-5E26"
                          maxLength={20}
                          className="w-full rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] focus:border-[var(--rp-gold)] px-3.5 py-2.5 font-mono text-sm uppercase tracking-[0.08em] text-[var(--rp-text)] placeholder:text-[var(--rp-text-muted)]/55 outline-none transition-colors"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="rp-join-name"
                          className="block text-xs font-medium text-[var(--rp-text)] mb-1.5"
                        >
                          Nome da sala (opcional)
                        </label>
                        <input
                          id="rp-join-name"
                          data-testid="jogador-join-name-input"
                          type="text"
                          value={joinNameInput}
                          onChange={(e) => setJoinNameInput(e.target.value)}
                          placeholder="Ex.: Mesa de Sexta"
                          maxLength={80}
                          className="w-full rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] focus:border-[var(--rp-gold)] px-3.5 py-2.5 text-sm text-[var(--rp-text)] placeholder:text-[var(--rp-text-muted)]/55 outline-none transition-colors"
                        />
                      </div>
                    </div>

                    {joinError && (
                      <div
                        role="alert"
                        className="flex items-center gap-2 rounded-md bg-[#843F3A]/20 border border-[#843F3A] px-3.5 py-2 text-xs text-[#F2D5D2]"
                      >
                        <AlertCircle className="w-4 h-4 shrink-0 text-[#E18E87]" />
                        <span>{joinError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      data-testid="jogador-join-submit-btn"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-md bg-[var(--rp-gold)] hover:bg-[var(--rp-gold-light)] text-[#16130E] font-semibold text-sm px-6 py-2.5 transition-colors cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>Entrar na sala</span>
                    </button>
                  </form>

                  {/* Minhas aventuras salvas */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="font-display text-lg font-semibold text-[var(--rp-text)]">
                        Minhas aventuras salvas
                      </h2>
                      <span className="font-mono text-xs text-[var(--rp-text-muted)]">
                        {playerRooms.length} {playerRooms.length === 1 ? 'sala' : 'salas'}
                      </span>
                    </div>

                    {playerRooms.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[var(--rp-border)] bg-[var(--rp-surface)]/45 p-8 text-center">
                        <Shield className="w-7 h-7 text-[var(--rp-text-muted)]/60 mx-auto mb-2.5" />
                        <p className="text-sm font-medium text-[var(--rp-text)]">
                          Você ainda não salvou salas como Jogador
                        </p>
                        <p className="mt-1 text-xs text-[var(--rp-text-muted)]">
                          Ao entrar em uma mesa com o código acima, ela aparecerá aqui para acesso
                          rápido nas próximas sessões.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {playerRooms.map(renderRoomCard)}
                      </div>
                    )}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ==================== CRIAR CAMPANHA ==================== */}
          {section === 'room-create' && (
            <RoomOptionsView
              mode="create"
              previewCode={createPreviewCode}
              onCancel={() => navigateTo('salas')}
              onSave={handleCreateCampaignSave}
            />
          )}

          {/* ==================== EDITAR / OPÇÕES DA SALA ==================== */}
          {section === 'room-edit' && editingRoom && (
            <RoomOptionsView
              mode="edit"
              room={editingRoom}
              onCancel={() => {
                setEditingRoomId(null);
                navigateTo('salas');
              }}
              onSave={handleEditRoomSave}
              onDelete={handleDeleteRoom}
            />
          )}

          {/* ==================== CONFIGURAÇÕES ==================== */}
          {section === 'configuracoes' && (
            <DashboardSettingsView
              initialCategory={settingsInitialCategory}
              firebaseUser={firebaseUser}
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
              onGoogleLogout={onGoogleLogout}
            />
          )}

          {/* ==================== FEEDBACK ==================== */}
          {section === 'feedback' && <DashboardFeedbackView firebaseUser={firebaseUser} />}
        </main>
      </div>
    </div>
  );
};
