// Leitor da oficina: a leitura do motor. O que estes testes protegem:
// só leitura e sem chassi; "não veio" nunca vira "não tem falha"; carro antigo de linha K também é lido.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM, TempoEsgotado } from '../src/elm.js';
import { exigirSomenteLeitura } from '../src/somente-leitura.js';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { lerMotor, lerSensor, lerTestes, nomeDaSonda, veredito } from '../oficina/leitura-oficina.js';
import { ausentes, foraDoAlcance, outroModulo } from '../oficina/texto.js';

async function ler(carro) {
  const elm = new ELM(new CarroOficina(carro, { atraso: 0 }));
  await elm.t.abrir();
  return { r: await lerMotor(elm), elm };
}
const enviados = (elm) => elm.log.filter((e) => e.dir === '>').map((e) => e.texto);
const resumo = (r) => r.falhas.map((f) => `${f.codigo} ${f.tipos.join('+')}`);
// Um carro CAN de um módulo só, mudando o que interessa ao teste.
const carro = (motor) => ({ proto: '6', tensao: 12.5, modulos: [{ ...CARROS.limpo.modulos[0], ...motor }] });

const QUE_LEEM = ['falhando', 'limpo', 'apagado', 'antigo', 'cambio', 'muitas', 'cortado'];

test('nunca pede o chassi, nunca apaga, e todo pedido passa pela trava', async () => {
  for (const nome of QUE_LEEM) {
    const { elm } = await ler(CARROS[nome]);
    for (const cmd of enviados(elm)) {
      assert.match(cmd, /^(AT|01|02|03$|07$|0A$)/, `${nome}: ${cmd}`); // sem 09 (chassi) e sem 04 (apagar)
      assert.doesNotThrow(() => exigirSomenteLeitura(cmd, 'obd'), `${nome}: ${cmd}`);
    }
    assert.ok(!elm.log.some((e) => e.dir === 'x'), `${nome}: nada foi barrado`);
  }
});

test('cada carro simulado dá o resultado esperado', async () => {
  const esperado = { falhando: 'falha', limpo: 'limpa', apagado: 'falha', antigo: 'falha', cambio: 'falha', muitas: 'falha', cortado: 'incompleta' };
  for (const nome of QUE_LEEM) assert.equal(veredito((await ler(CARROS[nome])).r), esperado[nome], nome);
});

test('falhas confirmadas e pendentes, retrato, sensores e testes internos', async () => {
  const { r } = await ler(CARROS.falhando);
  assert.deepEqual(resumo(r), ['P0303 confirmada', 'P0171 pendente']);
  assert.deepEqual(r.listas, { confirmada: 'lida', pendente: 'lida', permanente: 'não suportado' });
  assert.equal(r.luz, true);
  assert.equal(r.contagem, 1);
  assert.equal(r.motorLigado, true);
  assert.equal(r.retrato.codigo, 'P0303');
  const de = (lista, pid) => lista.find((s) => s.pid === pid)?.valor;
  assert.equal(de(r.retrato.valores, 0x07), 14.8);
  assert.equal(de(r.sensores, 0x0c), 850);
  assert.equal(de(r.sensores, 0x06), 9.4);
  assert.equal(r.sondas[0].valor, 0.12);
  assert.deepEqual(r.testes.filter((t) => !t.completo).map((t) => t.nome), ['catalisador']);
  assert.equal(r.norma, 'OBDBr-2');
});

test('a mesma falha confirmada e pendente aparece uma vez só, com os dois estados', async () => {
  const { r } = await ler(CARROS.muitas);
  assert.equal(r.falhas.length, 8);
  assert.deepEqual(r.falhas.find((f) => f.codigo === 'P0301').tipos, ['confirmada', 'pendente']);
  assert.deepEqual(r.falhas.find((f) => f.codigo === 'P0300').tipos, ['confirmada', 'permanente']);
});

test('linha K: lê o carro antigo e separa "sem resposta" de "nenhuma falha"', async () => {
  const { r } = await ler(CARROS.antigo);
  assert.deepEqual(resumo(r), ['P0130 confirmada', 'P0443 confirmada']);
  assert.deepEqual(r.listas, { confirmada: 'lida', pendente: 'sem resposta', permanente: 'sem resposta' });
  assert.equal(r.norma, 'OBDBr-1');
  assert.equal(r.malha, 'aberta por falha no sistema');
  assert.equal(ausentes(r).length, 2);
});

test('linha K sem falha: o carro pode calar no pedido 03, vale a contagem zero que ele deu', async () => {
  const base = CARROS.antigo.modulos[0];
  const { r } = await ler({ ...CARROS.antigo, modulos: [{ ...base, luz: false, confirmadas: null, contagem: 0, retrato: null }] });
  assert.equal(r.listas.confirmada, 'lida');
  assert.equal(veredito(r), 'limpa');
});

