// Carro de demonstração: imita um ELM327 ligado a um carro com câmbio automatizado.
// TODOS OS DADOS SÃO INVENTADOS. Serve só para testar o site sem o carro.
// cambio: 'linhaK' (padrão: câmbio só responde pela linha K), 'tp20' (responde por TP2.0)
//   ou 'kw1281' (só a 9600 baud, com o protocolo antigo que o ELM327 não fala).
// adaptador: 'bom' (cumpre tudo) ou 'clone' (finge comandos: responde "OK" e não faz).
//   finge: quais ('MA', 'KW', 'SH', 'CRA', 'CFCM', 'CAF0', 'IIA'); o clone padrão finge MA e KW,
//   como o adaptador do teste real de 18/12/2026.
// motorK: o motor também atende pela linha K no endereço 01 (padrão: só com cambio 'linhaK').
// cambioOBD: o câmbio responde ao OBD padrão em 7E9 (padrão sim; no carro real do Luiz, não).
// corta: pedidos (ex. ['0904']) cuja resposta longa chega cortada: o primeiro quadro duas vezes e nenhum
//   dos seguintes, como o clone fez com a calibração no teste real de 18/12/2026.
// falhasMotor: códigos do motor no modo 03 (2 bytes cada); padrão [[0x07, 0x00]] = P0700.
// semRedeCambio: a tomada OBD não mostra as mensagens do câmbio (0x440/0x540), como num carro em que
//   o painel faz de portão entre a tomada e a rede do motor e do câmbio (v4: câmbio ao vivo pelo diagnóstico).
// v5, para imitar o carro real com o adaptador novo (22/12/2026):
// redeCalada: a tomada não mostra mensagem nenhuma (a escuta não ouve nada).
// motorTP20: o motor abre canal TP2.0 (padrão sim; no carro real, não).
// kbK: palavras-chave do câmbio no início da linha K (padrão EF 8F; o carro real mandou 6B 8F).
// cabecalhoK: endereço do cabeçalho a que o câmbio responde depois de acordar em 02 (padrão '02'; '18' é a
//   hipótese da v5, o endereço SAE J2178 de câmbio; null = aceita o início e fica calado, como na v4).
// sessaoK: falhas (18) e blocos (21) só depois de abrir a sessão (10 89 ou 10 81).
// inicioIncompletoK: com ATKW1 o adaptador acusa que o fim do início não veio.
// tensaoMv: tensão fixa na tomada (o carro real deu 12,3 V com a ignição ligada).
// motorParado: ignição ligada e motor desligado (rotação 0), como na leitura real.
// v6, hipóteses para o câmbio calado da v5 (o carro real, em 22/12/2026, ficou calado a 3E e 1A 9B no 02 e no 18):
// pausaK (ms): o câmbio ignora o pedido que chega antes desse tempo depois do início e, depois disso, a sessão
//   inteira (só um início novo o acorda); com o ATSI e uma pausa, responde.
// funcionalK: responde também à pergunta para todos (cabeçalho C1 33 F1), dizendo o próprio endereço.
// exigeSessaoK: antes da sessão (10 81 ou 10 89) ignora todo pedido, até o 3E, sem recusa.
// semSIK: o adaptador não conhece o ATSI (responde "?"). siErroK: o ATSI sempre acusa erro, mas o início
//   pelo 1º pedido funciona (para testar o caminho de volta).
import { hex2 } from './protocolo.js';

const bytesDe = (s) => Array.from(s, (c) => c.charCodeAt(0));

