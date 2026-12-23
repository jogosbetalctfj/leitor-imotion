// Que modelo é, pelo começo do chassi. As posições 4 a 8 são o código que a fábrica dá ao modelo: valem para milhares de carros
// iguais e não identificam nenhum. O número de série (as últimas) não entra aqui.
//
// Fonte: não há tabela oficial aberta. Cada regra saiu de carros de editais públicos de 2021 a 2026 (Detran-BA, Detran-RO, Detran-PR,
// Polícia Federal, PRF e prefeituras), em que o edital mostra o chassi e o modelo lado a lado. O teste confere uma amostra de cada.
// Por isso o nome sai como "modelo provável": fora das regras, o modelo fica AUSENTE, sem palpite.

// [começo do chassi (expressão), modelo]. A primeira que servir vale: as mais específicas vêm antes.
const REGRAS = [
  // Volkswagen: 4º caractere = carroceria; 7º e 8º = família.
  [/^9BWA..5U/, 'Gol'], [/^9BWD..5U/, 'Voyage'], [/^9BW[JKL]..5U/, 'Saveiro'],
  [/^9BW[AC]..5W/, 'Gol (geração 4)'], [/^9BWC..5[XY]/, 'Gol (geração 3)'], [/^9BWE..5X/, 'Saveiro (geração 3)'],
  [/^9BWA..5Z/, 'Fox ou CrossFox'], [/^9BW..412/, 'up!'], [/^9BWD..BZ/, 'Virtus'], [/^9BWC..CH/, 'Nivus'], [/^9BWH..9N/, 'Polo (até 2014)'], [/^9BWM..7X/, 'Kombi'],
  [/^9BWZZZ23/, 'Kombi'], [/^9BWZZZ37/, 'Gol (geração 2)'], [/^9BWZZZ55/, 'Logus'], [/^8AWZZZ6K/, 'Polo Classic'],
  [/^WVW...(1H|AU)|^9BWA..1J/, 'Golf'], [/^3VW...(9M|16)/, 'Bora ou Jetta'],
  // Fiat e Jeep: 4º a 6º = tipo do carro.
  [/^9BD110/, 'Linea'], [/^9BD118/, 'Punto'], [/^9BD135/, 'Idea'], [/^9BD146/, 'Uno ou Fiorino'], [/^9BD158/, 'Uno Mille'], [/^9BD171/, 'Palio'], [/^9BD172/, 'Siena'],
  [/^9BD173/, 'Palio Weekend'], [/^9BD178/, 'Palio, Siena, Weekend ou Strada (primeira geração)'], [/^9BD185/, 'Marea'], [/^9BD192/, 'Stilo'],
  [/^9BD195/, 'Uno'], [/^9BD196/, 'Palio (2012 em diante)'], [/^9BD198/, 'Bravo'], [/^9BD255/, 'Fiorino'], [/^9BD265/, 'Fiorino'],
  [/^9BD[25]78/, 'Strada'], [/^9BD281/, 'Strada (2020 em diante)'], [/^9BD341/, 'Mobi'], [/^8AP359/, 'Cronos'], [/^988226/, 'Toro'],
  // Chevrolet: 4º = linha; 6º e 7º = carroceria (08 duas portas, 48 e 68 quatro portas, 19 e 69 sedã, 75 minivan).
  [/^9BGK.48/, 'Onix'], [/^9BGK.69/, 'Prisma'], [/^9BGJ.69[^Y]/, 'Cobalt'], [/^9BGJ.75/, 'Spin'], [/^9BGJ.19/, 'Vectra'], [/^9BGJ.69Y/, 'Monza'],
  [/^9BGR.[04]8/, 'Celta'], [/^[89][AB]GS.19/, 'Classic'], [/^9BGS.[06]8/, 'Corsa'], [/^9BGX.68/, 'Corsa'], [/^9BGX.75/, 'Meriva'],
  [/^9BGT.75/, 'Zafira'], [/^9BGT.(69|48)/, 'Astra'], [/^8AGC.48/, 'Agile'], [/^9BGP.69|^8AGB.69/, 'Cruze'], [/^9BG148/, 'S10'], [/^8AG116/, 'Tracker (até 2009)'],
  // Ford
  [/^9BFZ[FD]/, 'Fiesta'], [/^9BFZB/, 'EcoSport'], [/^9BFZ[KH]|^9BFBL/, 'Ka'], [/^8AF.ZZF/, 'Focus'], [/^3FAHP|^3FA6P/, 'Fusion'],
  // Renault: 4º = carroceria; 5º e 6º = motor e família.
  [/^93Y(B|5S)/, 'Sandero'], [/^93Y[L4]SR/, 'Logan'], [/^93YHS/, 'Duster'], [/^93Y9S/, 'Oroch'], [/^93YRBB/, 'Kwid'], [/^93YLB|^8A1.B/, 'Clio'],
  [/^93YLM/, 'Mégane'], [/^93YKM/, 'Mégane Grand Tour'], [/^93YMA|^93YJ6/, 'Master'], [/^8A1LZ/, 'Fluence'],
  // Nissan
  [/^3N1AB/, 'Sentra'], [/^3N1BC1A/, 'Tiida Sedan'], [/^3N1CN/, 'Versa'], [/^3N1DK|^94DFF/, 'March'], [/^94D[CV]/, 'Frontier'], [/^94DTE/, 'Xterra'],
  // Demais
  [/^9BR53Z|^9BRB[BD]4/, 'Corolla'], [/^9BRK[12]9B/, 'Etios'], [/^93HF[AC]/, 'Civic'], [/^93HGE/, 'Fit'], [/^9BHBG4/, 'HB20S'], [/^9BHBG5/, 'HB20'],
  [/^KMHSH/, 'Santa Fe'], [/^KNAFW/, 'Cerato'], [/^KNAK[GH]/, 'Sportage'],
  [/^9362A/, '206'], [/^9362[LM]|^8AD2M/, '207'], [/^9362V/, 'Hoggar'], [/^936CL/, '208'], [/^8AD4C/, '308'], [/^8AD4D/, '408'], [/^8AEGC/, 'Partner'],
  [/^935CH/, 'Xsara Picasso'], [/^935(CN|SUN)/, 'Aircross'], [/^935SLY/, 'C3'], [/^8BCLD/, 'C4 Pallas'],
  [/^93X[GP]N|^93XLJ/, 'L200'], [/^93XPR/, 'Pajero Sport'],
  [/^98RDC21/, 'Arrizo 5'], [/^LVVDB11/, 'Celer ou Cielo'], [/^LJ12FK/, 'J3'], [/^LSCBB/, 'Chana'],
  [/^1J4GW/, 'Grand Cherokee'], [/^YV1DZ/, 'XC60'], [/^WDBJF/, 'Classe E'], [/^W1NYC/, 'Classe G'], [/^WAUAFC8K/, 'A4'], [/^WAU...8V|^99A...8V/, 'A3'], [/^98M8M/, 'Série 3'], [/^WBAKS/, 'X5'], [/^WBAWX/, 'X3'],
  [/^SALVA/, 'Range Rover Evoque'], [/^8AC907/, 'Sprinter'], [/^93ZK5/, 'Daily'],
  [/^93Z[AE]/, 'Tector'], [/^953[26]E|^9535V|^9532M/, 'caminhão ou ônibus'], [/^9BM(688|979)/, 'ônibus LO'], [/^93PB/, 'Volare'],
];

// → nome do modelo, ou null. Só olha as 8 primeiras posições.
export function modeloDoChassi(chassi) {
  const inicio = String(chassi ?? '').slice(0, 8);
  return inicio.length === 8 ? REGRAS.find(([r]) => r.test(inicio))?.[1] ?? null : null;
}
