// Memória da oficina, só neste celular: leituras numeradas (com apelido) e a contagem das tentativas.
// Nada daqui sai sozinho. O que a contagem manda são números, sem carro e sem dono.
import { SIMULADO, grupoDoAno } from './texto.js';

const CHAVE = 'oficina.ensaio';
const MAXIMO = 150;

// Resultados possíveis de uma tentativa. 'cancelou' não conta como falha: a pessoa fechou a lista.
export const RESULTADOS = {
  leu: 'leu',
  'carro-mudo': 'o carro não respondeu',
  'adaptador-mudo': 'o adaptador não respondeu',
  'nao-pareou': 'o celular não abriu o adaptador',
  caiu: 'caiu no meio da leitura',
};

export class Casos {
  constructor(guarda = globalThis.localStorage) {
    this.guarda = guarda;
    this.guardou = true; // false = o celular não guardou (memória cheia ou aba anônima): a tela avisa
    this.d = { proximo: 1, leituras: [], tentativas: [] };
    try {
      const lido = JSON.parse(guarda?.getItem(CHAVE) ?? 'null');
      if (lido?.leituras && lido?.tentativas && lido?.proximo) this.d = lido;
    } catch {
      /* memória ilegível: começa do zero, sem apagar o que está lá até a próxima gravação */
    }
  }

  gravar() {
    try {
      this.guarda.setItem(CHAVE, JSON.stringify(this.d));
      this.guardou = true;
    } catch {
      this.guardou = false;
    }
    return this.guardou;
  }

  novaLeitura(r, log = []) {
    const ano = grupoDoAno(r.carro?.ano); // já vem marcado quando a central informa; a oficina corrige se precisar
    const caso = { n: this.d.proximo++, quando: r.quando, apelido: '', ano, combustivel: null, queixas: [], apagou: false, enviada: false, leitura: r, log };
    this.d.leituras.unshift(caso);
    this.d.leituras.length = Math.min(this.d.leituras.length, MAXIMO);
    this.tentativa('leu', r.quando, caso.n, ano);
    return caso;
  }

  tentativa(resultado, quando = new Date().toISOString(), n = null, ano = null) {
    const t = { resultado, quando, ano, n };
    this.d.tentativas.push(t);
    this.gravar();
    return t;
  }

  mudar(n, campos) {
    const caso = this.achar(n);
    if (!caso) return null;
    Object.assign(caso, campos);
    if ('ano' in campos) {
      const t = this.d.tentativas.find((x) => x.n === n);
      if (t) t.ano = campos.ano;
    }
    this.gravar();
    return caso;
  }

  achar(n) {
    return this.d.leituras.find((c) => c.n === n) ?? null;
  }

  apagarTudo() {
    this.d = { proximo: this.d.proximo, leituras: [], tentativas: [] };
    return this.gravar();
  }

  contagem() {
    const { tentativas, leituras } = this.d;
    const por = (lista, campo) => lista.reduce((m, x) => ({ ...m, [x[campo] ?? 'ano não informado']: (m[x[campo] ?? 'ano não informado'] ?? 0) + 1 }), {});
    const leu = tentativas.filter((t) => t.resultado === 'leu');
    return {
      tentativas: tentativas.length,
      porResultado: por(tentativas, 'resultado'),
      porAno: Object.fromEntries(Object.entries(por(tentativas, 'ano')).map(([ano, total]) => [ano, { total, leu: leu.filter((t) => (t.ano ?? 'ano não informado') === ano).length }])),
      enviadas: leituras.filter((c) => c.enviada).length,
      apagou: leituras.filter((c) => c.apagou).length,
      desde: tentativas[0]?.quando ?? null,
    };
  }
}

export function textoDaContagem(c, { dia, simulado = false }) {
  const linhas = [...(simulado ? [SIMULADO] : []), `*Contagem do teste*${c.desde ? ` · desde ${dia(c.desde)}` : ''}`, `Tentativas: ${c.tentativas}`];
  for (const [r, nome] of Object.entries(RESULTADOS)) if (c.porResultado[r]) linhas.push(`• ${nome}: ${c.porResultado[r]}`);
  linhas.push('Por ano do carro:');
  for (const [ano, x] of Object.entries(c.porAno)) linhas.push(`• ${ano}: leu ${x.leu} de ${x.total}`);
  linhas.push(`Leituras enviadas: ${c.enviadas}`, `Vezes que precisou apagar falha com outro aparelho: ${c.apagou}`);
  return linhas.join('\n');
}
