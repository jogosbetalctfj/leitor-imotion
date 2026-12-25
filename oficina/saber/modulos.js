// Os outros computadores do carro: onde cada marca põe o ABS, o airbag, o painel e os demais, e o que quer dizer a falha que eles guardam.
// Endereço só entra com fonte aberta (coleta de 23/12/2026, em ONDE_LEMOS). O carro brasileiro da mesma marca pode usar outro endereço:
// por isso a busca também passa pela faixa inteira, e módulo que não está aqui aparece sem nome, nunca com um palpite.
import { nomeDaFalha } from '../falhas.js';

const nomes = (texto) => texto.split(' · ').map((x) => ({ pede: x.slice(0, x.indexOf(' ')), nome: x.slice(x.indexOf(' ') + 1) }));
const mais = (n) => (pede) => (parseInt(pede, 16) + n).toString(16).toUpperCase();
const VIZINHO = mais(8); // o jeito da norma: quem é chamado em 7B0 responde em 7B8

// bits: o tamanho do endereço. Em 29 bits, o que está escrito é o miolo dele: 28 = 18 DA 28 F1, que responde em 18 DA F1 28.
// faixa: onde a marca põe os módulos que não estão na lista. null: só a lista.
const LIVROS = [
  { marcas: ['Toyota', 'Lexus'], bits: 11, responde: VIZINHO, lista: nomes('7B0 ABS · 780 airbag · 7C0 painel · 7A1 direção · 7A0 direção · 730 freio de estacionamento · 7C4 ar-condicionado') },
  { marcas: ['Hyundai', 'Kia'], bits: 11, responde: VIZINHO, lista: nomes('7D1 ABS · 7D4 direção · 7C6 painel · 7A0 carroceria · 770 central de fusíveis · 7B3 ar-condicionado · 7D0 radar · 7C4 câmera') },
  { marcas: ['Ford'], bits: 11, responde: VIZINHO, lista: nomes('760 ABS · 720 painel · 726 carroceria · 730 direção · 733 ar-condicionado · 706 câmera · 764 radar · 732 alavanca do câmbio') },
  { marcas: ['Jaguar', 'Land Rover'], bits: 11, responde: VIZINHO, lista: nomes('7E6 ABS · 737 airbag · 720 painel · 726 carroceria · 730 direção · 716 central de rede · 733 ar-condicionado · 751 pressão dos pneus') },
  { marcas: ['Volkswagen', 'Audi'], bits: 11, responde: mais(0x6a), faixa: [0x701, 0x77d], lista: nomes('715 airbag · 714 painel · 712 direção · 757 radar · 74F câmera') },
  { marcas: ['Renault'], bits: 11, responde: mais(0x20), faixa: [0x740, 0x75f], lista: nomes('740 ABS · 752 airbag · 743 painel · 742 direção · 745 carroceria · 744 ar-condicionado · 74D central de fusíveis · 74E sensor de estacionamento') },
  { marcas: ['Nissan'], bits: 11, responde: mais(0x20), faixa: [0x740, 0x75f], lista: nomes('740 ABS · 743 painel · 742 direção') },
  { marcas: ['Peugeot', 'Citroën'], bits: 11, responde: (pede) => mais(pede[0] === '6' ? -0x20 : -0x100)(pede), faixa: null, lista: nomes('6AD ABS · 744 airbag · 75F painel · 6B5 direção · 752 carroceria · 76D ar-condicionado · 6A9 câmbio') },
  { marcas: ['Honda'], bits: 29, lista: nomes('28 ABS · 53 airbag · 60 painel · 30 direção · 1E câmbio · 2B servo-freio · EF central de rede · 0B alavanca do câmbio') },
  { marcas: ['Fiat', 'Jeep', 'Ram', 'Dodge', 'Chrysler'], bits: 29, lista: nomes('28 ABS · C0 airbag · 60 painel · 30 direção · 18 câmbio') },
  { marcas: ['Jeep', 'Ram', 'Dodge', 'Chrysler'], bits: 11, responde: mais(-0x280), faixa: null, lista: nomes('747 ABS · 744 airbag · 742 painel · 75A direção · 743 pressão dos pneus · 783 ar-condicionado') },
];
// De onde saíram os endereços acima e o sentido de cada falha, mais abaixo.
export const ONDE_LEMOS = [
  'opendbc', 'canze', 'psa-diag', 'jl-uds', 'ranger-modulos', 'ipace-modulos', 'kona-modulos', 'mqb-sniffer',
  'sae-j2012', 'vag-numeros', 'hyundai-codigos', 'sentra-rodas', 'toyota-rodas', 'mitsubishi-rodas', 'hella-corsa', 'ecu-up-abs', 'ross-airbag',
];

