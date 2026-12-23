// Leitor da oficina: que carro é. O que estes testes protegem: o chassi nunca sai da leitura (nem guardado, nem mandado, nem na tela)
// e a marca e o ano ou estão certos ou ficam AUSENTES.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TempoEsgotado } from '../src/elm.js';
import { hex2 } from '../src/protocolo.js';
import { Casos } from '../oficina/casos.js';
import { DESCARTADO, FABRICANTES, marcaEAno } from '../oficina/chassi.js';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { veredito } from '../oficina/exames.js';
import { lerMotor } from '../oficina/leitura-oficina.js';
import { letrasDoModo9, numeroDaCentral } from '../oficina/sensores.js';
import { textoDaFalha, textoDaLeitura } from '../oficina/texto.js';
import { ELMOficina } from '../oficina/trava.js';

async function ler(carro, { quebraEm, antesDePedir } = {}) {
  const elm = new ELMOficina(new CarroOficina(carro, { atraso: 0 }));
  await elm.t.abrir();
  const escrever = elm.t.escrever.bind(elm.t);
  elm.t.escrever = async (x) => {
    if (quebraEm && x.startsWith(quebraEm)) throw new Error('The device has been lost.');
    antesDePedir?.(x.trim(), elm);
    return escrever(x);
  };
  return { r: await lerMotor(elm), elm };
}
const enviados = (elm) => elm.log.filter((e) => e.dir === '>').map((e) => e.texto);
const resposta = (elm, cmd) => elm.log[elm.log.findIndex((e) => e.dir === '>' && e.texto === cmd) + 1].texto;

// Pedaços de 4 letras do chassi que aparecem no texto, escritos em letra ou em hexadecimal, com ou sem espaço.
function rastros(chassi, texto) {
  const pedacos = Array.from({ length: chassi.length - 3 }, (_, i) => chassi.slice(i, i + 4));
  return pedacos.flatMap((p) => {
    const hex = [...p].map((c) => hex2(c.charCodeAt(0)));
    return [p, hex.join(' '), hex.join('')].filter((forma) => texto.includes(forma));
  });
}

test('o chassi não fica em lugar nenhum: nem no resultado, nem guardado, nem nos textos que saem', async () => {
  const doCarro = (c) => c.modulos[0].chassi;
  const situacoes = [
    // CAN, linha K, dois módulos, marca desconhecida, cortado, câmbio na linha K, dois módulos com Dualogic, diesel e híbrido
    ...['falhando', 'antigo', 'cambio', 'muitas', 'cortado', 'imotion', 'dualogic', 'diesel', 'hibrido'].map((nome) => [nome, CARROS[nome]]),
    ['linha K rápida', { ...CARROS.antigo, proto: '5' }],
  ];
  for (const [nome, carro] of situacoes) {
    const guarda = new Map();
    const casos = new Casos({ getItem: () => null, setItem: (k, v) => guarda.set(k, v) });
    const { r, elm } = await ler(carro);
    const caso = casos.novaLeitura(r, elm.log);
    const oQueFica = [
      JSON.stringify(r), JSON.stringify(elm.log), ...guarda.values(), textoDaLeitura(r, caso, { log: caso.log }),
      textoDaFalha({ etapa: 'caiu', quando: r.quando, log: elm.log }),
    ].join('\n');
    assert.deepEqual(rastros(doCarro(carro), oQueFica), [], nome);
    assert.equal(resposta(elm, '0902'), DESCARTADO, nome);
  }
  // a régua funciona: ela acha o chassi quando ele está lá
  assert.ok(rastros('9BGTESTEXDX123456', '7E8 21 54 45 53 54 45 58 44').length > 0);
});

test('o chassi é pedido uma vez só, na ficha de fábrica, e some do registro antes do pedido seguinte', async () => {
  for (const nome of ['falhando', 'antigo', 'cambio', 'imotion', 'diesel']) {
    const chassi = CARROS[nome].modulos[0].chassi;
    let perguntou = false;
    const { elm } = await ler(CARROS[nome], {
      antesDePedir: (cmd, { log }) => {
        if (perguntou) assert.deepEqual(rastros(chassi, JSON.stringify(log)), [], `${nome}: antes de ${cmd}`);
        perguntou ||= cmd === '0902';
      },
    });
    const cmds = enviados(elm);
    assert.equal(cmds.filter((c) => c === '0902').length, 1, nome);
    assert.ok(cmds.indexOf('0902') < cmds.indexOf('03'), `${nome}: a ficha vem antes das falhas`);
  }
});

