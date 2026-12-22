// VW TP2.0 sobre CAN, pelo ELM327 em modo cru (ATCAF0).
// Abre um canal com o módulo do câmbio (endereço 02) e faz só pedidos de LEITURA (KWP2000).
// Limitação conhecida: o ELM327 confirma (ACK) os pacotes devagar; o módulo pode repetir
// pacotes ou fechar o canal. É uma sonda: tudo fica no log para análise.
import { analisar, ascii, hex2, hexBytes, lerBlocoKWP, lerDTCsKWP, lerRecusa } from './protocolo.js';
import { TempoEsgotado } from './elm.js';

const hex3 = (n) => n.toString(16).toUpperCase().padStart(3, '0');

// Junta os pacotes que o módulo manda em mensagens KWP completas.
export class MontadorTP20 {
  constructor(rx) {
    this.rx = rx;
    this.esperado = 0;
    this.montando = null;
    this.prontas = [];
    this.repetidos = 0;
    this.desligou = false;
  }

  // Processa a resposta de um comando. Devolve o número do ACK a mandar, ou null.
  processar(texto) {
    let ack = null;
    for (const q of analisar(texto, '6').quadros) {
      if (q.id === null || parseInt(q.id, 16) !== this.rx || !q.bytes.length) continue;
      const b = q.bytes;
      const op = b[0] >> 4;
      if (b[0] === 0xa8) {
        this.desligou = true;
        continue;
      }
      if (op > 0x3) continue; // ACK do módulo (B/9) e parâmetros (A1)
      const seq = b[0] & 0x0f;
      if (op === 0x0 || op === 0x1) ack = (seq + 1) & 0x0f;
      if (seq !== this.esperado) {
        this.repetidos++; // repetição ou pacote fora de ordem
        continue;
      }
      this.esperado = (seq + 1) & 0x0f;
      let dados = b.slice(1);
      if (!this.montando) {
        this.montando = { total: ((dados[0] & 0x7f) << 8) | dados[1], dados: [] };
        dados = dados.slice(2);
      }
      this.montando.dados.push(...dados);
      if (op === 0x1 || op === 0x3) {
        this.prontas.push(this.montando.dados.slice(0, this.montando.total));
        this.montando = null;
      }
    }
    return ack;
  }
}

export class CanalTP20 {
  constructor(elm, modulo = 0x02) {
    this.elm = elm;
    this.modulo = modulo;
    this.seq = 0;
    this.m = null;
  }

  async _mandar(cmd, ctx = 'tp20') {
    try {
      return await this.elm.enviar(cmd, { ctx, timeout: 3000 });
    } catch (e) {
      if (e instanceof TempoEsgotado) return '';
      throw e;
    }
  }

  async abrir() {
    const resp = hex3(0x200 + this.modulo);
    for (const c of ['ATCAF0', 'ATR1', 'ATST19', 'ATSH200', `ATCRA${resp}`]) {
      const r = await this._mandar(c, 'obd');
      if (r.includes('?')) return { ok: false, motivo: `o adaptador não aceitou ${c} (clone limitado)` };
    }
    const texto = await this._mandar(hexBytes([this.modulo, 0xc0, 0x00, 0x10, 0x00, 0x03, 0x01]), 'tp20-abrir');
    const q = analisar(texto, '6').quadros.find((x) => x.id === resp && x.bytes[1] >= 0xd0 && x.bytes[1] <= 0xd8);
    if (!q) return { ok: false, motivo: `o ${this.modulo === 0x01 ? 'motor' : 'câmbio'} não respondeu ao pedido de canal` };
    const b = q.bytes;
    if (b[1] !== 0xd0) return { ok: false, motivo: `o câmbio recusou o canal (${hex2(b[1])})` };
    const rx = b[2] | ((b[3] & 0x07) << 8);
    const tx = b[4] | ((b[5] & 0x07) << 8);
    if (!rx || !tx) return { ok: false, motivo: 'resposta de canal sem endereços válidos' };
    this.m = new MontadorTP20(rx);
    await this._mandar('ATSH' + hex3(tx), 'obd');
    await this._mandar('ATCRA' + hex3(rx), 'obd');
    const p = await this._mandar('A0 0F 8A FF 32 FF');
    const ok = analisar(p, '6').quadros.some((x) => x.bytes[0] === 0xa1);
    return { ok, rx: hex3(rx), tx: hex3(tx), motivo: ok ? null : 'o câmbio não confirmou os parâmetros do canal' };
  }

