// Leitor da oficina: o que sai do celular. Sem apelido, chassi ou placa, e com o AUSENTE à vista.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { VERSAO, lerMotor } from '../oficina/leitura-oficina.js';
import { NOMES, nomeDaFalha } from '../oficina/falhas.js';
import { Casos, textoDaContagem } from '../oficina/casos.js';
import { PERGUNTAS, diagnosticar } from '../oficina/diagnostico.js';
import { veredito } from '../oficina/exames.js';
import { dataHora, emFrase, minuscula, valor } from '../oficina/formato.js';
import {
  QUEIXAS, ausentes, avisoDoCambio, carroPelaCentral, linhasDoLog, medidas, navegador, nomeDoCarro, notaDoMotorFrio, perguntaCombustivel, textoDaFalha, textoDaLeitura, textoParaODono,
} from '../oficina/texto.js';
import { ELMOficina } from '../oficina/trava.js';

const fuso = 'America/Sao_Paulo';
const memoria = (inicio = {}) => {
  const m = new Map(Object.entries(inicio));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
// Cada carro simulado é lido uma vez só, e cada teste recebe uma cópia.
const lidas = new Map();
async function ler(nome, quando = '2027-01-04T12:30:00Z') {
  const chave = `${nome} ${quando}`;
  if (!lidas.has(chave)) {
    const elm = new ELMOficina(new CarroOficina(CARROS[nome], { atraso: 0 }));
    lidas.set(chave, lerMotor(elm, { agora: () => new Date(quando) }).then((r) => ({ r, log: elm.log })));
  }
  return structuredClone(await lidas.get(chave));
}

test('o texto leva os fatos e as respostas da oficina, e não leva o apelido do carro', async () => {
  const { r, log } = await ler('falhando');
  const casos = new Casos(memoria());
  const { n } = casos.novaLeitura(r, log);
  const caso = casos.mudar(n, { apelido: 'Gol do João RIO2A18', combustivel: 'Etanol', queixas: ['Falhando', 'Sem força'] });
  const t = textoDaLeitura(r, caso, { log, fuso });
  assert.ok(!/João|RIO2A18|Gol/.test(t));
  assert.match(t, /^\*Leitura 001\* · 04\/01\/2027 09:30\n\*Carro:\* Chevrolet, ano-modelo 2013\n\*Luz da injeção:\* acesa · motor ligado\n/);
  assert.match(t, /• P0303 \(confirmada\): Falha de combustão no cilindro 3\n• P0171 \(pendente\): Mistura pobre/);
  assert.match(t, /\*A oficina informou:\* queixa: falhando, sem força · combustível na hora da leitura: etanol\n/);
  assert.match(t, /\*AUSENTE:\* falhas permanentes \(o carro disse que não oferece essa lista\)\n\*Não foi lido:\* câmbio, ABS, airbag e painel \(procurei/);
  assert.match(t, /\n03: 7E8 04 43 01 03 03\n/); // dado bruto, para conferir a leitura depois
  assert.ok(!t.includes('SIMULADO'));
  assert.match(textoDaLeitura(r, caso, { fuso, simulado: true }), /^\*CARRO SIMULADO, dados inventados\*\n/);
});

// O que o primeiro carro de verdade mostrou que faltava.
test('a tensão abre a lista do "Agora", mesmo quando nenhum sensor responde', async () => {
  const { r } = await ler('falhando');
  const t = textoDaLeitura(r, { n: 1, queixas: [] }, { fuso });
  assert.match(t, /\n\*Agora:\*\ntensão com o motor ligado 14,0 V · rotação \d+ rpm · /);
  assert.equal(t.match(/14,0 V/g).length, 1); // uma vez só: saiu da linha técnica
  assert.match(textoDaLeitura({ ...r, sensores: [], sondas: [], malha: null }, { n: 1, queixas: [] }, { fuso }), /\n\*Agora:\*\ntensão com o motor ligado 14,0 V\n/);
  assert.ok(!/tensão com/.test(textoDaLeitura({ ...r, adaptador: { ...r.adaptador, tensao: null } }, { n: 1, queixas: [] }, { fuso })));
});

// 12,2 V com a chave ligada pareceu bateria fraca; com tudo desligado, a mesma bateria tinha 12,8 V.
test('a tensão diz em que condição foi medida: motor ligado, só a chave, ou não se sabe', async () => {
  const nome = (r) => medidas(r)[0].nome;
  assert.equal(nome((await ler('falhando')).r), 'tensão com o motor ligado');
  assert.equal(nome((await ler('limpo')).r), 'tensão com a chave ligada');
  assert.equal(nome({ ...(await ler('limpo')).r, motorLigado: null }), 'tensão da bateria');
});

// Carro que veio pelo câmbio, leitura do motor limpa: nada na tela dizia por onde seguir.
test('queixa de câmbio: diz o que foi lido dele, o que ficou de fora e por onde seguir', async () => {
  assert.ok(QUEIXAS.includes('Câmbio ou embreagem'));
  const aviso = async (carro, queixas = ['Luz acesa', 'Câmbio ou embreagem']) => avisoDoCambio({ queixas, leitura: (await ler(carro)).r });
  for (const queixas of [[], ['Outra coisa']]) assert.equal(await aviso('falhando', queixas), null);
  const semMarca = await aviso('limpo'); // a central não disse a marca: pode ser um I-Motion
  assert.equal(semMarca.leitor, true);
  assert.equal(semMarca.titulo, 'O defeito do câmbio não aparece nesta leitura');
  assert.match(semMarca.texto, /^Procurei o módulo dele, e ninguém respondeu\. Para Volkswagen I.Motion.*Só testar o adaptador/);
  const antiga = avisoDoCambio({ queixas: ['Câmbio ou embreagem'], leitura: { ...(await ler('limpo')).r, outros: undefined } }); // guardada por uma versão que não procurava
  assert.match(antiga.texto, /^Ela não chegou ao módulo dele\./);
  const lido = await aviso('jeep'); // o módulo do câmbio respondeu na busca e deu a lista
  assert.deepEqual([lido.titulo, lido.leitor], ['O câmbio já foi lido junto', false]);
  const outro = await aviso('falhando'); // Chevrolet
  assert.equal(outro.leitor, false);
  assert.ok(/ninguém respondeu/.test(outro.texto) && !/I.Motion|Dualogic/.test(outro.texto));
  const fiat = await aviso('dualogic'); // o módulo dele respondeu ao padrão, só com o básico
  assert.equal(fiat.leitor, false);
  assert.match(fiat.texto, /^Os detalhes ficam no módulo dele\. Câmbio Dualogic ou GSR pede um scanner/);
});

test('câmbio I-Motion: lido, a página não manda ler de novo; sem resposta, avisa mesmo sem queixa e deixa repetir', async () => {
  const { r } = await ler('imotion');
  assert.equal(avisoDoCambio({ queixas: [], leitura: r }), null);
  const lido = avisoDoCambio({ queixas: ['Câmbio ou embreagem'], leitura: r });
  assert.deepEqual([lido.titulo, lido.leitor, lido.repetir], ['O câmbio já foi lido junto', true, undefined]);
  const vw = (await ler('cambio')).r; // Volkswagen: a página procurou, e o módulo só deu o básico
  const semQueixa = avisoDoCambio({ queixas: [], leitura: vw });
  assert.deepEqual([semQueixa.titulo, semQueixa.leitor, semQueixa.repetir], ['O câmbio não foi lido', false, true]);
  assert.match(semQueixa.texto, /respondeu só o básico/);
  assert.equal(avisoDoCambio({ queixas: ['Câmbio ou embreagem'], leitura: vw }).leitor, true);
  const manual = avisoDoCambio({ queixas: [], leitura: { ...vw, modulos: ['7E8'] } });
  assert.match(manual.texto, /ninguém respondeu\. Se este carro é manual, está certo/);
  for (const [estado, re] of [['calado', /acordou, mas não respondeu/], ['caiu', /A ligação caiu/], ['sem adaptador', /adaptador não respondeu/]]) {
    assert.match(avisoDoCambio({ queixas: [], leitura: { ...vw, cambio: { ...vw.cambio, estado } } }).texto, re);
  }
});

test('carro a gás com o câmbio ruim: ter o kit não quer dizer que estava no gás', async () => {
  const { r } = await ler('limpo');
  const informou = (caso) => textoDaLeitura(r, { n: 2, queixas: ['Câmbio ou embreagem'], ...caso }, { fuso }).match(/\*A oficina informou:\* queixa: câmbio ou embreagem · combustível na hora da leitura: (.*)/)[1];
  assert.equal(informou({ combustivel: 'GNV', noGas: true }), 'GNV');
  assert.equal(informou({ combustivel: 'GNV', noGas: false }), 'álcool ou gasolina (o carro tem kit de gás)');
  for (const noGas of [null, undefined]) assert.equal(informou({ combustivel: 'GNV', noGas }), 'não confirmado (o carro tem kit de gás)'); // undefined: guardada antes de a pergunta existir
  assert.equal(informou({ combustivel: 'Etanol' }), 'etanol');
});

test('motor frio ou morno: o texto avisa que a mistura ainda não se julga', async () => {
  const aviso = 'Com o motor frio, o ajuste de combustível e as sondas ainda não servem para julgar a mistura.';
  const texto = (r) => textoDaLeitura(r, { n: 3, queixas: [] }, { fuso });
  assert.ok(texto((await ler('limpo')).r).includes(`\nmalha aberta, motor ainda frio\n${aviso}\n`));
  const { r } = await ler('falhando'); // 92 °C, malha fechada
  assert.match(texto(r), /\nmalha fechada, a sonda corrige a mistura\n\n/);
  const com = (agua, motorLigado = true) => ({ ...r, motorLigado, sensores: r.sensores.map((s) => (s.pid === 0x05 ? { ...s, valor: agua } : s)) });
  assert.ok(texto(com(60)).includes(`\nmalha fechada, a sonda corrige a mistura\n${aviso}\n`)); // morno: a sonda já corrige, mas ainda é cedo
  assert.deepEqual([70, 71].map((agua) => notaDoMotorFrio(com(agua)) !== ''), [true, false]);
  assert.equal(notaDoMotorFrio(com(40, false)), ''); // só a chave ligada: não há mistura para julgar
  assert.equal(notaDoMotorFrio({ ...r, sensores: [] }), ''); // sem a temperatura, não se inventa
});

test('leitura que esperou o motor esquentar: o texto diz de quanto a quanto, e se parou de subir', async () => {
  const { r } = await ler('falhando');
  const linha = (espera) => textoDaLeitura({ ...r, espera }, { n: 7, queixas: [] }, { fuso }).match(/^\*Antes de ler.*$/m)?.[0];
  assert.equal(linha({ motivo: 'quente', de: 46, ate: 82, min: 14 }), '*Antes de ler, esperei o motor esquentar:* a água foi de 46°C a 82°C em 14 min');
  assert.equal(linha({ motivo: 'parou de subir', de: 46, ate: 66, min: 22 }), '*Antes de ler, esperei o motor esquentar:* a água foi de 46°C a 66°C em 22 min e parou de subir');
  assert.match(linha({ motivo: 'a pedido', de: 46, ate: 46, min: 0 }), /a água foi de 46°C a 46°C em menos de 1 min$/);
  assert.equal(linha({ motivo: 'quente', de: null, ate: null, min: 1 }), undefined); // o carro não informa a temperatura
  assert.equal(linha(undefined), undefined);
});

test('mesmo carro: acha a última leitura igual, traz o que já foi respondido e desfaz', async () => {
  const casos = new Casos(memoria());
  const nova = async (nome, hora) => casos.novaLeitura((await ler(nome, `2027-01-04T${hora}:00Z`)).r);
  const a = await nova('falhando', '09:00');
  casos.mudar(a.n, { apelido: 'Onix prata', queixas: ['Falhando'], combustivel: 'GNV', noGas: true, ano: '2009 ou 2010' });
  assert.equal(casos.anteriorIgual(a), null);
  const outro = await nova('antigo', '09:10');
  assert.equal(casos.anteriorIgual(outro), null); // a central disse outra coisa: é outro carro

  const b = await nova('falhando', '12:00'); // 3 horas depois
  assert.equal(casos.anteriorIgual(b).n, a.n);
  casos.juntar(b.n, a.n);
  assert.deepEqual([b.apelido, b.queixas, b.combustivel, b.noGas, b.ano, b.mesmoCarro], ['Onix prata', ['Falhando'], 'GNV', null, '2009 ou 2010', 1]);
  assert.match(textoDaLeitura(b.leitura, b, { fuso }), /^\*Carro:\* Chevrolet, ano-modelo 2013 · o mesmo da leitura 001$/m);
  b.queixas.push('Sem força');
  assert.deepEqual(a.queixas, ['Falhando']); // mudar uma não muda a outra
  casos.separar(b.n);
  assert.deepEqual([b.apelido, b.queixas, b.combustivel, b.ano, b.mesmoCarro], ['', [], null, '2011 em diante', null]);

  casos.mudar(b.n, { apelido: 'Onix do pátio' });
  casos.juntar(b.n, a.n);
  assert.deepEqual([b.apelido, b.queixas], ['Onix do pátio', ['Falhando']]); // só completa o que falta
  assert.equal(casos.anteriorIgual(await nova('falhando', '15:01')), null); // passou de 3 horas
});

test('mesmo carro sem identificação da central: oferece a anterior, e o texto não inventa a marca', async () => {
  const casos = new Casos(memoria());
  const nova = async (nome) => casos.novaLeitura((await ler(nome)).r);
  const a = await nova('limpo');
  await nova('falhando');
  const b = await nova('limpo');
  assert.equal(casos.anteriorIgual(b).n, a.n);
  casos.juntar(b.n, a.n);
  assert.match(textoDaLeitura(b.leitura, b, { fuso }), /^\*Carro:\* o mesmo da leitura 001$/m);
});

test('que carro é: o que a central disse, o que faltou e o número da peça', async () => {
  const texto = (r, caso) => textoDaLeitura(r, { n: 6, queixas: [], ...caso }, { fuso });
  const { r } = await ler('falhando');
  assert.match(texto(r), /^Técnico: .* · central SIMULADA-01 0303 · adaptador /m);
  assert.equal(carroPelaCentral({ carro: { marca: 'Fiat', ano: null } }), 'Fiat');
  assert.equal(carroPelaCentral({ carro: { marca: null, ano: 2017 } }), 'Ano-modelo 2017');
  assert.equal(carroPelaCentral({ carro: null }) + carroPelaCentral({}), '');

  const calado = (await ler('limpo')).r;
  assert.match(texto(calado), /\*AUSENTE:\* marca e ano do carro \(não vieram da central\)\n[^]* · central AUSENTE · /);
  assert.ok(!/\*Carro:/.test(texto(calado)));
  assert.match(ausentes((await ler('muitas')).r).join(), /marca do carro \(fabricante fora da nossa lista\)/);
});

test('o ano que a central informa já vem marcado; a oficina corrige, e a correção aparece no texto', async () => {
  const casos = new Casos(memoria());
  const { r } = await ler('antigo'); // 2008
  const caso = casos.novaLeitura(r);
  assert.equal(caso.ano, 'Até 2008');
  assert.deepEqual(casos.contagem().porAno, { 'Até 2008': { total: 1, leu: 1 } });
  const texto = () => textoDaLeitura(r, caso, { fuso });
  assert.ok(!/A oficina informou/.test(texto())); // foi a central que disse, não a oficina
  casos.mudar(caso.n, { ano: '2011 em diante' });
  assert.match(texto(), /\*Carro:\* Fiat, ano-modelo 2008\n[^]*\*A oficina informou:\* ano: 2011 em diante\n/);
  assert.deepEqual(casos.contagem().porAno, { '2011 em diante': { total: 1, leu: 1 } });
  assert.equal(casos.novaLeitura((await ler('limpo')).r).ano, null);
});

test('o completo separa o que o carro disse da pista da página, e a pista vem com o teste', async () => {
  const texto = async (nome, caso) => textoDaLeitura((await ler(nome)).r, { n: 8, queixas: [], ...caso }, { fuso });
  const t = await texto('falhando');
  assert.match(t, /\n\*Levantamento:\* em vermelho: mistura de ar e combustível \(correção de \+24%, pobre\)\. em amarelo: /);
  assert.match(t, /\n\*Pista da página, ainda sem conferir no carro:\*\n• Vela, cabo ou bobina do cilindro 3 \(pista forte; explica P0303 e P0171\)\n {2}Teste: /);
  assert.ok(t.indexOf('*Falhas (2):*') < t.indexOf('*Pista da página')); // os fatos primeiro
  assert.ok(!/Pista da página/.test(await texto('limpo'))); // sem alerta, sem causa
  assert.match(await texto('limpo', { queixas: ['Não pega'] }), /queixa: não pega/);
  const vw = await texto('imotion');
  assert.match(vw, /^\*Carro:\* Volkswagen, ano-modelo 2015 · modelo provável: Voyage$/m);
  assert.match(vw, /\n\*Câmbio I.Motion:\* 3 falhas\n• P060A \(guardada\): .*\n• P0810 \(guardada\): /);
  assert.match(vw, /^\*Não foi lido:\* ABS, airbag e painel \(procurei, e a lista de falhas não veio\)$/m); // o câmbio saiu daqui
});

test('as respostas de depois do diagnóstico saem no texto, com o nome da pergunta', async () => {
  const casos = new Casos(memoria());
  const caso = casos.novaLeitura((await ler('falhando')).r);
  assert.deepEqual(caso.respostas, {});
  casos.mudar(caso.n, { respostas: { velas: 'Não', quando: ['Frio', 'Acelerando'], outroPosto: null } });
  assert.match(textoDaLeitura(caso.leitura, caso, { fuso }), /\*A oficina informou:\* quando acontece: frio, acelerando · velas trocadas há pouco: não\n/);
  const outra = casos.novaLeitura(caso.leitura);
  casos.juntar(outra.n, caso.n);
  assert.deepEqual(outra.respostas, caso.respostas);
  casos.separar(outra.n);
  assert.deepEqual(outra.respostas, {});
});

test('para o dono do carro: sem código, sem sigla e sem dado bruto; com a causa, o porquê, o teste e como evitar', async () => {
  const dono = async (nome, caso) => textoParaODono((await ler(nome)).r, { n: 9, queixas: [], apelido: 'Gol do João', ...caso }, { fuso });
  for (const nome of ['falhando', 'imotion', 'dualogic', 'diesel', 'hibrido', 'fervendo', 'limpo', 'antigo', 'cambio', 'muitas', 'cortado', 'apagado', 'frio']) {
    const t = await dono(nome);
    assert.ok(!/\b[PBCU][0-3][0-9A-F]{3}\b|João|7E8|central SIMULADA|undefined|null|\[object/.test(t), `${nome}: ${t}`);
    assert.match(t, /Não é (revisão nem )?orçamento\.$/);
    assert.ok(!/\((MAP|MAF|STFT|LTFT)\)/.test(t), `${nome}: ${t}`);
    assert.match(t, /\*Esta leitura não vê:\* /);
  }
  const t = await dono('falhando');
  assert.match(t, /^\*Seu carro: Chevrolet 2013\*\nLeitura do computador do carro em 04\/01\/2027 09:30\.\n\n\*O que ele acusou:\* a luz da injeção está acesa e 2 alertas\.\n\*O que deve ser:\* vela, cabo ou bobina do cilindro 3\./);
  for (const parte of ['*Por que acontece:* ', '*O teste antes de trocar peça:* ', '*Como evitar:* ', '*Em ordem:* ']) assert.ok(t.includes(parte), parte);
  assert.match(await dono('limpo'), /\*O que ele acusou:\* nada\. Nenhum alerta no que esta leitura alcança\./);
  assert.ok(!/O que deve ser|Onde está/.test(await dono('limpo')));
  assert.match(await dono('fervendo'), /\*Atenção:\* não rode com o carro/);
  assert.match(await dono('cortado'), /a leitura veio incompleta/);
  assert.match(await dono('cambio'), /\*Onde está:\* falha do câmbio\. A causa ainda não se sabe/);
});

test('combustível: não pergunta o que a leitura já respondeu', async () => {
  assert.deepEqual(await Promise.all(['falhando', 'hibrido', 'diesel'].map(async (n) => perguntaCombustivel((await ler(n)).r))), [true, true, false]);
  assert.equal(perguntaCombustivel({ combustivel: 'elétrico', testes: null }), false);
});

test('nome do carro, para título e lista', () => {
  const nome = (carro, comAno) => nomeDoCarro({ carro }, comAno);
  assert.equal(nome({ marca: 'Volkswagen', ano: 2015, modelo: 'Voyage' }), 'Volkswagen Voyage 2015');
  assert.equal(nome({ marca: 'Fiat', ano: 2022, modelo: 'Strada (2020 em diante)' }, false), 'Fiat Strada');
  assert.equal(nome({ marca: null, ano: 2017 }), 'Ano-modelo 2017');
  assert.equal(nome(null), '');
});

// Quem já tem leitura guardada no celular abre a página nova com ela.
test('leitura guardada antes da versão nova abre sem erro, em todas as peças da tela', async () => {
  for (const nome of ['falhando', 'imotion', 'dualogic', 'diesel', 'limpo', 'antigo', 'cambio', 'muitas', 'cortado', 'apagado', 'frio']) {
    const { r } = await ler(nome);
    const nova = diagnosticar(r).alertas.length;
    const antiga = structuredClone(r);
    for (const campo of ['compressao', 'variacao', 'queima', 'viagens', 'cambio']) delete antiga[campo]; // o ensaio 4 não tinha
    if (antiga.carro) delete antiga.carro.modelo;
    antiga.versao = 'ensaio 4';
    const caso = { n: 3, queixas: ['Falhando', 'Câmbio ou embreagem'], apelido: '' }; // nem respostas
    const d = diagnosticar(antiga, caso);
    assert.ok(d.alertas.length <= nova);
    for (const t of [textoDaLeitura(antiga, caso, { fuso }), textoParaODono(antiga, caso, { fuso }), ausentes(antiga).join(), avisoDoCambio({ ...caso, leitura: antiga })?.texto ?? '']) assert.ok(!/undefined|NaN|\[object/.test(t), `${nome}: ${t}`);
    assert.ok(['falha', 'pendente', 'incompleta', 'limpa'].includes(veredito(antiga)));
  }
});

// Cada carro responde uma parte. Aqui falta uma coisa de cada vez, e depois quase tudo.
test('falte o que faltar, a página abre e nenhum texto sai com "undefined"', async () => {
  const sem = (r, campo) => ({ ...r, [campo]: Array.isArray(r[campo]) ? [] : campo === 'listas' ? {} : campo === 'retrato' ? { estado: 'sem resposta', codigo: null, valores: [] } : null });
  const contou = { queixas: ['Falhando', 'Sem força', 'Gastando muito', 'Não pega', 'Esquentando', 'Câmbio ou embreagem'], combustivel: 'GNV', noGas: true, respostas: Object.fromEntries(PERGUNTAS.map((q) => [q.id, q.varias ? q.opcoes : q.opcoes[0]])) };
  for (const nome of ['falhando', 'imotion', 'dualogic', 'diesel', 'antigo', 'apagado']) {
    const { r } = await ler(nome);
    const faltas = {
      nada: r,
      ...Object.fromEntries(['adaptador', 'rede', 'modulos', 'motor', 'carro', 'combustivel', 'compressao', 'norma', 'central', 'motorLigado', 'luz', 'contagem', 'falhas', 'listas', 'retrato', 'sensores', 'sondas', 'variacao', 'malha', 'testes', 'queima', 'viagens', 'cambio'].map((campo) => [campo, sem(r, campo)])),
      tensao: { ...r, adaptador: { ...r.adaptador, tensao: null } },
      'toda medida': { ...sem(sem(sem(r, 'sensores'), 'sondas'), 'variacao'), adaptador: { ...r.adaptador, tensao: null } },
      ...Object.fromEntries(r.sensores.map((x) => [`sensor ${x.nome}`, { ...r, sensores: r.sensores.filter((y) => y !== x) }])),
      ...Object.fromEntries((r.cambio?.valores ?? []).map((x) => [`câmbio ${x.nome}`, { ...r, cambio: { ...r.cambio, valores: r.cambio.valores.filter((y) => y !== x) } }])),
    };
    for (const [falta, menos] of Object.entries(faltas)) {
      for (const caso of [{ n: 1, queixas: [] }, { n: 1, ...contou }]) {
        const d = diagnosticar(menos, caso);
        const escrito = [textoDaLeitura(menos, caso, { fuso }), textoParaODono(menos, caso, { fuso }), ausentes(menos).join(), nomeDoCarro(menos), avisoDoCambio({ ...caso, leitura: menos })?.texto, ...d.problemas.flatMap(({ causa: c }) => [c.titulo, c.porque, c.teste, ...c.cadeia, ...c.pistas, ...c.contra, ...c.falta])].join('\n');
        assert.ok(!/undefined|NaN|\[object|\bnull\b/.test(escrito), `${nome} sem ${falta}: ${escrito.match(/.*(undefined|NaN|\[object|\bnull\b).*/)?.[0]}`);
      }
    }
  }
});

test('leitura guardada por versão antiga: sai com a versão em que foi feita e não diz que faltou o que ela não perguntava', async () => {
  const { central, carro, ...antiga } = (await ler('limpo')).r;
  const t = textoDaLeitura({ ...antiga, versao: 'ensaio 1' }, { n: 5, queixas: [], ano: '2011 em diante' }, { fuso });
  assert.match(t, /· página ensaio 1$/m);
  assert.match(t, /\*A oficina informou:\* ano: 2011 em diante\n/);
  assert.ok(!/central|AUSENTE/.test(t), t);
});

test('nome do navegador: a marca de verdade, não o motor nem a marca falsa', () => {
  const v = (brand, version = '158.0.0.0') => ({ brand, version });
  assert.equal(navegador([v('Not A;Brand', '99'), v('Chromium'), v('Google Chrome')]), 'Google Chrome 158.0.0.0');
  assert.equal(navegador([v('Chromium'), v('Brave'), v('Not_A Brand', '24')]), 'Brave 158.0.0.0');
  assert.equal(navegador([v('Chromium'), v('Not)A;Brand', '8')]), 'Chromium 158.0.0.0');
  assert.equal(navegador(), null);
});

test('lista que não chegou inteira sai como AUSENTE, nunca como "nenhuma"', async () => {
  const { r } = await ler('cortado');
  const t = textoDaLeitura(r, { n: 12, queixas: [] }, { fuso });
  assert.match(t, /\*Falhas:\* AUSENTE/);
  assert.ok(!/nenhuma/.test(t));
  assert.match(textoDaLeitura((await ler('limpo')).r, { n: 13, queixas: [] }, { fuso }), /\*Falhas:\* nenhuma guardada no motor/);
});

test('quando não lê, o texto diz em que ponto parou', () => {
  const t = textoDaFalha({ etapa: 'carro-mudo', motivo: 'o adaptador não conseguiu falar com o carro', quando: '2027-01-04T12:30:00Z', ano: 'Até 2008', fuso, aparelho: 'SM-A546E' });
  assert.equal(t, `*Não leu* · 04/01/2027 09:30\n*O que aconteceu:* o carro não respondeu\n*Ano do carro:* até 2008\nTécnico: aviso "o adaptador não conseguiu falar com o carro" · página ${VERSAO} · SM-A546E`);
});

test('números como na oficina: vírgula, sinal e unidade', () => {
  assert.equal(valor({ valor: 14.8, un: '%', casas: 1, sinal: true }), '+14,8%');
  assert.equal(valor({ valor: 0, un: '%', casas: 1, sinal: true }), '0,0%');
  assert.equal(valor({ valor: -0.8, un: '%', casas: 1, sinal: true }), '-0,8%');
  assert.equal(valor({ valor: 1240, un: 'km' }), '1.240 km');
  assert.equal(valor({ valor: 92, un: '°C' }), '92°C');
  assert.equal(valor({ valor: 58, un: '' }), '58');
  assert.equal(emFrase(['confirmada', 'pendente', 'permanente']), 'confirmada, pendente e permanente');
  assert.equal(emFrase(['pendente']), 'pendente');
  assert.deepEqual(['EGR carbonizada', 'Água no diesel', 'I\u2011Motion parado'].map(minuscula), ['EGR carbonizada', 'água no diesel', 'I\u2011Motion parado']); // sigla não vira "eGR"
});

test('dados brutos: um pedido por linha, com a resposta ou o tempo esgotado ao lado', () => {
  assert.deepEqual(linhasDoLog([
    { dir: '>', texto: '0100' }, { dir: '<', texto: 'SEARCHING...\n7E8 06 41 00 BE 3E B8 13' }, { dir: '>', texto: '0105' }, { dir: '!', texto: 'Sem resposta em 6000 ms: 0105' },
  ]), ['0100: SEARCHING... | 7E8 06 41 00 BE 3E B8 13', '0105: Sem resposta em 6000 ms: 0105']);
});

test('nome das falhas: curto, sem palpite, e o que não se sabe fica AUSENTE', () => {
  assert.ok(Object.keys(NOMES).length >= 350);
  for (const [codigo, nome] of Object.entries(NOMES)) {
    assert.match(codigo, /^P[02][0-9A-F]{3}$/);
    assert.ok(nome.length > 5 && nome.length < 95 && !nome.endsWith('.'), `${codigo}: ${nome}`);
  }
  const nomes = { P0303: /combustão no cilindro 3/, P0171: /^Mistura pobre$/, P0420: /Catalisador/, P0335: /CKP/, P0340: /CMP/, P0118: /temperatura da água.*sinal alto/, P0443: /cânister/, P0562: /Tensão.*baixa/ };
  for (const [codigo, re] of Object.entries(nomes)) assert.match(nomeDaFalha(codigo).texto, re, codigo);
  // P1xxx é do fabricante: nem o relato de fórum do leitor principal entra aqui, porque só vale para um câmbio da VW
  for (const c of ['P1545', 'P175F']) assert.deepEqual(nomeDaFalha(c), { texto: 'código do fabricante (sem descrição pública confirmada)', fonte: 'AUSENTE' }, c);
});

test('contagem: resultado, ano e envios, sem carro e sem dono', async () => {
  const casos = new Casos(memoria());
  const { r } = await ler('limpo');
  const a = casos.novaLeitura(r);
  casos.mudar(a.n, { ano: '2011 em diante', apelido: 'Palio da Dona Maria', enviada: true });
  casos.novaLeitura(r);
  casos.tentativa('carro-mudo', '2027-01-04T13:00:00Z').ano = 'Até 2008';
  casos.tentativa('nao-pareou', '2027-01-04T13:05:00Z');
  const t = textoDaContagem(casos.contagem(), { dia: (iso) => dataHora(iso, fuso).slice(0, 10) });
  assert.equal(t, [
    '*Contagem do teste* · desde 04/01/2027', 'Tentativas: 4', '• leu: 2', '• o carro não respondeu: 1', '• o celular não abriu o adaptador: 1',
    'Por ano do carro:', '• 2011 em diante: leu 1 de 1', '• ano não informado: leu 1 de 2', '• Até 2008: leu 0 de 1',
    'Leituras enviadas: 1', 'Vezes que precisou apagar falha com outro aparelho: 0',
  ].join('\n'));
});

test('memória do celular: volta depois de fechar, não repete número e avisa quando não guarda', async () => {
  const { r } = await ler('limpo');
  const guarda = memoria();
  const casos = new Casos(guarda);
  casos.novaLeitura(r);
  casos.novaLeitura(r);
  casos.mudar(2, { apelido: 'Uno branco' });
  const depois = new Casos(guarda);
  assert.equal(depois.achar(2).apelido, 'Uno branco');
  depois.apagarTudo();
  assert.equal(depois.d.leituras.length + depois.d.tentativas.length, 0);
  assert.equal(depois.novaLeitura(r).n, 3); // o número anotado no papel nunca se repete

  assert.equal(new Casos(memoria({ 'oficina.ensaio': '{quebrado' })).novaLeitura(r).n, 1);
  const cheia = new Casos({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } });
  assert.equal(cheia.novaLeitura(r).n, 1);
  assert.equal(cheia.guardou, false);
});

test('guarda no máximo 150 leituras: a mais velha sai, a contagem fica', async () => {
  const { r } = await ler('limpo');
  const casos = new Casos(memoria());
  for (let i = 0; i < 152; i++) casos.novaLeitura(r);
  assert.equal(casos.d.leituras.length, 150);
  assert.equal(casos.achar(2), null);
  assert.equal(casos.achar(152).n, 152);
  assert.equal(casos.contagem().tentativas, 152);
});
