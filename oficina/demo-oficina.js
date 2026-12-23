// Carros simulados para a página da oficina: servem para testar a tela sem o carro.
// TODOS OS DADOS SÃO INVENTADOS. Aproveita o ELM327 simulado do leitor principal e troca só o carro.
import { TransporteDemo } from '../src/demo-carro.js';
import { ehCAN, ehCAN11, hex2 } from '../src/protocolo.js';

const n16 = (v) => [(v >> 8) & 0xff, v & 0xff];
const rpm = (v) => n16(v * 4);
const graus = (v) => [v + 40];
const pct = (v) => [Math.round((v * 255) / 100)];
const ajuste = (v) => [Math.round((v * 128) / 100) + 128];
const volts = (v) => n16(Math.round(v * 1000));

// status: bytes B, C e D do 0101 (testes internos). A luz e a contagem saem do resto.
// chassi: inventado (TESTE no meio), só para a marca e o ano-modelo saírem dele. central: o número da peça, também inventado.
const MOTOR_QUENTE = {
  0x03: [0x02, 0x00], 0x04: pct(35), 0x05: graus(92), 0x06: ajuste(1.6), 0x07: ajuste(-0.8), 0x0b: [42], 0x0c: rpm(850), 0x0d: [0], 0x0e: [148],
  0x0f: graus(38), 0x11: pct(14), 0x13: [0x03], 0x14: [0x5a, 0x80], 0x15: [0x82, 0xff], 0x1c: [29], 0x1f: n16(420), 0x21: n16(0), 0x30: [58], 0x31: n16(1240),
  0x33: [101], 0x42: volts(14.1), 0x44: n16(32768),
};
const PARADO = { ...MOTOR_QUENTE, 0x04: pct(0), 0x0b: [101], 0x0c: rpm(0) }; // chave ligada e motor desligado: o coletor marca a pressão do ar
// Estados de uma falha em UDS: acontecendo agora e com a luz acesa, acontecendo agora sem luz, só guardada.
const [ACESA, AGORA, ANTIGA] = [0x8f, 0x0f, 0x08];
// O câmbio I-Motion que o leitor principal já imita: responde na linha K, no endereço 1A, com três falhas guardadas.
const CAMBIO_IMOTION = { cambio: 'linhaK', kbK: [0x6b, 0x8f], cabecalhoK: '1A', falhasK: '1800FF00', blocosK: 'marelli', falhasVivoK: true, idK: '0C3927735D  2003MARELLI C348V SQ200' };