  // Um pedido KWP (até 5 bytes) e a resposta completa, ou null.
  async pedir(kwp) {
    this.m.prontas = [];
    const pacote = [0x10 | this.seq, 0x00, kwp.length, ...kwp];
    this.seq = (this.seq + 1) & 0x0f;
    let texto = await this._mandar(hexBytes(pacote));
    const ehFinal = (r) => r[0] === kwp[0] + 0x40 || (r[0] === 0x7f && r[1] === kwp[0] && r[2] !== 0x78);
    for (let volta = 0; volta < 10; volta++) {
      const ack = this.m.processar(texto);
      if (this.m.desligou) throw new Error('o câmbio fechou o canal');
      const final = this.m.prontas.find(ehFinal);
      if (ack !== null) {
        texto = await this._mandar('B' + ack.toString(16).toUpperCase());
        if (final) return final;
        continue;
      }
      if (final) return final;
      texto = await this._mandar('A3'); // sinal de vida: escuta o que estiver pendente
    }
    return null;
  }

  async fechar() {
    await this._mandar('A8');
  }

  // Devolve o adaptador ao modo normal (CAN com ISO-TP, filtro automático, tempo padrão).
  async restaurar() {
    for (const c of ['ATCAF1', 'ATCRA', 'ATAR', 'ATST32', 'ATSH7DF']) await this._mandar(c, 'obd');
  }
}

// Sonda: canal, sessão padrão, identificação e, se `completo`, falhas e blocos de medição.
// Câmbio = módulo 02. Motor = 01 (só identificação, para conferir o protocolo do carro).
export async function sondarTP20(elm, { modulo = 0x02, blocos = 25, completo = true } = {}) {
  const r = { modulo: hex2(modulo), abriu: false, canal: null, sessao: null, identificacao: null, falhas: null, blocos: [], recusas: [], erro: null, repetidos: 0 };
  const c = new CanalTP20(elm, modulo);
  let etapa = 'abrir canal';
  try {
    r.canal = await c.abrir();
    if (!r.canal.ok) {
      r.erro = r.canal.motivo;
      return r;
    }
    r.abriu = true;
    etapa = 'sessão padrão (10 89)';
    const s = await c.pedir([0x10, 0x89]);
    r.sessao = s ? hexBytes(s) : 'sem resposta';
    etapa = 'identificação (1A 9B)';
    const id = await c.pedir([0x1a, 0x9b]);
    if (id?.[0] === 0x5a) r.identificacao = { texto: ascii(id.slice(2)), bruto: hexBytes(id) };
    else r.recusas.push({ pedido: '1A 9B', resposta: id ? hexBytes(id) : 'sem resposta', recusa: lerRecusa(id) });
    if (!completo) return r;
    etapa = 'falhas (18 02 FF 00)';
    const f = await c.pedir([0x18, 0x02, 0xff, 0x00]);
    if (f?.[0] === 0x58) r.falhas = { quantidade: f[1], lista: lerDTCsKWP(f), bruto: hexBytes(f) };
    else r.recusas.push({ pedido: '18 02 FF 00', resposta: f ? hexBytes(f) : 'sem resposta', recusa: lerRecusa(f) });
    etapa = 'blocos de medição (21 xx)';
    let seguidas = 0;
    for (let n = 1; n <= blocos && seguidas < 3; n++) {
      const m = await c.pedir([0x21, n]);
      const bl = lerBlocoKWP(m);
      if (bl) {
        r.blocos.push({ ...bl, bruto: hexBytes(m) });
        seguidas = 0;
      } else {
        seguidas++;
        r.recusas.push({ pedido: `21 ${hex2(n)}`, resposta: m ? hexBytes(m) : 'sem resposta', recusa: lerRecusa(m) });
      }
    }
  } catch (e) {
    r.erro = `${etapa}: ${e.message}`;
  } finally {
    if (c.m) {
      r.repetidos = c.m.repetidos;
      try {
        await c.fechar();
      } catch {
        /* canal já caiu */
      }
    }
    try {
      await c.restaurar();
    } catch {
      /* adaptador caiu: o passo final (ATZ) arruma */
    }
  }
  return r;
}
