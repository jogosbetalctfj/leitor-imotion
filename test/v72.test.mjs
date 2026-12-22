// v7.2: no 8º teste real (22/12/2026, versão 7.1) a P175D passou de estado 20 para E0 logo depois da "Falha no
// sistema" no painel, e o ao vivo usou a escolha automática (4, 5, 6, 8, 9, 21), sem a pressão (7) e sem os blocos
// que podem ser a posição da embreagem. A v7.2 traduz o estado (ISO 14230-3), resume no relatório qual falha
// mudou e sugere os blocos do câmbio Marelli C348V pela identificação. Estes testes falham na v7.1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import * as L from '../src/leitura.js';
import * as G from '../src/gravacao.js';
import * as P from '../src/protocolo.js';
import { textoRelatorio } from '../src/relatorio.js';

// Os dados do câmbio real no 8º teste (só blocos, falhas e marcas; nada do carro além do câmbio)
const ID_REAL = '0C3927735D  2003MARELLI C348V SQ200';
const BLOCOS_REAIS = [
  '61 01 25 00 00 25 00 00 25 00 00 25 00 00', '61 02 11 20 30 11 20 4E 25 00 00 25 00 00',
  '61 03 11 4E 34 25 03 17 25 00 31 25 00 00', '61 04 11 20 58 11 4E 34 11 20 31 25 00 00',
  '61 05 07 01 00 01 01 00 11 20 31 11 20 58', '61 06 11 20 31 25 00 34 11 4E 34 11 20 31',
  '61 07 11 20 30 05 0A 78 0E C8 28 25 00 00', '61 08 18 00 00 18 00 00 18 00 00 18 0A 2D',
  '61 09 18 0A 14 18 0A 14 18 0A 14 18 0A 14', '61 0A 63 06 22 30 00 C3 30 02 6B 30 02 6B',
  '61 0B 63 F9 9D 30 00 C3 63 FE 0C 05 0A 66', '61 0C 30 01 31 30 01 18 30 02 0E 30 03 4B',
  '61 0D 30 02 2E 30 00 C7 30 02 13 30 03 4C', '61 0E 30 01 4C 30 01 E7 30 02 13 30 03 4C',
  '61 0F 30 02 EE 30 01 E8 30 02 11 30 03 4E', '61 10 30 01 3A 30 02 AF 30 02 0F 30 03 4C',
  '61 11 30 02 DF 30 02 AF 30 02 0E 30 03 4C', '61 12 30 01 43 30 03 49 30 02 0E 30 03 4E',
  '61 13 30 02 DF 30 03 49 30 02 0F 30 03 4B', '61 14 25 00 31 06 71 64 25 00 34 06 19 C8',
  '61 15 34 FF 32 34 FF 37 34 FF 32 25 00 00', '61 16 01 01 00 01 01 00 25 00 00 25 00 00',
  '61 17 11 20 30 11 20 30 25 00 00 25 00 00', '61 18 11 20 30 34 FF 32 25 00 00 25 00 00',
  '61 19 11 20 30 25 00 00 25 00 00 25 00 00', '61 1A 01 01 00 63 F9 9D 01 01 00 25 00 00',
  '61 1B 0E C8 28 11 20 31 25 00 34 25 00 31', '61 1C 30 02 0F 30 03 4B 11 20 31 11 20 30',
  '61 1E 4B 3D 6E 25 00 00 25 00 00 25 00 00',
].map((h) => P.lerBlocoKWP(h.split(' ').map((x) => parseInt(x, 16))));
const ANTES = '58 03 06 0A 25 08 10 21 17 5D 20';
const DEPOIS = '58 03 06 0A 25 08 10 21 17 5D E0';
const LEITURAS_REAIS = [8.3, 14.2, 19.7, 25, 30.4, 35.7, 41, 46.4, 51.8, 57.2, 62.6].map((s) => ({ s, bruto: s < 45 ? ANTES : DEPOIS }));
const MARCAS_REAIS = [45.1, 59.1].map((s) => ({ s, marca: 'apareceu “Falha no sistema” no painel' }));
const bytes = (h) => h.split(' ').map((x) => parseInt(x, 16));
const resultadoK = (identificacao) => ({
  protocolo: { ok: true, numero: '6' },
  linhaK: { cabecalho: '1A', baud: 10400, identificacao, blocos: BLOCOS_REAIS, falhas: { pedido: '18 00 FF 00', quantidade: 3, lista: [] } },
});

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const enviados = (elm, desde = 0) => elm.log.slice(desde).filter((e) => e.dir === '>').map((e) => e.texto);