// v7: os 12 blocos com os TIPOS de campo que o câmbio Magneti Marelli do Voyage mostrou na v6 (22/12/2026):
// letras (0x11), °C (0x05), bar (0x0E), A (0x18), números (0x30 e 0x63) e o 0x25 de fórmula desconhecida.
// Os VALORES são inventados; letras, correntes e pressão mudam com a alavanca (N, A, N, R).
function blocoMarelli(n, v) {
  const L = (t) => [0x11, t.charCodeAt(0), t.charCodeAt(1)];
  const X = (b = 0) => [0x25, 0x00, b];
  const s16 = (x) => [0x63, ((x + 0x10000) >> 8) & 0xff, (x + 0x10000) & 0xff];
  const n30 = (x) => [0x30, Math.floor(x / 255), x % 255];
  const anda = v.marcha !== 0;
  const alavanca = { 5: 'A ', 6: ' N', 7: ' R' }[v.alavanca] ?? ' N';
  const marcha = { 0: 'N4', 1: ' 1', 7: ' R' }[v.marcha] ?? 'N4';
  const blocos = {
    1: [X(), X(), X(), X()],
    2: [L(' 0'), L(alavanca), X(), X()],
    3: [L(marcha), [0x25, 0x03, 0x17], X(0x31), X()],
    4: [L(anda ? ' U' : ' X'), L(marcha), L(' 1'), X()],
    5: [[0x07, 0x64, 0x00], [0x01, 0xc8, Math.round(v.rpm / 40)], L(' 1'), L(anda ? ' U' : ' X')],
    6: [L(' 1'), X(0x34), L(marcha), L(' 1')],
    7: [L(' 0'), [0x05, 0x0a, 100 + Math.min(60, Math.round(v.temp * 0.4))], [0x0e, 0xc8, anda ? 49 : 52], X()],
    8: [[0x18, 0x0a, anda ? 85 : 0], [0x18, 0x0a, 0], [0x18, 0x0a, anda ? 30 : 0], [0x18, 0x0a, 40]],
    9: [[0x18, 0x0a, 18], [0x18, 0x0a, 18], [0x18, 0x0a, 18], [0x18, 0x0a, 18]],
    10: [s16(anda ? 1490 : 1555), n30(190), n30(anda ? 560 : 600), n30(anda ? 560 : 600)],
    11: [s16(-1640), n30(190), s16(anda ? -380 : -490), [0x05, 0x0a, 100 + Math.min(60, Math.round(v.temp * 0.4))]],
    12: [n30(300), n30(280), n30(540), n30(840)],
  };
  return blocos[n] ?? null;
}
const deHex = (s) => s.match(/../g).map((x) => parseInt(x, 16));

export class TransporteDemo {
  constructor({
    atraso = 20, repetir = true, cambio = 'linhaK', adaptador = 'bom', finge = null, motorK = null, cambioOBD = true,
    corta = [], falhasMotor = [[0x07, 0x00]], semRedeCambio = false,
    redeCalada = false, motorTP20 = true, kbK = [0xef, 0x8f], cabecalhoK = '02', sessaoK = false, inicioIncompletoK = false,
    tensaoMv = null, motorParado = false, pausaK = 0, funcionalK = false, exigeSessaoK = false,
    semSIK = false, siErroK = false, falhasK = '1802FF00', blocosK = null, falhasVivoK = false, idK = null,
  } = {}) {
    this.semRedeCambio = semRedeCambio;
    Object.assign(this, { redeCalada, motorTP20, kbK, cabecalhoK, sessaoK, inicioIncompletoK, tensaoMv, motorParado });
    Object.assign(this, { pausaK, funcionalK, exigeSessaoK, semSIK, siErroK });
    // v7: o único pedido de falhas que o módulo aceita (os outros de leitura dão 7F xx 12) e o jeito dos blocos
    Object.assign(this, { falhasK, blocosK });
    // v7.1: as 3 falhas do câmbio real (P060A, P0810, P175D). v7.2: com os estados do 8º teste (ver _kwp)
    this.falhasVivoK = falhasVivoK;
    this.engatouEm = null; // v7.2: quando a demonstração engatou a 1ª vez (a P175D fica presente depois disso)
    // v7.2: a identificação do câmbio (texto da 1A 9B); null = a da demonstração
    this.idK = idK;
    this.cambioOBD = cambioOBD;
    this.corta = new Set(corta);
    this.falhasMotor = falhasMotor;
    this.nome = adaptador === 'clone' ? 'Carro de demonstração com adaptador clone (dados inventados)' : 'Carro de demonstração (dados inventados)';
    this.clone = adaptador === 'clone';
    this.finge = new Set(finge ?? (this.clone ? ['MA', 'KW'] : []));
    this.motorK = motorK ?? cambio === 'linhaK';
    this.demo = true;
    this.atraso = atraso;
    this.repetir = repetir; // simula o módulo repetindo um pacote (ACK atrasado)
    this.cambio = cambio;
    this.ouvinte = () => {};
    this.entrada = '';
    this.inicio = Date.now();
    this.escritas = [];
    this.saida = Promise.resolve();
    this.monitor = null;
    this.contador = 0;
    this._zerar();
  }

