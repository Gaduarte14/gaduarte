import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stripFiveEToolsTags,
  parseMonsterCR,
  parseMonsterAC,
  parseMonsterHP,
  parseMonsterSpeed,
  parseMonsterSizeToSquares,
  parseMonsterDamageDefenses,
  parseMonsterSpells,
  resolveBestiaryCopy,
  buildBestiarySummary,
  classifyBestiaryEdition,
  shouldShowTokenCombatStats,
  convertBestiaryMonsterToNote,
  type BestiaryMonsterRaw,
} from './fiveEToolsBestiary.ts';

test('stripFiveEToolsTags converte tags de ataque, dano, CD, recarga e magias em texto limpo sem HTML', () => {
  const input =
    '{@atk mw} {@hit 12} to hit, reach 5 ft. {@h}{@damage 3d6} cold damage and {@dc 18} Constitution save or {@condition paralyzed}. {@spell fireball|phb} {@recharge 5}';
  const cleaned = stripFiveEToolsTags(input);

  assert.match(cleaned, /Ataque Corpo a Corpo com Arma:/);
  assert.match(cleaned, /\+12 to hit/);
  assert.match(cleaned, /Acerto: 3d6 cold damage/);
  assert.match(cleaned, /CD 18/);
  assert.match(cleaned, /paralyzed/);
  assert.match(cleaned, /fireball/);
  assert.match(cleaned, /\(Recarga 5–6\)/);
  assert.equal(cleaned.includes('{@'), false);
});

test('parseMonsterCR, AC, HP, Speed e Size extraem corretamente formatos simples e compostos do 5e.tools', () => {
  assert.deepEqual(parseMonsterCR({ cr: '21', lair: '22' }), {
    label: '21',
    numeric: 21,
    profBonus: 7,
    levelEquivalent: 20,
  });
  assert.equal(parseMonsterCR('1/4').numeric, 0.25);
  assert.equal(parseMonsterCR('1/4').profBonus, 2);

  assert.deepEqual(parseMonsterAC([{ ac: 17, from: ['natural armor'] }]), {
    value: 17,
    note: 'natural armor',
  });
  assert.deepEqual(parseMonsterHP({ average: 135, formula: '18d8 + 54' }), {
    average: 135,
    formula: '18d8 + 54',
  });

  const speed = parseMonsterSpeed({ walk: 30, fly: { number: 60, condition: '(hover)' } });
  assert.match(speed, /9m \(30ft\)/);
  assert.match(speed, /voo 18m \(60ft\) \(hover\)/);

  assert.equal(parseMonsterSizeToSquares(['M']).squares, 1);
  assert.equal(parseMonsterSizeToSquares(['L']).squares, 2);
  assert.equal(parseMonsterSizeToSquares(['H']).squares, 3);
  assert.equal(parseMonsterSizeToSquares(['G']).squares, 4);
});

test('parseMonsterDamageDefenses mapeia resistências e imunidades (incluindo objetos condicionais) para português', () => {
  const monster: BestiaryMonsterRaw = {
    name: 'Lich',
    source: 'MM',
    resist: ['cold', 'lightning', 'necrotic', 'poison'],
    immune: [
      'poison',
      {
        immune: ['bludgeoning', 'piercing', 'slashing'],
        note: 'from nonmagical attacks',
      },
    ],
  };

  const defenses = parseMonsterDamageDefenses(monster);
  assert.equal(defenses.frio, 'resistencia');
  assert.equal(defenses.eletrico, 'resistencia');
  assert.equal(defenses.necrotico, 'resistencia');
  // Imunidade deve vencer resistência no mesmo tipo
  assert.equal(defenses.veneno, 'imunidade');
  assert.equal(defenses.contundente, 'imunidade');
  assert.equal(defenses.perfurante, 'imunidade');
  assert.equal(defenses.cortante, 'imunidade');
});

