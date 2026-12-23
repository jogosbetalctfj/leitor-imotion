// Leitor da oficina: a leitura do motor. O que estes testes protegem:
// só leitura; "não veio" nunca vira "não tem falha"; carro antigo de linha K também é lido. O chassi está em oficina-chassi.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TempoEsgotado } from '../src/elm.js';
import { exigirSomenteLeitura } from '../src/somente-leitura.js';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { podeTerIMotion } from '../oficina/cambio-vw.js';
import { diagnosticar } from '../oficina/diagnostico.js';
import { veredito } from '../oficina/exames.js';
import { PASSOS, lerMotor, relerCambio } from '../oficina/leitura-oficina.js';
import { lerEscapamento, lerQueima, lerSensor, lerSonda, lerTestes, lerViagens, nomeDaSonda } from '../oficina/sensores.js';
import { ausentes, foraDoAlcance, outroModulo } from '../oficina/texto.js';
import { dosModulos, ELMOficina } from '../oficina/trava.js';

const lidos = new Map(); // cada carro da lista é lido uma vez só: a busca dos outros módulos são centenas de comandos
function ler(carro) {
  if (!Object.values(CARROS).includes(carro)) return lerDeNovo(carro);
  return lidos.get(carro) ?? lidos.set(carro, lerDeNovo(carro)).get(carro);
}
async function lerDeNovo(carro) {
  const elm = new ELMOficina(new CarroOficina(carro, { atraso: 0 }));
  await elm.t.abrir();
  const passos = [];
  return { r: await lerMotor(elm, { aoPasso: (p) => passos.push(p) }), elm, passos };
}
const enviados = (elm) => elm.t.escritas.map((x) => x.replace(/\s/g, '')); // o que saiu do celular de verdade: o registro resume a busca dos outros módulos
const resumo = (r) => r.falhas.map((f) => `${f.codigo} ${f.tipos.join('+')}`);
// Um carro CAN de um módulo só, mudando o que interessa ao teste.
const carro = (motor) => ({ proto: '6', tensao: 12.5, modulos: [{ ...CARROS.limpo.modulos[0], ...motor }] });

const ESPERADO = {
  falhando: 'falha', limpo: 'limpa', apagado: 'falha', antigo: 'falha', cambio: 'falha', muitas: 'falha', cortado: 'incompleta', imotion: 'falha', dualogic: 'falha', diesel: 'falha', hibrido: 'limpa', fervendo: 'falha',
  jeep: 'falha', mqb: 'falha', hyundai: 'falha', semAbs: 'falha', linhaK: 'falha',
};

test('nunca apaga, nunca ajusta, e todo pedido passa pela trava', async () => {
  // Leituras do OBD, a ficha e os testes por cilindro. Nos outros módulos: está aí? quem é? que falhas guarda? O chassi (22F190) não se pede a nenhum.
  const DO_MOTOR = /^(AT|01|02|03$|06A[0-9A-F]$|07$|0A$|090[248B]$)/;
  const DOS_MODULOS = /^(3E|3E00|22F197|22F187|19020D|19010D|1800FF00|1802FF00|13)$/;
  const DO_CAMBIO = /^(1A9B|1089|18020000|18000000|170000|17FF00|21[0-9A-F]{2}|22F1[0-9A-F]{2}|1902[0-9A-F]{2}|3E80)$/; // só nos Volkswagen
  await Promise.all(Object.keys(ESPERADO).map(async (nome) => {
    const { elm, r } = await ler(CARROS[nome]);
    for (const cmd of new Set(enviados(elm))) {
      if (dosModulos(cmd)) continue; // os quatro comandos do adaptador que só esta página usa: ver oficina-modulos.test.mjs
      const ctx = DO_MOTOR.test(cmd) ? 'obd' : /^(22|19)/.test(cmd) || cmd === '3E00' ? 'uds' : 'kwp';
      if (ctx !== 'obd' && !DOS_MODULOS.test(cmd)) {
        assert.match(cmd, DO_CAMBIO, `${nome}: ${cmd}`);
        assert.equal(r.carro.marca, 'Volkswagen', `${nome}: ${cmd}`);
      }
      assert.doesNotThrow(() => exigirSomenteLeitura(cmd, ctx), `${nome}: ${cmd}`);
    }
    assert.ok(!elm.log.some((e) => e.dir === 'x'), `${nome}: nada foi barrado`);
  }));
});

