// v6: o câmbio do carro real aceitou o início da linha K até o fim (conferência ATKW1 completa) e ficou calado
// aos 4 pedidos da v5 (3E e 1A 9B, com 02 e 18 no cabeçalho), todos feitos logo depois do início (22/12/2026).
// A v6 faz uma busca em rodadas: início sozinho (ATSI) com pausa de 0,5 s, pergunta para todos (C1 33 F1),
// sessão antes de tudo, outras identificações e a faixa de câmbio 18 a 1F. E o teste do adaptador espera
// mais pelo NO DATA do pedido ao 7E1. Todos estes testes falham na v5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { VERSAO, lerTudo, testarSoAdaptador, vereditoCompra } from '../src/leitura.js';
import { criarAoVivoBlocos, fonteAoVivo } from '../src/gravacao.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';
import { ComandoBloqueado, exigirSomenteLeitura } from '../src/somente-leitura.js';

// O carro real como o adaptador novo viu: rede da tomada calada, motor só no OBD padrão, câmbio acorda em 02.
const REAL = {
  cambio: 'linhaK', kbK: [0x6b, 0x8f], motorK: false, motorTP20: false, cambioOBD: false, redeCalada: true,
  tensaoMv: 12100, falhasMotor: [],
};
const CALADO = { ...REAL, cabecalhoK: null };
// Hipóteses da v6 (dados inventados):
const PAUSA = { ...REAL, cabecalhoK: '02', pausaK: 300, sessaoK: true }; // pedido cedo demais estraga a sessão
const FUNCIONAL = { ...REAL, cabecalhoK: '1C', funcionalK: true }; // outro endereço, revelado pela pergunta para todos
const SESSAO = { ...REAL, cabecalhoK: '02', exigeSessaoK: true }; // nada antes do 10 81 / 10 89

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function ler(opcoes) {
  const t = new TransporteDemo({ atraso: 0, ...opcoes });
  const elm = new ELM(t);
  const r = await lerTudo(elm, { demo: true, esperaK: 0 });
  return { r, elm, t };
}

const enviados = (elm, desde = 0) => elm.log.slice(desde).filter((e) => e.dir === '>').map((e) => e.texto);
const semBloqueio = (elm) => assert.ok(!elm.log.some((e) => e.dir === 'x'), 'nenhum comando foi barrado pela trava');
const sondas = (xs) => xs.map((x) => `${x.pedido}@${x.cabecalho}`);

test('versão 6 ou mais nova', () => {
  assert.ok(Number(VERSAO) >= 6, VERSAO);
});

test('pausa: calado logo depois do início, responde com o ATSI e 0,5 s de pausa; lê tudo', async () => {
  const { r, elm } = await ler(PAUSA);
  const k = r.linhaK;
  assert.deepEqual(sondas(k.sondas), ['3E@02', '3E@1A', '3E@18', '1A 9B@02', '1A 9B@1A', '1A 9B@18'], 'a 1ª tentativa fica calada (v7: com o 1A)');
  assert.ok(k.sondas.every((x) => x.resposta === 'NO DATA'));
  assert.equal(k.cabecalho, '02');
  assert.deepEqual(k.busca.achou, { cab: '02', pedido: '3E', cabecalho: '02', rodada: 1 });
  assert.equal(k.busca.pausa, 500);
  assert.equal(k.busca.semSI, false);
  assert.match(k.identificacao, /CAMBIO DEMO/);
  assert.equal(k.sessao, '50 89');
  assert.equal(k.falhas.quantidade, 1);
  assert.ok(k.blocos.length >= 2, `${k.blocos.length} bloco(s)`);
  assert.equal(k.conferencia.resultado, 'completo');
  assert.deepEqual(k.tentativas.map((x) => [x.baud, Boolean(x.busca)]), [[10400, false], [10400, true]]);
  const e = enviados(elm);
  assert.ok(e.includes('ATSI') && e.includes('ATKW1'));
  assert.equal(e.filter((x) => x === 'ATSI').length, 1, 'para na 1ª rodada que responde');
  semBloqueio(elm);
  assert.equal(r.passos[8].estado, 'ok');
  assert.match(r.passos[8].detalhe, /achado na busca da v6: cabeçalho 02, pedido 3E, pausa de 500 ms/);
  const p = pistas(r);
  assert.ok(p.some((x) => x.includes('o que mudou desde a v5 foi a pausa depois do início')), p.join('\n'));
  assert.ok(!p.some((x) => x.includes('respondeu ao início da linha K com as palavras-chave')), 'não é mais "só o início"');
});

