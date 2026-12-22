// Leitura do motor para a oficina: OBD padrão, só leitura.
// No fim, a identificação: o número da central e, do chassi, só a marca e o ano-modelo. O chassi em si não fica (ver chassi.js).
//
// Cada lista de falhas sai com um estado, porque são coisas diferentes:
//   'lida'           o carro respondeu (a lista vazia quer dizer "nenhuma falha")
//   'não suportado'  o carro respondeu que não oferece essa lista
//   'sem resposta'   o carro ficou calado nesse pedido
//   'cortada'        chegou só um pedaço: lista pela metade não é lista
import { TempoEsgotado } from '../src/elm.js';
import { ligarCarro } from '../src/leitura.js';
import { ascii, codigoDTC, ehCAN, hex2, lerDTCs, lerStatus, mensagens } from '../src/protocolo.js';
import { descartarChassi, marcaEAno } from './chassi.js';

export const VERSAO = 'ensaio 4';
export const PASSOS = ['Falando com o adaptador', 'Chamando o carro', 'Lendo as falhas', 'Lendo o retrato da falha', 'Lendo os sensores'];

const porcento = (a) => (a * 100) / 255;
const ajuste = (a) => ((a - 128) * 100) / 128;
const n16 = (a, b) => 256 * a + b;

// PID (SAE J1979) → nome, unidade, bytes de dado, conta e casas decimais. `sinal`: mostra o + quando é positivo.
// A distância do 0x31 conta da última vez que a memória foi zerada: por aparelho ou, em alguns carros, por bateria desligada.
export const SENSORES = {
  0x0c: { nome: 'rotação', un: 'rpm', tam: 2, ler: (a, b) => n16(a, b) / 4 },
  0x05: { nome: 'temperatura da água', un: '°C', tam: 1, ler: (a) => a - 40 },
  0x04: { nome: 'carga do motor', un: '%', tam: 1, ler: porcento },
  0x0b: { nome: 'pressão do coletor (MAP)', un: 'kPa', tam: 1, ler: (a) => a },
  0x10: { nome: 'massa de ar (MAF)', un: 'g/s', tam: 2, ler: (a, b) => n16(a, b) / 100, casas: 1 },
  0x11: { nome: 'borboleta', un: '%', tam: 1, ler: porcento },
  0x06: { nome: 'ajuste curto de combustível (STFT)', un: '%', tam: 1, ler: ajuste, casas: 1, sinal: true },
  0x07: { nome: 'ajuste longo de combustível (LTFT)', un: '%', tam: 1, ler: ajuste, casas: 1, sinal: true },
  0x08: { nome: 'ajuste curto, banco 2', un: '%', tam: 1, ler: ajuste, casas: 1, sinal: true },
  0x09: { nome: 'ajuste longo, banco 2', un: '%', tam: 1, ler: ajuste, casas: 1, sinal: true },
  0x44: { nome: 'mistura pedida (lambda)', un: '', tam: 2, ler: (a, b) => (n16(a, b) * 2) / 65536, casas: 2 },
  0x0e: { nome: 'avanço da ignição', un: '°', tam: 1, ler: (a) => a / 2 - 64, casas: 1 },
  0x0d: { nome: 'velocidade', un: 'km/h', tam: 1, ler: (a) => a },
  0x0f: { nome: 'temperatura do ar', un: '°C', tam: 1, ler: (a) => a - 40 },
  0x5c: { nome: 'temperatura do óleo', un: '°C', tam: 1, ler: (a) => a - 40 },
  0x23: { nome: 'pressão do combustível na flauta', un: 'bar', tam: 2, ler: (a, b) => n16(a, b) / 10 },
  0x3c: { nome: 'temperatura do catalisador', un: '°C', tam: 2, ler: (a, b) => n16(a, b) / 10 - 40 },
  0x33: { nome: 'pressão do ar ambiente', un: 'kPa', tam: 1, ler: (a) => a },
  0x42: { nome: 'tensão no módulo', un: 'V', tam: 2, ler: (a, b) => n16(a, b) / 1000, casas: 1 },
  0x52: { nome: 'etanol no combustível', un: '%', tam: 1, ler: porcento },
  0x2f: { nome: 'nível do tanque', un: '%', tam: 1, ler: porcento },
  0x1f: { nome: 'tempo de motor ligado', un: 'min', tam: 2, ler: (a, b) => n16(a, b) / 60 },
  0x21: { nome: 'distância com a luz acesa', un: 'km', tam: 2, ler: n16 },
  0x31: { nome: 'distância desde que a memória de falhas foi apagada', un: 'km', tam: 2, ler: n16 },
  0x30: { nome: 'aquecimentos desde que a memória foi apagada', un: '', tam: 1, ler: (a) => a },
};
const ORDEM = [0x0c, 0x05, 0x04, 0x0b, 0x10, 0x11, 0x06, 0x07, 0x08, 0x09, 0x44, 0x0e, 0x0d, 0x0f, 0x5c, 0x23, 0x3c, 0x33, 0x42, 0x52, 0x2f, 0x1f, 0x21, 0x31, 0x30];
const NO_RETRATO = [0x0c, 0x05, 0x04, 0x0b, 0x10, 0x11, 0x06, 0x07, 0x08, 0x09, 0x0e, 0x0d, 0x0f];
const SEM_MAPA = [0x0c, 0x05, 0x04, 0x0b, 0x11, 0x06, 0x07, 0x0d]; // o carro não disse o que oferece: tenta o básico

