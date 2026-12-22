// v7: na v6 o câmbio do carro real (Magneti Marelli 0C3 927 735 D) respondeu no endereço 1A, deu identificação,
// sessão e 12 blocos, mas recusou a memória de falhas no formato VW (18 02 FF 00 → 7F 18 12) (22/12/2026).
// A v7 tenta os outros pedidos de LEITURA de falhas da norma, mostra os blocos com unidade (bar, A, °C, letras),
// lê blocos até o 0x40 e deixa escolher até 6 blocos no ao vivo. Estes testes falham na v6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import * as L from '../src/leitura.js';
import * as G from '../src/gravacao.js';
import { lerBlocoKWP, lerDTCsKWP, lerTextoModo9 } from '../src/protocolo.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';
import { ComandoBloqueado, exigirSomenteLeitura } from '../src/somente-leitura.js';

// O carro real como a v6 viu: rede da tomada calada, motor só no OBD padrão, câmbio acorda em 02 e responde no 1A.
const REAL = {
  cambio: 'linhaK', kbK: [0x6b, 0x8f], motorK: false, motorTP20: false, cambioOBD: false, redeCalada: true,
  tensaoMv: 12200, falhasMotor: [], cabecalhoK: '1A', blocosK: 'marelli',
};
// Hipóteses da v7 (dados inventados): o pedido de falhas que o módulo aceitaria
const OUTRO_FORMATO = { ...REAL, falhasK: '1800FF00' };
const NENHUM_FORMATO = { ...REAL, falhasK: 'nenhum' };

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ler(opcoes) {
  const t = new TransporteDemo({ atraso: 0, ...opcoes });
  const elm = new ELM(t);
  const r = await L.lerTudo(elm, { demo: true, esperaK: 0 });
  return { r, elm, t };
}
const enviados = (elm, desde = 0) => elm.log.slice(desde).filter((e) => e.dir === '>').map((e) => e.texto);
const semBloqueio = (elm) => assert.ok(!elm.log.some((e) => e.dir === 'x'), 'nenhum comando foi barrado pela trava');
// O bloco do relatório como o real chegou: 61, número, e 4 campos de 3 bytes (tipo, a, b)
const bloco = (n, ...campos) => [0x61, n, ...campos.flat()];

test('versão 7 ou mais nova', () => {
  assert.ok(Number(L.VERSAO) >= 7, L.VERSAO);
});

test('falhas: recusado o formato VW (7F 18 12), tenta o próximo pedido de leitura e para no 1º que responde', async () => {
  const { r, elm } = await ler(OUTRO_FORMATO);
  const k = r.linhaK;
  assert.equal(k.cabecalho, '1A');
  assert.ok(k.falhas, 'a memória de falhas foi lida');
  assert.equal(k.falhas.pedido, '18 00 FF 00');
  assert.equal(k.falhas.quantidade, 1);
  const pedidosFalhas = enviados(elm).filter((c) => /^1[378]/.test(c));
  assert.deepEqual(pedidosFalhas, ['1802FF00', '18020000', '1800FF00'], 'para no 1º que responde');
  assert.ok(k.recusas.some((x) => x.pedido === '18 02 FF 00' && /7F 18 12/.test(x.resposta)), JSON.stringify(k.recusas));
  const txt = textoRelatorio(r, elm.log);
  assert.ok(txt.includes('- falhas: 1 (lidas pelo pedido 18 00 FF 00)'), txt);
  semBloqueio(elm);
});

test('falhas: nenhum dos 7 pedidos de leitura responde = memória AUSENTE, com a pista do cabo Y', async () => {
  const { r, elm } = await ler(NENHUM_FORMATO);
  const k = r.linhaK;
  assert.ok(!k.falhas, 'nada de falhas inventadas');
  const pedidosFalhas = enviados(elm).filter((c) => /^1[378]/.test(c));
  assert.deepEqual(pedidosFalhas, L.PEDIDOS_FALHAS_K);
  assert.equal(pedidosFalhas.length, 7);
  const p = pistas(r).find((x) => x.includes('memória de falhas ficou AUSENTE'));
  assert.ok(p, pistas(r).join('\n'));
  assert.match(p, /7 pedido\(s\) de leitura/);
  assert.match(p, /cabo Y/);
  assert.ok(blocosLidos(r) >= 12, 'falhas recusadas não impedem os blocos');
  semBloqueio(elm);
});