test('versão 7.2', () => {
  assert.equal(L.VERSAO, '7.2');
});

test('estado KWP2000 (ISO 14230-3): os bits 6 e 5 dizem a situação; o bit 7, o aviso', () => {
  assert.equal(typeof P.estadoKWP, 'function');
  for (const st of [0x20, 0x21, 0x25, '20', '21', '25']) assert.equal(P.estadoKWP(st).situacao, 'guardada', String(st));
  const e0 = P.estadoKWP('E0');
  assert.deepEqual([e0.situacao, e0.presente, e0.aviso, e0.texto], ['presente agora', true, true, 'presente agora, aviso ligado']);
  assert.equal(P.estadoKWP(0x60).texto, 'presente agora');
  assert.equal(P.estadoKWP(0x40).situacao, 'pendente');
  assert.equal(P.estadoKWP(0x00).situacao, 'sem falha');
  assert.equal(P.estadoKWP(0xa0).texto, 'guardada, aviso ligado');
  for (const ruim of ['AUSENTE', null, undefined, 256, -1, 'XYZ']) assert.equal(P.estadoKWP(ruim), null, String(ruim));
});

test('falhas do câmbio real com o estado em palavras (antes e depois da "Falha no sistema")', () => {
  assert.deepEqual(P.lerDTCsKWP(bytes(ANTES)).map((d) => [d.sae, d.status, d.estado]), [
    ['P060A', '25', 'guardada'], ['P0810', '21', 'guardada'], ['P175D', '20', 'guardada'],
  ]);
  assert.equal(P.lerDTCsKWP(bytes(DEPOIS))[2].estado, 'presente agora, aviso ligado');
  assert.equal(
    G.textoFalhasKWP(bytes(DEPOIS)),
    'P060A (estado 25: guardada) · P0810 (estado 21: guardada) · P175D (estado E0: presente agora, aviso ligado)',
  );
  // registro sem status (53 com 2 bytes) continua AUSENTE, sem tradução inventada
  const semStatus = P.lerDTCsKWP([0x53, 0x01, 0x17, 0x5d]);
  assert.equal(semStatus[0].status, 'AUSENTE');
  assert.ok(!semStatus[0].estado);
});

test('blocos do Marelli C348V: pela identificação, o site sugere 5, 7, 8, 10, 11, 22, 26 e 28', () => {
  assert.equal(G.perfilDoModulo(ID_REAL)?.blocos.join(','), '5,7,8,10,11,22,26,28');
  assert.ok(G.perfilDoModulo('0C3 927 735 D MARELLI'), 'número da peça com espaços');
  assert.equal(G.perfilDoModulo('DEMO-000-000 CAMBIO DEMO'), null);
  const f = G.fonteAoVivo(resultadoK(ID_REAL));
  assert.deepEqual(f.blocos, [5, 7, 8, 10, 11, 22, 26, 28]);
  assert.match(f.perfil, /Marelli C348V/);
  // sem a identificação conhecida, fica a escolha automática (a que o 8º teste usou: sem a pressão)
  const auto = G.fonteAoVivo(resultadoK('OUTRO CAMBIO'));
  assert.deepEqual(auto.blocos, [4, 5, 6, 8, 9, 21]);
  assert.equal(auto.perfil, null);
  // só valem os blocos que responderam; com menos de 3 do perfil, volta a automática
  const poucos = resultadoK(ID_REAL);
  poucos.linhaK.blocos = BLOCOS_REAIS.filter((b) => [1, 2, 5, 7].includes(b.bloco));
  assert.equal(G.fonteAoVivo(poucos).perfil, null);
  // o link (?blocos=...) e o que a pessoa toca continuam mandando
  assert.deepEqual(G.blocosDoAoVivo(f, '4, 7').blocos, [4, 7]);
});