const MALHA = {
  1: 'aberta, motor ainda frio',
  2: 'fechada, a sonda corrige a mistura',
  4: 'aberta, carga alta ou desaceleração',
  8: 'aberta por falha no sistema',
  16: 'fechada, com falha em uma sonda',
};
const COMBUSTIVEL = {
  1: 'gasolina', 3: 'etanol', 4: 'diesel', 5: 'GLP', 6: 'GNV', 8: 'elétrico', 9: 'bicombustível, usando gasolina', 11: 'bicombustível, usando etanol',
  13: 'bicombustível, usando GNV', 17: 'híbrido a gasolina', 18: 'híbrido a etanol', 19: 'híbrido a diesel',
};
const NORMA = { 1: 'OBD-II (EUA)', 6: 'EOBD (Europa)', 7: 'EOBD e OBD-II', 10: 'JOBD (Japão)', 28: 'OBDBr-1', 29: 'OBDBr-2' };

const CONTINUOS = ['falha de combustão', 'sistema de combustível', 'componentes elétricos'];
const DE_FAISCA = ['catalisador', 'aquecimento do catalisador', 'vapor do combustível (cânister)', 'ar secundário', null, 'sonda lambda', 'aquecedor da sonda', 'EGR ou comando variável'];
const DE_COMPRESSAO = ['catalisador (NMHC)', 'NOx (SCR)', null, 'pressão do turbo', null, 'sensor dos gases', 'filtro de partículas', 'EGR ou comando variável'];

const arredondar = (x, casas = 0) => Math.round(x * 10 ** casas) / 10 ** casas + 0; // + 0: nunca "-0"
const medida = (pid, s, x) => ({ pid, nome: s.nome, un: s.un, valor: arredondar(x, s.casas), ...(s.casas ? { casas: s.casas } : {}), ...(s.sinal ? { sinal: true } : {}) });

export function lerSensor(pid, dados) {
  const s = SENSORES[pid];
  if (!s || dados.length < s.tam) return null;
  return medida(pid, s, s.ler(...dados));
}

// Testes internos do carro (0101): só os que ele tem, e se já rodaram depois da última vez que apagaram as falhas.
export function lerTestes([, , , b, c, d]) {
  if (b === undefined) return null;
  const lista = CONTINUOS.map((nome, i) => (b & (1 << i) ? { nome, completo: !(b & (0x10 << i)) } : null));
  const outros = b & 0x08 ? DE_COMPRESSAO : DE_FAISCA;
  if (d !== undefined) outros.forEach((nome, i) => lista.push(nome && c & (1 << i) ? { nome, completo: !(d & (1 << i)) } : null));
  return lista.filter(Boolean);
}

// Sondas convencionais (PIDs 14 a 1B): a posição depende do mapa que o carro usa (13 = dois bancos; 1D = quatro).
export function nomeDaSonda(i, quatroBancos = false) {
  const banco = quatroBancos ? (i >> 1) + 1 : i < 4 ? 1 : 2;
  const n = quatroBancos ? (i & 1) + 1 : (i % 4) + 1;
  const onde = { 1: 'antes do catalisador', 2: 'depois do catalisador' }[n];
  return `sonda ${n}${onde ? ` (${onde})` : ''}${banco > 1 ? `, banco ${banco}` : ''}`;
}

// Letras do modo 09. No CAN a resposta vem inteira; na linha K, em pedaços numerados de 4 letras (5 no chassi, 4 em cada número da central).
// Faltou pedaço: nada feito, porque número pela metade não é número.
export function letrasDoModo9(msgs = [], pid, can) {
  const partes = msgs.filter((m) => m[0] === 0x49 && m[1] === pid).sort((a, b) => a[2] - b[2]);
  const inteira = can ? partes.every((m) => !m.incompleta) : partes.length % (pid === 0x02 ? 5 : 4) === 0 && partes.every((m, i) => m[2] === i + 1);
  return inteira ? partes.flatMap((m) => m.slice(3)) : [];
}

// A central pode ter mais de um número. Cada um ocupa 16 letras, completadas com zeros.
export function numeroDaCentral(letras) {
  const numeros = [];
  for (let i = 0; i < letras.length; i += 16) numeros.push(ascii(letras.slice(i, i + 16)));
  return numeros.filter(Boolean).join(' + ') || null;
}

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

