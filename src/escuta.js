// Escutar a rede CAN sem transmitir nada (ATMA): quem está falando e o que o câmbio diz.
import { analisar, hexBytes } from './protocolo.js';
import { TempoEsgotado } from './elm.js';
import { IDS_CAMBIO, lerGetriebe1, lerGetriebe2 } from './rede-vw.js';

async function tentar(elm, cmd) {
  try {
    return await elm.enviar(cmd);
  } catch (e) {
    if (e instanceof TempoEsgotado) return '';
    throw e;
  }
}

async function ouvir(elm, ms) {
  try {
    return await elm.escutar(ms);
  } catch (e) {
    if (e instanceof TempoEsgotado) return '';
    throw e;
  }
}

function registrar(mapa, quadros, t) {
  for (const q of quadros) {
    if (!q.id || !q.bytes.length) continue;
    let r = mapa.get(q.id);
    if (!r) mapa.set(q.id, (r = { id: q.id, n: 0, valores: [], ultimo: null, bytes: null }));
    r.n++;
    r.bytes = q.bytes;
    const v = hexBytes(q.bytes);
    if (v !== r.ultimo) {
      r.ultimo = v;
      r.valores.push({ t, v });
      if (r.valores.length > 60) r.valores.shift();
    }
  }
}

export function estadoCambio(mapa) {
  const g1 = mapa.get('440')?.bytes;
  const g2 = mapa.get('540')?.bytes;
  if (!g1 && !g2) return null;
  return {
    getriebe1: g1 ? { bruto: hexBytes(g1), ...lerGetriebe1(g1) } : null,
    getriebe2: g2 ? { bruto: hexBytes(g2), ...lerGetriebe2(g2) } : null,
  };
}

// Descoberta: uma faixa de IDs por vez (000–0FF ... 700–7FF), para não lotar o adaptador.
export async function escutarRede(elm, { ms = 600 } = {}) {
  const r = { ids: [], quadros: 0, bufferCheio: false, cambio: null, amostra: [] };
  await tentar(elm, 'ATCAF0');
  await tentar(elm, 'ATCSM1');
  const mapa = new Map();
  for (let faixa = 0; faixa < 8; faixa++) {
    await tentar(elm, 'ATCM700');
    await tentar(elm, `ATCF${faixa}00`);
    const texto = await ouvir(elm, ms);
    const a = analisar(texto, '6');
    r.quadros += a.quadros.filter((q) => q.id).length;
    if (a.erros.some((e) => e.linha.includes('BUFFER FULL'))) r.bufferCheio = true;
    registrar(mapa, a.quadros, faixa);
    r.amostra.push(...texto.split('\n').filter(Boolean).slice(0, 25));
  }
  // volta os filtros ao automático (ATCRA sem endereço zera o filtro; ATAR religa o automático)
  await tentar(elm, 'ATCRA');
  await tentar(elm, 'ATAR');
  await tentar(elm, 'ATCAF1');
  r.ids = [...mapa.values()]
    .sort((x, y) => parseInt(x.id, 16) - parseInt(y.id, 16))
    .map((x) => ({ id: x.id, n: x.n, ultimo: x.ultimo, mudou: x.valores.length > 1, cambio: IDS_CAMBIO[x.id] ?? null }));
  r.cambio = estadoCambio(mapa);
  return r;
}

const chave = (e) => [e.getriebe1?.alavanca, e.getriebe1?.marcha, e.getriebe1?.emergencia, e.getriebe1?.falhaGuardada, e.getriebe2?.luzEmbreagem].join('|');

// Câmbio ao vivo pela rede: escuta só 0x440 e 0x540, um de cada vez (ATCRA filtra o ID).
// Guarda cada mudança (alavanca, marcha, emergência, falha) com o tempo.
export function criarAoVivoCambio(elm, { aoEstado = () => {}, ms = 350 } = {}) {
  let ligado = false;
  const mudancas = [];
  const t0 = Date.now();
  let voltasSemNada = 0;
  return {
    mudancas,
    get ligado() {
      return ligado;
    },
    async iniciar() {
      ligado = true;
      const mapa = new Map();
      await tentar(elm, 'ATCAF0');
      await tentar(elm, 'ATCSM1');
      try {
        while (ligado) {
          for (const id of ['440', '540']) {
            if (!ligado) break;
            await tentar(elm, `ATCRA${id}`);
            const a = analisar(await ouvir(elm, ms), '6');
            registrar(mapa, a.quadros.filter((q) => q.id === id), 0);
          }
          const e = estadoCambio(mapa);
          voltasSemNada = e ? 0 : voltasSemNada + 1;
          if (e) {
            const s = Math.round((Date.now() - t0) / 100) / 10;
            if (!mudancas.length || chave(mudancas[mudancas.length - 1].estado) !== chave(e)) mudancas.push({ s, estado: e });
          }
          aoEstado(e, voltasSemNada);
        }
      } finally {
        await tentar(elm, 'ATCRA');
        await tentar(elm, 'ATAR');
        await tentar(elm, 'ATCAF1');
      }
    },
    parar() {
      ligado = false;
    },
  };
}