test('resumo do ao vivo: qual falha mudou de estado, entre quais releituras e com qual marca no meio', () => {
  const mf = G.mudancasDeFalhas(LEITURAS_REAIS, MARCAS_REAIS);
  assert.deepEqual(mf, [{ sae: 'P175D', de: '20', para: 'E0', entre: [41, 46.4], marcas: [45.1] }]);
  assert.deepEqual(G.mudancasDeFalhas(LEITURAS_REAIS.slice(0, 5), []), []);
  assert.deepEqual(G.mudancasDeFalhas([{ s: 1, texto: 'sem bytes' }, { s: 2, texto: 'sem bytes' }], []), []);
  const r = {
    versao: L.VERSAO, quando: new Date().toISOString(), demo: false, passos: [], protocolo: { ok: true },
    linhaK: { ...resultadoK(ID_REAL).linhaK, alvo: '02', sessao: '50 89', falhas: { pedido: '18 00 FF 00', quantidade: 3, lista: P.lerDTCsKWP(bytes(ANTES)) } },
    cambioAoVivoBlocos: {
      fonte: 'linhaK', blocos: [4, 5, 6, 8, 9, 21], leituras: 203, erro: null, pedidoFalhas: '1800FF00',
      mudancas: [...MARCAS_REAIS, ...LEITURAS_REAIS.filter((l) => l.s === 8.3 || l.s === 46.4).map((l) => ({ s: l.s, falhas: G.textoFalhasKWP(bytes(l.bruto)), bruto: l.bruto }))].sort((a, b) => a.s - b.s),
      leiturasFalhas: LEITURAS_REAIS, tensoes: [{ s: 8.3, v: 13.8 }, { s: 62.7, v: 13.9 }],
    },
  };
  const txt = textoRelatorio(r, []);
  assert.ok(txt.includes('- falha que mudou: P175D, de 20 (guardada) para E0 (presente agora, aviso ligado), entre 41 s e 46,4 s (marca aos 45,1 s)'), txt);
  assert.ok(txt.includes('No ao vivo, a P175D passou a presente agora (estado E0) entre 41 s e 46,4 s, junto da marca dos 45,1 s'), txt);
  assert.ok(txt.includes('P175D (bytes 17 5D, status 20: guardada)'), txt);
  assert.ok(txt.includes('estado pela norma ISO 14230-3'), txt);
  assert.ok(txt.includes('FALHAS: P060A (estado 25: guardada) · P0810 (estado 21: guardada) · P175D (estado E0: presente agora, aviso ligado)'), txt);
  // sem mudança: diz que nenhuma falha mudou
  const parado = { ...r, cambioAoVivoBlocos: { ...r.cambioAoVivoBlocos, leiturasFalhas: LEITURAS_REAIS.slice(0, 4) } };
  assert.ok(textoRelatorio(parado, []).includes('- nenhuma falha mudou de estado durante o ao vivo'));
});

test('demonstração com a identificação do câmbio real: sugere os blocos dele e a P175D fica presente depois do engate', async () => {
  const t = new TransporteDemo({
    atraso: 0, cambio: 'linhaK', kbK: [0x6b, 0x8f], motorK: false, motorTP20: false, cambioOBD: false, redeCalada: true,
    tensaoMv: 14000, falhasMotor: [], cabecalhoK: '1A', blocosK: 'marelli', falhasK: '1800FF00', falhasVivoK: true, idK: ID_REAL,
  });
  const elm = new ELM(t);
  const r = await L.lerTudo(elm, { demo: true, esperaK: 0 });
  assert.equal(r.linhaK.identificacao, ID_REAL);
  const f = G.fonteAoVivo(r);
  assert.deepEqual(f.blocos, [5, 7, 8, 10, 11], 'os do perfil que existem na demonstração (ela tem os blocos 1 a 12)');
  assert.match(f.perfil, /Marelli/);
  // alavanca em N, meio segundo antes de D; fica até voltar para N (a demonstração troca a cada 4 s)
  t.inicio = Date.now() - 3500;
  t.engatouEm = null;
  const desde = elm.log.length;
  const vivo = G.criarAoVivoBlocos(elm, { ...f, blocos: [5] }, { intervaloExtras: 0.2 });
  const fim = vivo.iniciar();
  await espera(5200);
  vivo.parar();
  await fim;
  assert.equal(vivo.erro, null);
  const estados = vivo.leiturasFalhas.map((l) => l.bruto.slice(-2));
  assert.equal(estados[0], '20', estados.join(' '));
  assert.equal(estados[estados.length - 1], 'E0', 'continua presente depois de voltar para N');
  assert.ok(vivo.leiturasFalhas.some((l) => l.texto.includes('P175D (estado E0: presente agora, aviso ligado)')));
  assert.ok(!enviados(elm, desde).some((c) => /^(14|04|3B|2E|30|31)/.test(c)), 'nada de apagar, ajustar ou acionar');
  assert.ok(!elm.log.some((e) => e.dir === 'x'), 'nenhum comando foi barrado pela trava');
});
