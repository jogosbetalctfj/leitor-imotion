// Leitor da oficina: o conteúdo. O que estes testes protegem: nenhuma frase cita fonte que não existe, nenhum código fica sem dono,
// o modelo sai certo do começo do chassi, e cada marca mostra o que é dela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FABRICANTES } from '../oficina/chassi.js';
import { FONTES_DOS_EXAMES } from '../oficina/exames.js';
import { HIPOTESES } from '../oficina/hipoteses.js';
import { CODIGOS_DO_CAMBIO, FAMILIAS, NORMAIS, RECALLS_DUALOGIC, SISTEMAS_DE_CAMBIO, falhaDoCambio, recallsDoCarro, sobreOCambio } from '../oficina/saber/cambio.js';
import { SISTEMAS, sistemaDoCodigo } from '../oficina/saber/causas.js';
import { FONTES, fonte } from '../oficina/saber/fontes.js';
import { COM_CUIDADOS, sobreAMarca } from '../oficina/saber/marcas.js';
import { modeloDoChassi } from '../oficina/saber/modelos.js';
import { ONDE_LEMOS } from '../oficina/saber/modulos.js';
import { SEM_ALERTA } from '../oficina/saber/queixas.js';
import { OUTROS_NOMES } from '../oficina/saber/nomes.js';
import { diagnosticar } from '../oficina/diagnostico.js';
import { NOMES, nomeDaFalha } from '../oficina/falhas.js';

const texto = (x) => x.texto ?? x;
const todosOsAssuntos = COM_CUIDADOS.flatMap((marca) => [null, 'gasolina', 'elétrico', 'híbrido a gasolina'].flatMap((combustivel) => [2014, 2017].flatMap((ano) => sobreAMarca({ marca, modelo: 'Strada (2020 em diante)', ano, combustivel }).assuntos)));
const guiasDoCambio = [{ marca: 'Volkswagen', modelo: 'Gol' }, { marca: 'Volkswagen', modelo: 'up!' }, { marca: 'Fiat', modelo: 'Linea' }].flatMap((carro) => sobreOCambio(carro).assuntos);

