// Câmbios automatizados: o I-Motion da Volkswagen e o Dualogic (depois GSR) da Fiat.
// É um câmbio manual com um robô: uma bomba faz pressão de óleo, válvulas mandam nos atuadores, e sensores contam onde cada peça parou.
// Os dois são da Magneti Marelli e trabalham do mesmo jeito. O up! I-Motion é outro sistema, elétrico.
import { nossa } from './causas.js';

export const SISTEMAS_DE_CAMBIO = {
  imotion: {
    nome: 'I\u2011Motion (ASG)', marca: 'Volkswagen',
    carros: 'Gol, Voyage, Fox, CrossFox, SpaceFox e Polo, até 2018',
    leitura: 'esta página lê', // conferido num Voyage 2015
    fontes: ['vw-asg'],
  },
  sq100: {
    nome: 'I\u2011Motion do up! (SQ100)', marca: 'Volkswagen',
    carros: 'up!, até 2019',
    leitura: 'esta página tenta; ainda não foi testado num up!',
    aviso: 'É elétrico, sem óleo nem bomba: pressão, acumulador e fluido não valem para ele. Depois de serviço, os dois atuadores pedem ajuste básico, ponto de contato e índice de desgaste.',
    fontes: ['ob-sq100'],
  },
  dualogic: {
    nome: 'Dualogic ou GSR', marca: 'Fiat',
    carros: 'Stilo, Linea, Bravo, Punto, Idea, Palio, Weekend, Grand Siena, Strada, Uno, Mobi, Argo e Cronos',
    leitura: 'pede scanner que leia o módulo dele. Este leitor só mostra o que sair na tomada',
    fontes: ['om-dualogic', 'cab-dualogic'],
  },
};

// Valores normais, para o mecânico comparar. O que veio do Voyage do teste está marcado como nossa conclusão.
export const NORMAIS = {
  imotion: [
    'Pressão do óleo com a bomba cheia: de 45 a 55 bar. A porta do motorista aberta liga a bomba abaixo de 39 bar.',
    nossa('No Voyage do teste, em uso normal, ela ficou entre 38 e 50 bar.'),
    'Óleo do robô: Tutela CS Speed, cerca de 900 ml no total. Não é o óleo do câmbio.',
    nossa('No Voyage do teste: freio solto com motor ligado, embreagem em 1000; ela abre em −500.'),
  ],
  dualogic: [
    'Pressão do óleo: de 35 a 50 bar. A bomba liga perto de 37 e desliga perto de 47.',
    'Acumulador bom segura a pressão por mais de 1 minuto. Se cai em uns 16 segundos, ele acabou.',
    'Válvulas: de embreagem e engate, 2,5 Ω; de seleção, 5,1 Ω.',
    'Óleo do robô: só Tutela CS Speed. Óleo de freio estraga o acumulador.',
  ],
};

