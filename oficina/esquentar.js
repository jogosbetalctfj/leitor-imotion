// Espera o motor esquentar e diz a hora de ler: com ele frio, o ajuste de combustível ainda não serve para julgar a mistura.
// A cada 5 s pergunta a rotação, a temperatura da água e a malha. Só leitura.
import { ligarCarro } from '../src/leitura.js';
import { acordarAdaptador, pedirComVigia } from './leitura-oficina.js';
import { lerSensor } from './sensores.js';

export const QUENTE = 80; // °C: com folga sobre os 71 da norma (ver notaDoMotorFrio)
const SEGUIDAS = 3; // medidas no ponto antes de ler: uma só pode ser engano
const SEM_FECHAR = 2 * 60; // s de motor quente sem a central usar a sonda: lê assim mesmo, e a leitura mostra a malha
const SEM_SUBIR = 6 * 60; // s com menos de 2 °C de subida: este motor não passa disso
const LIMITE = 30 * 60; // s: lê do jeito que estiver, para não prender o celular

// medidas: { s, ligado, agua, fechada }, da mais velha para a mais nova.
const desdeQueLigou = (medidas) => medidas.slice(medidas.findLastIndex((x) => !x.ligado) + 1);
const ultimos = (m, s) => m.filter((x) => m.at(-1).s - x.s <= s);
const subida = (m) => {
  const com = m.filter((x) => x.agua !== undefined);
  return com.length ? com.at(-1).agua - com[0].agua : 0;
};

// O motivo para ler agora, ou null para continuar esperando. Motor desligado no meio: a conta recomeça.
export function horaDeLer(medidas) {
  if (medidas.at(-1)?.s >= LIMITE) return 'limite';
  const m = desdeQueLigou(medidas);
  const passou = (s) => m.length > 0 && m.at(-1).s - m[0].s >= s;
  const noPonto = (x) => x.fechada && (x.agua === undefined || x.agua >= QUENTE); // carro que não informa a temperatura: vale a malha
  if (m.length >= SEGUIDAS && m.slice(-SEGUIDAS).every(noPonto)) return 'quente';
  if (passou(SEM_FECHAR) && ultimos(m, SEM_FECHAR).every((x) => x.agua >= QUENTE)) return 'malha aberta';
  if (passou(SEM_SUBIR) && subida(ultimos(m, SEM_SUBIR)) < 2) return 'parou de subir';
  return null;
}

// Minutos que faltam, se continuar subindo como nos últimos 6. null enquanto subiu pouco para fazer a conta.
export function faltam(medidas) {
  const m = ultimos(desdeQueLigou(medidas), SEM_SUBIR);
  const agua = m.at(-1)?.agua;
  if (!(agua < QUENTE) || subida(m) < 4) return null;
  return Math.ceil(((QUENTE - agua) * (m.at(-1).s - m[0].s)) / subida(m) / 60);
}

const dormir = (ms, sinal) => new Promise((pronto) => {
  const t = setTimeout(pronto, ms);
  sinal?.addEventListener('abort', () => {
    clearTimeout(t);
    pronto();
  }, { once: true });
});

// Os três pedidos valem para o mesmo módulo, o que informa a rotação: o câmbio também tem temperatura, e não é a que interessa.
// null: ninguém informou a rotação.
async function medir(pedir) {
  const dados = (resp, id, pid) => resp.porId.get(id)?.find((m) => m[0] === 0x41 && m[1] === pid && !m.incompleta)?.slice(2);
  const rot = await pedir('010C');
  const motor = [...rot.porId.keys()].sort().find((id) => dados(rot, id, 0x0c)?.length === 2);
  if (motor === undefined) return null;
  const rpm = lerSensor(0x0c, dados(rot, motor, 0x0c)).valor;
  const agua = dados(await pedir('0105'), motor, 0x05);
  const malha = dados(await pedir('0103'), motor, 0x03)?.[0];
  return { ligado: rpm > 400, agua: agua && lerSensor(0x05, agua)?.valor, fechada: malha === 2 || malha === 16 };
}

// sinal: AbortSignal. O motivo do aborto ('a pedido' ou 'parar') vira o motivo do fim.
// Devolve { motivo, de, ate, min } ou, se nem ligou com o carro, { etapa, motivo } como na leitura.
export async function esperarEsquentar(elm, { aoMedir, sinal, intervalo = 5000, relogio = () => Date.now(), pausa = dormir } = {}) {
  if (!(await acordarAdaptador(elm))) return { etapa: 'adaptador-mudo', motivo: 'o adaptador não respondeu' };
  const carro = await ligarCarro(elm);
  if (!carro.ok) return { etapa: 'carro-mudo', motivo: carro.motivo };
  const pedir = pedirComVigia(elm, carro.numero);
  const inicio = relogio();
  const medidas = [];
  for (;;) {
    const medida = await medir(pedir);
    if (!medida) await ligarCarro(elm); // a ignição foi desligada, ou o carro esqueceu a conversa ao dar a partida: chama de novo
    medidas.push({ s: (relogio() - inicio) / 1000, ligado: false, ...medida });
    elm.log.length = 0; // meia hora de perguntas não vai para os dados brutos: a leitura começa o registro do zero
    if (!sinal?.aborted) aoMedir?.(medidas);
    const motivo = sinal?.aborted ? sinal.reason : horaDeLer(medidas);
    if (motivo) {
      const com = medidas.filter((m) => m.agua !== undefined);
      return { motivo, de: com[0]?.agua ?? null, ate: com.at(-1)?.agua ?? null, min: Math.round(medidas.at(-1).s / 60) };
    }
    await pausa(intervalo, sinal);
  }
}
