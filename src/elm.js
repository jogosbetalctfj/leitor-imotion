// Conversa com o ELM327: um comando por vez, espera o sinal ">" e guarda tudo no log.
// Todo comando passa pela trava de somente-leitura ANTES de sair.
import { exigirSomenteLeitura } from './somente-leitura.js';

export class TempoEsgotado extends Error {
  constructor(comando, ms) {
    super(`Sem resposta em ${ms} ms: ${comando}`);
    this.name = 'TempoEsgotado';
  }
}

const norm = (s) => s.toUpperCase().replace(/\s+/g, '');

export function limparEco(bruto, cmd) {
  const linhas = bruto.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
  if (linhas.length && norm(linhas[0]) === norm(cmd)) linhas.shift();
  return linhas.join('\n');
}

export class ELM {
  constructor(transporte, { aoLog } = {}) {
    this.t = transporte;
    this.buffer = '';
    this.pendente = null;
    this.sujo = false;
    this.fila = Promise.resolve();
    this.log = [];
    this.aoLog = aoLog;
    this.inicio = Date.now();
    transporte.aoReceber((txt) => this._chegou(txt));
  }

  _registrar(dir, texto) {
    const e = { ms: Date.now() - this.inicio, dir, texto };
    this.log.push(e);
    this.aoLog?.(e);
  }

  // Escreve no adaptador. Se a escrita falhar (ex.: o Bluetooth caiu), desarma a espera
  // já criada: sem isso, o relógio dela dispara depois como erro solto e, se outro
  // comando já estiver esperando, apaga a espera dele e o faz esgotar o tempo à toa.
  async _escrever(texto) {
    try {
      await this.t.escrever(texto);
    } catch (e) {
      if (this.pendente) {
        clearTimeout(this.pendente.timer);
        this.pendente = null;
      }
      this._registrar('!', `falha ao enviar: ${e.message}`);
      throw e;
    }
  }

  _chegou(txt) {
    this.buffer += txt;
    const i = this.buffer.indexOf('>');
    if (i < 0 || !this.pendente) return;
    const bruto = this.buffer.slice(0, i);
    this.buffer = this.buffer.slice(i + 1);
    const p = this.pendente;
    this.pendente = null;
    clearTimeout(p.timer);
    p.resolver(bruto);
  }

  // ctx: 'obd' | 'uds' | 'tp20-abrir' | 'tp20' (ver somente-leitura.js)
  enviar(cmd, { ctx = 'obd', timeout = 4000 } = {}) {
    try {
      exigirSomenteLeitura(cmd, ctx);
    } catch (e) {
      this._registrar('x', `${cmd}  → BLOQUEADO (${e.motivo ?? e.message})`);
      return Promise.reject(e);
    }
    const tarefa = this.fila.then(() => this._agora(cmd, timeout));
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }

  // Escuta a rede por `ms` (ATMA): o adaptador só ouve, não transmite.
  // Para parar, manda um espaço: interrompe a escuta e, se ela já tiver parado
  // sozinha (BUFFER FULL), é ignorado. Nunca manda um Enter sozinho, que repete o comando.
  escutar(ms = 700) {
    return this.escutarApos('ATMA', { ctx: 'obd', ms });
  }

  // Manda um comando e fica ouvindo o que chegar por `ms`, como na escuta.
  // Serve para a escuta "de carona": um pedido OBD de leitura com o filtro num ID do câmbio.
  escutarApos(cmd, { ctx = 'obd', ms = 700 } = {}) {
    try {
      exigirSomenteLeitura(cmd, ctx);
    } catch (e) {
      this._registrar('x', `${cmd}  → BLOQUEADO (${e.motivo ?? e.message})`);
      return Promise.reject(e);
    }
    const tarefa = this.fila.then(() => this._escutarAgora(cmd, ms));
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }

  async _escutarAgora(cmd, ms) {
    if (this.sujo) {
      await new Promise((r) => setTimeout(r, 500));
      this.sujo = false;
    }
    this.buffer = '';
    this._registrar('>', `${cmd} (escuta por ${ms} ms)`);
    await this._escrever(cmd + '\r');
    await new Promise((r) => setTimeout(r, ms));
    let bruto;
    const i = this.buffer.indexOf('>');
    if (i >= 0) {
      bruto = this.buffer.slice(0, i);
      this.buffer = this.buffer.slice(i + 1);
    } else {
      const resposta = new Promise((resolver, rejeitar) => {
        const timer = setTimeout(() => {
          this.pendente = null;
          this.sujo = true;
          rejeitar(new TempoEsgotado(cmd, 3000));
        }, 3000);
        this.pendente = { resolver, timer };
      });
      await this._escrever(' ');
      try {
        bruto = await resposta;
      } catch (e) {
        this._registrar('!', e.message);
        throw e;
      }
    }
    const texto = limparEco(bruto, cmd);
    const linhas = texto.split('\n').filter(Boolean);
    // resposta curta (ex.: "OK" de um clone que finge o ATMA) vai inteira para o log
    const resumo = linhas.length <= 2 && texto.length <= 40 ? `"${linhas.join(' | ')}"` : `${linhas.length} linhas; texto completo nos dados .json`;
    this._registrar('<', `(escuta: ${resumo || 'nada'})`);
    return texto;
  }

  async _agora(cmd, timeout) {
    if (this.sujo) {
      // depois de um tempo esgotado, deixa o adaptador terminar e descarta o resto
      await new Promise((r) => setTimeout(r, 500));
      this.sujo = false;
    }
    this.buffer = '';
    const resposta = new Promise((resolver, rejeitar) => {
      const timer = setTimeout(() => {
        this.pendente = null;
        this.sujo = true;
        rejeitar(new TempoEsgotado(cmd, timeout));
      }, timeout);
      this.pendente = { resolver, timer };
    });
    this._registrar('>', cmd);
    await this._escrever(cmd + '\r');
    try {
      const texto = limparEco(await resposta, cmd);
      this._registrar('<', texto);
      return texto;
    } catch (e) {
      this._registrar('!', e.message);
      throw e;
    }
  }
}
