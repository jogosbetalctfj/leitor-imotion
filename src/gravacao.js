// v4: câmbio ao vivo por qualquer caminho que funcionou no "Ler tudo", com marcador do momento da falha.
// - 'rede': o que o câmbio manda ao painel (0x440/0x540), pela escuta (ver escuta.js).
// - 'tp20' ou 'linhaK': pelo DIAGNÓSTICO, lendo em ciclo os blocos de medição do câmbio (21 xx).
//   Serve quando a tomada OBD não mostra a rede do câmbio (por exemplo, se o painel faz de portão).
// Só leitura: sessão padrão (10 89), identificação (1A 9B) e blocos de medição (21 xx), como no "Ler tudo".
import { CanalTP20 } from './tp20.js';
import { analisar, ehCAN11, hex2, hexBytes, lerBlocoKWP, lerDTCsKWP } from './protocolo.js';
import { TempoEsgotado } from './elm.js';
import { comprovado, cumpre, fingidos } from './adaptador.js';
import { abrirLinhaK, lista, voltarAoNormal } from './leitura.js';

async function tentar(elm, cmd, opcoes) {
  try {
    return await elm.enviar(cmd, opcoes);
  } catch (e) {
    if (e instanceof TempoEsgotado) return '';
    throw e;
  }
}

const num = (x) => (typeof x === 'number' ? x.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : String(x));

// Um campo de bloco de medição: valor com unidade, texto (letras), ou o tipo cru quando a fórmula não é conhecida.
export const textoCampo = (c) =>
  'valor' in c ? `${num(c.valor)}${c.un ? ` ${c.un}` : ''}` : 'texto' in c ? c.texto : `tipo ${hex2(c.tipo)} (a=${c.a} b=${c.b})`;

// Como escutar o câmbio com este adaptador: 'ma' (ATMA), 'carona' (pedido OBD com filtro) ou null (não dá).
export function modoEscuta(r) {
  const t = r?.testeAdaptador;
  if (!t) return 'ma';
  if (cumpre(t, 'MA') && !(r.escuta?.naoEscuta && r.escuta?.modo === 'ma')) return 'ma';
  if (comprovado(t, 'CRA', 'CAF0')) return 'carona';
  return null;
}

// v7: até 6 blocos para o ao vivo. Primeiro, até 4 com mais campos de unidade física (bar, A, °C, rpm...);
// depois, até 2 com mais letras (alavanca e marcha: no câmbio Marelli da v6 elas mudaram ao engatar);
// o resto, os que têm números. Empate: o de número menor. Sem fórmula nenhuma (como na v6), ficam os primeiros.
// Quem usa pode trocar a lista na tela.
// v7.1: a pessoa pode escolher até 8 (cada bloco a mais deixa a volta uns 0,3 s mais lenta); o site sugere 6.
export const MAX_BLOCOS_VIVO = 8;
export const SUGESTAO_BLOCOS_VIVO = 6;
const contar = (b, f) => (b.campos ?? []).filter(f).length;
const fisicos = (b) => contar(b, (c) => 'valor' in c && c.un);
const letras = (b) => contar(b, (c) => 'texto' in c && c.tipo === 0x11);
const numeros = (b) => contar(b, (c) => 'valor' in c && !c.un);
export function escolherBlocos(blocos, max = SUGESTAO_BLOCOS_VIVO) {
  const fica = [];
  const pegar = (nota, quantos) => {
    const ordem = blocos.filter((b) => !fica.includes(b.bloco) && nota(b) > 0).sort((x, y) => nota(y) - nota(x) || x.bloco - y.bloco);
    for (const b of ordem.slice(0, Math.max(0, Math.min(quantos, max - fica.length)))) fica.push(b.bloco);
  };
  pegar((b) => (fisicos(b) ? fisicos(b) * 10 + numeros(b) + letras(b) : 0), 4);
  pegar(letras, 2);
  pegar((b) => numeros(b) + letras(b) + fisicos(b), max);
  pegar(() => 1, max); // nada com fórmula: os primeiros, em ordem
  return fica.sort((x, y) => x - y);
}

