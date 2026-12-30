export type AbilityKey = 'forca' | 'destreza' | 'constituicao' | 'inteligencia' | 'sabedoria' | 'carisma';

export interface AbilityScores {
  forca: number;
  destreza: number;
  constituicao: number;
  inteligencia: number;
  sabedoria: number;
  carisma: number;
}

export interface SavingThrowsProficiency {
  forca: boolean;
  destreza: boolean;
  constituicao: boolean;
  inteligencia: boolean;
  sabedoria: boolean;
  carisma: boolean;
}

export type SkillKey =
  | 'acrobacia'
  | 'arcanismo'
  | 'atletismo'
  | 'atuacao'
  | 'blefar'
  | 'furtividade'
  | 'historia'
  | 'intimidacao'
  | 'intuicao'
  | 'investigacao'
  | 'lidarComAnimais'
  | 'medicina'
  | 'natureza'
  | 'percepcao'
  | 'persuasao'
  | 'prestidigitacao'
  | 'religiao'
  | 'sobrevivencia';

export interface SkillDefinition {
  key: SkillKey;
  label: string;
  ability: AbilityKey;
  abilityShort: string;
}

export interface CharacterAttack {
  id: string;
  nome: string;
  bonusAtaque: string; // e.g., "+7"
  danoFormula: string; // e.g., "1d8+4"
  tipoDano: string; // e.g., "Cortante"
  alcance: string; // e.g., "1,5m"
}

export interface CharacterMacro {
  id: string;
  nome: string;
  formula: string; // e.g., "1d20+{destreza_mod}+{proficiencia}" or "2d6+4 # Ataque Furtivo"
  danoFormula?: string; // optional secondary damage formula
  descricao?: string;
  privadoPadrao?: boolean;
}

export interface CurrencyCoins {
  pc: number;
  pp: number;
  pe: number;
  po: number;
  pl: number;
}

export interface InventoryItem {
  id: string;
  nome: string;
  quantidade: number;
  peso: string;
  equipado: boolean;
  notas?: string;
}

export interface SpellEntry {
  id: string;
  nome: string;
  nivel: number; // 0 for Truques, 1-9 for spell levels
  preparada: boolean;
  formulaDano?: string;
  escola?: string;
  tempoConjuracao?: string;
  alcance?: string;
  descricao?: string;
}

export interface SpellSlotLevel {
  total: number;
  usados: number;
}

export interface SheetFeatureEntry {
  id: string;
  nome: string;
  descricao: string;
}

export interface CharacterSheet {
  id: string;
  nomePersonagem: string;
  classeNivel: string;
  subclasse?: string;
  sobreClasse?: string;
  sobreSubclasse?: string;
  tracoEspecie?: string;
  habilidadesClasse?: SheetFeatureEntry[];
  habilidadesSubclasse?: SheetFeatureEntry[];
  talentos?: SheetFeatureEntry[];
  nivel: number;
  antecedente: string;
  nomeJogador: string;
  raca: string;
  tendencia: string;
  experiencia: number;
  inspiracao: boolean;
  bonusProficiencia: number;
  classeArmadura: number;
  iniciativaBonusExtra: number; // Added on top of DEX mod if any
  deslocamento: string; // e.g. "9m (30ft)"
  pvMaximo: number;
  pvAtual: number;
  pvTemporario: number;
  dadosVidaTotal: string; // e.g. "5d8"
  dadosVidaRestantes: number;
  sucessosMorte: number; // 0-3
  fracassosMorte: number; // 0-3
  atributos: AbilityScores;
  salvaguardasProficiencia: SavingThrowsProficiency;
  periciasProficiencia: Record<SkillKey, boolean>;
  periciasEspecializacao?: Record<SkillKey, boolean>; // Expertise (2x proficiency)
  ataques: CharacterAttack[];
  macros: CharacterMacro[];
  moedas: CurrencyCoins;
  inventario: InventoryItem[];
  idiomasProficiencias: string;
  caracteristicasHabilidades: string;
  tracosPersonalidade: string;
  ideais: string;
  ligacoes: string;
  defeitos: string;
  // Page 2: Detalhes e História
  idade: string;
  altura: string;
  pesoCorp: string;
  olhos: string;
  pele: string;
  cabelos: string;
  aparenciaUrl: string;
  historiaPersonagem: string;
  aliadosOrganizacoes: string;
  simboloNome: string;
  tesouro: string;
  // Page 3: Conjurador e Magias
  classeConjurador: string;
  habilidadeChaveConjuracao: AbilityKey;
  espacosMagia: Record<number, SpellSlotLevel>; // 1..9
  magias: SpellEntry[];
  // Meta VTT integration
  corToken: string;
  avatarUrl: string;
  visaoAlcanceQuadrados: number; // e.g. 6 squares (30ft)
  luzAlcanceQuadrados: number; // e.g. 4 squares (20ft torch)
  condicoes?: string[]; // Active D&D 5e status condition keys/labels synced with map token
  resistenciasDano?: Partial<Record<DamageTypeKey, DamageDefenseType>>; // D&D 5e damage resistances (1/2) & immunities (0)
  ehMestreOculto?: boolean;
  ocupadoPorSessionId?: string | null; // Strict 1-player-per-sheet lock (sessionId of the player who selected this sheet)
  ocupadoPorNome?: string | null; // Display name of the player occupying this sheet
  atualizadoEm: number;
}

