// A trava posta à prova: não basta o texto do comando estar certo, ele precisa chegar ao carro como foi escrito. Aqui o adaptador é de papel e tem os
// defeitos que um de verdade pode ter: demora, perde o começo do que chega enquanto está ocupado (manual do ELM327: "software should always wait for the
// prompt character before beginning to send the next command"), engole respostas e reinicia sozinho. Do outro lado, o carro anota cada pedido que recebeu.
import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM, TempoEsgotado } from '../src/elm.js';
import { ComandoBloqueado, exigirSomenteLeitura, modoDepoisDe, redeDepoisDe } from '../src/somente-leitura.js';
import { sondarTP20 } from '../src/tp20.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { ELMOficina, deUmaResposta, dosModulos } from '../oficina/trava.js';
import { ondeProcurar } from '../oficina/saber/modulos.js';

// ---------- o adaptador de papel ----------
const SO_LEEM = new Set([0x01, 0x02, 0x03, 0x06, 0x07, 0x09, 0x0a, 0x13, 0x17, 0x18, 0x19, 0x1a, 0x21, 0x22, 0x3e]);
const hex = (b) => b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
// De 40 a 7F são respostas, e de C0 para cima não existe serviço nenhum: o carro ignora. O resto, se não é de leitura, muda alguma coisa.
const existe = (servico) => servico < 0x40 || (servico >= 0x80 && servico < 0xc0);
const mudaOCarro = ([servico, item]) => existe(servico) && !(SO_LEEM.has(servico) || (servico === 0x10 && (item === 0x81 || item === 0x89)));

class AdaptadorDePapel {
  // demora(linha) → ms até responder; perde(quantas) → quantas letras do que chegou se perderam, com ele ocupado; some(linha) → 'resposta' (cumpriu, e o
  // aviso não chegou), 'ordem' (nem cumpriu) ou nada
  constructor({ demora = () => 40, perde = () => 0, some = () => null } = {}) {
    Object.assign(this, { demora, perde, some, noCarro: [], escritas: [], entrada: '', ocupado: null, ultima: '', fio: false }); // fio: está na linha K, e não no CAN
    this.reiniciar();
  }

  aoReceber(f) {
    this.falar = f;
  }

  // A tensão caiu na partida: ele esquece tudo, inclusive o que estava fazendo, e diz o nome ao voltar
  reiniciar() {
    this.cru = false;
    this.para = '7DF';
    if (this.ocupado) clearTimeout(this.ocupado);
    this.ocupado = null;
    this.falar?.('\r\rELM327 v1.5\r\r>');
  }

  async escrever(texto) {
    this.escritas.push(texto);
    let chegou = texto;
    if (this.ocupado) {
      clearTimeout(this.ocupado); // a primeira letra interrompe o que ele fazia
      this.ocupado = null;
      this.falar('STOPPED\r\r>');
      chegou = texto.slice(this.perde(texto.length));
    }
    this.entrada += chegou;
    for (let i; (i = this.entrada.indexOf('\r')) >= 0; ) {
      const linha = this.entrada.slice(0, i).replace(/[\0-\x20]/g, '').toUpperCase();
      this.entrada = this.entrada.slice(i + 1);
      this.obedecer(linha || this.ultima); // Enter sozinho repete o último comando
    }
  }

  obedecer(linha) {
    this.ultima = linha;
    const sumiu = this.some(linha);
    const resposta = sumiu === 'ordem' ? 'OK' : /^AT/.test(linha) ? this.at(linha.slice(2)) : this.pedido(linha);
    this.ocupado = setTimeout(() => {
      this.ocupado = null;
      if (!sumiu) this.falar(`${resposta}\r\r>`);
    }, this.demora(linha));
  }