test('pergunta para todos: o câmbio se revela no 1C; o resto da leitura vai direto a ele', async () => {
  const { r, elm } = await ler(FUNCIONAL);
  const k = r.linhaK;
  assert.equal(k.cabecalho, '1C');
  assert.equal(k.endereco, '1C');
  assert.deepEqual(k.busca.achou, { cab: 'funcional', pedido: '3E', cabecalho: '1C', rodada: 2 });
  assert.equal(k.busca.sondas.length, 8, '7 pedidos calados na rodada 1 e a pergunta para todos na 2');
  assert.match(k.identificacao, /CAMBIO DEMO/);
  const e = enviados(elm);
  const i = e.indexOf('ATSHC133F1');
  assert.ok(i > 0, 'fez a pergunta para todos');
  assert.ok(e.indexOf('ATSH811CF1') > i, 'depois pergunta só ao endereço que respondeu');
  semBloqueio(elm);
  const p = pistas(r);
  assert.ok(p.some((x) => x.includes('respondeu à pergunta para todos (cabeçalho C1 33 F1, pedido 3E) e se apresentou no endereço 1C')), p.join('\n'));
  assert.ok(p.some((x) => x.includes('acorda no endereço 02 e só responde aos pedidos no endereço 1C (na faixa da norma SAE J2178 para câmbio, 18 a 1F)')));
});

test('sessão primeiro: ignora o 3E, responde ao 10 81 e segue com a sessão aberta', async () => {
  const { r } = await ler(SESSAO);
  const k = r.linhaK;
  assert.equal(k.cabecalho, '02');
  assert.deepEqual(k.busca.achou, { cab: '02', pedido: '1081', cabecalho: '02', rodada: 1 });
  assert.deepEqual(sondas(k.busca.sondas), ['3E@02', '10 81@02']);
  assert.equal(k.sessao, '50 81');
  assert.equal(k.sessaoPedido, '1081');
  assert.match(k.identificacao, /CAMBIO DEMO/);
  assert.equal(k.falhas.quantidade, 1);
  assert.ok(pistas(r).some((x) => x.includes('só conversa depois de abrir a sessão de diagnóstico')));
});

test('calado: 20 pedidos em 4 rodadas, nenhum responde; o relatório aponta cabo KKL e cabo Y', async () => {
  const { r, elm } = await ler(CALADO);
  const k = r.linhaK;
  assert.equal(k.cabecalho, null);
  assert.equal(k.busca.achou, null);
  assert.equal(k.busca.rodadas, 4);
  assert.equal(k.busca.sondas.length, 20);
  assert.deepEqual([...new Set(k.busca.sondas.map((x) => x.cabecalho))], ['02', 'funcional', '18', '19', '1A', '1B', '1C', '1D', '1E', '1F', '10']);
  assert.deepEqual(sondas(k.sondas), ['3E@02', '3E@1A', '3E@18', '1A 9B@02', '1A 9B@1A', '1A 9B@18'], 'as sondas da 1ª tentativa continuam no relatório');
  assert.equal(k.conferencia.resultado, 'completo');
  assert.deepEqual(k.tentativas.map((x) => x.baud), [10400]);
  assert.equal(enviados(elm).filter((x) => x === 'ATSI').length, 4);
  semBloqueio(elm);
  assert.equal(r.passos[8].estado, 'alerta');
  assert.match(r.passos[8].detalhe, /busca da v6: 20 pedido\(s\) em 4 rodada\(s\), nenhum respondeu/);
  const p = pistas(r);
  assert.ok(p.some((x) => x.includes('respondeu ao início da linha K com as palavras-chave 6B 8F')));
  assert.ok(p.some((x) => x.includes('o início veio completo')));
  const b = p.find((x) => x.includes('A busca da v6 fez 20 pedidos em 4 rodada(s)'));
  assert.ok(b, p.join('\n'));
  assert.match(b, /cabo KKL/);
  assert.match(b, /cabo Y/);
  assert.match(b, /endereços 02, 18, 19, 1A, 1B, 1C, 1D, 1E, 1F e 10, a pergunta para todos/);
  const txt = textoRelatorio(r, elm.log);
  assert.ok(txt.includes('- busca da v6: 4 rodada(s), pausa de 500 ms depois do início → nenhuma resposta'), txt);
  assert.ok(txt.includes('  - rodada 2: 3E com C1 33 F1 (para todos) → NO DATA'));
  assert.ok(txt.includes('  - rodada 4: 3E com 10 no cabeçalho → NO DATA'));
});

test('adaptador sem ATSI: o 1º pedido faz o início e a pausa vem logo depois', async () => {
  const { r, elm } = await ler({ ...CALADO, semSIK: true });
  const k = r.linhaK;
  assert.equal(k.busca.semSI, true);
  assert.equal(k.busca.rodadas, 4);
  assert.equal(k.busca.sondas.length, 20);
  assert.equal(k.conferencia.resultado, 'completo', 'a conferência vem do início feito pelo 1º pedido');
  semBloqueio(elm);
  assert.ok(pistas(r).some((x) => x.includes('o adaptador não aceitou o ATSI')));
  assert.ok(textoRelatorio(r, elm.log).includes('(adaptador sem ATSI: pausa depois do 1º pedido)'));
});

