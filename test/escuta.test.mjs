import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { bits, lerGetriebe1, lerGetriebe2 } from '../src/rede-vw.js';
import { criarAoVivoCambio, escutarRede } from '../src/escuta.js';
import { protocoloK, sondarLinhaK } from '../src/leitura.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';

async function prontoParaCAN(cambio = 'linhaK') {
  const t = new TransporteDemo({ atraso: 0, cambio });
  const elm = new ELM(t);
  for (const c of ['ATZ', 'ATE0', 'ATS1', 'ATH1', 'ATSP6']) await elm.enviar(c);
  return { t, elm };
}

test('rede VW: bits na ordem Intel e as mensagens do câmbio (tabela opendbc vw_pq)', () => {
  assert.equal(bits([0x00, 0xf0], 12, 4), 15);
  assert.equal(bits([0x00, 0x65], 8, 4), 5);
  assert.equal(bits([0x01], 8, 4), null, 'byte que falta = AUSENTE, nunca zero inventado');
  const g1 = lerGetriebe1([0x00, 0x65, 0, 0, 0, 0x00, 0x80, 0x10]);
  assert.deepEqual([g1.marcha, g1.alavanca, g1.emergencia, g1.falhaGuardada], ['5ª', 'N', 'normal', true]);
  const emerg = lerGetriebe1([0x00, 0x51, 0, 0, 0, 0x01, 0x00, 0x00]);
  assert.deepEqual([emerg.alavanca, emerg.marcha, emerg.emergencia, emerg.falhaGuardada], ['D', '1ª', 'sem trocas de marcha', false]);
  assert.equal(lerGetriebe1([0x00, 0x7f, 0, 0, 0, 0, 0, 0]).alavanca, 'R');
  assert.equal(lerGetriebe1([0x00, 0x51]), null, 'mensagem curta não é lida');
  const g2 = lerGetriebe2([0x30, 80, 0, 0, 0, 0, 0x80, 0x51]);
  assert.deepEqual([g2.marchaLentaAlvo, g2.luzEmbreagem, g2.marchaNoPainel, g2.contador], [800, true, 1, 3]);
});

test('escuta (ATMA): só ouve, filtra por ID e para com um espaço', async () => {
  const { t, elm } = await prontoParaCAN();
  for (const c of ['ATCAF0', 'ATCRA440']) await elm.enviar(c);
  const antes = t.escritas.length;
  const texto = await elm.escutar(200);
  assert.deepEqual(t.escritas.slice(antes), ['ATMA\r', ' ']);
  const linhas = texto.split('\n');
  assert.ok(linhas.length >= 3, `poucas linhas: ${linhas.length}`);
  assert.ok(linhas.every((l) => l.startsWith('440 ')), 'só o ID filtrado');
  assert.equal(t.monitor, null);
  assert.equal(await elm.enviar('ATI'), 'ELM327 v1.5', 'o adaptador responde normal depois da escuta');
});

test('escuta: BUFFER FULL também encerra, sem mandar nada a mais', async () => {
  const { t, elm } = await prontoParaCAN();
  for (const c of ['ATCAF0', 'ATCM700', 'ATCF200']) await elm.enviar(c);
  const antes = t.escritas.length;
  const texto = await elm.escutar(600);
  assert.match(texto, /BUFFER FULL/);
  assert.deepEqual(t.escritas.slice(antes), ['ATMA\r'], 'a escuta já tinha parado: nenhum espaço enviado');
});

test('escutarRede devolve o adaptador ao normal (filtro automático e ISO-TP)', async () => {
  const { t, elm } = await prontoParaCAN();
  const r = await escutarRede(elm, { ms: 200 });
  assert.ok(r.ids.some((x) => x.id === '440' && x.cambio === 'Getriebe_1'));
  assert.equal(r.cambio.getriebe1.falhaGuardada, true);
  assert.equal(t.e.caf, true);
  assert.equal(t.e.cra, null);
  assert.deepEqual([t.e.cf, t.e.cm], [0, 0]);
  const obd = await elm.enviar('0100', { timeout: 3000 });
  assert.match(obd, /7E8 06 41 00/, 'o OBD normal volta a funcionar');
});

