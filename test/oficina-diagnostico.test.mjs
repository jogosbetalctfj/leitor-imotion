// Leitor da oficina: o levantamento e o diagnóstico. O que estes testes protegem:
// sem alerta não há causa inventada; todo alerta ganha uma explicação; falhas da mesma raiz ficam juntas; a pergunta só vem depois, e só se muda alguma coisa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARROS, CarroOficina } from '../oficina/demo-oficina.js';
import { PERGUNTAS, diagnosticar, entender } from '../oficina/diagnostico.js';
import { acharAlertas, examinar, situacao, veredito } from '../oficina/exames.js';
import { NOMES } from '../oficina/falhas.js';
import { lerMotor } from '../oficina/leitura-oficina.js';
import { SENSORES } from '../oficina/sensores.js';
import { ELMOficina } from '../oficina/trava.js';

const doCarro = async (nome) => lerMotor(new ELMOficina(new CarroOficina(CARROS[nome], { atraso: 0 })));

// Um carro quente, na marcha lenta e em ordem; cada teste muda só o que interessa.
const EM_ORDEM = { 0x0c: 800, 0x05: 90, 0x0b: 36, 0x06: 1.6, 0x07: -0.8, 0x0d: 0, 0x0f: 38, 0x31: 1240, 0x42: 14 };
function leitura({ falhas = [], pendentes = [], sensores = {}, ...resto } = {}) {
  const valores = { ...EM_ORDEM, ...sensores };
  return {
    ok: true, adaptador: { versao: 'ELM327 v1.5', tensao: 14 }, rede: { numero: '6', nome: 'CAN' }, modulos: ['7E8'], motor: '7E8', carro: null, combustivel: null, compressao: null, motorLigado: true, luz: falhas.length > 0,
    contagem: falhas.length, listas: { confirmada: 'lida', pendente: 'lida', permanente: 'lida' }, retrato: { estado: 'lida', codigo: null, valores: [] }, malha: 'fechada, a sonda corrige a mistura',
    falhas: [...falhas.map((codigo) => ({ codigo, modulo: '7E8', tipos: ['confirmada'] })), ...pendentes.map((codigo) => ({ codigo, modulo: '7E8', tipos: ['pendente'] }))],
    sensores: Object.entries(valores).filter(([, v]) => v !== null).map(([pid, valor]) => ({ pid: Number(pid), nome: SENSORES[pid].nome, un: SENSORES[pid].un, valor })),
    sondas: [], variacao: [], testes: [], queima: null, viagens: null, cambio: null, ...resto,
  };
}
const parado = (tensao, sensores = {}) => ({ motorLigado: false, adaptador: { versao: null, tensao }, sensores: { 0x0c: 0, 0x0b: 100, 0x42: null, ...sensores } });
const causas = (r, caso) => diagnosticar(r, caso).problemas.map((x) => x.causa.id);
const primeira = (r, caso) => diagnosticar(r, caso).problemas[0].causa;
const tom = (r, id) => examinar(situacao(r)).find((e) => e.id === id)?.tom;
const alertas = (r) => acharAlertas(situacao(r)).map((a) => a.id);

test('sem alerta e sem queixa: nenhuma causa e nenhuma pergunta', async () => {
  for (const nome of ['limpo', 'hibrido', 'frio']) {
    const d = diagnosticar(await doCarro(nome));
    assert.deepEqual([d.alertas, d.problemas, d.guias, d.perguntas], [[], [], [], []], nome);
    assert.ok(d.exames.length >= 4, `${nome}: o levantamento aparece mesmo assim`);
  }
});

test('medida só um pouco fora é observação: aparece, mas não abre diagnóstico', () => {
  const casos = {
    'bateria a 11,8 V': [leitura(parado(11.8)), 'tensao'],
    'carga a 12,9 V': [leitura({ adaptador: { tensao: 12.9 }, sensores: { 0x42: 12.9 } }), 'tensao'],
    'água a 110 °C': [leitura({ sensores: { 0x05: 110 } }), 'agua'],
    'mistura em +14%': [leitura({ sensores: { 0x06: 4, 0x07: 10 } }), 'mistura'],
    'coletor a 58 kPa': [leitura({ sensores: { 0x0b: 58 } }), 'vacuo'],
    'lenta a 1.150 rpm': [leitura({ sensores: { 0x0c: 1150 } }), 'lenta'],
    'cilindro 2 com 60 falhas': [leitura({ queima: [{ cilindro: 1, media: 0, ultimo: 1 }, { cilindro: 2, media: 30, ultimo: 60 }] }), 'queima'],
    'só trajeto curto': [leitura({ viagens: { longas: 20, partidas: 800, parte: 0.03 } }), 'viagens'],
  };
  for (const [nome, [r, exame]] of Object.entries(casos)) {
    assert.equal(tom(r, exame), 'atencao', nome);
    assert.deepEqual([alertas(r), causas(r), veredito(r)], [[], [], 'limpa'], nome);
  }
});

