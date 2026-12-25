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

// O que sai é o texto escrito, e não o conferido. Um Enter escondido no meio dele ("0100", Enter, "04") faria o
// adaptador executar dois comandos, e o segundo apaga as falhas. Só passa letra, número, sinal e espaço comum, e
// texto curto: nenhum comando daqui precisa de mais.
export const textoComum = (cmd) => /^[\x20-\x7E]{1,40}$/.test(String(cmd));

// Comandos do próprio adaptador (não chegam ao carro, exceto os de leitura).
// Fora da lista: ATPP (grava parâmetros), AT@3 (grava texto), ATWM (mensagem
// periódica), ATBRD/ATBRT (velocidade), ATMR/ATMT (monitorar por endereço).
// ATMA (escutar tudo) entra porque é passivo: o adaptador só ouve a rede.
const AT_PERMITIDOS = [
  /^ATZ$/, /^ATWS$/, /^ATI$/, /^AT@1$/, /^ATRV$/, /^ATD$/, /^ATDPN?$/,
  /^ATE[01]$/, /^ATL[01]$/, /^ATS[01]$/, /^ATH[01]$/, /^ATR[01]$/,
  // Rede: as de carro de passeio. Fora: A (caminhão, SAE J1939), em que quem manda é o endereço, e não o primeiro byte que
  // esta trava confere; B e C (as que o usuário monta).
  /^ATSP[0-9]$/, /^ATAT[0-2]$/, /^ATST[0-9A-F]{2}$/,
  // Para quem vai o pedido: só endereço de diagnóstico. Com outro número, o quadro sairia com o nome de uma conversa
  // comum da rede (a rotação, o freio), e os outros módulos podiam acreditar nele.
  /^ATSH(?:7[0-9A-F]{2}|200)$/, // CAN de 11 bits; 200 é onde o TP2.0 da VW abre o canal
  /^ATSH(?:DA[0-9A-F]{2}|DB33|8[0-9A-F]{3}|C133)F1$/, // CAN de 29 bits e linha K, sempre em nome do aparelho de teste (F1)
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

// Pedido OBD em quadro cru (ATCAF0): 1º byte = tamanho; o resto, um pedido OBD de leitura. Só de 1 ou 2 bytes: se o quadro sair
// como mensagem comum (na linha K não há modo cru), o tamanho vira o serviço, e 01 e 02 também só leem. Com 4, seria o 04.
function cruPermitido(b) {
  return b.length >= 2 && b.length <= 3 && b[0] === b.length - 1 && OBD_MODOS.has(b[1]);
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

// O adaptador tem dois modos. No normal (ATCAF1) é ele quem monta o quadro, e "0104" é o pedido 01 04, a carga do
// motor. No cru (ATCAF0) os bytes vão para o carro como estão, e o mesmo "0104" é um quadro de 1 byte com o serviço
// 04, que apaga as falhas. Por isso não basta conferir o texto: cada pedido só sai no modo para o qual foi escrito.
export const modoDoPedido = (ctx) => (ctx === 'cru' || ctx === 'tp20' || ctx === 'tp20-abrir' ? 'cru' : 'normal');

// Em que modo o adaptador ficou depois de um comando: 'normal', 'cru' ou null (não se sabe). Só a palavra dele muda o
// modo: o "OK" da troca, ou o nome depois de reiniciar. Ordem sem resposta pode ter sido cumprida ou não. "?" é comando
// que ele não entendeu, e nada mudou. Nome dito sem ninguém perguntar: ou reiniciou sozinho (a partida derruba a tensão),
// ou é resposta atrasada. O modo normal continua normal nos dois casos; o cru deixa de ser certeza.
export function modoDepoisDe(modo, cmd, resposta) {
  const n = normalizar(cmd);
  const disse = resposta ?? '';
  const nome = /\bELM\s?327/i.test(disse);
  if (disse.includes('?')) return modo;
  if (/^ATCAF[01]$/.test(n)) return !/^OK$/m.test(disse) ? null : n === 'ATCAF1' ? 'normal' : 'cru';
  if (modo === 'normal' || n === 'ATI') return modo;
  if (/^AT(?:Z|WS)$/.test(n)) return nome ? 'normal' : null;
  if (n === 'ATD') return /^OK$/m.test(disse) ? 'normal' : null;
  return nome ? null : modo;
}

// Em que rede o adaptador está: 'can', 'fio' (a linha K e as antigas) ou null (não se sabe). O canal TP2.0 da VW só existe no
// CAN, dentro de quadros crus. Pela linha K, "14 00 01 3E" deixa de ser a quinta mensagem do canal e vira o serviço 14, que
// apaga as falhas. Por isso ele só abre e só fala com a rede confirmada: o "OK" da escolha ou o número que o adaptador diz.
const REDE = (n) => (/^[6-9]$/.test(n) ? 'can' : /^[1-5]$/.test(n) ? 'fio' : null);
export function redeDepoisDe(rede, cmd, resposta) {
  const n = normalizar(cmd);
  const disse = resposta ?? '';
  if (/^ATSP[0-9A-C]$/.test(n)) return disse.includes('?') ? rede : /^OK$/m.test(disse) ? REDE(n.at(-1)) : null;
  if (n === 'ATDPN') return /^A?[0-9A-C]$/i.test(disse.trim()) ? REDE(disse.trim().at(-1)) : rede;
  if (/^AT(?:Z|WS|D)$/.test(n)) return null; // volta para a que estava guardada nele
  // reiniciou sozinho, ou perdeu o carro e saiu procurando: pode ter parado em outra
  return (n !== 'ATI' && /\bELM\s?327/i.test(disse)) || /SEARCHING/i.test(disse) ? null : rede;
}
export const soNoCAN = (ctx) => ctx === 'tp20' || ctx === 'tp20-abrir';

// Este comando, se chegar sem o começo, ainda pode virar um pedido ao carro? "0104" sem as duas primeiras letras é "04".
export const perigosoSeCortado = (cmd) => /[0-9A-F]{2}$/.test(normalizar(cmd));

// ctx diz o que o comando é: 'obd', 'uds', 'tp20-abrir', 'tp20', 'kwp' (KWP2000 pela linha K)
// ou 'cru' (pedido OBD montado à mão, com o byte de tamanho, para o modo ATCAF0).
export function exigirSomenteLeitura(cmd, ctx = 'obd') {
  if (!textoComum(cmd)) throw new ComandoBloqueado(JSON.stringify(String(cmd)), 'vazio, comprido demais ou com letra escondida');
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
