// v3.1: resposta longa que chega cortada não pode aparecer como valor inteiro.
// Caso real (18/12/2026): o clone mandou o 1º quadro da calibração duas vezes e nenhum dos seguintes,
// e a v3 mostrou "032" como se fosse a calibração (na 1ª leitura ela veio inteira: 032906034BJ 8655).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { lerTudo } from '../src/leitura.js';
import { lerTextoModo9, mensagens } from '../src/protocolo.js';
import { textoRelatorio } from '../src/relatorio.js';

const CALIBRACAO_CORTADA = '7E8 10 13 49 04 01 30 33 32\r7E8 10 13 49 04 01 30 33 32\r';

async function lerDemo(opcoes) {
  const t = new TransporteDemo({ atraso: 0, ...opcoes });
  const elm = new ELM(t);
  const r = await lerTudo(elm, { demo: true });
  return { r, elm };
}

test('calibração cortada (1º quadro repetido, sem os seguintes) não vira valor', () => {
  const lista = mensagens(CALIBRACAO_CORTADA, '6').porId.get('7E8');
  assert.equal(lista[0].incompleta, true);
  assert.equal(lerTextoModo9(lista), null, 'o pedaço "032" não pode aparecer como a calibração inteira');
});

test('quadro faltando no meio: o tamanho fecha, mas a mensagem é marcada como cortada', () => {
  // VIN do manual do ELM327 sem o quadro 21: o 22 chega duas vezes e completa o tamanho com bytes fora do lugar.
  const texto = '7E8 10 14 49 02 01 31 44 34\r7E8 22 42 31 32 33 34 35 36\r7E8 22 42 31 32 33 34 35 36\r';
  const lista = mensagens(texto, '6').porId.get('7E8');
  assert.equal(lista[0].incompleta, true);
  assert.equal(lerTextoModo9(lista), null);
});

test('leitura completa: calibração cortada sai AUSENTE, com o pedaço que chegou à vista', async () => {
  const { r, elm } = await lerDemo({ corta: ['0904'] });
  assert.equal(r.obd.calibracao, null);
  assert.ok(
    r.obd.ausentes.some((x) => x.startsWith('calibração (09 04) do 7E8') && x.includes('"DEM…"')),
    r.obd.ausentes.join(' | '),
  );
  assert.equal(r.obd.vin, 'DEMONSTRACAO00000', 'o que veio inteiro continua lido');
  const txt = textoRelatorio(r, elm.log);
  assert.match(txt, /calibração: AUSENTE/);
  assert.match(txt, /calibração \(09 04\) do 7E8: a resposta veio cortada/);
});

test('falhas cortadas: nada de lista pela metade, e o relatório avisa', async () => {
  const quatro = [[0x01, 0x00], [0x01, 0x01], [0x01, 0x02], [0x01, 0x03]];
  const { r, elm } = await lerDemo({ corta: ['03'], falhasMotor: quatro });
  assert.deepEqual(r.obd.falhas.map((f) => `${f.id} ${f.codigo}`), ['7E9 P175F'], 'o motor mandou 4 falhas e só chegou o começo');
  assert.ok(r.obd.cortadas.some((c) => c.id === '7E8' && c.falhas));
  assert.ok(
    r.obd.ausentes.some((x) => x.startsWith('falhas confirmadas (modo 03) do 7E8') && x.includes('"43 04 01 00 01 01"')),
    r.obd.ausentes.join(' | '),
  );
  assert.match(textoRelatorio(r, elm.log), /ATENÇÃO: outra resposta de falhas veio cortada/);
});

test('sem corte, as 4 falhas do motor chegam inteiras (o corte da demonstração só age quando pedido)', async () => {
  const quatro = [[0x01, 0x00], [0x01, 0x01], [0x01, 0x02], [0x01, 0x03]];
  const { r } = await lerDemo({ falhasMotor: quatro });
  assert.deepEqual(
    r.obd.falhas.filter((f) => f.id === '7E8').map((f) => f.codigo),
    ['P0100', 'P0101', 'P0102', 'P0103'],
  );
  assert.deepEqual(r.obd.cortadas, []);
});
