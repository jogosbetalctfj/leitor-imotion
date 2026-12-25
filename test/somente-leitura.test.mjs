import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComandoBloqueado, exigirSomenteLeitura } from '../src/somente-leitura.js';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';

const passa = (cmd, ctx) => assert.equal(exigirSomenteLeitura(cmd, ctx), true, `${cmd} (${ctx}) deveria passar`);
const barra = (cmd, ctx) => assert.throws(() => exigirSomenteLeitura(cmd, ctx), ComandoBloqueado, `${cmd} (${ctx}) deveria ser bloqueado`);

test('comandos de leitura passam', () => {
  for (const c of ['ATZ', 'ATE0', 'ATH1', 'ATSP0', 'ATDPN', 'ATRV', 'ATSH7E1', 'ATCRA7E9', 'ATCRA', 'ATCAF0', 'ATST19', 'ATST32']) passa(c, 'obd');
  // v2: escutar a rede e linha K
  for (const c of ['ATMA', 'ATCSM1', 'ATCF400', 'ATCM700', 'ATCRA440', 'ATSP4', 'ATIIA02', 'ATIIA01', 'ATKW0', 'ATKW', 'ATAL', 'ATSH8102F1']) passa(c, 'obd');
  for (const c of ['0100', '010C', '03', '07', '0A', '0902', '090A']) passa(c, 'obd');
  for (const c of ['22F187', '22 F1 89', '1902FF', '3E00']) passa(c, 'uds');
  passa('02 C0 00 10 00 03 01', 'tp20-abrir');
  for (const c of ['A0 0F 8A FF 32 FF', 'A3', 'A8', 'B1', 'BF', '10 00 02 10 89', '11 00 02 1A 9B', '12 00 04 18 02 FF 00', '13 00 02 21 05']) passa(c, 'tp20');
});

test('apagar falhas é bloqueado em qualquer caminho', () => {
  barra('04', 'obd'); // OBD: apagar falhas
  barra('14FFFFFF', 'uds'); // UDS: apagar falhas
  barra('14 00 03 14 FF 00', 'tp20'); // KWP dentro do TP2.0: apagar falhas
  barra('10 00 03 14 FF 00', 'tp20');
});

test('gravação, codificação, atuadores, segurança e programação são bloqueados', () => {
  barra('08 01', 'obd');
  for (const c of ['2EF19800', '2F0001', '3101FF00', '2701', '1003', '1002', '1101', '2801', '3400', '8502']) barra(c, 'uds');
  for (const c of ['10 00 02 10 85', '10 00 02 10 86', '10 00 03 31 B8 00', '10 00 02 3B 9A', '10 00 03 30 01 00', '10 00 02 27 01']) barra(c, 'tp20');
});

test('comandos perigosos do próprio adaptador são bloqueados', () => {
  for (const c of ['ATSPA', 'ATSPB', 'ATSPC']) barra(c, 'obd'); // caminhão (J1939), onde perguntar já pode apagar, e as que o dono do adaptador inventa
  for (const c of ['ATPP 0C SV 23', 'ATPP0CON', 'AT@3 ABC', 'ATBRD 23', 'ATWM 81 10 F1 3E', 'ATWM8202F13E', 'ATXYZ']) barra(c, 'obd');
  // escuta só passiva e linha K só com câmbio (02) ou motor (01). v6: o ATSI passou a valer (é o mesmo início
  // lento que o 1º pedido já fazia, no endereço do ATIIA, que continua limitado a 01 e 02); o início rápido
  // (ATFI) continua fora: o kw1281test avisa que há módulo VW que não deve recebê-lo.
  for (const c of ['ATMR 10', 'ATMT 10', 'ATCSM0', 'ATIIA33', 'ATIIA10', 'ATIIA2', 'ATSW00', 'ATFI']) barra(c, 'obd');
});

test('canal TP2.0 só com o câmbio (02) e o motor (01), no formato exato', () => {
  passa('01 C0 00 10 00 03 01', 'tp20-abrir'); // motor: só para conferir o protocolo
  barra('03 C0 00 10 00 03 01', 'tp20-abrir'); // freio ABS: fora
  barra('09 C0 00 10 00 03 01', 'tp20-abrir'); // central elétrica: fora
  barra('02 C0 00 10 00 03 02', 'tp20-abrir');
  barra('02 C0 00 10 00 03', 'tp20-abrir');
});

test('KWP2000 pela linha K (contexto kwp): só identificação, falhas, blocos e sessão padrão', () => {
  for (const c of ['1A9B', '1802FF00', '2101', '21 0C', '1089', '3E']) passa(c, 'kwp');
  for (const c of ['14FF00', '1400', '3101', '31B800', '1085', '1086', '2E0101', '3B9A', '2701', '3001', '04', '0100']) barra(c, 'kwp');
});

test('tamanho declarado precisa bater com o pedido', () => {
  barra('10 00 05 10 89', 'tp20');
  barra('10 00 01 10 89', 'tp20');
  barra('10 00 02 21', 'tp20');
});

test('v3: pedido OBD cru (ATCAF0) só com o byte de tamanho certo e modo de leitura', () => {
  for (const c of ['020100', '02 01 0C', '0103', '020902']) passa(c, 'cru');
  barra('0104', 'cru'); // modo 04 = apagar falhas, mesmo cru
  barra('020400', 'cru');
  barra('030100', 'cru'); // tamanho não bate
  barra('0100', 'cru'); // sem o byte de tamanho
  barra('0208', 'cru'); // modo 08 = comandar sistemas
  barra('0A0101010101010101010101', 'cru');
});

test('v3: velocidade da linha K só 10400 ou 9600; escuta de carona passa pela trava', async () => {
  passa('ATIB10', 'obd');
  passa('ATIB96', 'obd');
  barra('ATIB48', 'obd');
  barra('ATIB', 'obd');
  const t = new TransporteDemo({ atraso: 0 });
  const elm = new ELM(t);
  await assert.rejects(elm.escutarApos('020400', { ctx: 'cru', ms: 10 }), ComandoBloqueado);
  await assert.rejects(elm.escutarApos('04', { ctx: 'obd', ms: 10 }), ComandoBloqueado);
  assert.equal(t.escritas.length, 0, 'nada pode ter saído para o adaptador');
});

test('contexto errado não abre brecha', () => {
  barra('1A9B', 'obd'); // KWP não passa como OBD
  barra('0100', 'tp20');
  barra('0100', 'qualquer');
});

test('o ELM recusa ANTES de mandar ao adaptador', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  const elm = new ELM(t);
  await assert.rejects(elm.enviar('04'), ComandoBloqueado);
  await assert.rejects(elm.enviar('14FF00', { ctx: 'uds' }), ComandoBloqueado);
  assert.equal(t.escritas.length, 0, 'nada pode ter saído para o adaptador');
  assert.equal(elm.log.filter((e) => e.dir === 'x').length, 2);
});