export const CARROS = {
  // o caso do parecer: cilindro 3 falhando, mistura pobre ainda não confirmada, motor ligado
  falhando: {
    proto: '6', tensao: 14.0,
    modulos: [{
      id: '7E8', chassi: '9BGTESTEXDX123456', central: 'SIMULADA-01 0303', luz: true, confirmadas: ['P0303'], pendentes: ['P0171'], permanentes: 'recusa', status: [0x07, 0x65, 0x01],
      retrato: { codigo: 'P0303', pids: { 0x04: pct(34), 0x05: graus(92), 0x06: ajuste(3.1), 0x07: ajuste(14.8), 0x0b: [45], 0x0c: rpm(850), 0x0d: [0] } },
      pids: { ...MOTOR_QUENTE, 0x06: ajuste(9.4), 0x07: ajuste(14.8), 0x0c: (c) => rpm(850 + (c.enviados % 5) * 45), 0x14: [0x18, 0x8c], 0x21: n16(37) },
      queima: { 1: [0, 0], 2: [0, 1], 3: [41, 112], 4: [0, 0] }, viagens: [412, 980],
    }],
  },
  // o câmbio com defeito e o motor em ordem: motor e câmbio na linha K, como no carro do teste
  imotion: {
    proto: '5', tensao: 14.0, cambioK: CAMBIO_IMOTION,
    modulos: [{
      id: 0x10, chassi: '9BWDTE5UXFX123456', central: 'SIMULADA-06 0112', luz: false, confirmadas: [], pendentes: [], permanentes: null, status: [0x07, 0x21, 0x00], retrato: null,
      pids: { ...MOTOR_QUENTE, 0x0b: [35], 0x0c: rpm(790), 0x31: n16(320) },
    }],
  },
  // Fiat com Dualogic: o câmbio responde ao OBD padrão com as falhas dele
  dualogic: {
    proto: '6', tensao: 12.4,
    modulos: [
      { id: '7E8', chassi: '9BD110TESEX123456', central: 'SIMULADA-07', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: { ...PARADO, 0x42: volts(12.2) } },
      { id: '7E9', luz: false, confirmadas: ['P0942', 'P2901'], pendentes: [], permanentes: [], status: [0x04, 0x00, 0x00], retrato: null, pids: { 0x05: graus(48) } },
    ],
  },
  // picape a diesel que só roda na cidade: filtro de partículas cheio e EGR
  diesel: {
    proto: '6', tensao: 14.2,
    modulos: [{
      id: '7E8', chassi: '9BG148TESGX123456', central: 'SIMULADA-08', luz: true, confirmadas: ['P2463'], pendentes: ['P0401'], permanentes: [], status: [0x0e, 0xcb, 0x40], retrato: { codigo: 'P2463', pids: { 0x05: graus(84), 0x0c: rpm(1620), 0x0d: [38] } },
      pids: { 0x04: pct(22), 0x05: graus(86), 0x0b: [104], 0x0c: rpm(820), 0x0d: [0], 0x0f: graus(34), 0x10: n16(1120), 0x1c: [29], 0x1f: n16(260), 0x21: n16(140), 0x23: n16(3100), 0x2c: pct(38), 0x2d: ajuste(-22), 0x31: n16(2100), 0x33: [101], 0x42: volts(14.1), 0x51: [4], 0x78: [0x03, ...n16(2400), ...n16(2050), 0, 0, 0, 0] },
      viagens: [38, 910],
    }],
  },
  // híbrido plug-in: motor a gasolina desligado, bateria grande com 62%
  hibrido: {
    proto: '6', tensao: 13.3,
    modulos: [{
      id: '7E8', chassi: 'LC0TESTEXSX123456', central: 'SIMULADA-09', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x04], retrato: null,
      pids: { ...PARADO, 0x03: [0x01, 0x00], 0x05: graus(41), 0x1c: [35], 0x1f: n16(0), 0x31: n16(5200), 0x42: volts(13.2), 0x51: [17], 0x5b: pct(62), 0xa6: [0, 3, 0x60, 0x40] },
      viagens: [60, 1210],
    }],
  },
  // Jeep em 29 bits: o motor em ordem e a luz do ABS acesa por um sensor de roda
  jeep: {
    proto: '7', tensao: 14.2,
    modulos: [{ id: '18DAF110', chassi: '988TESTEXLX123456', central: 'SIMULADA-11', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: MOTOR_QUENTE, viagens: [610, 900] }],
    outros: [
      { pede: '28', itens: { F187: 'SIMULADA-ABS' }, falhas: [['C0034', 0x62, ACESA]] }, { pede: 'C0', falhas: [['B0028', 0x13, ANTIGA]] }, { pede: '60', falhas: [['U0415', 0x00, AGORA]] },
      { pede: '30' }, { pede: '18' }, { pede: '40', falhas: [] }, { pede: '9D', falhas: null },
    ],
  },
  // Volkswagen novo: cada módulo responde num endereço que não é o da norma, e o ABS só aparece na busca pela faixa inteira
  mqb: {
    proto: '6', tensao: 14.1,
    modulos: [{ id: '7E8', chassi: '9BWCTECHXNX123456', central: 'SIMULADA-12', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: MOTOR_QUENTE, viagens: [510, 800] }],
    outros: [
      { pede: '715', responde: '77F', itens: { F197: 'AirbagVW20', F187: 'SIMULADA-15' }, falhas: [] }, { pede: '713', responde: '77D', itens: { F197: 'ESC', F187: 'SIMULADA-03' }, falhas: [['C1077', 0x11, AGORA], ['U1121', 0x00, ANTIGA], ['C101A', 0x29, 0x50]] },
      { pede: '714', responde: '77E', itens: { F197: 'KOMBI' }, falhas: [] }, { pede: '712', responde: '77C', itens: { F197: 'EPS_MQB' }, falhas: [] }, { pede: '710', responde: '77A', itens: { F197: 'Gateway' }, falhas: [] },
    ],
  },
  // Hyundai: os módulos falam o jeito antigo (KWP2000), com o número de falha da marca
  hyundai: {
    proto: '6', tensao: 14.0,
    modulos: [{ id: '7E8', chassi: '9BHBG5TESGX123456', central: 'SIMULADA-13', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: MOTOR_QUENTE }],
    outros: [{ pede: '7D1', responde: '7D9', antigo: true, falhas: [['C1206', 0xe0], ['C1102', 0x20]] }, { pede: '7C6', responde: '7CE', antigo: true, falhas: [] }, { pede: '7A0', responde: '7A8' }],
  },
  // três módulos reclamam do ABS, e o ABS não responde: é ele, ou o que o alimenta
  semAbs: {
    proto: '6', tensao: 14.1,
    modulos: [{ id: '7E8', chassi: '9BRBD4TESJX123456', central: 'SIMULADA-14', luz: true, confirmadas: ['U0121'], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: MOTOR_QUENTE }],
    outros: [{ pede: '780', responde: '788' }, { pede: '7C0', responde: '7C8', falhas: [['U0121', 0x87, ACESA]] }, { pede: '7A1', responde: '7A9', falhas: [['U0121', 0x87, AGORA]] }],
  },
  // Gol na linha K: motor, ABS, airbag e painel, cada um acordado num endereço
  linhaK: {
    proto: '5', tensao: 13.9,
    modulos: [{ id: 0x10, chassi: '9BWATE5UXCX123456', central: 'SIMULADA-15', luz: false, confirmadas: [], pendentes: [], permanentes: null, status: [0x07, 0x21, 0x00], retrato: null, pids: { ...MOTOR_QUENTE, 0x0b: [36] } }],
    naLinhaK: { '03': { cabecalho: '28', id: 'SIMULADA-03  ABS', falhas: [[285, 0x60], [532, 0x20]] }, 15: { cabecalho: '58', id: 'SIMULADA-15  AIRBAG', falhas: [] }, 17: { antigo: true } },
  },
  // tomada de 24 V: para antes de perguntar qualquer coisa ao veículo
  caminhao: { proto: 'A', tensao: 27.2, modulos: [] },
  limpo: {
    proto: '6', tensao: 12.6,
    modulos: [{
      id: '7E8', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null,
      pids: { ...PARADO, 0x03: [0x01, 0x00], 0x05: graus(28), 0x1f: n16(0), 0x42: volts(12.4) },
    }],
  },
  // motor frio: esquenta 4 °C a cada pergunta, para ver a página esperando
  frio: {
    proto: '6', tensao: 14.1,
    modulos: [{
      id: '7E8', chassi: '9BFTESTEXGX123456', central: 'SIMULADA-05 0046', luz: false, confirmadas: [], pendentes: [], permanentes: null, status: [0x07, 0x65, 0x61], retrato: null,
      pids: { ...MOTOR_QUENTE, 0x03: (c) => [c.agua < 60 ? 1 : 2, 0], 0x05: (c) => graus((c.agua = Math.min(92, (c.agua ?? 42) + 4))), 0x07: ajuste(7.8), 0x0c: rpm(960) },
    }],
  },
  // água a 118 °C e nenhum código: o alerta vem da medida, não de falha gravada
  fervendo: {
    proto: '6', tensao: 14.1,
    modulos: [{
      id: '7E8', chassi: '9BGTESTEXHX123456', central: 'SIMULADA-10', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null,
      pids: { ...MOTOR_QUENTE, 0x05: graus(118) },
    }],
  },
  // memória apagada há 12 km: nenhum código, e quase nenhum teste interno rodou
  apagado: {
    proto: '6', tensao: 14.2,
    modulos: [{
      id: '7E8', luz: false, confirmadas: [], pendentes: ['P0420'], permanentes: ['P0420'], status: [0x07, 0x65, 0x65], retrato: null,
      pids: { ...MOTOR_QUENTE, 0x30: [2], 0x31: n16(12) },
    }],
  },
  // linha K de 2008: sem lista de pendentes nem de permanentes
  antigo: {
    proto: '3', tensao: 13.8,
    modulos: [{
      id: 0x10, chassi: '9BDTESTEX8X123456', central: 'SIMULADA-02', luz: true, confirmadas: ['P0130', 'P0443'], pendentes: null, permanentes: null, status: [0x07, 0x21, 0x20],
      retrato: { codigo: 'P0130', pids: { 0x04: pct(28), 0x05: graus(88), 0x0c: rpm(2150), 0x0d: [62] } },
      pids: { 0x03: [0x08, 0x00], 0x04: pct(31), 0x05: graus(90), 0x06: ajuste(0), 0x07: ajuste(5.5), 0x0b: [38], 0x0c: rpm(910), 0x0d: [0], 0x0f: graus(35), 0x11: pct(12), 0x13: [0x01], 0x14: [0x5a, 0x80], 0x1c: [28] },
    }],
  },
  // câmbio automatizado que também responde ao OBD padrão
  cambio: {
    proto: '6', tensao: 12.5,
    modulos: [
      { id: '7E8', chassi: '9BWTESTEXFX123456', central: 'SIMULADA-03 0700', luz: true, confirmadas: ['P0700'], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: PARADO },
      { id: '7E9', luz: true, confirmadas: ['P0715', 'P1742'], pendentes: [], permanentes: [], status: [0x04, 0x00, 0x00], retrato: null, pids: { 0x05: graus(60) } },
    ],
  },
  muitas: {
    proto: '6', tensao: 11.8,
    modulos: [{
      id: '7E8', chassi: 'ZZZTESTEXHX123456', luz: true, confirmadas: ['P0300', 'P0301', 'P0304', 'P0171', 'P0562', 'P2135', 'P1545'], pendentes: ['P0420', 'P0301'], permanentes: ['P0300'],
      status: [0x07, 0x65, 0x65], retrato: { codigo: 'P0300', pids: { 0x05: graus(71), 0x0c: rpm(1480), 0x0d: [34] } },
      pids: { ...PARADO, 0x42: volts(11.6) },
    }],
  },
  // a lista de falhas chega pela metade (adaptador clone): vira AUSENTE, não "3 falhas". O chassi e o número da central também.
  cortado: {
    proto: '6', tensao: 12.4, corta: ['03', '0902', '0904'],
    modulos: [{ id: '7E8', chassi: '93YTESTEXBX123456', central: 'SIMULADA-04 0100', luz: true, confirmadas: ['P0100', 'P0101', 'P0102', 'P0103'], pendentes: [], permanentes: null, status: [0x07, 0x65, 0x00], retrato: null, pids: PARADO }],
  },
  mudo: { proto: null, tensao: 12.2, modulos: [] },
  adaptador: { adaptadorMudo: true, proto: null, modulos: [] },
  calou: { calaDepoisDe: 24, proto: '6', tensao: 12.6, modulos: [{ id: '7E8', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: MOTOR_QUENTE }] },
  caiu: { caiDepoisDe: 24, proto: '6', tensao: 12.6, modulos: [{ id: '7E8', luz: false, confirmadas: [], pendentes: [], permanentes: [], status: [0x07, 0x65, 0x00], retrato: null, pids: MOTOR_QUENTE }] },
};