test('medida em vermelho é alerta, abre o diagnóstico e tem causa, mesmo sem código nenhum', () => {
  const casos = {
    'bateria a 10,9 V': [leitura(parado(10.9)), 'bateria'],
    'motor ligado a 12,1 V': [leitura({ adaptador: { tensao: 12.1 }, sensores: { 0x42: 12.2 } }), 'alternador'],
    'carga a 16 V': [leitura({ adaptador: { tensao: 16 }, sensores: { 0x42: 15.8 } }), 'alternador'],
    'água a 118 °C': [leitura({ sensores: { 0x05: 118 } }), 'ferveu'],
    'água a −40 °C': [leitura({ sensores: { 0x05: -40 } }), 'sensor-agua'],
    'água a 215 °C': [leitura({ sensores: { 0x05: 215 } }), 'sensor-agua'],
    'parou de esquentar em 62 °C': [leitura({ sensores: { 0x05: 62 }, espera: { motivo: 'parou de subir', de: 30, ate: 62, min: 14 } }), 'termostatica'],
    'ar a −40 °C': [leitura({ sensores: { 0x0f: -40 } }), 'sensor-ar'],
    'mistura em +27%': [leitura({ sensores: { 0x06: 7, 0x07: 20 } }), 'pressao'],
    'mistura em −26%': [leitura({ sensores: { 0x06: -6, 0x07: -20 } }), 'rica'],
    'câmbio a 12 bar com o motor ligado': [leitura({ cambio: { estado: 'lido', sistema: 'imotion', falhas: [], valores: [{ id: 'pressao', valor: 12 }] } }), 'cambio-pressao'],
  };
  for (const [nome, [r, causa]] of Object.entries(casos)) {
    assert.equal(veredito(r), 'falha', nome);
    assert.equal(alertas(r).length, 1, nome);
    assert.equal(primeira(r).id, causa, nome);
  }
});

test('adaptador que mede errado por décimos não inventa bateria ruim: a central tem que concordar', () => {
  assert.deepEqual(alertas(leitura({ ...parado(11.2), sensores: { 0x0c: 0, 0x0b: 100, 0x42: 12.3 } })), []);
  assert.deepEqual(alertas(leitura({ ...parado(11.2), sensores: { 0x0c: 0, 0x0b: 100, 0x42: 11.3 } })), ['tensao']);
});

test('toda falha que a página sabe nomear ganha uma causa ou, ao menos, o sistema dela', () => {
  for (const diesel of [false, true]) {
    for (const codigo of Object.keys(NOMES)) {
      const { problemas } = diagnosticar(leitura({ falhas: [codigo], combustivel: diesel ? 'diesel' : null }));
      const dela = problemas.filter((x) => x.causa.explica.includes(codigo));
      assert.equal(dela.length, 1, codigo);
      const { titulo, porque, teste, pistas } = dela[0].causa;
      for (const t of [titulo, porque, teste, ...pistas]) assert.ok(t && !/undefined|null|NaN/.test(t), `${codigo}: ${t}`);
    }
  }
});

test('falha de marca, sem descrição pública: a página diz que é AUSENTE, e não chuta', () => {
  const c = primeira(leitura({ falhas: ['P1545'] }));
  assert.deepEqual([c.id, c.forca, c.soSistema], ['sistema-marca', 'fraca', true]);
  assert.match(c.porque, /AUSENTE/);
});

test('falhas da mesma raiz ficam num problema só', async () => {
  const juntas = async (nome) => diagnosticar(await doCarro(nome)).problemas.map((x) => [x.causa.id, x.causa.explica.join(' ')]);
  assert.deepEqual(await juntas('falhando'), [['um-cilindro', 'P0303 P0171']]);
  assert.deepEqual(await juntas('diesel'), [['egr', 'P0401 P2463']]);
  assert.deepEqual(await juntas('muitas'), [['bateria', 'P0562'], ['bobina-dupla', 'P0300 P0301 P0304 P0171 P0420'], ['pedal', 'P2135'], ['sistema-marca', 'P1545']]);
  // tensão baixa com módulos reclamando uns dos outros: a raiz é a bateria, não a rede
  assert.deepEqual(causas(leitura({ falhas: ['U0121', 'U0155', 'P0562'], ...parado(11.3) })), ['bateria']);
  assert.deepEqual(causas(leitura({ falhas: ['U0121'] })), ['rede']);
});