  _zerar() {
    this.e = { eco: true, esp: true, cab: false, caf: true, sh: null, cra: null, cf: 0, cm: 0 };
    this.proto = '0';
    this.achou = false;
    this.tp = null;
    this.iia = '33';
    this.kInit = false;
    this.kAlvo = null;
    this.kw = '1:-- 2:--'; // como o ELM327 real antes de qualquer início da linha K
    this.kwConfere = true; // ATKW1 é o padrão
    this.kSessao = false;
    this.kInicioEm = 0;
    this.kEnvenenada = false;
    this.baud = 10;
  }

  // O filtro de recepção (ATCRA, ou ATCF/ATCM) deixa passar este ID?
  _passa(id) {
    if (this.e.cra) return parseInt(this.e.cra, 16) === id;
    return (id & this.e.cm) === (this.e.cf & this.e.cm);
  }

  aoReceber(fn) {
    this.ouvinte = fn;
  }

  async abrir() {}

  async fechar() {
    this._pararMonitor();
  }

  async escrever(texto) {
    this.escritas.push(texto);
    if (this.monitor) {
      this._pararMonitor(); // qualquer caractere interrompe a escuta (e é descartado)
      this._emitir('\r\r>');
      return;
    }
    this.entrada += texto;
    let i;
    while ((i = this.entrada.indexOf('\r')) >= 0) {
      const linha = this.entrada.slice(0, i).trim();
      this.entrada = this.entrada.slice(i + 1);
      if (linha) this._emitir(this._responder(linha));
    }
  }

  // Entrega em pedaços pequenos, como o Bluetooth faz. A escuta sai em blocos maiores e sem espera,
  // senão a fila atrasa e o sinal de fim (">") demora a chegar.
  _emitir(texto, { tamanho = 7, atraso = this.atraso } = {}) {
    const pedacos = texto.match(new RegExp(`[\\s\\S]{1,${tamanho}}`, 'g')) ?? [];
    this.saida = this.saida.then(async () => {
      for (const p of pedacos) {
        await new Promise((r) => setTimeout(r, atraso ? Math.random() * atraso : 0));
        this.ouvinte(p);
      }
    });
  }

  _responder(linha) {
    const n = linha.toUpperCase().replace(/\s+/g, '');
    const eco = this.e.eco ? `${linha}\r` : '';
    const fim = (linhas) => `${eco}${linhas.join('\r')}\r\r>`;
    if (n === 'ATMA') {
      if (this.finge.has('MA')) return fim(['OK']); // o clone diz "OK" e não escuta
      this._iniciarMonitor();
      return eco;
    }
    if (n.startsWith('AT')) return fim(this._at(n.slice(2)));
    if (n === 'STI' || n === 'STDI') return fim([this.clone ? '?' : n === 'STI' ? 'STN DEMO v1.0' : 'DEMO HW r1']);
    if (!/^(?:[0-9A-F]{2})+$/.test(n)) return fim(['?']);
    if (this.proto === '4') return fim(this._linhaK(deHex(n)));
    const antes = [];
    if (!this.achou) {
      if (this.proto !== '0' && this.proto !== '6') return fim(['UNABLE TO CONNECT']);
      if (this.proto === '0') antes.push('SEARCHING...');
      this.achou = true;
    }
    const linhas = this.e.caf ? this._isotp(deHex(n)) : this._cru(deHex(n));
    return fim([...antes, ...(linhas.length ? linhas : ['NO DATA'])]);
  }