export type DndConditionKey =
  | 'envenenado'
  | 'aterrorizado'
  | 'imobilizado'
  | 'agarrado'
  | 'atordoado'
  | 'caido'
  | 'cego'
  | 'enfeiticado'
  | 'incapacitado'
  | 'inconsciente'
  | 'invisivel'
  | 'paralisado'
  | 'petrificado'
  | 'surdo'
  | 'exaustao'
  | 'concentrando';

export interface DndConditionDefinition {
  key: DndConditionKey;
  label: string;
  englishName: string;
  icon: string;
  color: string;
  resumo: string;
}

export type DockCategory =
  | 'scene'
  | 'map'
  | 'prop'
  | 'effect'
  | 'mount'
  | 'character'
  | 'attachment'
  | 'note';

export interface AssetFolder {
  id: string;
  nome: string;
  categoria: DockCategory;
  ordem: number;
}

export interface MediaAsset {
  id: string;
  nome: string;
  categoria: DockCategory;
  pastaId: string | null;
  dataUrl: string; // Lossless original image DataURL or SVG DataURL
  larguraOriginal: number;
  alturaOriginal: number;
  mimeType: string;
  tamanhoBytes: number;
  padraoQuadrados?: number; // Default size on grid (1 for character, 2 for mount, etc.)
  fichaPersonagemId?: string; // Optional link to CharacterSheet
  notasTexto?: string;
}

export interface ExploredFogCircle {
  x: number; // Grid center X coordinate
  y: number; // Grid center Y coordinate
  raioQuadrados: number; // Illuminated/seen radius in grid squares
  falloff?: number; // Smooth attenuation factor (0 = uniform, 0.5 = natural default, 1 = fast decay)
}

export interface MapToken {
  id: string;
  nome: string;
  categoria: DockCategory;
  x: number; // Grid column coordinate (can be fractional or integer)
  y: number; // Grid row coordinate
  larguraQuadrados: number; // 1 = 5ft, 2 = 10ft
  alturaQuadrados: number;
  rotacao: number;
  cor: string;
  imagemUrl: string;
  fichaId?: string; // Links token directly to a CharacterSheet for automatic HP, AC, Initiative, Vision
  notaId?: string; // Links token directly to a Bloco de Notas sheet for two-way HP, AC, Conditions, and Resistances
  notaOwnerSessionId?: string; // Session ID of the player/GM who owns the linked Note
  pvAtual?: number;
  pvMaximo?: number;
  pvTemporario?: number;
  ca?: number;
  resistenciasDano?: Partial<Record<DamageTypeKey, DamageDefenseType>>; // Synced from linked Note or CharacterSheet
  visaoQuadrados: number; // Token darkvision / sight radius in grid squares
  luzQuadrados: number; // Token light source radius (e.g., Torch = 4 squares / 20ft)
  luzCor: string;
  luzFalloff?: number; // Smooth light falloff (0 = uniform to 1 = fast decay, default 0.5)
  ehFonteDeLuz?: boolean; // True when placed via the [Luz] map tool (100% invisible token emitting light)
  memoriaExplorada?: ExploredFogCircle[]; // Explored fog-of-war trail remembered for this token
  ocultoParaJogadores: boolean;
  ocultarStatusParaJogadores?: boolean; // Hides HP bar, HP numbers, and AC from players while keeping token visible (GM still sees)
  bloqueado: boolean;
  condicoes: string[]; // e.g. ['Envenenado', 'Concentrando']
  notaTexto?: string;
}

