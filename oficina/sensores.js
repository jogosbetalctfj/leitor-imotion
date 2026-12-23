// O que cada número do OBD padrão quer dizer (SAE J1979, serviço 01): nome em português, unidade e conta.
// Fonte das contas: tabela pública "OBD-II PIDs" da Wikipedia, conferida em 23/12/2026. PID sem conta em fonte aberta fica de fora.
import { ascii } from '../src/protocolo.js';

const porcento = (a) => (a * 100) / 255;
const ajuste = (a) => ((a - 128) * 100) / 128;
export const n16 = (a, b) => 256 * a + b;

// PID → nome, unidade, bytes de dado, conta e casas decimais. `sinal`: mostra o + quando é positivo.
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
  0x0a: { nome: 'pressão da linha de combustível', un: 'kPa', tam: 1, ler: (a) => 3 * a },
  0x22: { nome: 'pressão do combustível em relação ao coletor', un: 'kPa', tam: 2, ler: (a, b) => 0.079 * n16(a, b) },
  0x23: { nome: 'pressão do combustível na flauta', un: 'bar', tam: 2, ler: (a, b) => n16(a, b) / 10 },
  0x59: { nome: 'pressão absoluta na flauta', un: 'bar', tam: 2, ler: (a, b) => n16(a, b) / 10 },
  0x2c: { nome: 'EGR pedida', un: '%', tam: 1, ler: porcento },
  0x2d: { nome: 'EGR, diferença para o pedido', un: '%', tam: 1, ler: ajuste, casas: 1, sinal: true },
  0x2e: { nome: 'purga do cânister pedida', un: '%', tam: 1, ler: porcento },
  0x32: { nome: 'pressão do vapor do tanque', un: 'Pa', tam: 2, ler: (a, b) => (n16(a, b) > 0x7fff ? n16(a, b) - 0x10000 : n16(a, b)) / 4, sinal: true },
  0x3c: { nome: 'temperatura do catalisador', un: '°C', tam: 2, ler: (a, b) => n16(a, b) / 10 - 40 },
  0x33: { nome: 'pressão do ar ambiente', un: 'kPa', tam: 1, ler: (a) => a },
  0x46: { nome: 'temperatura do lado de fora', un: '°C', tam: 1, ler: (a) => a - 40 },
  0x42: { nome: 'tensão no módulo', un: 'V', tam: 2, ler: (a, b) => n16(a, b) / 1000, casas: 1 },
  0x43: { nome: 'carga absoluta', un: '%', tam: 2, ler: (a, b) => (n16(a, b) * 100) / 255 },
  0x45: { nome: 'borboleta, posição relativa', un: '%', tam: 1, ler: porcento },
  0x47: { nome: 'borboleta, sensor B', un: '%', tam: 1, ler: porcento },
  0x4c: { nome: 'borboleta pedida', un: '%', tam: 1, ler: porcento },
  0x49: { nome: 'pedal do acelerador, sensor D', un: '%', tam: 1, ler: porcento },
  0x4a: { nome: 'pedal do acelerador, sensor E', un: '%', tam: 1, ler: porcento },
  0x5a: { nome: 'pedal do acelerador, posição relativa', un: '%', tam: 1, ler: porcento },
  0x61: { nome: 'força pedida ao motor', un: '%', tam: 1, ler: (a) => a - 125 },
  0x62: { nome: 'força entregue pelo motor', un: '%', tam: 1, ler: (a) => a - 125 },
  0x63: { nome: 'torque de referência', un: 'N·m', tam: 2, ler: n16 },
  0x5e: { nome: 'consumo na hora', un: 'L/h', tam: 2, ler: (a, b) => n16(a, b) / 20, casas: 1 },
  0x52: { nome: 'etanol no combustível', un: '%', tam: 1, ler: porcento },
  0x5b: { nome: 'carga da bateria do híbrido', un: '%', tam: 1, ler: porcento },
  0x2f: { nome: 'nível do tanque', un: '%', tam: 1, ler: porcento },
  0x1f: { nome: 'tempo de motor ligado', un: 'min', tam: 2, ler: (a, b) => n16(a, b) / 60 },
  0x21: { nome: 'distância com a luz acesa', un: 'km', tam: 2, ler: n16 },
  0x4d: { nome: 'tempo com a luz acesa', un: 'min', tam: 2, ler: n16 },
  0x31: { nome: 'distância desde que a memória de falhas foi apagada', un: 'km', tam: 2, ler: n16 },
  0x4e: { nome: 'tempo desde que a memória foi apagada', un: 'min', tam: 2, ler: n16 },
  0x30: { nome: 'aquecimentos desde que a memória foi apagada', un: '', tam: 1, ler: (a) => a },
  0xa6: { nome: 'hodômetro', un: 'km', tam: 4, ler: (a, b, c, d) => (n16(a, b) * 65536 + n16(c, d)) / 10 },
};
export const ORDEM = [
  0x0c, 0x05, 0x04, 0x0b, 0x10, 0x11, 0x06, 0x07, 0x08, 0x09, 0x44, 0x0e, 0x0d, 0x0f, 0x5c, 0x0a, 0x22, 0x23, 0x59, 0x2c, 0x2d, 0x2e, 0x32, 0x3c, 0x33, 0x46, 0x42, 0x43,
  0x45, 0x47, 0x4c, 0x49, 0x4a, 0x5a, 0x61, 0x62, 0x63, 0x5e, 0x52, 0x5b, 0x2f, 0x1f, 0x21, 0x4d, 0x31, 0x4e, 0x30, 0xa6,
];
export const NO_RETRATO = [0x0c, 0x05, 0x04, 0x0b, 0x10, 0x11, 0x06, 0x07, 0x08, 0x09, 0x0e, 0x0d, 0x0f, 0x23, 0x2c, 0x2e, 0x42, 0x1f];
export const SEM_MAPA = [0x0c, 0x05, 0x04, 0x0b, 0x11, 0x06, 0x07, 0x0d]; // o carro não disse o que oferece: tenta o básico

