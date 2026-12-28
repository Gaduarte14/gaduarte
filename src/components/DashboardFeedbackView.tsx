import React, { useState } from 'react';
import { Check, Copy, Info, Send } from 'lucide-react';
import type { FirebaseUser } from '../firebase.ts';

type FeedbackCategory = 'Sugestão' | 'Erro' | 'Outro';

interface DashboardFeedbackViewProps {
  firebaseUser?: FirebaseUser | null;
}

const FEEDBACK_CATEGORIES: FeedbackCategory[] = ['Sugestão', 'Erro', 'Outro'];

export const DashboardFeedbackView: React.FC<DashboardFeedbackViewProps> = ({
  firebaseUser,
}) => {
  const [category, setCategory] = useState<FeedbackCategory>('Sugestão');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [copiedReport, setCopiedReport] = useState<boolean>(false);

  const hasContent = title.trim().length > 0 && description.trim().length > 0;

  const handleCopyReport = () => {
    if (!hasContent) return;
    const report = [
      `[RollPortal Feedback — ${category}]`,
      `Título: ${title.trim()}`,
      `Conta: ${firebaseUser?.email || 'Não identificada'}`,
      `Versão: 1.0.0`,
      '',
      description.trim(),
    ].join('\n');

    try {
      navigator.clipboard?.writeText(report);
    } catch {
      // ignore clipboard errors
    }
    setCopiedReport(true);
    window.setTimeout(() => setCopiedReport(false), 2400);
  };

  return (
    <div data-testid="dashboard-feedback-view" className="w-full max-w-2xl mx-auto">
      <header className="mb-6">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-[0.02em] text-[var(--rp-text)]">
          Enviar feedback
        </h1>
        <p className="mt-1.5 text-sm text-[var(--rp-text-muted)]">
          Ajude a melhorar o RollPortal relatando erros ou enviando sugestões para a plataforma.
        </p>
      </header>

      <div className="rounded-lg bg-[var(--rp-surface)] border border-[var(--rp-border)] p-5 sm:p-7 space-y-6">
        {/* Aviso transparente sobre integração real de recebimento */}
        <div
          role="status"
          data-testid="feedback-backend-notice"
          className="flex items-start gap-3 rounded-md bg-[var(--rp-bg)] border border-[var(--rp-gold)]/35 px-4 py-3.5 text-xs sm:text-sm text-[var(--rp-text-muted)]"
        >
          <Info className="w-4 h-4 text-[var(--rp-gold)] shrink-0 mt-0.5" />
          <div>
            <span className="font-medium text-[var(--rp-text)]">
              Canal de envio automático pendente de configuração.
            </span>{' '}
            O recebimento direto no servidor ainda não está habilitado nas regras do banco de dados.
            Você pode preencher o formulário abaixo e copiar o relatório formatado para compartilhar
            com a equipe.
          </div>
        </div>

        {/* Categoria */}
        <div>
          <span className="block text-sm font-medium text-[var(--rp-text)] mb-2">Categoria</span>
          <div className="grid grid-cols-3 gap-2.5">
            {FEEDBACK_CATEGORIES.map((cat) => {
              const selected = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-testid={`feedback-cat-${cat}`}
                  onClick={() => setCategory(cat)}
                  className={`rounded-md border px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[var(--rp-surface-2)] border-[var(--rp-gold)] text-[var(--rp-gold-light)]'
                      : 'bg-[var(--rp-bg)] border-[var(--rp-border)] text-[var(--rp-text-muted)] hover:text-[var(--rp-text)]'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        {/* Título */}
        <div>
          <label
            htmlFor="rp-feedback-title"
            className="block text-sm font-medium text-[var(--rp-text)] mb-2"
          >
            Título
          </label>
          <input
            id="rp-feedback-title"
            data-testid="feedback-title-input"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Resumo da sua sugestão ou erro"
            maxLength={120}
            className="w-full rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] focus:border-[var(--rp-gold)] px-3.5 py-2.5 text-sm text-[var(--rp-text)] placeholder:text-[var(--rp-text-muted)]/60 outline-none transition-colors"
          />
        </div>

        {/* Descrição */}
        <div>
          <label
            htmlFor="rp-feedback-description"
            className="block text-sm font-medium text-[var(--rp-text)] mb-2"
          >
            Descrição
          </label>
          <textarea
            id="rp-feedback-description"
            data-testid="feedback-desc-input"
            rows={5}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descreva os detalhes da sua sugestão ou os passos para reproduzir o problema..."
            maxLength={2000}
            className="w-full rounded-md bg-[var(--rp-bg)] border border-[var(--rp-border)] focus:border-[var(--rp-gold)] px-3.5 py-2.5 text-sm text-[var(--rp-text)] placeholder:text-[var(--rp-text-muted)]/60 outline-none transition-colors resize-y"
          />
        </div>

        {/* Ações */}
        <div className="pt-2 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            data-testid="feedback-copy-btn"
            disabled={!hasContent}
            onClick={handleCopyReport}
            className={`inline-flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              copiedReport
                ? 'bg-[#547C55]/20 border-[#547C55] text-[#C8E4C9]'
                : 'bg-[var(--rp-surface-2)] hover:bg-[#383327] border-[var(--rp-border)] text-[var(--rp-text)]'
            }`}
          >
            {copiedReport ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedReport ? 'Relatório copiado' : 'Copiar relatório'}</span>
          </button>

          <button
            type="button"
            disabled
            title="Envio direto indisponível até a configuração do endpoint/regras de recebimento"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--rp-gold)]/45 text-[#16130E] font-semibold px-5 py-2.5 text-sm opacity-60 cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
            <span>Enviar feedback</span>
          </button>
        </div>
      </div>
    </div>
  );
};
