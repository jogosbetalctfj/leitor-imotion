// Tradução das respostas do ELM327: linhas → quadros CAN → mensagens.
// E dos dados: códigos de falha (DTC), valores ao vivo (PID) e blocos VW.

export const PROTOCOLOS = {
  1: 'SAE J1850 PWM (41,6 kbps)',
  2: 'SAE J1850 VPW (10,4 kbps)',
  3: 'ISO 9141-2 (linha K)',
  4: 'ISO 14230-4 KWP (linha K, início lento)',
  5: 'ISO 14230-4 KWP (linha K, início rápido)',
  6: 'ISO 15765-4 CAN (11 bit, 500 kbps)',
  7: 'ISO 15765-4 CAN (29 bit, 500 kbps)',
  8: 'ISO 15765-4 CAN (11 bit, 250 kbps)',
  9: 'ISO 15765-4 CAN (29 bit, 250 kbps)',
  A: 'SAE J1939 CAN (29 bit, 250 kbps)',
};

export const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
export const hexBytes = (b) => Array.from(b, hex2).join(' ');
export const ehCAN = (p) => /^[6-9A-C]$/.test(String(p));
export const ehCAN11 = (p) => String(p) === '6' || String(p) === '8';

const ERROS = [
  ['NO DATA', 'o carro não respondeu'],
  ['UNABLE TO CONNECT', 'o adaptador não conseguiu falar com o carro'],
  ['CAN ERROR', 'erro na rede CAN'],
  ['BUS INIT', 'falha ao iniciar a linha K'],
  ['BUS ERROR', 'erro na rede'],
  ['BUS BUSY', 'rede ocupada'],
  ['FB ERROR', 'erro de realimentação'],
  ['DATA ERROR', 'dado com erro'],
  ['RX ERROR', 'erro de recepção'],
  ['BUFFER FULL', 'memória do adaptador cheia'],
  ['STOPPED', 'adaptador interrompido'],
  ['LV RESET', 'tensão baixa no adaptador'],
  ['ERR', 'erro interno do adaptador'],
];

function pares(s) {
  const b = [];
  for (let i = 0; i + 1 < s.length; i += 2) b.push(parseInt(s.slice(i, i + 2), 16));
  return b;
}

// Uma linha com cabeçalho ligado (ATH1). CAN 11 bit: "7E8 06 41 00 BE 3F A8 13".
export function quebrarLinha(linha, protocolo = '6') {
  const s = linha.replace(/\s+/g, '').toUpperCase();
  if (!s || /[^0-9A-F]/.test(s)) return null;
  if (ehCAN11(protocolo)) {
    if (s.length % 2 === 1) return s.length >= 5 ? { id: s.slice(0, 3), bytes: pares(s.slice(3)) } : null;
    return { id: null, bytes: pares(s) };
  }
  if (ehCAN(protocolo)) {
    return s.length >= 10 && s.length % 2 === 0 ? { id: s.slice(0, 8), bytes: pares(s.slice(8)) } : null;
  }
  const b = pares(s); // linha K / J1850: 3 bytes de cabeçalho, dados, soma de verificação
  if (b.length < 4) return { id: null, bytes: b };
  if (String(protocolo) === '4' || String(protocolo) === '5') {
    // KWP2000: o tamanho vem nos 6 bits baixos do 1º byte, ou num 4º byte quando eles são 0
    const n = b[0] & 0x3f;
    return n ? { id: hex2(b[2]), bytes: b.slice(3, 3 + n) } : { id: hex2(b[2]), bytes: b.slice(4, 4 + b[3]) };
  }
  return { id: hex2(b[2]), bytes: b.slice(3, -1) };
}