test('o que é consequência não toma o lugar da causa', () => {
  assert.equal(primeira(leitura({ falhas: ['P0302', 'P0420'] })).id, 'um-cilindro');
  assert.equal(primeira(leitura({ falhas: ['P0420'] })).id, 'catalisador');
  assert.deepEqual(primeira(leitura({ falhas: ['P0118', 'P0172'], sensores: { 0x05: -40 } })).explica.sort(), ['P0118', 'P0172']);
  assert.equal(primeira(leitura({ falhas: ['P2135', 'P2106'] })).id, 'pedal'); // potência limitada é efeito
});

test('mistura pobre: o caminho muda com o jeito de o carro medir o ar', () => {
  assert.equal(primeira(leitura({ falhas: ['P0171'] })).id, 'pressao'); // só MAP
  assert.equal(primeira(leitura({ falhas: ['P0171'], sensores: { 0x10: 3.1 } })).id, 'ar-falso'); // com MAF
  assert.equal(primeira(leitura({ falhas: ['P0171', 'P0101'], sensores: { 0x10: 3.1 } })).id, 'maf');
});

test('rotação e fase juntas apontam para a correia, e a página manda não rodar', () => {
  const c = primeira(leitura({ falhas: ['P0335', 'P0340'] }));
  assert.deepEqual([c.id, c.pare], ['ponto', true]);
  assert.equal(primeira(leitura({ falhas: ['P0335'] })).id, 'sensor-giro');
});

test('três sensores fora de uma vez: a linha de 5 V vem antes dos três', () => {
  assert.equal(primeira(leitura({ falhas: ['P0107', 'P0122', 'P0532'] })).id, 'cinco-volts');
  assert.notEqual(primeira(leitura({ falhas: ['P0107', 'P0108'] })).id, 'cinco-volts'); // o mesmo sensor duas vezes
});

test('o que não pode esperar vem primeiro: superaquecimento antes da vela', () => {
  assert.equal(causas(leitura({ falhas: ['P0302'], sensores: { 0x05: 119 } }))[0], 'ferveu');
});

test('falha só pendente nunca vira pista forte', () => {
  assert.equal(primeira(leitura({ pendentes: ['P0303'], queima: [{ cilindro: 3, media: 80, ultimo: 90 }, { cilindro: 1, media: 0, ultimo: 0 }] })).forca, 'média');
  assert.equal(primeira(leitura({ falhas: ['P0303'], queima: [{ cilindro: 3, media: 80, ultimo: 90 }, { cilindro: 1, media: 0, ultimo: 0 }] })).forca, 'forte');
});

// ---------- câmbio automatizado ----------
const comCambio = (falhas, pressao = 47) => ({ cambio: { estado: 'lido', sistema: 'imotion', falhas: falhas.map(([codigo, situacao]) => ({ codigo, situacao })), valores: [{ id: 'pressao', valor: pressao }] } });

test('câmbio I-Motion: falha presente agora pesa mais que a guardada, e "sem falha" não conta', () => {
  const agora = primeira(leitura(comCambio([['P175D', 'presente agora'], ['P0810', 'guardada']])));
  assert.deepEqual([agora.id, agora.forca], ['cambio-embreagem', 'forte']);
  assert.match(agora.pistas[0], /^P175D/);
  assert.equal(primeira(leitura(comCambio([['P175D', 'guardada']]))).forca, 'média');
  assert.deepEqual(alertas(leitura(comCambio([['P175D', 'sem falha']]))), []);
});

test('câmbio: pressão boa na hora pesa contra "falta de pressão"', () => {
  const peso = (pressao) => primeira(leitura(comCambio([['P0942', 'guardada'], ['P2901', 'guardada']], pressao))).peso;
  assert.ok(peso(47) < peso(33));
});

test('Fiat automatizado: as falhas que saem na tomada ganham a causa do Dualogic; manual ou outra marca, não', async () => {
  const c = primeira(await doCarro('dualogic'));
  assert.deepEqual([c.id, c.explica], ['cambio-pressao', ['P0942', 'P2901']]);
  const outro = leitura({ falhas: ['P0942'], carro: { marca: 'Honda', ano: 2015, modelo: null } });
  assert.equal(primeira(outro).id, 'sistema-cambio');
});

// ---------- depois do diagnóstico: o que a pessoa conta ----------
test('sem alerta, a queixa abre o diagnóstico; se nada na leitura responde, a página diz por onde começar', () => {
  const falha = diagnosticar(leitura(), { queixas: ['Falhando'] });
  assert.deepEqual([falha.problemas[0].causa.id, falha.problemas[0].causa.forca, falha.guias], ['velas', 'média', []]);
  const naoPega = diagnosticar(leitura(parado(12.4)), { queixas: ['Não pega'] });
  assert.deepEqual([naoPega.problemas, naoPega.guias.map((g) => g.queixa)], [[], ['Não pega']]);
  assert.equal(primeira(leitura(parado(11.6)), { queixas: ['Não pega'] }).id, 'bateria');
  const luz = diagnosticar(leitura(), { queixas: ['Luz acesa'] });
  assert.deepEqual(luz.guias.map((g) => g.queixa), ['Luz acesa']); // a central diz que a dela está apagada: a luz é de outro sistema
});

