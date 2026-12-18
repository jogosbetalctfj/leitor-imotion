import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { lerTudo, ligarCarro, prepararAdaptador } from '../src/leitura.js';
import { cumpre, fingidos, testarAdaptador, veredito } from '../src/adaptador.js';
import { criarAoVivoCambio, escutarRede } from '../src/escuta.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';

const TUDO = ['MA', 'KW', 'SH', 'CRA', 'CFCM', 'CAF0', 'IIA'];

async function lerDemo(opcoes = {}) {
  const t = new TransporteDemo({ atraso: 0, ...opcoes });
  const elm = new ELM(t);
  const r = await lerTudo(elm, { demo: true });
  return { t, elm, r };
}

const porId = (r) => Object.fromEntries(r.testeAdaptador.testes.map((x) => [x.id, x.cumpre]));

test('adaptador que cumpre: os 6 comandos passam com o motor como referência', async () => {
  const { r } = await lerDemo();
  assert.equal(r.passos[2].estado, 'ok');
  assert.deepEqual(porId(r), { MA: true, SH: true, CRA: true, CFCM: true, CAF0: true, KW: true });
  assert.equal(r.testeAdaptador.tipo, 'cumpre');
  assert.equal(r.escuta.modo, 'ma');
});

test('clone como o do carro real (finge ATMA e ATKW): avisa e escuta de carona', async () => {
  const { r, elm } = await lerDemo({ adaptador: 'clone' });
  assert.equal(r.adaptador.versao, 'ELM327 v2.1');
  assert.deepEqual(porId(r), { MA: false, SH: true, CRA: true, CFCM: true, CAF0: true, KW: false });
  const ma = r.testeAdaptador.testes.find((x) => x.id === 'MA');
  assert.equal(ma.resposta, 'OK');
  assert.match(ma.detalhe, /respondeu "OK" e não escutou/);
  assert.equal(r.passos[2].estado, 'alerta');
  assert.match(r.passos[2].detalhe, /clone: finge 2 de 6 comando\(s\): ATMA, ATKW/);
  // a escuta não confia no ATMA: vai de carona no pedido 01 00, com o filtro em 0x440 e 0x540
  assert.equal(r.escuta.modo, 'carona');
  assert.ok(elm.log.some((e) => e.texto === '020100 (escuta por 600 ms)'));
  assert.ok(!elm.log.some((e) => e.texto === 'ATMA (escuta por 600 ms)'), 'a escuta por faixas (ATMA) não roda');
  assert.equal(r.escuta.cambio.getriebe1.falhaGuardada, true);
  assert.match(r.passos[4].detalhe, /de carona/);
  // o resto (UDS, TP2.0, motor) continua: o clone cumpre ATSH, ATCRA e ATCAF0
  assert.ok(r.uds && r.tp20 && r.motorVW);
  const p = pistas(r);
  assert.ok(p.some((x) => x.startsWith('O adaptador finge ATMA e ATKW')), p.join('\n'));
  const txt = textoRelatorio(r, elm.log);
  assert.match(txt, /TESTE DO ADAPTADOR/);
  assert.match(txt, /resultado: CLONE/);
  assert.match(txt, /✗ ATMA \(escutar a rede\): .* resposta: OK/);
  assert.match(txt, /modo: de carona/);
});

test('clone que finge tudo: pula o que depende disso e não tira conclusão da rede', async () => {
  // como no carro real: o câmbio não responde ao OBD padrão
  const { r } = await lerDemo({ adaptador: 'clone', finge: TUDO, cambioOBD: false });
  assert.equal(r.erro, null);
  assert.equal(r.testeAdaptador.tipo, 'clone');
  assert.deepEqual(r.testeAdaptador.falsos, ['MA', 'SH', 'CRA', 'CFCM', 'CAF0', 'KW']);
  for (const i of [4, 5, 6, 7]) {
    assert.equal(r.passos[i].estado, 'pulado', r.passos[i].nome);
    assert.match(r.passos[i].detalhe, /finge/);
  }
  assert.match(r.passos[5].detalhe, /finge ATSH e ATCRA, e este teste depende disso/);
  assert.equal(r.uds, null);
  assert.equal(r.tp20, null);
  assert.equal(r.motorVW, null);
  assert.equal(r.escuta.modo, 'nenhum');
  // o clone ignora o ATIIA: o início lento vai para o endereço padrão e ninguém atende
  assert.equal(r.linhaKMotor.identificacao, null);
  assert.equal(r.linhaK.identificacao, null);
  const p = pistas(r);
  assert.ok(p.some((x) => x.startsWith('Nem o motor (01) nem o câmbio (02) responderam na linha K')));
  assert.ok(!p.some((x) => x.includes('pela rede CAN (TP2.0 ou UDS)')), 'sem teste da rede, nada de conclusão sobre ela');
  assert.ok(p.some((x) => x.includes('caminho(s) ficaram de fora porque o adaptador finge comandos')));
});

