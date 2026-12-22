// Lista fechada de comandos: este leitor só LÊ.
// Tudo que não está aqui é bloqueado antes de sair para o adaptador.
// Bloqueado de propósito: apagar falhas, ajustes básicos, adaptação,
// codificação, teste de atuadores, acesso de segurança e gravação.

export class ComandoBloqueado extends Error {
  constructor(comando, motivo) {
    super(`Comando bloqueado (${motivo}): ${comando}`);
    this.name = 'ComandoBloqueado';
    this.comando = comando;
    this.motivo = motivo;
  }
}

export function normalizar(cmd) {
  return String(cmd).toUpperCase().replace(/\s+/g, '');
}

export function hexParaBytes(hex) {
  const n = normalizar(hex);
  const out = [];
  for (let i = 0; i < n.length; i += 2) out.push(parseInt(n.slice(i, i + 2), 16));
  return out;
}

// Comandos do próprio adaptador (não chegam ao carro, exceto os de leitura).
// Fora da lista: ATPP (grava parâmetros), AT@3 (grava texto), ATWM (mensagem
// periódica), ATBRD/ATBRT (velocidade), ATMR/ATMT (monitorar por endereço).
// ATMA (escutar tudo) entra porque é passivo: o adaptador só ouve a rede.
const AT_PERMITIDOS = [
  /^ATZ$/, /^ATWS$/, /^ATI$/, /^AT@1$/, /^ATRV$/, /^ATD$/, /^ATDPN?$/,
  /^ATE[01]$/, /^ATL[01]$/, /^ATS[01]$/, /^ATH[01]$/, /^ATR[01]$/,
  /^ATSP[0-9A-C]$/, /^ATAT[0-2]$/, /^ATST[0-9A-F]{2}$/,
  /^ATSH(?:[0-9A-F]{3}|[0-9A-F]{6}|[0-9A-F]{8})$/,
  /^ATCRA(?:[0-9A-F]{3}|[0-9A-F]{8})?$/,
  /^ATCAF[01]$/, /^ATCFC[01]$/, /^ATAR$/, /^ATPC$/,
  // v2: escutar a rede (não transmite nada) e linha K só com o câmbio/motor
  // (ATAL deixa o adaptador aceitar respostas com mais de 7 bytes, como a identificação)
  /^ATMA$/, /^ATCSM1$/, /^ATC[FM][0-9A-F]{3}$/,
  /^ATIIA0[12]$/, /^ATKW[01]?$/, /^ATAL$/,
  // v3: velocidade da linha K (10400 ou 9600), para módulos VW antigos que respondem a 9600
  /^ATIB(?:10|96)$/,
  // v6: início lento sozinho (ATSI), para dar uma pausa entre o início e o 1º pedido
  /^ATSI$/,
];

// v4: comandos ST (adaptadores com chip STN ou compatível): só a identificação do chip.
// Fora: STPX (transmitir), STSBR/STBR (velocidade), STP (protocolo), STFA*/STM* e o resto.
const ST_PERMITIDOS = [/^STI$/, /^STDI$/];

// OBD-II padrão (SAE J1979): só os modos de leitura.
// Fora: 04 (apagar falhas), 05, 08 (comandar sistemas).
const OBD_MODOS = new Set([0x01, 0x02, 0x03, 0x06, 0x07, 0x09, 0x0a]);

// UDS (ISO 14229): ler por identificador, ler falhas, manter conexão.
const UDS_19_SUB = new Set([0x01, 0x02, 0x04, 0x06, 0x0a]);

// Módulos que o TP2.0 pode abrir: câmbio (02) e motor (01, só para conferir o protocolo).
const TP20_DESTINOS = new Set([0x01, 0x02]);