test('resposta do chassi que chega atrasada também é descartada', async () => {
  const chassi = CARROS.falhando.modulos[0].chassi;
  const elm = new ELMOficina(new CarroOficina(CARROS.falhando, { atraso: 0 }));
  const enviar = elm.enviar.bind(elm);
  // o adaptador demora: o pedido esgota o tempo, e o chassi chega grudado na resposta do comando seguinte
  let guardada = null;
  elm.enviar = async (cmd, op) => {
    if (cmd === '0902') {
      guardada = await enviar(cmd, op);
      elm.log.splice(-1, 1, { t: Date.now(), dir: '!', texto: 'tempo esgotado' });
      throw new TempoEsgotado(cmd, 1);
    }
    const resp = await enviar(cmd, op);
    if (!guardada) return resp;
    elm.log.at(-1).texto = `${guardada}\n${resp}`;
    guardada = null;
    return resp;
  };
  const r = await lerMotor(elm);
  assert.deepEqual([r.ok, r.carro, r.falhas.length], [true, null, 2]);
  assert.deepEqual(rastros(chassi, JSON.stringify([r, elm.log])), []);
});

test('marca, ano, modelo provável e número da central, no CAN e na linha K', async () => {
  const quem = async (nome) => {
    const { r } = await ler(CARROS[nome]);
    return [r.carro, r.central];
  };
  assert.deepEqual(await quem('falhando'), [{ marca: 'Chevrolet', ano: 2013, modelo: null }, 'SIMULADA-01 0303']);
  assert.deepEqual(await quem('antigo'), [{ marca: 'Fiat', ano: 2008, modelo: null }, 'SIMULADA-02']);
  assert.deepEqual(await quem('muitas'), [{ marca: null, ano: 2017, modelo: null }, null]); // fabricante fora da lista: sem palpite
  assert.deepEqual(await quem('imotion'), [{ marca: 'Volkswagen', ano: 2015, modelo: 'Voyage' }, 'SIMULADA-06 0112']);
});

test('calou ou veio cortado: a ficha fica AUSENTE, e a leitura continua', async () => {
  const calado = await ler(CARROS.limpo);
  assert.deepEqual([calado.r.ok, calado.r.carro, calado.r.central, resposta(calado.elm, '0902')], [true, null, null, 'NO DATA']);
  const cortado = (await ler({ ...CARROS.falhando, corta: ['0902', '0904'] })).r;
  assert.deepEqual([cortado.ok, cortado.carro, cortado.central, veredito(cortado)], [true, null, null, 'falha']);
});

test('a ligação caiu na ficha: o erro sobe para a tela, porque ainda não há leitura', async () => {
  for (const cmd of ['0904', '0902']) await assert.rejects(ler(CARROS.falhando, { quebraEm: cmd }), /device has been lost/, cmd);
});

test('linha K: faltou um pedaço, o número não vale', () => {
  const pedacos = [1, 2, 3, 4].map((n) => [0x49, 0x04, n, 0x41, 0x42, 0x43, 0x30 + n]);
  assert.equal(numeroDaCentral(letrasDoModo9(pedacos, 0x04, false)), 'ABC1ABC2ABC3ABC4');
  assert.equal(numeroDaCentral(letrasDoModo9([...pedacos].reverse(), 0x04, false)), 'ABC1ABC2ABC3ABC4');
  assert.equal(numeroDaCentral(letrasDoModo9(pedacos.slice(0, 3), 0x04, false)), null);
  assert.equal(numeroDaCentral(letrasDoModo9([pedacos[0], pedacos[1], pedacos[3], [0x49, 0x04, 5, 0x41]], 0x04, false)), null);
  assert.deepEqual(letrasDoModo9(undefined, 0x02, true), []);
});

