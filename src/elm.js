// Conversa com o ELM327: um comando por vez, espera o sinal ">" e guarda tudo no log.
// Todo comando passa pela trava de somente-leitura ANTES de sair. E o texto certo pode virar outra coisa no caminho:
// aqui se cuida de que o pedido só saia com o adaptador pronto para ouvi-lo inteiro e no modo para o qual foi escrito.
import { exigirSomenteLeitura, modoDepoisDe, modoDoPedido, normalizar, perigosoSeCortado, redeDepoisDe, soNoCAN } from './somente-leitura.js';

export class TempoEsgotado extends Error {
  constructor(comando, ms) {
    super(`Sem resposta em ${ms} ms: ${comando}`);
    this.name = 'TempoEsgotado';
  }
}

// O pedido nem saiu: o adaptador não confirmou o modo de que ele precisa. Para quem pediu, é como não ter resposta.
export class ModoIncerto extends TempoEsgotado {
  constructor(comando) {
    super(comando, 0);
    this.name = 'ModoIncerto';
    this.message = `Não saiu, porque o adaptador não confirmou o modo ou a rede: ${comando}`;
  }
}

const SILENCIO = 200; // ms sem chegar nada: o adaptador terminou de falar
const O_NOME = /ELM|OBD|LINK|\bV\d/i; // o que ele responde ao ATI: "ELM327 v1.5" e parecidos
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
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
    this.semPronto = false; // houve um silêncio, e desde então ele não mostrou que está pronto para ouvir
    this.modo = null; // 'normal', 'cru' ou null (não se sabe): ver somente-leitura.js
    this.rede = null; // 'can', 'fio' ou null: idem
    this.recebidos = 0; // quantos pedaços de texto já chegaram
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
      this.semPronto = true; // o começo do texto pode ter chegado
      this._registrar('!', `falha ao enviar: ${e.message}`);
      throw e;
    }
  }

  _chegou(txt) {
    this.recebidos++;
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
    const tarefa = this.fila.then(() => this._agora(cmd, timeout, ctx));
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
    const tarefa = this.fila.then(() => this._escutarAgora(cmd, ms, ctx));
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }

  // O que chegou sem ninguém perguntar sai da frente, mas não sem ser lido: o adaptador que reiniciou diz o nome.
  _esvaziar() {
    this._aprender('', this.buffer);
    this.buffer = '';
  }

  // Como o adaptador ficou depois do que disse, ou do que calou
  _aprender(cmd, texto) {
    this.modo = modoDepoisDe(this.modo, cmd, texto);
    this.rede = redeDepoisDe(this.rede, cmd, texto);
  }

  // O que precisa estar certo antes de um comando sair.
  async _preparar(cmd, ctx) {
    if (this.sujo) {
      // depois de um tempo esgotado, deixa o adaptador terminar e descarta o resto
      await esperar(500);
      this.sujo = false;
    }
    this._esvaziar();
    if (this.semPronto && perigosoSeCortado(cmd)) await this._ouvirPronto(cmd);
    if (/^[AS]T/.test(normalizar(cmd))) return;
    const modo = modoDoPedido(ctx);
    // Sem a certeza, pergunta mais uma vez. Só não entra no modo cru por conta própria: quem monta quadro à mão é que o
    // liga, e se o adaptador continua no normal é porque não conhece o outro.
    if (this.modo !== modo && !(modo === 'cru' && this.modo === 'normal')) await this._trocar(modo === 'cru' ? 'ATCAF0' : 'ATCAF1', 3000);
    if (soNoCAN(ctx) && !this.rede) await this._trocar('ATDPN', 3000);
    if (this.modo === modo && (!soNoCAN(ctx) || this.rede === 'can')) return;
    const e = new ModoIncerto(cmd);
    this._registrar('x', e.message);
    throw e;
  }

  // Depois de um silêncio, o adaptador pode ainda estar às voltas com o pedido anterior. O que chega nessa hora o
  // interrompe e perde as primeiras letras, e "0104" sem as duas primeiras é "04", que apaga as falhas. O manual do
  // ELM327 manda esperar o ">" antes do próximo comando. Quem vai na frente é o ATI: cortado em qualquer ponto, não
  // quer dizer nada para o carro. O pedido só sai depois que ele diz o nome, inteiro, e se cala: um ">" sozinho pode
  // ser do pedido velho, e um Enter que chega sem o resto manda repetir esse pedido.
  async _ouvirPronto(cmd) {
    for (let vez = 0; vez < 3; vez++) {
      const disse = await this._trocar('ATI', 3000);
      let antes = null;
      for (let i = 0; i < 15 && this.recebidos !== antes; i++) {
        antes = this.recebidos;
        await esperar(SILENCIO);
      }
      if (this.recebidos === antes && O_NOME.test(disse + this.buffer) && !/[^>\s\0][\s\0]*$/.test(this.buffer)) {
        this.semPronto = false;
        return;
      }
    }
    throw new TempoEsgotado(cmd, 3 * SILENCIO);
  }

  async _escutarAgora(cmd, ms, ctx) {
    await this._preparar(cmd, ctx);
    this._esvaziar();
    this._registrar('>', `${cmd} (escuta por ${ms} ms)`);
    await this._escrever(cmd + '\r');
    await esperar(ms);
    let bruto;
    const i = this.buffer.indexOf('>');
    if (i >= 0) {
      bruto = this.buffer.slice(0, i);
      this.buffer = this.buffer.slice(i + 1);
    } else {
      const resposta = new Promise((resolver, rejeitar) => {
        const timer = setTimeout(() => {
          this.pendente = null;
          this.sujo = this.semPronto = true;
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
    this._aprender(cmd, texto);
    const linhas = texto.split('\n').filter(Boolean);
    // resposta curta (ex.: "OK" de um clone que finge o ATMA) vai inteira para o log
    const resumo = linhas.length <= 2 && texto.length <= 40 ? `"${linhas.join(' | ')}"` : `${linhas.length} linhas; texto completo nos dados .json`;
    this._registrar('<', `(escuta: ${resumo || 'nada'})`);
    return texto;
  }

  async _agora(cmd, timeout, ctx = 'obd') {
    await this._preparar(cmd, ctx);
    return this._trocar(cmd, timeout);
  }

  async _trocar(cmd, timeout) {
    this._esvaziar();
    const resposta = new Promise((resolver, rejeitar) => {
      const timer = setTimeout(() => {
        this.pendente = null;
        this.sujo = this.semPronto = true;
        rejeitar(new TempoEsgotado(cmd, timeout));
      }, timeout);
      this.pendente = { resolver, timer };
    });
    this._registrar('>', cmd);
    let texto = null;
    try {
      await this._escrever(cmd + '\r');
      try {
        texto = limparEco(await resposta, cmd);
      } catch (e) {
        this._registrar('!', e.message);
        throw e;
      }
      this._registrar('<', texto);
      if (/STOPPED/i.test(texto)) this.semPronto = true; // interrompeu alguma coisa: o comando pode ter chegado sem o começo
      return texto;
    } finally {
      this._aprender(cmd, texto);
    }
  }
}