// v7.2: blocos sugeridos para câmbios conhecidos, pela identificação lida no "Ler tudo". Valem só os que
// responderam; com menos de 3 deles, fica a escolha automática. A pessoa continua podendo trocar.
// Marelli C348V (I-Motion, peça 0C3 927 735): nos testes de 22/12/2026, a escolha automática deixou de fora a
// pressão e os blocos com números e rotações que podem ser a posição da embreagem e o eixo do câmbio (INFERÊNCIA).
export const PERFIS_BLOCOS = [
  {
    nome: 'Magneti Marelli C348V (I-Motion)',
    casa: /0C3927735|MARELLIC348V/,
    blocos: [5, 7, 8, 10, 11, 22, 26, 28],
    porque: 'rotação e alavanca (5), pressão (7), correntes (8), números que podem ser a posição da embreagem (10, 11, 28) e rotações (22, 26)',
  },
];
export function perfilDoModulo(identificacao) {
  const id = String(identificacao ?? '').replace(/\s+/g, '').toUpperCase();
  return id ? PERFIS_BLOCOS.find((p) => p.casa.test(id)) ?? null : null;
}
function sugerirBlocos(blocos, identificacao) {
  const p = perfilDoModulo(identificacao);
  const existem = blocos.map((b) => b.bloco);
  const doPerfil = p ? p.blocos.filter((n) => existem.includes(n)) : [];
  return doPerfil.length >= 3 ? { blocos: doPerfil, perfil: p.nome } : { blocos: escolherBlocos(blocos), perfil: null };
}

// v7: a lista que a pessoa digitou ("2, 5, 7"): números de 1 a 255, sem repetir, até 8 (v7.1). null = nada válido.
export function lerListaBlocos(texto, max = MAX_BLOCOS_VIVO) {
  const ns = String(texto ?? '').split(/[^0-9]+/).filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 255);
  const unicos = [...new Set(ns)].slice(0, max);
  return unicos.length ? unicos : null;
}

// v7: aplica a lista digitada à fonte do ao vivo. Só ficam os blocos que responderam no "Ler tudo"; os outros
// voltam em foraDaLista (o site avisa). Lista vazia ou só com blocos que não existem = fica a escolha automática.
export function blocosDoAoVivo(fonte, texto) {
  const pedidos = lerListaBlocos(texto);
  if (!pedidos) return { blocos: fonte.blocos, foraDaLista: [] };
  const existem = fonte.disponiveis ?? fonte.blocos;
  const blocos = pedidos.filter((n) => existem.includes(n));
  const foraDaLista = pedidos.filter((n) => !existem.includes(n));
  return { blocos: blocos.length ? blocos : fonte.blocos, foraDaLista };
}