export interface MapDrawing {
  id: string;
  tipo: 'freehand' | 'line' | 'arrow' | 'rect' | 'circle' | 'triangle' | 'cone' | 'text';
  pontos: { x: number; y: number }[];
  cor: string;
  espessura: number;
  estiloTraco?: 'solid' | 'dashed' | 'dotted' | 'marker';
  opacidade?: number;
  preenchido?: boolean;
  corPreenchimento?: string;
  opacidadePreenchimento?: number;
  mostrarMedida?: boolean;
  texto?: string;
  fonteFamilia?: string;
  tamanhoFonte?: number;
  negrito?: boolean;
  italico?: boolean;
  alinhamentoTexto?: 'left' | 'center' | 'right';
  corBorda?: string;
  larguraBorda?: number;
  corFundo?: string;
  mostrarFundo?: boolean;
  opacidadeFundo?: number;
  rotacao?: number;
  autor: string;
}

export interface FogPolygon {
  id: string;
  forma?: 'rect' | 'polygon';
  x: number;
  y: number;
  largura: number;
  altura: number;
  pontos?: { x: number; y: number }[];
  revelado: boolean; // true = manually revealed/cut area, false = manually fogged area
}

export interface MapWallSegment {
  id: string;
  x1: number; // Grid coordinate X1
  y1: number; // Grid coordinate Y1
  x2: number; // Grid coordinate X2
  y2: number; // Grid coordinate Y2
  tipo: 'parede' | 'porta';
  aberta?: boolean; // Only for 'porta': true = light & tokens pass; false = blocks light & tokens
}

export interface MapScene {
  id: string;
  nome: string;
  pastaId: string | null;
  fundoUrl: string;
  larguraQuadrados: number;
  alturaQuadrados: number;
  tamanhoGradePx: number;
  escalaUnidade: string; // e.g., "5ft" or "1.5m"
  proporcaoAspecto?: number; // Natural aspect ratio (width / height) for Owlbear auto-height/width lock
  proporcaoTrancada?: boolean; // Lock icon between width and height
  corGrade?: string;
  opacidadeGrade?: number;
  espessuraLinhaPx?: number;
  tipoGrade?: 'square' | 'hex-v' | 'hex-h' | 'iso';
  estiloLinha?: 'solid' | 'dashed' | 'dotted';
  snappingAtivo?: boolean;
  nevoaAtiva: boolean;
  iluminacaoDinamicaAtiva: boolean;
  colisaoParedesAtiva?: boolean; // Enables wall collision & 2D raycast light/vision occlusion
  paredes?: MapWallSegment[]; // Solid walls and openable/closable doors in grid coordinates
  nevoaAreasManuais: FogPolygon[];
  tokens: MapToken[];
  desenhos: MapDrawing[];
}

export interface CombatLogEntry {
  id: string;
  timestamp: number;
  ts?: number;
  autorNome: string;
  name?: string;
  autorCor: string;
  color?: string;
  personagemId?: string;
  personagemNome?: string;
  tipoAcao: 'ataque' | 'salvaguarda' | 'pericia' | 'atributo' | 'iniciativa' | 'magia' | 'dano' | 'cura' | 'macro' | 'rolagem_livre' | 'sistema';
  titulo: string; // e.g., "Salvaguarda de Destreza", "Espada Longa", "Iniciativa"
  formulaOriginal: string; // e.g., "1d20+5"
  formulaResolvida: string; // e.g., "1d20+5"
  dadosIndividuais: { faces: number; valor: number; descartado?: boolean }[];
  modificadorTotal: number;
  resultadoFinal: number;
  criticoSucesso: boolean;
  criticoFalha: boolean;
  rolls?: Array<{
    label: string;
    formula: string;
    results: Array<{ t: number; d: string }>;
  }>;
  danoExtra?: {
    formula: string;
    total: number;
    tipo: string;
    dados: number[];
    detalhe?: string;
  };
  privadoMestre: boolean;
  detalhesTexto?: string;
}

