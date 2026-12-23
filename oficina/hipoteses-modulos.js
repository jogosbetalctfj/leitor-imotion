// As causas que partem dos outros módulos: ABS, airbag e direção. O que cada prova faz está explicado em hipoteses.js.
// Aqui a regra não é o número do código, porque cada marca numera do seu jeito: quem diz o assunto dele é saber/modulos.js.
import { emFrase, volts } from './formato.js';
import { nossa } from './saber/causas.js';
import { doModulo, ehDoFio, RODAS } from './saber/modulos.js';

const doAssunto = (s, ...assuntos) => s.outros.filter((f) => f.alerta && assuntos.includes(f.assunto));
const so = (falhas) => new RegExp(`^(${falhas.map((f) => f.codigo).join('|')})$`); // só estes códigos, e nenhum quando a lista é vazia
const doFio = (falhas) => falhas.some((f) => f.defeitos.some(ehDoFio));
const rodasRuins = (s) => RODAS.filter((roda) => doAssunto(s, 'r').some((f) => f.roda === roda));
const semTensao = (s) => ['descarregada', 'baixa', 'sem carga'].includes(s.ex.tensao?.estado);
// O que a bateria fraca explica sozinha nos outros módulos: a própria falta de tensão e várias rodas ao mesmo tempo. Uma roda só, não.
export const porFaltaDeTensao = (s) => so([...doAssunto(s, 't'), ...(rodasRuins(s).length > 1 ? doAssunto(s, 'r') : [])]);

// ---------- quem sumiu da rede ----------
const SUMIU = { U0101: 'câmbio', U0121: 'ABS', U0129: 'ABS', U0131: 'direção', U0140: 'carroceria', U0146: 'central de rede', U0151: 'airbag', U0155: 'painel', U0164: 'ar-condicionado' };
const acusados = (s) => [...new Set([...s.codigos, ...s.outros.filter((f) => f.alerta).map((f) => f.codigo)].map((c) => SUMIU[c]).filter(Boolean))];
// Acusado pelos outros e procurado nesta leitura: calou ou respondeu?
export const sumidos = (s) => acusados(s).filter((nome) => s.calados.has(nome));
export const voltaram = (s) => acusados(s).filter((nome) => s.respondeu.has(nome));
// Quantos módulos reclamam da mesma falta. O motor conta: a lista dele é a do OBD padrão.
export function testemunhas(s) {
  const de = (c) => [...(s.codigos.includes(c) ? ['motor'] : []), ...(s.outros.find((f) => f.codigo === c)?.modulos ?? [])];
  return Object.keys(SUMIU).map(de).reduce((a, b) => (b.length > a.length ? b : a), []);
}