test('câmbio ao vivo pela rede: guarda cada mudança da alavanca e restaura o adaptador', async () => {
  const { t, elm } = await prontoParaCAN();
  t.inicio = Date.now() - 3300; // a alavanca da demonstração muda de N para D em 0,7 s
  const estados = [];
  const vivo = criarAoVivoCambio(elm, { ms: 120, aoEstado: (e) => estados.push(e) });
  const rodando = vivo.iniciar();
  await new Promise((r) => setTimeout(r, 1600));
  vivo.parar();
  await rodando;
  const alavancas = vivo.mudancas.map((m) => m.estado.getriebe1.alavanca);
  assert.deepEqual(alavancas.slice(0, 2), ['N', 'D']);
  assert.ok(vivo.mudancas[1].s > vivo.mudancas[0].s);
  assert.equal(vivo.mudancas[1].estado.getriebe1.marcha, '1ª');
  assert.ok(estados.length >= 2);
  assert.equal(t.e.cra, null);
  assert.equal(t.e.caf, true);
  const txt = textoRelatorio({ quando: Date.now(), passos: [], cambioAoVivo: { mudancas: vivo.mudancas } });
  assert.match(txt, /CÂMBIO AO VIVO PELA REDE/);
  assert.match(txt, /alavanca D · marcha 1ª/);
});

test('linha K: palavras-chave dizem o protocolo', () => {
  assert.equal(protocoloK(0x01, 0x8a), 'KW1281');
  assert.equal(protocoloK(0xef, 0x8f), 'KWP2000');
  assert.equal(protocoloK(0x6b, 0x8f), 'KWP2000');
  assert.equal(protocoloK(0x08, 0x08), 'desconhecido');
});

test('linha K: lê o câmbio no endereço 02 e nunca manda nada fora da leitura', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  const elm = new ELM(t);
  for (const c of ['ATZ', 'ATE0', 'ATS1', 'ATH1']) await elm.enviar(c);
  const k = await sondarLinhaK(elm);
  assert.equal(k.protocolo, 'KWP2000');
  assert.match(k.identificacao, /CAMBIO DEMO/);
  assert.equal(k.falhas.quantidade, 1);
  assert.equal(t.iia, '02');
  const dados = elm.log.filter((e) => e.dir === '>' && !e.texto.startsWith('AT')).map((e) => e.texto);
  // v5: também a sonda "manter conexão" (3E) e a sessão padrão (10 89 ou 10 81), todas de leitura
  assert.ok(dados.every((c) => /^(3E|1A9B|1089|1081|1802FF00|21[0-9A-F]{2})$/.test(c)), dados.join(' '));
});

test('pistas da rede e da linha K', () => {
  const g1 = lerGetriebe1([0x00, 0x51, 0, 0, 0, 0x01, 0x80, 0x00]);
  const base = { protocolo: { ok: true }, escuta: { ids: [{ id: '440' }], cambio: { getriebe1: g1 } } };
  const p = pistas(base);
  assert.ok(p.some((x) => x.includes('falha guardada (mensagem 0x440). O código em si só sai')));
  assert.ok(p.some((x) => x.includes('modo de emergência: sem trocas de marcha')));
  assert.ok(p.some((x) => x.includes('não respondeu a nenhum pedido de diagnóstico')));
  assert.ok(pistas({ linhaK: { protocolo: 'KW1281' } }).some((x) => x.includes('cabo KKL')));
  assert.ok(pistas({ linhaK: { erro: 'falha ao iniciar a linha K (BUS INIT: ...ERROR)' } }).some((x) => x.includes('não iniciou no endereço 02')));
  assert.ok(pistas({ motorVW: { tp20: { abriu: false }, uds: { fala: false } } }).some((x) => x.includes('deve passar pela linha K')));
  const vazio = pistas({ protocolo: { ok: true }, escuta: { ids: [{ id: '280' }], cambio: null } });
  assert.ok(vazio.some((x) => x.includes('Nenhuma mensagem conhecida do câmbio')));
});