export function analisar(texto, protocolo = '6') {
  const quadros = [];
  const erros = [];
  const outras = [];
  for (const bruta of String(texto ?? '').split(/[\r\n]+/)) {
    const linha = bruta.trim().toUpperCase();
    if (!linha || linha === '>') continue;
    if (/^[0-9A-F ]+$/.test(linha)) {
      const q = quebrarLinha(linha, protocolo);
      (q ? quadros : outras).push(q ?? linha);
    } else if (linha === '?') {
      erros.push({ linha, motivo: 'comando não entendido pelo adaptador' });
    } else if (linha === 'OK' || linha.startsWith('SEARCHING') || (linha.startsWith('BUS INIT') && !linha.includes('ERROR'))) {
      outras.push(linha);
    } else {
      const e = ERROS.find(([t]) => linha.includes(t));
      if (e) erros.push({ linha, motivo: e[1] });
      else outras.push(linha);
    }
  }
  return { quadros, erros, outras };
}

// Junta quadros ISO-TP (primeiro quadro + consecutivos) por módulo.
export function montarMensagens(quadros, protocolo = '6') {
  const porId = new Map();
  const add = (id, m) => (porId.get(id) ?? porId.set(id, []).get(id)).push(m);
  const parciais = new Map();
  for (const { id, bytes: b } of quadros) {
    if (!ehCAN(protocolo) || id === null) {
      add(id ?? '?', b);
      continue;
    }
    if (!b.length) continue;
    const tipo = b[0] >> 4;
    if (tipo === 0) add(id, b.slice(1, 1 + (b[0] & 0x0f)));
    else if (tipo === 1) parciais.set(id, { total: ((b[0] & 0x0f) << 8) | b[1], dados: b.slice(2), seq: 1 });
    else if (tipo === 2) {
      const p = parciais.get(id);
      if (!p) continue;
      if ((b[0] & 0x0f) !== (p.seq & 0x0f)) p.furo = true;
      p.seq++;
      p.dados.push(...b.slice(1));
      if (p.dados.length >= p.total) {
        const m = p.dados.slice(0, p.total);
        add(id, p.furo ? Object.assign(m, { incompleta: true }) : m); // faltou quadro no meio: bytes fora do lugar
        parciais.delete(id);
      }
    }
  }
  for (const [id, p] of parciais) add(id, Object.assign(p.dados, { incompleta: true }));
  return porId;
}

export function mensagens(texto, protocolo = '6') {
  const a = analisar(texto, protocolo);
  return { porId: montarMensagens(a.quadros, protocolo), erros: a.erros, outras: a.outras };
}

// Código de falha SAE (2 bytes): 17 5F → P175F; C1 00 → U0100.
export function codigoDTC(a, b) {
  return 'PCBU'[a >> 6] + ((a >> 4) & 3) + (a & 0x0f).toString(16).toUpperCase() + hex2(b);
}

// Resposta dos modos 03, 07 e 0A. No CAN vem o número de falhas no 2º byte.
export function lerDTCs(msg, can = true) {
  const comContagem = can && msg.length % 2 === 0;
  const lista = [];
  for (let i = comContagem ? 2 : 1; i + 1 < msg.length; i += 2) {
    if (msg[i] === 0 && msg[i + 1] === 0) continue;
    lista.push({ codigo: codigoDTC(msg[i], msg[i + 1]), bytes: hexBytes([msg[i], msg[i + 1]]) });
  }
  return lista;
}

// Código VAG de 5 dígitos → P (ex.: 16684 → P0300; 17965 → P1557). Conversão a conferir.
export function vagParaP(v) {
  if (v < 16384 || v >= 16384 + 4 * 1024) return null;
  const resto = (v - 16384) % 1024;
  return resto > 999 ? null : `P${Math.floor((v - 16384) / 1024)}${String(resto).padStart(3, '0')}`;
}

const arred = (x, casas = 2) => Math.round(x * 10 ** casas) / 10 ** casas;

