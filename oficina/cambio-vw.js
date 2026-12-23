// O câmbio I-Motion da Volkswagen, lido junto com o motor. O módulo dele não aparece no OBD padrão: responde pela linha K,
// acordado no endereço 02 e ouvido no 1A (visto num Voyage 2015, módulo Marelli C348V). O up! e os mais novos podem responder pela rede CAN.
// Só leitura: identificação, falhas e cinco blocos de medição. Aproveita as peças do leitor principal e não mexe nelas.
import { TempoEsgotado } from '../src/elm.js';
import { perfilDoModulo } from '../src/gravacao.js';
import { PEDIDOS_FALHAS_K, abrirLinhaK, sondarUDS } from '../src/leitura.js';
import { analisar, ascii, estadoKWP, lerBlocoKWP, lerDTCsKWP } from '../src/protocolo.js';
import { ULTIMO_IMOTION } from './saber/cambio.js';

// Vale a pena procurar? Depois do último ano-modelo de cada um, o câmbio que responder é outro: o Gol e o Voyage 2019 já são automáticos comuns.
// Modelo que a tabela não conhece entra: melhor perder 5 segundos que o defeito.
export function podeTerIMotion(carro) {
  const { marca, modelo, ano } = carro ?? {};
  const ultimo = modelo ? ULTIMO_IMOTION.find(([m]) => m.test(modelo))?.[1] : 2019;
  return marca === 'Volkswagen' && Boolean(ultimo) && (ano == null || (ano >= 2009 && ano <= ultimo));
}

// Que câmbio respondeu? Vale o que o módulo diz de si e, sem isso, o modelo do carro. null: é outro câmbio, automático comum ou DSG.
const DO_IMOTION = /C348|SQ ?200|0C3 ?927|\bASG\b/i;
function qualCambio(identificacao, modelo) {
  if (/up!/.test(modelo ?? '') || /SQ ?100/i.test(identificacao ?? '')) return 'sq100';
  return DO_IMOTION.test(identificacao ?? '') || ULTIMO_IMOTION.some(([m]) => m.test(modelo ?? '')) ? 'imotion' : null;
}

// Só valem para o módulo que já lemos num carro de verdade. O que cada campo mede é conclusão nossa, tirada dos testes com ele.
const numero = (campos, i) => (typeof campos[i]?.valor === 'number' ? campos[i].valor : null);
const comUnidade = (campos, un) => campos.find((c) => c.un === un)?.valor ?? null;
const VALORES = [
  { bloco: 7, id: 'pressao', nome: 'pressão do óleo do robô', un: 'bar', ler: (c) => comUnidade(c, 'bar') },
  { bloco: 7, id: 'temperatura', nome: 'temperatura no câmbio', un: '°C', ler: (c) => comUnidade(c, '°C') },
  { bloco: 8, id: 'valvula', nome: 'corrente na válvula da embreagem', un: 'A', casas: 2, ler: (c) => numero(c, 3) },
  { bloco: 11, id: 'embreagem', nome: 'posição da embreagem', un: '', ler: (c) => numero(c, 2) },
  { bloco: 20, id: 'tensao', nome: 'tensão no módulo do câmbio', un: 'V', casas: 1, ler: (c) => comUnidade(c, 'V') },
];

// Um pedido, com o tempo esgotado contado como silêncio. A ligação perdida sobe para quem chamou.
export async function tentar(elm, cmd, opcoes) {
  try {
    return await elm.enviar(cmd, opcoes);
  } catch (e) {
    if (e instanceof TempoEsgotado) return '';
    throw e;
  }
}

// Estado de uma falha em UDS (ISO 14229): bit 0 = falhando agora, bit 2 = pendente, bit 3 = confirmada. Sem nenhum dos três não é falha:
// há módulo que manda a lista inteira do que sabe testar, com "ainda não testei".
export const estadoUDS = (status) => {
  const b = parseInt(status, 16);
  return b & 1 ? 'presente agora' : b & 4 ? 'pendente' : b & 8 ? 'guardada' : 'sem falha';
};

// Um módulo da Volkswagen pela linha K: acorda, diz quem é e dá as falhas. pedir(cmd) segue conversando com ele; quem chamou encerra (ATPC).
// → { estado: 'lido', identificacao, falhas, pedir }, com falhas como lerDTCsKWP as devolve, ou { estado: 'calado' ou 'não respondeu', palavras, erro }.
export async function lerPelaLinhaK(elm, onde) {
  const k = await abrirLinhaK(elm, onde);
  if (!k.cabecalho) return { estado: k.iniciou ? 'calado' : 'não respondeu', palavras: k.palavras, erro: k.erro };
  const pedir = async (cmd) => analisar(await tentar(elm, cmd, { ctx: 'kwp', timeout: 5000 }), '4').quadros.find((q) => q.id === k.origem && q.bytes.length)?.bytes ?? null;
  const id = k.respostaId ?? (await pedir('1A9B'));
  const identificacao = id?.[0] === 0x5a ? ascii(id.slice(2)).replace(/\s+/g, ' ') : null;
  await pedir('1089'); // sessão de diagnóstico da VW: sem ela, há módulo que recusa falhas e blocos
  for (const p of PEDIDOS_FALHAS_K) {
    const f = await pedir(p);
    if ([0x58, 0x57, 0x53].includes(f?.[0])) return { estado: 'lido', identificacao, falhas: lerDTCsKWP(f), pedir };
  }
  return { estado: 'lido', identificacao, falhas: null, pedir };
}

// → { estado, sistema, caminho, identificacao, falhas, valores }. estado: 'lido', 'calado' (acordou e não respondeu) ou 'não respondeu'.
// falhas: null = AUSENTE (o módulo não deu a lista); lista vazia = nenhuma falha guardada.
export async function lerCambioVW(elm, { can = false, modelo = null } = {}) {
  const c = { estado: 'não respondeu', sistema: null, caminho: null, identificacao: null, falhas: null, valores: [] };
  if (can) {
    const u = await sondarUDS(elm);
    if (u.fala) {
      const falhas = u.falhas?.map(({ codigo, status }) => ({ codigo: codigo.slice(0, 5), status, situacao: estadoUDS(status) })) ?? null;
      const identificacao = u.itens.map((i) => i.valor).filter(Boolean).join(' ') || null;
      return Object.assign(c, { estado: 'lido', sistema: qualCambio(identificacao, modelo), caminho: 'rede CAN', identificacao, falhas });
    }
  }
  try {
    const k = await lerPelaLinhaK(elm, { endereco: 0x02 });
    if (k.estado !== 'lido') return Object.assign(c, { estado: k.estado });
    const falhas = k.falhas?.map((x) => ({ codigo: x.sae, status: x.status, situacao: estadoKWP(x.status)?.situacao ?? null })) ?? null;
    Object.assign(c, { estado: 'lido', caminho: 'linha K', identificacao: k.identificacao, sistema: qualCambio(k.identificacao, modelo), falhas });
    if (perfilDoModulo(c.identificacao)) {
      const blocos = new Map();
      for (const n of new Set(VALORES.map((v) => v.bloco))) blocos.set(n, lerBlocoKWP(await k.pedir(`21${n.toString(16).toUpperCase().padStart(2, '0')}`))?.campos ?? []);
      for (const { bloco, ler, ...v } of VALORES) {
        const valor = ler(blocos.get(bloco));
        if (valor !== null) c.valores.push({ ...v, valor });
      }
    }
  } finally {
    await tentar(elm, 'ATPC').catch(() => ''); // encerra a conversa com o câmbio, mesmo que ela tenha parado no meio
  }
  return c;
}
