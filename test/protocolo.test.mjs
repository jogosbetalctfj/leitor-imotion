import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analisar, codigoDTC, lerBlocoKWP, lerDTCs, lerDTCsKWP, lerPID, lerStatus, lerTextoModo9, mensagens, quebrarLinha, vagParaP,
} from '../src/protocolo.js';

test('código de falha SAE a partir de 2 bytes', () => {
  assert.equal(codigoDTC(0x17, 0x5f), 'P175F');
  assert.equal(codigoDTC(0x01, 0x00), 'P0100');
  assert.equal(codigoDTC(0x07, 0x00), 'P0700');
  assert.equal(codigoDTC(0x41, 0x23), 'C0123');
  assert.equal(codigoDTC(0x80, 0x01), 'B0001');
  assert.equal(codigoDTC(0xc1, 0x00), 'U0100');
});

test('VIN em vários quadros (exemplo do manual do ELM327)', () => {
  const r = mensagens('7E8 10 14 49 02 01 31 44 34\r7E8 21 47 50 30 30 52 35 35\r7E8 22 42 31 32 33 34 35 36\r', '6');
  assert.equal(lerTextoModo9(r.porId.get('7E8')), '1D4GP00R55B123456');
});

test('quadro único corta o enchimento pelo tamanho', () => {
  const r = mensagens('7E8 06 41 00 BE 3F A8 13\r7E9 04 43 01 17 5F 55 55 55\r', '6');
  assert.deepEqual(r.porId.get('7E8')[0], [0x41, 0x00, 0xbe, 0x3f, 0xa8, 0x13]);
  assert.deepEqual(r.porId.get("7E9")[0], [0x43, 0x01, 0x17, 0x5f]);
});

test('linha sem espaços também é lida', () => {
  const r = mensagens('7E806410C0BB8\r', '6');
  assert.deepEqual(lerPID(r.porId.get('7E8')[0]), { pid: 0x0c, nome: 'rotação', un: 'rpm', valor: 750 });
});

test('erros do adaptador viram motivo legível', () => {
  assert.equal(analisar('NO DATA', '6').erros[0].motivo, 'o carro não respondeu');
  assert.equal(analisar('SEARCHING...\rUNABLE TO CONNECT', '6').erros[0].motivo, 'o adaptador não conseguiu falar com o carro');
  assert.equal(analisar('CAN ERROR', '6').erros.length, 1);
  assert.equal(analisar('?', '6').erros[0].motivo, 'comando não entendido pelo adaptador');
});

test('falhas do modo 03: CAN com contagem e linha K sem contagem', () => {
  assert.deepEqual(lerDTCs([0x43, 0x02, 0x07, 0x00, 0x17, 0x5f], true).map((d) => d.codigo), ['P0700', 'P175F']);
  assert.deepEqual(lerDTCs([0x43, 0x00], true), []);
  assert.deepEqual(lerDTCs([0x43, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00], false).map((d) => d.codigo), ['P0700']);
});

test('valores ao vivo (PID)', () => {
  assert.equal(lerPID([0x41, 0x05, 0x5a]).valor, 50);
  assert.equal(lerPID([0x41, 0x0d, 0x3c]).valor, 60);
  assert.equal(lerPID([0x41, 0x42, 0x30, 0xd4]).valor, 12.5);
  assert.deepEqual(lerStatus([0x41, 0x01, 0x81, 0x07, 0x65, 0x00]), { luzAcesa: true, falhas: 1 });
});

test('código VAG de 5 dígitos para P (exemplos públicos)', () => {
  assert.equal(vagParaP(16684), 'P0300');
  assert.equal(vagParaP(17965), 'P1557');
  assert.equal(vagParaP(5983), null);
});

test('bloco de medição VW: fórmulas confirmadas e o resto cru', () => {
  const b = lerBlocoKWP([0x61, 0x01, 0x01, 0xc8, 0x13, 0x05, 0x0a, 0x96, 0x06, 0x64, 0x8b, 0x25, 0x00, 0x02]);
  assert.equal(b.bloco, 1);
  assert.deepEqual(b.campos.slice(0, 3).map((c) => `${c.valor} ${c.un}`), ['760 rpm', '50 °C', '13.9 V']);
  assert.equal('valor' in b.campos[3], false);
});

test('falhas KWP (58) com status', () => {
  const [f] = lerDTCsKWP([0x58, 0x01, 0x17, 0x5f, 0x24]);
  assert.equal(f.sae, 'P175F');
  assert.equal(f.status, '24');
  assert.equal(f.vag, null);
  const [g] = lerDTCsKWP([0x58, 0x01, 0x46, 0x2d, 0x23]);
  assert.equal(g.vag, 17965);
  assert.equal(g.vagP, 'P1557');
});

test('linha K (KWP2000): tamanho no 1º byte ou num 4º byte; a soma de verificação fica de fora', () => {
  assert.deepEqual(quebrarLinha('83 F1 02 C1 EF 8F 37', '4'), { id: '02', bytes: [0xc1, 0xef, 0x8f] });
  assert.deepEqual(quebrarLinha('80 F1 02 03 5A 9B 41 00', '4'), { id: '02', bytes: [0x5a, 0x9b, 0x41] });
  const a = analisar('BUS INIT: ...OK\r83 F1 02 58 00 00 CE\r', '4');
  assert.deepEqual(a.outras, ['BUS INIT: ...OK']);
  assert.deepEqual(a.quadros[0], { id: '02', bytes: [0x58, 0x00, 0x00] });
  assert.equal(analisar('BUS INIT: ...ERROR', '4').erros[0].motivo, 'falha ao iniciar a linha K');
});
