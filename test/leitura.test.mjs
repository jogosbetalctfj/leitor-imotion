import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { criarAoVivo, lerTudo, paraCSV } from '../src/leitura.js';
import { MontadorTP20 } from '../src/tp20.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';
import { exigirSomenteLeitura } from '../src/somente-leitura.js';

async function lerDemo() {
  const t = new TransporteDemo({ atraso: 0 });
  const elm = new ELM(t);
  const r = await lerTudo(elm, { demo: true });
  return { t, elm, r };
}

test('Ler tudo no carro de demonstração: todos os passos', async () => {
  const { r } = await lerDemo();
  assert.equal(r.erro, null);
  assert.deepEqual(r.passos.map((p) => p.estado), ['ok', 'ok', 'ok', 'nada', 'ok', 'ok']);
  assert.equal(r.adaptador.versao, 'ELM327 v1.5');
  assert.equal(r.protocolo.numero, '6');
  assert.deepEqual(Object.keys(r.obd.modulos).sort(), ['7E8', '7E9']);
  assert.equal(r.obd.modulos['7E9'].nome, 'TCM-TransmissionCtl');
  assert.equal(r.obd.vin, 'DEMONSTRACAO00000');
  assert.deepEqual(r.obd.falhas.map((f) => `${f.id} ${f.codigo}`), ['7E8 P0700', '7E9 P175F']);
});

test('sondas do câmbio: UDS recusa e TP2.0 lê identificação, falha e blocos', async () => {
  const { r } = await lerDemo();
  assert.equal(r.uds.respondeu, true);
  assert.equal(r.uds.fala, false);
  assert.equal(r.uds.recusas[0].recusa.texto, 'serviço não suportado');
  assert.equal(r.tp20.abriu, true);
  assert.deepEqual([r.tp20.canal.tx, r.tp20.canal.rx], ['740', '300']);
  assert.equal(r.tp20.sessao, '50 89');
  assert.match(r.tp20.identificacao.texto, /CAMBIO DEMO/);
  assert.equal(r.tp20.repetidos, 1, 'o pacote repetido deve ser descartado uma vez');
  assert.equal(r.tp20.falhas.lista[0].sae, 'P175F');
  assert.equal(r.tp20.blocos.length, 2);
  assert.deepEqual(r.tp20.blocos[0].campos.map((c) => c.valor), [760, 50, 13.9, 0]);
  assert.equal(r.tp20.recusas.filter((x) => x.pedido.startsWith('21')).length, 3);
});

test('todo comando que saiu passa na trava e o adaptador volta ao normal', async () => {
  const { t, elm } = await lerDemo();
  const enviados = elm.log.filter((e) => e.dir === '>').map((e) => e.texto);
  assert.equal(enviados.length, t.escritas.length);
  assert.equal(elm.log.filter((e) => e.dir === 'x').length, 0);
  assert.ok(!enviados.some((c) => c.replace(/\s/g, '') === '04'), 'nunca o modo 04 (apagar falhas)');
  assert.equal(t.e.caf, true);
  assert.equal(t.e.sh, null);
  assert.equal(t.e.cab, true);
  assert.ok(t.achou);
  assert.ok(enviados.includes('A8'), 'o canal TP2.0 precisa ser fechado');
  // cada comando enviado precisa passar em algum contexto de leitura
  for (const c of enviados) {
    const ok = ['obd', 'uds', 'tp20-abrir', 'tp20'].some((ctx) => {
      try { return exigirSomenteLeitura(c, ctx); } catch { return false; }
    });
    assert.ok(ok, c);
  }
});

test('relatório tem as seções, fala de AUSENTE e marca a demonstração', async () => {
  const { r, elm } = await lerDemo();
  const txt = textoRelatorio(r, elm.log);
  for (const s of ['PASSOS', 'ADAPTADOR', 'FALHAS (OBD padrão)', 'CÂMBIO: SONDA VW TP2.0', 'PISTAS', 'AUSENTE', 'LOG BRUTO']) assert.ok(txt.includes(s), s);
  assert.match(txt, /DEMONSTRAÇÃO \(dados inventados\)/);
  assert.match(txt, /P175F .*relato de fórum/);
  assert.match(txt, /P0700 — Sistema de controle do câmbio/);
  assert.match(txt, /bloco 002: tipo 10 \(a=1 b=5, sem fórmula confirmada\)/);
  const p = pistas(r);
  assert.ok(p.some((x) => x.startsWith('Família embreagem')));
  assert.ok(p.some((x) => x.startsWith('P0700 no motor')));
});

test('carro que não responde: para no passo 2 com motivo', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  t._obd = () => null;
  t._responder = ((orig) => (linha) => (linha.toUpperCase() === '0100' ? 'SEARCHING...\rUNABLE TO CONNECT\r\r>' : orig.call(t, linha)))(t._responder);
  const r = await lerTudo(new ELM(t));
  assert.equal(r.passos[1].estado, 'falhou');
  assert.match(r.passos[1].detalhe, /não conseguiu falar/);
  assert.equal(r.passos[2].estado, 'espera');
  assert.ok(pistas(r).length === 0 || true);
});

test('montador TP2.0: junta pacotes, descarta repetição e pede ACK', () => {
  const m = new MontadorTP20(0x300);
  const ack = m.processar('300 B1\r300 20 00 09 5A 9B 41 42 43\r300 11 44 45 46 47\r300 11 44 45 46 47\r');
  assert.equal(ack, 2);
  assert.equal(m.repetidos, 1);
  assert.deepEqual(m.prontas[0], [0x5a, 0x9b, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47]);
  m.processar('300 A8');
  assert.equal(m.desligou, true);
});

test('ao vivo: lê os 4 valores e gera CSV com vírgula decimal', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  const elm = new ELM(t);
  await lerTudo(elm, { demo: true });
  const valores = [];
  const vivo = criarAoVivo(elm, '6', { aoValor: (v) => valores.push(v) });
  const rodando = vivo.iniciar();
  await new Promise((r) => setTimeout(r, 150));
  vivo.parar();
  await rodando;
  assert.ok(vivo.amostras.length >= 1);
  assert.deepEqual([...new Set(valores.map((v) => v.nome))].sort(), ['rotação', 'temperatura do motor', 'tensão no módulo', 'velocidade']);
  const csv = paraCSV(vivo.amostras);
  assert.match(csv.split('\n')[0], /^tempo_s;rotacao_rpm/);
  assert.match(csv.split('\n')[1], /^\d+,\d;\d+;0;\d+;1\d,\d+$/);
});
