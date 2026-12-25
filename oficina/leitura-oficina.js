// A leitura da oficina, só leitura e sem perguntar nada a ninguém. A ordem importa:
//   1. o adaptador e o carro respondem (tomada de 24 V: para na hora, porque o adaptador é de 12 V);
//   2. a ficha de fábrica: marca, ano-modelo, modelo provável, combustível, norma e número da central (o chassi em si não fica, ver chassi.js);
//   3. as falhas, o retrato, os sensores e os testes que o carro faz sozinho;
//   4. o que a ficha pede: o câmbio I-Motion nos Volkswagen que podem ter um e os outros módulos (ABS, airbag, painel…), nos endereços da marca.
//
// Cada lista de falhas sai com um estado, porque são coisas diferentes:
//   'lida'           o carro respondeu (a lista vazia quer dizer "nenhuma falha")
//   'não suportado'  o carro respondeu que não oferece essa lista
//   'sem resposta'   o carro ficou calado nesse pedido
//   'cortada'        chegou só um pedaço: lista pela metade não é lista
import { TempoEsgotado } from '../src/elm.js';
import { ligarCarro } from '../src/leitura.js';
import { ascii, codigoDTC, ehCAN, hex2, lerDTCs, lerStatus, mensagens } from '../src/protocolo.js';
import { lerCambioVW, podeTerIMotion } from './cambio-vw.js';
import { descartarChassi, marcaEAno } from './chassi.js';
import { lerOutrosModulos } from './modulos.js';
import { modeloDoChassi } from './saber/modelos.js';
import { nomeDoModulo, temLinhaKDaVW } from './saber/modulos.js';
import {
  COMBUSTIVEL, MALHA, NO_RETRATO, NORMA, ORDEM, SEM_MAPA, SENSORES, arredondar, ehCompressao, ehDiesel, lerEscapamento, lerQueima, lerSensor, lerSonda, lerTestes, lerViagens, letrasDoModo9, numeroDaCentral,
} from './sensores.js';

export const VERSAO = 'ensaio 6.1';
export const PASSOS = {
  adaptador: 'Falando com o adaptador',
  carro: 'Chamando o carro',
  ficha: 'Vendo que carro é',
  falhas: 'Lendo as falhas',
  retrato: 'Lendo o retrato da falha',
  sensores: 'Lendo os sensores',
  testes: 'Vendo os testes que o carro faz sozinho',
  cambio: 'Procurando o câmbio I\u2011Motion',
  outros: 'Procurando os outros módulos',
};
const SEMPRE = ['adaptador', 'carro', 'ficha', 'falhas', 'retrato', 'sensores'];

// Bateria de 12 V não passa disso nem com o alternador descontrolado; caminhão e ônibus começam em 24.
const TENSAO_DE_24 = 18;

const VOLTAS = 8; // quantas vezes repete os sensores rápidos, para ver se estão firmes
const SEGUNDOS_DE_VOLTAS = 8; // na linha K, que é lenta, para antes

async function tentar(elm, cmd, timeout) {
  try {
    return await elm.enviar(cmd, timeout ? { timeout } : undefined);
  } catch (e) {
    if (e instanceof TempoEsgotado) return '';
    throw e;
  }
}

// O adaptador vivo sempre diz alguma coisa, nem que seja NO DATA. Dois silêncios seguidos no meio da leitura = a ligação caiu.
export function pedirComVigia(elm, protocolo) {
  let mudo = 0;
  return async (cmd) => {
    try {
      const resp = mensagens(await elm.enviar(cmd, { timeout: 6000 }), protocolo);
      mudo = 0;
      return resp;
    } catch (e) {
      if (!(e instanceof TempoEsgotado) || ++mudo >= 2) throw e;
      return mensagens('', protocolo);
    }
  };
}

// O adaptador está vivo? Pergunta duas vezes antes de dizer que ele está mudo (até 8 s).
export async function acordarAdaptador(elm) {
  const a = (await tentar(elm, 'ATZ', 5000)) || (await tentar(elm, 'ATI', 3000));
  if (!a) return null;
  for (const c of ['ATE0', 'ATL0', 'ATS1', 'ATH1', 'ATAT1']) await tentar(elm, c);
  const versao = await tentar(elm, 'ATI');
  const v = (await tentar(elm, 'ATRV')).match(/(\d+(?:\.\d+)?)\s*V/i);
  return { versao: versao && !versao.includes('?') ? versao : null, tensao: v ? Number(v[1]) : null };
}

// aoPasso({ i, de, texto, id, achados }): achados são os módulos que já responderam. sinal: AbortSignal que encerra a busca deles, e só ela.
export async function lerMotor(elm, opcoes) {
  try {
    return await lerTudo(elm, opcoes);
  } finally {
    descartarChassi(elm.log); // de novo, no fim: uma resposta atrasada também sai, tenha a leitura terminado ou não
  }
}

