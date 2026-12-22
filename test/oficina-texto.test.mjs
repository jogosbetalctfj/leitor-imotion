// Leitor da oficina: o que sai do celular. Sem apelido, chassi ou placa, e com o AUSENTE à vista.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { lerMotor } from '../oficina/leitura-oficina.js';
import { NOMES, nomeDaFalha } from '../oficina/falhas.js';
import { Casos, textoDaContagem } from '../oficina/casos.js';
import { QUEIXAS, ausentes, carroPelaCentral, dataHora, emFrase, linhasDoLog, navegador, textoDaFalha, textoDaLeitura, valor } from '../oficina/texto.js';

const fuso = 'America/Sao_Paulo';
const memoria = (inicio = {}) => {
  const m = new Map(Object.entries(inicio));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};
async function ler(nome) {
  const elm = new ELM(new CarroOficina(CARROS[nome], { atraso: 0 }));
  const r = await lerMotor(elm, { agora: () => new Date('2027-01-04T12:30:00Z') });
  return { r, log: elm.log };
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
  assert.match(t, /\*AUSENTE:\* falhas permanentes \(o carro disse que não oferece essa lista\)\n\*Não foi lido:\* câmbio, ABS, airbag, painel/);
  assert.match(t, /\n03: 7E8 04 43 01 03 03\n/); // dado bruto, para conferir a leitura depois
  assert.ok(!t.includes('SIMULADO'));
  assert.match(textoDaLeitura(r, caso, { fuso, simulado: true }), /^\*CARRO SIMULADO, dados inventados\*\n/);
});

// O que o primeiro carro de verdade mostrou que faltava.
test('a tensão da bateria abre a lista do "Agora", mesmo quando nenhum sensor responde', async () => {
  const { r } = await ler('falhando');
  const t = textoDaLeitura(r, { n: 1, queixas: [] }, { fuso });
  assert.match(t, /\n\*Agora:\*\ntensão da bateria 14,0 V · rotação 850 rpm · /);
  assert.equal(t.match(/14,0 V/g).length, 1); // uma vez só: saiu da linha técnica
  assert.match(textoDaLeitura({ ...r, sensores: [], sondas: [], malha: null }, { n: 1, queixas: [] }, { fuso }), /\n\*Agora:\*\ntensão da bateria 14,0 V\n/);
  assert.ok(!/tensão da bateria/.test(textoDaLeitura({ ...r, adaptador: { ...r.adaptador, tensao: null } }, { n: 1, queixas: [] }, { fuso })));
});

test('carro a gás com o câmbio ruim: a queixa existe na lista e o GNV continua sigla', async () => {
  assert.ok(QUEIXAS.includes('Câmbio'));
  const t = textoDaLeitura((await ler('limpo')).r, { n: 2, queixas: ['Câmbio'], combustivel: 'GNV' }, { fuso });
  assert.match(t, /\*A oficina informou:\* queixa: câmbio · combustível na hora da leitura: GNV\n/);
});

test('motor frio: o texto avisa que o ajuste e as sondas ainda não valem', async () => {
  const aviso = /malha aberta, motor ainda frio: o ajuste de combustível e as sondas só valem com o motor quente\n/;
  assert.match(textoDaLeitura((await ler('limpo')).r, { n: 3, queixas: [] }, { fuso }), aviso);
  assert.match(textoDaLeitura((await ler('falhando')).r, { n: 4, queixas: [] }, { fuso }), /\nmalha fechada, a sonda corrige a mistura\n/);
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
  assert.equal(t, '*Não leu* · 04/01/2027 09:30\n*O que aconteceu:* o carro não respondeu\n*Ano do carro:* até 2008\nTécnico: aviso "o adaptador não conseguiu falar com o carro" · página ensaio 2 · SM-A546E');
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
