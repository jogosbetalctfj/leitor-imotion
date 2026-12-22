// v4: teste rápido do adaptador (fica ou devolve), câmbio ao vivo pelo diagnóstico (TP2.0 ou linha K)
// quando a tomada não mostra a rede do câmbio, e o botão Marcar ("apareceu Falha no sistema").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { lerTudo, testarSoAdaptador, vereditoCompra } from '../src/leitura.js';
import { criarAoVivoBlocos, csvAoVivo, fonteAoVivo } from '../src/gravacao.js';
import { criarAoVivoCambio } from '../src/escuta.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';
import { ComandoBloqueado, exigirSomenteLeitura } from '../src/somente-leitura.js';

const CLONE_REAL = { adaptador: 'clone', finge: ['MA', 'CRA', 'CFCM', 'CAF0', 'KW'], cambioOBD: false };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function novo(opcoes = {}) {
  const t = new TransporteDemo({ atraso: 0, ...opcoes });
  return { t, elm: new ELM(t) };
}

// Roda o ao vivo por `ms`, aperta Marcar no meio e para.
async function rodar(vivo, ms) {
  const fim = vivo.iniciar();
  await espera(ms / 2);
  vivo.marcar('apareceu “Falha no sistema” no painel');
  await espera(ms / 2);
  vivo.parar();
  await fim;
}

const semBloqueio = (elm) => assert.ok(!elm.log.some((e) => e.dir === 'x'), 'nenhum comando foi barrado pela trava');

test('trava: só a identificação do chip entre os comandos ST', () => {
  assert.equal(exigirSomenteLeitura('STI'), true);
  assert.equal(exigirSomenteLeitura('STDI'), true);
  for (const c of ['STPX h:7E0, d:0400', 'STSBR 2000000', 'STP 33', 'STMA', 'STFAP 7E8,7FF', 'ST']) {
    assert.throws(() => exigirSomenteLeitura(c), ComandoBloqueado, c);
  }
});

test('teste rápido: adaptador bom é APROVADO, mostra o chip e volta ao normal', async () => {
  const { elm } = novo();
  const r = await testarSoAdaptador(elm, { demo: true });
  assert.equal(r.soAdaptador, true);
  assert.deepEqual(r.passos.map((p) => p.estado), ['ok', 'ok', 'ok', 'ok']);
  assert.equal(r.testeAdaptador.tipo, 'cumpre');
  assert.equal(r.veredito.aprovado, true);
  assert.equal(r.veredito.titulo, 'Aprovado');
  assert.equal(r.adaptador.chip.firmware, 'STN DEMO v1.0');
  const enviados = elm.log.filter((e) => e.dir === '>').map((e) => e.texto);
  assert.equal(enviados.at(-1), '0100', 'termina com o adaptador de volta ao normal (protocolo automático e 01 00)');
  assert.ok(!enviados.some((c) => /^(04|14)/.test(c)), 'nenhum pedido de apagar falhas');
  semBloqueio(elm);
  const txt = textoRelatorio(r, elm.log);
  assert.match(txt, /VEREDITO DO TESTE DO ADAPTADOR: APROVADO · cumpre os 6 comandos testados: pode ficar com ele/);
  assert.match(txt, /- chip: STN DEMO v1\.0 · DEMO HW r1/);
  assert.match(txt, /só o teste do adaptador: o carro não foi lido/);
  assert.doesNotThrow(() => pistas(r));
});

test('teste rápido: o clone do teste real (finge 5 de 6) é REPROVADO, com os comandos fingidos', async () => {
  const { elm } = novo(CLONE_REAL);
  const r = await testarSoAdaptador(elm, { demo: true });
  assert.equal(r.veredito.aprovado, false);
  assert.equal(r.veredito.titulo, 'Reprovado');
  assert.match(r.veredito.texto, /finge 5 de 6 comando\(s\): ATMA, ATCRA, ATCF\/ATCM, ATCAF0, ATKW: se puder, devolva/);
  assert.equal(r.passos[2].estado, 'alerta');
  assert.equal(r.adaptador.chip, null, 'o clone responde "?" ao STI');
  assert.match(textoRelatorio(r, elm.log), /- chip: não respondeu aos comandos ST/);
});

test('veredito sem conclusão quando o adaptador ou o carro não respondem', () => {
  assert.equal(vereditoCompra({ adaptador: { versao: null } }).aprovado, null);
  assert.match(vereditoCompra({ adaptador: { versao: 'x' }, protocolo: { ok: false } }).texto, /ignição ligada/);
  assert.match(vereditoCompra({ adaptador: { versao: 'x' }, protocolo: { ok: true } }).texto, /CAN 11 bit/);
});

test('caminho do ao vivo: rede quando o câmbio fala nela; nada antes do "Ler tudo" ou com clone', async () => {
  const { elm } = novo();
  const r = await lerTudo(elm, { demo: true });
  const f = fonteAoVivo(r);
  assert.equal(f.tipo, 'rede');
  assert.equal(f.tentativa, undefined);
  assert.equal(fonteAoVivo(null).tipo, null);
  assert.match(fonteAoVivo({ protocolo: { ok: true }, soAdaptador: true }).motivo, /Ler tudo/);

  // câmbio só no TP2.0 (que o clone não alcança): sem caminho. Se ele respondesse pela linha K, ela valeria.
  const c = novo({ ...CLONE_REAL, cambio: 'tp20' });
  const rc = await lerTudo(c.elm, { demo: true });
  const fc = fonteAoVivo(rc);
  assert.equal(fc.tipo, null);
  assert.match(fc.motivo, /o adaptador finge ATMA, ATCRA, ATCF\/ATCM, ATCAF0 e ATKW/);
});