test('trava: os pedidos de LEITURA de falhas passam; apagar falhas e início rápido continuam barrados', () => {
  for (const c of ['1802FF00', '18020000', '1800FF00', '18000000', '17FF00', '170000', '13']) {
    assert.equal(exigirSomenteLeitura(c, 'kwp'), true, c);
  }
  for (const c of ['14FF00', '1400', '14', '1804FF00', '18FF', '17FF', '13FF', '1802FF0000']) {
    assert.throws(() => exigirSomenteLeitura(c, 'kwp'), ComandoBloqueado, c);
  }
  assert.throws(() => exigirSomenteLeitura('ATFI'), ComandoBloqueado);
});

test('fórmulas: os valores crus da v6 viram bar, A, °C, letras e números', () => {
  // bloco 007 e 008 como no relatório da v6 (tipo, a, b)
  const b7 = lerBlocoKWP(bloco(7, [0x11, 32, 48], [0x05, 10, 120], [0x0e, 200, 45], [0x25, 0, 0]));
  assert.equal(b7.campos[0].texto, '"0"');
  assert.equal(b7.campos[1].valor, 20);
  assert.equal(b7.campos[1].un, '°C');
  assert.equal(b7.campos[2].valor, 45);
  assert.equal(b7.campos[2].un, 'bar');
  assert.ok(!('valor' in b7.campos[3]) && !('texto' in b7.campos[3]), '0x25 continua sem fórmula');
  const b8 = lerBlocoKWP(bloco(8, [0x18, 0, 0], [0x18, 0, 0], [0x18, 0, 0], [0x18, 10, 44]));
  assert.ok(Math.abs(b8.campos[3].valor - 0.44) < 1e-9);
  assert.equal(b8.campos[3].un, 'A');
  const b10 = lerBlocoKWP(bloco(10, [0x63, 6, 34], [0x30, 0, 195], [0x30, 2, 107], [0x30, 2, 107]));
  assert.deepEqual(b10.campos.map((c) => c.valor), [1570, 195, 617, 617]);
  const b11 = lerBlocoKWP(bloco(11, [0x63, 249, 157], [0x30, 0, 195], [0x63, 254, 12], [0x05, 10, 102]));
  assert.deepEqual(b11.campos.map((c) => c.valor), [-1635, 195, -500, 2]);
  const b4 = lerBlocoKWP(bloco(4, [0x11, 32, 88], [0x11, 78, 52], [0x11, 32, 49], [0x25, 0, 0]));
  assert.deepEqual(b4.campos.slice(0, 3).map((c) => c.texto), ['"X"', '"N4"', '"1"']);
});

test('relatório: bloco com letras e unidades, sem "sem fórmula" onde a fórmula é conhecida', async () => {
  const { r, elm } = await ler(OUTRO_FORMATO);
  const txt = textoRelatorio(r, elm.log);
  assert.match(txt, /- bloco 007: "0" · \d+ °C · \d+ bar · tipo 25 \(a=0 b=0, sem fórmula confirmada\)/);
  // os valores da demonstração mudam com a alavanca (N, A, N, R); o formato, não
  assert.match(txt, /- bloco 008: [\d,]+ A · [\d,]+ A · [\d,]+ A · 0,4 A/);
  assert.match(txt, /- bloco 002: "0" · "[NAR]" · tipo 25/);
  assert.match(txt, /- bloco 011: -[\d.]+ · \d+ · -\d+ · \d+ °C/);
});

function blocosLidos(r) {
  return r.linhaK.blocos.length;
}

test('blocos: lê além do 12 e para depois de 4 sem resposta seguidos', async () => {
  const { r, elm } = await ler(OUTRO_FORMATO);
  assert.deepEqual(r.linhaK.blocos.map((b) => b.bloco), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  const pedidos = enviados(elm).filter((c) => /^21[0-9A-F]{2}$/.test(c));
  assert.ok(['210D', '210E', '210F', '2110'].every((c) => pedidos.includes(c)), pedidos.join(' '));
  assert.ok(!pedidos.includes('2111'), 'parou depois de 4 sem resposta');
  assert.equal(L.MAX_BLOCOS_K, 0x40);
});

test('1ª tentativa: o câmbio que responde no 1A sem pausa é achado sem a busca (sem ATSI)', async () => {
  const { r, elm } = await ler(OUTRO_FORMATO);
  const k = r.linhaK;
  assert.deepEqual(k.sondas.map((x) => `${x.pedido}@${x.cabecalho}`), ['3E@02', '3E@1A']);
  assert.ok(!enviados(elm).includes('ATSI'), 'não precisou da busca');
  assert.ok(!k.busca?.achou);
  assert.ok(k.identificacao, 'identificação lida');
});

test('ao vivo: o site sugere 4 blocos com unidade + 2 com letras (no Marelli: 4, 5, 6, 7, 8, 9)', async () => {
  const { r } = await ler(OUTRO_FORMATO);
  const f = G.fonteAoVivo(r);
  assert.equal(f.tipo, 'linhaK');
  assert.deepEqual(f.blocos, [4, 5, 6, 7, 8, 9]);
  assert.deepEqual(f.disponiveis, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.ok(G.MAX_BLOCOS_VIVO >= 6, 'cabem os 6 sugeridos');
  // sem nenhuma fórmula conhecida (como na v6), ficam os primeiros
  const crus = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ bloco: n, campos: [{ tipo: 0x25, a: 0, b: 0 }] }));
  assert.deepEqual(G.escolherBlocos(crus), [1, 2, 3, 4, 5, 6]);
});