// Famílias: o que aconteceu, causas mais comuns, como confirmar e como evitar. causa = título quando ela é a causa provável;
// cadeia = como uma coisa leva à outra (conclusão nossa, para explicar a quem não é mecânico).
export const FAMILIAS = {
  alimentacao: {
    nome: 'Bateria e alimentação do câmbio',
    causa: 'Bateria ou alimentação do câmbio automatizado',
    cadeia: ['A bateria enfraquece', 'A bomba e as válvulas ficam sem força', 'A troca falha no meio', 'O câmbio se protege no neutro'],
    oQueE: 'O robô é elétrico: sem tensão firme, ele desiste da marcha.',
    causas: ['Bateria fraca, terminal ou aterramento ruim.', 'Fusível, relé ou fio do módulo.'],
    confirma: ['Tensão na bateria com tudo desligado e na partida.', 'Terra do módulo e da bomba: num caso real, o defeito era só o terra do motor da bomba.'],
    evita: ['Bateria boa sempre: neste câmbio ela não serve só para dar partida.'],
    fontes: ['cab-dualogic', 'om-dualogic'],
  },
  pressao: {
    nome: 'Pressão do óleo do robô',
    causa: 'Falta de pressão no óleo do robô do câmbio',
    cadeia: ['O óleo do robô vaza, ou o acumulador fura', 'A bomba liga toda hora', 'A pressão cai', 'A marcha não entra, e o carro vai para o neutro'],
    oQueE: 'A bomba enche um acumulador, que empurra a embreagem e as marchas. Sem pressão, nada se move.',
    causas: ['Vazamento de óleo do robô.', 'Acumulador com a membrana rompida: descarrega rápido e a bomba liga toda hora.', 'Relé da bomba colado ou bomba gasta.', 'Óleo errado, sujo ou de freio.'],
    confirma: ['Nível no reservatório: nível baixo é vazamento, porque o óleo não se gasta.', 'Quanto tempo a pressão se segura com a bomba parada.', 'Manômetro na linha.'],
    evita: ['Olhar o nível do óleo do robô nas revisões.', 'Só o fluido certo (CS Speed). A Marelli diz que dura a vida do câmbio; em uso severo, há oficina que troca a cada 40 mil km.'],
    cuidado: 'Antes de abrir o circuito, o acumulador tem que ser despressurizado pelo scanner: ele guarda até 70 bar.',
    fontes: ['cab-dualogic', 'om-automatizados', 'om-fluido'],
  },
  embreagem: {
    nome: 'Embreagem: posição, atuador ou válvula',
    causa: 'Embreagem do câmbio: posição, atuador ou válvula',
    cadeia: ['A válvula suja, o atuador vaza ou o sensor erra', 'A embreagem para fora do ponto que o módulo mandou', 'O módulo tenta de novo e desiste', 'O painel avisa, e o carro não sai do lugar'],
    oQueE: 'O módulo manda a embreagem para um ponto e o sensor diz onde ela parou. Aqui, a ordem e a resposta não batem.',
    causas: [
      'Válvula da embreagem travada por sujeira.', 'Vazamento interno do atuador.', 'Sensor de posição ou o fio dele.',
      'Disco gasto, ou embreagem trocada sem o aprendizado.', 'Embreagem superaquecida: segurar o carro na subida pelo acelerador.',
    ],
    confirma: ['Ponto de contato e folga da embreagem pelo scanner, antes de desmontar.', nossa('Pressão boa e corrente chegando na válvula, com a embreagem parada: válvula ou atuador. Embreagem se mexe e o valor não muda: sensor.')],
    evita: ['Na subida, segure no freio, nunca no acelerador.', 'Depois de trocar a embreagem: aprendizado das marchas, ajuste da embreagem e zerar os contadores.'],
    fontes: ['om-automatizados', 'vrum-embreagem', 'vw-asg', 'napro'],
  },
  marchas: {
    nome: 'Engate e seleção das marchas',
    causa: 'Câmbio que não acha ou não segura a marcha',
    cadeia: ['A marcha não entra até o fim', 'O sensor avisa o módulo', 'O robô tenta de novo, mais devagar', 'Sobra até a 3ª, ou o neutro'],
    oQueE: 'O robô escolhe o canal e engata a marcha, como a sua mão na alavanca. O sensor diz se ela entrou.',
    causas: ['Sensor de engate ou de seleção, ou o fio dele.', 'Válvula de engate ou de seleção com defeito.', 'Peça mecânica: num caso real, um pino solto não deixava engatar 1ª e 2ª.', nossa('Embreagem que não abre toda: a marcha arranha e o robô desiste.')],
    confirma: ['Resistência das válvulas e alimentação dos sensores.', 'Refazer o aprendizado das marchas, com bateria boa, motor frio, freio de mão puxado e em N.'],
    evita: ['De N para D, só com o carro parado e o pé no freio.', nossa('Barulho novo ao trocar de marcha: leia logo, antes de estragar a engrenagem.')],
    fontes: ['cab-dualogic', 'om-dualogic', 'napro', 'cb-uso'],
  },
  sinais: {
    nome: 'Alavanca, borboletas, porta e freio',
    causa: 'Câmbio sem o aviso da alavanca, da porta ou do freio',
    oQueE: 'São os avisos de quem dirige: pé no freio, porta aberta, posição da alavanca.',
    causas: ['Interruptor do freio desregulado.', 'Alavanca ou borboleta do volante com mau contato.', 'Interruptor da porta do motorista.'],
    confirma: ['Na leitura, a letra da alavanca muda junto com a sua mão?', 'As luzes de freio acendem?'],
    evita: [nossa('Bebida e poeira longe da alavanca.')],
    fontes: ['om-dualogic', 'cab-dualogic'],
  },
  rotacao: {
    nome: 'Rotação e velocidade',
    causa: 'Câmbio sem o sinal de rotação ou de velocidade',
    oQueE: 'O módulo compara o giro do motor, o do câmbio e a velocidade para saber se a embreagem patina.',
    causas: ['Sensor de rotação do câmbio ou o fio dele.', 'Sinal do ABS ou do motor que não chega.', nossa('Embreagem patinando, quando os sensores estão bons.')],
    confirma: ['Conector do sensor: limpo e firme.', 'O motor também tem falha de rotação ou de velocidade? Comece por ela.'],
    evita: [nossa('Conserte a luz do ABS: o câmbio usa o mesmo sinal.')],
    fontes: ['om-dualogic', 'vw-asg'],
  },
  modulo: {
    nome: 'O próprio módulo do câmbio',
    causa: 'Módulo do câmbio: a alimentação antes da placa',
    oQueE: 'O computador do robô acusou erro nele mesmo.',
    causas: ['Alimentação ou aterramento ruim, que confunde o módulo.', 'Placa do módulo.'],
    confirma: ['Alimentação e terra primeiro.', nossa('Falha que ficou só guardada e não volta depois de apagada pela oficina: pode ter sido queda de tensão.')],
    evita: ['Bateria boa e nada de partida com cabo invertido.'],
    fontes: ['om-dualogic', 'chiptronic'],
  },
  uso: {
    nome: 'Superaquecimento por uso',
    causa: 'Câmbio superaquecido pelo uso',
    cadeia: ['O carro é segurado na subida pelo acelerador', 'A embreagem patina e esquenta', 'O módulo se protege', 'O câmbio para até esfriar'],
    oQueE: 'A embreagem ou a bomba trabalhou demais e o módulo se protegeu.',
    causas: ['Segurar o carro na subida pelo acelerador.', 'Manobra longa em rampa, ou o pedal do freio segurado por muito tempo.'],
    confirma: ['Esperou esfriar e voltou ao normal? Foi proteção, não quebra.'],
    evita: ['Na subida, freio ou freio de mão.', 'Semáforo: deixe em D com o pé no freio. Estacionar: em N, com freio de mão.'],
    fontes: ['vrum-embreagem', 'cb-uso', 'om-dualogic'],
  },
  rede: {
    nome: 'Conversa do câmbio com o carro',
    causa: 'Câmbio que perdeu a conversa com o motor',
    oQueE: 'O câmbio precisa saber do motor, do freio e do ABS. Sem a rede, ele trabalha no escuro.',
    causas: ['Alimentação do módulo.', 'Fio ou conector da rede CAN.', 'Sinal do acelerador que não chega do motor.'],
    confirma: ['Resolva a tensão e as falhas do motor primeiro, e leia de novo.'],
    evita: [nossa('Acessório instalado sem cortar o chicote original.')],
    fontes: ['om-dualogic'],
  },
};