test('parseMonsterSpells extrai truques, círculos com espaços, à vontade e usos diários', () => {
  const monster: BestiaryMonsterRaw = {
    name: 'Lich',
    source: 'MM',
    spellcasting: [
      {
        name: 'Spellcasting',
        headerEntries: ['18th-level spellcaster ({@dc 20}, {@hit 12}).'],
        spells: {
          '0': { spells: ['{@spell mage hand}', '{@spell ray of frost}'] },
          '3': { slots: 3, spells: ['{@spell fireball}', '{@spell counterspell}'] },
        },
        will: ['{@spell detect magic}'],
        daily: { '1e': ['{@spell power word kill}'] },
      },
    ],
  };

  const spells = parseMonsterSpells(monster);
  assert.equal(spells.length, 6);
  const fireball = spells.find((s) => s.nome === 'Fireball');
  assert.ok(fireball);
  assert.equal(fireball.nivel, 3);
  assert.match(fireball.descricao || '', /3º Círculo \(3 espaços\)/);
  assert.match(fireball.descricao || '', /CD 20/);

  const pwk = spells.find((s) => s.nome === 'Power Word Kill');
  assert.ok(pwk);
  assert.match(pwk.descricao || '', /1\/dia cada/);
});

test('resolveBestiaryCopy herda atributos do monstro base preservando sobrescritas do variante', () => {
  const base: BestiaryMonsterRaw = {
    name: 'Goblin',
    source: 'MM',
    ac: [15],
    hp: { average: 7, formula: '2d6' },
    str: 8,
    dex: 14,
    action: [{ name: 'Scimitar', entries: ['{@atk mw} {@hit 4}, {@damage 1d6 + 2}'] }],
  };
  const variant: BestiaryMonsterRaw = {
    name: 'Goblin Scout',
    source: 'TEST',
    hp: { average: 14, formula: '4d6' },
    _copy: { name: 'Goblin', source: 'MM' },
  };
  const lookup = new Map<string, BestiaryMonsterRaw>([['goblin::mm', base]]);
  const resolved = resolveBestiaryCopy(variant, lookup);

  assert.equal(resolved.name, 'Goblin Scout');
  assert.equal(resolved.hp?.average, 14);
  assert.deepEqual(resolved.ac, [15]);
  assert.equal(resolved.dex, 14);
  assert.equal(resolved.action?.length, 1);
});

test('convertBestiaryMonsterToNote gera nota completa com ficha, resistências, habilidades, magias, Markdown interativo e token', () => {
  const dragon: BestiaryMonsterRaw = {
    name: 'Adult Red Dragon',
    source: 'MM',
    size: ['H'],
    type: 'dragon',
    ac: [{ ac: 19, from: ['natural armor'] }],
    hp: { average: 256, formula: '19d12 + 133' },
    speed: { walk: 40, climb: 40, fly: 80 },
    str: 27,
    dex: 10,
    con: 25,
    int: 16,
    wis: 13,
    cha: 21,
    save: { dex: '+6', con: '+13' },
    skill: { perception: '+13', stealth: '+6' },
    senses: ['blindsight 60 ft.', 'darkvision 120 ft.'],
    passive: 23,
    languages: ['Common', 'Draconic'],
    cr: '17',
    immune: ['fire'],
    trait: [{ name: 'Legendary Resistance (3/Day)', entries: ['If the dragon fails a saving throw, it can choose to succeed instead.'] }],
    action: [
      {
        name: 'Bite',
        entries: ['{@atk mw} {@hit 14} to hit. {@h}{@damage 2d10 + 8} piercing damage plus {@damage 2d6} fire damage.'],
      },
    ],
    legendary: [{ name: 'Tail Attack', entries: ['The dragon makes a tail attack.'] }],
    spellcasting: [
      {
        name: 'Innate Spellcasting',
        headerEntries: ['Spell save {@dc 19}.'],
        daily: { '1e': ['{@spell fireball}'] },
      },
    ],
  };

  const note = convertBestiaryMonsterToNote(dragon, {
    criadorId: 'user-1',
    pastaId: 'pasta-bestiario',
    tokenImagemUrl: '/api/bestiary/token?source=MM&name=Adult%20Red%20Dragon',
  });

  assert.equal(note.titulo, 'Adult Red Dragon');
  assert.equal(note.criadorId, 'user-1');
  assert.equal(note.pastaId, 'pasta-bestiario');
  assert.ok(note.ficha);
  assert.equal(note.ficha.classeArmadura, 19);
  assert.equal(note.ficha.pvMaximo, 256);
  assert.equal(note.ficha.pvAtual, 256);
  assert.equal(note.ficha.bonusProficiencia, 6);
  assert.equal(note.ficha.resistenciasDano.fogo, 'imunidade');
  assert.equal(note.ficha.tokenTamanhoQuadrados, 3);
  assert.equal(note.ficha.tokenImagemUrl, '/api/bestiary/token?source=MM&name=Adult%20Red%20Dragon');
  assert.ok(note.ficha.habilidadesClasse.some((h) => h.nome.includes('Legendary Resistance')));
  assert.ok(note.ficha.habilidadesSubclasse.some((h) => h.nome === 'Bite'));
  assert.ok(note.ficha.talentos.some((h) => h.nome.includes('Tail Attack')));
  assert.equal(note.ficha.magias.length, 1);
  assert.equal(note.ficha.magias[0].nome, 'Fireball');

  // Markdown interativo gerado
  assert.match(note.conteudo, /\[forca = 27\]/);
  assert.match(note.conteudo, /\[rolar: Atacar \(\+14\) \| 1d20 \+ 14\]/);
  assert.match(note.conteudo, /\[rolar: Dano \(2d10 \+ 8\) \| 2d10 \+ 8\]/);
  assert.match(note.conteudo, /\[rolar: Save CON \(\+13\) \| 1d20 \+ 13\]/);
});

