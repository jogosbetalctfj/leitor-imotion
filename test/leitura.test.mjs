import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { PASSOS, VERSAO, criarAoVivo, lerTudo, paraCSV } from '../src/leitura.js';
import { MontadorTP20 } from '../src/tp20.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';
import { exigirSomenteLeitura } from '../src/somente-leitura.js';

// cambio 'linhaK' (padrão): o câmbio só atende pela linha K, como o carro real parece fazer.
// cambio 'tp20': o câmbio atende pelo VW TP2.0 na rede CAN.
async function lerDemo(cambio = 'linhaK') {
  const t = new TransporteDemo({ atraso: 0, cambio });
  const elm = new ELM(t);
  const r = await lerTudo(elm, { demo: true });
  return { t, elm, r };
}

const CONTEXTOS = ['obd', 'uds', 'tp20-abrir', 'tp20', 'kwp', 'cru'];
const comandoDoLog = (texto) => texto.replace(/ \(escuta por \d+ ms\)$/, '');

test('Ler tudo (v3) no carro de demonstração: os 10 passos', async () => {
  const { r } = await lerDemo();
  assert.equal(r.erro, null);
  assert.equal(r.versao, VERSAO);
  assert.equal(PASSOS.length, 10);
  assert.deepEqual(r.passos.map((p) => p.estado), ['ok', 'ok', 'ok', 'ok', 'ok', 'nada', 'nada', 'ok', 'ok', 'ok']);
  assert.equal(r.testeAdaptador.tipo, 'cumpre');
  assert.equal(r.adaptador.versao, 'ELM327 v1.5');
  assert.equal(r.protocolo.numero, '6');
  assert.deepEqual(Object.keys(r.obd.modulos).sort(), ['7E8', '7E9']);
  assert.equal(r.obd.modulos['7E9'].nome, 'TCM-TransmissionCtl');
  assert.equal(r.obd.vin, 'DEMONSTRACAO00000');
  assert.deepEqual(r.obd.falhas.map((f) => `${f.id} ${f.codigo}`), ['7E8 P0700', '7E9 P175F']);
});

test('escuta da rede: acha as mensagens do câmbio e o aviso de falha guardada', async () => {
  const { r } = await lerDemo();
  const ids = r.escuta.ids.map((x) => x.id);
  for (const id of ['1A0', '280', '440', '540']) assert.ok(ids.includes(id), id);
  assert.equal(r.escuta.ids.find((x) => x.id === '440').cambio, 'Getriebe_1');
  assert.equal(r.escuta.bufferCheio, true, 'a faixa 200–2FF lota a memória do adaptador na demonstração');
  const g1 = r.escuta.cambio.getriebe1;
  assert.equal(g1.falhaGuardada, true);
  assert.equal(g1.emergencia, 'normal');
  assert.ok(['N', 'D', 'R'].includes(g1.alavanca), g1.alavanca);
  assert.equal(r.escuta.cambio.getriebe2.marchaLentaAlvo, 800);
});

test('câmbio que só atende pela linha K: TP2.0 calado, linha K lê identificação, falha e blocos', async () => {
  const { r } = await lerDemo();
  assert.equal(r.tp20.abriu, false);
  assert.match(r.tp20.erro, /não respondeu/);
  const k = r.linhaK;
  assert.equal(k.iniciou, true);
  assert.equal(k.palavras, 'EF 8F');
  assert.equal(k.protocolo, 'KWP2000');
  assert.equal(k.endereco, '02');
  assert.match(k.identificacao, /CAMBIO DEMO/);
  assert.deepEqual(k.falhas.lista.map((f) => f.sae), ['P175F']);
  assert.equal(k.blocos.length, 2);
  const [rpmK, ...restoK] = k.blocos[0].campos.map((c) => c.valor); // v4: a rotação do bloco 001 segue o motor
  assert.ok(rpmK >= 720 && rpmK <= 880, `rotação ${rpmK}`);
  assert.deepEqual(restoK, [50, 13.9, 0]);
});

