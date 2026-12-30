import React, { useMemo, useState } from 'react';
import { AlertCircle, Crosshair, Flame, Shield, X } from 'lucide-react';
import {
  DAMAGE_TYPES,
  DAMAGE_TYPE_MAP,
  getSheetDefenseForDamageType,
  resolveEffectiveDamageMultiplier,
  type DamageTypeInputEntry,
} from '../utils/damageTargeting.ts';
import type {
  DamageDefenseType,
  DamageMultiplier,
  DamageTypeKey,
  MapToken,
} from '../types/vtt.ts';

interface DamageTargetPanelProps {
  tokens: MapToken[];
  attackerTokenId: string | null;
  targetTokenId: string | null;
  targetDefenses?: Partial<Record<DamageTypeKey, DamageDefenseType>> | null;
  sidebarOpen?: boolean;
  onChangeAttacker: (tokenId: string) => void;
  onChangeTarget: (tokenId: string) => void;
  onApply: (entries: DamageTypeInputEntry[]) => { ok: boolean; error?: string };
  onClose: () => void;
}

const MULTIPLIER_OPTIONS: Array<{ value: DamageMultiplier; label: string; title: string }> = [
  { value: 'normal', label: 'Normal', title: 'Dano normal (1×)' },
  { value: 'resist', label: '½', title: 'Resistência (metade do dano)' },
  { value: 'vuln', label: '2×', title: 'Vulnerabilidade (dobro do dano)' },
];

