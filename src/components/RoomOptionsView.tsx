import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  compressRoomImageFile,
  type OwlbearRoomItem,
} from './OwlbearRoomsScreen.tsx';
import { SVG_CAMPAIGN_COVER } from '../data/initialCampaign.ts';
import { validateCoverImageFile } from '../utils/userPreferences.ts';

export const DEFAULT_MEDIEVAL_COVER_WEBP = '/assets/rollportal-default-cover.webp';
export const DEFAULT_MEDIEVAL_COVER_JPG = '/assets/rollportal-default-cover.jpg';

interface RoomOptionsViewProps {
  mode: 'create' | 'edit';
  room?: OwlbearRoomItem | null;
  previewCode?: string;
  onCancel: () => void;
  onSave: (payload: { nome: string; imagemMesaUrl: string }) => void;
  onDelete?: (roomId: string) => void;
}

export const RoomOptionsView: React.FC<RoomOptionsViewProps> = ({
  mode,
  room,
  previewCode,
  onCancel,
  onSave,
  onDelete,
}) => {
  const [nome, setNome] = useState<string>(mode === 'edit' && room ? room.nome : '');
  const [imagemUrl, setImagemUrl] = useState<string>(
    mode === 'edit' && room && room.imagemMesaUrl !== SVG_CAMPAIGN_COVER
      ? room.imagemMesaUrl
      : ''
  );
  const [error, setError] = useState<string>('');
  const [uploading, setUploading] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isPlayerRoom = mode === 'edit' && room?.papel === 'jogador';
  const displayCode = mode === 'edit' ? room?.codigo || '' : previewCode || '';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateCoverImageFile(file);
    if (!validation.ok) {
      setError(validation.error || 'Arquivo de imagem inválido.');
      return;
    }

    setError('');
    setUploading(true);
    try {
      const optimized = await compressRoomImageFile(file, 1080);
      setImagemUrl(optimized);
    } catch {
      setError('Não foi possível processar a imagem selecionada.');
    } finally {
      setUploading(false);
    }
  };

  const handleCopyCode = () => {
    if (!displayCode) return;
    try {
      navigator.clipboard?.writeText(displayCode);
    } catch {
      // ignore clipboard error in restricted iframes
    }
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nome.trim();
    if (!trimmed) {
      setError('Informe um nome para a campanha antes de salvar.');
      return;
    }
    setError('');
    onSave({ nome: trimmed, imagemMesaUrl: imagemUrl });
  };

  return (
    <div data-testid="room-options-view" className="w-full max-w-2xl mx-auto">
      <button
        type="button"
        onClick={onCancel}
        className="inline-flex items-center gap-1.5 text-sm text-[var(--rp-text-muted)] hover:text-[var(--rp-gold-light)] transition-colors mb-5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Voltar para Salas</span>
      </button>

      <header className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.02em] text-[var(--rp-text)]">
          {mode === 'create' ? 'Criar nova campanha' : 'Opções da sala'}
        </h1>
        <p className="mt-1.5 text-sm text-[var(--rp-text-muted)]">
          {mode === 'create'
            ? 'Defina o título e a imagem de capa da sua nova aventura como Mestre.'
            : isPlayerRoom
              ? 'Personalize o nome e a capa desta sala apenas na sua lista de aventuras.'
              : 'Atualize o nome e a imagem de capa da sua campanha.'}
        </p>
      </header>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg bg-[var(--rp-surface)] border border-[var(--rp-border)] p-5 sm:p-7 space-y-6"
      >
        {/* Nome da campanha */}
        <div>
          <label
            htmlFor="rp-room-name-input"
            className="block text-sm font-medium text-[var(--rp-text)] mb-2"
          >
            Nome da campanha
          </label>
          <input
            id="rp-room-name-input"
            data-testid="room-options-name-input"
            type="text"
            value={nome}
            onChange={(e) => {
              setNome(e.target.value);
              if (error) setError('');
            }}
            placeholder="Ex.: Crônicas de Valen"
            maxLength={80}
            className="w-full rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] focus:border-[var(--rp-gold)] px-3.5 py-2.5 text-sm text-[var(--rp-text)] placeholder:text-[var(--rp-text-muted)]/60 outline-none transition-colors"
          />
        </div>

        {/* Código da sala */}
        {displayCode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] px-4 py-3">
            <div>
              <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--rp-text-muted)]">
                Código da sala
              </div>
              <div className="mt-0.5 font-mono text-base font-semibold tracking-[0.12em] text-[var(--rp-gold-light)]">
                {displayCode}
              </div>
            </div>
            <button
              type="button"
              onClick={handleCopyCode}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                copiedCode
                  ? 'bg-[#547C55]/20 border-[#547C55] text-[#C8E4C9]'
                  : 'bg-[var(--rp-surface-2)] hover:bg-[#363126] border-[var(--rp-border)] text-[var(--rp-text)]'
              }`}
            >
              {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? 'Copiado' : 'Copiar código'}</span>
            </button>
          </div>
        )}

        {/* Imagem da sala (16:9) */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-sm font-medium text-[var(--rp-text)]">Imagem de capa</span>
            <span className="text-xs text-[var(--rp-text-muted)]">Proporção 16:9 · PNG, JPEG ou WebP</span>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-md border border-[var(--rp-border)] bg-[var(--rp-bg)]">
            {imagemUrl ? (
              <img
                src={imagemUrl}
                alt="Pré-visualização da capa da campanha"
                className="w-full h-full object-cover object-center"
              />
            ) : (
              <picture className="w-full h-full block">
                <source srcSet={DEFAULT_MEDIEVAL_COVER_WEBP} type="image/webp" />
                <img
                  src={DEFAULT_MEDIEVAL_COVER_JPG}
                  alt="Capa padrão medieval do RollPortal"
                  className="w-full h-full object-cover object-center"
                />
              </picture>
            )}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 to-transparent pointer-events-none"
            />
            <div className="absolute bottom-2.5 left-3 flex items-center gap-1.5 text-xs text-[#E8E1D2]/90">
              <ImageIcon className="w-3.5 h-3.5 text-[var(--rp-gold)]" />
              <span>{imagemUrl ? 'Imagem personalizada' : 'Capa padrão RollPortal'}</span>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--rp-surface-2)] hover:bg-[#383327] border border-[var(--rp-border)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--rp-text)] transition-colors cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-4 h-4 text-[var(--rp-gold)]" />
              <span>{uploading ? 'Processando...' : 'Alterar imagem'}</span>
            </button>

            <button
              type="button"
              onClick={() => setImagemUrl('')}
              disabled={!imagemUrl}
              className="inline-flex items-center gap-2 rounded-md bg-transparent hover:bg-[var(--rp-surface-2)] border border-[var(--rp-border)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--rp-text-muted)] hover:text-[var(--rp-text)] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restaurar</span>
            </button>
          </div>
        </div>

        {/* Erro de validação */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md bg-[#843F3A]/20 border border-[#843F3A] px-3.5 py-2.5 text-xs text-[#F2D5D2]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#E18E87]" />
            <span>{error}</span>
          </div>
        )}

        {/* Rodapé com exclusão (modo edição) e ações principais */}
        <div className="pt-4 border-t border-[var(--rp-border)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            {mode === 'edit' && room && onDelete && (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="room-options-confirm-delete"
                    onClick={() => onDelete(room.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#843F3A] hover:bg-[#994A44] px-3 py-2 text-xs font-semibold text-[#F8EFEF] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirmar exclusão</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-md border border-[var(--rp-border)] px-3 py-2 text-xs text-[var(--rp-text-muted)] hover:text-[var(--rp-text)] transition-colors cursor-pointer"
                  >
                    Manter
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="room-options-delete-btn"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#843F3A]/70 hover:bg-[#843F3A]/20 px-3 py-2 text-xs font-medium text-[#E4A7A1] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isPlayerRoom ? 'Remover da minha lista' : 'Excluir sala'}</span>
                </button>
              )
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-md bg-[var(--rp-surface-2)] hover:bg-[#383327] border border-[var(--rp-border)] px-4 py-2.5 text-sm font-medium text-[var(--rp-text)] transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              data-testid="room-options-save-btn"
              className="rounded-md bg-[var(--rp-gold)] hover:bg-[var(--rp-gold-light)] text-[#16130E] font-semibold px-5 py-2.5 text-sm transition-colors cursor-pointer"
            >
              {mode === 'create' ? 'Criar campanha' : 'Salvar campanha'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
