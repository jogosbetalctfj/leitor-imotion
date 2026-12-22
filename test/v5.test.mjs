// v5: linha K como no carro real com o adaptador novo (22/12/2026). O câmbio aceitou o início lento em 02
// (palavras-chave 6B 8F) e ficou calado ao 1º pedido (1A 9B com 02 no cabeçalho). A v5 procura o endereço do
// cabeçalho (02 e 18, o da norma SAE J2178 para câmbio), abre a sessão (10 89 ou 10 81) e confere o início (ATKW1).
// Todos estes testes falham na v4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ELM } from '../src/elm.js';
import { TransporteDemo } from '../src/demo-carro.js';
import { lerTudo, testarSoAdaptador, vereditoCompra } from '../src/leitura.js';
import { criarAoVivoBlocos, fonteAoVivo } from '../src/gravacao.js';
import { pistas, textoRelatorio } from '../src/relatorio.js';
import { ComandoBloqueado, exigirSomenteLeitura } from '../src/somente-leitura.js';

// O carro real como o adaptador novo viu: rede da tomada calada, motor só no OBD padrão, 12,3 V.
const REAL = {
  cambio: 'linhaK', kbK: [0x6b, 0x8f], motorK: false, motorTP20: false, cambioOBD: false, redeCalada: true,
  tensaoMv: 12300, falhasMotor: [],
};
// Hipótese da v5: o câmbio responde no endereço 18 e só entrega falhas e blocos com a sessão aberta.
const VOYAGE = { ...REAL, cabecalhoK: '18', sessaoK: true };
// O que a v4 viu: aceita o início e fica calado.
const CALADO = { ...REAL, cabecalhoK: null };

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

async function ler(opcoes) {
  const t = new TransporteDemo({ atraso: 0, ...opcoes });
  const elm = new ELM(t);
  const r = await lerTudo(elm, { demo: true, esperaK: 0 });
  return { r, elm, t };
}

const enviados = (elm, desde = 0) => elm.log.slice(desde).filter((e) => e.dir === '>').map((e) => e.texto);
const semBloqueio = (elm) => assert.ok(!elm.log.some((e) => e.dir === 'x'), 'nenhum comando foi barrado pela trava');

test('carro real: o câmbio acorda em 02 e responde no 18; lê identificação, sessão, falhas e blocos', async () => {
  const { r, elm } = await ler(VOYAGE);
  const k = r.linhaK;
  assert.equal(k.palavras, '6B 8F');
  assert.equal(k.protocolo, 'KWP2000');
  assert.equal(k.cabecalho, '18');
  assert.equal(k.endereco, '18');
  assert.match(k.identificacao, /CAMBIO DEMO/);
  assert.equal(k.sessao, '50 89');
  assert.equal(k.falhas.quantidade, 1);
  assert.ok(k.blocos.length >= 2, `${k.blocos.length} bloco(s)`);
  assert.deepEqual(k.sondas.map((x) => `${x.pedido}@${x.cabecalho}`), ['3E@02', '3E@1A', '3E@18'], 'para no 1º endereço que responde (v7: o 1A, onde o câmbio real respondeu, vem antes do 18)');
  assert.equal(r.passos[8].estado, 'ok');
  assert.match(r.passos[8].detalhe, /câmbio respondeu no endereço 18/);
  const e = enviados(elm);
  assert.ok(e.includes('ATSH8102F1') && e.includes('ATSH8118F1'));
  semBloqueio(elm);
  const p = pistas(r);
  assert.ok(p.some((x) => x.includes('acorda no endereço 02 e só responde aos pedidos no endereço 18')));
  assert.ok(!p.some((x) => x.includes('não respondeu a nenhum pedido de diagnóstico')));
});

test('câmbio calado depois do início: pista certa, sem dizer que ninguém respondeu', async () => {
  const { r } = await ler(CALADO);
  const k = r.linhaK;
  assert.equal(k.palavras, '6B 8F');
  assert.equal(k.iniciou, true);
  assert.equal(k.cabecalho, null);
  assert.equal(k.identificacao, null);
  assert.deepEqual(k.sondas.map((x) => `${x.pedido}@${x.cabecalho}`), ['3E@02', '3E@1A', '3E@18', '1A 9B@02', '1A 9B@1A', '1A 9B@18']);
  assert.equal(k.conferencia.resultado, 'completo');
  assert.deepEqual(k.tentativas.map((x) => x.baud), [10400], 'com palavras-chave a 10400, não tenta 9600');
  assert.equal(r.passos[8].estado, 'alerta');
  const p = pistas(r);
  assert.ok(p.some((x) => x.includes('respondeu ao início da linha K com as palavras-chave 6B 8F')), p.join('\n'));
  assert.ok(p.some((x) => x.includes('o início veio completo')));
  assert.ok(!p.some((x) => x.includes('Nem o motor (01) nem o câmbio (02)')), 'a v4 dizia isso com o câmbio vivo');
  assert.ok(!p.some((x) => x.includes('não respondeu a nenhum pedido de diagnóstico')));
});