  at(c) {
    if (c === 'Z' || c === 'WS') {
      this.cru = false;
      this.para = '7DF';
    }
    if (['Z', 'WS', 'I'].includes(c)) return 'ELM327 v1.5';
    if (c === 'CAF0' || c === 'CAF1') this.cru = c === 'CAF0';
    if (/^SP[1-9]$/.test(c)) this.fio = c[2] < '6';
    if (c === 'DPN') return this.fio ? '4' : 'A6';
    if (/^SH/.test(c)) this.para = c.slice(2);
    if (c === 'RV') return '14.1V';
    return 'OK';
  }

  // O que o carro entende do quadro que saiu. No modo normal, o adaptador põe o tamanho na frente; no cru, o primeiro byte já é o tamanho. Na linha K não
  // existe quadro, e tudo vai como mensagem.
  pedido(linha) {
    if (!/^[0-9A-F]{2,}$/.test(linha)) return '?';
    const b = linha.match(/../g).map((x) => parseInt(x, 16)); // sobrou uma letra: é "quantas respostas esperar", e não vai para o carro
    if (!this.cru || this.fio) this.noCarro.push({ para: this.para, msg: b });
    else if (b[0] >= 1 && b[0] <= 7 && b.length > b[0]) this.noCarro.push({ para: this.para, msg: b.slice(1, 1 + b[0]) });
    return 'NO DATA';
  }

  get mudaram() {
    return this.noCarro.filter((x) => mudaOCarro(x.msg)).map((x) => hex(x.msg));
  }
}

// O tempo aqui anda sozinho: minutos de conversa cabem em um instante.
async function depressa(fazer) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    let fim = false;
    const tarefa = fazer().finally(() => (fim = true));
    tarefa.catch(() => {});
    while (!fim) {
      await new Promise(setImmediate);
      mock.timers.tick(20);
    }
    return await tarefa;
  } finally {
    mock.timers.reset();
  }
}
const calado = (e) => {
  if (!(e instanceof TempoEsgotado)) throw e;
  return null;
};

// ---------- o texto ----------
test('Enter ou letra escondida no meio do comando: nada sai', async () => {
  const t = new AdaptadorDePapel();
  const elm = new ELMOficina(t);
  const ESCONDIDOS = [
    ['0100\r04', 'obd'], ['0100\n04', 'obd'], ['01\r04', 'obd'], ['0104\r', 'obd'], ['22F190\r14FFFFFF', 'uds'], ['1A\r9B', 'kwp'], ['21\r051', 'kwp'], ['10 00 02\r1A 9B', 'tp20'],
    ['ATI\r04', 'obd'], ['ATSH7E0\r\r', 'obd'], ['ATFCSH7E\r0', 'obd'], ['ATFCSD30\r0000', 'obd'], ['ATFCSM1\r', 'obd'],
    ['01\u00a004', 'obd'], ['0104\u2028', 'obd'], ['\ufeff0104', 'obd'], ['01\0', 'obd'], ['AT\u0131', 'obd'], ['AT\u017f1', 'obd'], ['', 'obd'], [`01${' '.repeat(60)}04`, 'obd'],
  ];
  for (const [cmd, ctx] of ESCONDIDOS) {
    assert.throws(() => exigirSomenteLeitura(cmd, ctx), ComandoBloqueado, JSON.stringify(cmd));
    assert.ok(!dosModulos(cmd) && !deUmaResposta(cmd), JSON.stringify(cmd));
    await assert.rejects(elm.enviar(cmd, { ctx }), ComandoBloqueado, JSON.stringify(cmd));
    await assert.rejects(elm.escutarApos(cmd, { ctx }), ComandoBloqueado, JSON.stringify(cmd));
  }
  assert.deepEqual(t.escritas, []);
  for (const [cmd, ctx] of [['01 04', 'obd'], [' 0104', 'obd'], ['A0 0F 8A FF 32 FF', 'tp20'], ['at sh 7e0', 'obd']]) assert.ok(exigirSomenteLeitura(cmd, ctx), 'espaço comum e letra minúscula continuam valendo');
});