test('motor pelos protocolos VW: TP2.0 abre só para identificar; UDS recusa', async () => {
  const { r } = await lerDemo();
  const m = r.motorVW;
  assert.equal(m.uds.fala, false);
  assert.equal(m.uds.recusa.codigo, '11');
  assert.equal(m.tp20.modulo, '01');
  assert.equal(m.tp20.abriu, true);
  assert.match(m.tp20.identificacao.texto, /MOTOR DEMO/);
  assert.equal(m.tp20.falhas, null, 'do motor só a identificação');
  assert.equal(m.tp20.blocos.length, 0);
});

test('câmbio que atende TP2.0: identificação, falha e blocos; linha K não inicia', async () => {
  const { r } = await lerDemo('tp20');
  assert.equal(r.uds.respondeu, true);
  assert.equal(r.uds.fala, false);
  assert.equal(r.uds.recusas[0].recusa.texto, 'serviço não suportado');
  assert.equal(r.tp20.abriu, true);
  assert.deepEqual([r.tp20.canal.tx, r.tp20.canal.rx], ['740', '300']);
  assert.equal(r.tp20.sessao, '50 89');
  assert.match(r.tp20.identificacao.texto, /CAMBIO DEMO/);
  assert.equal(r.tp20.repetidos, 1, 'o pacote repetido deve ser descartado uma vez');
  assert.equal(r.tp20.falhas.lista[0].sae, 'P175F');
  assert.equal(r.tp20.blocos.length, 2);
  const [rpmT, ...restoT] = r.tp20.blocos[0].campos.map((c) => c.valor); // v4: a rotação do bloco 001 segue o motor
  assert.ok(rpmT >= 720 && rpmT <= 880, `rotação ${rpmT}`);
  assert.deepEqual(restoT, [50, 13.9, 0]);
  assert.equal(r.tp20.recusas.filter((x) => x.pedido.startsWith('21')).length, 3);
  // depois do TP2.0 do câmbio, o motor ainda é lido em UDS: o adaptador voltou ao ISO-TP
  assert.equal(r.motorVW.uds.recusa.codigo, '11');
  assert.equal(r.linhaK.iniciou, false);
  assert.equal(r.linhaK.palavras, null, 'sem palavras-chave inventadas');
  assert.match(r.linhaK.erro, /iniciar a linha K/);
  assert.equal(r.passos[8].estado, 'nada');
});

test('todo comando que saiu passa na trava; a escuta para com espaço; o adaptador volta ao normal', async () => {
  for (const cambio of ['linhaK', 'tp20']) {
    const { t, elm } = await lerDemo(cambio);
    const enviados = elm.log.filter((e) => e.dir === '>').map((e) => comandoDoLog(e.texto));
    const comandos = t.escritas.filter((w) => w !== ' ');
    assert.equal(enviados.length, comandos.length);
    assert.ok(t.escritas.every((w) => w === ' ' || /\S\r$/.test(w)), 'nunca um Enter sozinho (repetiria o comando anterior)');
    assert.equal(elm.log.filter((e) => e.dir === 'x').length, 0);
    assert.ok(!enviados.some((c) => c.replace(/\s/g, '') === '04'), 'nunca o modo 04 (apagar falhas)');
    assert.ok(enviados.includes('ATMA'), 'a escuta aconteceu');
    assert.ok(enviados.includes('A8'), 'o canal TP2.0 precisa ser fechado');
    for (const c of enviados) {
      const ok = CONTEXTOS.some((ctx) => {
        try {
          return exigirSomenteLeitura(c, ctx);
        } catch {
          return false;
        }
      });
      assert.ok(ok, c);
    }
    assert.equal(t.e.caf, true);
    assert.equal(t.e.sh, null);
    assert.equal(t.e.cab, true);
    assert.equal(t.e.cra, null);
    assert.deepEqual([t.e.cf, t.e.cm], [0, 0]);
    assert.ok(t.achou);
    assert.equal(t.monitor, null, 'a escuta terminou');
  }
});

