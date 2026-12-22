// Ligação com o adaptador que lembra a escolha: depois da primeira vez, "Ler" abre direto, sem a lista.
import { TransporteSerial } from '../src/transporte.js';

let ultima = null; // adaptador escolhido nesta visita

export class TransporteLembrado extends TransporteSerial {
  constructor({ pausa = 1500 } = {}) {
    super();
    this.pausa = pausa;
  }

  // escolher: mostra a lista mesmo que já exista um adaptador lembrado
  async abrir({ escolher = false, mostrarTodos = false } = {}) {
    const lembrados = escolher || mostrarTodos ? [] : ultima ? [ultima] : ((await navigator.serial.getPorts?.()) ?? []);
    if (lembrados.length === 1) [this.porta] = lembrados; // nenhum, ou mais de um: a pessoa escolhe
    try {
      if (this.porta) await this._abrirPorta();
      else await super.abrir({ mostrarTodos });
    } catch (e) {
      if (!this.porta) throw e; // a lista foi fechada sem escolher
      // o Bluetooth costuma recusar a primeira tentativa: espera um pouco e tenta mais uma vez
      await new Promise((r) => setTimeout(r, this.pausa));
      await this._abrirPorta();
    } finally {
      ultima = this.porta ?? ultima;
    }
  }

  async _abrirPorta() {
    await this.porta.open({ baudRate: 38400 });
    this.escritor = this.porta.writable.getWriter();
    this._ler();
  }
}

// O que deu errado ao abrir, em uma palavra que a tela e a contagem entendem.
export function motivoDaAbertura(e) {
  if (e?.name === 'NotFoundError') return 'cancelou';
  if (e?.name === 'SecurityError') return 'toque'; // o navegador só mostra a lista logo depois de um toque
  return 'nao-pareou';
}