export const MALHA = {
  1: 'aberta, motor ainda frio',
  2: 'fechada, a sonda corrige a mistura',
  4: 'aberta, carga alta ou desaceleração',
  8: 'aberta por falha no sistema',
  16: 'fechada, com falha em uma sonda',
};
export const COMBUSTIVEL = {
  1: 'gasolina', 2: 'metanol', 3: 'etanol', 4: 'diesel', 5: 'GLP', 6: 'GNV', 7: 'propano', 8: 'elétrico', 9: 'bicombustível, usando gasolina', 10: 'bicombustível, usando metanol',
  11: 'bicombustível, usando etanol', 12: 'bicombustível, usando GLP', 13: 'bicombustível, usando GNV', 14: 'bicombustível, usando propano', 15: 'bicombustível, usando eletricidade',
  16: 'híbrido, eletricidade e motor', 17: 'híbrido a gasolina', 18: 'híbrido a etanol', 19: 'híbrido a diesel', 20: 'híbrido, usando eletricidade', 21: 'híbrido, usando os dois motores',
  22: 'híbrido, recuperando energia', 23: 'bicombustível, usando diesel',
};
export const NORMA = { 1: 'OBD-II (EUA)', 6: 'EOBD (Europa)', 7: 'EOBD e OBD-II', 10: 'JOBD (Japão)', 28: 'OBDBr-1', 29: 'OBDBr-2', 35: 'OBDBr-3' };

const CONTINUOS = ['falha de combustão', 'sistema de combustível', 'componentes elétricos'];
const DE_FAISCA = ['catalisador', 'aquecimento do catalisador', 'vapor do combustível (cânister)', 'ar secundário', null, 'sonda lambda', 'aquecedor da sonda', 'EGR ou comando variável'];
const DE_COMPRESSAO = ['catalisador (NMHC)', 'NOx (SCR)', null, 'pressão do turbo', null, 'sensor dos gases', 'filtro de partículas', 'EGR ou comando variável'];