const bytesDoCodigo = (c) => [('PCBU'.indexOf(c[0]) << 6) | (Number(c[1]) << 4) | parseInt(c[2], 16), parseInt(c.slice(3), 16)];

function mapaDePids(pids, base) {
  const nums = Object.keys(pids).map(Number);
  const bytes = [0, 0, 0, 0];
  const marcar = (n) => (bytes[(n - 1) >> 3] |= 0x80 >> ((n - 1) & 7));
  for (const p of nums) if (p > base && p <= base + 0x20) marcar(p - base);
  if (nums.some((p) => p > base + 0x20)) marcar(0x20); // "tem mais na próxima página"
  return base && !nums.some((p) => p > base) ? null : bytes;
}

// O endereço de um módulo pelo cabeçalho do pedido: "7B0" em 11 bits e, em 29, o miolo de "DA28F1".
const enderecoDe = (sh) => (/^DA..F1$/.test(sh ?? '') ? sh.slice(2, 4) : sh);
const PARA_TODOS = new Set([null, '7DF', 'DB33F1']);

export class CarroOficina extends TransporteDemo {
  constructor(carro = CARROS.falhando, { atraso = 20 } = {}) {
    super({ atraso, cambio: 'nenhum', finge: carro.finge, ...carro.cambioK });
    this.carro = carro;
    this.ritmo = atraso;
    this.nome = 'Carro simulado (dados inventados)';
    this.enviados = 0;
  }