// Qual caminho usar no câmbio ao vivo, a partir do resultado do "Ler tudo".
export function fonteAoVivo(r) {
  if (!r?.protocolo?.ok || r.soAdaptador) return { tipo: null, motivo: 'faça o "Ler tudo" primeiro' };
  if (r.escuta?.cambio && modoEscuta(r)) {
    return { tipo: 'rede', modo: modoEscuta(r), texto: 'pela rede: o que o câmbio manda ao painel (0x440/0x540)' };
  }
  if (r.tp20?.abriu && r.tp20.blocos?.length) {
    const sug = sugerirBlocos(r.tp20.blocos, r.tp20.identificacao?.texto);
    return {
      tipo: 'tp20', blocos: sug.blocos, perfil: sug.perfil, disponiveis: r.tp20.blocos.map((b) => b.bloco),
      pedidoFalhas: r.tp20.falhas ? '1802FF00' : null, // v7.1: o pedido que leu as falhas no "Ler tudo"
      texto: 'pelo diagnóstico (TP2.0): blocos de medição do câmbio',
    };
  }
  if (r.linhaK?.cabecalho && r.linhaK.blocos?.length) {
    const k = r.linhaK;
    const sug = sugerirBlocos(k.blocos, k.identificacao);
    return {
      tipo: 'linhaK', baud: k.baud === 9600 ? 96 : 10, blocos: sug.blocos, perfil: sug.perfil, disponiveis: k.blocos.map((b) => b.bloco),
      // v5: o endereço a que o câmbio respondeu e a sessão que ele aceitou no "Ler tudo"
      cabecalho: k.cabecalho, sessao: k.sessaoPedido ?? null,
      // v7.1: o pedido que leu as falhas no "Ler tudo" (18 00 FF 00 no câmbio Marelli), para reler no ao vivo
      pedidoFalhas: k.falhas ? (k.falhas.pedido ?? '18 02 FF 00').replace(/\s/g, '') : null,
      // v6: se o câmbio só respondeu na busca (com pausa depois do início), o ao vivo repete o mesmo jeito
      pausa: k.busca?.achou ? k.busca.pausa : 0,
      pares: k.busca?.achou ? [[k.busca.achou.cab, k.busca.achou.pedido]] : null,
      texto: 'pela linha K: blocos de medição do câmbio',
    };
  }
  if (ehCAN11(r.protocolo.numero) && modoEscuta(r)) {
    return {
      tipo: 'rede', modo: modoEscuta(r), tentativa: true,
      texto: 'pela rede (no "Ler tudo" o câmbio não apareceu: tente com o motor ligado)',
    };
  }
  const t = r.testeAdaptador;
  if (t?.tipo === 'clone') {
    return { tipo: null, motivo: `o adaptador finge ${lista(fingidos(t, ...t.falsos))}: com ele não dá para ver o câmbio ao vivo` };
  }
  return { tipo: null, motivo: 'o câmbio não respondeu por nenhum caminho (rede, TP2.0 e linha K)' };
}

// v7.1: no ao vivo, a cada 5 s, relê a memória de falhas (com o pedido que funcionou no "Ler tudo") e a tensão
// na tomada (ATRV). Cada mudança entra na linha do tempo, junto das marcas: mostra qual falha muda de estado na
// hora da "Falha no sistema" e se a tensão cai. Só leitura, como o resto.
export const INTERVALO_EXTRAS_S = 5;
// v7.2: com o estado em palavras (ISO 14230-3): "P175D (estado E0: presente agora, aviso ligado)".
export const textoFalhasKWP = (msg) => {
  const l = lerDTCsKWP(msg);
  return l.length ? l.map((d) => `${d.sae} (estado ${d.status}${d.estado ? `: ${d.estado}` : ''})`).join(' · ') : 'nenhuma';
};
const bytesDoHex = (h) => (h.match(/[0-9A-F]{2}/gi) ?? []).map((x) => parseInt(x, 16));

// v7.2: que falha mudou de estado no ao vivo, comparando cada releitura com a anterior (pelos bytes crus), e as
// marcas que a pessoa pôs entre as duas leituras. de/para = status cru (null = a falha não estava na leitura).
export function mudancasDeFalhas(leituras = [], mudancas = []) {
  const out = [];
  let antes = null;
  for (const l of leituras ?? []) {
    if (!l?.bruto) continue; // sem os bytes crus não dá para comparar
    const agora = new Map(lerDTCsKWP(bytesDoHex(l.bruto)).map((d) => [d.sae, d.status]));
    if (antes) {
      for (const sae of new Set([...antes.mapa.keys(), ...agora.keys()])) {
        const de = antes.mapa.get(sae) ?? null;
        const para = agora.get(sae) ?? null;
        if (de === para) continue;
        const marcas = mudancas.filter((m) => m.marca && m.s > antes.s && m.s <= l.s).map((m) => m.s);
        out.push({ sae, de, para, entre: [antes.s, l.s], marcas });
      }
    }
    antes = { s: l.s, mapa: agora };
  }
  return out;
}
const voltsDe = (txt) => {
  const m = /(\d+(?:[.,]\d+)?)\s*V/i.exec(String(txt ?? ''));
  return m ? Number(m[1].replace(',', '.')) : null;
};