export const PIDS = {
  0x04: ['carga do motor', '%', (a) => (a * 100) / 255],
  0x05: ['temperatura do motor', '°C', (a) => a - 40],
  0x0c: ['rotação', 'rpm', (a, b) => (256 * a + b) / 4],
  0x0d: ['velocidade', 'km/h', (a) => a],
  0x0f: ['temperatura do ar admitido', '°C', (a) => a - 40],
  0x11: ['borboleta', '%', (a) => (a * 100) / 255],
  0x21: ['km rodados com a luz de falha acesa', 'km', (a, b) => 256 * a + b],
  0x31: ['km desde que as falhas foram apagadas', 'km', (a, b) => 256 * a + b],
  0x42: ['tensão no módulo', 'V', (a, b) => (256 * a + b) / 1000],
};

export function lerPID(msg) {
  if (msg?.[0] !== 0x41 || msg.length < 3) return null;
  const def = PIDS[msg[1]];
  if (!def) return { pid: msg[1], bytes: hexBytes(msg.slice(2)) };
  return { pid: msg[1], nome: def[0], un: def[1], valor: arred(def[2](msg[2], msg[3] ?? 0)) };
}

export function lerStatus(msg) {
  if (msg?.[0] !== 0x41 || msg[1] !== 0x01 || msg.length < 3) return null;
  return { luzAcesa: (msg[2] & 0x80) !== 0, falhas: msg[2] & 0x7f };
}

export const ascii = (b) => String.fromCharCode(...Array.from(b).filter((c) => c >= 0x20 && c <= 0x7e)).trim();

// Modo 09 (VIN, calibração, nome do módulo). Linha K manda em pedaços numerados.
// Mensagem cortada (faltou quadro) não vira valor: é AUSENTE. O pedaço que chegou sai em pedacoModo9.
export function lerTextoModo9(lista, can = true) {
  if (!lista?.length) return null;
  if (can) return lista[0].incompleta ? null : ascii(lista[0].slice(3)) || null;
  const { pedacos, inteiro } = pedacosModo9K(lista);
  return inteiro ? ascii(pedacos.flatMap((m) => m.slice(3))) || null : null;
}

// v7: na linha K (sem CAN) o texto do modo 09 vem em pedaços numerados (49 pid n + 4 bytes). Só vale inteiro com
// todos os pedaços, em sequência 1..N, sem buraco nem repetido: 5 no 09 02 (chassi) e no 09 0A (nome do módulo),
// múltiplo de 4 no 09 04 (calibração). Faltou pedaço = AUSENTE, como no CAN (achado do fio da oficina, 22/12).
const PEDACOS_MODO9 = { 0x02: (n) => n === 5, 0x0a: (n) => n === 5, 0x04: (n) => n % 4 === 0 };
function pedacosModo9K(lista) {
  const pedacos = lista.filter((m) => m[0] === 0x49 && m.length > 3).sort((x, y) => x[2] - y[2]);
  const pid = pedacos[0]?.[1];
  const emSequencia = pedacos.every((m, i) => m[1] === pid && m[2] === i + 1);
  const total = (PEDACOS_MODO9[pid] ?? (() => true))(pedacos.length);
  return { pedacos, inteiro: pedacos.length > 0 && emSequencia && total };
}

// O que chegou de uma resposta do modo 09 cortada (null se veio inteira), para o relatório mostrar.
export function pedacoModo9(lista, can = true) {
  if (!lista?.length) return null;
  if (can) return lista[0]?.incompleta ? ascii(lista[0].slice(3)) : null;
  const { pedacos, inteiro } = pedacosModo9K(lista);
  return !inteiro && pedacos.length ? ascii(pedacos.flatMap((m) => m.slice(3))) : null;
}