  async escrever(texto) {
    this.enviados++;
    if (this.carro.caiDepoisDe && this.enviados > this.carro.caiDepoisDe) throw new Error('The device has been lost.');
    if (this.carro.adaptadorMudo || (this.carro.calaDepoisDe && this.enviados > this.carro.calaDepoisDe)) {
      this.escritas.push(texto);
      return;
    }
    await super.escrever(texto);
  }

  _vivo() {
    return { ...super._vivo(), mv: (this.carro.tensao ?? 12.5) * 1000 };
  }

  _at(c) {
    if (c === 'DPN') return [this.achou ? `A${this.carro.proto}` : 'A0'];
    if (/^ST/.test(c)) this.atraso = c === 'ST14' ? this.ritmo / 6 : this.ritmo; // endereço por endereço, a página pede pressa: aqui também anda mais rápido
    const passagem = c.match(/^FC(SH|SD|SM)([0-9A-F]+)$/); // "pode mandar o resto", por conta de quem pergunta
    if (passagem) {
      if (this.carro.semPassagem) return ['?'];
      this.e[`fc${passagem[1]}`] = passagem[2];
      return ['OK'];
    }
    if (/^CRA[0-9A-F]{8}$/.test(c)) {
      this.e.cra = c.slice(3);
      return ['OK'];
    }
    return super._at(c);
  }

