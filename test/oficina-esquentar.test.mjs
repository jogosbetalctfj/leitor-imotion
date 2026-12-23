// Leitor da oficina: esperar o motor esquentar e ler sozinho. O que estes testes protegem:
// só leitura; não lê cedo demais nem espera para sempre; e a espera não entra nos dados brutos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TempoEsgotado } from '../src/elm.js';
import { exigirSomenteLeitura } from '../src/somente-leitura.js';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { esperarEsquentar, faltam, horaDeLer } from '../oficina/esquentar.js';
import { lerMotor } from '../oficina/leitura-oficina.js';
import { ELMOficina } from '../oficina/trava.js';

// Uma medida a cada 5 s: [água, malha fechada?, motor ligado?]
const medidas = (...lista) => lista.map(([agua, fechada = false, ligado = true], i) => ({ s: i * 5, agua, fechada, ligado }));
const repetir = (n, m) => Array.from({ length: n }, () => m);
// de um grau ao outro, em n medidas
const subindo = (de, ate, n, fechada = false) => Array.from({ length: n }, (_, i) => [Math.round(de + ((ate - de) * i) / (n - 1)), fechada]);

test('espera enquanto está frio, e lê com três medidas seguidas no ponto', () => {
  assert.equal(horaDeLer([]), null);
  assert.equal(horaDeLer(medidas(...subindo(46, 79, 60, true))), null); // sonda em uso, mas ainda morno
  assert.equal(horaDeLer(medidas([82, true], [82, true])), null);
  assert.equal(horaDeLer(medidas([82, true], [82, false], [82, true], [83, true])), null); // o engano no meio recomeça a conta
  assert.equal(horaDeLer(medidas([82, true], [82, true], [83, true])), 'quente');
});

test('quente há 2 minutos sem a central usar a sonda: lê assim mesmo, porque isso já é o achado', () => {
  assert.equal(horaDeLer(medidas(...repetir(24, [90, false]))), null); // 1 min 55 s
  assert.equal(horaDeLer(medidas(...repetir(25, [90, false]))), 'malha aberta');
});

test('parou de subir antes dos 80 °C: não espera para sempre', () => {
  const ate66 = subindo(46, 66, 60);
  assert.equal(horaDeLer(medidas(...ate66, ...repetir(30, [66]))), null); // parado há 2 min e meio
  assert.equal(horaDeLer(medidas(...ate66, ...repetir(80, [66]))), 'parou de subir');
  assert.equal(horaDeLer(medidas(...repetir(73, [-40]))), 'parou de subir'); // sensor travado
});

test('motor desligado: espera ligar, e a conta recomeça', () => {
  assert.equal(horaDeLer(medidas(...repetir(200, [46, false, false]))), null);
  assert.equal(horaDeLer(medidas(...repetir(80, [46, false, false]), [46], [47])), null);
  assert.equal(horaDeLer(medidas([90, true], [90, true], [90, true, false], [90, true], [90, true])), null);
});

test('carro que não informa a temperatura: vale a malha, e sem ela o tempo', () => {
  assert.equal(horaDeLer(medidas(...repetir(3, [undefined, true]))), 'quente');
  assert.equal(horaDeLer(medidas(...repetir(72, [undefined]))), null);
  assert.equal(horaDeLer(medidas(...repetir(73, [undefined]))), 'parou de subir');
});

test('30 minutos é o limite, até com o motor desligado', () => {
  assert.equal(horaDeLer(medidas(...repetir(360, [46, false, false]))), null);
  assert.equal(horaDeLer(medidas(...repetir(361, [46, false, false]))), 'limite');
});

test('quanto falta: sai da subida medida, e só quando já dá para fazer a conta', () => {
  assert.equal(faltam([]), null);
  assert.equal(faltam(medidas([46], [47], [48], [49])), null);
  assert.equal(faltam(medidas(...subindo(46, 56, 61))), 12); // 10 °C em 5 min: faltam 24 °C
  assert.equal(faltam(medidas(...repetir(60, [46, false, false]), ...subindo(46, 56, 61))), 12); // o tempo desligado não conta
  assert.equal(faltam(medidas(...subindo(60, 81, 20))), null); // já chegou
});

// Relógio de mentira: a pausa anda o tempo sem esperar.
function esperar(carro, { aPartirDe, motivo, ...op } = {}) {
  const elm = new ELMOficina(new CarroOficina(carro, { atraso: 0 }));
  const enviados = [];
  const enviar = elm.enviar.bind(elm);
  elm.enviar = (cmd, o) => (enviados.push(cmd), enviar(cmd, o));
  const corte = new AbortController();
  let t = 0;
  const vistas = [];
  const fim = esperarEsquentar(elm, {
    relogio: () => t, pausa: async (ms) => { t += ms; }, sinal: corte.signal,
    aoMedir: (m) => { vistas.push(m.at(-1)); if (vistas.length === aPartirDe) corte.abort(motivo); }, ...op,
  });
  return { fim, elm, enviados, vistas };
}