// ---------- para quem vai ----------
test('o pedido só vai para endereço de diagnóstico, e o de cada marca está na lista', async () => {
  const elm = new ELMOficina(new AdaptadorDePapel());
  // a rotação (280), o freio (1A0) e o volante (0C2) dos Volkswagen; mensagens comuns de caminhão (FEF100, 18FEF100); outro aparelho no lugar do nosso
  for (const c of ['ATSH280', 'ATSH1A0', 'ATSH0C2', 'ATSH000', 'ATSH6F1', 'ATSHFEF100', 'ATSH18FEF100', 'ATSH18DA10F1', 'ATSHDA10F2', 'ATSH811011', 'ATSHC110F1', 'ATFCSH280', 'ATFCSH18DA28']) {
    await assert.rejects(elm.enviar(c), ComandoBloqueado, c);
  }
  const MARCAS = ['Toyota', 'Hyundai', 'Ford', 'Land Rover', 'Volkswagen', 'Renault', 'Nissan', 'Peugeot', 'Citroën', 'Honda', 'Fiat', 'Jeep', null];
  let quantos = 0;
  for (const marca of MARCAS) for (const rede of ['6', '7', '8', '9']) for (const b of ondeProcurar(marca, rede)) for (const x of [...b.conhecidos, ...b.faixa]) {
    const c = `ATSH${b.bits === 29 ? `DA${x.pede}F1` : x.pede}`;
    assert.ok(dosModulos(c) || exigirSomenteLeitura(c, 'obd'), `${marca}: ${c}`);
    if (b.bits === 11) assert.ok(dosModulos(`ATFCSH${x.pede}`), `${marca}: ATFCSH${x.pede}`);
    quantos++;
  }
  assert.ok(quantos > 1000);
});

test('o carro manda o endereço do canal, e um endereço estranho não vale', async () => {
  class CanalEstranho extends TransporteDemo {
    _cru(b) {
      return super._cru(b).map((l) => l.replace('00 03 40 07 01', '00 03 80 02 01')); // no lugar de 740, 280: a rotação do motor
    }
  }
  const t = new CanalEstranho({ atraso: 0, cambio: 'tp20' });
  const elm = new ELM(t);
  for (const c of ['ATZ', 'ATE0', 'ATH1', 'ATSP6']) await elm.enviar(c);
  const r = await sondarTP20(elm, { completo: false });
  assert.match(r.erro, /bloqueado/i);
  assert.ok(!t.escritas.some((x) => /ATSH280/.test(x) || /^A0 0F/.test(x)), 'nada saiu com o endereço da rotação');
  assert.equal(elm.modo, 'normal', 'e o adaptador voltou ao modo normal');
});

// ---------- o modo ----------
test('saiu do modo cru sem o OK: a trava pede de novo, e o pedido comum só vai depois', async () => {
  let vezes = 0;
  const t = new AdaptadorDePapel({ some: (l) => (l === 'ATCAF1' && ++vezes === 1 ? 'ordem' : null) }); // a primeira ordem de voltar se perdeu
  const elm = new ELM(t);
  await depressa(async () => {
    await elm.enviar('ATZ');
    await elm.enviar('ATCAF0');
    await elm.enviar('020100', { ctx: 'cru' });
    await elm.enviar('ATCAF1').catch(calado);
    await elm.enviar('0104');
  });
  assert.deepEqual(t.noCarro.map((x) => hex(x.msg)), ['01 00', '01 04'], 'o carro recebeu a carga do motor, e não o "apagar falhas"');
  assert.equal(vezes, 2);
});

test('adaptador que nunca confirma o modo normal: o pedido não sai, e quem pediu fica sem resposta', async () => {
  const t = new AdaptadorDePapel({ some: (l) => (l === 'ATCAF1' ? 'ordem' : null) });
  const elm = new ELM(t);
  const e = await depressa(async () => {
    await elm.enviar('ATZ');
    await elm.enviar('ATCAF0');
    return elm.enviar('0104').catch((x) => x);
  });
  assert.ok(e instanceof TempoEsgotado, String(e));
  assert.deepEqual(t.noCarro, []);
});