export const DamageTargetPanel: React.FC<DamageTargetPanelProps> = ({
  tokens,
  attackerTokenId,
  targetTokenId,
  targetDefenses,
  sidebarOpen = false,
  onChangeAttacker,
  onChangeTarget,
  onApply,
  onClose,
}) => {
  const selectableTokens = useMemo(() => tokens.filter((t) => !t.ehFonteDeLuz), [tokens]);
  const [selectedTypes, setSelectedTypes] = useState<DamageTypeKey[]>(['cortante']);
  const [values, setValues] = useState<Partial<Record<DamageTypeKey, string>>>({});
  const [multipliers, setMultipliers] = useState<Partial<Record<DamageTypeKey, DamageMultiplier>>>(
    {}
  );
  const [error, setError] = useState('');

  const targetToken = selectableTokens.find((t) => t.id === targetTokenId) || null;
  const attackerToken = selectableTokens.find((t) => t.id === attackerTokenId) || null;

  const toggleType = (key: DamageTypeKey) => {
    setError('');
    setSelectedTypes((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetTokenId) {
      setError('Escolha o token alvo antes de aplicar o dano.');
      return;
    }
    const entries: DamageTypeInputEntry[] = selectedTypes.map((type) => ({
      type,
      raw: values[type] || '',
      multiplier: multipliers[type] || 'normal',
    }));
    const result = onApply(entries);
    if (!result.ok) {
      setError(result.error || 'Não foi possível aplicar o dano.');
      return;
    }
    setError('');
    setValues({});
  };

  return (
    <div
      data-testid="damage-target-panel"
      role="dialog"
      aria-label="Aplicar dano por alvo"
      className={`fixed top-3 z-[65] w-[min(515px,calc(100vw-32px))] bg-[#211E18]/96 border border-[#C4A657]/75 rounded-2xl shadow-2xl overflow-hidden text-[#E8E1D2] transition-[left] duration-200 ${
        sidebarOpen
          ? 'left-1/2 -translate-x-1/2 lg:left-[calc(50%-125px)]'
          : 'left-1/2 -translate-x-1/2'
      }`}
    >
      {/* Compact Header */}
      <div className="px-3.5 py-2 bg-[#100F0D]/90 border-b border-[#373126] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-[#843F3A]/25 border border-[#843F3A]/70 flex items-center justify-center shrink-0">
            <Crosshair className="w-3.5 h-3.5 text-[#E3CB80]" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-xs font-bold tracking-wide text-[#E3CB80] truncate">
              Alvo &amp; Dano
            </h2>
            <p className="text-[10px] text-[#989080] truncate">
              Número fixo (12) ou fórmula de dado (2d6+4)
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel de dano"
          title="Fechar (ESC)"
          className="w-6 h-6 rounded-lg bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[#989080] hover:text-[#E8E1D2] flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col max-h-[min(460px,calc(100vh-90px))]"
      >
        <div className="p-3 space-y-2.5 overflow-y-auto rp-scroll flex-1 min-h-0">
        {/* Attacker -> Target selectors */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5">
          <label className="block space-y-0.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#989080]">
              Origem
            </span>
            <select
              aria-label="Token de origem"
              value={attackerTokenId || ''}
              onChange={(e) => onChangeAttacker(e.target.value)}
              className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-lg px-2 py-1 text-[11px] text-[#E8E1D2] focus:outline-none"
            >
              <option value="" disabled>
                Origem...
              </option>
              {selectableTokens.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>

          <span className="flex items-center justify-center pb-1 text-xs font-bold text-[#843F3A]">
            ➜
          </span>

          <label className="block space-y-0.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#989080]">
              Alvo
            </span>
            <select
              aria-label="Token alvo"
              value={targetTokenId || ''}
              onChange={(e) => onChangeTarget(e.target.value)}
              className="w-full bg-[#100F0D] border border-[#843F3A]/80 focus:border-[#E3CB80] rounded-lg px-2 py-1 text-[11px] text-[#E8E1D2] focus:outline-none"
            >
              <option value="" disabled>
                Alvo...
              </option>
              {selectableTokens.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Section 1: Tipo de dano checkboxes */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#E3CB80]">
              Tipo de dano
            </h3>
            <span className="text-[10px] font-mono text-[#989080]">
              {selectedTypes.length} selecionado{selectedTypes.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1">
            {DAMAGE_TYPES.map((dt) => {
              const checked = selectedTypes.includes(dt.key);
              const sheetDef = getSheetDefenseForDamageType(targetDefenses, dt.key);
              return (
                <label
                  key={dt.key}
                  data-testid={`damage-type-checkbox-${dt.key}`}
                  title={
                    sheetDef === 'imunidade'
                      ? `${dt.shortDesc} — Alvo IMUNE (0 dano)`
                      : sheetDef === 'resistencia'
                        ? `${dt.shortDesc} — Alvo RESISTENTE (½ dano)`
                        : dt.shortDesc
                  }
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors select-none ${
                    checked
                      ? 'bg-[#2C281F] border-[#C4A657] text-[#E8E1D2]'
                      : 'bg-[#100F0D]/80 border-[#373126] text-[#989080] hover:border-[#C4A657]/45 hover:text-[#E8E1D2]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleType(dt.key)}
                    className="accent-[#C4A657] w-3 h-3 rounded shrink-0 cursor-pointer"
                  />
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: dt.color }}
                  />
                  <span className="truncate font-medium flex-1">{dt.label}</span>
                  {sheetDef === 'imunidade' && (
                    <span className="text-[9px] font-mono font-bold px-1 rounded bg-[#C4A657]/25 text-[#E3CB80] shrink-0">
                      0
                    </span>
                  )}
                  {sheetDef === 'resistencia' && (
                    <span className="text-[9px] font-mono font-bold px-1 rounded bg-[#547C55]/30 text-[#8FD191] shrink-0">
                      ½
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        {/* Section 2: Dano — one dedicated input box per checked damage type */}
        <div className="space-y-1.5 pt-2 border-t border-[#373126]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#E8E1D2] flex items-center gap-1.5">
              <Flame className="w-3 h-3 text-[#843F3A]" />
              Dano
            </h3>
            {attackerToken && targetToken && attackerToken.id === targetToken.id && (
              <span className="text-[10px] text-[#E3CB80] truncate">
                Tokens diferentes exibem a linha no mapa
              </span>
            )}
          </div>

          {selectedTypes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#373126] bg-[#100F0D]/60 px-3 py-2 text-center text-[11px] text-[#989080]">
              Marque um ou mais tipos de dano acima para abrir os campos.
            </div>
          ) : (
            <div className="space-y-1.5">
              {selectedTypes.map((typeKey) => {
                const meta = DAMAGE_TYPE_MAP[typeKey];
                const manualMult = multipliers[typeKey] || 'normal';
                const sheetDef = getSheetDefenseForDamageType(targetDefenses, typeKey);
                const { effectiveMultiplier } = resolveEffectiveDamageMultiplier(
                  manualMult,
                  sheetDef
                );
                return (
                  <div
                    key={typeKey}
                    data-testid={`damage-input-row-${typeKey}`}
                    className="space-y-0.5"
                  >
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <span className="text-[11px] font-semibold flex items-center gap-1.5 text-[#E8E1D2] min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span className="truncate">{meta.label}</span>
                        {sheetDef === 'imunidade' && (
                          <span
                            data-testid={`damage-defense-badge-${typeKey}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#C4A657]/20 border border-[#C4A657]/70 text-[9px] font-bold text-[#E3CB80] shrink-0"
                          >
                            <Shield className="w-2.5 h-2.5" />
                            Imune (0)
                          </span>
                        )}
                        {sheetDef === 'resistencia' && (
                          <span
                            data-testid={`damage-defense-badge-${typeKey}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#547C55]/25 border border-[#547C55]/75 text-[9px] font-bold text-[#A5DBA7] shrink-0"
                          >
                            <Shield className="w-2.5 h-2.5" />
                            Resistência (½)
                          </span>
                        )}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {MULTIPLIER_OPTIONS.map((opt) => {
                          const isSelected =
                            sheetDef === 'imunidade'
                              ? false
                              : effectiveMultiplier === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={sheetDef === 'imunidade'}
                              title={
                                sheetDef === 'imunidade'
                                  ? 'Alvo é imune a este dano na ficha (0 dano)'
                                  : opt.title
                              }
                              onClick={() =>
                                setMultipliers((prev) => ({ ...prev, [typeKey]: opt.value }))
                              }
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                                isSelected
                                  ? opt.value === 'vuln'
                                    ? 'bg-[#843F3A] border-[#843F3A] text-[#E8E1D2]'
                                    : opt.value === 'resist'
                                      ? 'bg-[#547C55] border-[#547C55] text-[#E8E1D2]'
                                      : 'bg-[#C4A657] border-[#C4A657] text-[#100F0D]'
                                  : 'bg-[#100F0D] border-[#373126] text-[#989080] hover:text-[#E8E1D2]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <input
                      type="text"
                      data-testid={`damage-input-${typeKey}`}
                      aria-label={`Dano ${meta.label}`}
                      placeholder={`Ex.: 2d6+4 ou 10 (${meta.label})`}
                      value={values[typeKey] || ''}
                      onChange={(e) => {
                        setValues((prev) => ({ ...prev, [typeKey]: e.target.value }));
                        if (error) setError('');
                      }}
                      className="w-full bg-[#100F0D] border border-[#373126] focus:border-[#C4A657] rounded-xl px-3 py-1.5 text-xs font-mono text-[#E8E1D2] placeholder-[#989080]/60 focus:outline-none"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        </div>

        <div className="px-3 pb-3 pt-2 border-t border-[#373126] bg-[#211E18]/95 space-y-2 shrink-0">
          {error && (
            <div
              role="alert"
              className="flex items-center gap-1.5 text-[11px] text-[#E8E1D2] bg-[#843F3A]/30 border border-[#843F3A] rounded-xl px-2.5 py-1.5 font-medium"
            >
              <AlertCircle className="w-3.5 h-3.5 text-[#E8E1D2] shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Footer actions */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1 rounded-xl bg-[#2C281F] hover:bg-[#373126] border border-[#373126] text-[11px] font-semibold text-[#E8E1D2] transition-colors cursor-pointer"
            >
              Cancelar (ESC)
            </button>
            <button
              type="submit"
              data-testid="damage-apply-btn"
              disabled={selectedTypes.length === 0}
              className="px-3.5 py-1 rounded-xl bg-[#843F3A] hover:bg-[#9B4B45] disabled:opacity-45 disabled:cursor-not-allowed border border-[#C4A657]/40 text-[11px] font-bold text-[#E8E1D2] transition-colors cursor-pointer"
            >
              Aplicar Dano{targetToken ? ` em ${targetToken.nome}` : ''}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
