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
export const VERSAO = '4';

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

// Linha K: início lento (5 baud) no endereço pedido e pedidos KWP2000 só de leitura.
// baud 10 = 10400 (o normal); 96 = 9600 (módulos VW antigos). completo: lê também falhas e blocos.
export async function sondarLinhaK(elm, { endereco = 0x02, baud = 10, completo = true } = {}) {
  const alvo = hex2(endereco);
  const k = {
    alvo, baud: baud === 96 ? 9600 : 10400, iniciou: false, palavras: null, protocolo: null, endereco: null,
    identificacao: null, falhas: null, blocos: [], erro: null, bruto: null,
  };
  // ATPC fecha a sessão anterior (outro endereço); ATIB escolhe a velocidade
  for (const c of ['ATPC', 'ATSP4', `ATIB${baud}`, `ATIIA${alvo}`, 'ATKW0', 'ATAL', `ATSH81${alvo}F1`]) {
    const r = await tentar(elm, c);
    if (r.includes('?')) {
      k.erro = `o adaptador não aceitou ${c}`;
      return k;
    }
  }
  const t = await tentar(elm, '1A9B', { ctx: 'kwp', timeout: 15000 });
  k.bruto = t || 'sem resposta';
  const kwTxt = await tentar(elm, 'ATKW');
  k.kwBruto = kwTxt || 'sem resposta';
  const m = kwTxt.match(/1:\s*([0-9A-F]{2})\s*2:\s*([0-9A-F]{2})/i);
  const kw = m && !(m[1] === '00' && m[2] === '00') ? m : null; // 00 00 = nenhuma palavra recebida
  if (kw) {
    k.palavras = `${kw[1]} ${kw[2]}`.toUpperCase();
    k.protocolo = protocoloK(parseInt(kw[1], 16), parseInt(kw[2], 16));
  }
  const a = analisar(t, '4');
  // a resposta deve vir do endereço pedido; se vier de outro, vale a primeira resposta à identificação
  const q = a.quadros.find((x) => x.id === alvo) ?? a.quadros.find((x) => x.id && [0x5a, 0x7f].includes(x.bytes[0]));
  const id = q?.bytes;
  k.endereco = q?.id ?? null;
  k.iniciou = Boolean(id || kw || a.outras.some((l) => l.startsWith('BUS INIT')));
  if (!id) {
    k.erro = a.erros[0] ? `${a.erros[0].motivo} (${a.erros[0].linha})` : 'sem resposta';
    return k;
  }
  if (id[0] !== 0x5a) {
    const rec = lerRecusa(id);
    k.erro = `resposta à identificação: ${hexBytes(id)}${rec ? ` (${rec.texto})` : ''}`;
    return k;
  }
  k.identificacao = ascii(id.slice(2));
  if (!completo) return k;
  const pedir = async (cmd, timeout = 5000) => analisar(await tentar(elm, cmd, { ctx: 'kwp', timeout }), '4').quadros.find((x) => x.id === k.endereco)?.bytes;
  const f = await pedir('1802FF00');
  if (f?.[0] === 0x58) k.falhas = { quantidade: f[1], lista: lerDTCsKWP(f), bruto: hexBytes(f) };
  let seguidas = 0;
  for (let n = 1; n <= 12 && seguidas < 2; n++) {
    const bm = await pedir(`21${hex2(n)}`, 4000);
    const bl = lerBlocoKWP(bm);
    if (bl) {
      k.blocos.push({ ...bl, bruto: hexBytes(bm) });
      seguidas = 0;
    } else seguidas++;
  }
  return k;
}

const resumoK = (k) => ({ alvo: k.alvo, baud: k.baud, iniciou: k.iniciou, palavras: k.palavras, protocolo: k.protocolo, identificacao: k.identificacao, erro: k.erro, bruto: k.bruto, kwBruto: k.kwBruto });

// Motor (01) primeiro, como prova de que a linha K e o endereço (ATIIA) funcionam neste carro e adaptador.
// Depois o câmbio (02) a 10400 e, se não identificar, a 9600 (onde respondem módulos KW1281).
export async function sondarLinhasK(elm) {
  const tentativas = [];
  const motor = await sondarLinhaK(elm, { endereco: 0x01, baud: 10, completo: false });
  tentativas.push(resumoK(motor));
  let cambio = await sondarLinhaK(elm, { endereco: 0x02, baud: 10 });
  tentativas.push(resumoK(cambio));
  if (!cambio.identificacao) {
    const lento = await sondarLinhaK(elm, { endereco: 0x02, baud: 96 });
    tentativas.push(resumoK(lento));
    if (lento.identificacao || (lento.palavras && !cambio.palavras)) cambio = lento;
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

export async function lerTudo(elm, { aoPasso = () => {}, demo = false } = {}) {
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
    const lk = await sondarLinhasK(elm);
    r.linhaK = lk.cambio;
    r.linhaKMotor = lk.motor;
    const k = r.linhaK;
    const m = r.linhaKMotor;
    const mTxt = m.identificacao ? 'motor respondeu' : 'motor não respondeu';
    const kTxt = k.identificacao
      ? `câmbio respondeu: ${k.identificacao}`
      : `câmbio: ${k.palavras ? `palavras-chave ${k.palavras} (${k.protocolo}) · ` : ''}${k.erro ?? 'sem resposta'}`;
    passo(8, k.identificacao ? 'ok' : 'nada', `${mTxt} · ${kTxt}`);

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