test('ATSI com erro: a rodada não desiste, refaz o início pelo 1º pedido', async () => {
  const { r } = await ler({ ...SESSAO, siErroK: true });
  const k = r.linhaK;
  assert.match(k.busca.siFalhou, /ERROR/);
  assert.equal(k.cabecalho, '02');
  assert.equal(k.busca.achou.pedido, '1081');
});

test('a busca só roda se a 1ª tentativa ficar calada', async () => {
  const { r, elm } = await ler({ ...REAL, cabecalhoK: '18', sessaoK: true });
  assert.equal(r.linhaK.cabecalho, '18');
  assert.equal(r.linhaK.busca, undefined);
  assert.ok(!enviados(elm).includes('ATSI'));
});

// O ELM327 real em modo automático: um pedido que ninguém responde faz ele refazer a busca do protocolo, e o
// NO DATA demora (no carro, mais de 3 s no pedido ao 7E1 do teste do adaptador, em 22/12/2026).
class AdaptadorQueRebusca extends TransporteDemo {
  _responder(linha) {
    const r = super._responder(linha);
    if (linha.replace(/\s+/g, '').toUpperCase() === '0100' && this.e.sh === '7E1' && r.includes('NO DATA')) this.atrasarMs = 4000;
    return r;
  }

  _emitir(texto, opcoes) {
    const ms = this.atrasarMs;
    this.atrasarMs = 0;
    if (ms) this.saida = this.saida.then(() => new Promise((ok) => setTimeout(ok, ms)));
    return super._emitir(texto, opcoes);
  }
}

test('teste do adaptador: NO DATA depois da nova busca de protocolo (4 s) ainda conta como cumpre', async () => {
  const t = new AdaptadorQueRebusca({ atraso: 0, cambioOBD: false });
  const r = await testarSoAdaptador(new ELM(t), { demo: true });
  const sh = r.testeAdaptador.testes.find((x) => x.id === 'SH');
  assert.equal(sh.cumpre, true, sh.detalhe);
  assert.equal(vereditoCompra(r).titulo, 'Aprovado');
});

test('trava: ATSI e a pergunta para todos passam; mudar a mensagem de manter conexão, o tempo dela e a memória do adaptador, não', () => {
  assert.equal(exigirSomenteLeitura('ATSI'), true);
  assert.equal(exigirSomenteLeitura('ATSHC133F1'), true);
  for (const c of ['1A80', '1A90', '1A91', '1081']) assert.equal(exigirSomenteLeitura(c, 'kwp'), true, c);
  for (const c of ['ATWMC133F13E', 'ATSW00', 'ATPP0CSV0F', 'ATPP0CON', 'ATFI']) assert.throws(() => exigirSomenteLeitura(c), ComandoBloqueado, c);
});

test('ao vivo pela linha K repete o jeito que achou o câmbio (ATSI, pausa, cabeçalho)', async () => {
  const { r, elm } = await ler(PAUSA);
  const f = fonteAoVivo(r);
  assert.equal(f.tipo, 'linhaK');
  assert.equal(f.pausa, 500);
  assert.deepEqual(f.pares, [['02', '3E']]);
  assert.equal(f.sessao, '1089');
  const desde = elm.log.length;
  const vivo = criarAoVivoBlocos(elm, f);
  const fim = vivo.iniciar();
  await espera(1500);
  vivo.parar();
  await fim;
  assert.equal(vivo.erro, null);
  assert.ok(vivo.amostras.length >= 2, `${vivo.amostras.length} leituras`);
  assert.ok(enviados(elm, desde).includes('ATSI'));
  semBloqueio(elm);
});

test('relatório: a busca aparece rodada por rodada, com o que respondeu', async () => {
  const { r, elm } = await ler(PAUSA);
  const txt = textoRelatorio(r, elm.log);
  assert.ok(txt.includes('- busca da v6: 1 rodada(s), pausa de 500 ms depois do início → respondeu na rodada 1: 02 no cabeçalho, pedido 3E'), txt);
  assert.ok(txt.includes('  - rodada 1: 3E com 02 no cabeçalho → 7E'));
  assert.ok(txt.includes('- sonda 3E com 02 no cabeçalho → NO DATA'), 'a 1ª tentativa continua');
  assert.ok(txt.includes('- endereço que respondeu: 02'));
  assert.ok(txt.includes('- conferência do início (ATKW1): completo'));
});