test('escuta fingida (o caso real da v2): 8 vezes "OK" vira aviso, não "rede calada"', async () => {
  const t = new TransporteDemo({ atraso: 0, adaptador: 'clone' });
  const elm = new ELM(t);
  await prepararAdaptador(elm);
  await ligarCarro(elm);
  const e = await escutarRede(elm, { ms: 50 });
  assert.equal(e.fingida, 8);
  assert.equal(e.naoEscuta, true);
  assert.equal(e.quadros, 0);
  assert.ok(elm.log.some((x) => x.texto === '(escuta: "OK")'), 'a resposta curta vai inteira para o log');
  const p = pistas({ escuta: e, passos: [] });
  assert.ok(p.some((x) => x.includes('não quer dizer rede calada')));
});

test('linha K: o motor no 01 prova o caminho; câmbio KW1281 só aparece a 9600', async () => {
  const bom = (await lerDemo()).r;
  assert.match(bom.linhaKMotor.identificacao, /MOTOR DEMO/);
  assert.equal(bom.linhaK.tentativas.length, 1, 'o câmbio respondeu a 10400: não precisa tentar 9600');
  assert.equal(bom.linhaK.baud, 10400);

  const { r, elm } = await lerDemo({ cambio: 'kw1281' });
  assert.equal(r.linhaK.protocolo, 'KW1281');
  assert.equal(r.linhaK.palavras, '01 8A');
  assert.equal(r.linhaK.baud, 9600);
  assert.deepEqual(r.linhaK.tentativas.map((x) => x.baud), [10400, 9600]);
  assert.ok(elm.log.some((x) => x.texto === 'ATIB96'));
  assert.ok(elm.log.some((x) => x.texto === 'ATIIA01'), 'o motor é tentado no endereço 01');
  assert.ok(pistas(r).some((x) => x.includes('a 9600 com o protocolo antigo KW1281')));
});

test('motor responde na linha K e o câmbio não: pista aponta a rede CAN', async () => {
  const { r } = await lerDemo({ cambio: 'tp20', motorK: true });
  assert.ok(r.linhaKMotor.identificacao);
  assert.equal(r.linhaK.identificacao, null);
  assert.ok(pistas(r).some((x) => x.startsWith('A linha K funciona neste carro')));
});

test('câmbio ao vivo de carona: o clone também grava as mudanças da alavanca', async () => {
  const { elm } = await lerDemo({ adaptador: 'clone' });
  const vivo = criarAoVivoCambio(elm, { modo: 'carona', ms: 40 });
  const rodando = vivo.iniciar();
  await new Promise((r) => setTimeout(r, 400));
  vivo.parar();
  await rodando;
  assert.ok(vivo.mudancas.length >= 1);
  assert.ok(['N', 'D', 'R'].includes(vivo.mudancas[0].estado.getriebe1.alavanca));
  assert.ok(!elm.log.slice(-40).some((x) => x.texto.startsWith('ATMA')), 'de carona, sem ATMA');
});

test('veredito, cumpre e fingidos', () => {
  const testes = [
    { id: 'MA', comando: 'ATMA', cumpre: false },
    { id: 'SH', comando: 'ATSH', cumpre: true },
    { id: 'CRA', comando: 'ATCRA', cumpre: null },
  ];
  const v = veredito(testes);
  assert.equal(v.tipo, 'clone');
  assert.match(v.texto, /finge 1 de 3 comando\(s\): ATMA/);
  const t = { testes };
  assert.equal(cumpre(t, 'SH', 'CRA'), true, 'sem teste não conta contra');
  assert.equal(cumpre(t, 'MA'), false);
  assert.deepEqual(fingidos(t, 'MA', 'SH'), ['ATMA']);
  assert.equal(veredito(testes.slice(1, 2)).tipo, 'cumpre');
  assert.equal(veredito(testes.slice(1)).tipo, 'parcial');
});

test('sem o motor como referência, os testes de filtro ficam em aberto (null)', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  const elm = new ELM(t);
  await prepararAdaptador(elm);
  await ligarCarro(elm);
  const r = await testarAdaptador(elm, { motor: false });
  const x = Object.fromEntries(r.testes.map((y) => [y.id, y.cumpre]));
  assert.deepEqual([x.SH, x.CRA, x.CFCM, x.CAF0], [null, null, null, null]);
  assert.equal(r.tipo, 'parcial');
});