// Só o câmbio, sem repetir o motor: para quando ele não respondeu na leitura (r). Nunca falha: o que deu errado vira o estado do câmbio.
export async function relerCambio(elm, r, { aoPasso } = {}) {
  const passo = (i, id) => aoPasso?.({ i, de: 2, texto: PASSOS[id], id });
  const nada = (estado) => ({ estado, sistema: null, caminho: null, identificacao: null, falhas: null, valores: [] });
  try {
    passo(0, 'adaptador');
    const adaptador = await acordarAdaptador(elm);
    if (!adaptador) return nada('sem adaptador');
    passo(1, 'cambio');
    const can = ehCAN(r.rede?.numero);
    if (can && !(await ligarCarro(elm)).ok) return nada('não respondeu'); // na rede CAN, o adaptador precisa achar o carro antes
    return await lerCambioVW(elm, { can, modelo: r.carro?.modelo });
  } catch {
    return nada('caiu');
  }
}

async function lerTudo(elm, { aoPasso, sinal, agora = () => new Date() } = {}) {
  const r = {
    versao: VERSAO, quando: agora().toISOString(), ok: false, etapa: null, motivo: null, adaptador: null, rede: null, modulos: [], motor: null,
    carro: null, combustivel: null, compressao: null, norma: null, central: null,
    motorLigado: null, luz: null, contagem: null, falhas: [], listas: {}, retrato: { estado: 'sem resposta', codigo: null, valores: [] },
    sensores: [], sondas: [], variacao: [], malha: null, testes: null, queima: null, viagens: null, cambio: null, outros: null, segundos: null,
  };
  const inicio = Date.now();
  let passos = SEMPRE;
  const passo = (id, achados = []) => aoPasso?.({ i: passos.indexOf(id), de: passos.length, texto: PASSOS[id], id, achados });
  const parar = (etapa, motivo) => Object.assign(r, { etapa, motivo, segundos: Math.round((Date.now() - inicio) / 1000) });

  passo('adaptador');
  r.adaptador = await acordarAdaptador(elm);
  if (!r.adaptador) return parar('adaptador-mudo', 'o adaptador não respondeu');
  if (r.adaptador.tensao >= TENSAO_DE_24) return parar('voltagem', `${r.adaptador.tensao} V na tomada`);

  passo('carro');
  const carro = await ligarCarro(elm);
  if (!carro.ok) return parar('carro-mudo', carro.motivo);
  r.rede = { numero: carro.numero, nome: carro.nome };
  const can = ehCAN(carro.numero);
  const pedir = pedirComVigia(elm, carro.numero);
  const achar = (resp, id, modo, pid) => resp.porId.get(id)?.find((m) => m[0] === 0x40 + modo && (pid === undefined || m[1] === pid) && !m.incompleta);

  // o que cada módulo oferece, para só pedir o que existe
  const oferece = new Map();
  for (const base of [0x00, 0x20, 0x40, 0x60, 0x80, 0xa0]) {
    if (base && ![...oferece.values()].some((s) => s.has(base))) break;
    const resp = await pedir(`01${hex2(base)}`);
    for (const id of resp.porId.keys()) {
      const m = achar(resp, id, 1, base);
      if (!oferece.has(id)) oferece.set(id, new Set());
      if (!m || m.length < 6) continue;
      for (let i = 0; i < 32; i++) if (m[2 + (i >> 3)] & (0x80 >> (i & 7))) oferece.get(id).add(base + 1 + i);
    }
  }
  r.modulos = [...oferece.keys()].sort();
  r.motor = r.modulos.find((id) => oferece.get(id).has(0x0c)) ?? r.modulos[0] ?? null;
  const doMotor = oferece.get(r.motor);
  const mapa = doMotor?.size ? doMotor : null;
  const ler = async (pid) => achar(await pedir(`01${hex2(pid)}`), r.motor, 1, pid)?.slice(2);
  const tabela = async (pid, nomes, outro) => {
    const t = mapa?.has(pid) ? (await ler(pid))?.[0] : 0;
    return t ? nomes[t] ?? `${outro} ${t}` : null;
  };

  passo('ficha');
  await lerIdentidade(elm, r, { can, protocolo: carro.numero, ano: agora().getFullYear() });
  r.combustivel = await tabela(0x51, COMBUSTIVEL, 'tipo');
  r.norma = await tabela(0x1c, NORMA, 'código');
  const status = achar(await pedir('0101'), r.motor, 1, 0x01); // aqui, porque também diz se o motor é diesel
  if (status) {
    const s = lerStatus(status);
    r.luz = s?.luzAcesa ?? null;
    r.contagem = s?.falhas ?? null;
    r.testes = lerTestes(status);
    r.compressao = ehCompressao(status);
  }
  const comIMotion = podeTerIMotion(r.carro) && !ehDiesel(r); // Amarok não teve I-Motion
  const comOutros = can || temLinhaKDaVW(r.carro?.marca);
  passos = [...SEMPRE, ...(can ? ['testes'] : []), ...(comIMotion ? ['cambio'] : []), ...(comOutros ? ['outros'] : [])];

  passo('falhas');
  const porChave = new Map();
  for (const [modo, tipo] of [['03', 'confirmada'], ['07', 'pendente'], ['0A', 'permanente']]) {
    const resp = await pedir(modo);
    const visto = { lida: false, cortada: false, recusa: false };
    for (const [id, msgs] of resp.porId) {
      for (const m of msgs) {
        if (m[0] === 0x7f) visto.recusa = true;
        if (m[0] !== 0x40 + parseInt(modo, 16)) continue;
        if (m.incompleta) {
          visto.cortada = true;
          continue;
        }
        visto.lida = true;
        for (const { codigo } of lerDTCs(m, can)) {
          const f = porChave.get(`${id} ${codigo}`) ?? porChave.set(`${id} ${codigo}`, { codigo, modulo: id, tipos: [] }).get(`${id} ${codigo}`);
          if (!f.tipos.includes(tipo)) f.tipos.push(tipo);
        }
      }
    }
    let estado = visto.cortada ? 'cortada' : visto.lida ? 'lida' : visto.recusa ? 'não suportado' : 'sem resposta';
    // Na linha K, o carro sem falha confirmada pode ficar calado no modo 03: vale a contagem que ele deu no 0101.
    if (modo === '03' && estado === 'sem resposta' && r.contagem === 0) estado = 'lida';
    r.listas[tipo] = estado;
  }
  r.falhas = [...porChave.values()];
  // O carro diz quantas falhas confirmadas tem: se vieram menos códigos, a lista está incompleta.
  const confirmadas = r.falhas.filter((f) => f.modulo === r.motor && f.tipos.includes('confirmada')).length;
  if (r.listas.confirmada === 'lida' && r.contagem > confirmadas) r.listas.confirmada = 'cortada';

  passo('retrato');
  const dono = achar(await pedir('020200'), r.motor, 2, 0x02);
  if (dono) {
    const [a, b] = dono.slice(-2);
    r.retrato.estado = 'lida';
    if (a || b) {
      r.retrato.codigo = codigoDTC(a, b);
      const bits = new Map();
      for (const base of [0x00, 0x20, 0x40]) {
        if (base && !((bits.get(base - 0x20)?.[3] ?? 0) & 1)) break; // o último bit de cada mapa diz se há mais uma página
        bits.set(base, achar(await pedir(`02${hex2(base)}00`), r.motor, 2, base)?.slice(-4));
      }
      const tem = (pid) => (bits.get(0) ? Boolean((bits.get((pid - 1) & 0xe0)?.[((pid - 1) & 0x1f) >> 3] ?? 0) & (0x80 >> ((pid - 1) & 7))) : pid <= 0x20);
      for (const pid of NO_RETRATO.filter(tem)) {
        const q = achar(await pedir(`02${hex2(pid)}00`), r.motor, 2, pid);
        const v = q && lerSensor(pid, q.slice(-SENSORES[pid].tam));
        if (v) r.retrato.valores.push(v);
      }
    }
  }

  passo('sensores');
  for (const pid of mapa ? ORDEM.filter((p) => mapa.has(p)) : SEM_MAPA) {
    const dados = await ler(pid);
    const v = dados && lerSensor(pid, dados);
    if (v) r.sensores.push(v);
  }
  if (mapa) {
    const quatroBancos = mapa.has(0x1d) && !mapa.has(0x13);
    for (const base of [0x14, 0x24, 0x34]) {
      for (let pid = base; pid < base + 8; pid++) {
        const v = mapa.has(pid) ? lerSonda(pid, await ler(pid), quatroBancos) : null;
        if (v) r.sondas.push(v);
      }
    }
    for (const pid of [0x78, 0x79]) if (mapa.has(pid)) r.sensores.push(...lerEscapamento(pid, await ler(pid)));
    if (mapa.has(0x03)) r.malha = MALHA[(await ler(0x03))?.[0]] ?? null;
  }
  const rpm = r.sensores.find((s) => s.pid === 0x0c)?.valor;
  r.motorLigado = rpm === undefined ? null : rpm > 400;
  if (r.motorLigado) r.variacao = await repetir(r, ler);
  r.ok = true; // daqui em diante é a mais: se a ligação cair, o que já veio vale

  try {
    if (can) {
      passo('testes');
      await lerTestesDoCarro(r, pedir);
    }
    if (comIMotion) {
      passo('cambio');
      r.cambio = await lerCambioVW(elm, { can, modelo: r.carro?.modelo });
    }
    if (comOutros) passo('outros');
    r.outros = await lerOutrosModulos(elm, {
      numero: carro.numero, marca: r.carro?.marca, ano: r.carro?.ano, comCambio: !comIMotion, sinal,
      andando: r.sensores.find((s) => s.pid === 0x0d)?.valor > 0, // com o carro parado: é a hora de conversar com o freio e a direção
      aoAchar: (modulos) => passo('outros', modulos.map(nomeDoModulo)),
    });
  } catch {
    if (comIMotion) r.cambio ??= { estado: 'caiu', sistema: null, caminho: null, identificacao: null, falhas: null, valores: [] };
    r.outros ??= { estado: 'caiu', motivo: null, modulos: [], calados: [], poupados: [] };
  }
  r.segundos = Math.round((Date.now() - inicio) / 1000);
  return r;
}

