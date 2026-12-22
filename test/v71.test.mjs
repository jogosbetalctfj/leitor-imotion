// v7.1: na v7 o câmbio do carro real deu 3 falhas (P060A, P0810, P175D) e, no ao vivo, a "Falha no sistema"
// apareceu 3 a 6 s depois de cada engate sem nada mudar nos blocos 4 a 9 (22/12/2026). A v7.1 relê as falhas e a
// tensão no ao vivo (a cada 5 s), aceita até 8 blocos, descreve P060A e P175D e decodifica os tipos 0x34 e 0x4B.
// Estes testes falham na v7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import * as L from '../src/leitura.js';
import * as G from '../src/gravacao.js';
import { lerBlocoKWP } from '../src/protocolo.js';
import { descrever, familia } from '../src/codigos.js';
import { textoRelatorio } from '../src/relatorio.js';

// O câmbio como a v7 viu: responde no 1A, falhas pelo 18 00 FF 00 (as 3 reais; o estado muda com a marcha: inventado)
const MARELLI = {
  cambio: 'linhaK', kbK: [0x6b, 0x8f], motorK: false, motorTP20: false, cambioOBD: false, redeCalada: true,
  tensaoMv: 14000, falhasMotor: [], cabecalhoK: '1A', blocosK: 'marelli', falhasK: '1800FF00', falhasVivoK: true,
};

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ler(opcoes) {
  const t = new TransporteDemo({ atraso: 0, ...opcoes });
  const elm = new ELM(t);
  const r = await L.lerTudo(elm, { demo: true, esperaK: 0 });
  return { r, elm, t };
}
const enviados = (elm, desde = 0) => elm.log.slice(desde).filter((e) => e.dir === '>').map((e) => e.texto);
const semBloqueio = (elm) => assert.ok(!elm.log.some((e) => e.dir === 'x'), 'nenhum comando foi barrado pela trava');

test('versão 7.1 ou mais nova', () => {
  assert.ok(Number(L.VERSAO) >= 7.1, L.VERSAO);
});

test('ao vivo: sabe com que pedido reler as falhas (o que funcionou no "Ler tudo")', async () => {
  const { r } = await ler(MARELLI);
  assert.equal(G.fonteAoVivo(r).pedidoFalhas, '1800FF00');
  // TP2.0: o "Ler tudo" lê as falhas só pelo 18 02 FF 00
  const tp = { protocolo: { ok: true }, tp20: { abriu: true, blocos: [{ bloco: 1, campos: [] }], falhas: { quantidade: 0, lista: [] } } };
  assert.equal(G.fonteAoVivo(tp).pedidoFalhas, '1802FF00');
  // sem falhas lidas no "Ler tudo", não relê
  const sem = { ...r, linhaK: { ...r.linhaK, falhas: null } };
  assert.equal(G.fonteAoVivo(sem).pedidoFalhas, null);
});

test('ao vivo: relê falhas e tensão entre as voltas; a mudança de estado entra na linha do tempo', async () => {
  const { r, elm, t } = await ler(MARELLI);
  const f = G.fonteAoVivo(r);
  f.blocos = [4, 7];
  t.inicio = Date.now() - 3500; // alavanca da demonstração em N, meio segundo antes de ir para D
  t.engatouEm = null; // v7.2: a demonstração ainda não engatou (a P175D fica presente 1 s depois do 1º engate)
  const desde = elm.log.length;
  const extras = [];
  const vivo = G.criarAoVivoBlocos(elm, f, { intervaloExtras: 0.2, aoExtra: (x) => extras.push(x) });
  const fim = vivo.iniciar();
  await espera(2500);
  vivo.parar();
  await fim;
  assert.equal(vivo.erro, null);
  const e = enviados(elm, desde);
  assert.ok(e.filter((c) => c === '1800FF00').length >= 2, 'releu as falhas mais de uma vez');
  assert.ok(e.includes('ATRV'), 'leu a tensão');
  assert.ok(!e.some((c) => /^14/.test(c)), 'nada de apagar falhas');
  assert.ok(vivo.leiturasFalhas.length >= 2);
  const falhas = vivo.mudancas.filter((m) => m.falhas !== undefined).map((m) => m.falhas);
  // v7.2: o estado vem também em palavras, e a demonstração segue o 8º teste (P175D de 20 para E0 depois do engate)
  assert.ok(falhas.includes('P060A (estado 25: guardada) · P0810 (estado 21: guardada) · P175D (estado 20: guardada)'), falhas.join(' | '));
  assert.ok(falhas.includes('P060A (estado 25: guardada) · P0810 (estado 21: guardada) · P175D (estado E0: presente agora, aviso ligado)'), 'o estado mudou ao engatar');
  assert.ok(vivo.tensoes.length >= 1 && vivo.tensoes.every((x) => x.v > 10 && x.v < 16), JSON.stringify(vivo.tensoes));
  assert.ok(vivo.mudancas.some((m) => m.tensao !== undefined), 'a 1ª tensão entra na linha do tempo');
  assert.ok(extras.some((x) => x.falhas && x.tensao), 'a tela recebe falhas e tensão');
  semBloqueio(elm);
});

