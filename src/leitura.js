// Roteiro "Ler tudo": adaptador → carro → teste do adaptador → OBD padrão → escuta → sondas do câmbio
// → linha K → adaptador ao normal. Só leitura. Cada passo registra o que conseguiu e o que ficou AUSENTE.
// v3: o teste do adaptador diz quais comandos ele finge; os passos que dependem deles são pulados.
import {
  PROTOCOLOS, analisar, ascii, ehCAN, ehCAN11, hex2, hexBytes, lerBlocoKWP, lerDTCs, lerDTCsKWP, lerDTCsUDS, lerPID, lerRecusa,
  lerStatus, lerTextoModo9, mensagens, pedacoModo9,
} from './protocolo.js';
import { TempoEsgotado } from './elm.js';
import { sondarTP20 } from './tp20.js';
import { escutarCarona, escutarRede } from './escuta.js';
import { comprovado, cumpre, fingidos, testarAdaptador } from './adaptador.js';

// v4: teste rápido do adaptador (para quem acabou de comprar um) e câmbio ao vivo pelo diagnóstico (gravacao.js).
// v5: linha K como no carro real de 22/12/2026 (o câmbio aceitou o início em 02 e ficou calado ao 1º pedido):
// procura o endereço do cabeçalho (02 e 18), abre a sessão (10 89 ou 10 81) e confere o fim do início (ATKW1).
export const VERSAO = '7.2';

export const PASSOS = [
  'Adaptador',
  'Ligar com o carro',
  'Teste do adaptador: o que ele cumpre e o que finge',
  'OBD padrão: módulos, falhas e nomes',
  'Escutar a rede',
  'Câmbio: sonda UDS (7E1 → 7E9)',
  'Câmbio: sonda VW TP2.0 (endereço 02)',
  'Motor: qual protocolo VW o carro usa',
  'Linha K: motor (01) e câmbio (02)',
  'Adaptador de volta ao normal',
];

const PAPEL = { '7E8': 'normalmente o motor', '7E9': 'normalmente o câmbio', 10: 'normalmente o motor', 18: 'normalmente o câmbio' };

async function tentar(elm, cmd, opcoes) {
  try {
    return await elm.enviar(cmd, opcoes);
  } catch (e) {
    if (e instanceof TempoEsgotado) return '';
    throw e;
  }
}

const util = (t) => (t && !t.includes('?') ? t : null);

export async function prepararAdaptador(elm) {
  await tentar(elm, 'ATZ', { timeout: 5000 });
  for (const c of ['ATE0', 'ATL0', 'ATS1', 'ATH1', 'ATAT1']) await tentar(elm, c);
}

export async function lerAdaptador(elm) {
  await prepararAdaptador(elm);
  const versao = util(await tentar(elm, 'ATI'));
  const descricao = util(await tentar(elm, 'AT@1'));
  const tensaoTxt = util(await tentar(elm, 'ATRV'));
  const v = tensaoTxt?.match(/(\d+(?:\.\d+)?)\s*V/i);
  // v4: adaptadores com comandos ST (chip STN, como o OBDLink, ou compatível, como o vLinker) dizem o modelo.
  // O ELM327 original e os clones respondem "?".
  const firmware = util(await tentar(elm, 'STI'));
  const hardware = util(await tentar(elm, 'STDI'));
  const chip = firmware || hardware ? { firmware, hardware } : null;
  return { versao, descricao, tensaoTxt, tensao: v ? Number(v[1]) : null, chip };
}

export async function ligarCarro(elm) {
  await tentar(elm, 'ATSP0');
  const r0 = await tentar(elm, '0100', { timeout: 25000 });
  const dpn = (await tentar(elm, 'ATDPN')).trim().toUpperCase();
  const numero = /^A?[1-9A-C]$/.test(dpn) ? dpn.slice(-1) : null;
  const a = analisar(r0, numero ?? '6');
  if (!numero || !a.quadros.length) {
    return { ok: false, numero, motivo: a.erros[0]?.motivo ?? 'o carro não respondeu (ignição ligada?)', bruto: r0 };
  }
  const ids = [...mensagens(r0, numero).porId.keys()];
  return { ok: true, numero, nome: PROTOCOLOS[numero] ?? 'desconhecido', automatico: dpn.startsWith('A'), responderam: ids };
}