const COMUM = { bits: 11, responde: VIZINHO, lista: [] };
const CAMBIO = { pede: '7E1', responde: '7E9', nome: 'câmbio' }; // o lugar que a norma do OBD-II reserva para ele, em qualquer marca
const DO_MOTOR_E_DO_CAMBIO = new Set(['10', '18', '1D', '1E', '33', 'F1', 'FF']); // em 29 bits: motor, câmbio, "todos" e o próprio aparelho

// "Jeep, Fiat ou Ram" → as três. Marca que a fábrica não deixa certa só ganha nome de módulo se todas usam a mesma lista.
const separar = (marca) => (marca ?? '').split(/, | ou /).filter(Boolean);

// Onde procurar, na ordem. Cada busca: { rede, bits, conhecidos, faixa }, e cada endereço: { pede, responde, nome }.
// rede: o número dela no adaptador (6 e 8 falam em 11 bits, 7 e 9 em 29). comCambio: false quando o câmbio já foi lido por outro caminho.
export function ondeProcurar(marca, numero, { comCambio = true } = {}) {
  const lenta = numero === '8' || numero === '9';
  const daRede = numero === '7' || numero === '9' ? 29 : 11;
  const marcas = separar(marca);
  const livros = LIVROS.filter((l) => marcas.some((m) => l.marcas.includes(m)));
  if (!livros.some((l) => l.bits === daRede)) livros.push(daRede === 29 ? { bits: 29, lista: [] } : COMUM);
  return livros.map((l) => {
    const certa = marcas.every((m) => l.marcas?.includes(m));
    const responde = (pede) => (l.bits === 29 ? `18DAF1${pede}` : l.responde(pede));
    const daLista = l.lista.map((x) => ({ pede: x.pede, responde: responde(x.pede), nome: certa ? x.nome : null, cambio: x.nome === 'câmbio' }));
    if (l.bits === 11 && !daLista.some((x) => x.cambio)) daLista.push({ ...CAMBIO, cambio: true });
    const conhecidos = daLista.filter((x) => comCambio || !x.cambio).map(({ cambio: _, ...x }) => x);
    const ja = new Set(daLista.map((x) => x.pede));
    return { rede: l.bits === 29 ? (lenta ? '9' : '7') : lenta ? '8' : '6', bits: l.bits, conhecidos, faixa: faixaDe(l).filter((x) => !ja.has(x)).map((pede) => ({ pede, responde: responde(pede), nome: null })) };
  });
}
// Em 29 bits são 245 endereços, e a busca tem hora para acabar: primeiro as faixas onde as listas acima põem módulo.
const PRIMEIRO = /^[2-6C]/;
function faixaDe({ bits, faixa, responde }) {
  if (bits === 29) {
    const todos = Array.from({ length: 256 }, (_, i) => i.toString(16).toUpperCase().padStart(2, '0')).filter((x) => !DO_MOTOR_E_DO_CAMBIO.has(x));
    return [...todos.filter((x) => PRIMEIRO.test(x)), ...todos.filter((x) => !PRIMEIRO.test(x))];
  }
  if (faixa === null) return [];
  const [de, ate] = faixa ?? [0x700, 0x7de];
  const todos = Array.from({ length: ate - de + 1 }, (_, i) => de + i).filter((x) => x < 0x7e0);
  // No jeito da norma, o endereço que termina de 8 a F é de resposta: perguntar nele é perder tempo.
  return (responde === VIZINHO ? todos.filter((x) => !(x & 8)) : todos).map((x) => x.toString(16).toUpperCase());
}

// Volkswagen de linha K: o módulo acorda num endereço e responde em outro, o da norma SAE J2178. O câmbio faz assim num carro de verdade
// (acorda em 02, responde em 1A), e o ABS está documentado no kw1281test. Airbag, painel e central elétrica são conclusão nossa. O airbag só é chamado em
// carro de 2006 em diante, e o porquê está em trava.js.
export const LINHA_K_VW = [
  { endereco: 0x03, nome: 'ABS', cabecalhos: [0x28, 0x03] }, { endereco: 0x15, nome: 'airbag', cabecalhos: [0x58, 0x15] },
  { endereco: 0x17, nome: 'painel', cabecalhos: [0x60, 0x17] }, { endereco: 0x09, nome: 'central elétrica', cabecalhos: [0x40, 0x09] },
];
export const temLinhaKDaVW = (marca) => marca === 'Volkswagen' || marca === 'Audi';