test('central com dois números: saem os dois, separados', () => {
  const letras = (s) => [...s.padEnd(16, '\0')].map((c) => c.charCodeAt(0));
  assert.equal(numeroDaCentral([...letras('30C14000'), ...letras('A4701000')]), '30C14000 + A4701000');
});

// Carros de verdade, de editais públicos da PRF em Rondônia (2025) e do Detran-BA (2026). Só o código do fabricante, a letra do ano, a marca e o modelo.
const DE_EDITAL = `
9BW F Volkswagen 2015 Voyage City      9BW P Volkswagen 2023 Gol          9BW 1 Volkswagen 2001 Gol 16V       WV1 B Volkswagen 2011 Amarok
9BD 5 Fiat 2005 Palio ELX              9BD K Fiat 2019 Strada             8AP C Fiat 2012 Siena EL            9BD Y Fiat 2000 Palio EX
9BG L Chevrolet 2020 Onix Joy          9BG 3 Chevrolet 2003 S10           8AG G Chevrolet 2016 Classic        9BG N Chevrolet 2022 Spin
9BF E Ford 2014 Fiesta                 9BF 9 Ford 2009 EcoSport           8AF 5 Ford 2005 Ranger              8AF L Ford 2020 Ranger
93Y A Renault 2010 Logan               93Y B Renault 2011 Sandero         9BR F Toyota 2015 Corolla           8AJ 8 Toyota 2008 Hilux
93H 7 Honda 2007 Fit                   93H G Honda 2016 HR-V              8C3 D Honda 2013 City               3CZ 8 Honda 2008 CR-V
9BH J Hyundai 2018 HB20                936 8 Peugeot 2008 206 SW          8AD B Peugeot 2011 207              8BC B Citroën 2011 C4
93X F Mitsubishi 2015 ASX              JMY 5 Mitsubishi 2005 Pajero       988 H Jeep 2017 Compass             LVV F Chery 2015 Celer
KNA 9 Kia 2009 Picanto                 SAL E Land_Rover 2014 Evoque`;

test('marca e ano-modelo batem com carros de verdade', () => {
  const carros = DE_EDITAL.trim().split(/\n|\s{3,}/).map((l) => l.trim().split(' '));
  assert.equal(carros.length, 34);
  for (const [codigo, letra, marca, ano, ...modelo] of carros) {
    const lido = marcaEAno(`${codigo}TESTEX${letra}X123456`, 2026);
    assert.ok(lido.marca.startsWith(marca.replace('_', ' ')), `${modelo.join(' ')}: ${lido.marca}`);
    assert.equal(lido.ano, Number(ano), modelo.join(' '));
  }
});

test('a letra do ano se repete a cada 30 anos: vale o mais novo que já pode existir', () => {
  const ano = (letra, esteAno) => marcaEAno(`9BWTESTEX${letra}X123456`, esteAno).ano;
  assert.deepEqual([ano('V', 2026), ano('W', 2026), ano('W', 2027)], [2027, 1998, 2028]); // o ano-modelo seguinte já se vende
  assert.deepEqual([ano('9', 2026), ano('A', 2026), ano('T', 2026)], [2009, 2010, 2026]);
});

test('o que não é chassi não vira carro', () => {
  for (const lixo of [null, '', '9BWTESTEXFX12345', '9BWTESTEXFX1234567', 'XXXXXXXXXXXXXXXXX', '00000000000000000', '9BWTESTEOFX123456', '9BWTESTEXFX12345Z']) {
    assert.equal(marcaEAno(lixo, 2026), null, String(lixo));
  }
  assert.deepEqual(marcaEAno('9BWTESTEX0X123456', 2026), { marca: 'Volkswagen', ano: null }); // 10º fora da tabela
});

test('tabela de fabricantes: códigos de 3 caracteres, nenhum em duas marcas', () => {
  const codigos = Object.values(FABRICANTES).flatMap((c) => c.split(' '));
  for (const c of codigos) assert.match(c, /^[A-HJ-NPR-Z\d]{3}$/);
  assert.equal(new Set(codigos).size, codigos.length);
});
