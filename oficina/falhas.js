// Nome dos códigos de falha do motor em português de oficina.
// Fonte dos nomes: títulos genéricos da SAE J2012 (traduzidos). É o NOME da falha, não o diagnóstico:
// o código diz onde o computador sentiu o problema, não qual peça trocar.
// Código que não está aqui sai como "sem descrição nesta lista" (AUSENTE), nunca com um palpite.
import { descrever as descreverGeral } from '../src/codigos.js';
import { OUTROS_NOMES } from './saber/nomes.js';

const N = {};
const cod = (n) => `P${String(n).padStart(4, '0')}`; // 101 → P0101
const por = (codigo, nome) => {
  if (N[codigo]) throw new Error(`código repetido: ${codigo}`);
  N[codigo] = nome;
};

// Séries: o mesmo sensor com os cinco defeitos da norma, em códigos seguidos.
const CINCO = ['circuito com defeito', 'sinal fora do esperado', 'sinal baixo', 'sinal alto', 'sinal intermitente'];
const serie = (inicio, nome, estados = CINCO) => estados.forEach((e, i) => por(cod(inicio + i), `${nome}: ${e}`));

serie(100, 'Medidor de massa de ar (MAF)');
serie(105, 'Sensor de pressão do coletor (MAP)');
serie(110, 'Sensor de temperatura do ar (IAT)');
serie(115, 'Sensor de temperatura da água (ECT)');
serie(120, 'Posição da borboleta ou do pedal, sensor A');
serie(180, 'Sensor de temperatura do combustível');
serie(190, 'Sensor de pressão do combustível na flauta');
serie(220, 'Posição da borboleta ou do pedal, sensor B');
serie(225, 'Posição da borboleta ou do pedal, sensor C');
serie(235, 'Sensor de pressão do turbo', CINCO.slice(0, 4));
serie(325, 'Sensor de detonação 1');
serie(330, 'Sensor de detonação 2');
serie(335, 'Sensor de rotação (CKP)');
serie(340, 'Sensor de fase (CMP)');
serie(345, 'Sensor de fase (CMP), banco 2');
serie(365, 'Sensor de fase do comando de escape (CMP)');
serie(460, 'Sensor de nível do combustível');
serie(520, 'Sensor de pressão do óleo', CINCO.slice(0, 4));
serie(530, 'Sensor de pressão do ar-condicionado', CINCO.slice(0, 4));
serie(2120, 'Posição do pedal do acelerador, sensor D');
serie(2125, 'Posição do pedal do acelerador, sensor E');

// Sondas lambda. Em motor de um banco só (a maioria dos 4 cilindros), tudo é banco 1, então ele não aparece no nome.
const DA_SONDA = ['circuito com defeito', 'tensão baixa', 'tensão alta', 'resposta lenta', 'sem atividade', 'aquecedor com defeito'];
serie(130, 'Sonda lambda antes do catalisador', DA_SONDA);
serie(136, 'Sonda lambda depois do catalisador', DA_SONDA);
serie(142, 'Terceira sonda lambda', DA_SONDA);
serie(150, 'Sonda lambda antes do catalisador, banco 2', DA_SONDA);
serie(156, 'Sonda lambda depois do catalisador, banco 2', DA_SONDA);
serie(162, 'Terceira sonda lambda, banco 2', DA_SONDA);
const DO_AQUECEDOR = ['circuito de comando com defeito', 'sinal baixo', 'sinal alto'];
serie(30, 'Aquecedor da sonda antes do catalisador', DO_AQUECEDOR);
serie(36, 'Aquecedor da sonda depois do catalisador', DO_AQUECEDOR);
serie(50, 'Aquecedor da sonda antes do catalisador, banco 2', DO_AQUECEDOR);
serie(56, 'Aquecedor da sonda depois do catalisador, banco 2', DO_AQUECEDOR);

// Um código por cilindro.
for (let c = 1; c <= 12; c++) {
  por(cod(200 + c), `Bico injetor do cilindro ${c}: circuito aberto ou com defeito`);
  por(cod(258 + 3 * c), `Bico injetor do cilindro ${c}: sinal baixo`);
  por(cod(259 + 3 * c), `Bico injetor do cilindro ${c}: sinal alto`);
  por(cod(260 + 3 * c), `Cilindro ${c}: trabalha diferente dos outros (contribuição ou equilíbrio)`);
  por(cod(300 + c), `Falha de combustão no cilindro ${c}`);
  por(cod(350 + c), `Bobina de ignição ${'ABCDEFGHIJKL'[c - 1]}: circuito primário ou secundário`);
}