// "ABS", ou "módulo 7B3" quando ele respondeu e a página não sabe qual é.
export const nomeDoModulo = (m) => m.nome ?? `módulo ${m.endereco}`;
// "do painel", "da direção", e "no módulo do painel", "no módulo da direção", "no módulo 7B3"
export const doModulo = (nome) => (nome.startsWith('módulo ') ? nome.slice(7) : `${/^(alavanca|câmera|carroceria|central|direção|pressão)/.test(nome) ? 'da' : 'do'} ${nome}`);
export const noModulo = (nome) => `no módulo ${doModulo(nome)}`;

// Módulo sem nome na lista que diz quem é (o Volkswagen diz): "ESC", "AirbagVW20", "KOMBI"…
const PELO_TEXTO = [[/air ?bag|\bSRS\b/i, 'airbag'], [/\bABS\b|\bESP\b|\bESC\b|brake/i, 'ABS'], [/kombi|cluster|instrument|dash/i, 'painel'], [/\bEPS\b|steering|lenk/i, 'direção'], [/gateway/i, 'central de rede'], [/\bBCM\b|body|bordnetz/i, 'carroceria'], [/clima|hvac|\bAC\b/i, 'ar-condicionado']];
export const nomePeloTexto = (texto) => (texto ? PELO_TEXTO.find(([r]) => r.test(texto))?.[1] ?? null : null);

// ---------- o que quer dizer cada falha ----------
// O último pedaço da falha (C0031-13) diz o tipo do defeito, na norma SAE J2012.
export const TIPO_DO_DEFEITO = {
  '01': 'defeito elétrico', 11: 'curto com o terra', 12: 'curto com o positivo', 13: 'circuito aberto', 15: 'circuito aberto, ou em curto com o positivo', 16: 'tensão baixa no circuito', 17: 'tensão alta no circuito',
  '1C': 'tensão fora da faixa', '1D': 'corrente fora da faixa', 29: 'sinal inválido', 49: 'defeito eletrônico interno', 62: 'sinais que não batem entre si', 87: 'mensagem que não chegou', 96: 'defeito interno da peça',
};
const FIO = new Set(['01', '11', '12', '13', '15', '16', '17', '1C', '1D']); // defeito de circuito: fio, conector ou a peça, e não sujeira
export const ehDoFio = (tipo) => FIO.has(tipo);

// De que roda é o sensor. Cada marca numera do seu jeito, e a mesma marca nem sempre segue a norma.
export const RODAS = ['dianteira esquerda', 'dianteira direita', 'traseira esquerda', 'traseira direita'];
const DA_RODA = [
  [['Toyota', 'Lexus'], [/^C0205/, /^C0200/, /^C0215/, /^C0210/]],
  [['Hyundai', 'Kia'], [/^C120[0-2]/, /^C120[3-5]/, /^C120[6-8]/, /^C12(09|1[01])/]],
  [['Nissan'], [/^C110[48]/, /^C110[37]/, /^C110[26]/, /^C110[15]/]],
  [['Mitsubishi'], [/^C10(0A|11)/, /^C10(15|1C)/, /^C102[07]/, /^C10(2B|32)/]],
  [['Volkswagen', 'Audi'], [/^C101A|^00283/, /^C101B|^00285/, /^00290/, /^00287/]],
  [['Chevrolet'], [/^C0035/, /^C0040/, /^C0045/, /^C0050/]], // a numeração antiga da GM: na norma, C0040 é o interruptor do freio
];
const NORMA_DA_RODA = [/^C003[0-2]/, /^C003[3-5]/, /^C003[6-8]/, /^C003[9AB]/];
export function rodaDaFalha(codigo, marca) {
  const daMarca = DA_RODA.find(([marcas]) => marcas.includes(marca))?.[1];
  const qual = (regras) => regras?.findIndex((r) => r.test(codigo)) ?? -1;
  const i = qual(daMarca) >= 0 || marca === 'Chevrolet' ? qual(daMarca) : qual(NORMA_DA_RODA);
  return i < 0 ? null : RODAS[i];
}