export async function lerMotor(elm, { aoPasso, agora = () => new Date() } = {}) {
  const r = {
    versao: VERSAO, quando: agora().toISOString(), ok: false, etapa: null, motivo: null, adaptador: null, rede: null, modulos: [], motor: null,
    motorLigado: null, luz: null, contagem: null, falhas: [], listas: {}, retrato: { estado: 'sem resposta', codigo: null, valores: [] },
    sensores: [], sondas: [], malha: null, combustivel: null, norma: null, testes: null, central: null, carro: null, segundos: null,
  };
  const inicio = Date.now();
  const passo = (i) => aoPasso?.({ i, de: PASSOS.length, texto: PASSOS[i] });
  const parar = (etapa, motivo) => Object.assign(r, { etapa, motivo, segundos: Math.round((Date.now() - inicio) / 1000) });

  passo(0);
  r.adaptador = await acordarAdaptador(elm);
  if (!r.adaptador) return parar('adaptador-mudo', 'o adaptador não respondeu');

  passo(1);
  const carro = await ligarCarro(elm);
  if (!carro.ok) return parar('carro-mudo', carro.motivo);
  r.rede = { numero: carro.numero, nome: carro.nome };
  const can = ehCAN(carro.numero);
  const pedir = pedirComVigia(elm, carro.numero);
  const achar = (resp, id, modo, pid) => resp.porId.get(id)?.find((m) => m[0] === 0x40 + modo && (pid === undefined || m[1] === pid) && !m.incompleta);

  // o que cada módulo oferece, para só pedir o que existe
  const oferece = new Map();
  for (const base of [0x00, 0x20, 0x40]) {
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

  passo(2);
  const st = await pedir('0101');
  const status = achar(st, r.motor, 1, 0x01);
  if (status) {
    const s = lerStatus(status);
    r.luz = s?.luzAcesa ?? null;
    r.contagem = s?.falhas ?? null;
    r.testes = lerTestes(status);
  }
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

  passo(3);
  const dono = achar(await pedir('020200'), r.motor, 2, 0x02);
  if (dono) {
    const [a, b] = dono.slice(-2);
    r.retrato.estado = 'lida';
    if (a || b) {
      r.retrato.codigo = codigoDTC(a, b);
      const m = achar(await pedir('020000'), r.motor, 2, 0x00);
      const bits = m?.slice(-4);
      const tem = (pid) => !bits || Boolean(bits[(pid - 1) >> 3] & (0x80 >> ((pid - 1) & 7)));
      for (const pid of NO_RETRATO.filter(tem)) {
        const q = achar(await pedir(`02${hex2(pid)}00`), r.motor, 2, pid);
        const v = q && lerSensor(pid, q.slice(-SENSORES[pid].tam));
        if (v) r.retrato.valores.push(v);
      }
    }
  }

  passo(4);
  const ler = async (pid) => achar(await pedir(`01${hex2(pid)}`), r.motor, 1, pid)?.slice(2);
  for (const pid of mapa ? ORDEM.filter((p) => mapa.has(p)) : SEM_MAPA) {
    const dados = await ler(pid);
    const v = dados && lerSensor(pid, dados);
    if (v) r.sensores.push(v);
  }
  if (mapa) {
    for (let i = 0; i < 8; i++) {
      if (!mapa.has(0x14 + i)) continue;
      const d = await ler(0x14 + i);
      if (d?.length >= 1) r.sondas.push(medida(0x14 + i, { nome: nomeDaSonda(i, mapa.has(0x1d) && !mapa.has(0x13)), un: 'V', casas: 2 }, d[0] / 200));
    }
    if (mapa.has(0x03)) r.malha = MALHA[(await ler(0x03))?.[0]] ?? null;
    if (mapa.has(0x51)) {
      const t = (await ler(0x51))?.[0];
      r.combustivel = t ? COMBUSTIVEL[t] ?? `tipo ${t}` : null;
    }
    if (mapa.has(0x1c)) {
      const t = (await ler(0x1c))?.[0];
      r.norma = t ? NORMA[t] ?? `código ${t}` : null;
    }
  }
  // Que carro é. Fica por último: se a ligação cair só aqui, a leitura já está inteira. E depois do chassi não sai mais nenhum pedido.
  try {
    r.central = numeroDaCentral(letrasDoModo9((await pedir('0904')).porId.get(r.motor), 0x04, can));
    for (const msgs of (await pedir('0902')).porId.values()) r.carro ??= marcaEAno(ascii(letrasDoModo9(msgs, 0x02, can)), agora().getFullYear());
  } catch {
    // o que não veio fica AUSENTE
  } finally {
    descartarChassi(elm.log);
  }

  const rpm = r.sensores.find((s) => s.pid === 0x0c)?.valor;
  r.motorLigado = rpm === undefined ? null : rpm > 400;
  r.ok = true;
  r.segundos = Math.round((Date.now() - inicio) / 1000);
  return r;
}

// Resumo em uma palavra, para a tela e para a lista de leituras.
export function veredito(r) {
  if (!r.ok) return 'parou';
  if (r.falhas.some((f) => f.tipos.some((t) => t !== 'pendente'))) return 'falha';
  if (r.listas.confirmada !== 'lida') return 'incompleta';
  if (r.falhas.length) return 'pendente';
  return 'limpa';
}