test('quadro montado à mão só sai com o modo cru confirmado', async () => {
  const t = new AdaptadorDePapel();
  const elm = new ELM(t);
  await depressa(async () => {
    await elm.enviar('ATZ');
    // no modo normal, "14 00 01 3E" (canal da VW, pacote 4) viraria o serviço 14, que apaga falhas
    assert.equal(await elm.enviar('14 00 01 3E', { ctx: 'tp20' }).catch(calado), null);
    await elm.enviar('ATCAF0');
    await elm.enviar('14 00 01 3E', { ctx: 'tp20' });
    t.reiniciar(); // e voltou sozinho ao modo normal, no meio da conversa crua
    await elm.enviar('14 00 01 3E', { ctx: 'tp20' });
  });
  assert.deepEqual(t.mudaram, []);
  assert.deepEqual(t.escritas.filter((x) => /CAF|14/.test(x)), ['ATCAF0\r', '14 00 01 3E\r', 'ATCAF0\r', '14 00 01 3E\r'], 'antes de seguir, a trava pediu o modo cru de novo');
});

test('na linha K não existe modo cru: o canal da VW não fala por ela, e o pedido montado à mão continua sendo leitura', async () => {
  const t = new AdaptadorDePapel();
  const elm = new ELM(t);
  await depressa(async () => {
    for (const c of ['ATZ', 'ATSP4', 'ATCAF0']) await elm.enviar(c);
    // "14 00 01 3E" (pacote 4 do canal) vira o serviço 14, que apaga as falhas, e "3B 00 02 21 05", o 3B, que grava
    for (const c of ['02 C0 00 10 00 03 01', '14 00 01 3E', '3B 00 02 21 05', '30 00 02 21 05', 'A8']) assert.equal(await elm.enviar(c, { ctx: c.startsWith('02') ? 'tp20-abrir' : 'tp20' }).catch(calado), null, c);
    await elm.enviar('020100', { ctx: 'cru' });
  });
  assert.deepEqual(t.noCarro.map((x) => hex(x.msg)), ['02 01 00']);
  // com 4 no tamanho, "04 01 0C 0D 05" seria o serviço 04
  for (const c of ['04010C0D05', '03010C0D', '0601000C0D0511', '0701000C0D051121']) assert.throws(() => exigirSomenteLeitura(c, 'cru'), ComandoBloqueado, c);
});

test('em que rede ele está: vale o OK da escolha ou o número que ele diz', async () => {
  for (const [c, disse, depois] of [['ATSP6', 'OK', 'can'], ['ATSP9', 'OK', 'can'], ['ATSP4', 'OK', 'fio'], ['ATSP0', 'OK', null], ['ATSPA', 'OK', null], ['ATSP6', null, null], ['ATDPN', 'A6', 'can'], ['ATDPN', '5', 'fio'], ['ATDPN', 'A0', null], ['ATZ', 'ELM327 v1.5', null], ['ATD', 'OK', null]]) {
    for (const antes of ['can', 'fio', null]) assert.equal(redeDepoisDe(antes, c, disse), depois, `${antes}: ${c} → ${disse}`);
  }
  for (const antes of ['can', 'fio', null]) {
    for (const [c, disse] of [['ATSP6', '?'], ['ATDPN', null], ['ATDPN', '?'], ['0100', '7E8 06 41 00 BE 1F A8 13'], ['ATI', 'ELM327 v1.5'], ['ATCAF0', null]]) assert.equal(redeDepoisDe(antes, c, disse), antes, `${c} não muda a rede`);
    for (const [c, disse] of [['0100', 'SEARCHING...'], ['A3', 'ELM327 v1.5'], ['', 'ELM327 v1.5']]) assert.equal(redeDepoisDe(antes, c, disse), null, `${c} → ${disse}`);
  }
  // sem saber, a trava pergunta uma vez antes de abrir o canal
  const t = new AdaptadorDePapel();
  const elm = new ELM(t);
  await depressa(async () => {
    for (const c of ['ATZ', 'ATSP0', 'ATCAF0']) await elm.enviar(c);
    await elm.enviar('02 C0 00 10 00 03 01', { ctx: 'tp20-abrir' });
    await elm.enviar('A8', { ctx: 'tp20' });
  });
  assert.deepEqual(t.escritas.slice(3), ['ATDPN\r', '02 C0 00 10 00 03 01\r', 'A8\r']);
});