// KWP2000 da VW: blocos de medição (61), falhas (58), recusas (7F).
// Cada campo de bloco = tipo, a, b. v7: fórmulas da tabela pública de valores de medição da VW
// (blafusel.de/obd/obd2_kw1281.html#7, a mesma do kw1281test em Blocks/SensorValue.cs, licença MIT).
// A fórmula dá a unidade; o que cada campo mede (o rótulo) continua AUSENTE sem o arquivo da VW.
const s16 = (a, b) => (((a << 8) | b) >= 0x8000 ? ((a << 8) | b) - 0x10000 : (a << 8) | b);
const FORMULAS = {
  0x01: [(a, b) => 0.2 * a * b, 'rpm'],
  0x02: [(a, b) => 0.002 * a * b, '%'],
  0x03: [(a, b) => 0.002 * a * b, '°'],
  0x05: [(a, b) => a * (b - 100) * 0.1, '°C'],
  0x06: [(a, b) => 0.001 * a * b, 'V'],
  0x07: [(a, b) => 0.01 * a * b, 'km/h'],
  0x08: [(a, b) => 0.1 * a * b, ''],
  0x0c: [(a, b) => 0.001 * a * b, 'Ω'],
  0x0d: [(a, b) => (b - 127) * 0.001 * a, 'mm'],
  0x0e: [(a, b) => 0.005 * a * b, 'bar'],
  0x0f: [(a, b) => 0.01 * a * b, 'ms'],
  0x12: [(a, b) => 0.04 * a * b, 'mbar'],
  0x13: [(a, b) => 0.01 * a * b, 'l'],
  0x14: [(a, b) => (a * (b - 128)) / 128, '%'],
  0x15: [(a, b) => 0.001 * a * b, 'V'],
  0x16: [(a, b) => 0.001 * a * b, 'ms'],
  0x17: [(a, b) => (b / 256) * a, '%'],
  0x18: [(a, b) => 0.001 * a * b, 'A'],
  0x1a: [(a, b) => b - a, '°C'],
  0x1c: [(a, b) => b - a, ''],
  0x21: [(a, b) => (a === 0 ? 100 * b : (100 * b) / a), '%'],
  0x23: [(a, b) => 0.01 * a * b, 'l/h'],
  0x24: [(a, b) => a * 2560 + b * 10, 'km'],
  0x30: [(a, b) => b + a * 255, ''],
  0x34: [(a, b) => b * 0.02 * a - a, 'Nm'], // v7.1 (kw1281test): no câmbio Marelli, bloco 021
  0x36: [(a, b) => a * 256 + b, ''],
  0x37: [(a, b) => (a * b) / 200, 's'],
  0x40: [(a, b) => a + b, 'Ω'],
  0x41: [(a, b) => 0.01 * a * (b - 127), 'mm'],
  0x45: [(a, b) => s16(a, b) * 0.3255, 'bar'],
  0x53: [(a, b) => s16(a, b) * 0.01, 'bar'],
  0x4b: [(a, b) => a * 256 + b, ''], // v7.1 (kw1281test): número de 16 bits; no câmbio Marelli, bloco 030
  0x63: [(a, b) => s16(a, b), ''],
  0x64: [(a, b) => a * b * 0.1, 'bar'],
  0xaf: [(a, b) => a * b * 0.005, 'bar'],
};
// Campos que são texto: 0x11 = duas letras (a e b em ASCII), como as da alavanca e da marcha no câmbio Marelli.
const letra = (x) => (x >= 0x20 && x < 0x7f ? String.fromCharCode(x) : '?');
const TEXTOS = {
  0x11: (a, b) => `"${`${letra(a)}${letra(b)}`.trim()}"`,
};

export function lerBlocoKWP(msg) {
  if (msg?.[0] !== 0x61) return null;
  const campos = [];
  for (let i = 2; i + 2 < msg.length; i += 3) {
    const [tipo, a, b] = [msg[i], msg[i + 1], msg[i + 2]];
    const f = FORMULAS[tipo];
    const tx = TEXTOS[tipo];
    if (f) campos.push({ tipo, a, b, valor: arred(f[0](a, b)), un: f[1] });
    else if (tx) campos.push({ tipo, a, b, texto: tx(a, b) });
    else campos.push({ tipo, a, b });
  }
  return { bloco: msg[1], campos };
}