  // Sem filtro escolhido, o adaptador só mostra as respostas do OBD padrão.
  _passa(id) {
    if (this.e.cra || this.e.cm) return super._passa(id);
    return id > 0x7ff ? id >> 8 === 0x18daf1 : id >= 0x7e8 && id <= 0x7ef;
  }

  // Em 11 ou em 29 bits? O adaptador fala no que mandaram (ATSP); sem ordem, no do carro.
  get rede() {
    return this.proto === '0' ? this.carro.proto : this.proto;
  }

  _responder(linha) {
    const n = linha.toUpperCase().replace(/\s+/g, '');
    if (this.proto === '4' || !/^(?:[0-9A-F]{2})+$/.test(n)) return super._responder(linha); // 4 = a página foi procurar o câmbio na linha K
    const saida = [];
    if (!this.achou) {
      saida.push('SEARCHING...');
      if (this.carro.proto && !ehCAN(this.carro.proto)) saida.push('BUS INIT: ...OK');
      this.achou = Boolean(this.carro.proto);
    }
    const b = n.match(/../g).map((x) => parseInt(x, 16));
    const paraQuem = enderecoDe(this.e.sh);
    const outro = this.carro.outros?.find((m) => m.pede === paraQuem && (m.pede.length === 3) === ehCAN11(this.rede));
    const linhas = outro ? this._doOutro(outro, b) : PARA_TODOS.has(this.e.sh) && this.rede === this.carro.proto ? this.carro.modulos.flatMap((m) => this._doModulo(m, b, n)) : [];
    saida.push(...(this.achou ? (linhas.length ? linhas : ['NO DATA']) : ['UNABLE TO CONNECT']));
    return `${this.e.eco ? `${linha}\r` : ''}${saida.join('\r')}\r\r>`;
  }

