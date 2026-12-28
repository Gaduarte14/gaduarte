import React, { useState } from 'react';
import {
  Shield,
  Heart,
  Sparkles,
  UserPlus,
  Play,
  BookOpen,
  Users,
  Trash2,
  Edit3,
  Download,
  Upload,
  Eye,
  Flame,
  Swords,
  CheckCircle2,
  Image as ImageIcon,
  ArrowLeft,
  Copy,
  KeyRound,
  Lock,
  Unlock,
} from 'lucide-react';
import type { CampaignState, CharacterSheet } from '../types/vtt.ts';
import {
  calculateAbilityModifier,
  calculateInitiativeModifier,
  formatModifier,
  syncCampaignCharacterNames,
} from '../utils/dndRules.ts';
import {
  canUserOpenCharacterSheet,
  canUserSelectCharacterSheet,
  isSheetOccupiedByAnotherPlayer,
} from '../utils/roomAccessEngine.ts';
import {
  SVG_CAMPAIGN_COVER,
  SVG_TOKEN_ELARA,
  SVG_TOKEN_THORIN,
  SVG_TOKEN_GOBLIN,
} from '../data/initialCampaign.ts';

interface CampaignHubModalProps {
  campaign: CampaignState;
  sessionId: string;
  activeSheetId: string;
  userRole: 'mestre' | 'jogador';
  userName: string;
  sheetClaimError?: string;
  onChangeUserName: (name: string) => void;
  onUpdateCampaignMeta: (nomeCampanha: string, capaCampanhaUrl?: string) => void;
  onSelectSheet: (sheetId: string) => void;
  onReleaseSheetLock?: (sheetId: string) => void;
  onOpenFullSheet: (sheetId: string) => void;
  onCreateCharacter: (newSheet: CharacterSheet, addTokenToMap: boolean) => void;
  onDeleteCharacter: (sheetId: string) => void;
  onAddCampaignNameOnly: (name: string) => void;
  onRemoveCampaignName: (name: string) => void;
  onEnterTabletop: () => void;
  onBackToRooms?: () => void;
  onImportCampaignJson: (state: CampaignState) => void;
}

const PRESET_AVATARS = [
  { label: 'Mago Arcano', url: SVG_TOKEN_ELARA, color: '#C4A657' },
  { label: 'Paladino / Guerreiro', url: SVG_TOKEN_THORIN, color: '#547C55' },
  { label: 'Criatura / Goblin', url: SVG_TOKEN_GOBLIN, color: '#843F3A' },
];