  _at(c) {
    const e = this.e;
    let m;
    const versao = this.clone ? 'ELM327 v2.1' : 'ELM327 v1.5';
    const finge = (x) => this.finge.has(x);
    if (c === 'Z' || c === 'WS') {
      this._zerar();
      return ['', versao];
    }
    if (c === 'I') return [versao];
    if (c === '@1') return ['OBDII to RS232 Interpreter'];
    if (c === 'RV') return [`${(this._vivo().mv / 1000).toFixed(1)}V`];
    if (c === 'D') {
      Object.assign(e, { eco: true, cab: false, caf: true, sh: null, cra: null, cf: 0, cm: 0 });
      return ['OK'];
    }
    if (c === 'DPN') return [this.achou ? (this.proto === '0' ? 'A6' : this.proto) : `A${this.proto}`];
    if (c === 'DP') return [this.achou ? 'AUTO, ISO 15765-4 (CAN 11/500)' : 'AUTO'];
    if (c === 'KW') return [finge('KW') ? 'OK' : this.kw];
    if ((m = c.match(/^KW([01])$/))) {
      this.kwConfere = m[1] === '1';
      return ['OK'];
    }
    if ((m = c.match(/^([EHS])([01])$/))) {
      e[{ E: 'eco', H: 'cab', S: 'esp' }[m[1]]] = m[2] === '1';
      return ['OK'];
    }
    if ((m = c.match(/^SP([0-9A-C])$/))) {
      this.proto = m[1];
      this.achou = m[1] === '6';
      this.kInit = false;
      return ['OK'];
    }
    if ((m = c.match(/^SH([0-9A-F]{3}|[0-9A-F]{6})$/))) {
      if (!finge('SH') || m[1].length !== 3) e.sh = m[1];
      return ['OK'];
    }
    if ((m = c.match(/^CRA([0-9A-F]{3})?$/)) || c === 'AR') {
      if (m?.[1] && finge('CRA')) return ['OK'];
      e.cra = m?.[1] ?? null;
      if (!e.cra) Object.assign(e, { cf: 0, cm: 0 }); // filtro de volta ao automático
      return ['OK'];
    }
    if ((m = c.match(/^C([FM])([0-9A-F]{3})$/))) {
      if (!finge('CFCM')) e[m[1] === 'F' ? 'cf' : 'cm'] = parseInt(m[2], 16);
      return ['OK'];
    }
    if ((m = c.match(/^CAF([01])$/))) {
      if (!finge('CAF0')) e.caf = m[1] === '1';
      return ['OK'];
    }
    if ((m = c.match(/^IIA([0-9A-F]{2})$/))) {
      if (!finge('IIA')) this.iia = m[1];
      return ['OK'];
    }
    if ((m = c.match(/^IB(10|96)$/))) {
      this.baud = Number(m[1]);
      return ['OK'];
    }
    if (c === 'SI') {
      // início lento sozinho; o ELM327 só aceita com o protocolo 3 ou 4
      if (this.semSIK || (this.proto !== '4' && this.proto !== '3')) return ['?'];
      if (this.siErroK) return ['BUS INIT: ...ERROR'];
      return [this._iniciarK()];
    }
    if (c === 'PC') {
      this.kInit = false;
      this.kAlvo = null;
      return ['OK'];
    }
    if (/^(?:L[01]|R[01]|AT[0-2]|ST[0-9A-F]{2}|CFC[01]|CSM[01]|KW[01]|AL)$/.test(c)) return ['OK'];
    return ['?'];
  }

  _linha(id, bytes) {
    const partes = this.e.cab ? [id, ...bytes.map(hex2)] : bytes.map(hex2);
    return partes.join(this.e.esp ? ' ' : '');
  }