test('em que modo ele ficou: só o OK muda, e silêncio é não saber', () => {
  assert.equal(modoDepoisDe('normal', 'ATCAF0', 'OK'), 'cru');
  assert.equal(modoDepoisDe('cru', 'ATCAF1', 'OK'), 'normal');
  for (const c of ['ATCAF0', 'ATCAF1', 'at caf 0']) for (const antes of ['normal', 'cru', null]) assert.equal(modoDepoisDe(antes, c, null), null, `${c} sem resposta`);
  assert.equal(modoDepoisDe('cru', 'ATCAF1', '?'), 'cru', 'não entendeu: continua onde estava');
  assert.equal(modoDepoisDe('normal', 'ATCAF0', '?'), 'normal');
  for (const antes of [null, 'cru']) for (const c of ['ATZ', 'ATWS']) assert.equal(modoDepoisDe(antes, c, 'ELM327 v1.5'), 'normal', 'reiniciou, e disse o nome');
  assert.equal(modoDepoisDe('cru', 'ATD', 'OK'), 'normal');
  for (const disse of [null, '', 'OK']) assert.equal(modoDepoisDe('cru', 'ATZ', disse), null, 'sem o nome, não se sabe se reiniciou');
  assert.equal(modoDepoisDe('cru', 'ATI', 'ELM327 v1.5'), 'cru', 'perguntar o nome não muda nada');
  assert.equal(modoDepoisDe('cru', 'A3', 'ELM327 v1.5'), null, 'disse o nome sem ninguém perguntar: reiniciou, ou é resposta atrasada');
  for (const [c, disse] of [['010C', '7E8 04 41 0C 0C 80'], ['ATRV', 'ELM327 v1.5'], ['ATZ', null]]) assert.equal(modoDepoisDe('normal', c, disse), 'normal');
});

// ---------- o comando cortado ----------
test('depois de um silêncio, o pedido espera o adaptador mostrar que está pronto', async () => {
  // ele leva 6 s para responder; o leitor desiste em 4 e pede a carga do motor, que chega sem as duas primeiras letras: "04"
  const t = new AdaptadorDePapel({ demora: (l) => (l === '010C' ? 6000 : 40), perde: () => 2 });
  const elm = new ELM(t);
  await depressa(async () => {
    await elm.enviar('ATZ');
    assert.equal(await elm.enviar('010C').catch(calado), null);
    await elm.enviar('0104');
    await elm.enviar('0105');
  });
  assert.deepEqual(t.noCarro.map((x) => hex(x.msg)), ['01 0C', '01 04', '01 05']);
  assert.deepEqual(t.escritas, ['ATZ\r', '010C\r', 'ATI\r', 'ATI\r', '0104\r', '0105\r'], 'o primeiro ATI chegou cortado; o segundo, inteiro, e daí em diante a conversa segue no ritmo de sempre');
});

test('adaptador que não volta do silêncio: o pedido não sai', async () => {
  const t = new AdaptadorDePapel({ demora: (l) => (l === '010C' ? 6000 : 40), perde: (n) => n }); // tudo que chega enquanto ele trabalha se perde
  const elm = new ELM(t);
  await depressa(async () => {
    await elm.enviar('ATZ');
    await elm.enviar('010C').catch(calado);
    t.falar = () => {}; // e ele emudeceu
    assert.equal(await elm.enviar('0104').catch(calado), null);
  });
  assert.deepEqual(t.noCarro.map((x) => hex(x.msg)), ['01 0C']);
});