// O guia do câmbio automatizado, que abre na ficha do carro: como funciona, o que é normal e como fazer durar.
// → { titulo, assuntos: [{ titulo, linhas, fontes }] } ou null. lido: o módulo respondeu, então o carro tem mesmo.
const COMO_FUNCIONA = ['É um câmbio manual com um robô que pisa na embreagem e troca a marcha por você.', 'Uma bomba elétrica faz pressão no óleo, válvulas empurram as peças e sensores contam onde cada uma parou.'];
export function sobreOCambio({ marca, modelo } = {}, lido = false) {
  const id = marca === 'Volkswagen' ? (/up!/.test(modelo ?? '') ? 'sq100' : 'imotion') : marca === 'Fiat' && (!modelo || MODELOS_DUALOGIC.test(modelo)) ? 'dualogic' : null;
  if (!id) return null;
  const s = SISTEMAS_DE_CAMBIO[id];
  const { uso, marchas, alimentacao, pressao, embreagem } = FAMILIAS;
  return {
    titulo: lido ? `Guia do câmbio ${s.nome}` : `Guia do câmbio ${s.nome}, se este carro tem`,
    assuntos: [
      { titulo: 'Como funciona', linhas: s.aviso ? [COMO_FUNCIONA[0], s.aviso] : COMO_FUNCIONA, fontes: s.fontes },
      ...(NORMAIS[id] ? [{ titulo: 'O que é normal', linhas: NORMAIS[id], fontes: ['cab-dualogic', 'om-automatizados', 'om-fluido'] }] : []),
      { titulo: 'Para durar mais', linhas: [...uso.evita, marchas.evita[0], ...alimentacao.evita, ...(s.aviso ? [] : pressao.evita), embreagem.evita[1]], fontes: ['cb-uso', 'om-dualogic', 'cab-dualogic', 'om-fluido'] },
    ],
  };
}