test('a queixa soma à causa que já existe, e não cria outra', () => {
  const r = leitura({ falhas: ['P0303'] });
  const [antes, depois] = [diagnosticar(r).problemas, diagnosticar(r, { queixas: ['Falhando'] }).problemas];
  assert.deepEqual([depois.length, depois[0].causa.id], [1, 'um-cilindro']);
  assert.ok(depois[0].causa.peso > antes[0].causa.peso);
});

test('GNV só muda a causa quando a leitura foi mesmo no gás', () => {
  const r = leitura({ falhas: ['P0171'] });
  assert.equal(primeira(r, { combustivel: 'GNV', noGas: true }).id, 'gnv');
  assert.equal(primeira(r, { combustivel: 'GNV', noGas: false }).id, 'pressao');
  assert.equal(primeira(r, { combustivel: 'Etanol', noGas: null }).id, 'pressao');
});

test('a pergunta aparece só quando a resposta muda a causa, e no máximo três por vez', async () => {
  const ids = (r, caso) => diagnosticar(r, caso).perguntas.map((q) => q.id);
  assert.deepEqual(ids(await doCarro('falhando')), []); // cilindro 3 já está claro
  const geral = leitura({ falhas: ['P0300'] });
  assert.ok(ids(geral).includes('velas'));
  assert.ok(ids(geral, { respostas: { velas: 'Sim' } }).includes('velas'), 'respondida continua à vista, para desfazer');
  assert.ok(ids(leitura({ falhas: ['P0171', 'P0300', 'P0420', 'P0507'] })).length <= 3);
  for (const q of PERGUNTAS) assert.equal(typeof q.se, 'function', q.id);
});

test('a resposta muda a causa na hora', () => {
  const r = leitura({ falhas: ['P0300'] });
  assert.equal(primeira(r).id, 'velas');
  assert.notEqual(primeira(r, { respostas: { velas: 'Sim', outroPosto: 'Sim' } }).id, 'velas');
  assert.equal(primeira(leitura({ falhas: ['P0420'] }), { respostas: { depoisDeAbastecer: 'Sim' } }).id, 'purga');
});

test('alerta do câmbio automatizado diz de qual câmbio é; o do motor, não', async () => {
  const sistemas = async (nome) => Object.fromEntries(diagnosticar(await doCarro(nome)).alertas.map((a) => [a.id, a.sistema ?? null]));
  assert.deepEqual(new Set(Object.values(await sistemas('imotion'))), new Set(['imotion']));
  assert.ok(Object.values(await sistemas('dualogic')).includes('dualogic'));
  assert.deepEqual(new Set(Object.values(await sistemas('falhando'))), new Set([null]));
});

test('"não gaste à toa" é da causa: vale o texto dela, e o do sistema só quando serve', () => {
  assert.match(primeira(leitura({ falhas: ['P0496'] })).naoGaste, /^Não troque o catalisador antes de testar esta válvula/);
  assert.equal(primeira(leitura({ falhas: ['P0128'], sensores: { 0x05: 72 } })).naoGaste, null);
  assert.match(primeira(leitura({ falhas: ['P0303'] })).naoGaste, /quatro bobinas/);
});

test('adaptador que não mede a tensão: vale a que a central informa, e sem nenhuma o resto do diagnóstico continua', () => {
  const semMedida = { adaptador: { versao: 'ELM327 v1.5', tensao: null } };
  assert.equal(primeira(leitura({ ...semMedida, sensores: { 0x42: 11.4 } })).id, 'alternador');
  assert.equal(primeira(leitura({ ...semMedida, falhas: ['P0303'], sensores: { 0x42: 14 } })).id, 'um-cilindro');
  assert.equal(primeira(leitura({ ...semMedida, falhas: ['P0303'], sensores: { 0x42: null } })).id, 'um-cilindro');
});

// ---------- leituras guardadas no celular por versões antigas ----------
test('leitura guardada pela versão anterior, sem os campos novos, ainda abre', () => {
  const r = leitura({ falhas: ['P0303'] });
  for (const campo of ['compressao', 'variacao', 'queima', 'viagens', 'cambio']) delete r[campo];
  assert.equal(primeira(r).id, 'um-cilindro');
  assert.equal(veredito(r), 'falha');
});

test('"entenda esta falha": o texto do sistema, ou o da família no câmbio', () => {
  assert.equal(entender('P0420').nome, 'Catalisador');
  assert.match(entender('P175D', 'embreagem').nome, /Embreagem/);
  assert.equal(entender('P1545'), null);
});