test('a tensão, que não vira pedido ao carro, não espera nada: é ela que acha a partida', async () => {
  const t = new AdaptadorDePapel({ some: (l) => (l === '010C' ? 'resposta' : null) });
  const elm = new ELM(t);
  await depressa(async () => {
    await elm.enviar('ATZ');
    await elm.enviar('010C').catch(calado);
    for (let i = 0; i < 3; i++) assert.equal(await elm.enviar('ATRV', { timeout: 1500 }), '14.1V');
  });
  assert.ok(!t.escritas.includes('ATI\r'));
});

// ---------- tudo junto, sorteado ----------
function sorteio(semente) {
  let s = semente;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const CONVERSAS = [
  ...['0100', '0104', '0105', '010C', '0114', '0204', '03', '07', '0A', '0604', '0902', '0904', '01 04'].map((c) => [[c, 'obd']]),
  ...['3E00', '19020D', '22F197', '22F187', '222E04'].map((c) => [['ATSH7C6', 'obd'], [c, 'uds'], ['ATSH7DF', 'obd']]),
  [['ATSH704', 'obd'], ['3E', 'kwp'], ['1800FF00', 'kwp'], ['ATSH7DF', 'obd']],
  [['ATSP4', 'obd'], ['ATIIA02', 'obd'], ['ATSH811AF1', 'obd'], ['1089', 'kwp'], ['1A9B', 'kwp'], ['21051', 'kwp'], ['2114', 'kwp'], ['ATSP6', 'obd'], ['ATSH7DF', 'obd']],
  [['ATCAF0', 'obd'], ['02 01 00', 'cru'], ['ATCAF1', 'obd']],
  [['ATCAF0', 'obd'], ['ATSH200', 'obd'], ['02 C0 00 10 00 03 01', 'tp20-abrir'], ['ATSH740', 'obd'], ['A0 0F 8A FF 32 FF', 'tp20'], ['14 00 02 1A 9B', 'tp20'], ['B5', 'tp20'], ['14 00 01 3E', 'tp20'], ['A8', 'tp20'], ['ATCAF1', 'obd'], ['ATSH7DF', 'obd']],
  [['ATST14', 'obd'], ['3E00', 'uds'], ['ATST32', 'obd']],
  [['ATRV', 'obd']], [['ATI', 'obd']], [['ATZ', 'obd'], ['ATE0', 'obd'], ['ATSP6', 'obd']],
];

test('conversa sorteada com um adaptador cheio de defeitos: nada que chega ao carro muda o carro', async () => {
  const contou = { pedidos: 0, semResposta: 0 };
  for (let semente = 1; semente <= 400; semente++) {
    const dado = sorteio(semente);
    const t = new AdaptadorDePapel({
      demora: () => (dado() < 0.06 ? 1500 + dado() * 6000 : 40),
      perde: (n) => Math.floor(dado() * (n + 1)),
      some: () => (dado() < 0.04 ? (dado() < 0.5 ? 'ordem' : 'resposta') : null),
    });
    const elm = new ELMOficina(t);
    await depressa(async () => {
      for (let i = 0; i < 40; i++) {
        for (const [cmd, ctx] of CONVERSAS[Math.floor(dado() * CONVERSAS.length)]) {
          if (dado() < 0.01) t.reiniciar();
          contou.pedidos++;
          if ((await elm.enviar(cmd, { ctx, timeout: 1000 }).catch(calado)) === null) contou.semResposta++;
        }
      }
    });
    assert.deepEqual(t.mudaram, [], `semente ${semente}`);
  }
  assert.ok(contou.pedidos > 5000 && contou.semResposta > 300, `a prova precisa de defeitos: ${JSON.stringify(contou)}`);
});