// Câmbio ao vivo pelos blocos de medição. fonte = fonteAoVivo(r) com tipo 'tp20' ou 'linhaK'.
// Guarda cada mudança de cada bloco, e as marcas que a pessoa põe ("apareceu Falha no sistema").
export function criarAoVivoBlocos(elm, fonte, { aoAmostra = () => {}, aoExtra = () => {}, intervaloExtras = INTERVALO_EXTRAS_S } = {}) {
  let ligado = false;
  let erro = null;
  const t0 = Date.now();
  const agora = () => Math.round((Date.now() - t0) / 100) / 10;
  const amostras = [];
  const mudancas = [];
  const ultimo = new Map();
  const leiturasFalhas = []; // v7.1: cada releitura da memória de falhas
  const tensoes = []; // v7.1: cada ATRV
  let ultimoExtra = -Infinity;
  let ultimaFalhas = null;
  let ultimaTensao = null;

  // v7.1: falhas e tensão, no máximo a cada intervaloExtras segundos (entre uma volta dos blocos e a outra)
  const extras = async (pedirFalhas) => {
    if (agora() - ultimoExtra < intervaloExtras) return;
    ultimoExtra = agora();
    if (fonte.pedidoFalhas && pedirFalhas) {
      const f = await pedirFalhas(fonte.pedidoFalhas);
      if ([0x58, 0x57, 0x53].includes(f?.[0])) {
        const texto = textoFalhasKWP(f);
        leiturasFalhas.push({ s: agora(), texto, bruto: hexBytes(f) });
        if (leiturasFalhas.length > 2000) leiturasFalhas.shift();
        if (texto !== ultimaFalhas) {
          ultimaFalhas = texto;
          mudancas.push({ s: agora(), falhas: texto, bruto: hexBytes(f) });
        }
      }
    }
    const v = voltsDe(await tentar(elm, 'ATRV', { timeout: 1000 }));
    if (v !== null) {
      tensoes.push({ s: agora(), v });
      if (tensoes.length > 2000) tensoes.shift();
      // só entra na linha do tempo quando muda 0,3 V ou mais (o ATRV oscila 0,1 V à toa)
      if (ultimaTensao === null || Math.abs(v - ultimaTensao) >= 0.3) {
        ultimaTensao = v;
        mudancas.push({ s: agora(), tensao: v });
      }
    }
    aoExtra({ falhas: ultimaFalhas, tensao: v });
  };

  const registrar = (n, m) => {
    const bl = lerBlocoKWP(m);
    if (!bl || bl.bloco !== n) return false;
    const texto = bl.campos.map(textoCampo).join(' · ');
    const a = { s: agora(), bloco: n, texto, bruto: hexBytes(m) };
    amostras.push(a);
    if (amostras.length > 5000) amostras.shift();
    if (ultimo.get(n) !== texto) {
      ultimo.set(n, texto);
      mudancas.push({ s: a.s, bloco: n, texto });
    }
    aoAmostra(a);
    return true;
  };

  // Lê os blocos em ciclo até parar. Seis recusas seguidas = o câmbio parou de responder.
  // v7.1: entre uma volta e a outra, as falhas e a tensão (extras).
  const ciclo = async (pedir, pedirFalhas) => {
    let seguidas = 0;
    while (ligado) {
      for (const n of fonte.blocos) {
        if (!ligado) break;
        if (registrar(n, await pedir(n))) seguidas = 0;
        else if (++seguidas >= 6) throw new Error('o câmbio parou de responder aos blocos');
      }
      if (ligado) await extras(pedirFalhas);
    }
  };

  async function porTP20() {
    const c = new CanalTP20(elm, 0x02);
    try {
      const canal = await c.abrir();
      if (!canal.ok) throw new Error(canal.motivo);
      await c.pedir([0x10, 0x89]);
      await ciclo((n) => c.pedir([0x21, n]), (p) => c.pedir(bytesDoHex(p)));
    } finally {
      if (c.m) {
        try {
          await c.fechar();
        } catch {
          /* canal já caiu */
        }
      }
      try {
        await c.restaurar();
      } catch {
        /* o "Ler tudo" seguinte arruma (ATZ) */
      }
    }
  }

  async function porLinhaK() {
    try {
      // o primeiro pedido faz o início lento (5 baud), cerca de 2,6 s; v5: no endereço que respondeu no "Ler tudo"
      const cab = fonte.cabecalho ?? '02';
      const pares = fonte.pares ?? [[cab, '3E'], [cab, '1A9B']];
      const k = await abrirLinhaK(elm, { endereco: 0x02, baud: fonte.baud ?? 10, pares, pausa: fonte.pausa ?? 0 });
      if (!k.cabecalho) throw new Error(`o câmbio não respondeu pela linha K (${k.erro ?? 'sem resposta'})`);
      const pedir = async (cmd, timeout) => analisar(await tentar(elm, cmd, { ctx: 'kwp', timeout }), '4').quadros.find((x) => x.id === k.origem)?.bytes;
      if (fonte.sessao) await pedir(fonte.sessao, 4000);
      await ciclo((n) => pedir(`21${hex2(n)}`, 4000), (p) => pedir(p, 4000));
    } finally {
      await tentar(elm, 'ATPC');
      await voltarAoNormal(elm);
    }
  }

  return {
    fonte,
    amostras,
    mudancas,
    leiturasFalhas,
    tensoes,
    get ligado() {
      return ligado;
    },
    get erro() {
      return erro;
    },
    marcar(texto) {
      mudancas.push({ s: agora(), marca: texto });
    },
    async iniciar() {
      ligado = true;
      try {
        await (fonte.tipo === 'tp20' ? porTP20() : porLinhaK());
      } catch (e) {
        erro = e.message;
      } finally {
        ligado = false;
      }
    },
    parar() {
      ligado = false;
    },
  };
}