test('início incompleto (ATKW1 acusa): a pista fala do fim do início', async () => {
  const { r } = await ler({ ...CALADO, inicioIncompletoK: true });
  assert.equal(r.linhaK.conferencia.resultado, 'incompleto');
  assert.ok(pistas(r).some((x) => x.includes('o fim do início não veio')));
});

test('sessão: falhas e blocos só depois do 10 89', async () => {
  const { r } = await ler({ sessaoK: true });
  const k = r.linhaK;
  assert.equal(k.cabecalho, '02');
  assert.equal(k.sessao, '50 89');
  assert.equal(k.sessaoPedido, '1089');
  assert.equal(k.falhas.quantidade, 1);
  assert.ok(k.blocos.length >= 2);
});

test('trava: sessão padrão 10 89 e 10 81 passam; programação e outras sessões não', () => {
  assert.equal(exigirSomenteLeitura('1081', 'kwp'), true);
  assert.equal(exigirSomenteLeitura('1089', 'kwp'), true);
  for (const c of ['1085', '1086', '10C0', '1083', '108900']) assert.throws(() => exigirSomenteLeitura(c, 'kwp'), ComandoBloqueado, c);
});

test('ao vivo pela linha K: mesmo endereço (18) e mesma sessão do "Ler tudo"', async () => {
  const { r, elm } = await ler(VOYAGE);
  const f = fonteAoVivo(r);
  assert.equal(f.tipo, 'linhaK');
  assert.equal(f.cabecalho, '18');
  assert.equal(f.sessao, '1089');
  const desde = elm.log.length;
  const vivo = criarAoVivoBlocos(elm, f);
  const fim = vivo.iniciar();
  await espera(700);
  vivo.parar();
  await fim;
  assert.equal(vivo.erro, null);
  assert.ok(vivo.amostras.length >= 4, `${vivo.amostras.length} leituras`);
  const e = enviados(elm, desde);
  assert.ok(e.includes('ATSH8118F1') && e.includes('1089'));
  assert.ok(!e.includes('ATSH8102F1'), 'vai direto ao endereço que respondeu');
  semBloqueio(elm);
});

test('adaptador: "1:-- 2:--" no ATKW conta como cumpre; nada fingido = Aprovado', async () => {
  const t = new TransporteDemo({ atraso: 0 });
  const r = await testarSoAdaptador(new ELM(t), { demo: true });
  const kw = r.testeAdaptador.testes.find((x) => x.id === 'KW');
  assert.equal(kw.resposta, '1:-- 2:--');
  assert.equal(kw.cumpre, true);
  assert.equal(vereditoCompra(r).aprovado, true);
  // o caso do adaptador novo na v4: 5 de 6 confirmados, o ATKW sem conclusão, nada fingido
  const t5 = ['MA', 'SH', 'CRA', 'CFCM', 'CAF0'].map((id) => ({ id, cumpre: true })).concat([{ id: 'KW', cumpre: null }]);
  const parcial = { adaptador: { versao: 'ELM327 v1.5' }, protocolo: { ok: true }, testeAdaptador: { testes: t5, tipo: 'parcial', falsos: [], texto: '5 de 6 confirmados' } };
  assert.equal(vereditoCompra(parcial).aprovado, true);
  assert.equal(vereditoCompra(parcial).titulo, 'Aprovado');
});

test('TP2.0 do motor: a mensagem fala do motor, não do câmbio', async () => {
  const { r } = await ler(VOYAGE);
  assert.match(r.motorVW.tp20.erro, /o motor não respondeu ao pedido de canal/);
  assert.match(r.tp20.erro, /o câmbio não respondeu ao pedido de canal/);
});

test('relatório: a linha K mostra as sondas, o endereço que respondeu e a sessão', async () => {
  const { r, elm } = await ler(VOYAGE);
  const txt = textoRelatorio(r, elm.log);
  assert.ok(txt.includes('- sonda 3E com 02 no cabeçalho → NO DATA'), txt);
  assert.ok(txt.includes('- sonda 3E com 18 no cabeçalho → 7E'));
  assert.ok(txt.includes('- endereço que respondeu: 18 (acorda em 02)'));
  assert.ok(txt.includes('- sessão: 50 89'));
  const calado = await ler(CALADO);
  const txt2 = textoRelatorio(calado.r, calado.elm.log);
  assert.ok(txt2.includes('- endereço que respondeu: nenhum'));
  assert.ok(txt2.includes('- conferência do início (ATKW1): completo'));
});
