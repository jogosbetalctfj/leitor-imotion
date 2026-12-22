// Leitor da oficina: a ligação por Bluetooth. Lembra o adaptador, tenta duas vezes e solta a porta no fim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TransporteLembrado, motivoDaAbertura } from '../oficina/ligacao.js';

const erro = (name) => Object.assign(new Error(name), { name });
function porta({ falhas = 0 } = {}) {
  return {
    aberturas: 0, readable: null, writable: null,
    async open() {
      if (this.readable) throw erro('InvalidStateError');
      if (falhas-- > 0) throw erro('NetworkError');
      this.aberturas++;
      this.readable = new ReadableStream();
      this.writable = new WritableStream();
    },
    async close() {
      if (this.readable.locked || this.writable.locked) throw new TypeError('locked');
      this.readable = this.writable = null;
    },
  };
}
function navegador({ lembradas = [], escolhida = null } = {}) {
  const serial = { pedidos: 0, getPorts: async () => lembradas, requestPort: async () => { serial.pedidos++; if (!escolhida) throw erro('NotFoundError'); return escolhida; } };
  Object.defineProperty(globalThis, 'navigator', { value: { serial }, configurable: true });
  return serial;
}

test('na primeira vez a pessoa escolhe; depois abre sozinho, e a porta fica livre entre as leituras', async () => {
  const p = porta();
  const serial = navegador({ escolhida: p });
  for (let i = 1; i <= 3; i++) {
    const t = new TransporteLembrado();
    await t.abrir();
    assert.equal(p.aberturas, i);
    await t.fechar();
    assert.equal(p.readable, null, 'a porta foi solta: outro app pode usar o adaptador');
  }
  assert.equal(serial.pedidos, 1);
});

test('"escolher outro adaptador" mostra a lista mesmo com um lembrado, e o novo passa a ser o lembrado', async () => {
  const nova = porta();
  const serial = navegador({ lembradas: [porta()], escolhida: nova });
  const t = new TransporteLembrado();
  await t.abrir({ escolher: true });
  await t.fechar();
  assert.equal(serial.pedidos, 1);
  const t2 = new TransporteLembrado();
  await t2.abrir();
  await t2.fechar();
  assert.equal(nova.aberturas, 2);
});

test('o Bluetooth recusou uma vez: tenta de novo, com adaptador novo ou lembrado', async () => {
  const teimosa = porta({ falhas: 1 });
  const serial = navegador({ escolhida: teimosa });
  const t = new TransporteLembrado({ pausa: 0 });
  await t.abrir({ escolher: true });
  await t.fechar();
  assert.equal(teimosa.aberturas, 1);
  assert.equal(serial.pedidos, 1, 'não pergunta duas vezes');
});

test('recusou duas vezes: diz que não abriu; a próxima tentativa usa o mesmo adaptador, sem perguntar', async () => {
  const longe = porta({ falhas: 2 });
  const serial = navegador({ escolhida: longe });
  const t = new TransporteLembrado({ pausa: 0 });
  await assert.rejects(t.abrir({ escolher: true }), (e) => motivoDaAbertura(e) === 'nao-pareou');
  await t.fechar();
  const t2 = new TransporteLembrado({ pausa: 0 });
  await t2.abrir();
  await t2.fechar();
  assert.equal(serial.pedidos, 1);
});

test('fechar a lista e perder o toque não são defeito do adaptador', async () => {
  navegador();
  await assert.rejects(new TransporteLembrado().abrir({ escolher: true }), (e) => motivoDaAbertura(e) === 'cancelou');
  assert.equal(motivoDaAbertura(erro('SecurityError')), 'toque');
});
