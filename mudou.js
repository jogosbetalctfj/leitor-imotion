// O leitor tem um endereço só, e não é este. Quem chega pelo endereço antigo vai direto para o novo. A única parada é para quem fez leituras aqui: elas
// moram só neste celular, e a pessoa pode baixar cada uma antes de seguir. Nada é apagado e nada sai daqui sozinho.
export const NOVO = 'https://leitor.jogosbetalctfj.workers.dev/';
export const LEITURAS = 'oficina.ensaio'; // onde a página antiga guardava as leituras
export const CHEGA = 'mudou.ja-guardei';

export function leiturasDaqui(guarda) {
  try {
    const { leituras } = JSON.parse(guarda.getItem(LEITURAS)) ?? {};
    return Array.isArray(leituras) ? leituras.filter((c) => c?.leitura && Number.isInteger(c.n)) : [];
  } catch {
    return []; // memória fechada ou ilegível: não há o que mostrar
  }
}

export function deveParar(guarda) {
  try {
    return leiturasDaqui(guarda).length > 0 && guarda.getItem(CHEGA) !== 'sim';
  } catch {
    return false;
  }
}

const doisDigitos = (n) => String(n).padStart(2, '0');
function quando(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'sem data' : `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}/${d.getFullYear()} ${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

export function nomeDaLeitura({ n, quando: iso, apelido, leitura }) {
  const { marca, modelo, ano } = leitura.carro ?? {};
  const carro = apelido || [marca, modelo, ano].filter(Boolean).join(' ') || 'carro que não disse quem é';
  return `Leitura ${String(n).padStart(3, '0')} · ${quando(iso)} · ${carro}`;
}

export const arquivoDa = (caso) => ({ nome: `leitura-antiga-${String(caso.n).padStart(3, '0')}.txt`, texto: JSON.stringify(caso, null, 1) });

function mostrar(documento, guarda) {
  const lista = documento.querySelector('#leituras ul');
  for (const caso of leiturasDaqui(guarda)) {
    const { nome, texto } = arquivoDa(caso);
    const link = Object.assign(documento.createElement('a'), { textContent: 'Baixar', download: nome, href: URL.createObjectURL(new Blob([texto], { type: 'text/plain;charset=utf-8' })) });
    const linha = documento.createElement('li');
    linha.append(Object.assign(documento.createElement('span'), { textContent: nomeDaLeitura(caso) }), link);
    lista.append(linha);
  }
  documento.querySelector('#chega').onclick = () => {
    guarda.setItem(CHEGA, 'sim');
    location.replace(NOVO);
  };
  documento.querySelector('#leituras').hidden = false;
}

if (typeof document !== 'undefined') {
  let guarda = null;
  try {
    guarda = localStorage;
  } catch {
    /* navegador que não deixa guardar nada: não há leitura antiga aqui */
  }
  if (guarda && deveParar(guarda)) mostrar(document, guarda);
  else location.replace(NOVO);
}