test('relatório v3 tem as seções novas, fala de AUSENTE e marca a demonstração', async () => {
  const { r, elm } = await lerDemo();
  const txt = textoRelatorio(r, elm.log);
  assert.ok(txt.includes(`RELATÓRIO DO LEITOR I-MOTION (v${VERSAO}, só leitura)`));
  for (const s of ['PASSOS', 'ADAPTADOR', 'TESTE DO ADAPTADOR', 'FALHAS (OBD padrão)', 'ESCUTA DA REDE', 'CÂMBIO: SONDA VW TP2.0', 'MOTOR: PROTOCOLOS VW', 'MOTOR: LINHA K', 'CÂMBIO: LINHA K', 'PISTAS', 'AUSENTE', 'LOG BRUTO']) {
    assert.ok(txt.includes(s), s);
  }
  assert.match(txt, /DEMONSTRAÇÃO \(dados inventados\)/);
  assert.match(txt, /P175F .*relato de fórum/);
  assert.match(txt, /P0700 — Sistema de controle do câmbio/);
  assert.match(txt, /440 \(Getriebe_1, câmbio\)/);
  assert.match(txt, /falha guardada: SIM/);
  assert.match(txt, /palavras-chave: EF 8F \(KWP2000\)/);
  assert.match(txt, /bloco 002: tipo 10 \(a=1 b=[5-7], sem fórmula confirmada\)/);
  assert.match(txt, /ATMA \(escuta por 600 ms\)/, 'o log mostra quando o adaptador só escutou');
  const p = pistas(r);
  assert.ok(p.some((x) => x.startsWith('Família embreagem')));
  assert.ok(p.some((x) => x.startsWith('P0700 no motor')));
  assert.ok(p.some((x) => x.includes('bate com a memória de falhas lida')));
  assert.ok(p.some((x) => x.includes('o câmbio não atende diagnóstico TP2.0')));
});

test('carro que não responde: para no passo 2 com motivo', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  t._obd = () => null;
  t._responder = ((orig) => (linha) => (linha.toUpperCase() === '0100' ? 'SEARCHING...\rUNABLE TO CONNECT\r\r>' : orig.call(t, linha)))(t._responder);
  const r = await lerTudo(new ELM(t));
  assert.equal(r.passos[1].estado, 'falhou');
  assert.match(r.passos[1].detalhe, /não conseguiu falar/);
  assert.equal(r.passos[2].estado, 'espera');
  assert.equal(r.passos[8].estado, 'espera');
});

test('montador TP2.0: junta pacotes, descarta repetição e pede ACK', () => {
  const m = new MontadorTP20(0x300);
  const ack = m.processar('300 B1\r300 20 00 09 5A 9B 41 42 43\r300 11 44 45 46 47\r300 11 44 45 46 47\r');
  assert.equal(ack, 2);
  assert.equal(m.repetidos, 1);
  assert.deepEqual(m.prontas[0], [0x5a, 0x9b, 0x41, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47]);
  m.processar('300 A8');
  assert.equal(m.desligou, true);
});

test('motor ao vivo: lê os 4 valores e gera CSV com vírgula decimal', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  const elm = new ELM(t);
  await lerTudo(elm, { demo: true });
  const valores = [];
  const vivo = criarAoVivo(elm, '6', { aoValor: (v) => valores.push(v) });
  const rodando = vivo.iniciar();
  await new Promise((r) => setTimeout(r, 150));
  vivo.parar();
  await rodando;
  assert.ok(vivo.amostras.length >= 1);
  assert.deepEqual([...new Set(valores.map((v) => v.nome))].sort(), ['rotação', 'temperatura do motor', 'tensão no módulo', 'velocidade']);
  const csv = paraCSV(vivo.amostras);
  assert.match(csv.split('\n')[0], /^tempo_s;rotacao_rpm/);
  assert.match(csv.split('\n')[1], /^\d+,\d;\d+;0;\d+;1\d,\d+$/);
});
