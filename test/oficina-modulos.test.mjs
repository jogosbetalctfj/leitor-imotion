// Leitor da oficina: os outros módulos do carro (ABS, airbag, painel, direção…). O que estes testes protegem:
// a busca só lê; módulo calado nunca vira "o carro não tem"; adaptador que finge é descoberto; falha antiga não vira alerta;
// e a causa sai do que o módulo disse, com o nome da peça certo para cada marca.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exigirSomenteLeitura } from '../src/somente-leitura.js';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { diagnosticar } from '../oficina/diagnostico.js';
import { veredito } from '../oficina/exames.js';
import { lerMotor } from '../oficina/leitura-oficina.js';
import { lerOutrosModulos } from '../oficina/modulos.js';
import { FALHAS_CONHECIDAS, falhaDoModulo, noModulo, ondeProcurar, RODAS, rodaDaFalha } from '../oficina/saber/modulos.js';
import { foraDoAlcance, naoLidos, porqueNaoLeu, textoDaLeitura, textoParaODono } from '../oficina/texto.js';
import { AIRBAG_NA_LINHA_K_DESDE, dosModulos, ELMOficina, podeAcordarOAirbag } from '../oficina/trava.js';

const CHASSI = '9BWCTECHXNX123456'; // inventado
const novo = async (carro) => {
  const elm = new ELMOficina(new CarroOficina(carro, { atraso: 0 }));
  await elm.t.abrir();
  return elm;
};
async function ler(carro, op = {}) {
  const elm = await novo(carro);
  const r = await lerMotor(elm, op);
  return { r, elm, enviados: elm.t.escritas.map((x) => x.replace(/\s/g, '')) };
}
const lidos = new Map(); // cada carro simulado é lido uma vez só
const doCarro = (nome) => lidos.get(nome) ?? lidos.set(nome, ler(CARROS[nome])).get(nome);
const nomes = (r) => r.outros.modulos.map((m) => m.nome ?? m.endereco);
const falhasDe = (r, nome) => r.outros.modulos.find((m) => m.nome === nome)?.falhas?.map((f) => [f.codigo, f.situacao, f.acesa]);
const outros = (modulos, mais = {}) => ({ estado: 'lido', motivo: null, calados: [], modulos: modulos.map((m) => ({ nome: null, endereco: '000', caminho: 'rede CAN', identificacao: null, falhas: [], quantas: null, ...m })), ...mais });
const falha = (codigo, { tipo = null, agora = true, acesa = false } = {}) => ({ codigo, tipo, status: null, situacao: agora ? 'presente agora' : 'guardada', acesa });
// Uma leitura com o motor em ordem e só os outros módulos falando.
const leitura = (modulos, { marca = null, mais, ...r } = {}) => ({
  ok: true, versao: 'teste', quando: '2027-01-04T12:30:00Z', carro: marca && { marca, ano: 2015, modelo: null }, combustivel: null, motor: '7E8', modulos: ['7E8'], motorLigado: true, luz: false, contagem: 0, falhas: [], sensores: [], sondas: [], variacao: [],
  listas: { confirmada: 'lida', pendente: 'lida', permanente: 'lida' }, adaptador: { versao: 'ELM327 v1.5', tensao: 14 }, retrato: { estado: 'lida', codigo: null, valores: [] }, testes: null, malha: null, queima: null, viagens: null, cambio: null, segundos: 1,
  outros: outros(modulos, mais), ...r,
});
const causas = (r) => diagnosticar(r).problemas.map((x) => x.causa);