export interface InitiativeParticipant {
  id: string;
  tokenId?: string;
  fichaId?: string;
  nome: string;
  avatarUrl: string;
  cor: string;
  iniciativaTotal: number;
  dadoRolado: number;
  modificadorIniciativa: number;
  pvAtual: number;
  pvMaximo: number;
  ca: number;
  ehJogador: boolean;
  oculto: boolean;
  condicoes: string[];
}

export interface InitiativeState {
  ativo: boolean;
  rodada: number;
  turnoIndice: number;
  participantes: InitiativeParticipant[];
}

export interface MusicFolder {
  id: string;
  nome: string;
  ordem: number;
}

export interface MusicTrack {
  id: string;
  titulo: string;
  pastaId: string | null;
  youtubeUrl: string;
  youtubeId: string;
  tipoSom: 'musica' | 'ambiente' | 'efeito'; // allows layering music + rain + tavern
  tocando: boolean;
  volume: number; // 0-100
  loop: boolean;
}

export interface ConnectedPlayer {
  id: string;
  nome: string;
  papel: 'mestre' | 'jogador';
  cor: string;
  fichaAtivaId?: string;
  cursorX?: number;
  cursorY?: number;
  online: boolean;
}

export type DamageTypeKey =
  | 'necrotico'
  | 'radiante'
  | 'fogo'
  | 'frio'
  | 'eletrico'
  | 'acido'
  | 'veneno'
  | 'trovejante'
  | 'psiquico'
  | 'energia'
  | 'cortante'
  | 'perfurante'
  | 'contundente';

export type DamageDefenseType = 'resistencia' | 'imunidade';

export type DamageMultiplier = 'normal' | 'resist' | 'vuln' | 'immune';

export interface ActiveDamageTargetLine {
  id: string;
  sceneId: string;
  attackerTokenId: string;
  targetTokenId: string;
  ownerSessionId: string;
  ownerName: string;
  color: string;
  createdAt: number;
}

export interface BloodDamageAlertEvent {
  id: string;
  roomCode: string;
  sceneId: string;
  targetTokenId: string;
  targetFichaId?: string;
  targetName: string;
  totalDamage: number;
  breakdownSummary: string;
  ts: number;
}

export interface ActiveHealTargetLine {
  id: string;
  sceneId: string;
  healerTokenId: string | null;
  targetTokenId: string;
  ownerSessionId: string;
  ownerName: string;
  createdAt: number;
}

export interface HealScreenAlertEvent {
  id: string;
  roomCode: string;
  sceneId: string;
  targetTokenId: string;
  targetFichaId?: string;
  targetName: string;
  healedAmount: number;
  rawHeal: number;
  overflowAmount: number;
  formulaSummary: string;
  ts: number;
}

export interface CampaignState {
  id: string;
  nomeCampanha: string;
  capaCampanhaUrl?: string;
  codigoSala: string;
  calendarioFantasia: string; // e.g. "Tarsakh : 23" like in screenshot
  mestreSessionId?: string | null; // Single-GM room lock: only 1 session can hold GM in the room
  mestreNome?: string | null;
  cenaAtivaId: string;
  cenas: MapScene[];
  pastasAssets: AssetFolder[];
  assets: MediaAsset[];
  fichas: CharacterSheet[];
  nomesCampanha: string[]; // Active campaign roster names synced automatically
  iniciativa: InitiativeState;
  logsCombate: CombatLogEntry[];
  pastasMusica: MusicFolder[];
  faixasMusica: MusicTrack[];
  jogadoresConectados: ConnectedPlayer[];
  linhasAlvoAtivas?: ActiveDamageTargetLine[];
  ultimoAlertaSangue?: BloodDamageAlertEvent | null;
  linhasCuraAtivas?: ActiveHealTargetLine[];
  ultimoAlertaCura?: HealScreenAlertEvent | null;
}