// A ficha de fábrica: o número da central e, do chassi, só a marca, o ano-modelo e o modelo provável. O número do chassi sai do registro
// antes do pedido seguinte. Carro que cala aqui não perde a leitura: a ficha fica AUSENTE, e o resto continua.
async function lerIdentidade(elm, r, { can, protocolo, ano }) {
  const pedir = async (cmd) => mensagens(await tentar(elm, cmd, 6000), protocolo).porId;
  r.central = numeroDaCentral(letrasDoModo9((await pedir('0904')).get(r.motor), 0x04, can));
  try {
    for (const msgs of (await pedir('0902')).values()) {
      const chassi = ascii(letrasDoModo9(msgs, 0x02, can));
      const quem = marcaEAno(chassi, ano);
      if (quem) r.carro ??= { ...quem, modelo: modeloDoChassi(chassi) };
    }
    // Esgotou o tempo: a resposta pode chegar atrasada. Conversa um instante só com o adaptador antes de perguntar outra coisa ao carro.
    if (elm.log.at(-1)?.dir === '!') await tentar(elm, 'ATI', 3000);
  } finally {
    descartarChassi(elm.log);
  }
}

// Os mesmos poucos sensores, várias vezes seguidas: um número só não diz se a marcha lenta falha ou se a sonda trabalha.
async function repetir(r, ler) {
  const daFrente = r.sondas.find((s) => s.nome.startsWith('sonda 1'))?.pid;
  const pids = [0x0c, 0x0b, 0x06, daFrente].filter((pid) => pid && [...r.sensores, ...r.sondas].some((s) => s.pid === pid));
  const vistos = new Map(pids.map((pid) => [pid, []]));
  const inicio = Date.now();
  for (let volta = 0; volta < VOLTAS && Date.now() - inicio < SEGUNDOS_DE_VOLTAS * 1000; volta++) {
    for (const pid of pids) {
      const dados = await ler(pid);
      const v = dados && (pid === daFrente ? lerSonda(pid, dados) : lerSensor(pid, dados));
      if (v) vistos.get(pid).push(v);
    }
  }
  return [...vistos.values()].filter((l) => l.length > 2).map((l) => {
    const valores = l.map((v) => v.valor);
    const { valor: _, ...qual } = l[0];
    return { ...qual, min: Math.min(...valores), max: Math.max(...valores), n: l.length };
  });
}

// O que o carro mede sozinho enquanto anda, só na rede CAN: queimas que falharam em cada cilindro e quantas viagens foram longas.
async function lerTestesDoCarro(r, pedir) {
  const doMotor = async (cmd) => (await pedir(cmd)).porId.get(r.motor)?.[0];
  if (!ehDiesel(r)) {
    const mapa = await doMotor('06A0');
    if (mapa?.[0] === 0x46 && mapa.length >= 6) {
      const cilindros = [];
      for (let c = 1; c <= 12; c++) {
        if (!(mapa[2 + (c >> 3)] & (0x80 >> (c & 7)))) continue; // o bit 0 é o A1, o geral; o cilindro 1 é o A2
        const q = lerQueima(await doMotor(`06${hex2(0xa1 + c)}`));
        if (q) cilindros.push(q);
      }
      r.queima = cilindros.length ? cilindros : null;
    }
  }
  r.viagens = lerViagens(await doMotor(ehDiesel(r) ? '090B' : '0908'));
  if (r.viagens) r.viagens.parte = r.viagens.partidas ? arredondar(r.viagens.longas / r.viagens.partidas, 2) : null;
}