// ---------- a trava ----------
test('a trava da oficina só acrescenta cinco comandos do adaptador, e nenhum que mude o carro', async () => {
  for (const c of ['ATSH6A9', 'ATSH6AD', 'ATSH6B5', 'ATFCSH715', 'AT FC SH 6AD', 'ATFCSD300000', 'ATFCSM0', 'ATFCSM1', 'ATIIA03', 'ATIIA09', 'ATIIA15', 'ATIIA17']) {
    assert.ok(dosModulos(c), c);
    assert.throws(() => exigirSomenteLeitura(c, 'obd'), `o leitor principal continua sem ${c}`);
  }
  const FORA = ['ATSH6A8', 'ATSH280', 'ATFCSH280', 'ATFCSH18DA28', 'ATFCSD30FF00', 'ATFCSD0104', 'ATFCSM2', 'ATFCSH7', 'ATIIA10', 'ATIIA46', 'ATPP0CSV00', 'ATFCSM1\r04', '04', '14FFFFFF', '14FF00', '2E060000', '2F0601', '3103FF00', '3101', '300107', '3B9B', '1101', '1003', '1085', '2701', '2803', '8502', '3400'];
  const elm = await novo(CARROS.mqb);
  for (const c of FORA) {
    assert.ok(!dosModulos(c), c);
    for (const ctx of ['obd', 'uds', 'kwp']) await assert.rejects(async () => elm.enviar(c, { ctx }), `${ctx} ${c}`);
  }
  assert.deepEqual(elm.t.escritas, []); // nada saiu do celular
});

test('caminhão (J1939): os dois pedidos que apagam falha parecem leitura, e a trava barra', async () => {
  for (const c of ['00FECC', '00FED3', '00 FE CC', '00fed3']) {
    assert.ok(!dosModulos(c));
    for (const ctx of ['obd', 'uds', 'kwp', 'cru']) assert.throws(() => exigirSomenteLeitura(c, ctx), `${ctx} ${c}`);
  }
});

// ---------- onde procurar ----------
test('cada marca responde no seu jeito, e a página espera no endereço certo', () => {
  const onde = (marca, numero, nome, i = 0) => {
    const x = ondeProcurar(marca, numero)[i].conhecidos.find((c) => c.nome === nome);
    return `${x.pede} ${x.responde}`;
  };
  assert.equal(onde('Toyota', '6', 'ABS'), '7B0 7B8');
  assert.equal(onde('Hyundai', '6', 'ABS'), '7D1 7D9');
  assert.equal(onde('Ford', '6', 'painel'), '720 728');
  assert.equal(onde('Renault', '6', 'airbag'), '752 772');
  assert.equal(onde('Nissan', '6', 'ABS'), '740 760');
  assert.equal(onde('Volkswagen', '6', 'airbag'), '715 77F');
  assert.equal(onde('Peugeot', '6', 'ABS'), '6AD 68D');
  assert.equal(onde('Citroën', '6', 'airbag'), '744 644');
  assert.equal(onde('Honda', '7', 'airbag'), '53 18DAF153');
  assert.equal(onde('Fiat', '7', 'ABS'), '28 18DAF128');
  assert.equal(onde('Jeep', '6', 'ABS', 1), '747 4C7'); // o importado, em 11 bits
  for (const marca of ['Toyota', 'Volkswagen', 'Fiat', 'Marca que não existe', null]) assert.ok(ondeProcurar(marca, '6').some((b) => b.conhecidos.some((x) => x.pede === '7E1' && x.nome === 'câmbio')), marca);
});

test('Fiat em 11 bits: procura primeiro em 29, onde a marca põe os módulos, e depois nos dele', () => {
  assert.deepEqual(ondeProcurar('Fiat', '6').map((b) => [b.rede, b.bits]), [['7', 29], ['6', 11]]);
  assert.deepEqual(ondeProcurar('Fiat', '9').map((b) => b.rede), ['9']); // rede lenta continua na lenta
  assert.deepEqual(ondeProcurar('Toyota', '8').map((b) => b.rede), ['8']);
});