test('convertBestiaryMonsterToNote suporta variantes exóticas do 5e.tools (type.choose e skill.other)', () => {
  const exotic = {
    name: 'Exotic Spirit',
    source: 'TEST',
    type: { type: { choose: ['celestial', 'fiend'] }, tags: ['spirit'] },
    skill: { perception: '+5', other: [{ oneOf: { stealth: '+4' } }] },
  } as unknown as BestiaryMonsterRaw;

  const note = convertBestiaryMonsterToNote(exotic, {
    criadorId: 'u1',
    pastaId: null,
  });
  assert.equal(note.titulo, 'Exotic Spirit');
  assert.match(note.ficha?.classe || '', /Celestial/);
});

test('classifyBestiaryEdition separa corretamente livros 5e (2014) e 5.5e (2024+)', () => {
  assert.equal(classifyBestiaryEdition('XMM'), '5.5e');
  assert.equal(classifyBestiaryEdition('XPHB'), '5.5e');
  assert.equal(classifyBestiaryEdition('XDMG'), '5.5e');
  assert.equal(classifyBestiaryEdition('FRAiF', '2025-11-11'), '5.5e');
  assert.equal(classifyBestiaryEdition('MM', '2014-09-30'), '5e');
  assert.equal(classifyBestiaryEdition('MPMM', '2022-05-17'), '5e');
  assert.equal(classifyBestiaryEdition('CoS', '2016-03-15'), '5e');
  assert.equal(classifyBestiaryEdition('UNKNOWN'), '5e');

  const summary = buildBestiarySummary(
    { name: 'Lich', source: 'XMM', ac: [20], hp: { average: 315 }, cr: '21' },
    '/api/bestiary/token?source=XMM&name=Lich',
    '5.5e'
  );
  assert.equal(summary.edition, '5.5e');
});

test('shouldShowTokenCombatStats oculta PV e CA de monstros para jogadores, mas mantém visível para o Mestre', () => {
  const hiddenMonster = { ocultarStatusParaJogadores: true };
  const normalHero = { ocultarStatusParaJogadores: false };
  const legacyToken = {};

  // Mestre sempre vê PV e CA de todos os tokens
  assert.equal(shouldShowTokenCombatStats(hiddenMonster, 'mestre'), true);
  assert.equal(shouldShowTokenCombatStats(normalHero, 'mestre'), true);
  assert.equal(shouldShowTokenCombatStats(legacyToken, 'mestre'), true);

  // Jogador NÃO vê PV e CA quando ocultarStatusParaJogadores está true
  assert.equal(shouldShowTokenCombatStats(hiddenMonster, 'jogador'), false);
  assert.equal(shouldShowTokenCombatStats(normalHero, 'jogador'), true);
  assert.equal(shouldShowTokenCombatStats(legacyToken, 'jogador'), true);
});
