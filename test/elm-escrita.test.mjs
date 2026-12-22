// Escrita que falha (ex.: o Bluetooth caiu no meio da leitura).
// Antes: a espera do comando ficava armada; o relógio dela disparava depois como erro
// solto e, se outro comando já estivesse esperando, apagava a espera dele, que esgotava
// o tempo mesmo com o adaptador respondendo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Transporte de mentira: a escrita número `falhaNa` falha; o ATI é respondido com "OK"
// depois de `atraso` ms; o resto fica sem resposta (como o adaptador calado na escuta).
function transporte({ falhaNa, atraso }) {
  let chegou = () => {};
  let n = 0;
  return {
    escritas: [],
    aoReceber(f) {
      chegou = f;
    },
    async escrever(texto) {
      n += 1;
      this.escritas.push(texto);
      if (n === falhaNa) throw new Error('Bluetooth caiu');
      if (texto === 'ATI\r') setTimeout(() => chegou('ATI\rOK\r\r>'), atraso);
    },
  };
}

// Junta os erros soltos (promessa rejeitada sem ninguém esperando) enquanto o teste roda.
function vigiarSoltos() {
  const lista = [];
  const anotar = (e) => lista.push(e);
  process.on('unhandledRejection', anotar);
  return { lista, parar: () => process.off('unhandledRejection', anotar) };
}

test('escrita que falha desarma a espera e não atrapalha o comando seguinte', async () => {
  const soltos = vigiarSoltos();
  try {
    const t = transporte({ falhaNa: 1, atraso: 250 });
    const elm = new ELM(t);
    await assert.rejects(elm.enviar('ATI', { timeout: 150 }), /Bluetooth caiu/);
    // o adaptador só responde depois da hora em que o relógio do comando que falhou dispararia
    const texto = await elm.enviar('ATI', { timeout: 600 });
    assert.equal(texto, 'OK');
    await esperar(30);
    assert.equal(soltos.lista.length, 0, `erro solto: ${soltos.lista.map(String).join('; ')}`);
    assert.equal(elm.pendente, null);
    assert.equal(elm.sujo, false);
    assert.ok(elm.log.some((e) => e.dir === '!' && e.texto === 'falha ao enviar: Bluetooth caiu'));
  } finally {
    soltos.parar();
  }
});

test('escrita que falha ao parar a escuta desarma a espera de 3 s', async () => {
  const soltos = vigiarSoltos();
  try {
    // 1ª escrita (ATMA) passa e o adaptador fica calado; a 2ª (o espaço que para a escuta) falha
    const t = transporte({ falhaNa: 2, atraso: 3300 });
    const elm = new ELM(t);
    await assert.rejects(elm.escutarApos('ATMA', { ms: 50 }), /Bluetooth caiu/);
    assert.deepEqual(t.escritas, ['ATMA\r', ' ']);
    // a resposta do ATI chega depois dos 3 s do relógio da escuta
    const texto = await elm.enviar('ATI', { timeout: 4500 });
    assert.equal(texto, 'OK');
    await esperar(30);
    assert.equal(soltos.lista.length, 0, `erro solto: ${soltos.lista.map(String).join('; ')}`);
    assert.equal(elm.pendente, null);
    assert.equal(elm.sujo, false);
  } finally {
    soltos.parar();
  }
});