// O que cada falha quer dizer. [o que o módulo viu, o que o carro faz, família]
// Vem da tabela do Dualogic e do GSR (O Mecânico, 26/03/2025). No I-Motion, do mesmo fabricante e com a mesma ideia, vale como conclusão nossa,
// menos onde há dado do Voyage do teste ou da apostila da Volkswagen (coluna `imotion`).
const DO_DUALOGIC = {
  P060C: ['processador principal com erro', 'as trocas são desligadas', 'modulo'],
  P081A: ['sinal que libera a partida', 'vai para o neutro', 'sinais'],
  P290A: ['alimentação dos sensores de posição e pressão fora da faixa', 'trocas lentas, no máximo 3ª', 'alimentacao'],
  P0560: ['bateria muito baixa, com a bomba desligada', 'trocas limitadas', 'alimentacao'],
  P0561: ['alimentação abaixo de 3 V', 'só neutro', 'alimentacao'],
  P0604: ['memória do módulo com erro', 'o módulo se desliga', 'modulo'],
  P0613: ['processador de segurança com erro', 'vai para o neutro depois de um tempo', 'modulo'],
  P0701: ['acionador das válvulas', 'as trocas são desligadas e o motor pode morrer', 'modulo'],
  P0703: ['interruptor do freio pela rede', 'com um só, anda normal; com os dois, no máximo 3ª', 'sinais'],
  P0710: ['sensor de temperatura', 'trocas estranhas enquanto esquenta', 'rotacao'],
  P0715: ['rotação de entrada do câmbio', 'no máximo 3ª; com outra falha, desliga as trocas', 'rotacao'],
  P0719: ['interruptor do freio pelo fio', 'com um só, anda normal; com os dois, no máximo 3ª', 'sinais'],
  P0720: ['velocidade sem sentido', 'usa outro sensor, ou desliga as trocas', 'rotacao'],
  P0725: ['rotação do motor sem sentido', 'trocas desligadas e neutro de emergência', 'rotacao'],
  P0750: ['corrente da válvula de engate 1', 'não arranca', 'marchas'],
  P0755: ['corrente da válvula de engate 2', 'não arranca', 'marchas'],
  P0780: ['uso demais, ou pedal segurado', 'muda as trocas para esfriar a bomba', 'uso'],
  P0805: ['circuito do sensor de posição da embreagem', 'as trocas são desligadas', 'embreagem'],
  P0806: ['segundo sensor da embreagem', 'as trocas são desligadas', 'embreagem'],
  P0807: ['posição da embreagem travada no meio', 'as trocas são desligadas', 'embreagem'],
  P0810: ['posição da embreagem sem coerência', 'as trocas são bloqueadas', 'embreagem'],
  P0817: ['relé depois da ignição', 'anda normal, se a rede informar', 'alimentacao'],
  P0820: ['interruptor da alavanca', 'só automático ou só as borboletas', 'sinais'],
  P0821: ['interruptor da alavanca', 'só automático ou só as borboletas', 'sinais'],
  P0822: ['interruptor da alavanca', 'só automático ou só as borboletas', 'sinais'],
  P0823: ['interruptor da alavanca', 'só automático ou só as borboletas', 'sinais'],
  P0825: ['alavanca com defeito ou segurada por mais de 72 s', 'anda, mas sem ré', 'sinais'],
  P0880: ['5 V do módulo fora', 'trocas desligadas e o motor pode morrer', 'alimentacao'],
  P0881: ['12 V do módulo fora', 'trocas desligadas e o motor pode morrer', 'alimentacao'],
  P0900: ['sensor de seleção da marcha sem sentido', 'mais lento, no máximo 3ª', 'marchas'],
  P0902: ['tensão da válvula da embreagem fora do limite', 'trocas desligadas até desligar a chave', 'embreagem'],
  P0914: ['sensor de engate da marcha', 'mais lento, no máximo 3ª', 'marchas'],
  P0932: ['sinal do sensor de pressão', 'no máximo 3ª', 'pressao'],
  P0933: ['relé da bomba colado, pressão demais', 'o módulo baixa a pressão mínima', 'pressao'],
  P0942: ['pressão baixa ou bomba quente', 'as trocas podem desligar', 'pressao'],
  P0945: ['relé da bomba em curto', 'as trocas são desligadas', 'pressao'],
  P1215: ['aviso da porta do motorista', 'vai para N depois de um tempo parado', 'sinais'],
  P1749: ['borboletas do volante', 'as borboletas param', 'sinais'],
  P2712: ['perde pressão demais com a bomba parada', 'a bomba se desliga até esfriar', 'pressao'],
  P2900: ['tecla Sport presa', 'fica sem o modo Sport', 'sinais'],
  P2901: ['acumulador descarrega rápido demais', 'a bomba liga toda hora', 'pressao'],
  P2903: ['aviso do acelerador não chega', 'as trocas são desligadas', 'rede'],
  P2904: ['embreagem acima de 250 °C, ou acoplou errado', 'repete a troca ou desliga', 'uso'],
  P2905: ['marcha escapa ou entra tarde', 'repete a troca ou bloqueia', 'marchas'],
  P2906: ['o motor não deu a força pedida', 'falta de força', 'rede'],
  P2907: ['o motor deu força demais', 'trancos', 'rede'],
  P2908: ['embreagem acoplou de repente', 'as trocas são desligadas', 'embreagem'],
  P2909: ['a troca falhou, por óleo ou mecânica', 'tenta de novo, mais devagar', 'marchas'],
  U1700: ['o módulo do câmbio saiu da rede', 'usa valores padrão ou desliga as trocas', 'rede'],
  U1701: ['o módulo do câmbio saiu da rede', 'usa valores padrão ou desliga as trocas', 'rede'],
};
// Só do I-Motion: visto no Voyage do teste (P175D) ou de texto público (ver src/codigos.js).
const DO_IMOTION = {
  P175D: ['a embreagem não ficou onde o módulo mandou', 'dá "Falha no sistema" no engate e pode não sair do lugar', 'embreagem'],
  P175F: ['ponto de contato da embreagem', 'trancos na saída', 'embreagem'],
  P060A: ['o módulo acusou erro nele mesmo', 'pode não mudar nada, se ficou só guardada', 'modulo'],
  P1779: ['rotação de entrada do câmbio', 'no máximo as primeiras marchas', 'rotacao'],
};
// Códigos que não estão nas tabelas acima: a família sai da faixa da norma SAE.
const POR_FAIXA = [
  [/^P056/, 'alimentacao'], [/^P06/, 'modulo'], [/^P07(0[3-9])|^P08[12]/, 'sinais'], [/^P07(1|2)/, 'rotacao'], [/^P07[3-9]/, 'marchas'],
  [/^P080|^P090[0-3]/, 'embreagem'], [/^P090[4-9]|^P091/, 'marchas'], [/^P08[4-7]|^P093|^P094/, 'pressao'], [/^U/, 'rede'],
];

