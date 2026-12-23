// Peças da tela. Montam tudo por elemento, nunca por texto com HTML: nome que vem do carro ou do dono não vira código na página.
import { num, valor } from './formato.js';
import { fonte } from './saber/fontes.js';

export const $ = (id) => document.getElementById(id);

// el('p', 'apoio', 'texto', outroElemento, false && 'some'): o que é vazio, nulo ou falso fica de fora.
const cheios = (dentro) => dentro.flat(Infinity).filter((x) => x || x === 0);
export function el(tag, classe = '', ...dentro) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  e.append(...cheios(dentro));
  return e;
}
// Troca o que há num lugar da página, com a mesma regra. Lugar vazio some.
export function preencher(id, ...dentro) {
  $(id).replaceChildren(...cheios(dentro));
  $(id).hidden = !$(id).childNodes.length;
}

export const par = (nome, texto) => el('div', '', el('dt', '', nome), el('dd', '', texto));
export const parDoSensor = (s) => par(s.nome, valor(s));

export function botao(texto, classe, aoTocar) {
  const b = el('button', classe, texto);
  b.type = 'button';
  b.onclick = aoTocar;
  return b;
}

export function dobra(titulo, ...conteudo) {
  return el('details', 'dobra dentro', el('summary', '', titulo), ...conteudo);
}

// Frase nossa, sem fonte aberta, leva asterisco: a tela diz o que é de quem.
const frase = (x) => (x.nossa ? [x.texto, el('span', 'nossa', ' *')] : x);
export const lista = (itens, classe = 'lista', tag = 'ul') => el(tag, classe, itens.map((x) => el('li', '', frase(x))));

// De onde veio o que está escrito, com o caminho até lá. temNossa: há frase com asterisco por perto.
export function fontes(ids, temNossa = false) {
  const links = ids.map(fonte).filter(Boolean).map((f) => Object.assign(el('a', '', `${f.nome}, ${f.data || 'sem data'}`), { href: f.url, target: '_blank', rel: 'noopener' }));
  if (!links.length && !temNossa) return null;
  return el('p', 'fontes', links.length > 0 && ['Fontes: ', links.flatMap((a, i) => (i ? [' · ', a] : [a])), '. '], temNossa && '* Conclusão nossa, sem fonte aberta.');
}

// Um subtítulo com a lista dele. Vazia, não aparece.
export const trecho = (titulo, itens) => (itens?.length ? el('div', 'trecho', el('h4', '', titulo), lista(itens)) : null);

// A resposta refaz a página acima do botão. Ele fica onde o dedo está. A caixa de mandar rola sozinha, não a página.
export function semPular(b, fazer) {
  const antes = b.getBoundingClientRect().top;
  fazer();
  if (!b.closest('dialog')) scrollBy({ top: b.getBoundingClientRect().top - antes, behavior: 'instant' });
}

// Uma linha de etiquetas de toque. varias: pode marcar mais de uma; sem isso, tocar de novo desmarca.
export function pergunta(titulo, opcoes, obter, mudar, { apoio, varias } = {}) {
  const lg = el('legend', '', titulo, apoio && [' ', el('small', '', apoio)]);
  const fila = el('div', 'opcoes');
  const marcada = (o) => (varias ? obter().includes(o) : obter() === o);
  const pintar = () => [...fila.children].forEach((b) => b.setAttribute('aria-pressed', String(marcada(b.textContent)))); // o texto do botão é a própria resposta
  for (const o of opcoes) {
    fila.append(botao(o, 'opcao', (ev) => semPular(ev.currentTarget, () => {
      if (varias) mudar(marcada(o) ? obter().filter((x) => x !== o) : [...obter(), o]);
      else mudar(marcada(o) ? null : o);
      pintar();
    })));
  }
  pintar();
  const g = el('fieldset', 'pergunta', lg, fila);
  g.repintar = pintar; // quando a resposta muda por outro caminho ("é o mesmo carro")
  return g;
}

// A régua: a faixa normal em verde e o ponteiro onde o valor caiu. O número e a palavra ao lado já dizem tudo; o desenho só ajuda.
export function regua({ valor: v, min, max, de, ate, un, casas = 0, sinal }) {
  const em = (x) => `${((Math.min(max, Math.max(min, x)) - min) / (max - min)) * 100}%`;
  const escrever = (x) => valor({ valor: x, un, casas: Number.isInteger(x) ? 0 : casas, sinal }).replace('-', '−');
  const r = el('div', 'regua', el('i', 'normal'), el('i', 'ponteiro'), el('span', 'de', escrever(de)), el('span', 'ate', escrever(ate)));
  r.setAttribute('role', 'img');
  r.setAttribute('aria-label', `${escrever(v)}, e o normal vai de ${escrever(de)} a ${escrever(ate)}`);
  for (const [nome, x] of [['--de', de], ['--ate', ate], ['--valor', v]]) r.style.setProperty(nome, em(x));
  return r;
}

// Quantas queimas falharam em cada cilindro, na conta do próprio carro.
export function barras(contas) {
  const maior = Math.max(1, ...contas.map((c) => c.n));
  return el('dl', 'barras', contas.map((c) => {
    const linha = el('div', '', el('dt', '', `cilindro ${c.cilindro}`), el('dd', '', el('i', ''), el('b', '', num(c.n))));
    linha.style.setProperty('--parte', String(c.n / maior));
    return linha;
  }));
}