test('a busca pela faixa nunca chama o motor nem repete quem já está na lista', () => {
  for (const marca of ['Toyota', 'Hyundai', 'Ford', 'Jaguar', 'Volkswagen', 'Renault', 'Nissan', 'Peugeot', 'Honda', 'Fiat', 'Jeep', 'Jeep, Fiat ou Ram', null]) {
    for (const numero of ['6', '7']) {
      for (const { bits, conhecidos, faixa } of ondeProcurar(marca, numero)) {
        const doMotor = bits === 29 ? ['10', 'F1', '33', 'FF'] : ['7E0', '7DF', '7E8'];
        const todos = [...conhecidos, ...faixa];
        assert.equal(new Set(todos.map((x) => x.pede)).size, todos.length, `${marca}: endereço repetido`);
        assert.ok(todos.every((x) => !doMotor.includes(x.pede) && !['7E8', '18DAF110'].includes(x.responde)), `${marca} em ${bits} bits`);
        assert.ok(faixa.every((x) => x.nome === null), 'o que não está na lista não ganha nome');
      }
    }
  }
});

test('marca que a fábrica não deixa certa só ganha nome de módulo se todas usam a mesma lista', () => {
  assert.equal(ondeProcurar('Jeep, Fiat ou Ram', '7')[0].conhecidos.find((x) => x.pede === '28').nome, 'ABS');
  assert.equal(ondeProcurar('Toyota ou Ford', '6')[0].conhecidos.find((x) => x.pede === '7B0').nome, null);
});

// ---------- o nome de cada falha ----------
test('a roda sai do número da marca: a mesma falha não pode mandar olhar a roda errada', () => {
  const casos = {
    Toyota: ['C0205', 'C0200', 'C0215', 'C0210'], Hyundai: ['C1201', 'C1204', 'C1206', 'C1210'], Nissan: ['C1104', 'C1103', 'C1102', 'C1101'], Mitsubishi: ['C100A', 'C1015', 'C1020', 'C102B'],
    Volkswagen: ['00283', '00285', '00290', '00287'], Chevrolet: ['C0035', 'C0040', 'C0045', 'C0050'], Jeep: ['C0031', 'C0034', 'C0037', 'C003A'],
  };
  for (const [marca, codigos] of Object.entries(casos)) {
    codigos.forEach((c, i) => {
      assert.equal(rodaDaFalha(c, marca), RODAS[i], `${marca} ${c}`);
      assert.equal(falhaDoModulo(c, marca).texto, `Sensor do ABS da roda ${RODAS[i]}`);
    });
  }
  // C0040 e C0035: na Chevrolet antiga são rodas; na norma, um é o interruptor do freio e o outro é a roda do lado de lá
  assert.match(falhaDoModulo('C0040', 'Jeep').texto, /Interruptor do pedal/);
  assert.equal(rodaDaFalha('C0035', 'Jeep'), 'dianteira direita');
  assert.equal(rodaDaFalha('C0034', 'Chevrolet'), null);
});

test('código que a lista não tem diz AUSENTE, nunca um palpite', () => {
  for (const [codigo, marca] of [['C1206', 'Ford'], ['01234', 'Volkswagen'], ['B1FFF', null], ['C0040', 'Chevrolet']].slice(0, 3)) assert.equal(falhaDoModulo(codigo, marca).fonte, 'AUSENTE', `${marca} ${codigo}`);
  assert.equal(noModulo('painel'), 'no módulo do painel');
  assert.equal(noModulo('direção'), 'no módulo da direção');
  assert.equal(noModulo('módulo 7B3'), 'no módulo 7B3');
});

// ---------- a busca, carro a carro ----------
test('Jeep em 29 bits: acha os sete, com o que cada um guarda', async () => {
  const { r } = await doCarro('jeep');
  assert.deepEqual([r.outros.estado, r.outros.motivo, r.outros.calados], ['lido', null, []]);
  assert.deepEqual(nomes(r), ['ABS', 'airbag', 'painel', 'direção', 'câmbio', '40', '9D']);
  assert.deepEqual(falhasDe(r, 'ABS'), [['C0034', 'presente agora', true]]);
  assert.deepEqual(falhasDe(r, 'airbag'), [['B0028', 'guardada', false]]);
  assert.equal(r.outros.modulos.at(-1).falhas, null); // respondeu, mas não deu a lista: não é "nenhuma falha"
});