  _doModulo(m, b, pedido) {
    const can = ehCAN(this.carro.proto);
    if (can && !this._passa(parseInt(m.id, 16))) return [];
    const msgs = this._mensagens(m, b, can);
    if (!can) return msgs.map((d) => this._linhaDaK(m.id, d));
    const q = msgs.flatMap((d) => this._quadros(m.id, d));
    return q.length > 1 && this.carro.corta?.includes(pedido) ? [q[0], q[0]] : q;
  }

  // Os outros módulos do carro, cada um no endereço dele: "está aí?" (3E), identificação (22) e falhas (19 02 e a contagem, 19 01).
  // falhas: [código, tipo, estado], e só saem as que têm algum dos estados pedidos, como na norma. null: não dá a lista.
  // antigo: fala KWP2000 (18) no lugar do UDS (19), e aí a falha é [código, estado].
  _doOutro({ pede, responde = `18DAF1${pede}`, itens = {}, falhas = [], antigo = false }, [modo, a, b]) {
    if (!this._passa(parseInt(responde, 16))) return [];
    const texto = modo === 0x22 && !antigo && itens[hex2(a) + hex2(b)];
    const letras = (t) => [...t].map((c) => c.charCodeAt(0));
    const valem = (falhas ?? []).filter(([, , estado]) => antigo || estado & b);
    let dados = [0x7f, modo, modo === 0x22 && !antigo ? 0x31 : 0x11];
    if (modo === 0x3e) dados = antigo && a !== undefined ? [0x7f, modo, 0x12] : [0x7e, ...(antigo ? [] : [0x00])];
    else if (texto) dados = [0x62, a, b, ...letras(texto)];
    else if (modo === 0x19 && a === 0x02 && falhas && !antigo) dados = [0x59, 0x02, 0xff, ...valem.flatMap(([codigo, tipo, estado]) => [...bytesDoCodigo(codigo), tipo, estado])];
    else if (modo === 0x19 && a === 0x01 && falhas && !antigo) dados = [0x59, 0x01, 0xff, 0x01, ...n16(valem.length)];
    else if (modo === 0x18 && falhas && antigo) dados = [0x58, valem.length, ...valem.flatMap(([codigo, estado]) => [...bytesDoCodigo(codigo), estado])];
    const quadros = this._quadros(responde, dados);
    // Ninguém disse "pode mandar o resto" no endereço dele: só sai o primeiro pedaço.
    const sozinho = responde.length === 8 || parseInt(responde, 16) - parseInt(pede, 16) === 8;
    return sozinho || (this.e.fcSM === '1' && this.e.fcSH === pede) ? quadros : quadros.slice(0, 1);
  }

  // Os módulos da Volkswagen que acordam pela linha K: { endereço: { cabecalho, id, falhas: [[número, estado]] } }. antigo: fala KW1281, que o adaptador não segue.
  _atendeK(alvo) {
    const m = this.carro.naLinhaK?.[alvo];
    return m ? { kb: m.antigo ? [0x01, 0x8a] : [0xef, 0x8f], kw1281: m.antigo } : super._atendeK(alvo);
  }

  _linhaK(b) {
    const m = this.carro.naLinhaK?.[this.iia];
    if (!m) return super._linhaK(b);
    const antes = this.kInit ? [] : [this._iniciarK()];
    if (antes[0]?.includes('ERROR')) return antes;
    if (this.e.sh?.slice(2, 4) !== m.cabecalho) return [...antes, 'NO DATA'];
    const [modo, a] = b;
    const dados = modo === 0x3e ? [0x7e] : modo === 0x10 ? [0x50, a]
      : modo === 0x1a ? [0x5a, a, ...[...m.id].map((c) => c.charCodeAt(0))]
        : modo === 0x18 && a === 0x02 && m.falhas ? [0x58, m.falhas.length, ...m.falhas.flatMap(([n, estado]) => [...n16(n), estado])]
          : [0x7f, modo, 0x11];
    const q = [...(dados.length <= 63 ? [0x80 | dados.length, 0xf1, parseInt(m.cabecalho, 16)] : [0x80, 0xf1, parseInt(m.cabecalho, 16), dados.length]), ...dados];
    return [...antes, [...q, q.reduce((s, x) => s + x, 0) & 0xff].map(hex2).join(' ')];
  }