  // Modo normal (ATCAF1): mensagens em quadros ISO-TP.
  _isotp(b) {
    const alvo = this.e.sh ?? '7DF';
    const ecus = ({ '7DF': ['7E8', '7E9'], '7E0': ['7E8'], '7E1': ['7E9'] }[alvo] ?? []).filter((x) => x !== '7E9' || this.cambioOBD);
    const linhas = [];
    for (const ecu of ecus) {
      if (!this._passa(parseInt(ecu, 16))) continue;
      const msg = alvo === '7DF' ? this._obd(ecu, b) : this._fisico(ecu, b);
      if (!msg) continue;
      const q = this._quadros(ecu, msg);
      linhas.push(...(q.length > 1 && this.corta.has(b.map(hex2).join('')) ? [q[0], q[0]] : q));
    }
    return linhas;
  }

  _quadros(id, msg) {
    if (!this.e.cab) return [this._linha(id, msg)];
    if (msg.length <= 7) {
      const q = [msg.length, ...msg];
      if (id === '7E9') while (q.length < 8) q.push(0x55); // este módulo mostra o enchimento
      return [this._linha(id, q)];
    }
    const out = [this._linha(id, [0x10 | (msg.length >> 8), msg.length & 0xff, ...msg.slice(0, 6)])];
    for (let i = 6, s = 1; i < msg.length; i += 7, s++) out.push(this._linha(id, [0x20 | (s & 0x0f), ...msg.slice(i, i + 7)]));
    return out;
  }

  _vivo() {
    const t = (Date.now() - this.inicio) / 1000;
    const fase = Math.floor(t / 4) % 4; // alavanca: N, D, N, R (4 s cada)
    return {
      rpm: this.motorParado ? 0 : Math.round(790 + 45 * Math.sin(t * 1.3)),
      temp: Math.min(92, Math.round(55 + t * 0.6)),
      mv: this.tensaoMv ?? Math.round(13900 + 120 * Math.sin(t / 2)),
      alavanca: [6, 5, 6, 7][fase],
      marcha: [0, 1, 0, 7][fase],
    };
  }

  _obd(ecu, b) {
    const motor = ecu === '7E8';
    const v = this._vivo();
    const rpm = v.rpm * 4;
    const tabela = {
      '0100': motor ? [0x41, 0x00, 0xbe, 0x3f, 0xa8, 0x13] : [0x41, 0x00, 0x98, 0x18, 0x80, 0x01],
      '0101': motor ? [0x41, 0x01, 0x81, 0x07, 0x65, 0x00] : [0x41, 0x01, 0x81, 0x00, 0x00, 0x00],
      '03': motor ? [0x43, this.falhasMotor.length, ...this.falhasMotor.flat()] : [0x43, 0x01, 0x17, 0x5f],
      '07': [0x47, 0x00],
      '0A': motor ? [0x4a, 0x00] : null,
      '0902': motor ? [0x49, 0x02, 0x01, ...bytesDe('DEMONSTRACAO00000')] : null,
      '0904': motor ? [0x49, 0x04, 0x01, ...bytesDe('DEMOCAL000000001')] : null,
      '090A': [0x49, 0x0a, 0x01, ...bytesDe(motor ? 'ECM\0-EngineControl\0\0' : 'TCM\0-TransmissionCtl')],
      '0104': motor ? [0x41, 0x04, 0x33] : null,
      '0105': motor ? [0x41, 0x05, v.temp + 40] : null,
      '010C': motor ? [0x41, 0x0c, rpm >> 8, rpm & 0xff] : null,
      '010D': motor ? [0x41, 0x0d, 0x00] : null,
      '0111': motor ? [0x41, 0x11, 0x26] : null,
      '0142': motor ? [0x41, 0x42, v.mv >> 8, v.mv & 0xff] : null,
    };
    return tabela[b.map(hex2).join('')] ?? null;
  }

  // Pedido direto ao módulo: este carro inventado não fala UDS.
  _fisico(ecu, b) {
    if ([0x22, 0x19, 0x3e].includes(b[0])) return [0x7f, b[0], 0x11];
    return this._obd(ecu, b);
  }