test('Volkswagen novo: o ABS não está na lista, e a busca pela faixa acha pelo nome que ele mesmo diz', async () => {
  const { r, enviados } = await doCarro('mqb');
  const abs = r.outros.modulos.find((m) => m.nome === 'ABS');
  assert.deepEqual([abs.endereco, abs.identificacao], ['713', 'ESC · SIMULADA-03']);
  assert.deepEqual(falhasDe(r, 'ABS'), [['C1077', 'presente agora', false], ['U1121', 'guardada', false]]); // "ainda não testei" (0x50) não é falha
  assert.ok(enviados.includes('ATFCSH713') && enviados.includes('ATFCSM1')); // a resposta longa só vem inteira com a passagem no endereço dele
  assert.ok(!enviados.includes('22F190'), 'não pede o chassi a ninguém');
});

test('Hyundai fala o jeito antigo, e o Gol na linha K também: as falhas saem com o número da marca', async () => {
  const { r: hyundai } = await doCarro('hyundai');
  assert.deepEqual(falhasDe(hyundai, 'ABS'), [['C1206', 'presente agora', true], ['C1102', 'guardada', false]]);
  const { r: gol } = await doCarro('linhaK');
  assert.deepEqual(gol.outros.modulos.map((m) => [m.nome, m.caminho, m.falhas?.map((f) => f.codigo) ?? null, Boolean(m.antigo)]), [['ABS', 'linha K', ['00285', '00532'], false], ['airbag', 'linha K', [], false], ['painel', 'linha K', null, true]]);
  assert.deepEqual(gol.outros.calados, ['central elétrica']);
});