// O assunto de cada código, para achar a causa: b bomba · t tensão · i interruptor do pedal · f freio · g giro e volante · a airbag do volante ·
// p do passageiro · l lateral e cortina · c cinto · x sensor de batida · o banco. Traço: só o nome.
const tabela = (texto) => new Map(texto.trim().split('\n').map((l) => [l.slice(0, 5), { assunto: l[6] === '-' ? null : l[6], texto: l.slice(8) }]));
// Os C0 e os B0 são da norma e valem para todas as marcas, menos na numeração antiga da Chevrolet.
const NORMA = tabela(`
C0001 - Controle de tração, válvula 1 do canal A
C0002 - Controle de tração, válvula 2 do canal A
C0003 - Controle de tração, válvula 1 do canal B
C0004 - Controle de tração, válvula 2 do canal B
C0010 - Válvula do ABS da roda dianteira esquerda, entrada
C0011 - Válvula do ABS da roda dianteira esquerda, saída
C0014 - Válvula do ABS da roda dianteira direita, entrada
C0015 - Válvula do ABS da roda dianteira direita, saída
C0018 - Válvula do ABS da roda traseira esquerda, entrada
C0019 - Válvula do ABS da roda traseira esquerda, saída
C001C - Válvula do ABS da roda traseira direita, entrada
C001D - Válvula do ABS da roda traseira direita, saída
C0020 b Motor da bomba do ABS
C0021 f Servo-freio com pouco desempenho
C0022 f Solenoide do servo-freio
C0023 f Comando da luz de freio
C0040 i Interruptor do pedal de freio A
C0041 i Interruptor do pedal de freio B
C0042 f Sensor de posição do pedal de freio A
C0043 f Sensor de posição do pedal de freio B
C0044 f Sensor de pressão do freio A
C0045 f Sensor de pressão do freio B
C0046 f Sensores de pressão do freio A e B não batem
C0047 f Sensor de pressão do servo-freio
C0049 f Fluido de freio
C004A f Sensor de desgaste da pastilha
C0051 g Sensor do ângulo do volante
C0052 g Sensor do ângulo do volante, sinal A
C0053 g Sensor do ângulo do volante, sinal B
C0055 g Sensor do ângulo do volante, sinal D
C0061 g Sensor de aceleração lateral
C0062 g Sensor de aceleração para a frente
C0063 g Sensor de giro do carro
C0064 g Sensor de rolagem do carro
C0069 g Sensores de giro e de aceleração
C006A g Sensor de aceleração de vários eixos
C006B - Controle de estabilidade atuando por tempo demais
C006C - Controle de estabilidade
C0071 - Aviso de tração 4x2 ou 4x4
C0072 f Freio quente demais
C0077 - Pneu murcho
C0078 - Diâmetro do pneu
C0079 - Esforço variável da direção
C0081 - Luz do ABS
C0082 - Luz do freio
C0085 - Luz do controle de tração desligado
C0086 - Luz do controle de estabilidade
C0089 - Botão do controle de tração
C008A - Modo do controle de tração
B0001 a Airbag do motorista, 1º estágio
B0002 a Airbag do motorista, 2º estágio
B0003 a Airbag do motorista, 3º estágio
B0004 - Airbag de joelho do motorista
B0005 - Coluna de direção que recolhe na batida
B0010 p Airbag do passageiro, 1º estágio
B0011 p Airbag do passageiro, 2º estágio
B0012 p Airbag do passageiro, 3º estágio
B0013 - Airbag de joelho do passageiro
B0020 l Airbag lateral esquerdo
B0021 l Airbag de cortina esquerdo
B0022 l Airbag de cortina esquerdo, 2º
B0028 l Airbag lateral direito
B0029 l Airbag de cortina direito
B0030 l Airbag lateral esquerdo da 2ª fila
B0038 l Airbag lateral direito da 2ª fila
B0050 c Fecho do cinto do motorista
B0051 c Fecho do cinto do meio da frente
B0052 c Fecho do cinto do passageiro
B0053 c Fecho do cinto de trás, lado esquerdo
B0054 c Fecho do cinto de trás, no meio
B0055 c Fecho do cinto de trás, lado direito
B0060 c Sensor de tensão do cinto do motorista
B0061 c Sensor de tensão do cinto do passageiro
B0070 c Pré-tensionador do cinto do motorista
B0072 c Pré-tensionador do cinto do passageiro
B0073 c Pré-tensionador do cinto de trás, lado esquerdo
B0074 c Pré-tensionador do cinto de trás, no meio
B0075 c Pré-tensionador do cinto de trás, lado direito
B0079 c Pré-tensionador B do cinto do motorista
B0080 c Limitador de força do cinto do motorista
B0082 c Limitador de força do cinto do passageiro
B0090 x Sensor de batida da frente, lado esquerdo
B0091 x Sensor de batida lateral esquerda, 1º
B0092 x Sensor de batida lateral esquerda, 2º
B0093 x Sensor de batida lateral esquerda, 3º
B0094 x Sensor de batida da frente, no meio
B0095 x Sensor de batida da frente, lado direito
B0096 x Sensor de batida lateral direita, 1º
B0097 x Sensor de batida lateral direita, 2º
B0098 x Sensor de batida lateral direita, 3º
B0099 x Sensor de capotamento
B00A0 o Reconhecimento de quem está no banco
B00A1 o Posição de quem está no banco
B00B5 o Posição do banco do motorista
B00B6 o Encosto do banco do motorista
B00C5 o Posição do banco do passageiro
B00C6 o Encosto do banco do passageiro
B00D0 - Luz do cinto do motorista
B00D1 - Luz do cinto do passageiro
B00D2 - Luz do airbag
B00D3 - Luz do airbag, 2ª
B00D5 - Aviso de airbag do passageiro desligado
B00DF - Botão que desliga o airbag do passageiro`);