test('lista cortada não vira lista: nenhum código e veredito incompleto', async () => {
  const { r } = await ler(CARROS.cortado);
  assert.deepEqual(r.falhas, []);
  assert.equal(r.listas.confirmada, 'cortada');
  assert.equal(r.contagem, 4);
  assert.match(ausentes(r)[0], /falhas confirmadas \(a resposta veio incompleta/);
});

test('o carro diz ter 3 falhas e mostra 1: a lista fica marcada como incompleta', async () => {
  const { r } = await ler(carro({ luz: true, confirmadas: ['P0420'], contagem: 3 }));
  assert.deepEqual(resumo(r), ['P0420 confirmada']);
  assert.equal(r.listas.confirmada, 'cortada');
  assert.equal(veredito(r), 'falha');
});

test('sem contagem e sem lista: é incompleta, nunca "nenhuma falha"', async () => {
  const { r } = await ler(carro({ confirmadas: null, pendentes: null, permanentes: null, status: null }));
  assert.equal(r.luz, null);
  assert.equal(r.contagem, null);
  assert.equal(r.listas.confirmada, 'sem resposta');
  assert.equal(veredito(r), 'incompleta');
});

test('só pendente é aviso, não falha confirmada', async () => {
  assert.equal(veredito((await ler(carro({ pendentes: ['P0171'] }))).r), 'pendente');
});

test('falha de outro módulo fica com o nome do módulo, e o câmbio só sai do "não foi lido" em parte', async () => {
  const { r } = await ler(CARROS.cambio);
  assert.equal(r.motor, '7E8');
  assert.deepEqual(r.falhas.map((f) => outroModulo(r, f)), [null, '7E9', '7E9']);
  assert.equal(foraDoAlcance(r)[0], 'detalhes do câmbio');
  assert.equal(foraDoAlcance((await ler(CARROS.limpo)).r)[0], 'câmbio');
});

test('carro mudo e adaptador mudo são coisas diferentes', async () => {
  assert.equal((await ler(CARROS.mudo)).r.etapa, 'carro-mudo');
  const calado = { enviar: async (cmd) => { throw new TempoEsgotado(cmd, 1); } };
  assert.equal((await lerMotor(calado)).etapa, 'adaptador-mudo');
});

// Um adaptador que perde as respostas de certos pedidos (contados a partir de 1).
function comPerdas(elm, perde) {
  let n = 0;
  return { enviar: async (cmd, op) => { if (perde(++n)) throw new TempoEsgotado(cmd, 1); return elm.enviar(cmd, op); } };
}
test('um silêncio isolado vira AUSENTE; dois seguidos derrubam a leitura', async () => {
  const novo = () => new ELM(new CarroOficina(CARROS.falhando, { atraso: 0 }));
  const cheia = await lerMotor(novo());
  const r = await lerMotor(comPerdas(novo(), (n) => n === 26));
  assert.equal(r.ok, true);
  assert.equal(r.retrato.valores.length + r.sensores.length, cheia.retrato.valores.length + cheia.sensores.length - 1);
  await assert.rejects(lerMotor(comPerdas(novo(), (n) => n >= 26)), TempoEsgotado);
});

test('ligação perdida no meio: o erro sobe para a tela, sem resultado pela metade', async () => {
  const elm = new ELM(new CarroOficina(CARROS.caiu, { atraso: 0 }));
  await assert.rejects(lerMotor(elm), /device has been lost/);
  clearTimeout(elm.pendente?.timer);
});

test('contas dos sensores (SAE J1979)', () => {
  const casos = [
    [0x0c, [0x1a, 0xf8], 1726], [0x05, [0x7b], 83], [0x04, [0xff], 100], [0x06, [0x80], 0], [0x07, [0x93], 14.8], [0x07, [0x6d], -14.8],
    [0x10, [0x01, 0x00], 2.6], [0x0e, [0x94], 10], [0x42, [0x37, 0x14], 14.1], [0x44, [0x80, 0x00], 1], [0x31, [0x04, 0xd8], 1240],
    [0x1f, [0x01, 0xa4], 7], [0x3c, [0x11, 0x94], 410], [0x23, [0x02, 0x58], 60],
  ];
  for (const [pid, dados, valor] of casos) assert.equal(lerSensor(pid, dados).valor, valor, `PID ${pid.toString(16)}`);
  assert.equal(lerSensor(0x0c, [0x1a]), null); // faltou um byte: não inventa
  assert.ok(Object.is(lerSensor(0x0e, [0x80]).valor, 0)); // zero sem sinal de menos
});

test('testes internos: motor de faísca e motor diesel usam nomes diferentes', () => {
  const nomes = (s) => lerTestes(s).map((t) => `${t.completo ? '✓' : '○'} ${t.nome}`);
  assert.deepEqual(nomes([0x41, 0x01, 0x00, 0x27, 0x21, 0x20]), ['✓ falha de combustão', '○ sistema de combustível', '✓ componentes elétricos', '✓ catalisador', '○ sonda lambda']);
  assert.deepEqual(nomes([0x41, 0x01, 0x00, 0x0c, 0x40, 0x00]), ['✓ componentes elétricos', '✓ filtro de partículas']);
  assert.equal(lerTestes([0x41, 0x01, 0x00]), null);
});

test('posição das sondas nos dois mapas da norma', () => {
  assert.equal(nomeDaSonda(0), 'sonda 1 (antes do catalisador)');
  assert.equal(nomeDaSonda(1), 'sonda 2 (depois do catalisador)');
  assert.equal(nomeDaSonda(4), 'sonda 1 (antes do catalisador), banco 2');
  assert.equal(nomeDaSonda(2, true), 'sonda 1 (antes do catalisador), banco 2');
});