  // Modo cru (ATCAF0): pedido OBD montado à mão (02 01 00) ou VW TP2.0.
  // No pedido OBD, o que o filtro deixar passar da rede (0x440...) também aparece: é a escuta "de carona".
  _cru(b) {
    if ((this.e.sh ?? '7DF') === '7DF' && b[0] === b.length - 1) {
      const linhas = [];
      for (const ecu of this.cambioOBD ? ['7E8', '7E9'] : ['7E8']) {
        const msg = this._obd(ecu, b.slice(1));
        if (!msg || !this._passa(parseInt(ecu, 16))) continue;
        const q = [msg.length, ...msg];
        while (q.length < 8) q.push(0x55);
        linhas.push(this._linha(ecu, q.slice(0, 8)));
      }
      for (const [id] of this._rede()) {
        if (!this.e.cra || !this._passa(id)) continue; // só com filtro num ID: senão o motor domina a resposta
        for (let i = 0; i < 3; i++) linhas.push(this._linha(id.toString(16).toUpperCase().padStart(3, '0'), this._quadroRede(id)));
      }
      return linhas;
    }
    let saida = [];
    const atende = (b[0] === 0x01 && this.motorTP20) || (b[0] === 0x02 && this.cambio === 'tp20');
    if (this.e.sh === '200' && b[1] === 0xc0 && atende) {
      this.tp = { seq: 0, modulo: b[0] };
      saida = [[`20${b[0]}`, [0x00, 0xd0, 0x00, 0x03, 0x40, 0x07, 0x01]]];
    } else if (this.e.sh === '740' && this.tp) {
      saida = this._tp20(b).map((q) => ['300', q]);
    }
    return saida.filter(([id]) => !this.e.cra || this.e.cra === id).map(([id, q]) => this._linha(id, q));
  }

  _tp20(b) {
    const op = b[0] >> 4;
    if (b[0] === 0xa0 || b[0] === 0xa3) return [[0xa1, 0x0f, 0x8a, 0xff, 0x4a, 0xff]];
    if (b[0] === 0xa8) {
      this.tp = null;
      return [[0xa8]];
    }
    if (op > 0x3) return []; // ACK do leitor
    const out = op <= 0x1 ? [[0xb0 | ((b[0] + 1) & 0x0f)]] : [];
    const kwp = b.slice(3, 3 + ((b[1] << 8) | b[2]));
    const pacotes = this._pacotes(this._kwp(kwp, this.tp.modulo));
    if (this.repetir && kwp[0] === 0x1a) pacotes.push(pacotes[pacotes.length - 1]);
    return [...out, ...pacotes];
  }

  _pacotes(msg) {
    const dados = [msg.length >> 8, msg.length & 0xff, ...msg];
    const pacotes = [];
    for (let i = 0; i < dados.length; i += 7) {
      const ultimo = i + 7 >= dados.length;
      pacotes.push([(ultimo ? 0x10 : 0x20) | this.tp.seq, ...dados.slice(i, i + 7)]);
      this.tp.seq = (this.tp.seq + 1) & 0x0f;
    }
    return pacotes;
  }