test('rede escondida (painel faz de portão) e câmbio no TP2.0: ao vivo pelos blocos, com a marca no meio', async () => {
  const { elm } = novo({ cambio: 'tp20', semRedeCambio: true, cambioOBD: false });
  const r = await lerTudo(elm, { demo: true });
  assert.equal(r.escuta.cambio, null, 'a escuta não ouviu o câmbio');
  const f = fonteAoVivo(r);
  assert.equal(f.tipo, 'tp20');
  assert.deepEqual(f.blocos, [1, 2]);

  const antes = elm.log.length;
  const vivo = criarAoVivoBlocos(elm, f);
  await rodar(vivo, 1600);
  assert.equal(vivo.erro, null);
  assert.ok(vivo.amostras.length >= 4, `${vivo.amostras.length} leituras`);
  assert.ok(vivo.mudancas.some((m) => m.bloco === 1) && vivo.mudancas.some((m) => m.bloco === 2));
  assert.match(vivo.mudancas.find((m) => m.bloco === 1).texto, /rpm/);
  const marca = vivo.mudancas.find((m) => m.marca);
  assert.ok(marca && marca.s > 0.3 && marca.s < 1.4, `marca aos ${marca?.s} s`);
  const enviados = elm.log.slice(antes).filter((e) => e.dir === '>').map((e) => e.texto);
  assert.ok(enviados.includes('A8'), 'fecha o canal no fim');
  assert.equal(enviados.at(-1), 'ATSH7DF', 'devolve o adaptador ao modo normal');
  semBloqueio(elm);

  r.cambioAoVivoBlocos = { fonte: f.tipo, blocos: f.blocos, mudancas: vivo.mudancas, leituras: vivo.amostras.length, erro: vivo.erro };
  const txt = textoRelatorio(r, elm.log);
  assert.match(txt, /CÂMBIO AO VIVO PELO DIAGNÓSTICO \(TP2\.0; blocos 001, 002; \d+ leitura\(s\)/);
  assert.match(txt, /s: bloco 001: \d+ rpm/);
  assert.match(txt, /s: MARCA: apareceu “Falha no sistema” no painel/);
  const csv = csvAoVivo(vivo.mudancas).split('\r\n');
  assert.equal(csv[0], 'segundos;o que;valor');
  assert.ok(csv.some((l) => l.includes('"MARCA";"apareceu “Falha no sistema” no painel"')));
});

test('rede escondida e câmbio só na linha K: ao vivo pela linha K, e o adaptador volta ao normal', async () => {
  const { elm } = novo({ cambio: 'linhaK', semRedeCambio: true, cambioOBD: false });
  const r = await lerTudo(elm, { demo: true });
  const f = fonteAoVivo(r);
  assert.equal(f.tipo, 'linhaK');
  assert.equal(f.baud, 10);
  assert.deepEqual(f.blocos, [1, 2]);
  const antes = elm.log.length;
  const vivo = criarAoVivoBlocos(elm, f);
  await rodar(vivo, 1200);
  assert.equal(vivo.erro, null);
  assert.ok(vivo.amostras.length >= 4, `${vivo.amostras.length} leituras`);
  const enviados = elm.log.slice(antes).filter((e) => e.dir === '>').map((e) => e.texto);
  assert.equal(enviados[0], 'ATPC');
  assert.ok(enviados.includes('ATIIA02') && enviados.includes('3E'), 'v5: abre a linha K com a sonda 3E');
  assert.equal(enviados.at(-1), '0100', 'volta ao protocolo automático no fim');
  semBloqueio(elm);
});

test('ao vivo pelo diagnóstico: câmbio que não responde vira erro legível, sem travar', async () => {
  const { elm } = novo({ cambio: 'linhaK', semRedeCambio: true });
  await lerTudo(elm, { demo: true });
  const vivo = criarAoVivoBlocos(elm, { tipo: 'tp20', blocos: [1] }); // este câmbio não fala TP2.0
  await vivo.iniciar();
  assert.match(vivo.erro, /não respondeu/);
  assert.equal(vivo.ligado, false);
});

test('rede: a marca entra na linha do tempo e não atrapalha as pistas nem o relatório', async () => {
  const { elm } = novo();
  const r = await lerTudo(elm, { demo: true });
  const vivo = criarAoVivoCambio(elm, { ms: 120 });
  await rodar(vivo, 1200);
  assert.ok(vivo.mudancas.some((m) => m.estado), 'ouviu o câmbio');
  assert.ok(vivo.mudancas.some((m) => m.marca));
  r.cambioAoVivo = { mudancas: vivo.mudancas };
  assert.doesNotThrow(() => pistas(r));
  assert.match(textoRelatorio(r, elm.log), /CÂMBIO AO VIVO PELA REDE[\s\S]*MARCA: apareceu “Falha no sistema” no painel/);
});
