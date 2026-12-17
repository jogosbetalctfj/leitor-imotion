// Roteiro "Ler tudo": adaptador → carro → OBD padrão → sondas do câmbio → adaptador ao normal.
// Só leitura. Cada passo registra o que conseguiu e o que ficou AUSENTE.
import { PROTOCOLOS, analisar, ascii, ehCAN, ehCAN11, hexBytes, lerDTCs, lerDTCsUDS, lerPID, lerRecusa, lerStatus, lerTextoModo9, mensagens } from './protocolo.js';
import { TempoEsgotado } from './elm.js';
import { sondarTP20 } from './tp20.js';

export const PASSOS = [
  'Adaptador',
  'Ligar com o carro',
  'OBD padrão: módulos, falhas e nomes',
  'Câmbio: sonda UDS (7E1 → 7E9)',
  'Câmbio: sonda VW TP2.0 (endereço 02)',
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
  return { versao, descricao, tensaoTxt, tensao: v ? Number(v[1]) : null };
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
  const o = { modulos: {}, falhas: [], vin: null, calibracao: null, instantaneo: [], ausentes: [] };
  const mod = (id) => (o.modulos[id] ??= { id, papel: PAPEL[id] ?? 'papel desconhecido', nome: null, status: null });
  const pedir = async (cmd) => mensagens(await tentar(elm, cmd, { timeout: 6000 }), proto);

  const st = await pedir('0101');
  for (const [id, lista] of st.porId) mod(id).status = lerStatus(lista[0]);

  for (const [modo, tipo] of [['03', 'confirmada'], ['07', 'pendente'], ['0A', 'permanente']]) {
    const r = await pedir(modo);
    if (!r.porId.size) o.ausentes.push(`falhas ${tipo}s (modo ${modo}): ${r.erros[0]?.motivo ?? 'sem resposta'}`);
    for (const [id, lista] of r.porId) {
      mod(id);
      for (const m of lista) {
        if (m[0] !== 0x40 + parseInt(modo, 16)) continue;
        for (const d of lerDTCs(m, can)) o.falhas.push({ id, tipo, ...d });
      }
    }
  }

  const vin = await pedir('0902');
  o.vin = lerTextoModo9([...vin.porId.values()][0], can);
  if (!o.vin) o.ausentes.push('chassi (VIN) pelo OBD');
  const cal = await pedir('0904');
  o.calibracao = lerTextoModo9([...cal.porId.values()][0], can);
  const nomes = await pedir('090A');
  for (const [id, lista] of nomes.porId) mod(id).nome = lerTextoModo9(lista, can);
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

export async function voltarAoNormal(elm) {
  await prepararAdaptador(elm);
  await tentar(elm, 'ATSP0');
  await tentar(elm, '0100', { timeout: 25000 });
}

export async function lerTudo(elm, { aoPasso = () => {}, demo = false } = {}) {
  const r = {
    versao: 1,
    quando: new Date().toISOString(),
    demo,
    passos: PASSOS.map((nome) => ({ nome, estado: 'espera', detalhe: '' })),
    adaptador: null,
    protocolo: null,
    obd: null,
    uds: null,
    tp20: null,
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

    passo(2, 'rodando');
    r.obd = await lerOBD(elm, r.protocolo.numero);
    passo(2, 'ok', `${Object.keys(r.obd.modulos).length} módulo(s) · ${r.obd.falhas.length} falha(s)`);

    if (!ehCAN11(r.protocolo.numero)) {
      passo(3, 'pulado', 'as sondas do câmbio precisam de CAN 11 bit');
      passo(4, 'pulado', 'as sondas do câmbio precisam de CAN 11 bit');
      passo(5, 'ok', 'nada a restaurar');
      return r;
    }
    passo(3, 'rodando');
    r.uds = await sondarUDS(elm);
    passo(3, r.uds.fala ? 'ok' : 'nada', r.uds.fala ? `${r.uds.itens.length} dado(s)` : r.uds.respondeu ? 'respondeu, mas não fala UDS' : 'sem resposta');

    if (r.protocolo.numero === '6') {
      passo(4, 'rodando');
      r.tp20 = await sondarTP20(elm);
      passo(4, r.tp20.abriu ? 'ok' : 'nada', r.tp20.abriu ? `canal aberto · ${r.tp20.blocos.length} bloco(s)` : r.tp20.erro);
    } else passo(4, 'pulado', 'TP2.0 só em CAN 500 kbps');

    passo(5, 'rodando');
    await voltarAoNormal(elm);
    passo(5, 'ok');
  } catch (e) {
    const i = r.passos.findIndex((p) => p.estado === 'rodando');
    if (i >= 0) passo(i, 'falhou', e.message);
    r.erro = e.message;
  }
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