  _kwp(k, modulo = 0x02) {
    const chave = k.map(hex2).join('');
    if (this.falhasVivoK && this.engatouEm === null && this._vivo().marcha !== 0) this.engatouEm = Date.now();
    if (chave === '1089') return [0x50, 0x89];
    if (chave === '1A9B') {
      const txt = modulo === 0x01 ? 'DEMO-000-001 MOTOR DEMO    H00 0000' : this.idK ?? 'DEMO-000-000 CAMBIO DEMO   H00 0000';
      return [0x5a, 0x9b, ...bytesDe(txt), 0x00, 0x00];
    }
    // v7: falhas só pelo formato que este módulo aceita; resposta positiva = serviço + 0x40 (58, 57 ou 53)
    if ([0x18, 0x17, 0x13].includes(k[0])) {
      if (chave !== this.falhasK) return [0x7f, k[0], 0x12];
      if (this.falhasVivoK) {
        // v7.2: como no 8º teste (22/12/2026): P060A (25) e P0810 (21) só guardadas; a P175D guardada (20) até o
        // engate e presente (E0) depois. No carro ela virou E0 uns 4 s depois do engate; aqui, 1 s.
        const e = this.engatouEm !== null && Date.now() - this.engatouEm >= 1000 ? 0xe0 : 0x20;
        return [k[0] + 0x40, 0x03, 0x06, 0x0a, 0x25, 0x08, 0x10, 0x21, 0x17, 0x5d, e];
      }
      return [k[0] + 0x40, 0x01, 0x17, 0x5f, 0x24];
    }
    // blocos com valores que mudam (inventados): rotação segue o motor; o 1º campo do 002 segue a alavanca
    const v = this._vivo();
    if (k[0] === 0x21 && k.length === 2 && this.blocosK === 'marelli') {
      const campos = blocoMarelli(k[1], v);
      return campos ? [0x61, k[1], ...campos.flat()] : [0x7f, 0x21, 0x31];
    }
    if (chave === '2101') return [0x61, 0x01, 0x01, 0xc8, Math.round(v.rpm / 40), 0x05, 0x0a, 0x96, 0x06, 0x64, 0x8b, 0x07, 0x64, 0x00];
    if (chave === '2102') return [0x61, 0x02, 0x10, 0x01, v.alavanca, 0x25, 0x00, 0x02, 0x14, 0x80, 0x90, 0x08, 0x0a, 0x01];
    if (k[0] === 0x21) return [0x7f, 0x21, 0x31];
    if (k[0] === 0x3e) return [0x7e];
    return [0x7f, k[0] ?? 0, 0x11];
  }

  // Quem atende o início lento: motor (01) e câmbio (02) em KWP2000 a 10400; câmbio KW1281 só a 9600.
  _atendeK(alvo) {
    if (alvo === '01' && this.motorK && this.baud === 10) return { kb: [0xef, 0x8f] };
    if (alvo === '02' && this.cambio === 'linhaK' && this.baud === 10) return { kb: this.kbK };
    if (alvo === '02' && this.cambio === 'kw1281' && this.baud === 96) return { kb: [0x01, 0x8a], kw1281: true };
    return null;
  }

  // Início lento no endereço do ATIIA (pelo 1º pedido ou pelo ATSI).
  _iniciarK() {
    const r = this._atendeK(this.iia);
    this.kw = r ? `1:${hex2(r.kb[0])} 2:${hex2(r.kb[1])}` : '1:-- 2:--';
    if (!r || r.kw1281) return 'BUS INIT: ...ERROR'; // KW1281: o ELM327 recebe as palavras, mas não segue
    if (this.kwConfere && this.inicioIncompletoK && this.iia === '02') return 'BUS INIT: ...ERROR';
    this.kInit = true;
    this.kAlvo = this.iia;
    this.kSessao = false;
    this.kInicioEm = Date.now();
    this.kEnvenenada = false;
    return 'BUS INIT: ...OK';
  }