export async function lerOBD(elm, proto) {
  const can = ehCAN(proto);
  const o = { modulos: {}, falhas: [], vin: null, calibracao: null, instantaneo: [], ausentes: [], cortadas: [] };
  const mod = (id) => (o.modulos[id] ??= { id, papel: PAPEL[id] ?? 'papel desconhecido', nome: null, status: null });
  const pedir = async (cmd) => mensagens(await tentar(elm, cmd, { timeout: 6000 }), proto);
  // v3.1: resposta cortada (faltou pedaço da mensagem longa) vira AUSENTE, com o que chegou à vista.
  const cortada = (id, oque, chegou, falhas = false) => {
    o.cortadas.push({ id, oque, chegou, falhas });
    o.ausentes.push(`${oque} do ${id}: a resposta veio cortada (chegou só ${chegou}); repita a leitura`);
  };
  const texto9 = (r, oque) => {
    const [id, lista] = [...r.porId][0] ?? [];
    const valor = lerTextoModo9(lista, can);
    const pedaco = pedacoModo9(lista, can);
    if (!valor && pedaco !== null) cortada(id, oque, `"${pedaco}…"`);
    return valor;
  };

  const st = await pedir('0101');
  for (const [id, lista] of st.porId) mod(id).status = lerStatus(lista[0]);

  for (const [modo, tipo] of [['03', 'confirmada'], ['07', 'pendente'], ['0A', 'permanente']]) {
    const r = await pedir(modo);
    if (!r.porId.size) o.ausentes.push(`falhas ${tipo}s (modo ${modo}): ${r.erros[0]?.motivo ?? 'sem resposta'}`);
    for (const [id, lista] of r.porId) {
      mod(id);
      for (const m of lista) {
        if (m[0] !== 0x40 + parseInt(modo, 16)) continue;
        if (m.incompleta) {
          cortada(id, `falhas ${tipo}s (modo ${modo})`, `"${hexBytes(m)}"`, true); // lista pela metade não é lista
          continue;
        }
        for (const d of lerDTCs(m, can)) o.falhas.push({ id, tipo, ...d });
      }
    }
  }

  const vin = await pedir('0902');
  o.vin = texto9(vin, 'chassi (VIN, 09 02)');
  if (!o.vin && !o.cortadas.some((c) => c.oque.startsWith('chassi'))) o.ausentes.push('chassi (VIN) pelo OBD');
  const cal = await pedir('0904');
  o.calibracao = texto9(cal, 'calibração (09 04)');
  const nomes = await pedir('090A');
  for (const [id, lista] of nomes.porId) {
    mod(id).nome = lerTextoModo9(lista, can);
    const pedaco = pedacoModo9(lista, can);
    if (!mod(id).nome && pedaco !== null) cortada(id, 'nome do módulo (09 0A)', `"${pedaco}…"`);
  }
  if (!nomes.porId.size) o.ausentes.push('nome dos módulos (09 0A)');

  for (const pid of ['0105', '010C', '0142']) {
    const r = await pedir(pid);
    for (const [id, lista] of r.porId) {
      const v = lerPID(lista[0]);
      if (v?.nome) o.instantaneo.push({ id, ...v });
    }
  }
  return o;
}

const DIDS = [
  ['F187', 'número de peça (padrão VW)'],
  ['F189', 'versão do software (padrão VW)'],
  ['F191', 'número do hardware (padrão VW)'],
  ['F197', 'nome do sistema (padrão VW)'],
];

export async function sondarUDS(elm) {
  const u = { respondeu: false, fala: false, itens: [], falhas: null, recusas: [] };
  await tentar(elm, 'ATSH7E1');
  await tentar(elm, 'ATCRA7E9');
  for (const [did, nome] of DIDS) {
    const r = mensagens(await tentar(elm, `22${did}`, { ctx: 'uds' }), '6');
    const m = r.porId.get('7E9')?.[0];
    if (!m) {
      u.recusas.push({ pedido: `22 ${did}`, resposta: r.erros[0]?.linha ?? 'sem resposta' });
      if (!u.respondeu) break; // ninguém em 7E9: não insiste
      continue;
    }
    u.respondeu = true;
    if (m[0] === 0x62) {
      u.fala = true;
      u.itens.push({ did, nome, valor: ascii(m.slice(3)), bruto: hexBytes(m) });
    } else {
      const recusa = lerRecusa(m);
      u.recusas.push({ pedido: `22 ${did}`, resposta: hexBytes(m), recusa });
      if (recusa?.codigo === '11') break; // o serviço nem existe: não é UDS
    }
  }
  if (u.fala) {
    const r = mensagens(await tentar(elm, '1902FF', { ctx: 'uds' }), '6');
    const m = r.porId.get('7E9')?.[0];
    if (m?.[0] === 0x59) u.falhas = lerDTCsUDS(m);
    else u.recusas.push({ pedido: '19 02 FF', resposta: m ? hexBytes(m) : 'sem resposta', recusa: lerRecusa(m) });
  }
  await tentar(elm, 'ATCRA');
  await tentar(elm, 'ATAR');
  await tentar(elm, 'ATSH7DF');
  return u;
}

// Motor pelos protocolos VW (só identificação): diz se o carro usa UDS ou TP2.0 na rede CAN.
export async function sondarMotorVW(elm) {
  const m = { uds: null, tp20: null };
  await tentar(elm, 'ATSH7E0');
  await tentar(elm, 'ATCRA7E8');
  const r = mensagens(await tentar(elm, '22F187', { ctx: 'uds' }), '6');
  const msg = r.porId.get('7E8')?.[0];
  if (!msg) m.uds = { fala: false, resposta: r.erros[0]?.linha ?? 'sem resposta' };
  else if (msg[0] === 0x62) m.uds = { fala: true, valor: ascii(msg.slice(3)), resposta: hexBytes(msg) };
  else m.uds = { fala: false, resposta: hexBytes(msg), recusa: lerRecusa(msg) };
  await tentar(elm, 'ATCRA');
  await tentar(elm, 'ATAR');
  await tentar(elm, 'ATSH7DF');
  m.tp20 = await sondarTP20(elm, { modulo: 0x01, completo: false });
  return m;
}