// Uma linha por mudança (rede, bloco ou marca), para o relatório e a planilha.
export function linhasAoVivo(mudancas) {
  return mudancas.map((m) => {
    if (m.marca) return { s: m.s, oque: 'MARCA', texto: m.marca };
    if (m.bloco !== undefined) return { s: m.s, oque: `bloco ${String(m.bloco).padStart(3, '0')}`, texto: m.texto };
    if (m.falhas !== undefined) return { s: m.s, oque: 'FALHAS', texto: m.falhas };
    if (m.tensao !== undefined) return { s: m.s, oque: 'tensão na tomada', texto: `${num(m.tensao)} V` };
    const g1 = m.estado?.getriebe1;
    const g2 = m.estado?.getriebe2;
    const partes = [
      g1 ? `alavanca ${g1.alavanca} · marcha ${g1.marcha} · emergência: ${g1.emergencia} · falha guardada: ${g1.falhaGuardada ? 'SIM' : 'não'}` : null,
      g2 ? `luz da embreagem: ${g2.luzEmbreagem ? 'ACESA' : 'apagada'}` : null,
    ].filter(Boolean);
    return { s: m.s, oque: 'rede', texto: partes.join(' · ') || 'só a mensagem 0x540' };
  });
}

export function csvAoVivo(mudancas) {
  const aspas = (x) => `"${String(x).replace(/"/g, '""')}"`;
  return ['segundos;o que;valor', ...linhasAoVivo(mudancas).map((l) => [num(l.s), aspas(l.oque), aspas(l.texto)].join(';'))].join('\r\n');
}