  // Linha K (ATSP4): início lento no endereço do ATIIA; responde em KWP2000 com cabeçalho e soma.
  _linhaK(b) {
    const antes = [];
    if (!this.kInit) {
      const r = this._iniciarK();
      if (r.includes('ERROR')) return [r];
      antes.push(r);
    }
    // v5: o módulo só responde ao endereço do cabeçalho que ele espera (o 2º byte do ATSH de 3 bytes)
    const destino = /^[0-9A-F]{6}$/.test(this.e.sh ?? '') ? this.e.sh.slice(2, 4) : this.kAlvo;
    const ouve = this.kAlvo === '02' ? this.cabecalhoK : this.kAlvo;
    // v6: a pergunta para todos (C1 33 F1) chega ao câmbio que ouve o endereço funcional
    const funcional = /^C/.test(this.e.sh ?? '') && destino === '33' && this.funcionalK && this.kAlvo === '02';
    if (!ouve || (destino !== ouve && !funcional)) return [...antes, 'NO DATA'];
    // v6: pedido cedo demais depois do início estraga a sessão inteira (só um início novo acorda o câmbio)
    if (this.kAlvo === '02' && this.pausaK && Date.now() - this.kInicioEm < this.pausaK) this.kEnvenenada = true;
    if (this.kEnvenenada) return [...antes, 'NO DATA'];
    if (this.kAlvo === '02' && this.exigeSessaoK && !this.kSessao && b[0] !== 0x10) return [...antes, 'NO DATA'];
    const ecu = parseInt(ouve, 16);
    let d;
    if (b[0] === 0x10 && (b[1] === 0x89 || b[1] === 0x81) && b.length === 2) {
      this.kSessao = true;
      d = [0x50, b[1]];
    } else if (this.sessaoK && !this.kSessao && (b[0] === 0x18 || b[0] === 0x21)) d = [0x7f, b[0], 0x80];
    else d = this._kwp(b, parseInt(this.kAlvo, 16));
    const cab = d.length <= 63 ? [0x80 | d.length, 0xf1, ecu] : [0x80, 0xf1, ecu, d.length];
    const q = [...cab, ...d];
    q.push(q.reduce((s, x) => s + x, 0) & 0xff);
    return [...antes, q.map(hex2).join(this.e.esp ? ' ' : '')];
  }

  // Escuta (ATMA): a rede inventada, com as mensagens do câmbio no padrão VW PQ.
  _quadroRede(id) {
    const v = this._vivo();
    const c = (this.contador = (this.contador + 1) & 0x0f);
    const rpm = v.rpm * 4;
    switch (id) {
      case 0x1a0: return [0x18, 0x00, 0x00, 0x00, 0xfe, 0xfe, 0x00, c];
      case 0x280: return [0x01, 0x20, rpm & 0xff, rpm >> 8, 0x20, 0x20, 0x00, 0x20];
      case 0x288: return [0x80, 0x5a, 0x10, 0x00, 0x00, 0x00, 0x00, c << 4];
      case 0x320: return [0x00, 0x00, 0x90, 0x00, 0x00, 0x00, 0x00, c];
      case 0x440: return [0x00, (v.alavanca << 4) | v.marcha, 0x00, 0x00, 0x00, 0x00, 0x80 | (c << 3), 0x05];
      case 0x540: return [c << 4, 80, 0x00, 0x00, 0x00, 0x00, 0x00, (v.marcha << 4) | v.marcha];
      default: return [0, 0, 0, 0, 0, 0, 0, c];
    }
  }

  _rede() {
    if (this.redeCalada) return [];
    const rede = [[0x1a0, 4], [0x280, 8], [0x288, 4], [0x320, 2], [0x440, 4], [0x540, 2], [0x5a0, 1]];
    return this.semRedeCambio ? rede.filter(([id]) => id !== 0x440 && id !== 0x540) : rede;
  }

  _iniciarMonitor() {
    const rede = this._rede();
    const passa = (id) => this._passa(id);
    let linhas = 0;
    this.monitor = setInterval(() => {
      const saida = [];
      for (const [id, porTique] of rede) {
        if (!passa(id)) continue;
        for (let i = 0; i < porTique; i++) saida.push(this._linha(id.toString(16).toUpperCase().padStart(3, '0'), this._quadroRede(id)));
      }
      if (!saida.length) return;
      linhas += saida.length;
      if (linhas > 60) {
        this._pararMonitor();
        this._emitir(`${saida.join('\r')}\rBUFFER FULL\r\r>`, { tamanho: 64, atraso: 0 });
        return;
      }
      this._emitir(`${saida.join('\r')}\r`, { tamanho: 64, atraso: 0 });
    }, 40);
  }

  _pararMonitor() {
    clearInterval(this.monitor);
    this.monitor = null;
  }
}