  _linhaDaK(id, dados) {
    const cab = this.carro.proto === '3' ? [0x48, 0x6b, id] : [0x80 | dados.length, 0xf1, id];
    const q = [...cab, ...dados];
    return [...q, q.reduce((s, x) => s + x, 0) & 0xff].map(hex2).join(' ');
  }

  _mensagens(m, [modo, pid, quadro], can) {
    const r = 0x40 + modo;
    const { luz, status } = m;
    if (modo === 0x01) {
      if (pid === 0x01) return status ? [[r, pid, (luz ? 0x80 : 0) | (m.contagem ?? m.confirmadas.length), ...status]] : [];
      if (pid % 0x20 === 0) {
        const mapa = mapaDePids({ ...m.pids, 0x01: [] }, pid);
        return mapa ? [[r, pid, ...mapa]] : [];
      }
      const v = m.pids[pid];
      return v ? [[r, pid, ...(typeof v === 'function' ? v(this) : v)]] : [];
    }
    if (modo === 0x02) {
      if (pid === 0x02) return [[r, pid, quadro, ...(m.retrato ? bytesDoCodigo(m.retrato.codigo) : [0, 0])]];
      if (!m.retrato) return [];
      if (pid === 0x00) return [[r, pid, quadro, ...mapaDePids({ ...m.retrato.pids, 0x02: [] }, 0)]];
      return m.retrato.pids[pid] ? [[r, pid, quadro, ...m.retrato.pids[pid]]] : [];
    }
    if (modo === 0x06 && can && m.queima) {
      if (pid === 0xa0) return [[r, pid, ...mapaDePids(Object.fromEntries(Object.keys(m.queima).map((c) => [0xa1 + Number(c), 1])), 0xa0)]];
      const q = m.queima[pid - 0xa1];
      return q ? [[r, ...[[0x0b, q[0]], [0x0c, q[1]]].flatMap(([item, v]) => [pid, item, 0x24, ...n16(v), 0, 0, 0xff, 0xff])]] : [];
    }
    if (modo === 0x09 && can && m.viagens && pid === (status[0] & 0x08 ? 0x0b : 0x08)) return [[r, pid, 0x10, ...m.viagens.flatMap(n16), ...Array(28).fill(0)]];
    if (modo === 0x09) {
      const texto = { 0x02: m.chassi, 0x04: m.central?.padEnd(16, '\0') }[pid];
      if (!texto) return [];
      const letras = [...texto].map((c) => c.charCodeAt(0));
      if (can) return [[r, pid, 1, ...letras]];
      while (letras.length % 4) letras.unshift(0); // linha K: pedaços numerados de 4 letras
      return Array.from({ length: letras.length / 4 }, (_, i) => [r, pid, i + 1, ...letras.slice(4 * i, 4 * i + 4)]);
    }
    const lista = { 0x03: m.confirmadas, 0x07: m.pendentes, 0x0a: m.permanentes }[modo];
    if (lista === 'recusa') return [[0x7f, modo, 0x11]];
    if (!lista) return [];
    const pares = lista.flatMap(bytesDoCodigo);
    if (can) return [[r, lista.length, ...pares]];
    const msgs = []; // linha K: 3 códigos por mensagem, completada com zeros
    for (let i = 0; i < Math.max(pares.length, 1); i += 6) msgs.push([r, ...Array.from({ length: 6 }, (_, j) => pares[i + j] ?? 0)]);
    return msgs;
  }
}
