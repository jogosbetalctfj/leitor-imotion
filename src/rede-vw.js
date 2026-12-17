// Mensagens que o câmbio manda na rede CAN (padrão VW da plataforma PQ).
// Fonte das posições dos sinais: tabela pública opendbc (commaai/opendbc, vw_pq.dbc, licença MIT),
// mensagens Getriebe_1 (0x440) e Getriebe_2 (0x540).
// INFERÊNCIA: o I-Motion do Gol/Voyage usar este mesmo formato ainda precisa ser conferido
// no carro (mexendo a alavanca e vendo se a posição bate).

export const IDS_CAMBIO = { '440': 'Getriebe_1', '540': 'Getriebe_2', '548': 'Getriebe_4' };

// Lê `tamanho` bits a partir do bit `inicio` (ordem Intel, bit 0 = byte 0 bit 0).
export function bits(b, inicio, tamanho) {
  let v = 0;
  for (let i = 0; i < tamanho; i++) {
    const pos = inicio + i;
    const byte = b[pos >> 3];
    if (byte === undefined) return null;
    if ((byte >> (pos & 7)) & 1) v |= 1 << i;
  }
  return v;
}

const MARCHA = { 0: 'P ou desengatado', 1: '1ª', 2: '2ª', 3: '3ª', 4: '4ª', 5: '5ª', 6: '1ª (manual)', 7: 'ré', 8: '6ª', 14: 'indefinida', 15: 'falha' };
const ALAVANCA = { 8: 'P', 7: 'R', 6: 'N', 5: 'D', 9: 'U', 12: 'S', 10: 'manual (+/−)', 11: 'manual (+/−)', 14: 'manual (+/−)' };
const EMERGENCIA = {
  0: 'normal', 1: 'sem trocas de marcha', 2: 'mandar para neutro', 3: 'trocas limitadas (50%)', 4: 'modo de emergência 4',
  5: 'normal', 6: 'normal', 7: 'normal (marcha-alvo atingida)', 15: 'falha',
};

export function lerGetriebe1(b) {
  if (!b || b.length < 8) return null;
  const marcha = bits(b, 8, 4);
  const alavanca = bits(b, 12, 4);
  const emergencia = bits(b, 40, 4);
  return {
    marcha: MARCHA[marcha] ?? `código ${marcha}`,
    alavanca: ALAVANCA[alavanca] ?? `código ${alavanca}`,
    emergencia: EMERGENCIA[emergencia] ?? `código ${emergencia}`,
    emergenciaCodigo: emergencia,
    falhaGuardada: bits(b, 55, 1) === 1,
    pedeLuzOBD: bits(b, 47, 1) === 1,
    trocando: bits(b, 0, 1) === 1,
    contador: bits(b, 51, 4),
  };
}

export function lerGetriebe2(b) {
  if (!b || b.length < 8) return null;
  return {
    marchaNoPainel: bits(b, 56, 4),
    fahrstufe: bits(b, 60, 4),
    luzEmbreagem: bits(b, 55, 1) === 1,
    pedeAdaptacaoCreep: bits(b, 54, 1) === 1,
    marchaLentaAlvo: bits(b, 8, 8) * 10,
    contador: bits(b, 4, 4),
  };
}