// Aviso da Ross-Tech ('ross-airbag'): em Volkswagen de 2000 e 2001, conversar com o airbag por um adaptador simples já o deixou com a luz acesa para sempre.
test('Volkswagen antigo: a página não acorda o airbag pela linha K, e diz por quê', async () => {
  const doAno = (letra) => ({ ...CARROS.linhaK, modulos: [{ ...CARROS.linhaK.modulos[0], chassi: `9BWAAT5UX${letra}X123456` }] });
  for (const [letra, ano, pergunta] of [['Y', 2000, false], ['1', 2001, false], ['5', 2005, false], ['6', 2006, true], ['C', 2012, true]]) {
    const { r, enviados } = await ler(doAno(letra));
    assert.equal(r.carro.ano, ano);
    assert.equal(enviados.includes('ATIIA15'), pergunta, `${ano}`);
    assert.ok(enviados.includes('ATIIA03') && enviados.includes('ATIIA17'), 'o ABS e o painel continuam');
    assert.deepEqual(r.outros.poupados, pergunta ? [] : ['airbag']);
    assert.ok(!r.outros.calados.includes('airbag'), 'quem não foi perguntado não está calado');
    const texto = naoLidos(r);
    if (pergunta) assert.doesNotMatch(texto, /de propósito/);
    else assert.match(texto, /airbag \(não perguntei de propósito: em Volkswagen antigo só a pergunta já pode deixar a luz do airbag acesa para sempre/);
  }
});

test('a trava também segura o airbag, mesmo que alguém esqueça de conferir o ano', async () => {
  const elm = await novo(CARROS.linhaK);
  for (const ano of [null, undefined, NaN, '2012', 1999, AIRBAG_NA_LINHA_K_DESDE - 1]) {
    elm.anoDoCarro = ano;
    assert.ok(!podeAcordarOAirbag(ano), String(ano));
    for (const c of ['ATIIA15', 'at iia 15']) await assert.rejects(elm.enviar(c), /BLOQUEADO|bloqueado/i, `${ano} ${c}`);
  }
  assert.ok(!elm.t.escritas.some((x) => /IIA/i.test(x)));
  assert.match(elm.log.at(-1).texto, /BLOQUEADO \(airbag/);
  elm.anoDoCarro = AIRBAG_NA_LINHA_K_DESDE;
  await elm.enviar('ATIIA15');
  await lerOutrosModulos(elm, { numero: '5', marca: 'Volkswagen' }); // outro carro, sem o ano: o do anterior não vale para ele
  await assert.rejects(elm.enviar('ATIIA15'), /bloqueado/i);
});

test('módulo que não respondeu entra nos calados, e carro sem nenhum outro módulo termina a busca', async () => {
  assert.ok((await doCarro('semAbs')).r.outros.calados.includes('ABS'));
  const { r } = await doCarro('falhando');
  assert.deepEqual([r.outros.estado, r.outros.modulos], ['lido', []]);
  const { r: fiat, enviados } = await doCarro('antigo');
  assert.deepEqual([fiat.outros.estado, fiat.outros.motivo], ['não procurado', 'rede']);
  assert.ok(!enviados.some((c) => c.startsWith('3E')));
});

test('carro andando: não conversa com o freio nem com a direção', async () => {
  const [m] = CARROS.jeep.modulos;
  const { r, enviados } = await ler({ ...CARROS.jeep, modulos: [{ ...m, pids: { ...m.pids, 0x0d: [42] } }] });
  assert.deepEqual([r.ok, r.outros.estado, r.outros.motivo], [true, 'não procurado', 'andando']);
  assert.ok(!enviados.some((c) => c.startsWith('3E')));
});

// ---------- o adaptador ----------
test('adaptador que diz OK e não faz: a busca descobre e não culpa o carro', async () => {
  for (const finge of [['SH'], ['CFCM', 'CRA']]) {
    const { r } = await ler({ ...CARROS.falhando, finge });
    assert.equal(r.outros.estado, 'adaptador', finge.join());
    assert.deepEqual([r.outros.modulos, r.outros.calados], [[], []], 'nada de "ABS não respondeu"');
    assert.match(porqueNaoLeu(r), /este adaptador/);
  }
});

test('adaptador que não dá passagem à resposta longa: vale a contagem, sem inventar a lista', async () => {
  const { r } = await ler({ ...CARROS.mqb, semPassagem: true });
  const abs = r.outros.modulos.find((m) => m.endereco === '713');
  assert.deepEqual([abs.falhas, abs.quantas], [null, 2]);
  const linha = diagnosticar(r).exames.find((e) => e.id === 'modulo-713');
  assert.deepEqual([linha.tom, linha.valor], ['atencao', '2 falhas']);
  assert.deepEqual(diagnosticar(r).alertas, []); // não se sabe se são de agora
});

test('a ligação caiu no meio da busca: o motor e os módulos já lidos continuam valendo', async () => {
  const elm = await novo(CARROS.jeep);
  const escrever = elm.t.escrever.bind(elm.t);
  elm.t.escrever = async (x) => {
    if (x.startsWith('ATSHDA60')) throw new Error('The device has been lost.');
    return escrever(x);
  };
  const r = await lerMotor(elm);
  assert.deepEqual([r.ok, r.outros.estado, nomes(r)], [true, 'caiu', ['ABS', 'airbag']]);
});

test('parar a busca mostra o que já achou; e ela tem hora para acabar', async () => {
  const parar = new AbortController();
  const { r } = await ler(CARROS.jeep, { sinal: parar.signal, aoPasso: (p) => p.achados.length === 2 && parar.abort() });
  assert.deepEqual([r.ok, r.outros.estado, r.outros.motivo, nomes(r)], [true, 'parado', 'pessoa', ['ABS', 'airbag']]);
  const tarde = await lerOutrosModulos(await novo(CARROS.jeep), { numero: '7', marca: 'Jeep', limite: 0 });
  assert.deepEqual([tarde.estado, tarde.motivo], ['parado', 'tempo']);
});

test('módulo que manda o chassi no lugar do nome: o número sai do resultado e do registro', async () => {
  const [, ...resto] = CARROS.mqb.outros;
  const { r, elm } = await ler({ ...CARROS.mqb, outros: [{ pede: '715', responde: '77F', itens: { F197: CHASSI, F187: 'SIMULADA-15' }, falhas: [] }, ...resto] });
  assert.equal(r.outros.modulos[0].identificacao, 'SIMULADA-15');
  const emHexa = [...CHASSI.slice(8)].map((c) => c.charCodeAt(0).toString(16).toUpperCase()).join(' ?');
  assert.ok(!JSON.stringify(r).includes(CHASSI.slice(8)));
  assert.doesNotMatch(elm.log.map((e) => e.texto).join('\n').replace(/\r|\n/g, ' '), new RegExp(emHexa));
});

test('o registro não enche de pergunta sem resposta: fica quem respondeu, e a conta do resto', async () => {
  const { elm, enviados } = await doCarro('jeep');
  assert.ok(enviados.length > 500, `${enviados.length} comandos enviados`);
  assert.ok(elm.log.length < 400, `${elm.log.length} linhas no registro`);
  const resumo = elm.log.findIndex((e) => e.texto === 'busca nos outros endereços');
  assert.match(elm.log[resumo + 1].texto, /^\d+ sem resposta$/);
});

// ---------- do levantamento ao alerta ----------
test('falha antiga de outro módulo é observação; a de agora, ou a que acendeu a luz, é alerta', async () => {
  const d = diagnosticar((await doCarro('jeep')).r);
  assert.deepEqual(d.alertas.map((a) => [a.codigo, a.tipo, a.quem]), [['C0034', 'modulo', ['ABS']], ['U0415', 'modulo', ['painel']]]);
  const linha = (nome) => d.exames.find((e) => e.nome === nome);
  assert.deepEqual([linha('ABS').tom, linha('Airbag').tom, linha('Direção').tom], ['defeito', 'atencao', 'bom']);
  assert.match(linha('Airbag').frase, /Não está acontecendo agora: B0028, Airbag lateral direito/);
  assert.equal(d.exames.find((e) => e.endereco === '9D').valor, 'respondeu');
  // sozinha, a antiga não abre diagnóstico nenhum: é o "não procurar cabelo em ovo"
  const antiga = leitura([{ nome: 'airbag', falhas: [falha('B0028', { agora: false })] }]);
  assert.deepEqual([diagnosticar(antiga).alertas, diagnosticar(antiga).problemas, veredito(antiga)], [[], [], 'limpa']);
  const acesa = leitura([{ nome: 'airbag', falhas: [falha('B0028', { agora: false, acesa: true })] }]);
  assert.deepEqual([diagnosticar(acesa).alertas.length, veredito(acesa)], [1, 'falha']);
});

test('o mesmo código em vários módulos é um alerta só, com as testemunhas', async () => {
  const d = diagnosticar((await doCarro('semAbs')).r);
  assert.deepEqual(d.alertas.map((a) => [a.codigo, a.tipo, a.quem]), [['U0121', 'falha', ['painel', 'direção']]]);
  const r = leitura([{ nome: 'painel', falhas: [falha('U0121')] }, { nome: 'direção', falhas: [falha('U0121', { agora: false })] }]);
  assert.deepEqual(diagnosticar(r).alertas.map((a) => a.quem), [['painel', 'direção']]);
});

// ---------- do alerta à causa ----------
test('uma roda: o sensor dela. Três rodas: a alimentação, antes de comprar sensor', () => {
  const [uma] = causas(leitura([{ nome: 'ABS', falhas: [falha('C0031', { tipo: '13' })] }], { marca: 'Jeep' }));
  assert.deepEqual([uma.id, uma.forca], ['sensor-roda', 'forte']);
  assert.match(uma.titulo, /roda dianteira esquerda/);
  const rodas = ['C0031', 'C0034', 'C0037'].map((c) => falha(c));
  const varias = causas(leitura([{ nome: 'ABS', falhas: rodas }], { marca: 'Jeep' }));
  assert.deepEqual(varias.map((c) => c.id), ['varias-rodas']);
  assert.ok(varias[0].antes);
  assert.deepEqual(varias[0].explica, ['C0031', 'C0034', 'C0037']);
  // bateria fraca junto: a causa é uma só, e ela vem primeiro
  const fraca = causas(leitura([{ nome: 'ABS', falhas: rodas }], { marca: 'Jeep', motorLigado: false, adaptador: { versao: null, tensao: 11.2 } }));
  assert.deepEqual(fraca.map((c) => c.id), ['bateria']);
  assert.deepEqual(fraca[0].explica, ['tensao', 'C0031', 'C0034', 'C0037']);
  // uma roda só não é culpa da bateria: são dois problemas
  assert.deepEqual(causas(leitura([{ nome: 'ABS', falhas: [falha('C0031')] }], { marca: 'Jeep', motorLigado: false, adaptador: { versao: null, tensao: 11.2 } })).map((c) => c.id), ['bateria', 'sensor-roda']);
});

test('módulo que acusa falta de tensão com a bateria boa: o defeito está no caminho até ele', () => {
  const r = (tensao, ligado) => leitura([{ nome: 'ABS', falhas: [falha('C1102')] }], { marca: 'Hyundai', motorLigado: ligado, adaptador: { versao: null, tensao } });
  const [boa] = causas(r(14.1, true));
  assert.deepEqual([boa.id, boa.titulo], ['tensao-modulo', 'Tensão que chega ao módulo do ABS: fusível, terra ou conector']);
  assert.deepEqual(causas(r(11.1, false)).map((c) => [c.id, c.explica]), [['bateria', ['tensao', 'C1102']]]);
  assert.deepEqual(causas(r(11.9, true)).map((c) => [c.id, c.explica]), [['alternador', ['tensao', 'C1102']]]);
});

test('ABS calado, e os outros reclamando dele: a causa cita o ABS como suspeito', async () => {
  const [c, ...mais] = causas((await doCarro('semAbs')).r);
  assert.deepEqual([c.id, c.forca, mais.length], ['rede', 'forte', 0]);
  assert.match(c.titulo, /^ABS fora da conversa/);
  assert.match(c.pistas.join(' '), /3 módulos reclamam da mesma falta: motor, painel e direção.*não respondeu: ABS/);
  // respondeu na busca: deixa de ser suspeito número um
  const [volta] = causas(leitura([{ nome: 'painel', falhas: [falha('U0121')] }, { nome: 'ABS' }]));
  assert.match(volta.contra.join(' '), /Respondeu agora: ABS/);
});

test('a falha do sensor explica a queixa dos outros módulos, em vez de virar um segundo problema', async () => {
  const todas = causas((await doCarro('jeep')).r);
  assert.deepEqual(todas.map((c) => [c.id, c.explica]), [['sensor-roda', ['C0034', 'U0415']]]);
});

test('cada airbag no seu conector, e o conserto é sempre de profissional', () => {
  const causa = (codigo, marca = null) => causas(leitura([{ nome: 'airbag', falhas: [falha(codigo)] }], { marca }))[0];
  assert.deepEqual(['B0001', 'B0010', 'B0020', 'B0070', 'B0090', 'B00A0'].map((c) => causa(c).id), ['airbag-volante', 'airbag-passageiro', 'airbag-banco', 'airbag-banco', 'airbag-batida', 'airbag-banco']);
  assert.equal(causa('B1346', 'Hyundai').id, 'airbag-volante');
  assert.equal(causa('B1346', 'Ford').soSistema, true); // número da Hyundai: noutra marca, a página não sabe
  for (const c of ['B0001', 'B0010', 'B0020', 'B0090']) assert.match(causa(c).naoGaste, /explosivo/, c);
});

test('toda falha conhecida de outro módulo dá uma causa ou o módulo dela, nunca o silêncio nem duas causas', () => {
  for (const { codigo, marca } of FALHAS_CONHECIDAS) {
    const nome = codigo.startsWith('B') || /^005(8|9)/.test(codigo) ? 'airbag' : 'ABS';
    const todas = causas(leitura([{ nome, falhas: [falha(codigo)] }], { marca }));
    assert.equal(todas.length, 1, `${marca} ${codigo}: ${todas.map((c) => c.id)}`);
    const [c] = todas;
    assert.deepEqual(c.explica, [codigo]);
    if (falhaDoModulo(codigo, marca).assunto === null || falhaDoModulo(codigo, marca).assunto === 'f') assert.ok(c.soSistema && /AUSENTE/.test(c.porque), `${marca} ${codigo}: ${c.id}`);
    else assert.ok(!c.soSistema, `${marca} ${codigo} ficou sem causa`);
    assert.ok(!c.pare);
  }
});

test('módulo sem nome e código que ninguém explicou: a página diz onde está e que a causa está AUSENTE', () => {
  const [c] = causas(leitura([{ endereco: '7B3', falhas: [falha('B1234')] }]));
  assert.deepEqual([c.titulo, c.soSistema, c.forca], ['Falha no módulo 7B3', true, 'fraca']);
  assert.match(c.porque, /AUSENTE/);
  const [eps] = causas(leitura([{ nome: 'direção', falhas: [falha('C1604')] }], { marca: 'Hyundai' }));
  assert.equal(eps.id, 'direcao-eletrica');
});

// ---------- o que sai no WhatsApp ----------
test('a mensagem da oficina leva os módulos, e a do dono fala sem sigla solta', async () => {
  const { r } = await doCarro('jeep');
  const caso = { n: 12, queixas: [], respostas: {} };
  const t = textoDaLeitura(r, caso, { fuso: 'UTC' });
  assert.match(t, /^\*Outros módulos que responderam \(7\):\*$/m);
  assert.match(t, /^• ABS \(28\): C0034-62 \(presente agora, acendeu a luz dele, sinais que não batem entre si\): Sensor do ABS da roda dianteira direita$/m);
  assert.match(t, /^• nenhuma falha: direção \(30\), câmbio \(18\), módulo 40$/m);
  assert.match(t, /^• sem a lista de falhas: módulo 9D$/m);
  assert.doesNotMatch(t, /Não foi lido/); // tudo o que a página procura deu a lista
  const dono = textoParaODono(r, caso, { fuso: 'UTC' });
  assert.match(dono, /^\*Sem falha guardada:\* direção e câmbio\.$/m);
  assert.doesNotMatch(dono, /C0034|módulo 40|9D/);
});

test('"não foi lido" diz o porquê, e leitura guardada de versão antiga não finge que procurou', async () => {
  const { r } = await doCarro('semAbs');
  assert.deepEqual([foraDoAlcance(r), porqueNaoLeu(r)], [['câmbio', 'ABS'], 'procurei, e a lista de falhas não veio']);
  const velha = { ...r, outros: undefined };
  assert.deepEqual(foraDoAlcance(velha), ['câmbio', 'ABS', 'airbag', 'painel']);
  assert.match(porqueNaoLeu(velha), /ainda não procurava/);
  const porque = (estado, motivo = null) => porqueNaoLeu({ outros: { estado, motivo, modulos: [], calados: [] } });
  const frases = [porque('caiu'), porque('adaptador'), porque('parado', 'pessoa'), porque('parado', 'tempo'), porque('não procurado', 'andando'), porque('não procurado', 'rede')];
  assert.equal(new Set(frases).size, 6);
  assert.ok(frases.every((f) => f?.length > 10));
  assert.doesNotThrow(() => textoDaLeitura(velha, { n: 1, queixas: [], respostas: {} }));
});