// Números próprios de cada marca. Uma linha pode valer para vários códigos seguidos: "C1259 g …" e "C1260 g …".
const HYUNDAI = tabela(`
C1101 t Tensão alta no módulo do ABS
C1102 t Tensão baixa no módulo do ABS
C1259 g Sensor do ângulo do volante, defeito elétrico
C1260 g Sensor do ângulo do volante, sinal
C1282 g Sensor de giro e de aceleração lateral, defeito elétrico
C1283 g Sensor de giro e de aceleração lateral, sinal
C1513 i Interruptor do pedal de freio
C2112 b Relé das válvulas do ABS
C2402 b Motor da bomba do ABS`);
const VOLKSWAGEN = tabela(`
C1077 b Bomba do ABS
00301 b Bomba do ABS
00302 b Relé das válvulas do ABS
01276 b Bomba do ABS
00526 i Interruptor da luz de freio
00532 t Tensão baixa, ou terra ruim
00668 t Tensão que chega da bateria (borne 30)
00546 - Fio de comunicação com defeito
00588 a Airbag do motorista
00589 p Airbag do passageiro
00595 - Batida já gravada no módulo do airbag
00778 g Sensor do ângulo do volante
01130 - ABS com sinal fora da tolerância
65535 - Módulo com defeito, ou que ficou sem energia`);
// Hyundai e Kia: quatro códigos por peça (resistência alta, baixa, curto com o terra e com o positivo).
for (const [inicio, fim, assunto, texto] of [
  [1346, 1349, 'a', 'Airbag do motorista, 1º estágio'], [1481, 1484, 'a', 'Airbag do motorista, 2º estágio'], [1352, 1355, 'p', 'Airbag do passageiro, 1º estágio'], [1485, 1488, 'p', 'Airbag do passageiro, 2º estágio'],
  [1361, 1364, 'c', 'Pré-tensionador do cinto do motorista'], [1367, 1370, 'c', 'Pré-tensionador do cinto do passageiro'], [1378, 1381, 'l', 'Airbag lateral do motorista'], [1382, 1385, 'l', 'Airbag lateral do passageiro'],
  [1400, 1402, 'x', 'Sensor de batida lateral do motorista'], [1403, 1405, 'x', 'Sensor de batida lateral do passageiro'], [1511, 1518, 'c', 'Fecho do cinto da frente'],
]) for (let n = inicio; n <= fim; n++) HYUNDAI.set(`B${n}`, { assunto, texto });
const DA_MARCA = new Map([['Hyundai', HYUNDAI], ['Kia', HYUNDAI], ['Volkswagen', VOLKSWAGEN], ['Audi', VOLKSWAGEN]]);
export const FALHAS_CONHECIDAS = [[null, NORMA], ['Hyundai', HYUNDAI], ['Volkswagen', VOLKSWAGEN]].flatMap(([marca, t]) => [...t.keys()].map((codigo) => ({ codigo, marca })));

// → { texto, fonte, assunto, roda }. fonte 'AUSENTE': a página não sabe o que é, e diz isso.
export function falhaDoModulo(codigo, marca = null) {
  const roda = rodaDaFalha(codigo, marca);
  if (roda) return { texto: `Sensor do ABS da roda ${roda}`, fonte: 'pública', assunto: 'r', roda };
  const achado = DA_MARCA.get(marca)?.get(codigo) ?? (marca === 'Chevrolet' ? null : NORMA.get(codigo));
  if (achado) return { ...achado, fonte: 'pública', roda: null };
  return { ...nomeDaFalha(codigo), assunto: null, roda: null };
}