// v7.2: o estado (status) de uma falha em KWP2000 (ISO 14230-3). Os bits 6 e 5 dizem a situação: 00 sem falha,
// 01 guardada, 10 pendente, 11 presente agora (a mesma leitura da biblioteca ecu_diagnostics, from_kwp_status).
// O bit 7 é o do aviso. Conferido no carro em 22/12/2026: no câmbio Marelli do Voyage, a P175D passou de 20
// (guardada) para E0 (presente agora, bit 7 ligado) logo depois da "Falha no sistema" no painel.
// Os bits 0 a 4 (o tipo do defeito) dependem do fabricante: ficam sem tradução.
export const SITUACOES_KWP = ['sem falha', 'guardada', 'pendente', 'presente agora'];
export function estadoKWP(status) {
  const b = typeof status === 'number' ? status : /^[0-9A-F]{2}$/i.test(String(status ?? '')) ? parseInt(status, 16) : NaN;
  if (!Number.isInteger(b) || b < 0 || b > 0xff) return null;
  const n = (b >> 5) & 3;
  const aviso = (b & 0x80) !== 0;
  const situacao = SITUACOES_KWP[n];
  return { situacao, presente: n === 3, aviso, texto: aviso ? `${situacao}, aviso ligado` : situacao };
}

// Falhas em KWP2000: 58 (por status, serviço 18) e 57 (estado, serviço 17) = quantidade e, para cada uma,
// 2 bytes do código + 1 de status. 53 (serviço 13): o tamanho diz se vem status (3 bytes) ou não (2).
// v7.2: cada falha com status traz também o estado em palavras (estado: 'guardada', 'presente agora'...).
export function lerDTCsKWP(msg) {
  if (![0x58, 0x57, 0x53].includes(msg?.[0])) return [];
  const resto = msg.length - 2;
  const passo = msg[0] === 0x53 && msg[1] * 3 !== resto && msg[1] * 2 === resto ? 2 : 3;
  const lista = [];
  for (let i = 2; i + passo - 1 < msg.length; i += passo) {
    if (passo === 2) {
      const v2 = (msg[i] << 8) | msg[i + 1];
      lista.push({ bytes: hexBytes([msg[i], msg[i + 1]]), status: 'AUSENTE', sae: codigoDTC(msg[i], msg[i + 1]), vag: v2 >= 16384 ? v2 : null, vagP: vagParaP(v2) });
      continue;
    }
    const v = (msg[i] << 8) | msg[i + 1];
    lista.push({
      bytes: hexBytes([msg[i], msg[i + 1]]),
      status: hex2(msg[i + 2]),
      estado: estadoKWP(msg[i + 2]).texto,
      sae: codigoDTC(msg[i], msg[i + 1]),
      vag: v >= 16384 ? v : null,
      vagP: vagParaP(v),
    });
  }
  return lista;
}

// UDS 59 02: falhas de 3 bytes + status.
export function lerDTCsUDS(msg) {
  if (msg?.[0] !== 0x59) return [];
  const lista = [];
  for (let i = 3; i + 3 < msg.length; i += 4) {
    lista.push({ codigo: `${codigoDTC(msg[i], msg[i + 1])}-${hex2(msg[i + 2])}`, status: hex2(msg[i + 3]) });
  }
  return lista;
}

const RECUSAS = {
  0x10: 'recusa geral',
  0x11: 'serviço não suportado',
  0x12: 'subfunção não suportada',
  0x22: 'condições não atendidas',
  0x31: 'fora da faixa (não existe)',
  0x33: 'acesso de segurança negado',
  0x78: 'resposta pendente',
  0x7e: 'não suportado nesta sessão',
  0x7f: 'serviço não suportado nesta sessão',
};

export function lerRecusa(msg) {
  if (msg?.[0] !== 0x7f) return null;
  return { servico: hex2(msg[1]), codigo: hex2(msg[2]), texto: RECUSAS[msg[2]] ?? 'recusa sem descrição' };
}
