// O endereço antigo não lê mais nenhum carro: só leva para o novo e devolve as leituras que ficaram no celular.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CHEGA, LEITURAS, NOVO, arquivoDa, deveParar, leiturasDaqui, nomeDaLeitura } from '../mudou.js';

const raiz = new URL('../', import.meta.url);
const ler = (arquivo) => readFileSync(new URL(arquivo, raiz), 'utf8');
const memoria = (coisas = {}) => ({ getItem: (chave) => coisas[chave] ?? null, setItem: (chave, valor) => void (coisas[chave] = valor), coisas });
const caso = (n, mais = {}) => ({ n, quando: '2026-01-05T12:30:00.000Z', apelido: '', leitura: { carro: { marca: 'Marca', ano: 2016 } }, log: [{ dir: '>', texto: '0100' }], ...mais });

test('a página da raiz, a da oficina e a do endereço que não existe são a mesma placa', () => {
  const placa = ler('index.html');
  for (const outra of ['oficina/index.html', '404.html']) assert.equal(ler(outra), placa, outra);
  assert.deepEqual([...placa.matchAll(/<a [^>]*href="([^"]+)"/g)].map((m) => m[1]), [NOVO], 'um link só');
  assert.match(placa, /name="robots" content="noindex"/);
});

test('nenhum script das versões antigas continua publicado', () => {
  const publicados = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: raiz, encoding: 'utf8' }).split('\n').filter((a) => /\.(js|html|css)$/.test(a));
  assert.deepEqual(publicados.sort(), ['404.html', 'index.html', 'mudou.css', 'mudou.js', 'oficina/index.html']);
  for (const arquivo of publicados) assert.doesNotMatch(ler(arquivo), /navigator\.serial|requestPort|bluetooth/i, arquivo);
});

test('sem leitura guardada, ou com ela já guardada em outro lugar, vai direto', () => {
  assert.equal(deveParar(memoria()), false);
  assert.equal(deveParar(memoria({ [LEITURAS]: JSON.stringify({ proximo: 1, leituras: [], tentativas: [] }) })), false);
  assert.equal(deveParar(memoria({ [LEITURAS]: '{estragado' })), false);
  assert.equal(deveParar(memoria({ [LEITURAS]: JSON.stringify({ leituras: 'não é lista' }) })), false);
  assert.equal(deveParar({ getItem() { throw new Error('memória fechada'); } }), false);
  const guarda = memoria({ [LEITURAS]: JSON.stringify({ leituras: [caso(3)] }) });
  assert.equal(deveParar(guarda), true);
  guarda.setItem(CHEGA, 'sim');
  assert.equal(deveParar(guarda), false);
  assert.equal(leiturasDaqui(guarda).length, 1, 'e nada foi apagado');
});

test('cada leitura sai com nome de gente e inteira, com a conversa', () => {
  const guarda = memoria({ [LEITURAS]: JSON.stringify({ leituras: [caso(12), caso(3, { apelido: 'Carro do teste' }), caso(1, { leitura: {} }), { n: 9 }, null] }) });
  const nomes = leiturasDaqui(guarda).map(nomeDaLeitura);
  assert.match(nomes[0], /^Leitura 012 · \d\d\/\d\d\/2026 \d\d:\d\d · Marca 2016$/);
  assert.match(nomes[1], / · Carro do teste$/);
  assert.match(nomes[2], / · carro que não disse quem é$/);
  assert.equal(nomes.length, 3, 'o que não é leitura fica de fora');
  const { nome, texto } = arquivoDa(leiturasDaqui(guarda)[0]);
  assert.equal(nome, 'leitura-antiga-012.txt');
  assert.deepEqual(JSON.parse(texto), caso(12));
});