// → { viu, efeito, familia, certeza } ou null, se não é código de câmbio conhecido. certeza: 'fato' ou 'nossa'.
export function falhaDoCambio(codigo, sistema = null) {
  const c = String(codigo).slice(0, 5).toUpperCase();
  const daVW = sistema !== 'dualogic' ? DO_IMOTION[c] : null;
  const linha = daVW ?? DO_DUALOGIC[c];
  const familia = linha?.[2] ?? POR_FAIXA.find(([r]) => r.test(c))?.[1] ?? null;
  if (!familia) return null;
  return { viu: linha?.[0] ?? null, efeito: linha?.[1] ?? null, familia, certeza: linha && !daVW && sistema === 'dualogic' ? 'fato' : 'nossa' };
}
export const CODIGOS_DO_CAMBIO = [...Object.keys(DO_DUALOGIC), ...Object.keys(DO_IMOTION)];

// Recalls já feitos do Dualogic. O número do chassi a página não guarda: quem confere é a consulta oficial, grátis.
export const RECALLS_DUALOGIC = [
  { carros: /Linea|Punto|Idea|Palio|Siena|Bravo|Weekend|Strada/, anos: [2014, 2015], texto: 'Atuador da embreagem: carros feitos de julho a novembro de 2014.', fonte: 'recall-atuador' },
  { carros: /Argo|Cronos|Siena|Mobi|Palio|Strada|Uno|Weekend/, anos: [2017, 2019], texto: 'Vai sozinho para o neutro (sensor de seleção): 11.669 carros de 2017 a 2019.', fonte: 'recall-neutro' },
  { carros: /Palio|Siena|Strada|Uno|Punto|Idea|Linea|Bravo|Weekend/, anos: [2012, 2014], texto: 'Desgaste da 1ª marcha: cerca de 81 mil carros de 2012 a 2014, manuais e Dualogic.', fonte: 'recall-primeira' },
];
export const recallsDoCarro = ({ modelo, ano } = {}) => RECALLS_DUALOGIC.filter((r) => modelo && ano && r.carros.test(modelo) && ano >= r.anos[0] && ano <= r.anos[1]);

// Último ano-modelo com I-Motion. A linha 2018 do Voyage já saiu sem ele (car.blog.br, 10/2017), o Gol e o Voyage 2019 ganharam o automático de 6
// marchas (Mecânica Online, 07/2018), e o up!, o último de todos, perdeu na linha 2020 (Motor Show, 05/2019). No Polo, o de 2014 foi o último dessa geração.
export const ULTIMO_IMOTION = [[/\bGol\b|Voyage/, 2018], [/Fox|up!/, 2019], [/\bPolo\b/, 2014]]; // \b: Golf não é Gol
export const MODELOS_DUALOGIC = /Stilo|Linea|Bravo|Punto|Idea|Palio|Siena|Strada|Uno|Mobi|Argo|Cronos/;
