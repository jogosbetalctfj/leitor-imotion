// Que carro é, pelo chassi gravado na central. O celular lê, tira a marca e o ano-modelo e joga o número fora:
// ele não fica guardado, não aparece na tela e não vai em mensagem nenhuma.

// Os três primeiros caracteres dizem quem fabricou. Fora desta lista a marca fica AUSENTE, sem palpite.
// Fonte: listas de WMI da Wikipedia ("Vehicle identification number") e do Wikibooks, lidas em 22/12/2026.
export const FABRICANTES = {
  Audi: '93U 99A WAU WUA WA1 TRU',
  BMW: '98M WBA WBS WBX WBY',
  BYD: '92V LGX LC0',
  Chery: '98R 9UJ LVV',
  Chevrolet: '9BG 93C 8AG 3G1 3GN 3GC KL1',
  Citroën: '935 8BC 9V7 VF7 VR7',
  Dodge: '937 3D4',
  Fiat: '9BD 93W 8AP 9VC ZFA',
  Ford: '9BF 8AF 3FA 3FM 3FT 1FA 1FM 1FT 2FM MAJ WF0',
  Geely: 'LB3 L6T',
  GWM: '92Z LGW',
  Honda: '93H 8C3 3HG 3CZ 1HG 2HG JHM JHL',
  Hyundai: '9BH KMH KM8 KMF KMJ',
  'Hyundai, Chery ou Changan (CAOA)': '95P',
  Iveco: '93Z 8AT',
  JAC: 'LJ1',
  Jaguar: 'SAJ',
  'Jaguar ou Land Rover': '99J',
  Jeep: '1J4 1J8',
  'Jeep, Dodge, Chrysler, Fiat ou Ram': '1C3 1C4 1C6 3C3 3C4 3C6',
  'Jeep, Fiat ou Ram': '988',
  Kia: '9UW KNA KNC KND KNE',
  'Land Rover': 'SAL',
  Lexus: 'JTH',
  Lifan: '9UK LLV',
  'Mercedes-Benz': '9BM 8AC WDB WDC WDD WDF W1K W1N W1V',
  MG: 'LSJ',
  Mini: 'WMW WMZ',
  Mitsubishi: 'JMY JMB JA4 MMB',
  'Mitsubishi ou Suzuki': '93X',
  Nissan: '94D 8AN 3N1 3N6 3N8 JN1 JN8',
  Peugeot: '936 8AD 8AE 9V8 VF3 VR3',
  Renault: '93Y 8A1 VF1',
  SsangYong: 'KPT KPA',
  Subaru: 'JF1 JF2',
  Suzuki: 'JS2 JS3 JSA TSM',
  Toyota: '9BR 93R 8AJ JTD JTE JTM JTN',
  Troller: '94T',
  Volkswagen: '9BW 8AW 3VW 3VV WVW WVG WV1 WV2',
  Volvo: 'YV1 YV4',
};
const MARCAS = new Map(Object.entries(FABRICANTES).flatMap(([marca, codigos]) => codigos.split(' ').map((c) => [c, marca])));

// 17 caracteres, sem I, O e Q, com os quatro últimos em número. Central nova ou regravada pode trazer lixo no lugar.
const CHASSI = /^[A-HJ-NPR-Z\d]{13}\d{4}$/;
// O 10º é o ano-modelo, obrigatório no Brasil desde 1999 (Resoluções CONTRAN 24/1998 e 968/2022). A lista se repete a cada 30 anos,
// a partir de 1980: vale o ano mais novo que já pode existir, porque o OBD padrão só virou regra aqui em 2007.
const ANOS_MODELO = 'ABCDEFGHJKLMNPRSTVWXY123456789';

// → { marca, ano }, com null no que não deu para saber; null se não é um chassi.
export function marcaEAno(chassi, esteAno = new Date().getFullYear()) {
  if (!CHASSI.test(chassi)) return null;
  const marca = MARCAS.get(chassi.slice(0, 3)) ?? null;
  const i = ANOS_MODELO.indexOf(chassi[9]);
  const ano = i < 0 ? null : 1980 + i + 30 * Math.floor((esteAno + 1 - 1980 - i) / 30);
  return marca || ano ? { marca, ano } : null;
}

// O registro da conversa com o carro é guardado e pode ser mandado: a resposta ao pedido do chassi (0902) sai dele antes disso,
// inteira ou cortada. Resposta sem nenhum número ("NO DATA") não tem chassi e fica.
export const DESCARTADO = '(resposta descartada: do chassi só saem a marca e o ano)';
export function descartarChassi(log) {
  let pedido = false;
  for (const e of log) {
    if (e.dir === '>') pedido = e.texto === '0902';
    else if (pedido && e.dir === '<' && /\d/.test(e.texto)) e.texto = DESCARTADO;
  }
}