// Palavras-chave da linha K: 01 8A = KW1281 (antigo, o ELM327 não fala); xx 8F = KWP2000.
export function protocoloK(kb1, kb2) {
  if (kb1 === 0x01 && kb2 === 0x8a) return 'KW1281';
  if (kb2 === 0x8f) return 'KWP2000';
  return 'desconhecido';
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const espacar = (cmd) => cmd.match(/../g).join(' ');

// v5: endereço do cabeçalho na linha K. Alguns módulos VW em KWP2000 aceitam o início lento (5 baud) num
// endereço e só respondem aos pedidos com outro no cabeçalho: o endereço físico da norma SAE J2178
// (motor 10, câmbio 18, freios 28). O kw1281test documenta dois casos (Kwp2000Addressing.cs): a injeção
// EDC16 acorda em 01 e responde em 10; o ABS MK60 acorda em 03 e responde em 28 ("o início completa e o
// 1º pedido fica sem nada"). No carro real (22/12/2026), o câmbio aceitou o início em 02 (palavras 6B 8F)
// e ficou calado ao 1A 9B com 02 no cabeçalho. v7: na v6 (22/12/2026 20:40 UTC) o câmbio do carro real, um
// Magneti Marelli 0C3 927 735 D, respondeu com 1A no cabeçalho (achado na 3ª rodada da busca, com pausa);
// a 1ª tentativa já pergunta no 1A, sem pausa: se responder, a leitura fica mais curta e se sabe que a
// pausa não era preciso.
export const CABECALHOS_K = { 0x01: [0x01, 0x10], 0x02: [0x02, 0x1a, 0x18] };
// Sondas, nesta ordem: "manter conexão" (3E, aceito em qualquer sessão) e a identificação (1A 9B, que vale
// na sessão padrão logo depois do início, segundo a ISO 14230-3; o kw1281test usa as duas assim).
const SONDAS_K = ['3E', '1A9B'];
const RESPOSTA = { '3E': 0x7e, '1A9B': 0x5a };

// v6: o cabeçalho de cada pedido. 'funcional' = a pergunta para todos (C1 33 F1, o endereço funcional do OBD):
// quem responder se apresenta no 3º byte da resposta. O resto é físico (81 xx F1); o ELM327 põe o tamanho.
const cabecalhoSH = (cab) => (cab === 'funcional' ? 'C133F1' : `81${cab}F1`);

// Como terminou um início lento, pelo texto do adaptador. Com ATKW0 o ELM327 aceita as palavras-chave sem
// conferir e não acusa se o último byte do início (o endereço invertido que o módulo devolve) não vier. Com
// ATKW1, o padrão, ele confere: "BUS INIT: ...OK" = completo; "...ERROR" = faltou o fim (datasheet v1.4b).
export function resultadoInicio(texto, palavras) {
  const t = String(texto ?? '');
  if (/ERROR/i.test(t)) return 'incompleto';
  if (/BUS INIT:[ .]*OK/i.test(t) || (palavras && /(^|\n)\s*OK\s*($|\n)/i.test(t))) return 'completo';
  return 'sem resposta';
}

// Abre a linha K: início lento no endereço pedido (cerca de 2,6 s) e procura o cabeçalho a que o módulo responde.
// Qualquer resposta (positiva ou recusa 7F) prova o endereço. Cada pedido calado custa até 0,6 s (ATST96).
// Sem pares: cada sonda em cada cabeçalho, e o 1º pedido dispara o início (como na v5).
// v6, pares: lista [cabeçalho, pedido] na ordem. pausa (ms): início sozinho (ATSI, com ATKW1) e uma espera
// antes do 1º pedido, como o kw1281test faz (300 ms); sem ATSI no adaptador, a espera vem depois do 1º pedido.
// Se o ATSI não der um "OK" claro, fecha, espera o módulo largar (refazer, ms) e deixa o 1º pedido fazer o início.
export async function abrirLinhaK(elm, {
  endereco = 0x02, baud = 10, cabecalhos = CABECALHOS_K[endereco] ?? [endereco], sondas = SONDAS_K, pares = null, pausa = 0,
  refazer = 6000,
} = {}) {
  const alvo = hex2(endereco);
  const k = {
    alvo, baud: baud === 96 ? 9600 : 10400, iniciou: false, palavras: null, protocolo: null, kwBruto: null, bruto: null,
    cabecalho: null, origem: null, sondas: [], erro: null,
  };
  const fila = pares ?? sondas.flatMap((s) => cabecalhos.map((c) => [hex2(c), s]));
  // ATPC fecha a sessão anterior (outro endereço); ATIB escolhe a velocidade
  for (const c of ['ATPC', 'ATSP4', `ATIB${baud}`, `ATIIA${alvo}`, pausa ? 'ATKW1' : 'ATKW0', 'ATAL', 'ATST96']) {
    if ((await tentar(elm, c)).includes('?')) {
      k.erro = `o adaptador não aceitou ${c}`;
      return k;
    }
  }
  const lerPalavras = async () => {
    const kwTxt = await tentar(elm, 'ATKW');
    k.kwBruto = kwTxt || 'sem resposta';
    const m = kwTxt.match(/1:\s*([0-9A-F]{2})\s*2:\s*([0-9A-F]{2})/i);
    if (m && !(m[1] === '00' && m[2] === '00')) {
      // 00 00 ou -- -- = nenhuma palavra recebida
      k.palavras = `${m[1]} ${m[2]}`.toUpperCase();
      k.protocolo = protocoloK(parseInt(m[1], 16), parseInt(m[2], 16));
    }
  };
  let primeira = true;
  if (pausa) {
    await tentar(elm, `ATSH${cabecalhoSH(fila[0][0])}`);
    const t = await tentar(elm, 'ATSI', { timeout: 15000 });
    if (t.trim() === '?') k.semSI = true; // adaptador sem ATSI: o 1º pedido faz o início
    else {
      await lerPalavras();
      if (resultadoInicio(t, k.palavras) === 'completo') {
        primeira = false;
        k.inicio = t;
        k.bruto = t;
        k.conferencia = 'completo';
        k.iniciou = true;
        await esperar(pausa);
        k.pausa = pausa;
      } else {
        // ATSI sem "OK" claro (ERROR, outra resposta ou nada): não desiste da rodada por causa dele
        k.siFalhou = t || 'sem resposta';
        Object.assign(k, { palavras: null, protocolo: null, kwBruto: null });
        await tentar(elm, 'ATPC');
        await esperar(refazer);
      }
    }
  }
  for (const [cab, s] of fila) {
    await tentar(elm, `ATSH${cabecalhoSH(cab)}`);
    const t = await tentar(elm, s, { ctx: 'kwp', timeout: primeira ? 15000 : 5000 });
    const a = analisar(t, '4');
    if (primeira) {
      primeira = false;
      k.bruto = t || 'sem resposta';
      await lerPalavras();
      const falhou = a.erros.find((e) => e.linha.includes('BUS INIT'));
      k.iniciou = Boolean(a.quadros.length || k.palavras || a.outras.some((l) => l.startsWith('BUS INIT')));
      if (falhou || !k.iniciou) {
        k.erro = falhou ? `${falhou.motivo} (${falhou.linha})` : a.erros[0] ? `${a.erros[0].motivo} (${a.erros[0].linha})` : 'sem resposta';
        if (pausa) {
          k.inicio = t || 'sem resposta';
          k.conferencia = resultadoInicio(t, k.palavras);
        }
        return k;
      }
      if (pausa) {
        k.inicio = t || 'sem resposta';
        k.conferencia = resultadoInicio(t, k.palavras);
        await esperar(pausa);
        k.pausa = pausa;
      }
    }
    const positiva = parseInt(s.slice(0, 2), 16) + 0x40;
    const q = a.quadros.find((x) => x.bytes.length && (x.bytes[0] === positiva || x.bytes[0] === 0x7f));
    k.sondas.push({ pedido: espacar(s), cabecalho: cab, resposta: q ? hexBytes(q.bytes) : a.erros[0]?.linha ?? 'sem resposta' });
    if (q) {
      k.cabecalho = cab === 'funcional' ? q.id : cab;
      k.origem = q.id ?? cab;
      k.achadoCom = { cab, pedido: s };
      if (q.bytes[0] === 0x5a && s === '1A9B') k.respostaId = q.bytes;
      else if (q.bytes[0] === 0x5a) k.outraId = { pedido: espacar(s), texto: ascii(q.bytes.slice(2)), bruto: hexBytes(q.bytes) };
      if (q.bytes[0] === 0x50) k.sessaoAberta = { pedido: s, resposta: hexBytes(q.bytes) };
      // a pergunta para todos revelou o endereço: dali em diante, pedidos só para ele
      if (cab === 'funcional' && q.id) await tentar(elm, `ATSH81${q.id}F1`);
      return k;
    }
  }
  const tentados = [...new Set(fila.map(([c]) => (c === 'funcional' ? 'para todos' : c)))];
  k.erro = `aceitou o início, mas não respondeu aos pedidos (cabeçalho ${lista(tentados)})`;
  return k;
}

// Linha K: abre (abrirLinhaK) e faz só pedidos KWP2000 de leitura no endereço que respondeu.
// baud 10 = 10400 (o normal); 96 = 9600 (módulos VW antigos). completo: lê também sessão, falhas e blocos.
export async function sondarLinhaK(elm, { endereco = 0x02, baud = 10, completo = true } = {}) {
  return lerLinhaK(elm, await abrirLinhaK(elm, { endereco, baud }), { completo });
}

// v7: pedidos de leitura de falhas, nesta ordem: o da VW (status 02, todos os grupos); o mesmo só com o grupo
// motor e câmbio (00 00); status 00 (todos os grupos e só motor e câmbio); estado das falhas (17) e a
// leitura simples (13). Todos só leem; apagar (14) é barrado pela trava.
export const PEDIDOS_FALHAS_K = ['1802FF00', '18020000', '1800FF00', '18000000', '17FF00', '170000', '13'];
export const MAX_BLOCOS_K = 0x40;

// Depois de abrir: identificação, sessão, falhas e blocos, com o cabeçalho que ficou no adaptador (o que respondeu).
export async function lerLinhaK(elm, k, { completo = true } = {}) {
  const id0 = k.respostaId;
  delete k.respostaId;
  Object.assign(k, { endereco: k.origem, sessao: null, sessaoPedido: null, identificacao: null, falhas: null, blocos: [], recusas: [] });
  if (!k.cabecalho) return k;
  const pedir = async (cmd, timeout = 5000) => {
    const t = await tentar(elm, cmd, { ctx: 'kwp', timeout });
    return analisar(t, '4').quadros.find((x) => x.id === k.origem && x.bytes.length)?.bytes ?? null;
  };
  const anotar = (pedido, b) => k.recusas.push({ pedido, resposta: b ? hexBytes(b) : 'sem resposta', recusa: lerRecusa(b) });
  const id = id0 ?? (await pedir('1A9B'));
  if (id?.[0] === 0x5a) k.identificacao = ascii(id.slice(2));
  else {
    anotar('1A 9B', id);
    const rec = lerRecusa(id);
    k.erro = id ? `resposta à identificação: ${hexBytes(id)}${rec ? ` (${rec.texto})` : ''}` : 'respondeu no endereço, mas não à identificação (1A 9B)';
  }
  if (!completo) return k;
  // Sessão de diagnóstico, para as falhas e os blocos: a da VW (10 89) e, se não, a padrão da norma (10 81).
  // v6: se a busca achou o câmbio justamente pelo pedido de sessão, ela já está aberta.
  if (k.sessaoAberta) {
    k.sessao = k.sessaoAberta.resposta;
    k.sessaoPedido = k.sessaoAberta.pedido;
  }
  for (const s of k.sessaoAberta ? [] : ['1089', '1081']) {
    const b = await pedir(s);
    if (b?.[0] === 0x50) {
      k.sessao = hexBytes(b);
      k.sessaoPedido = s;
      break;
    }
    anotar(espacar(s), b);
  }
  // v7: memória de falhas. Primeiro o pedido da VW; se o módulo recusar ou calar, os outros pedidos de
  // leitura da ISO 14230-3, até o 1º que responder (o câmbio Marelli recusou o da VW com 7F 18 12).
  for (const p of PEDIDOS_FALHAS_K) {
    const f = await pedir(p);
    if ([0x58, 0x57, 0x53].includes(f?.[0])) {
      k.falhas = { quantidade: f[1], lista: lerDTCsKWP(f), bruto: hexBytes(f), pedido: espacar(p) };
      break;
    }
    anotar(espacar(p), f);
  }
  // v7: blocos até 0x40; para depois de 4 sem resposta seguidos (o câmbio Marelli respondeu os 12 da v6)
  let seguidas = 0;
  for (let n = 1; n <= MAX_BLOCOS_K && seguidas < 4; n++) {
    const bm = await pedir(`21${hex2(n)}`, 4000);
    const bl = lerBlocoKWP(bm);
    if (bl) {
      k.blocos.push({ ...bl, bruto: hexBytes(bm) });
      seguidas = 0;
    } else seguidas++;
  }
  return k;
}

// v6: quando o câmbio aceita o início e fica calado aos pedidos feitos logo em seguida (o carro real em
// 22/12/2026, com 3E e 1A 9B nos cabeçalhos 02 e 18), rodadas com pausa de 0,5 s depois do início (ATSI).
// Cada rodada começa do zero: fecha (ATPC), espera o módulo largar a sessão (5 s calado, P3max) e inicia de
// novo. Para na 1ª resposta, positiva ou recusa (7F): as duas provam endereço e pedido.
export const RODADAS_K = [
  // 1. o próprio endereço, agora com pausa; além do 3E, a sessão (10 81 e 10 89) e identificações da ISO 14230-3
  [['02', '3E'], ['02', '1081'], ['02', '1089'], ['02', '1A9B'], ['02', '1A80'], ['02', '1A90'], ['02', '1A91']],
  // 2. a pergunta para todos (quem responder diz o próprio endereço) e o 18 (câmbio na SAE J2178), com pausa
  [['funcional', '3E'], ['funcional', '1081'], ['18', '3E'], ['18', '1081'], ['18', '1A9B']],
  // 3 e 4. o resto da faixa de câmbio da SAE J2178 (19 a 1F) e o 10, como o kw1281test faz com o 28 dos freios
  [['19', '3E'], ['1A', '3E'], ['1B', '3E'], ['1C', '3E']],
  [['1D', '3E'], ['1E', '3E'], ['1F', '3E'], ['10', '3E']],
];

export async function procurarLinhaK(elm, { endereco = 0x02, baud = 10, espera = 6000, pausa = 500, rodadas = RODADAS_K } = {}) {
  const busca = { pausa, rodadas: 0, sondas: [], conferencia: null, semSI: false, achou: null };
  let k = null;
  for (const [i, pares] of rodadas.entries()) {
    await tentar(elm, 'ATPC'); // para de manter a sessão; o módulo larga a dele depois de 5 s sem pedidos
    await esperar(espera);
    k = await abrirLinhaK(elm, { endereco, baud, pares, pausa, refazer: espera });
    busca.rodadas = i + 1;
    if (k.semSI) busca.semSI = true;
    if (k.siFalhou) busca.siFalhou = k.siFalhou;
    busca.sondas.push(...k.sondas.map((x) => ({ ...x, rodada: i + 1 })));
    if (i === 0) busca.conferencia = { bruto: k.inicio ?? k.bruto ?? 'sem resposta', resultado: k.conferencia ?? 'sem resposta' };
    if (!k.iniciou) break; // o início falhou: não adianta seguir
    if (k.cabecalho) {
      busca.achou = { ...k.achadoCom, cabecalho: k.cabecalho, rodada: i + 1 };
      break;
    }
  }
  return { k, busca };
}

const resumoK = (k) => ({
  alvo: k.alvo, baud: k.baud, iniciou: k.iniciou, palavras: k.palavras, protocolo: k.protocolo, cabecalho: k.cabecalho,
  identificacao: k.identificacao, erro: k.erro, bruto: k.bruto, kwBruto: k.kwBruto,
});

// Motor (01) primeiro, como prova de que a linha K e o endereço (ATIIA) funcionam neste carro e adaptador.
// Depois o câmbio (02) a 10400. Se nem as palavras-chave vierem, tenta a 9600 (onde respondem módulos KW1281).
// Se o câmbio aceitar o início e ficar calado, v6: procurarLinhaK (pausa, pergunta para todos, faixa 18 a 1F).
export async function sondarLinhasK(elm, { espera = 6000 } = {}) {
  const tentativas = [];
  const motor = await sondarLinhaK(elm, { endereco: 0x01, baud: 10, completo: false });
  tentativas.push(resumoK(motor));
  if (motor.cabecalho) await esperar(espera); // o motor larga a sessão antes de acordar o câmbio
  let cambio = await sondarLinhaK(elm, { endereco: 0x02, baud: 10 });
  tentativas.push(resumoK(cambio));
  if (!cambio.palavras && !cambio.cabecalho) {
    const lento = await sondarLinhaK(elm, { endereco: 0x02, baud: 96 });
    tentativas.push(resumoK(lento));
    if (lento.identificacao || lento.cabecalho || (lento.palavras && !cambio.palavras)) cambio = lento;
  } else if (!cambio.cabecalho && cambio.protocolo === 'KWP2000') {
    // v6: busca com pausa, pergunta para todos e a faixa de câmbio; a 1ª rodada também confere o início (ATKW1)
    const { k, busca } = await procurarLinhaK(elm, { endereco: 0x02, baud: 10, espera });
    if (k?.cabecalho) {
      const lido = await lerLinhaK(elm, k, { completo: true });
      tentativas.push({ ...resumoK(lido), busca: true });
      cambio = { ...lido, sondas: cambio.sondas };
    }
    cambio.conferencia = busca.conferencia;
    cambio.busca = busca;
  }
  return { motor, cambio: { ...cambio, tentativas: tentativas.filter((x) => x.alvo === '02') }, tentativas };
}

export async function voltarAoNormal(elm) {
  await prepararAdaptador(elm);
  await tentar(elm, 'ATSP0');
  await tentar(elm, '0100', { timeout: 25000 });
}

// "a, b e c"
export const lista = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

// Por que um passo foi pulado: os comandos que o adaptador fingiu no teste.
const pulo = (t, ...ids) => `pulado: o adaptador finge ${lista(fingidos(t, ...ids))}, e este teste depende disso`;

// esperaK: quanto esperar o módulo da linha K largar a sessão (5 s, P3max); na demonstração ele não larga.
export async function lerTudo(elm, { aoPasso = () => {}, demo = false, esperaK = elm?.t?.demo ? 300 : 6000 } = {}) {
  const r = {
    versao: VERSAO,
    quando: new Date().toISOString(),
    demo,
    passos: PASSOS.map((nome) => ({ nome, estado: 'espera', detalhe: '' })),
    adaptador: null,
    protocolo: null,
    testeAdaptador: null,
    obd: null,
    escuta: null,
    uds: null,
    tp20: null,
    motorVW: null,
    linhaK: null,
    linhaKMotor: null,
    erro: null,
  };
  const passo = (i, estado, detalhe = '') => {
    Object.assign(r.passos[i], { estado, detalhe });
    aoPasso(i, r.passos[i], r);
  };
  try {
    passo(0, 'rodando');
    r.adaptador = await lerAdaptador(elm);
    if (!r.adaptador.versao) return passo(0, 'falhou', 'o adaptador não respondeu'), r;
    passo(0, 'ok', [r.adaptador.versao, r.adaptador.tensaoTxt].filter(Boolean).join(' · '));

    passo(1, 'rodando');
    r.protocolo = await ligarCarro(elm);
    if (!r.protocolo.ok) return passo(1, 'falhou', r.protocolo.motivo), r;
    passo(1, 'ok', `${r.protocolo.numero} = ${r.protocolo.nome}`);
    const can11 = ehCAN11(r.protocolo.numero);

    if (can11) {
      passo(2, 'rodando');
      r.testeAdaptador = await testarAdaptador(elm, { motor: r.protocolo.responderam.includes('7E8') });
      const t = r.testeAdaptador;
      passo(2, t.tipo === 'clone' ? 'alerta' : 'ok', t.tipo === 'clone' ? `clone: ${t.texto}` : t.texto);
    } else passo(2, 'pulado', 'os testes usam a rede CAN 11 bit');
    const t = r.testeAdaptador;

    passo(3, 'rodando');
    r.obd = await lerOBD(elm, r.protocolo.numero);
    passo(3, 'ok', `${Object.keys(r.obd.modulos).length} módulo(s) · ${r.obd.falhas.length} falha(s)`);

    if (can11) {
      passo(4, 'rodando');
      if (cumpre(t, 'MA', 'CFCM')) {
        r.escuta = await escutarRede(elm);
        const e = r.escuta;
        const fala = e.cambio ? ' · o câmbio está falando na rede' : ' · nenhuma mensagem conhecida do câmbio';
        if (e.naoEscuta) passo(4, 'alerta', 'o adaptador respondeu "OK" e não escutou: escuta fingida');
        else passo(4, e.ids.length ? 'ok' : 'nada', e.ids.length ? `${e.ids.length} ID(s) ouvidos${fala}` : 'escutou, mas nada passou');
      } else if (comprovado(t, 'CRA', 'CAF0')) {
        r.escuta = await escutarCarona(elm);
        const e = r.escuta;
        const g = e.cambio ? 'o câmbio está falando na rede (0x440/0x540)' : 'nada do câmbio (0x440/0x540)';
        passo(4, e.cambio ? 'ok' : 'nada', `de carona num pedido OBD padrão (o adaptador finge o ATMA): ${g}`);
      } else {
        r.escuta = { modo: 'nenhum', ids: [], quadros: 0, bufferCheio: false, cambio: null, amostra: [], naoEscuta: true };
        passo(4, 'pulado', `pulado: o adaptador finge ${lista(fingidos(t, 'MA', 'CFCM', 'CRA', 'CAF0'))}: não dá para escutar com ele`);
      }

      passo(5, 'rodando');
      if (cumpre(t, 'SH', 'CRA')) {
        r.uds = await sondarUDS(elm);
        passo(5, r.uds.fala ? 'ok' : 'nada', r.uds.fala ? `${r.uds.itens.length} dado(s)` : r.uds.respondeu ? 'respondeu, mas não fala UDS' : 'sem resposta');
      } else passo(5, 'pulado', pulo(t, 'SH', 'CRA'));

      if (r.protocolo.numero === '6') {
        passo(6, 'rodando');
        if (cumpre(t, 'SH', 'CRA', 'CAF0')) {
          r.tp20 = await sondarTP20(elm);
          passo(6, r.tp20.abriu ? 'ok' : 'nada', r.tp20.abriu ? `canal aberto · ${r.tp20.blocos.length} bloco(s)` : r.tp20.erro);
        } else passo(6, 'pulado', pulo(t, 'SH', 'CRA', 'CAF0'));
        passo(7, 'rodando');
        if (cumpre(t, 'SH', 'CRA', 'CAF0')) {
          r.motorVW = await sondarMotorVW(elm);
          const mt = r.motorVW;
          passo(7, mt.tp20.abriu || mt.uds.fala ? 'ok' : 'nada', `TP2.0: ${mt.tp20.abriu ? 'sim' : 'não'} · UDS: ${mt.uds.fala ? 'sim' : 'não'}`);
        } else passo(7, 'pulado', pulo(t, 'SH', 'CRA', 'CAF0'));
      } else {
        passo(6, 'pulado', 'TP2.0 só em CAN 500 kbps');
        passo(7, 'pulado', 'TP2.0 só em CAN 500 kbps');
      }
    } else {
      for (const i of [4, 5, 6, 7]) passo(i, 'pulado', 'precisa de CAN 11 bit');
    }

    passo(8, 'rodando');
    const lk = await sondarLinhasK(elm, { espera: esperaK });
    r.linhaK = lk.cambio;
    r.linhaKMotor = lk.motor;
    const k = r.linhaK;
    const m = r.linhaKMotor;
    const mTxt = m.identificacao ? 'motor respondeu' : 'motor não respondeu';
    const onde = k.cabecalho && k.cabecalho !== k.alvo ? ` no endereço ${k.cabecalho}` : '';
    const b = k.busca;
    const viaBusca = b?.achou ? ` (achado na busca da v6: ${b.achou.cab === 'funcional' ? 'pergunta para todos' : `cabeçalho ${b.achou.cab}`}, pedido ${espacar(b.achou.pedido)}, pausa de ${b.pausa} ms)` : '';
    const semBusca = b && !b.achou ? ` · busca da v6: ${b.sondas.length} pedido(s) em ${b.rodadas} rodada(s), nenhum respondeu` : '';
    const kTxt = k.identificacao
      ? `câmbio respondeu${onde}${viaBusca}: ${k.identificacao}`
      : k.cabecalho
        ? `câmbio respondeu${onde || ` no endereço ${k.cabecalho}`}${viaBusca}, sem identificação`
        : `câmbio: ${k.palavras ? `palavras-chave ${k.palavras} (${k.protocolo}) · ` : ''}${k.erro ?? 'sem resposta'}${semBusca}`;
    passo(8, k.identificacao || k.cabecalho ? 'ok' : k.palavras ? 'alerta' : 'nada', `${mTxt} · ${kTxt}`);

    passo(9, 'rodando');
    await voltarAoNormal(elm);
    passo(9, 'ok');
  } catch (e) {
    const i = r.passos.findIndex((p) => p.estado === 'rodando');
    if (i >= 0) passo(i, 'falhou', e.message);
    r.erro = e.message;
  }
  return r;
}

// v4: teste rápido, para o dia em que chega um adaptador novo: fica ou devolve.
export const PASSOS_TESTE = ['Adaptador', 'Ligar com o carro', 'Teste do adaptador: o que ele cumpre e o que finge', 'Adaptador de volta ao normal'];

export function vereditoCompra(r) {
  const t = r?.testeAdaptador;
  if (!r?.adaptador?.versao) return { aprovado: null, titulo: 'Sem veredito', texto: 'o adaptador não respondeu' };
  if (!r.protocolo?.ok) return { aprovado: null, titulo: 'Sem veredito', texto: 'o adaptador não falou com o carro: ignição ligada e adaptador bem encaixado?' };
  if (!t) return { aprovado: null, titulo: 'Sem veredito', texto: 'o teste usa a rede CAN 11 bit, e este carro respondeu por outro protocolo' };
  if (t.tipo === 'cumpre') return { aprovado: true, titulo: 'Aprovado', texto: `${t.texto}: pode ficar com ele` };
  if (t.tipo === 'clone') return { aprovado: false, titulo: 'Reprovado', texto: `${t.texto}: se puder, devolva` };
  // v5: nada fingido e todos os comandos da rede CAN comprovados: aprovado (o da linha K se confirma no "Ler tudo")
  if (!t.falsos?.length && comprovado(t, 'MA', 'SH', 'CRA', 'CFCM', 'CAF0')) {
    return { aprovado: true, titulo: 'Aprovado', texto: `${t.texto}: nada fingido, pode ficar com ele` };
  }
  return { aprovado: null, titulo: 'Inconclusivo', texto: `${t.texto}: rode de novo com a ignição ligada` };
}

export async function testarSoAdaptador(elm, { aoPasso = () => {}, demo = false } = {}) {
  const r = {
    versao: VERSAO,
    soAdaptador: true,
    quando: new Date().toISOString(),
    demo,
    passos: PASSOS_TESTE.map((nome) => ({ nome, estado: 'espera', detalhe: '' })),
    adaptador: null,
    protocolo: null,
    testeAdaptador: null,
    veredito: null,
    erro: null,
  };
  const passo = (i, estado, detalhe = '') => {
    Object.assign(r.passos[i], { estado, detalhe });
    aoPasso(i, r.passos[i], r);
  };
  try {
    passo(0, 'rodando');
    r.adaptador = await lerAdaptador(elm);
    if (!r.adaptador.versao) passo(0, 'falhou', 'o adaptador não respondeu');
    else {
      const chip = r.adaptador.chip?.firmware ?? r.adaptador.chip?.hardware;
      passo(0, 'ok', [r.adaptador.versao, chip, r.adaptador.tensaoTxt].filter(Boolean).join(' · '));
      passo(1, 'rodando');
      r.protocolo = await ligarCarro(elm);
      if (!r.protocolo.ok) passo(1, 'falhou', r.protocolo.motivo);
      else {
        passo(1, 'ok', `${r.protocolo.numero} = ${r.protocolo.nome}`);
        passo(2, 'rodando');
        if (ehCAN11(r.protocolo.numero)) {
          r.testeAdaptador = await testarAdaptador(elm, { motor: r.protocolo.responderam.includes('7E8') });
          const t = r.testeAdaptador;
          passo(2, t.tipo === 'clone' ? 'alerta' : 'ok', t.tipo === 'clone' ? `clone: ${t.texto}` : t.texto);
        } else passo(2, 'pulado', 'os testes usam a rede CAN 11 bit');
        passo(3, 'rodando');
        await voltarAoNormal(elm);
        passo(3, 'ok');
      }
    }
  } catch (e) {
    const i = r.passos.findIndex((p) => p.estado === 'rodando');
    if (i >= 0) passo(i, 'falhou', e.message);
    r.erro = e.message;
  }
  r.veredito = vereditoCompra(r);
  return r;
}

// Ao vivo: rotação, velocidade, temperatura e tensão, em ciclo.
export const PIDS_AO_VIVO = ['010C', '010D', '0105', '0142'];

export function criarAoVivo(elm, proto, { aoValor = () => {} } = {}) {
  let ligado = false;
  const amostras = [];
  const t0 = Date.now();
  return {
    amostras,
    get ligado() {
      return ligado;
    },
    async iniciar() {
      ligado = true;
      while (ligado) {
        const linha = { s: (Date.now() - t0) / 1000 };
        for (const pid of PIDS_AO_VIVO) {
          if (!ligado) break;
          const r = mensagens(await tentar(elm, pid, { timeout: 2000 }), proto);
          const lista = r.porId.get('7E8') ?? r.porId.get('10') ?? [...r.porId.values()][0];
          const v = lerPID(lista?.[0]);
          if (v?.nome) {
            linha[v.pid] = v.valor;
            aoValor(v);
          }
        }
        amostras.push(linha);
      }
    },
    parar() {
      ligado = false;
    },
  };
}

export function paraCSV(amostras) {
  const num = (x) => (x === undefined ? '' : String(x).replace('.', ','));
  const linhas = ['tempo_s;rotacao_rpm;velocidade_kmh;temp_motor_C;tensao_V'];
  for (const a of amostras) linhas.push([num(a.s.toFixed(1)), num(a[0x0c]), num(a[0x0d]), num(a[0x05]), num(a[0x42])].join(';'));
  return linhas.join('\n');
}
