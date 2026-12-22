// v4: câmbio ao vivo por qualquer caminho que funcionou no "Ler tudo", com marcador do momento da falha.
// - 'rede': o que o câmbio manda ao painel (0x440/0x540), pela escuta (ver escuta.js).
// - 'tp20' ou 'linhaK': pelo DIAGNÓSTICO, lendo em ciclo os blocos de medição do câmbio (21 xx).
//   Serve quando a tomada OBD não mostra a rede do câmbio (por exemplo, se o painel faz de portão).
// Só leitura: sessão padrão (10 89), identificação (1A 9B) e blocos de medição (21 xx), como no "Ler tudo".
import { CanalTP20 } from './tp20.js';
import { analisar, ehCAN11, hex2, hexBytes, lerBlocoKWP } from './protocolo.js';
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
export const MAX_BLOCOS_VIVO = 6;
const contar = (b, f) => (b.campos ?? []).filter(f).length;
const fisicos = (b) => contar(b, (c) => 'valor' in c && c.un);
const letras = (b) => contar(b, (c) => 'texto' in c && c.tipo === 0x11);
const numeros = (b) => contar(b, (c) => 'valor' in c && !c.un);
export function escolherBlocos(blocos, max = MAX_BLOCOS_VIVO) {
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
const escolher = (blocos) => escolherBlocos(blocos);

// v7: a lista que a pessoa digitou ("2, 5, 7"): números de 1 a 255, sem repetir, até 6. null = nada válido.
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
    return {
      tipo: 'tp20', blocos: escolher(r.tp20.blocos), disponiveis: r.tp20.blocos.map((b) => b.bloco),
      texto: 'pelo diagnóstico (TP2.0): blocos de medição do câmbio',
    };
  }
  if (r.linhaK?.cabecalho && r.linhaK.blocos?.length) {
    const k = r.linhaK;
    return {
      tipo: 'linhaK', baud: k.baud === 9600 ? 96 : 10, blocos: escolher(k.blocos), disponiveis: k.blocos.map((b) => b.bloco),
      // v5: o endereço a que o câmbio respondeu e a sessão que ele aceitou no "Ler tudo"
      cabecalho: k.cabecalho, sessao: k.sessaoPedido ?? null,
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

// Câmbio ao vivo pelos blocos de medição. fonte = fonteAoVivo(r) com tipo 'tp20' ou 'linhaK'.
// Guarda cada mudança de cada bloco, e as marcas que a pessoa põe ("apareceu Falha no sistema").
export function criarAoVivoBlocos(elm, fonte, { aoAmostra = () => {} } = {}) {
  let ligado = false;
  let erro = null;
  const t0 = Date.now();
  const agora = () => Math.round((Date.now() - t0) / 100) / 10;
  const amostras = [];
  const mudancas = [];
  const ultimo = new Map();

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
  const ciclo = async (pedir) => {
    let seguidas = 0;
    while (ligado) {
      for (const n of fonte.blocos) {
        if (!ligado) break;
        if (registrar(n, await pedir(n))) seguidas = 0;
        else if (++seguidas >= 6) throw new Error('o câmbio parou de responder aos blocos');
      }
    }
  };

  async function porTP20() {
    const c = new CanalTP20(elm, 0x02);
    try {
      const canal = await c.abrir();
      if (!canal.ok) throw new Error(canal.motivo);
      await c.pedir([0x10, 0x89]);
      await ciclo((n) => c.pedir([0x21, n]));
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
      await ciclo((n) => pedir(`21${hex2(n)}`, 4000));
    } finally {
      await tentar(elm, 'ATPC');
      await voltarAoNormal(elm);
    }
  }

  return {
    fonte,
    amostras,
    mudancas,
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
