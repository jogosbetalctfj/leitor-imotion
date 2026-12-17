// Ligação com o ELM327 Bluetooth pelo Chrome (Web Serial por Bluetooth, Android).
// O adaptador precisa estar pareado nas configurações de Bluetooth do celular.

export const SPP = '00001101-0000-1000-8000-00805f9b34fb'; // perfil de porta serial

export const temSerial = () => typeof navigator !== 'undefined' && 'serial' in navigator;

export class TransporteSerial {
  constructor() {
    this.nome = 'ELM327 Bluetooth';
    this.demo = false;
    this.porta = null;
    this.leitor = null;
    this.escritor = null;
    this.fechando = false;
    this.ouvinte = () => {};
  }

  aoReceber(fn) {
    this.ouvinte = fn;
  }

  async abrir({ mostrarTodos = false } = {}) {
    const opcoes = { allowedBluetoothServiceClassIds: [SPP] };
    if (!mostrarTodos) opcoes.filters = [{ bluetoothServiceClassId: SPP }];
    this.porta = await navigator.serial.requestPort(opcoes);
    await this.porta.open({ baudRate: 38400 });
    this.escritor = this.porta.writable.getWriter();
    this._ler();
  }

  async _ler() {
    const dec = new TextDecoder();
    while (this.porta?.readable && !this.fechando) {
      this.leitor = this.porta.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.leitor.read();
          if (done) break;
          if (value) this.ouvinte(dec.decode(value, { stream: true }));
        }
      } catch {
        // erro de leitura: tenta de novo enquanto a porta existir
      } finally {
        this.leitor.releaseLock();
      }
    }
  }

  async escrever(texto) {
    await this.escritor.write(new TextEncoder().encode(texto));
  }

  async fechar() {
    this.fechando = true;
    try { await this.leitor?.cancel(); } catch { /* já fechado */ }
    try { this.escritor?.releaseLock(); } catch { /* já liberado */ }
    try { await this.porta?.close(); } catch { /* já fechada */ }
    this.porta = null;
  }
}