// KWP2000 da VW, dentro do TP2.0.
export function kwpPermitido(b) {
  if (!b.length) return false;
  const s = b[0];
  // sessão de diagnóstico padrão: a da VW (89) e a da norma ISO 14230 (81). Fora: 85 (programação), 86 e o resto.
  if (s === 0x10) return b.length === 2 && (b[1] === 0x89 || b[1] === 0x81);
  if (s === 0x1a) return b.length === 2; // identificação
  // falhas por status (18 ss gg gg): v7 aceita status 00 a 03 e qualquer grupo, porque o câmbio Marelli do carro
  // real recusou o 18 02 FF 00 da VW (7F 18 12). Também leitura de falhas: estado por grupo (17 gg gg) e a
  // leitura simples da ISO 14230-3 (13, com ou sem grupo). Apagar falhas (14) continua fora.
  if (s === 0x18) return b.length === 4 && b[1] <= 0x03;
  if (s === 0x17) return b.length === 3;
  if (s === 0x13) return b.length === 1 || b.length === 3;
  if (s === 0x21) return b.length === 2; // bloco de medição
  if (s === 0x3e) return b.length <= 2; // manter conexão
  return false;
}

// Pedido OBD em quadro cru (ATCAF0): 1º byte = tamanho; o resto, um pedido OBD de leitura.
function cruPermitido(b) {
  return b.length >= 2 && b.length <= 8 && b[0] === b.length - 1 && OBD_MODOS.has(b[1]);
}

function udsPermitido(b) {
  const s = b[0];
  if (s === 0x22) return b.length >= 3 && (b.length - 1) % 2 === 0;
  if (s === 0x19) return b.length >= 2 && UDS_19_SUB.has(b[1]);
  if (s === 0x3e) return b.length === 2 && (b[1] === 0x00 || b[1] === 0x80);
  return false;
}

function tp20Permitido(b) {
  if (b.length === 1) {
    const op = b[0] & 0xf0;
    if (op === 0xb0 || op === 0x90) return true; // confirmação (ACK)
    if (b[0] === 0xa3 || b[0] === 0xa8) return true; // teste de canal, desligar canal
    return false;
  }
  if (b[0] === 0xa0) return b.length === 6; // parâmetros do canal
  const op = b[0] & 0xf0;
  if ((op === 0x10 || op === 0x30) && b.length >= 4 && b.length <= 8) {
    const tamanho = (b[1] << 8) | b[2];
    const kwp = b.slice(3);
    return tamanho === kwp.length && kwpPermitido(kwp);
  }
  return false;
}

function tp20AberturaPermitida(b) {
  return (
    b.length === 7 &&
    TP20_DESTINOS.has(b[0]) &&
    b[1] === 0xc0 &&
    b[2] === 0x00 &&
    b[3] === 0x10 &&
    b[4] === 0x00 &&
    b[5] === 0x03 &&
    b[6] === 0x01
  );
}

// ctx diz o que o comando é: 'obd', 'uds', 'tp20-abrir', 'tp20', 'kwp' (KWP2000 pela linha K)
// ou 'cru' (pedido OBD montado à mão, com o byte de tamanho, para o modo ATCAF0).
export function exigirSomenteLeitura(cmd, ctx = 'obd') {
  const n = normalizar(cmd);
  if (n.startsWith('AT')) {
    if (AT_PERMITIDOS.some((r) => r.test(n))) return true;
    throw new ComandoBloqueado(cmd, 'comando do adaptador fora da lista');
  }
  if (n.startsWith('ST')) {
    if (ST_PERMITIDOS.some((r) => r.test(n))) return true;
    throw new ComandoBloqueado(cmd, 'comando ST fora da lista');
  }
  if (!/^(?:[0-9A-F]{2})+$/.test(n)) throw new ComandoBloqueado(cmd, 'não é hexadecimal');
  const b = hexParaBytes(n);
  let ok = false;
  if (ctx === 'obd') ok = b.length <= 7 && OBD_MODOS.has(b[0]);
  else if (ctx === 'uds') ok = udsPermitido(b);
  else if (ctx === 'tp20-abrir') ok = tp20AberturaPermitida(b);
  else if (ctx === 'tp20') ok = tp20Permitido(b);
  else if (ctx === 'kwp') ok = kwpPermitido(b);
  else if (ctx === 'cru') ok = cruPermitido(b);
  else throw new ComandoBloqueado(cmd, `contexto desconhecido "${ctx}"`);
  if (!ok) throw new ComandoBloqueado(cmd, `não é leitura (${ctx})`);
  return true;
}