for (const [codigo, nome] of Object.entries({
  P0010: 'Comando de válvulas variável, admissão: circuito do atuador',
  P0011: 'Comando de admissão adiantado demais ou respondendo mal',
  P0012: 'Comando de admissão atrasado demais',
  P0013: 'Comando de válvulas variável, escape: circuito do atuador',
  P0014: 'Comando de escape adiantado demais ou respondendo mal',
  P0015: 'Comando de escape atrasado demais',
  P0016: 'Rotação e fase fora de sincronismo (virabrequim e comando de admissão)',
  P0017: 'Rotação e fase fora de sincronismo (virabrequim e comando de escape)',
  P0018: 'Rotação e fase fora de sincronismo (comando de admissão, banco 2)',
  P0019: 'Rotação e fase fora de sincronismo (comando de escape, banco 2)',
  P0068: 'Pressão ou massa de ar não combina com a posição da borboleta',
  P0087: 'Pressão do combustível baixa demais',
  P0088: 'Pressão do combustível alta demais',
  P0089: 'Regulador de pressão do combustível: desempenho',
  P0090: 'Regulador de pressão do combustível: circuito',
  P0091: 'Regulador de pressão do combustível: sinal baixo',
  P0092: 'Regulador de pressão do combustível: sinal alto',
  P0125: 'Motor não esquenta o bastante para a injeção trabalhar com a sonda',
  P0126: 'Motor não esquenta o bastante para funcionar estável',
  P0127: 'Temperatura do ar admitido alta demais',
  P0128: 'Válvula termostática: a água não chega à temperatura de trabalho',
  P0170: 'Correção de mistura fora do normal',
  P0171: 'Mistura pobre',
  P0172: 'Mistura rica',
  P0173: 'Correção de mistura fora do normal, banco 2',
  P0174: 'Mistura pobre, banco 2',
  P0175: 'Mistura rica, banco 2',
  P0200: 'Bicos injetores: circuito com defeito',
  P0217: 'Motor superaquecido',
  P0219: 'Motor passou do giro máximo',
  P0230: 'Bomba de combustível: circuito primário',
  P0231: 'Bomba de combustível: circuito secundário, sinal baixo',
  P0232: 'Bomba de combustível: circuito secundário, sinal alto',
  P0233: 'Bomba de combustível: circuito secundário intermitente',
  P0234: 'Turbo: pressão acima do limite',
  P0243: 'Válvula de alívio do turbo (wastegate): circuito',
  P0244: 'Válvula de alívio do turbo (wastegate): sinal fora do esperado',
  P0245: 'Válvula de alívio do turbo (wastegate): sinal baixo',
  P0246: 'Válvula de alívio do turbo (wastegate): sinal alto',
  P0299: 'Turbo: pressão abaixo do esperado',
  P0300: 'Falha de combustão em vários cilindros ou aleatória',
  P0313: 'Falha de combustão com pouco combustível no tanque',
  P0314: 'Falha de combustão em um cilindro (o carro não disse qual)',
  P0316: 'Falha de combustão logo depois da partida',
  P0320: 'Sinal de rotação da ignição: circuito com defeito',
  P0321: 'Sinal de rotação da ignição: fora do esperado',
  P0322: 'Sinal de rotação da ignição: sem sinal',
  P0323: 'Sinal de rotação da ignição: intermitente',
  P0350: 'Bobina de ignição: circuito primário ou secundário',
  P0400: 'EGR (recirculação dos gases): fluxo com defeito',
  P0401: 'EGR: fluxo insuficiente',
  P0402: 'EGR: fluxo excessivo',
  P0403: 'EGR: circuito de comando',
  P0404: 'EGR: resposta fora do esperado',
  P0405: 'EGR, sensor A: sinal baixo',
  P0406: 'EGR, sensor A: sinal alto',
  P0410: 'Ar secundário: sistema com defeito',
  P0411: 'Ar secundário: fluxo incorreto',
  P0420: 'Catalisador com eficiência abaixo do limite',
  P0421: 'Pré-catalisador com eficiência abaixo do limite',
  P0430: 'Catalisador com eficiência abaixo do limite, banco 2',
  P0431: 'Pré-catalisador com eficiência abaixo do limite, banco 2',
  P0440: 'Vapor do combustível (cânister): sistema com defeito',
  P0441: 'Válvula do cânister: fluxo de purga incorreto',
  P0442: 'Vapor do combustível: vazamento pequeno',
  P0443: 'Válvula do cânister: circuito com defeito',
  P0444: 'Válvula do cânister: circuito aberto',
  P0445: 'Válvula do cânister: circuito em curto',
  P0446: 'Respiro do cânister: circuito de comando',
  P0455: 'Vapor do combustível: vazamento grande',
  P0456: 'Vapor do combustível: vazamento muito pequeno',
  P0457: 'Vapor do combustível: vazamento (tampa do tanque solta ou ausente)',
  P0458: 'Válvula do cânister: sinal baixo',
  P0459: 'Válvula do cânister: sinal alto',
  P0480: 'Eletroventilador 1: circuito de comando',
  P0481: 'Eletroventilador 2: circuito de comando',
  P0482: 'Eletroventilador 3: circuito de comando',
  P0500: 'Sensor de velocidade: circuito com defeito',
  P0501: 'Sensor de velocidade: sinal fora do esperado',
  P0502: 'Sensor de velocidade: sinal baixo',
  P0503: 'Sensor de velocidade: sinal intermitente ou alto',
  P0504: 'Interruptor do pedal do freio: os dois sinais não combinam',
  P0505: 'Controle da marcha lenta com defeito',
  P0506: 'Marcha lenta abaixo do esperado',
  P0507: 'Marcha lenta acima do esperado',
  P0508: 'Controle da marcha lenta: sinal baixo',
  P0509: 'Controle da marcha lenta: sinal alto',
  P0511: 'Controle da marcha lenta: circuito',
  P0524: 'Pressão do óleo do motor baixa demais',
  P0561: 'Tensão do sistema instável',
  P0600: 'Comunicação serial do módulo',
  P0601: 'Módulo do motor: erro na memória (soma de verificação)',
  P0602: 'Módulo do motor: erro de programação',
  P0603: 'Módulo do motor: erro na memória que guarda os ajustes',
  P0604: 'Módulo do motor: erro na memória RAM',
  P0605: 'Módulo do motor: erro na memória ROM',
  P0606: 'Módulo do motor: erro no processador',
  P0607: 'Módulo do motor: desempenho',
  P0627: 'Bomba de combustível: circuito de comando',
  P0628: 'Bomba de combustível: comando com sinal baixo',
  P0629: 'Bomba de combustível: comando com sinal alto',
  P0638: 'Borboleta eletrônica: resposta fora do esperado',
  P0641: 'Tensão de referência dos sensores, A: circuito aberto',
  P0645: 'Relé do compressor do ar-condicionado: circuito',
  P0650: 'Luz da injeção: circuito de comando',
  P0651: 'Tensão de referência dos sensores, B: circuito aberto',
  P0685: 'Relé principal da injeção: circuito de comando',
  P0686: 'Relé principal da injeção: sinal baixo',
  P0687: 'Relé principal da injeção: sinal alto',
  P0688: 'Relé principal da injeção: circuito de leitura',
  P2088: 'Atuador do comando de admissão: sinal baixo',
  P2089: 'Atuador do comando de admissão: sinal alto',
  P2090: 'Atuador do comando de escape: sinal baixo',
  P2091: 'Atuador do comando de escape: sinal alto',
  P2096: 'Mistura pobre depois do catalisador',
  P2097: 'Mistura rica depois do catalisador',
  P2100: 'Motor da borboleta eletrônica: circuito aberto',
  P2101: 'Motor da borboleta eletrônica: resposta fora do esperado',
  P2102: 'Motor da borboleta eletrônica: sinal baixo',
  P2103: 'Motor da borboleta eletrônica: sinal alto',
  P2104: 'Borboleta eletrônica: o módulo prendeu o motor na marcha lenta',
  P2105: 'Borboleta eletrônica: o módulo forçou o desligamento do motor',
  P2106: 'Borboleta eletrônica: o módulo limitou a potência',
  P2110: 'Borboleta eletrônica: o módulo limitou a rotação',
  P2111: 'Borboleta eletrônica presa aberta',
  P2112: 'Borboleta eletrônica presa fechada',
  P2118: 'Motor da borboleta eletrônica: corrente fora do esperado',
  P2119: 'Corpo de borboleta: resposta fora do esperado',
  P2135: 'Borboleta ou pedal: os sensores A e B não combinam',
  P2136: 'Borboleta ou pedal: os sensores A e C não combinam',
  P2137: 'Borboleta ou pedal: os sensores B e C não combinam',
  P2138: 'Pedal do acelerador: os sensores D e E não combinam',
  P2176: 'Borboleta eletrônica: posição de marcha lenta não aprendida',
  P2177: 'Mistura pobre fora da marcha lenta',
  P2178: 'Mistura rica fora da marcha lenta',
  P2187: 'Mistura pobre na marcha lenta',
  P2188: 'Mistura rica na marcha lenta',
  P2195: 'Sonda antes do catalisador travada em mistura pobre',
  P2196: 'Sonda antes do catalisador travada em mistura rica',
  P2270: 'Sonda depois do catalisador travada em mistura pobre',
  P2271: 'Sonda depois do catalisador travada em mistura rica',
  P2279: 'Entrada de ar com vazamento',
})) por(codigo, nome);

export const NOMES = N;

// { texto, fonte }: fonte 'SAE genérico' = nome da norma; 'AUSENTE' = este leitor não sabe o que é.
export function nomeDaFalha(codigo) {
  const c = String(codigo).slice(0, 5).toUpperCase();
  if (N[c]) return { texto: N[c], fonte: 'SAE genérico' };
  const g = descreverGeral(c); // câmbio, bateria e rede: a lista do leitor principal
  if (g.fonte === 'AUSENTE' && OUTROS_NOMES[c]) return { texto: OUTROS_NOMES[c], fonte: 'SAE genérico' };
  if (/fórum/.test(g.fonte)) return { texto: 'código do fabricante (sem descrição pública confirmada)', fonte: 'AUSENTE' };
  return g;
}