test('ao vivo: a lista digitada vale, sem repetir, até 6, só com blocos que existem', () => {
  assert.deepEqual(G.lerListaBlocos('2, 7 ,8;10 2'), [2, 7, 8, 10]);
  assert.deepEqual(G.lerListaBlocos('1 2 3 4 5 6 7 8 9 10 11 12'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].slice(0, G.MAX_BLOCOS_VIVO));
  assert.equal(G.lerListaBlocos('abc, 0, 300'), null);
  assert.equal(G.lerListaBlocos(''), null);
  const fonte = { blocos: [4, 5, 6, 7, 8, 9], disponiveis: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };
  assert.deepEqual(G.blocosDoAoVivo(fonte, '2, 7, 30, 8'), { blocos: [2, 7, 8], foraDaLista: [30] });
  assert.deepEqual(G.blocosDoAoVivo(fonte, '40, 50'), { blocos: [4, 5, 6, 7, 8, 9], foraDaLista: [40, 50] });
  assert.deepEqual(G.blocosDoAoVivo(fonte, ''), { blocos: [4, 5, 6, 7, 8, 9], foraDaLista: [] });
});

test('ao vivo pela linha K: lê só os blocos escolhidos e mostra letras e unidades', async () => {
  const { r, elm } = await ler(OUTRO_FORMATO);
  const f = G.fonteAoVivo(r);
  f.blocos = G.blocosDoAoVivo(f, '2, 7').blocos;
  const desde = elm.log.length;
  const vivo = G.criarAoVivoBlocos(elm, f);
  const fim = vivo.iniciar();
  await espera(1500);
  vivo.parar();
  await fim;
  assert.equal(vivo.erro, null);
  const pedidos = new Set(enviados(elm, desde).filter((c) => /^21[0-9A-F]{2}$/.test(c)));
  assert.deepEqual([...pedidos].sort(), ['2102', '2107']);
  const b7 = vivo.amostras.find((a) => a.bloco === 7);
  assert.ok(b7, 'o bloco 7 foi lido');
  assert.match(b7.texto, /^"0" · \d+ °C · \d+ bar · tipo 25/);
  semBloqueio(elm);
});

test('modo 09 pela linha K: faltou pedaço = AUSENTE, nunca um chassi pela metade', () => {
  const p = (n, ...b) => [0x49, 0x02, n, ...b];
  const inteiro = [p(1, 0, 0, 0, 0x39), p(2, 0x42, 0x57, 0x41, 0x41), p(3, 0x30, 0x35, 0x55, 0x31), p(4, 0x45, 0x50, 0x30, 0x32), p(5, 0x33, 0x34, 0x35, 0x36)];
  assert.equal(lerTextoModo9(inteiro, false), '9BWAA05U1EP023456');
  assert.equal(lerTextoModo9(inteiro.filter((m) => m[2] !== 3), false), null, 'sem o 3º pedaço');
  assert.equal(lerTextoModo9(inteiro.slice(0, 4), false), null, 'sem o último pedaço');
  assert.equal(lerTextoModo9([...inteiro, inteiro[1]], false), null, 'pedaço repetido');
});

test('falhas com 2 bytes (pedido 13): o código sai e o estado fica AUSENTE', () => {
  const l = lerDTCsKWP([0x53, 0x02, 0x4b, 0x2a, 0x46, 0x5f]);
  assert.equal(l.length, 2);
  assert.ok(l.every((x) => x.status === 'AUSENTE'));
  const l3 = lerDTCsKWP([0x57, 0x01, 0x4b, 0x2a, 0x24]);
  assert.equal(l3.length, 1);
  assert.equal(l3[0].status, '24');
});