test('linha do tempo, planilha e relatório mostram FALHAS e tensão', () => {
  const mudancas = [
    { s: 1.2, bloco: 7, texto: '"0" · 20 °C · 42 bar · tipo 25 (a=0 b=0)' },
    { s: 2.5, falhas: 'P060A (estado 20) · P0810 (estado 21)', bruto: '58 02 06 0A 20 08 10 21' },
    { s: 2.6, tensao: 13.9 },
    { s: 3, marca: 'apareceu “Falha no sistema” no painel' },
  ];
  const l = G.linhasAoVivo(mudancas);
  assert.deepEqual(l[1], { s: 2.5, oque: 'FALHAS', texto: 'P060A (estado 20) · P0810 (estado 21)' });
  assert.deepEqual(l[2], { s: 2.6, oque: 'tensão na tomada', texto: '13,9 V' });
  const csv = G.csvAoVivo(mudancas);
  assert.match(csv, /2,5;"FALHAS";"P060A \(estado 20\) · P0810 \(estado 21\)"/);
  assert.match(csv, /2,6;"tensão na tomada";"13,9 V"/);
  const r = {
    versao: L.VERSAO, quando: new Date().toISOString(), demo: true, passos: [], protocolo: { ok: true },
    cambioAoVivoBlocos: {
      fonte: 'linhaK', blocos: [7], mudancas, leituras: 9, erro: null, pedidoFalhas: '1800FF00',
      leiturasFalhas: [{ s: 2.5, texto: 'x' }, { s: 7.5, texto: 'x' }], tensoes: [{ s: 2.6, v: 13.9 }, { s: 7.6, v: 12.4 }],
    },
  };
  const txt = textoRelatorio(r, []);
  assert.ok(txt.includes('- falhas relidas a cada 5 s pelo pedido 18 00 FF 00: 2 leitura(s)'), txt);
  assert.ok(txt.includes('- tensão na tomada (ATRV, a cada 5 s): de 12,4 V a 13,9 V em 2 leitura(s)'), txt);
  assert.ok(txt.includes('- 2,5 s: FALHAS: P060A (estado 20) · P0810 (estado 21)'), txt);
});

test('até 8 blocos no ao vivo; a sugestão do site continua com 6', () => {
  assert.equal(G.MAX_BLOCOS_VIVO, 8);
  assert.equal(G.SUGESTAO_BLOCOS_VIVO, 6);
  assert.deepEqual(G.lerListaBlocos('5, 7, 8, 10, 11, 22, 26, 28, 30'), [5, 7, 8, 10, 11, 22, 26, 28]);
  const muitos = Array.from({ length: 12 }, (_, i) => ({ bloco: i + 1, campos: [{ tipo: 0x0e, valor: 1, un: 'bar' }] }));
  assert.equal(G.escolherBlocos(muitos).length, 6);
});

test('descrições: P060A (SAE) e P175D (texto da VW em outro câmbio, marcado como INFERÊNCIA)', () => {
  assert.match(descrever('P060A').texto, /processador de monitoramento/);
  assert.equal(descrever('P060A').fonte, 'SAE genérico');
  const d = descrever('P175D');
  assert.match(d.texto, /Embreagem 1 abre sem comando/);
  assert.match(d.fonte, /DSG/);
  assert.match(d.fonte, /INFERÊNCIA/);
  assert.match(familia('P175D'), /embreagem/);
  assert.match(familia('P060A'), /próprio módulo/);
});

test('fórmulas novas do kw1281test: 0x34 (Nm) e 0x4B (número), como nos blocos 021 e 030 do câmbio real', () => {
  const b21 = lerBlocoKWP([0x61, 0x15, 0x34, 255, 50, 0x34, 255, 55, 0x34, 255, 50, 0x25, 0, 0]);
  assert.deepEqual(b21.campos.slice(0, 3).map((c) => [Math.round(c.valor * 10) / 10, c.un]), [[0, 'Nm'], [25.5, 'Nm'], [0, 'Nm']]);
  const b30 = lerBlocoKWP([0x61, 0x1e, 0x4b, 61, 110, 0x25, 0, 0, 0x25, 0, 0, 0x25, 0, 0]);
  assert.equal(b30.campos[0].valor, 15726);
});