export const CampaignHubModal: React.FC<CampaignHubModalProps> = ({
  campaign,
  sessionId,
  activeSheetId,
  userRole,
  userName,
  sheetClaimError,
  onChangeUserName,
  onUpdateCampaignMeta,
  onSelectSheet,
  onReleaseSheetLock,
  onOpenFullSheet,
  onCreateCharacter,
  onDeleteCharacter,
  onAddCampaignNameOnly,
  onRemoveCampaignName,
  onEnterTabletop,
  onBackToRooms,
  onImportCampaignJson,
}) => {
  const [nomePersonagem, setNomePersonagem] = useState('');
  const [classeNivel, setClasseNivel] = useState('Guerreiro 1');
  const [raca, setRaca] = useState('Humano');
  const [antecedente, setAntecedente] = useState('Aventureiro');
  const [pvMaximo, setPvMaximo] = useState(12);
  const [classeArmadura, setClasseArmadura] = useState(16);
  const [forca, setForca] = useState(15);
  const [destreza, setDestreza] = useState(14);
  const [constituicao, setConstituicao] = useState(14);
  const [inteligencia, setInteligencia] = useState(10);
  const [sabedoria, setSabedoria] = useState(12);
  const [carisma, setCarisma] = useState(10);
  const [presetIdx, setPresetIdx] = useState(0);
  const [customAvatarUrl, setCustomAvatarUrl] = useState('');
  const [addTokenToMap, setAddTokenToMap] = useState(true);
  const [formError, setFormError] = useState('');
  const [novoNomeCampanhaRapido, setNovoNomeCampanhaRapido] = useState('');
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);

  const handleCopyHubRoomCode = () => {
    try {
      navigator.clipboard?.writeText(campaign.codigoSala);
    } catch {
      // ignore clipboard errors
    }
    setCopiedRoomCode(true);
    window.setTimeout(() => setCopiedRoomCode(false), 1800);
  };

  // Lossless image upload for Campaign Cover Banner
  const handleCampaignCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onUpdateCampaignMeta(campaign.nomeCampanha, reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Lossless image upload for character avatar
  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomAvatarUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQuickCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nomePersonagem.trim()) {
      setFormError('Informe o nome do personagem para adicioná-lo à campanha.');
      return;
    }
    setFormError('');

    const chosenPreset = PRESET_AVATARS[presetIdx] || PRESET_AVATARS[0];
    const finalAvatar = customAvatarUrl || chosenPreset.url;
    const parsedLevel = parseInt(classeNivel.replace(/\D+/g, ''), 10) || 1;
    const profBonus = Math.ceil(Math.max(1, parsedLevel) / 4) + 1;

    const newSheet: CharacterSheet = {
      id: `char-${Date.now()}`,
      nomePersonagem: nomePersonagem.trim(),
      classeNivel: classeNivel.trim() || 'Aventureiro 1',
      nivel: parsedLevel,
      antecedente: antecedente.trim() || 'Forasteiro',
      nomeJogador: userName.replace(/\s*\(you\)\s*/i, '').trim() || 'Jogador',
      raca: raca.trim() || 'Humano',
      tendencia: 'Neutro',
      experiencia: 0,
      inspiracao: false,
      bonusProficiencia: profBonus,
      classeArmadura: Number(classeArmadura) || 14,
      iniciativaBonusExtra: 0,
      deslocamento: '9m',
      pvMaximo: Number(pvMaximo) || 10,
      pvAtual: Number(pvMaximo) || 10,
      pvTemporario: 0,
      dadosVidaTotal: `${parsedLevel}d10`,
      dadosVidaRestantes: parsedLevel,
      sucessosMorte: 0,
      fracassosMorte: 0,
      atributos: {
        forca: Number(forca) || 10,
        destreza: Number(destreza) || 10,
        constituicao: Number(constituicao) || 10,
        inteligencia: Number(inteligencia) || 10,
        sabedoria: Number(sabedoria) || 10,
        carisma: Number(carisma) || 10,
      },
      salvaguardasProficiencia: {
        forca: true,
        destreza: false,
        constituicao: true,
        inteligencia: false,
        sabedoria: false,
        carisma: false,
      },
      periciasProficiencia: {
        acrobacia: false,
        arcanismo: false,
        atletismo: true,
        atuacao: false,
        blefar: false,
        furtividade: false,
        historia: false,
        intimidacao: false,
        intuicao: false,
        investigacao: false,
        lidarComAnimais: false,
        medicina: false,
        natureza: false,
        percepcao: true,
        persuasao: false,
        prestidigitacao: false,
        religiao: false,
        sobrevivencia: true,
      },
      ataques: [
        {
          id: `atk-${Date.now()}`,
          nome: 'Arma Principal',
          bonusAtaque: formatModifier(calculateAbilityModifier(Number(forca) || 10) + profBonus),
          danoFormula: `1d8${formatModifier(calculateAbilityModifier(Number(forca) || 10))}`,
          tipoDano: 'Cortante',
          alcance: '1,5m',
        },
      ],
      macros: [
        {
          id: `mac-${Date.now()}`,
          nome: 'Ataque Padrão',
          formula: `1d20+{forca_mod}+{proficiencia} # Ataque Principal`,
          danoFormula: `1d8+{forca_mod}`,
          descricao: 'Ataque corpo a corpo com arma equipada.',
          privadoPadrao: false,
        },
      ],
      moedas: { pc: 0, pp: 10, pe: 0, po: 50, pl: 0 },
      inventario: [
        { id: `inv-${Date.now()}`, nome: 'Pacote de Explorador', quantidade: 1, peso: '5 kg', equipado: true },
      ],
      idiomasProficiencias: 'Comum · Armas Simples e Marciais',
      caracteristicasHabilidades: 'Retomar o Fôlego (1d10 + Nível)',
      tracosPersonalidade: 'Sempre alerta nos corredores subterrâneos.',
      ideais: 'Coragem diante do desconhecido.',
      ligacoes: 'Companheiro jurado da expedição de Tarsakh.',
      defeitos: 'Impulsivo em combate.',
      idade: '25 anos',
      altura: '1,78 m',
      pesoCorp: '75 kg',
      olhos: 'Castanhos',
      pele: 'Clara',
      cabelos: 'Escuros',
      aparenciaUrl: finalAvatar,
      historiaPersonagem: 'Criado na tela inicial da campanha e pronto para a aventura.',
      aliadosOrganizacoes: 'Grupo da Campanha Ativa',
      simboloNome: 'Brasão do Aventureiro',
      tesouro: 'Relíquia de Família',
      classeConjurador: '',
      habilidadeChaveConjuracao: 'inteligencia',
      espacosMagia: {},
      magias: [],
      corToken: chosenPreset.color,
      avatarUrl: finalAvatar,
      visaoAlcanceQuadrados: 6,
      luzAlcanceQuadrados: 4,
      atualizadoEm: Date.now(),
    };

    onCreateCharacter(newSheet, userRole === 'mestre' ? addTokenToMap : false);
    setNomePersonagem('');
    setCustomAvatarUrl('');
  };

  const handleExportJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(campaign, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = `rollportal-campanha-${campaign.codigoSala}.json`;
    a.click();
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed && Array.isArray(parsed.fichas)) {
          onImportCampaignJson(parsed);
        }
      } catch (err) {
        console.error('Erro ao importar JSON da campanha:', err);
      }
    };
    reader.readAsText(file);
  };

  const allCampaignNames = syncCampaignCharacterNames(campaign.nomesCampanha || [], campaign.fichas);
  const coverImage =
    campaign.capaCampanhaUrl && campaign.capaCampanhaUrl !== SVG_CAMPAIGN_COVER
      ? campaign.capaCampanhaUrl
      : '/assets/rollportal-default-cover.webp';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#100F0D]/95 overflow-y-auto flex items-start justify-center p-4 md:p-6 text-[#E8E1D2] rp-scroll"
      role="dialog"
      aria-label="Central da Campanha e Criador Rápido de Fichas"
    >
      <div className="w-full max-w-7xl bg-[#161410] border border-[#373126] rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden my-auto">
        {/* Campaign Cover Photo Banner + Editable Campaign Name */}
        <div className="relative h-52 md:h-60 w-full overflow-hidden border-b border-[#373126]">
          <img
            src={coverImage}
            alt={campaign.nomeCampanha}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#100F0D] via-[#100F0D]/70 to-[#100F0D]/25" />

          {/* Top-Left Back to Rooms Button */}
          {onBackToRooms && (
            <div className="absolute top-4 left-5 flex items-center gap-2">
              <button
                type="button"
                data-testid="back-to-rooms-btn"
                onClick={onBackToRooms}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#100F0D]/80 hover:bg-[#2C281F] text-xs font-semibold text-[#E8E1D2] border border-[#373126] hover:border-[#C4A657] transition-colors cursor-pointer shadow-lg whitespace-nowrap"
                title="Voltar para a tela inicial de Salas (Mestre / Jogador)"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#C4A657]" />
                <span>Voltar às salas</span>
              </button>
            </div>
          )}

          {/* Top-Right Cover Photo Upload Button */}
          <div className="absolute top-4 right-5 flex items-center gap-2">
            {userRole === 'mestre' && (
              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#100F0D]/80 hover:bg-[#2C281F] text-xs font-semibold text-[#E8E1D2] border border-[#373126] hover:border-[#C4A657] transition-colors cursor-pointer shadow-lg whitespace-nowrap">
                <ImageIcon className="w-3.5 h-3.5 text-[#C4A657]" />
                Trocar Foto de Capa da Campanha
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleCampaignCoverUpload}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Bottom Overlay inside Cover: Prominent Room Code + Editable Campaign Name + Controls */}
          <div className="absolute bottom-0 inset-x-0 px-6 py-4 flex flex-col gap-2.5">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <div
                  data-testid="hub-room-code-badge"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#211E18]/95 border border-[#C4A657]/55 text-xs font-mono font-bold text-[#E3CB80] shadow-lg"
                >
                  <KeyRound className="w-3.5 h-3.5 text-[#C4A657]" />
                  <span>CÓDIGO DA SALA: {campaign.codigoSala}</span>
                </div>
                <button
                  type="button"
                  data-testid="hub-copy-room-code-btn"
                  onClick={handleCopyHubRoomCode}
                  title="Copiar código exclusivo desta sala para enviar aos jogadores"
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold shadow transition-colors cursor-pointer whitespace-nowrap ${
                    copiedRoomCode
                      ? 'bg-[#547C55] text-[#E8E1D2] border border-[#547C55]'
                      : 'bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D]'
                  }`}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedRoomCode ? '✓ Código Copiado!' : 'Copiar Código'}</span>
                </button>
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <input
                  type="text"
                  aria-label="Nome da Campanha"
                  readOnly={userRole !== 'mestre'}
                  value={campaign.nomeCampanha}
                  onChange={(e) => onUpdateCampaignMeta(e.target.value, campaign.capaCampanhaUrl)}
                  placeholder="Digite o nome da campanha..."
                  className="w-full text-xl md:text-2xl font-bold tracking-tight text-[#E8E1D2] bg-transparent border-b border-transparent hover:border-[#373126] focus:border-[#E3CB80] focus:outline-none"
                  style={{ fontFamily: 'Cinzel, serif' }}
                />
                {userRole === 'mestre' && <Edit3 className="w-4 h-4 text-[#989080] shrink-0" />}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Player Name & Fixed Room Role Badge (Creator = Mestre, Joined via Code = Jogador) */}
              <div className="flex items-center gap-2 bg-[#211E18]/95 border border-[#373126] rounded-lg px-3 py-1.5">
                <label htmlFor="hub-user-name" className="text-xs text-[#989080] whitespace-nowrap">
                  Seu Nome:
                </label>
                <input
                  id="hub-user-name"
                  type="text"
                  value={userName}
                  onChange={(e) => onChangeUserName(e.target.value)}
                  className="bg-transparent text-xs font-medium text-[#E8E1D2] focus:outline-none w-28 border-b border-[#373126] focus:border-[#E3CB80]"
                />
                <span
                  data-testid="hub-fixed-role-badge"
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md whitespace-nowrap ml-1 border ${
                    userRole === 'mestre'
                      ? 'bg-[#C4A657]/15 border-[#C4A657]/55 text-[#E3CB80]'
                      : 'bg-[#547C55]/20 border-[#547C55]/60 text-[#C5E2C6]'
                  }`}
                >
                  {userRole === 'mestre' ? '👑 Mestre (Criador da Sala)' : '🛡️ Jogador'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {userRole === 'mestre' && (
                  <>
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8E1D2] bg-[#211E18]/95 hover:bg-[#2C281F] border border-[#373126] hover:border-[#C4A657]/60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      title="Exportar backup JSON para salvar ou hospedar no GitHub"
                    >
                      <Download className="w-3.5 h-3.5 text-[#C4A657]" />
                      Exportar JSON
                    </button>

                    <label className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E8E1D2] bg-[#211E18]/95 hover:bg-[#2C281F] border border-[#373126] hover:border-[#C4A657]/60 rounded-lg transition-colors cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5 text-[#C4A657]" />
                      Importar JSON
                      <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
                    </label>
                  </>
                )}

                <button
                  type="button"
                  data-start="true"
                  onClick={onEnterTabletop}
                  className="flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#100F0D] bg-[#C4A657] hover:bg-[#E3CB80] rounded-lg shadow-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Entrar na Mesa Tática
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Main 3-Column Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 p-6 bg-[#100F0D]/60">
          {/* Left Column (4 cols): Quick Character Creator */}
          <div className="lg:col-span-4 bg-[#211E18] border border-[#373126] rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4 pb-3 border-b border-[#373126]">
                <h2 className="font-display text-base font-semibold text-[#E8E1D2] flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#C4A657] shrink-0" />
                  <span>Criar Ficha Rápida (D&D 5e)</span>
                </h2>
                <span className="text-xs text-[#989080]">Sincroniza na Mesa</span>
              </div>

              <form onSubmit={handleQuickCreateSubmit} className="space-y-3.5">
                <div>
                  <label htmlFor="quick-char-name" className="block text-xs font-medium text-[#E8E1D2] mb-1">
                    Nome do Personagem *
                  </label>
                  <input
                    id="quick-char-name"
                    type="text"
                    placeholder="Ex: Lyra Vento Estelar"
                    value={nomePersonagem}
                    onChange={(e) => {
                      setNomePersonagem(e.target.value);
                      if (formError) setFormError('');
                    }}
                    className="w-full px-3 py-2 text-sm bg-[#2C281F] border border-[#373126] rounded-lg text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none focus:border-[#E3CB80] transition-colors"
                  />
                  {formError && (
                    <p role="alert" className="text-xs text-[#E39A94] mt-1.5 font-medium">
                      {formError}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="quick-char-class" className="block text-xs font-medium text-[#989080] mb-1">
                      Classe & Nível
                    </label>
                    <input
                      id="quick-char-class"
                      type="text"
                      value={classeNivel}
                      onChange={(e) => setClasseNivel(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-[#2C281F] border border-[#373126] rounded-lg text-[#E8E1D2] focus:outline-none focus:border-[#E3CB80] transition-colors"
                    />
                  </div>
                  <div>
                    <label htmlFor="quick-char-race" className="block text-xs font-medium text-[#989080] mb-1">
                      Raça / Origem
                    </label>
                    <input
                      id="quick-char-race"
                      type="text"
                      value={raca}
                      onChange={(e) => setRaca(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-[#2C281F] border border-[#373126] rounded-lg text-[#E8E1D2] focus:outline-none focus:border-[#E3CB80] transition-colors"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="quick-char-bg" className="block text-xs font-medium text-[#989080] mb-1">
                      Antecedente
                    </label>
                    <input
                      id="quick-char-bg"
                      type="text"
                      value={antecedente}
                      onChange={(e) => setAntecedente(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#2C281F] border border-[#373126] rounded-lg text-[#E8E1D2] focus:outline-none focus:border-[#E3CB80] transition-colors"
                    />
                  </div>
                  <div>
                    <label htmlFor="quick-char-hp" className="block text-xs font-medium text-[#989080] mb-1">
                      PV Totais
                    </label>
                    <input
                      id="quick-char-hp"
                      type="number"
                      value={pvMaximo}
                      onChange={(e) => setPvMaximo(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#2C281F] border border-[#373126] rounded-lg text-[#E8E1D2] focus:outline-none focus:border-[#E3CB80] transition-colors"
                    />
                  </div>
                  <div>
                    <label htmlFor="quick-char-ac" className="block text-xs font-medium text-[#989080] mb-1">
                      CA (Armadura)
                    </label>
                    <input
                      id="quick-char-ac"
                      type="number"
                      value={classeArmadura}
                      onChange={(e) => setClasseArmadura(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-[#2C281F] border border-[#373126] rounded-lg text-[#E8E1D2] focus:outline-none focus:border-[#E3CB80] transition-colors"
                    />
                  </div>
                </div>

                {/* 6 Core Attributes */}
                <div>
                  <span className="block text-xs font-medium text-[#989080] mb-1.5">
                    Atributos Base (Calcula Modificadores e {'{iniciativa}'} Automaticamente)
                  </span>
                  <div className="grid grid-cols-6 gap-1.5">
                    {[
                      { label: 'FOR', val: forca, set: setForca },
                      { label: 'DES', val: destreza, set: setDestreza },
                      { label: 'CON', val: constituicao, set: setConstituicao },
                      { label: 'INT', val: inteligencia, set: setInteligencia },
                      { label: 'SAB', val: sabedoria, set: setSabedoria },
                      { label: 'CAR', val: carisma, set: setCarisma },
                    ].map((attr) => {
                      const mod = calculateAbilityModifier(attr.val);
                      return (
                        <div key={attr.label} className="bg-[#2C281F] border border-[#373126] rounded-lg p-1.5 text-center">
                          <div className="text-[10px] font-bold text-[#989080]">{attr.label}</div>
                          <input
                            type="number"
                            aria-label={`Atributo ${attr.label}`}
                            value={attr.val}
                            onChange={(e) => attr.set(Number(e.target.value))}
                            className="w-full text-center text-xs font-mono font-bold text-[#E8E1D2] bg-transparent focus:outline-none my-0.5 tabular-nums"
                          />
                          <div className="text-[10px] font-mono font-semibold text-[#C4A657] tabular-nums">
                            {formatModifier(mod)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Avatar & Lossless Upload */}
                <div>
                  <span className="block text-xs font-medium text-[#989080] mb-1.5">
                    Ícone do Token / Retrato (Sem perda de qualidade)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {PRESET_AVATARS.map((preset, idx) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setPresetIdx(idx);
                          setCustomAvatarUrl('');
                        }}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                          presetIdx === idx && !customAvatarUrl
                            ? 'border-[#E3CB80] bg-[#C4A657]/18 text-[#E8E1D2] font-medium'
                            : 'border-[#373126] bg-[#2C281F] text-[#989080] hover:text-[#E8E1D2] hover:border-[#C4A657]/50'
                        }`}
                      >
                        <img src={preset.url} alt={preset.label} className="w-5 h-5 rounded-full shrink-0" />
                        <span className="whitespace-nowrap">{preset.label.split(' ')[0]}</span>
                      </button>
                    ))}
                    <label className="px-2.5 py-1.5 rounded-lg border border-dashed border-[#373126] hover:border-[#E3CB80] bg-[#2C281F]/60 text-xs text-[#E8E1D2] hover:text-[#E3CB80] cursor-pointer whitespace-nowrap transition-colors">
                      Upload PNG/SVG
                      <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                {userRole === 'mestre' && (
                  <label className="flex items-center gap-2 text-xs text-[#E8E1D2] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={addTokenToMap}
                      onChange={(e) => setAddTokenToMap(e.target.checked)}
                      className="rounded border-[#373126] accent-[#C4A657]"
                    />
                    <span>Posicionar token automaticamente no mapa tático ativo</span>
                  </label>
                )}

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 bg-[#C4A657] hover:bg-[#E3CB80] text-[#100F0D] font-semibold text-xs rounded-lg shadow transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Criar Ficha e Adicionar à Campanha</span>
                </button>
              </form>
            </div>
          </div>

          {/* Center Column (5 cols): Saved Character Sheets List (1 Player per Sheet & Exclusive Vision/Sheet Selection) */}
          <div className="lg:col-span-5 bg-[#211E18] border border-[#373126] rounded-xl p-5 flex flex-col">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-2 pb-3 border-b border-[#373126]">
              <h2 className="font-display text-base font-semibold text-[#E8E1D2] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#C4A657] shrink-0" />
                <span>
                  Fichas de Personagens Salvas (
                  {
                    campaign.fichas.filter(
                      (f) => !f.ehMestreOculto || userRole === 'mestre'
                    ).length
                  }
                  )
                </span>
              </h2>
              <span className="text-xs text-[#C4A657] font-medium">
                1 Jogador por Ficha · Define seu Token
              </span>
            </div>

            <p className="text-xs text-[#989080] mb-3">
              {userRole === 'mestre'
                ? 'Como Mestre, você visualiza e gerencia todas as fichas da mesa.'
                : 'Selecione sua ficha abaixo. Ela define seu token e visão na mesa, e você verá exclusivamente a ficha selecionada.'}
            </p>

            {sheetClaimError && (
              <div
                role="alert"
                className="mb-3 px-3 py-2 rounded-lg bg-[#843F3A]/25 border border-[#843F3A] text-xs text-[#F2D2CF] font-medium"
              >
                {sheetClaimError}
              </div>
            )}

            <div className="space-y-3 overflow-y-auto max-h-[420px] pr-1 rp-scroll">
              {campaign.fichas
                .filter((f) => !f.ehMestreOculto || userRole === 'mestre')
                .map((ficha) => {
                  const isSelected = ficha.id === activeSheetId;
                  const initMod = calculateInitiativeModifier(ficha);
                  const isOccupiedByOther =
                    userRole === 'jogador' &&
                    isSheetOccupiedByAnotherPlayer(ficha, sessionId);
                  const canSelect = canUserSelectCharacterSheet(
                    ficha,
                    userRole,
                    sessionId
                  );
                  const canOpenSheet = canUserOpenCharacterSheet(
                    ficha,
                    userRole,
                    activeSheetId,
                    sessionId
                  );

                  return (
                    <div
                      key={ficha.id}
                      data-testid={`saved-sheet-card-${ficha.id}`}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        isOccupiedByOther
                          ? 'bg-[#2C281F]/45 border-[#843F3A]/60 opacity-80'
                          : isSelected
                            ? 'bg-[#2C281F] border-[#C4A657]'
                            : 'bg-[#2C281F]/55 border-[#373126] hover:border-[#C4A657]/55'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={ficha.avatarUrl || SVG_TOKEN_ELARA}
                            alt={ficha.nomePersonagem}
                            className="w-12 h-12 rounded-full object-cover border-2 shrink-0 bg-[#100F0D]"
                            style={{ borderColor: isSelected ? '#E3CB80' : '#C4A657' }}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-[#E8E1D2] truncate">
                                {ficha.nomePersonagem}
                              </h3>
                              {isSelected && !isOccupiedByOther && (
                                <span className="text-[11px] font-semibold text-[#8EC08F]">
                                  · Seu Personagem Ativo
                                </span>
                              )}
                              {ficha.ocupadoPorSessionId ? (
                                <span
                                  data-testid={`sheet-occupancy-badge-${ficha.id}`}
                                  className={`text-[10px] px-1.5 py-0.5 rounded font-semibold border ${
                                    isOccupiedByOther
                                      ? 'bg-[#843F3A]/25 text-[#F2D2CF] border-[#843F3A]'
                                      : 'bg-[#547C55]/25 text-[#C5E2C6] border-[#547C55]/70'
                                  }`}
                                >
                                  {isOccupiedByOther
                                    ? `🔒 Ocupada por ${ficha.ocupadoPorNome || ficha.nomeJogador} (1/1)`
                                    : `1/1 Jogador (${ficha.ocupadoPorNome || ficha.nomeJogador})`}
                                </span>
                              ) : (
                                !ficha.ehMestreOculto && (
                                  <span
                                    data-testid={`sheet-occupancy-badge-${ficha.id}`}
                                    className="text-[11px] font-mono text-[#8EC08F]"
                                  >
                                    Disponível (0/1)
                                  </span>
                                )
                              )}
                            </div>
                            <p className="text-xs text-[#989080] truncate mt-0.5">
                              {ficha.raca} · {ficha.classeNivel} · Jogador: {ficha.nomeJogador}
                            </p>
                            <div className="flex items-center gap-3 mt-1.5 text-xs font-mono tabular-nums text-[#989080]">
                              <span className="flex items-center gap-1 text-[#8EC08F]">
                                <Heart className="w-3.5 h-3.5 text-[#547C55]" />
                                PV {ficha.pvAtual}/{ficha.pvMaximo}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="flex items-center gap-1 text-[#E8E1D2]">
                                <Shield className="w-3.5 h-3.5 text-[#C4A657]" />
                                CA {ficha.classeArmadura}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="flex items-center gap-1 text-[#E3CB80]">
                                <Sparkles className="w-3.5 h-3.5 text-[#C4A657]" />
                                Inic {formatModifier(initMod)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            data-testid={`select-sheet-btn-${ficha.id}`}
                            disabled={!canSelect}
                            onClick={() => {
                              if (canSelect) onSelectSheet(ficha.id);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1 border ${
                              !canSelect
                                ? 'bg-[#843F3A]/20 text-[#F2D2CF]/85 border-[#843F3A]/70 cursor-not-allowed'
                                : isSelected
                                  ? 'bg-[#547C55]/25 text-[#C5E2C6] border-[#547C55]/75 cursor-pointer'
                                  : 'bg-[#211E18] hover:bg-[#373126] text-[#E8E1D2] border-[#373126] hover:border-[#C4A657] cursor-pointer'
                            }`}
                          >
                            {!canSelect ? (
                              <>
                                <Lock className="w-3 h-3" />
                                <span>Ocupada</span>
                              </>
                            ) : isSelected ? (
                              'Selecionada'
                            ) : (
                              'Usar Ficha'
                            )}
                          </button>

                          {/* Only show Open Full Sheet button if user is Mestre OR this is the single sheet the Player selected! */}
                          {canOpenSheet && (
                            <button
                              type="button"
                              data-testid={`open-full-sheet-btn-${ficha.id}`}
                              onClick={() => onOpenFullSheet(ficha.id)}
                              className="p-2 rounded-lg bg-[#C4A657]/15 hover:bg-[#C4A657]/30 text-[#E3CB80] border border-[#C4A657]/45 transition-colors cursor-pointer"
                              title="Abrir Ficha D&D 5e Completa"
                              aria-label={`Abrir ficha completa de ${ficha.nomePersonagem}`}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}

                          {/* Mestre can release a player's lock on a sheet if needed */}
                          {userRole === 'mestre' &&
                            ficha.ocupadoPorSessionId &&
                            onReleaseSheetLock && (
                              <button
                                type="button"
                                data-testid={`release-sheet-lock-btn-${ficha.id}`}
                                onClick={() => onReleaseSheetLock(ficha.id)}
                                className="p-2 rounded-lg bg-[#C4A657]/15 hover:bg-[#C4A657]/30 text-[#E3CB80] border border-[#C4A657]/45 transition-colors cursor-pointer"
                                title={`Liberar vaga da ficha (atualmente com ${ficha.ocupadoPorNome})`}
                                aria-label={`Liberar ficha de ${ficha.nomePersonagem}`}
                              >
                                <Unlock className="w-4 h-4" />
                              </button>
                            )}

                          {campaign.fichas.length > 1 && userRole === 'mestre' && (
                            <button
                              type="button"
                              onClick={() => onDeleteCharacter(ficha.id)}
                              className="p-2 rounded-lg bg-[#211E18] hover:bg-[#843F3A]/35 text-[#989080] hover:text-[#F2D2CF] border border-[#373126] hover:border-[#843F3A] transition-colors cursor-pointer"
                              title="Remover ficha"
                              aria-label={`Remover ficha de ${ficha.nomePersonagem}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Right Column (3 cols): Active Campaign Roster & Features Summary */}
          <div className="lg:col-span-3 bg-[#211E18] border border-[#373126] rounded-xl p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-baseline justify-between gap-2 mb-3 pb-3 border-b border-[#373126]">
                <h2 className="font-display text-base font-semibold text-[#E8E1D2] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#547C55] shrink-0" />
                  <span>Lista da Campanha Ativa</span>
                </h2>
                <span className="text-xs font-mono text-[#989080] tabular-nums whitespace-nowrap">
                  {allCampaignNames.length} {allCampaignNames.length === 1 ? 'nome' : 'nomes'}
                </span>
              </div>
              <p className="text-xs text-[#989080] mb-3">
                Todo personagem criado é incluído automaticamente na lista da campanha ativa.
              </p>

              {/* Quick add name directly to campaign roster */}
              {userRole === 'mestre' && (
                <div className="flex gap-1.5 mb-3">
                  <input
                    type="text"
                    aria-label="Adicionar nome na lista da campanha"
                    placeholder="Adicionar nome à lista..."
                    value={novoNomeCampanhaRapido}
                    onChange={(e) => setNovoNomeCampanhaRapido(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && novoNomeCampanhaRapido.trim()) {
                        e.preventDefault();
                        onAddCampaignNameOnly(novoNomeCampanhaRapido.trim());
                        setNovoNomeCampanhaRapido('');
                      }
                    }}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#2C281F] border border-[#373126] rounded-lg text-[#E8E1D2] placeholder-[#989080]/70 focus:outline-none focus:border-[#E3CB80] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (novoNomeCampanhaRapido.trim()) {
                        onAddCampaignNameOnly(novoNomeCampanhaRapido.trim());
                        setNovoNomeCampanhaRapido('');
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-[#2C281F] hover:bg-[#373126] border border-[#373126] hover:border-[#C4A657] text-[#E8E1D2] rounded-lg whitespace-nowrap transition-colors cursor-pointer"
                  >
                    Incluir
                  </button>
                </div>
              )}

              <ul className="space-y-1.5 max-h-52 overflow-y-auto pr-1 rp-scroll">
                {allCampaignNames.map((nome) => {
                  const linkedSheet = campaign.fichas.find(
                    (f) => f.nomePersonagem.toLowerCase() === nome.toLowerCase()
                  );
                  const canViewThisRosterSheet = canUserOpenCharacterSheet(
                    linkedSheet,
                    userRole,
                    activeSheetId,
                    sessionId
                  );
                  return (
                    <li
                      key={nome}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#2C281F]/80 border border-[#373126] text-xs"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#547C55] shrink-0" />
                        <span className="font-medium text-[#E8E1D2] truncate">{nome}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {linkedSheet && canViewThisRosterSheet ? (
                          <button
                            type="button"
                            onClick={() => onOpenFullSheet(linkedSheet.id)}
                            className="text-[11px] font-medium text-[#C4A657] hover:text-[#E3CB80] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Ver Ficha
                          </button>
                        ) : !linkedSheet && userRole === 'mestre' ? (
                          <button
                            type="button"
                            onClick={() => onRemoveCampaignName(nome)}
                            className="text-[11px] text-[#989080] hover:text-[#E39A94] cursor-pointer whitespace-nowrap"
                            aria-label={`Remover ${nome} da lista`}
                          >
                            Remover
                          </button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="mt-6 pt-4 border-t border-[#373126] space-y-2.5 text-xs text-[#989080]">
              <div className="flex items-center gap-2 text-[#E8E1D2]/90">
                <Eye className="w-3.5 h-3.5 text-[#C4A657] shrink-0" />
                <span>Tokens na Névoa ficam ocultos aos jogadores (só o Mestre vê)</span>
              </div>
              <div className="flex items-center gap-2 text-[#E8E1D2]/90">
                <Flame className="w-3.5 h-3.5 text-[#E3CB80] shrink-0" />
                <span>Adicione Luz (Tocha) para revelar o token na Névoa</span>
              </div>
              <div className="flex items-center gap-2 text-[#E8E1D2]/90">
                <Swords className="w-3.5 h-3.5 text-[#C66E67] shrink-0" />
                <span>Apenas o Mestre anexa mapas e fotos no tabuleiro</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