test('cada carro simulado dá o resultado esperado', async () => {
  await Promise.all(Object.entries(ESPERADO).map(async ([nome, v]) => assert.equal(veredito((await ler(CARROS[nome])).r), v, nome)));
});

test('tomada de 24 V: para antes de perguntar qualquer coisa ao veículo', async () => {
  const { r, elm } = await ler(CARROS.caminhao);
  assert.deepEqual([r.ok, r.etapa, r.adaptador.tensao], [false, 'voltagem', 27.2]);
  assert.deepEqual(enviados(elm).filter((c) => !c.startsWith('AT')), []);
  assert.ok(!enviados(elm).some((c) => /^AT(SP|TP|SI|FI|DP)/.test(c)), 'nem escolhe a rede do veículo');
  // carga descontrolada num carro de 12 V não é caminhão: 17 V lê e avisa
  assert.equal((await ler({ ...CARROS.limpo, tensao: 17 })).r.ok, true);
});

test('a ficha vem primeiro, e é ela que escolhe as leituras seguintes', async () => {
  const passos = async (nome) => [...new Set((await ler(CARROS[nome])).passos.map((p) => p.id))];
  const sempre = ['adaptador', 'carro', 'ficha', 'falhas', 'retrato', 'sensores'];
  assert.deepEqual(await passos('antigo'), sempre); // linha K, Fiat: sem testes por cilindro, sem câmbio e sem caminho até os outros módulos
  assert.deepEqual(await passos('falhando'), [...sempre, 'testes', 'outros']); // rede CAN
  assert.deepEqual(await passos('imotion'), [...sempre, 'cambio', 'outros']); // Voyage na linha K
  const { passos: cheio } = await ler(CARROS.cambio);
  assert.deepEqual([...new Set(cheio.map((p) => `${p.i + 1} de ${p.de}`))].slice(-3), ['7 de 9', '8 de 9', '9 de 9']);
  for (const p of cheio) assert.equal(p.texto, PASSOS[p.id]);
  // enquanto procura, a tela vai sabendo quem já respondeu
  const { passos: jeep } = await ler(CARROS.jeep);
  assert.deepEqual(jeep.filter((p) => p.id === 'outros').map((p) => p.achados.length), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(jeep.at(-1).achados.slice(0, 3), ['ABS', 'airbag', 'painel']);
});

test('câmbio I-Motion: lê junto com o motor, sem perguntar nada', async () => {
  const { r } = await ler(CARROS.imotion);
  assert.equal(r.cambio.estado, 'lido');
  assert.deepEqual(r.cambio.falhas.map((f) => f.codigo), ['P060A', 'P0810', 'P175D']);
  assert.ok(r.cambio.valores.some((v) => v.id === 'pressao' && v.un === 'bar'));
  assert.equal((await ler(CARROS.falhando)).r.cambio, null); // Chevrolet: não procura
});

test('câmbio I-Motion: só procura até o último ano-modelo de cada um', () => {
  const pode = (modelo, ano, marca = 'Volkswagen') => podeTerIMotion({ marca, modelo, ano });
  assert.deepEqual([['Gol', 2018], ['Voyage', 2018], ['Fox ou CrossFox', 2019], ['up!', 2019], ['Polo (até 2014)', 2014], ['Gol', null], [null, 2016], [null, null]].map((x) => pode(...x)), Array(8).fill(true));
  assert.deepEqual([['Gol', 2019], ['Voyage', 2019], ['up!', 2020], ['Polo', 2018], ['Golf', 2015], ['Gol', 2008], [null, 2021], ['Virtus', 2019]].map((x) => pode(...x)), Array(8).fill(false));
  assert.equal(pode('Gol', 2015, 'Fiat'), false);
});

// Volkswagen importado, de modelo que a tabela não conhece, com um câmbio que fala UDS.
const comCambioUDS = (itens, falhas) => ({ ...carro({ chassi: '3VWTESTEXGX123456' }), outros: [{ pede: '7E1', responde: '7E9', itens, falhas }] });

test('outro câmbio que responde não vira I-Motion, e "ainda não testei" não vira falha', async () => {
  const { r } = await ler(comCambioUDS({ F187: '0AM300058H', F197: 'GSG DQ200-MQB' }, [['P17BF', 0x00, 0x09], ['P0741', 0x00, 0x50], ['P0730', 0x00, 0x08]]));
  assert.deepEqual([r.carro.marca, r.carro.modelo, r.cambio.estado, r.cambio.sistema], ['Volkswagen', null, 'lido', null]);
  assert.deepEqual(r.cambio.falhas.map((f) => [f.codigo, f.situacao]), [['P17BF', 'presente agora'], ['P0741', 'sem falha'], ['P0730', 'guardada']]);
  const d = diagnosticar(r, { queixas: [] });
  assert.deepEqual(d.alertas.map((a) => a.id), ['P17BF', 'P0730']);
  assert.ok(!/Motion|óleo do robô/.test(JSON.stringify(d)));
  assert.ok(d.problemas.every((x) => x.causa.soSistema)); // sem causa inventada
  assert.equal((await ler(comCambioUDS({ F197: 'ASG SQ100' }, []))).r.cambio.sistema, 'sq100');
});

test('a ligação caiu na parte do câmbio: a leitura do motor continua valendo', async () => {
  const elm = new ELMOficina(new CarroOficina(CARROS.imotion, { atraso: 0 }));
  await elm.t.abrir();
  const escrever = elm.t.escrever.bind(elm.t);
  elm.t.escrever = async (x) => {
    if (x.startsWith('ATIIA')) throw new Error('The device has been lost.');
    return escrever(x);
  };
  const r = await lerMotor(elm);
  assert.deepEqual([r.ok, r.cambio.estado, r.cambio.falhas], [true, 'caiu', null]);
  assert.ok(r.sensores.length > 5);
});

test('câmbio de novo: só ele, sem repetir o motor, e o que der errado vira estado, nunca erro na tela', async () => {
  const { r } = await ler(CARROS.imotion);
  const abrir = async (carro, opcoes) => {
    const elm = new ELMOficina(new CarroOficina(carro, { atraso: 0, ...opcoes }));
    await elm.t.abrir();
    const passos = [];
    return { cambio: await relerCambio(elm, r, { aoPasso: (p) => passos.push(p.id) }), passos, elm };
  };
  const { cambio, passos, elm } = await abrir(CARROS.imotion);
  assert.deepEqual(cambio, r.cambio);
  assert.deepEqual(passos, ['adaptador', 'cambio']);
  assert.ok(!enviados(elm).some((c) => /^0[1-9]/.test(c)), 'não pergunta nada ao motor');
  assert.equal((await abrir({ ...CARROS.imotion, cambioK: null })).cambio.estado, 'não respondeu');
  assert.equal((await abrir({ ...CARROS.imotion, caiDepoisDe: 12 })).cambio.estado, 'caiu');
  const mudo = await (async () => {
    const e = new ELMOficina(new CarroOficina(CARROS.adaptador, { atraso: 0 }));
    await e.t.abrir();
    e.enviar = async () => { throw new TempoEsgotado('mudo'); };
    return relerCambio(e, r);
  })();
  assert.equal(mudo.estado, 'sem adaptador');
});

test('falhas de queima por cilindro e viagens: o que o carro mede sozinho', async () => {
  const { r } = await ler(CARROS.falhando);
  assert.deepEqual(r.queima, [{ cilindro: 1, media: 0, ultimo: 0 }, { cilindro: 2, media: 0, ultimo: 1 }, { cilindro: 3, media: 41, ultimo: 112 }, { cilindro: 4, media: 0, ultimo: 0 }]);
  assert.deepEqual(r.viagens, { longas: 412, partidas: 980, parte: 0.42 });
  const { r: diesel, elm } = await ler(CARROS.diesel);
  assert.deepEqual([diesel.queima, diesel.viagens.longas], [null, 38]); // diesel não tem vela: não pergunta por cilindro
  assert.ok(enviados(elm).includes('090B') && !enviados(elm).includes('0908'));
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
  assert.ok(de(r.sensores, 0x0c) >= 850 && de(r.sensores, 0x0c) <= 1030); // a marcha lenta deste carro oscila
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
  const calado = { log: [], enviar: async (cmd) => { throw new TempoEsgotado(cmd, 1); } };
  assert.equal((await lerMotor(calado)).etapa, 'adaptador-mudo');
});

// Um adaptador que perde a resposta de certos pedidos.
function comPerdas(elm, perde) {
  return { log: elm.log, enviar: async (cmd, op) => { if (perde(cmd)) throw new TempoEsgotado(cmd, 1); return elm.enviar(cmd, op); } };
}
test('um silêncio isolado vira AUSENTE; dois seguidos derrubam a leitura', async () => {
  const novo = () => new ELMOficina(new CarroOficina(CARROS.falhando, { atraso: 0 }));
  const cheia = await lerMotor(novo());
  const r = await lerMotor(comPerdas(novo(), (cmd) => cmd === '0111'));
  assert.equal(r.ok, true);
  assert.equal(r.sensores.length, cheia.sensores.length - 1);
  assert.ok(!r.sensores.some((s) => s.pid === 0x11));
  let calou = false;
  await assert.rejects(lerMotor(comPerdas(novo(), (cmd) => (calou ||= cmd === '0111'))), TempoEsgotado);
});

test('ligação perdida no meio: o erro sobe para a tela, sem resultado pela metade', async () => {
  const elm = new ELMOficina(new CarroOficina(CARROS.caiu, { atraso: 0 }));
  await assert.rejects(lerMotor(elm), /device has been lost/);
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

test('sonda larga vira lambda, e o escapamento do diesel só traz os sensores que existem', () => {
  assert.deepEqual(lerSonda(0x24, [0x80, 0x00, 0x40, 0x00]), { pid: 0x24, nome: 'sonda 1 (antes do catalisador), em lambda', un: '', valor: 1, casas: 2 });
  assert.equal(lerSonda(0x14, [0x5a]).valor, 0.45);
  const gases = lerEscapamento(0x78, [0x03, 0x09, 0x60, 0x08, 0x02, 0, 0, 0, 0]);
  assert.deepEqual(gases.map((g) => [g.nome, g.valor]), [['temperatura do escapamento 1', 200], ['temperatura do escapamento 2', 165]]);
  assert.deepEqual(lerEscapamento(0x78, [0x03, 0x09]), []);
});

test('resposta de cilindro ou de viagem que veio cortada não vale', () => {
  const boa = [0x46, 0xa4, 0x0b, 0x24, 0, 41, 0, 0, 0xff, 0xff, 0xa4, 0x0c, 0x24, 0, 112, 0, 0, 0xff, 0xff];
  assert.deepEqual(lerQueima(boa), { cilindro: 3, media: 41, ultimo: 112 });
  assert.equal(lerQueima(boa.slice(0, -1)), null);
  assert.equal(lerQueima(Object.assign([...boa], { incompleta: true })), null);
  assert.deepEqual(lerViagens([0x49, 0x08, 0x10, 1, 156, 3, 212]), { longas: 412, partidas: 980 });
  assert.equal(lerViagens([0x49, 0x08, 0x10, 1]), null);
});