export const HIPOTESES_DOS_MODULOS = [
  // ---------- ABS ----------
  {
    id: 'sensor-roda', sistema: 'abs', titulo: (s) => `Sensor do ABS da roda ${rodasRuins(s)[0]}, ou o fio dele`,
    julgar(s, p) {
      const falhas = doAssunto(s, 'r');
      if (rodasRuins(s).length !== 1) return;
      p.codigo(so(falhas), 5, 'só esta roda perdeu o sinal');
      if (doFio(falhas)) p.a(1, 'O módulo diz que o defeito é elétrico: sensor, conector ou fio.');
      p.efeito(/^P050[0-3]|^U04(15|18)/, 'sem o sinal de uma roda, o ABS se desliga, e quem usa a velocidade dele reclama');
      if (semTensao(s)) p.contra(1, 'A tensão está baixa, e isso também acusa sensor bom.');
      p.falta('A velocidade das quatro rodas no scanner, com o carro andando: a ruim marca diferente das outras.');
    },
    porque: 'Fio machucado, água no conector, roda dentada suja ou quebrada, ou rolamento montado errado.',
    teste: 'Olhe o fio, o conector e a roda dentada. Ignição ligada e conector solto: chegam perto de 12 V? Se os dois sensores do eixo são iguais, troque de lado. O defeito mudou de roda? É o sensor.',
    cadeia: () => ['O sensor deixa de contar o giro da roda', 'O módulo não sabe se ela travou', 'O ABS e o controle de estabilidade se desligam', 'A luz acende no painel'],
    evita: ['Nada de jato de alta pressão perto das rodas.', nossa('Em troca de freio, rolamento e amortecedor, peça cuidado com o fio do sensor.')],
    naoGaste: 'Não troque o módulo do ABS por causa de uma roda só.',
    fontes: ['om-argo-abs', 'ntk-abs', 'gp-renegade'],
  },
  {
    id: 'varias-rodas', sistema: 'abs', antes: true, titulo: 'Alimentação do ABS, antes dos sensores',
    julgar(s, p) {
      const rodas = rodasRuins(s);
      if (rodas.length < 2) return;
      p.codigo(so(doAssunto(s, 'r')), rodas.length > 2 ? 5 : 3, `${rodas.length} rodas sem sinal ao mesmo tempo. O que elas têm em comum é o módulo, a alimentação e o terra dele`);
      if (semTensao(s)) p.a(2, 'A tensão está baixa: ela sozinha faz isso.');
      p.efeito(/^P050[0-3]|^U04(15|18)/, 'sem o sinal das rodas, o ABS se desliga, e quem usa a velocidade dele reclama');
      p.falta('O freio, o rolamento ou a suspensão foram mexidos há pouco nessas rodas?');
    },
    porque: 'Sensores bons não costumam morrer no mesmo dia. Bateria fraca, fusível, terra ou água no conector do módulo derruba todos de uma vez.',
    teste: 'Bateria boa e leia de novo. Se fica: os fusíveis do ABS, o terra e o conector do módulo. Só depois, sensor por sensor.',
    evita: ['Bateria fraca acende várias luzes de uma vez: cuide dela antes de procurar o resto.', nossa('Não lave o cofre do motor com jato em cima dos conectores.')],
    naoGaste: 'Não compre os sensores de uma vez: um defeito só pode acusar todos.',
    fontes: ['gp-renegade', 'ntk-abs'],
  },
  {
    id: 'bomba-abs', sistema: 'abs', titulo: 'Bomba ou relé do ABS: o fusível e a alimentação antes',
    julgar(s, p) {
      const falhas = doAssunto(s, 'b');
      if (!falhas.length) return;
      p.codigo(so(falhas), 5, 'o módulo não consegue acionar a bomba ou as válvulas');
      if (doFio(falhas)) p.a(1, 'O módulo diz que o defeito é elétrico.');
      if (semTensao(s)) p.a(1, 'A tensão está baixa, e a bomba puxa muita corrente.');
      p.falta('A tensão que chega ao conector do ABS, com a bomba ligada pelo scanner.');
    },
    porque: 'A bomba puxa muita corrente: fusível queimado, mau contato ou terra ruim já bastam para ela parar.',
    teste: 'O fusível grande do ABS, na caixa do motor, e a tensão que chega ao módulo. No up!, é o F5, de 40\u00a0A.',
    cadeia: () => ['A corrente não chega inteira à bomba', 'Ela não gira no teste que o módulo faz', 'O módulo desliga o ABS', 'A luz acende no painel'],
    evita: [nossa('Troque o fluido de freio no prazo do manual: fluido com água enferruja a bomba e as válvulas.')],
    naoGaste: 'O conjunto do ABS é caro. Prove primeiro que a tensão chega nele.',
    fontes: ['ecu-up-abs'],
  },
  {
    id: 'pedal-freio', sistema: 'freio', titulo: 'Interruptor do pedal do freio',
    julgar(s, p) {
      p.codigo(/^P0504|^P057[1-3]|^P07(03|19|24)/, 4, 'o aviso do pedal não chega como devia');
      const falhas = doAssunto(s, 'i');
      if (falhas.length) p.codigo(so(falhas), 5, 'o ABS não recebe o aviso do pedal como devia');
      p.falta('As três luzes de freio acendem quando alguém pisa?');
    },
    porque: 'Interruptor desregulado ou gasto. Ele avisa a injeção, o câmbio, o ABS e as luzes de trás.',
    teste: 'Alguém pisa no pedal, e você olha as três luzes de freio. Depois, os contatos do interruptor com o multímetro.',
  },
  {
    id: 'angulo-volante', sistema: 'abs', titulo: 'Sensor do volante sem calibração',
    julgar(s, p) {
      const falhas = doAssunto(s, 'g');
      if (!falhas.length) return;
      p.codigo(so(falhas), 4, 'o controle de estabilidade não acredita no volante, ou no giro do carro');
      p.falta('O alinhamento, a direção ou a bateria foram mexidos há pouco?');
    },
    porque: 'O controle de estabilidade compara para onde o volante aponta com o giro do carro. Quem mexe no alinhamento ou na direção precisa calibrar esse sensor.',
    teste: 'Carro em linha reta e volante reto: no scanner, o ângulo deve ficar perto de zero. Se não fica, calibre antes de trocar peça.',
    evita: ['No fim do alinhamento, peça a calibração do sensor do volante.'],
    naoGaste: 'Calibrar custa menos que o sensor: comece por aí.',
    fontes: ['ob-angulo'],
  },

  {
    id: 'tensao-modulo', sistema: 'bateria', titulo: (s) => `Tensão que chega ao módulo ${doModulo(doAssunto(s, 't')[0].modulos[0])}: fusível, terra ou conector`,
    julgar(s, p) {
      const falhas = doAssunto(s, 't');
      if (!falhas.length || semTensao(s)) return; // com a bateria fraca agora, a causa é ela
      p.codigo(so(falhas), 4, 'o módulo acusa tensão fora do normal');
      if (['boa', 'carregando'].includes(s.ex.tensao?.estado)) p.a(1, `Na tomada a tensão está boa (${volts(s.volts)}). O que falta deve se perder no caminho.`);
      p.falta('A tensão no conector do módulo, comparada com a da bateria.');
    },
    porque: 'Fusível, fio ou terra com mau contato. Ou a bateria que caiu só na partida, ou o alternador que passou do ponto na estrada.',
    teste: 'Meça no conector do módulo, com a chave ligada, e compare com a bateria. Chega menos? Procure o fusível, o terra e o conector.',
  },

  // ---------- airbag: a página aponta o circuito, e o conserto é de profissional ----------
  {
    id: 'airbag-volante', sistema: 'airbag', titulo: 'Cinta do volante: o cabo do airbag do motorista',
    julgar(s, p) {
      const falhas = doAssunto(s, 'a');
      if (!falhas.length) return;
      p.codigo(so(falhas), 5, 'o circuito do airbag do volante está fora do normal');
      if (falhas.some((f) => f.defeitos.some((t) => t === '13' || t === '15'))) p.a(1, 'O módulo diz que o circuito está aberto: é o que a cinta gasta faz.');
      p.falta('A buzina ou os botões do volante também falham? Costumam passar pela mesma cinta.');
    },
    porque: 'Um cabo enrolado leva o sinal até o volante, que gira. Com o tempo ele gasta, e a resistência sobe.',
    teste: 'A resistência do circuito do motorista, medida pelo scanner do sistema: alta ou aberta, é a cinta. Compare antes de comprar.',
    cadeia: () => ['O volante gira, e a cinta enrola e desenrola', 'O cabo dela se rompe por dentro', 'O módulo não enxerga o airbag', 'A luz acende, e ele pode não disparar na batida'],
    fontes: ['om-cinta', 'om-airbag'],
  },
  {
    id: 'airbag-passageiro', sistema: 'airbag', titulo: 'Conector ou fio do airbag do passageiro',
    julgar(s, p) {
      const falhas = doAssunto(s, 'p');
      if (!falhas.length) return;
      p.codigo(so(falhas), 4, 'o circuito do airbag do passageiro está fora do normal');
      p.falta('O painel ou o console foram desmontados há pouco?');
    },
    porque: 'Vibração e oxidação afrouxam os conectores entre a bolsa e o módulo.',
    teste: 'O profissional desliga a bateria, espera e confere o conector da bolsa e o do módulo. Num Kia Ceed da HELLA, era o do módulo, embaixo do apoio de braço.',
    fontes: ['hella-ceed', 'om-airbag'],
  },
  {
    id: 'airbag-banco', sistema: 'airbag', titulo: 'Conector do cinto ou do airbag, embaixo do banco',
    julgar(s, p) {
      const falhas = doAssunto(s, 'l', 'c', 'o');
      if (!falhas.length) return;
      p.codigo(so(falhas), 4, 'o circuito do cinto, do airbag lateral ou do sensor do banco está fora do normal');
      if (falhas.some((f) => f.assunto === 'l')) p.falta('Airbag de cortina fica no teto: se o código é dele, o conector é outro.');
      p.falta('O banco foi tirado ou lavado há pouco?');
    },
    porque: 'O banco vai e volta, e o conector embaixo dele afrouxa ou oxida.',
    teste: 'O profissional desliga a bateria, espera e só então abre o conector: limpo, firme e bem travado? Na HELLA, o caso do Vectra se resolveu nele, sem peça nova.',
    fontes: ['hella-airbag', 'om-airbag'],
  },
  {
    id: 'airbag-batida', sistema: 'airbag', titulo: 'Fio do sensor de batida, antes do sensor',
    julgar(s, p) {
      const falhas = doAssunto(s, 'x');
      if (!falhas.length) return;
      p.codigo(so(falhas), 4, 'o módulo não enxerga um sensor de batida');
      p.falta('Houve batida, funilaria ou troca de porta desse lado?');
    },
    porque: 'O sensor fica na coluna, na porta ou na frente do carro, e o fio até ele sofre.',
    teste: 'Meça a continuidade do fio mexendo no chicote: num caso real, o sinal sumia só quando o chicote se movia.',
    naoGaste: 'Numa Strada 2021 trocaram dois sensores, e o defeito era o fio. E não mexa em casa: o airbag dispara com explosivo.',
    fontes: ['ob-strada-airbag'],
  },

  // ---------- direção ----------
  {
    id: 'direcao-eletrica', sistema: 'direcao', titulo: 'Direção elétrica: tensão e conectores antes do motor dela',
    julgar(s, p) {
      const falhas = s.outros.filter((f) => f.alerta && f.modulos.includes('direção') && !f.codigo.startsWith('U') && !f.assunto);
      if (!falhas.length) return;
      p.codigo(so(falhas), 4, 'o módulo da direção acusou a falha');
      if (semTensao(s)) p.a(2, 'A tensão está baixa: é a causa mais comum da direção que desliga.');
      p.falta('A direção fica pesada o tempo todo, ou só de vez em quando?');
    },
    porque: 'Bateria ou alternador fraco, mau contato no sensor que mede a força da sua mão, ou motor da direção gasto.',
    teste: 'Tensão na bateria com o motor ligado e o volante girando. Depois, os conectores do módulo e do sensor de torque.',
    fontes: ['om-eps'],
  },
];

// A frase das testemunhas: "3 módulos reclamam da mesma falta: motor, painel e direção."
export const fraseDasTestemunhas = (quem) => `${quem.length} módulos reclamam da mesma falta: ${emFrase(quem)}.`;