test('toda fonte citada existe, com nome, data e endereço, e toda fonte da lista é usada', () => {
  const citadas = new Set([
    ...Object.values(SISTEMAS).flatMap((s) => s.fontes), ...Object.values(FAMILIAS).flatMap((f) => f.fontes), ...Object.values(SISTEMAS_DE_CAMBIO).flatMap((s) => s.fontes),
    ...RECALLS_DUALOGIC.map((r) => r.fonte), ...[...todosOsAssuntos, ...guiasDoCambio].flatMap((a) => a.fontes), ...Object.values(SEM_ALERTA).flatMap((q) => q.fontes), ...HIPOTESES.flatMap((h) => h.fontes ?? []), ...FONTES_DOS_EXAMES, ...ONDE_LEMOS,
  ]);
  for (const id of citadas) {
    const f = fonte(id);
    assert.ok(f?.nome, id);
    assert.equal(typeof f.data, 'string', id); // vazia = a página não traz data, e a tela diz "sem data"
    assert.match(f.url, /^https:\/\//, id);
  }
  assert.deepEqual(Object.keys(FONTES).filter((id) => !citadas.has(id)), []);
});

test('sistema completo: o que é, analogia, causa, como confirmar, como evitar e o que não gastar', () => {
  for (const [id, s] of Object.entries(SISTEMAS)) {
    for (const campo of ['nome', 'oQueE', 'analogia', 'naoGaste']) assert.ok(s[campo]?.length > 2, `${id}.${campo}`);
    for (const campo of ['causas', 'confirma', 'evita']) {
      assert.ok(s[campo].length > 0, `${id}.${campo}`);
      for (const linha of s[campo]) assert.match(texto(linha), /[.?!]$/, `${id}.${campo}: ${texto(linha)}`);
    }
    // sem fonte aberta, tudo é conclusão nossa e está marcado assim
    if (!s.fontes.length) for (const linha of [...s.causas, ...s.confirma, ...s.evita]) assert.ok(linha.nossa, `${id}: ${texto(linha)}`);
  }
});

test('toda causa aponta para um sistema que existe, com teste e motivo', () => {
  assert.equal(new Set(HIPOTESES.map((h) => h.id)).size, HIPOTESES.length);
  for (const h of HIPOTESES) {
    assert.ok(SISTEMAS[h.sistema], h.id);
    assert.ok(h.porque && h.teste && h.titulo, h.id);
  }
});

test('texto simples: sem travessão, sem seta e sem palavra em inglês que tem nome em português', () => {
  const tudo = JSON.stringify([SISTEMAS, FAMILIAS, NORMAIS, SEM_ALERTA, todosOsAssuntos, guiasDoCambio, HIPOTESES.map((h) => [h.porque, typeof h.teste === 'string' ? h.teste : ''])]);
  assert.doesNotMatch(tudo, /—|→|\b(feedback|check engine|fuel|trim|spark|coil)\b/i);
});

test('de que sistema é o código', () => {
  const casos = {
    P0562: 'bateria', P0303: 'ignicao', P0351: 'ignicao', P0171: 'pobre', P0172: 'rica', P0087: 'combustivel', P0201: 'combustivel', P0135: 'sonda', P0420: 'catalisador', P0128: 'arrefecimento', P0118: 'temperatura',
    P0102: 'medidorAr', P2135: 'borboleta', P0507: 'borboleta', P0335: 'rotacao', P0016: 'sincronismo', P0011: 'comando', P0401: 'egr', P0442: 'canister', P0299: 'turbo', P0327: 'detonacao', P0524: 'oleo',
    P0500: 'velocidade', P0571: 'freio', P0532: 'arCondicionado', P0606: 'modulo', P2463: 'dpf', P203F: 'arla', P0380: 'aquecedoras', P0A80: 'tracao', U0121: 'rede', C0035: 'abs', P0750: null, P1234: null,
  };
  for (const [codigo, sistema] of Object.entries(casos)) assert.equal(sistemaDoCodigo(codigo), sistema, codigo);
});

const TODOS = [...new Set([...Object.keys(NOMES), ...Object.keys(OUTROS_NOMES)])].sort();

test('nomes dos códigos: mais de 2.000, em português, sem repetir a outra lista e curtos para o celular', () => {
  assert.ok(TODOS.length > 2000, String(TODOS.length));
  assert.deepEqual(Object.keys(OUTROS_NOMES).filter((c) => NOMES[c]), []);
  for (const [codigo, nome] of Object.entries(OUTROS_NOMES)) {
    assert.match(codigo, /^[PUBC][0-3][0-9A-F]{3}$/);
    assert.ok(nome.length < 100, `${codigo}: ${nome}`);
    assert.match(nome, /^[A-ZÁÉÍÓÚÂÊÔÇ]/, `${codigo}: ${nome}`);
    assert.doesNotMatch(nome, /\b(sensor circuit|low|high|open|heater|control|undefined)\b/i, `${codigo}: ${nome}`);
    assert.equal(nomeDaFalha(codigo).texto.toLowerCase(), nome.toLowerCase(), codigo);
  }
});

// O sistema sai do número do código; o nome sai da norma. Um tem que falar do outro: foi assim que apareceram o piloto automático
// no lugar do óleo (P0525) e a válvula EGR no lugar do ventilador (P0486).
const FALA_DE = {
  bateria: /tensão do sistema|alternador|luz da bateria/i, ignicao: /combustão|bobina/i, pobre: /pobre|ar entrando|entrada de ar|filtro de ar/i, rica: /rica|correção de mistura/i,
  altaPressao: /pressão|injetora|injeção|combustível/i, combustivel: /combustível|bico|equilíbrio|contribuição|cilindro/i, sonda: /sonda/i, catalisador: /catalisador/i,
  arrefecimento: /termostática|esquenta|superaquecido|ventilador|água|arrefecimento|quente demais/i, temperatura: /temperatura/i, medidorAr: /MAF|MAP|pressão (do|ou)|coletor/i,
  borboleta: /borboleta|pedal|marcha lenta/i, rotacao: /rotação|fase|ponto/i, sincronismo: /sincronismo/i, comando: /comando|válvulas de (admissão|escape)|balancim/i, egr: /EGR/, canister: /cânister|tanque|vapor/i,
  turbo: /turbo|turbina/i, detonacao: /detonação|batendo pino/i, oleo: /óleo/i, velocidade: /velocidade/i, freio: /freio/i, arCondicionado: /ar-condicionado/i,
  modulo: /central|módulo|relé principal|tensão de referência|atuadores|chassi/i, dpf: /partículas|escapamento/i, arla: /Arla|NOx/, aquecedoras: /aquecedora/i, rede: /rede|comunicação|combina|inválido/i,
};
const SO_DE = [
  [/^sonda lambda|sinal da sonda|aquecedor da sonda/i, ['sonda']], [/\bEGR\b/, ['egr']], [/\bArla\b|sensor de NOx/, ['arla']], [/turbo/i, ['turbo']], [/cânister/i, ['canister']], [/pressão do óleo (?!do câmbio)/i, ['oleo']],
  [/eletroventilador/i, ['arrefecimento']], [/bobina/i, ['ignicao']], [/vela aquecedora|velas aquecedoras/i, ['aquecedoras']], [/alternador/i, ['bateria']], [/catalisador com eficiência/i, ['catalisador']],
  [/falha de combustão/i, ['ignicao']], [/detonação/i, ['detonacao']], [/sensor de (rotação|fase)/i, ['rotacao', null]], [/piloto automático/i, [null]], [/ar-condicionado/i, ['arCondicionado', null]],
];

test('todo código com nome: o sistema dele é o que o nome diz', () => {
  for (const codigo of TODOS) {
    const nome = nomeDaFalha(codigo).texto;
    const sistema = sistemaDoCodigo(codigo);
    if (FALA_DE[sistema]) assert.match(nome, FALA_DE[sistema], `${codigo} está em "${sistema}"`);
    if (sistema !== 'rede') for (const [regra, donos] of SO_DE) if (regra.test(nome)) assert.ok(donos.includes(sistema), `${codigo} (${nome}) está em "${sistema}"`);
  }
});

const soEsta = (codigo, combustivel) => ({
  ok: true, carro: null, combustivel, motorLigado: null, luz: true, contagem: 1, falhas: [{ codigo, modulo: '7E8', tipos: ['confirmada'] }], sensores: [], variacao: [],
  adaptador: { tensao: null }, retrato: null, malha: null, queima: null, viagens: null, cambio: null,
});

test('cada código sozinho: uma causa só, do sistema dele, e só água fervendo, óleo e correia mandam parar o carro', () => {
  // Mistura fora do lugar é o efeito; a causa mora no sistema do combustível ou do ar. Queima no diesel é bico.
  const OUTRO = { pobre: ['combustivel', 'medidorAr'], combustivel: ['altaPressao', 'rica'], ignicao: ['altaPressao', 'combustivel'], medidorAr: ['pobre'] };
  const param = new Set();
  for (const combustivel of ['flex', 'diesel']) {
    for (const codigo of TODOS) {
      const { problemas } = diagnosticar(soEsta(codigo, combustivel));
      assert.equal(problemas.length, 1, `${combustivel} ${codigo}`);
      const { causa } = problemas[0];
      const dono = sistemaDoCodigo(codigo);
      assert.deepEqual(causa.explica, [codigo]);
      if (causa.sistema !== dono && !(causa.soSistema && !causa.sistema)) assert.ok(OUTRO[dono]?.includes(causa.sistema), `${combustivel} ${codigo}: a causa "${causa.titulo}" é de "${causa.sistema}", e o código é de "${dono}"`);
      if (causa.pare) param.add(codigo);
      if (combustivel === 'diesel' && !/bobina/i.test(nomeDaFalha(codigo).texto)) assert.doesNotMatch(`${causa.titulo} ${causa.teste}`, /^Velas? gastas|^Vela, |bobina/i, codigo);
    }
  }
  assert.deepEqual([...param].sort(), ['P0016', 'P0017', 'P0018', 'P0019', 'P0217', 'P0298', 'P0520', 'P0521', 'P0522', 'P0523', 'P0524']);
});

test('câmbio automatizado: todo código tem família, e só a tabela do próprio câmbio vale como fato', () => {
  for (const codigo of CODIGOS_DO_CAMBIO) assert.ok(FAMILIAS[falhaDoCambio(codigo, 'imotion')?.familia], codigo);
  assert.equal(falhaDoCambio('P0942', 'dualogic').certeza, 'fato');
  assert.equal(falhaDoCambio('P0942', 'imotion').certeza, 'nossa'); // tabela do outro carro
  assert.equal(falhaDoCambio('P0420', 'dualogic'), null);
});

test('recall do Dualogic: só para o modelo e o ano dele', () => {
  assert.equal(recallsDoCarro({ modelo: 'Linea', ano: 2014 }).length, 2);
  assert.equal(recallsDoCarro({ modelo: 'Linea', ano: 2010 }).length, 0);
  assert.equal(recallsDoCarro({ modelo: null, ano: 2014 }).length, 0);
});

test('cada marca com cuidados é uma marca que a ficha pode devolver', () => {
  const nomes = Object.keys(FABRICANTES).flatMap((n) => n.replace(/\s*\(.*\)/, '').split(/,\s*|\s+ou\s+/));
  for (const marca of COM_CUIDADOS) assert.ok(nomes.includes(marca), marca);
});

test('sobre o carro: elétrico e híbrido só aparecem para quem é, e marca sem informação diz AUSENTE', () => {
  const titulos = (carro) => sobreAMarca(carro).assuntos.map((a) => a.titulo).join(' | ');
  assert.match(titulos({ marca: 'BYD', combustivel: 'elétrico' }), /O que a tomada responde/);
  assert.doesNotMatch(titulos({ marca: 'Toyota', combustivel: 'gasolina' }), /Híbrido/);
  assert.match(titulos({ marca: 'Toyota', combustivel: 'híbrido a gasolina' }), /Híbrido/);
  assert.match(titulos({ marca: 'Fiat', modelo: 'Linea', ano: 2014 }), /Recall/);
  assert.match(titulos({ marca: 'Peugeot ou Citroën' }), /Peugeot: .*Citroën: /);
  assert.equal(sobreAMarca({ marca: 'Kia' }).ausente, true);
  assert.deepEqual(sobreAMarca({ marca: null }), { nomes: [], assuntos: [], ausente: false });
});

test('cuidado com ano: só para o ano que a fonte diz; sem o ano do carro, aparece', () => {
  const correia = (marca, ano) => sobreAMarca({ marca, ano }).assuntos.some((a) => /banhada a óleo/.test(a.titulo));
  for (const [marca, ...anos] of [['Chevrolet', 2013, 2020, 2024], ['Ford', 2014, 2015, 2021], ['Peugeot', 2015, 2016, 2020]]) assert.deepEqual(anos.map((ano) => correia(marca, ano)), [false, true, true], marca);
  assert.equal(correia('Peugeot', 2021), false);
  assert.equal(correia('Chevrolet', null), true);
});

test('guia do câmbio: só para quem pode ter um, e o nome diz se a página já sabe', () => {
  const titulo = (marca, modelo, lido) => sobreOCambio({ marca, modelo }, lido)?.titulo ?? null;
  assert.equal(titulo('Volkswagen', 'Voyage', true), 'Guia do câmbio I\u2011Motion (ASG)');
  assert.match(titulo('Volkswagen', null, false), /^Guia do câmbio I\u2011Motion \(ASG\), se este carro tem$/);
  assert.notEqual(titulo('Volkswagen', 'up!', true), titulo('Volkswagen', 'Voyage', true)); // o do up! é elétrico, outro câmbio
  assert.match(titulo('Fiat', 'Linea', true), /Dualogic/);
  assert.deepEqual([titulo('Fiat', 'Toro'), titulo('Chevrolet', 'Agile'), titulo(null, null)], [null, null, null]);
  for (const a of guiasDoCambio) assert.ok(a.titulo && a.linhas.length && a.linhas.every(Boolean) && a.fontes.length, a.titulo);
});

// Um carro de verdade para cada regra de modelo. Vem de editais públicos de 2021 a 2026: os 8 primeiros caracteres do chassi (código do modelo,
// igual em milhares de carros), o modelo como o edital escreve e o nome que a página deve dar. O número de série não está aqui.
const DE_EDITAL = `
9BWAA05U VW/GOL 1.0 = Gol
9BWDB05U VW VOYAGE 1.6 = Voyage
9BWJL45U VW SAVEIRO CD RB MPI = Saveiro
9BWAA05W VW/GOL 1.0 GIV = Gol (geração 4)
9BWCA05X VW/GOL 1.0 PLUS = Gol (geração 3)
9BWEB05X VW/SAVEIRO 1.6 = Saveiro (geração 3)
9BWAA05Z VW/FOX 1.0 GII = Fox ou CrossFox
9BWAG412 VW/UP TAKE MA = up!
9BWDL5BZ VW VIRTUS AF = Virtus
9BWCH6CH VW/NIVUS CL TSI = Nivus
9BWHB09N VW/POLO 1.6 = Polo (até 2014)
9BWMF07X VW/KOMBI = Kombi
9BWZZZ23 VW/KOMBI = Kombi
9BWZZZ37 VW/GOL 1000I = Gol (geração 2)
9BWZZZ55 VW/LOGUS GLI 1.8 = Logus
8AWZZZ6K IMP/VW POLO CLAS. 1.8 MI = Polo Classic
9BWAB41J VW/GOLF 1.6 SPORTLINE = Golf
3VWDJ216 I/VW JETTA 2.0 = Bora ou Jetta
9BD11056 FIAT/LINEA ABSOL. 1.8 DL = Linea
9BD11812 FIAT/PUNTO ELX 1.4 = Punto
9BD13531 FIAT/IDEA ADVENTURE FLEX = Idea
9BD14600 FIAT/FIORINO = Uno ou Fiorino
9BD15802 FIAT UNO MILLE 1.0 FIRE FLEX = Uno Mille
9BD17102 FIAT/PALIO FIRE = Palio
9BD17203 FIAT/SIENA FIRE = Siena
9BD17350 FIAT/PALIO WEEK TREKKING = Palio Weekend
9BD17824 FIAT/PALIO 1.6 = Palio, Siena, Weekend ou Strada (primeira geração)
9BD18523 FIAT/MAREA ELX = Marea
9BD19241 FIAT/STILO FLEX DUALOGIC = Stilo
9BD19510 FIAT/UNO VIVACE 1.0 = Uno
9BD19626 FIAT/PALIO SPORTING 1.6 = Palio (2012 em diante)
9BD19821 FIAT/BRAVO ESSENCE 1.8 = Bravo
9BD25504 FIAT/FIORINO FLEX = Fiorino
9BD2651D FIAT FIORINO WORKING = Fiorino
9BD27804 FIAT/STRADA ADVENT FLEX = Strada
9BD281A2 FIAT STRADA ENDURANCE CS = Strada (2020 em diante)
9BD341A5 FIAT/MOBI LIKE = Mobi
8AP359AF FIAT CRONOS DRIVE 1.3 = Cronos
98822611 FIAT/TORO FREEDOM AT = Toro
9BGKL48U CHEVROLET/ONIX 10MT JOYE = Onix
9BGKS69G CHEV/PRISMA 1.0MT LT = Prisma
9BGJC692 CHEVROLET/COBALT 18A LTZ = Cobalt
9BGJP752 CHEVROLET SPIN 18L AT PREMIER = Spin
9BGJK19B GM/VECTRA GLS = Vectra
9BGJK69Y GM/MONZA SL E 2.0 = Monza
9BGRD08X GM/CELTA 3 PORTAS = Celta
8AGSA199 CHEVROLET/CLASSIC LIFE = Classic
9BGSC08Z GM/CORSA WIND = Corsa
9BGXF68X GM/CORSA HATCH = Corsa
9BGXN75G GM/MERIVA SS = Meriva
9BGTS75D GM/ZAFIRA COMFORT = Zafira
9BGTR69W GM/ASTRA SEDAN ADVANTAGE = Astra
8AGCN48X I/CHEVROLET AGILE LTZ = Agile
8AGBB69S I/CHEV CRUZE LT NB AT = Cruze
9BG148MH CHEVROLET/S10 LTZ DD4 = S10
8AG116DJ GM/TRACKER 2.0 = Tracker (até 2009)
9BFZD55J FORD/FIESTA HA 1.5L S = Fiesta
9BFZB55H FORD/ECOSPORT SE AT 2.0 = EcoSport
9BFBLZGD FORD/KA = Ka
8AFFZZFF I/FORD FOCUS 2.0L FC = Focus
3FA6P0D9 I/FORD FUSION AWD GTDI = Fusion
93Y5SRD0 RENAULT/SANDERO AUTH 10 = Sandero
93Y4SRD0 RENAULT/LOGAN EXPR 1016V = Logan
93YHSR2L RENAULT/DUSTER 20 D 4X2A = Duster
93Y9SR3H RENAULT OROCH 16 4X2 = Oroch
93YRBB00 RENAULT/KWID INTENS 10MT = Kwid
8A1BB821 I/RENAULT CLIO EXP1016VH = Clio
93YLM2M1 RENAULT/MEGANE SD EXPR 16 = Mégane
93YKM263 RENAULT MEGANE GRAND TOUR = Mégane Grand Tour
93YJ6200 RENAULT MASTER MINIBUS L3 = Master
8A1LZLH0 I/RENAULT FLUENCE DYN20M = Fluence
3N1AB6AD I/NISSAN SENTRA 2.0 FLEX = Sentra
3N1BC1AS I/NISSAN TIIDA SEDAN 18F = Tiida Sedan
3N1CN7AD I/NISSAN VERSA 16SV FLEX = Versa
3N1DK3CD I/NISSAN MARCH 10S FLEX = March
94DCMUD2 NISSAN/FRONTIER 4X4 XE = Frontier
94DTEND2 NISSAN/XTERRA 2.8 SE = Xterra
9BR53ZEC TOYOTA/COROLLA SEG18FLEX = Corolla
9BRK19BT TOYOTA/ETIOS HB X 13L MT = Etios
93HFA666 HONDA/CIVIC LXL FLEX = Civic
93HGE574 HONDA/FIT LX FLEX = Fit
9BHBG41C HYUNDAI/HB20S 1.0M COMF = HB20S
9BHBG51C HYUNDAI/HB20 1.0M COMFOR = HB20
KMHSH81G I/HYUNDAI SANTA FE 3.5 = Santa Fe
KNAFW411 I/KIA CERATO SX2 1.6L = Cerato
KNAKG811 I/KIA SPORTAGE = Sportage
9362AKFW PEUGEOT/206 14 PRESENCE = 206
8AD2MKFW I/PEUGEOT 207HB XR = 207
9362VKFW PEUGEOT/HOGGAR ACTIVE = Hoggar
936CLNFN PEUGEOT/208 GRIFFE A = 208
8AD4CNFN I/PEUGEOT 308 ALLURE = 308
8AD4DRFJ I/PEUGEOT 408 ALLURE = 408
8AEGCN6A PEUGEOT PARTNER FURG = Partner
935CHN6A CITROEN/PICASSO II16GLXF = Xsara Picasso
935CNFCA CITROEN AIRCROSS = Aircross
935SLYFY CITROEN/C3 90M TENDANCE = C3
8BCLDRFJ I/CITROEN C4 PALLAS20G F = C4 Pallas
93XGNK74 MMC/L200 4X4 GL = L200
93XPRK99 MMC/PAJERO SPORT HPE = Pajero Sport
98RDC21B CAOACHERY/ARRIZO5 RXT = Arrizo 5
LVVDB11B I/CHERY CELER 1.5FLEX HB = Celer ou Cielo
LJ12FKR1 I/JAC J3 TURIN = J3
LSCBB13D I/CHANGAN CHANA SC13D = Chana
1J4GW58N I/JEEP GCHEROKEE LIMITED = Grand Cherokee
YV1DZ90H I/VOLVO XC60 3.0T R-DESIGN = XC60
WDBJF70W I/MERCEDES E430 = Classe E
W1NYC7GJ I/M.BENZ AMG G63 4M = Classe G
WAUAFC8K I/AUDI A4 2.0TFSI = A4
99ADV78V AUDI/A3 LM 220CV = A3
98M8M700 BMW/328I ACTIVE FLEX = Série 3
WBAKS410 I/BMW X5 XDRIVE30D = X5
WBAWX310 I/BMW X3 XDRIVE20I WX31 = X3
SALVA2BG I/LR EVOQUE PRESTIGE 5D = Range Rover Evoque
8AC90764 I/M.BENZ SPRINTER AMBUL = Sprinter
93ZK50C0 IVECO DAILY 50C17 MINIBUS = Daily
93ZA01LF IVECO TECTOR 150E21 = Tector
9532E82W VW 15.190 EOD ESC HD = caminhão ou ônibus
9BM68827 M.BENZ LO 812 = ônibus LO
93PB39N3 MPOLO VOLARE W9 ESC = Volare`;

test('modelo provável: uma amostra de carro de verdade para cada regra', () => {
  const linhas = DE_EDITAL.trim().split('\n');
  assert.ok(linhas.length > 110);
  for (const linha of linhas) {
    const [, inicio, doEdital, nome] = linha.match(/^(\S{8}) (.+) = (.+)$/);
    assert.equal(modeloDoChassi(`${inicio}XX1234567`), nome, doEdital);
  }
});

test('modelo: fora das regras fica AUSENTE, e o que vem depois da 8ª letra não muda nada', () => {
  for (const x of [null, '', '9BW', '9BGTESTEXDX123456', 'ZZZZZZZZZZZZZZZZZ']) assert.equal(modeloDoChassi(x), null, String(x));
  assert.equal(modeloDoChassi('9BWDB05UXFT000001'), modeloDoChassi('9BWDB05U'));
});