test('carro simulado frio: espera, só com pedidos de leitura, e a leitura seguinte sai quente', async () => {
  const { fim, elm, enviados, vistas } = esperar(CARROS.frio);
  assert.deepEqual(await fim, { motivo: 'quente', de: 46, ate: 90, min: 1 });
  assert.deepEqual(vistas[0], { s: 0, ligado: true, agua: 46, fechada: false });
  for (const cmd of enviados) {
    assert.match(cmd, /^(AT|0100$|010C$|0105$|0103$)/, cmd);
    assert.doesNotThrow(() => exigirSomenteLeitura(cmd, 'obd'), cmd);
  }
  assert.equal(elm.log.length, 0); // as perguntas da espera não vão para os dados brutos
  const r = await lerMotor(elm);
  assert.equal(r.malha, 'fechada, a sonda corrige a mistura');
  assert.ok(elm.log.length > 20);
});

test('"Ler agora" e "Parar": a espera termina logo e diz o motivo', async () => {
  assert.deepEqual(await esperar(CARROS.frio, { aPartirDe: 3, motivo: 'a pedido' }).fim, { motivo: 'a pedido', de: 46, ate: 54, min: 0 });
  assert.equal((await esperar(CARROS.frio, { aPartirDe: 1, motivo: 'parar' }).fim).motivo, 'parar');
  // no meio da pausa de verdade: não fica preso os 60 s
  const corte = new AbortController();
  setTimeout(() => corte.abort('parar'), 20);
  const elm = new ELMOficina(new CarroOficina(CARROS.frio, { atraso: 0 }));
  assert.equal((await esperarEsquentar(elm, { intervalo: 60000, sinal: corte.signal })).motivo, 'parar');
});

test('a temperatura é a do motor, não a do câmbio que também responde', async () => {
  const { vistas, fim } = esperar({ ...CARROS.cambio, modulos: [{ ...CARROS.cambio.modulos[1], pids: { 0x05: [60 + 40] } }, { ...CARROS.limpo.modulos[0], pids: { 0x05: [30 + 40], 0x0c: [0x0f, 0x00], 0x03: [2, 0] } }] }, { aPartirDe: 1, motivo: 'parar' });
  await fim;
  assert.deepEqual(vistas[0], { s: 0, ligado: true, agua: 30, fechada: true });
});

test('linha K e motor desligado também são entendidos', async () => {
  const antigo = esperar(CARROS.antigo, { aPartirDe: 1, motivo: 'parar' });
  await antigo.fim;
  assert.deepEqual(antigo.vistas[0], { s: 0, ligado: true, agua: 90, fechada: false });
  const limpo = esperar(CARROS.limpo, { aPartirDe: 1, motivo: 'parar' });
  await limpo.fim;
  assert.equal(limpo.vistas[0].ligado, false);
});

test('o carro esqueceu a conversa (partida, ignição desligada): chama de novo e continua', async () => {
  const elm = new ELMOficina(new CarroOficina(CARROS.frio, { atraso: 0 }));
  const enviar = elm.enviar.bind(elm);
  let perguntas = 0;
  let esqueceu = false;
  elm.enviar = async (cmd, op) => {
    if (cmd === '010C' && ++perguntas === 3) esqueceu = true;
    if (cmd === '0100') esqueceu = false;
    return esqueceu ? 'NO DATA' : enviar(cmd, op);
  };
  const vistas = [];
  const { motivo } = await esperarEsquentar(elm, { pausa: async () => {}, aoMedir: (m) => vistas.push(m.at(-1).ligado) });
  assert.equal(motivo, 'quente');
  assert.deepEqual(vistas.slice(0, 5), [true, true, false, true, true]);
});

test('sem adaptador, sem carro e ligação perdida: a tela recebe o mesmo que na leitura', async () => {
  const calado = { log: [], enviar: async (cmd) => { throw new TempoEsgotado(cmd, 1); } };
  assert.equal((await esperarEsquentar(calado)).etapa, 'adaptador-mudo');
  assert.equal((await esperar(CARROS.mudo).fim).etapa, 'carro-mudo');
  await assert.rejects(esperar({ ...CARROS.caiu, caiDepoisDe: 15 }).fim, /device has been lost/);
});