export const arredondar = (x, casas = 0) => Math.round(x * 10 ** casas) / 10 ** casas + 0; // + 0: nunca "-0"
export const medida = (pid, s, x) => ({ pid, nome: s.nome, un: s.un, valor: arredondar(x, s.casas), ...(s.casas ? { casas: s.casas } : {}), ...(s.sinal ? { sinal: true } : {}) });

export function lerSensor(pid, dados) {
  const s = SENSORES[pid];
  if (!s || dados.length < s.tam) return null;
  return medida(pid, s, s.ler(...dados));
}

// Motor de compressão (diesel): o carro diz num bit do 0101. null: não respondeu.
export const ehCompressao = ([, , , b]) => (b === undefined ? null : Boolean(b & 0x08));
export const ehDiesel = ({ combustivel, compressao }) => (combustivel ? combustivel.includes('diesel') : Boolean(compressao));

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

// Uma sonda, em três famílias: comum (14 a 1B, volts), larga por tensão (24 a 2B) e larga por corrente (34 a 3B), que dão o lambda.
export function lerSonda(pid, dados, quatroBancos) {
  const nome = nomeDaSonda((pid & 0x0f) - 4, quatroBancos);
  if (pid <= 0x1b) return dados?.length >= 1 ? medida(pid, { nome, un: 'V', casas: 2 }, dados[0] / 200) : null;
  return dados?.length >= 2 ? medida(pid, { nome: `${nome}, em lambda`, un: '', casas: 2 }, (n16(dados[0], dados[1]) * 2) / 65536) : null;
}

// Temperatura do escapamento (78 e 79, comum em diesel): o 1º byte diz quais dos quatro sensores existem.
export function lerEscapamento(pid, d) {
  if (!(d?.length >= 9)) return [];
  return [0, 1, 2, 3].filter((i) => d[0] & (1 << i)).map((i) => medida(pid, { nome: `temperatura do escapamento ${i + 1}${pid === 0x79 ? ', banco 2' : ''}`, un: '°C' }, n16(d[1 + 2 * i], d[2 + 2 * i]) / 10 - 40));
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

// Contagem de falhas de queima por cilindro (serviço 06, só na rede CAN). Grupos de 9 bytes: monitor, item, unidade, valor, mínimo e máximo.
// Monitor A2 = cilindro 1 … AD = cilindro 12. Item 0B = média dos últimos 10 ciclos; 0C = último ciclo ou o atual. Unidade 24 = contagem.
export function lerQueima(msg) {
  if (msg?.[0] !== 0x46 || msg.incompleta || (msg.length - 1) % 9 !== 0) return null;
  const c = {};
  for (let i = 1; i < msg.length; i += 9) {
    const [mid, tid, un, a, b] = msg.slice(i, i + 5);
    if (mid < 0xa2 || mid > 0xad || un !== 0x24) continue;
    c.cilindro = mid - 0xa1;
    if (tid === 0x0b) c.media = n16(a, b);
    if (tid === 0x0c) c.ultimo = n16(a, b);
  }
  return c.cilindro && (c.media !== undefined || c.ultimo !== undefined) ? c : null;
}

// Quantas viagens "de verdade" o carro fez (serviço 09, item 08, ou 0B no diesel), só na rede CAN. Contadores de 2 bytes:
// o 1º são viagens com 10 minutos ou mais de motor e 5 a mais de 40 km/h; o 2º, quantas vezes o motor pegou.
export function lerViagens(msg) {
  if (msg?.[0] !== 0x49 || msg.incompleta || msg.length < 7) return null;
  return { longas: n16(msg[3], msg[4]), partidas: n16(msg[5], msg[6]) };
}
