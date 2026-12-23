// As causas que a página sabe reconhecer. Cada uma olha a leitura inteira e junta o que aponta para ela e o que pesa contra.
// Regra da casa (23/12/2026): o diagnóstico só começa a partir de um alerta, ou do que a pessoa contar depois. Por isso as provas são de dois tipos.
// Abrem a causa:
//   p.codigo(regra, peso, frase)      falha gravada, que fica explicada por esta causa
//   p.alerta(exame, peso, frase)      medida em vermelho no levantamento
//   p.queixa(sintoma, peso, frase)    sintoma que a pessoa marcou depois da leitura
//   p.contou(peso, frase)             outra resposta dela
// Só dão ou tiram peso de uma causa já aberta:
//   p.a(peso, frase)                  observação
//   p.sintoma(sintoma, peso, frase)   sintoma que combina, mas que sozinho não aponta para cá
//   p.efeito(regra, frase, exame)     falha (ou medida) que é consequência desta causa
//   p.contra(peso, frase)             pesa contra
// E p.falta(frase) = o que confirmaria.
//
// Os pesos são nossos, tirados do caderno de dicas e das fontes de saber/causas.js: nenhum mecânico conferiu ainda.
// O resultado sai sempre como conclusão da página, com o teste que confirma antes de comprar peça.
// titulo, porque, teste, cadeia e pare podem depender da leitura. pare: não rodar com o carro. antes: resolve-se primeiro, porque confunde o resto.
// Cada regra de código foi conferida título por título contra a lista da norma (SAE J2012): ver test/oficina-saber.test.mjs.
import { comSinal, emFrase, maiuscula, minuscula, num, volts } from './formato.js';
import { fraseDasTestemunhas, HIPOTESES_DOS_MODULOS, porFaltaDeTensao, sumidos, testemunhas, voltaram } from './hipoteses-modulos.js';
import { FAMILIAS, falhaDoCambio } from './saber/cambio.js';

const POBRE = /^P0(171|174)|^P2(177|179|187|189|191|193)|^P209[68]/;
const RICA = /^P0(172|175)|^P2(178|180|188|190|192|194)|^P209[79]/;
export const MISTURA = /^P017[0-5]|^P2(17[7-9]|180|18[7-9]|19[0-4])|^P209[6-9]/;
const VAZA_AR = /^P2(279|28[0-2])/;
const QUEIMA = /^P03(0\d|1[0-46]|63)/; // P0315 é outra coisa: a central ainda não aprendeu o giro do motor
const CATALISADOR = /^P04[23][0-3]/;
const AQUECEDOR = /^P00(3[0-2]|3[6-8]|4[2-4]|5\d|6[0-4])|^P01(35|41|47|55|61|67)/;
const SONDA = /^P004[01]|^P01(3[0-46-9]|4[02-6]|5[0-46-9]|6[02-6])|^P2(19[5-8]|23[1-9]|24\d|25[0-6]|27[0-8]|29[78]|41[4-7]|62[6-9]|63[01])|^P2A0[0-5]/;
const PURGA = /^P04(41|4[3-5]|5[89]|6[5-9]|9[67])/;
const PEDAL = /^P012[0-4]|^P022\d|^P21(09|1[3-7]|2\d|3\d|40|6[3-8])/;
const LIMITADO = /^P21(0[4-6]|10)/;
const ROTACAO = /^P03(2[0-3]|3[5-9]|8[5-9])/;
const FASE = /^P03(4\d|6[5-9]|9[0-4])/;
const COMANDO = /^P00(1[0-5]|2\d|7[5-9]|8[0-6])|^P20(8[89]|9[0-5])|^P26(4[5-9]|5\d|6[0-4])/;
const VENTOINHA = /^P048[0-5]|^P049[3-5]|^P052[6-9]|^P069[1-6]/;
const ARLA = /^P20(3[7-9A-F]|4[\dF]|5\d|6[0-4]|7F|A1|B[9A-F]|C0|E[89EF]|F[45])/;
const NOX = /^P22([01]\d|2[0-5]|9[EF])/;
const FULIGEM = /^P200[23]|^P24(4[AB]|58|59|6[345])/;
// Os códigos de um cilindro: a bobina dele, o circuito do bico dele e a conta de equilíbrio (P0263, P0266… de três em três).
const bobinaDo = (c) => new RegExp(`^P0${350 + c}$|^P2(${[0, 1, 2].map((n) => 297 + 3 * c + n).join('|')})$`);
const BOBINA = /^P03(5\d|6[0-2])|^P23([0-2]\d|3[0-5])/;
const EQUILIBRIO = /^P02(63|66|69|72|75|78|81|84|87|90|93|96)/;
const BICO = /^P02(0\d|1[0-2])|^P02(6[124578]|7[0134679]|8[023568]|9[1245]|89)/;

const fora = (s) => (s.ajuste === null ? 0 : s.ajuste);
const temPobre = (s) => s.tem(POBRE) || fora(s) > 10;
const temRica = (s) => s.tem(RICA) || fora(s) < -10;
const porCento = (v) => `${comSinal(v)}%`;

// Mistura fora do lugar, no código ou na correção que a central está fazendo.
function pobre(s, p, peso) {
  p.codigo(POBRE, peso, 'mistura pobre, ar demais ou combustível de menos');
  if (fora(s) > 20) p.alerta('mistura', s.tem(POBRE) ? 2 : peso, `A central põe ${porCento(s.ajuste)} de combustível para compensar. O normal é até 10%.`);
  else if (fora(s) > 10) p.a(1, `A central põe ${porCento(s.ajuste)} de combustível para compensar.`);
  if (s.queimaRuim) p.contra(2, 'Falha de queima também faz a sonda ler pobre. Conserte ela primeiro e leia de novo.');
}
function rica(s, p, peso) {
  p.codigo(RICA, peso, 'mistura rica, combustível demais');
  if (fora(s) < -20) p.alerta('mistura', s.tem(RICA) ? 2 : peso, `A central tira ${porCento(s.ajuste)} de combustível para compensar. O normal é até 10%.`);
  else if (fora(s) < -10) p.a(1, `A central tira ${porCento(s.ajuste)} de combustível para compensar.`);
}
const exame = (s, id) => s.ex[id]?.estado;
const soUmSemNumero = (s) => s.tem(/^P0314/) && !s.tem(/^P0300/);

export const HIPOTESES = [
  // ---------- energia: vem antes, porque bateria fraca inventa falha em todo lugar ----------
  {
    id: 'bateria', sistema: 'bateria', antes: true, titulo: 'Bateria fraca ou descarregada',
    julgar(s, p) {
      if (exame(s, 'tensao') === 'descarregada') p.alerta('tensao', 6, `Só ${volts(s.volts)} com a chave ligada. O esperado é 12 V ou mais.`);
      else if (exame(s, 'tensao') === 'baixa') p.a(3, `${volts(s.volts)} com a chave ligada: abaixo do esperado.`);
      p.codigo(/^P056[0-2]/, s.ligado === false ? 3 : 2, 'tensão baixa ou instável');
      if (['descarregada', 'baixa'].includes(exame(s, 'tensao'))) {
        p.efeito(/^U/, 'com pouca tensão, os módulos desligam no meio da conversa e reclamam uns dos outros');
        p.efeito(porFaltaDeTensao(s), 'com pouca tensão, o módulo acusa vários sensores bons de uma vez');
      }
      p.queixa('Não pega', 2, 'Ele não pega.');
      if (s.resp.parado === 'Sim') p.a(2, 'Ficou vários dias parado.');
      if (exame(s, 'tensao') === 'carregando') p.contra(4, `Com o motor ligado há ${volts(s.volts)}: o alternador está carregando.`);
      if (exame(s, 'tensao') === 'boa') p.contra(3, `A tensão com a chave ligada está boa: ${volts(s.volts)}.`);
      p.falta('Tensão nos polos com tudo desligado, e na hora da partida.');
    },
    porque: 'Carro parado ou pouco usado, acessório que gasta com o carro desligado, alternador que não recarrega ou bateria no fim da vida.',
    teste: 'Meça nos polos com tudo desligado: de 12,4 a 12,7 V. Na partida, não pode cair abaixo de 10 V.',
    cadeia: () => ['A bateria descarrega', 'A tensão cai na partida', 'Os computadores do carro erram a conta', 'Aparece falha onde não há peça ruim'],
  },
  {
    id: 'alternador', sistema: 'bateria', antes: true, titulo: (s) => (exame(s, 'tensao') === 'carga alta' ? 'Regulador do alternador: carga alta demais' : 'Alternador que não carrega'),
    julgar(s, p) {
      if (exame(s, 'tensao') === 'carga alta') p.alerta('tensao', 6, `${volts(s.volts)}. Acima de 15 V a carga está alta demais.`);
      if (exame(s, 'tensao') === 'sem carga') p.alerta('tensao', 6, `Só ${volts(s.volts)} com o motor ligado. O normal é de 13,8 a 14,5 V.`);
      if (exame(s, 'tensao') === 'sem carga') p.efeito(porFaltaDeTensao(s), 'com pouca tensão, o módulo acusa vários sensores bons de uma vez');
      if (exame(s, 'tensao') === 'carga baixa') p.a(2, `${volts(s.volts)} com o motor ligado: baixo.`);
      p.codigo(/^P056[0-3]|^P062[0-356]|^P250[0-4]/, 3, 'problema na carga da bateria');
      if (exame(s, 'tensao') === 'carregando') p.contra(4, `Na leitura ele carregava bem: ${volts(s.volts)}.`);
      if (s.ligado === false) p.contra(1, 'A leitura foi com o motor desligado: ligue e leia de novo.');
      p.falta('Tensão com o motor a 2.000 rpm, farol e ventilador ligados.');
    },
    porque: 'Correia do alternador frouxa, regulador ou escova gastos, ou cabo de carga ruim.',
    teste: 'Motor ligado, meça nos polos: de 13,8 a 14,5 V, sem cair com farol e ventilador ligados.',
    cadeia: (s) => (exame(s, 'tensao') === 'carga alta'
      ? ['O regulador perde o controle', 'A tensão passa de 15 V', 'A bateria ferve e as lâmpadas queimam', 'Os módulos do carro se estragam']
      : ['O alternador não repõe a carga', 'O carro anda gastando a bateria', 'A tensão cai e surgem falhas em vários sistemas', 'O motor apaga ou não pega mais']),
  },

  // ---------- temperatura: a que quebra o motor ----------
  {
    id: 'ferveu', sistema: 'arrefecimento', antes: true, pare: true, titulo: 'Motor esquentando além do ponto',
    julgar(s, p) {
      if (exame(s, 'agua') === 'ferveu') p.alerta('agua', 7, `A água está em ${num(s.agua)}°C. O normal vai até uns 107°C.`);
      else if (exame(s, 'agua') === 'no limite') p.a(2, `A água está em ${num(s.agua)}°C, perto do limite.`);
      p.codigo(/^P0217|^P0298/, 5, 'superaquecimento');
      if (s.noRetrato(0x05) > 110 && s.noRetrato(0x05) < 140) p.a(3, `Quando a falha apareceu, a água estava em ${num(s.noRetrato(0x05))}°C.`);
      p.queixa('Esquentando', 3, 'Ele esquenta.');
      if (s.resp.completaAgua === 'Sim') p.a(2, 'Você completa a água: tem vazamento.');
      p.falta('Eletroventilador ligando sozinho, e o sistema segurando pressão sem vazar.');
    },
    porque: 'Vazamento, eletroventilador que não liga, válvula termostática presa fechada, bomba-d’água gasta ou radiador entupido.',
    teste: 'Com o motor frio, veja o nível do reservatório. Depois ligue e espere: o eletroventilador tem que entrar antes de a água passar de uns 105°C.',
    cadeia: () => ['Falta água, ou ela não circula', 'O calor não sai do motor', 'A junta do cabeçote empena ou queima', 'O conserto fica muito mais caro'],
  },
  {
    id: 'ventoinha', sistema: 'arrefecimento', antes: true, pare: (s) => exame(s, 'agua') === 'ferveu', titulo: 'Eletroventilador: motor, relé ou fio',
    julgar(s, p) {
      p.codigo(VENTOINHA, 5, 'defeito no circuito do ventilador do radiador');
      if (exame(s, 'agua') === 'ferveu') p.alerta('agua', 3, `Com a água em ${num(s.agua)}°C, ele já tinha que estar ligado.`);
      p.sintoma('Esquentando', 2, 'Ele esquenta.');
      p.falta('Ligado direto na bateria, o ventilador gira?');
    },
    porque: 'Fusível queimado, relé que não fecha, conector derretido ou o motor do ventilador, que gastou.',
    teste: 'Com o motor ligado, ligue o ar-condicionado: na maioria dos carros o ventilador entra logo. Não entrou? Fusível e relé primeiro, e só depois o motor dele.',
    cadeia: () => ['O ventilador deixa de ligar', 'No trânsito parado, falta vento no radiador', 'A água passa do ponto', 'A junta do cabeçote empena ou queima'],
  },
  {
    id: 'termostatica', naoGaste: null, sistema: 'arrefecimento', titulo: 'Válvula termostática presa aberta, ou retirada',
    julgar(s, p) {
      p.codigo(/^P012[568]/, 5, 'o motor não chega na temperatura');
      if (exame(s, 'agua') === 'não esquenta') p.alerta('agua', 5, `Esperei o motor esquentar, e ele parou em ${num(s.espera.ate)}°C.`);
      else if (exame(s, 'agua') === 'demora') p.a(3, `Depois de ${num(s.minutos)} minutos ligado, a água só chegou a ${num(s.agua)}°C.`);
      if (['não esquenta', 'demora'].includes(exame(s, 'agua'))) p.queixa('Gastando muito', 2, 'Ele gasta muito, e motor frio pede mais combustível.');
      p.falta('O radiador fica frio até a válvula abrir? Se esquenta junto com o motor, ela está aberta.');
    },
    porque: 'A válvula cansou aberta, ou alguém tirou achando que ajuda. Sem ela, o motor roda frio, gasta mais e se desgasta mais.',
    teste: 'Da partida a frio, ponha a mão na mangueira do radiador: fica fria por alguns minutos e esquenta de uma vez.',
    cadeia: () => ['A válvula fica aberta', 'A água passa direto pelo radiador', 'O motor não esquenta', 'A central manda mais combustível, e ele gasta mais'],
  },
  {
    id: 'sensor-agua', naoGaste: null, sistema: 'temperatura', titulo: 'Sensor de temperatura da água, ou o fio dele',
    julgar(s, p) {
      if (exame(s, 'agua') === 'sensor aberto') p.alerta('agua', 6, 'O sensor marca −40°C: é o que aparece com o fio aberto.');
      if (exame(s, 'agua') === 'sensor em curto') p.alerta('agua', 5, `O sensor marca ${num(s.agua)}°C: é sinal de curto no fio ou no sensor.`);
      p.codigo(/^P011[5-9]|^P218[2-6]/, 5, 'defeito no circuito desse sensor');
      p.efeito(RICA, 'com a temperatura errada, a central erra a dose de combustível', fora(s) < 0 ? 'mistura' : null);
      p.efeito(/^P012[568]|^P048[0-5]/, 'sem a temperatura certa, a central não sabe se o motor esquentou');
      p.falta('Solte o conector e leia de novo: se o valor muda, o fio está bom e o sensor não.');
    },
    porque: 'Conector solto ou oxidado, fio partido ou sensor queimado.',
    teste: 'Olhe o conector do sensor antes de comprar a peça: solte, limpe, encaixe e leia de novo.',
    cadeia: () => ['O fio do sensor se parte ou oxida', 'A central acha que o motor está gelado', 'Manda combustível a mais', 'O carro gasta, falha e suja as velas'],
  },
  {
    id: 'sensor-ar', naoGaste: null, sistema: 'temperatura', titulo: 'Sensor de temperatura do ar, ou o fio dele',
    julgar(s, p) {
      if (['sensor aberto', 'sensor em curto'].includes(exame(s, 'ar'))) p.alerta('ar', 5, `O sensor marca ${num(s.v(0x0f)).replace('-', '−')}°C: fio ou sensor com defeito.`);
      p.codigo(/^P011[0-4]|^P009[5-9]/, 5, 'defeito no circuito desse sensor');
      p.falta('Em muitos carros ele fica dentro do MAP ou do MAF: a peça é uma só.');
    },
    porque: 'Conector solto ou oxidado, fio partido ou sensor queimado.',
    teste: 'Conector primeiro. Com o motor frio, ele tem que marcar quase igual ao sensor da água.',
  },

  // ---------- queima ----------
  {
    id: 'um-cilindro', sistema: 'ignicao', titulo: (s) => `Vela, cabo ou bobina do cilindro ${s.cilindro}`,
    julgar(s, p) {
      if (!s.cilindro || s.diesel) return; // diesel não tem vela de ignição: ver bico-diesel
      const c = s.cilindro;
      if (s.cilindros.length) p.codigo(QUEIMA, 5, `só o cilindro ${c} falha. É peça dele, não um problema geral`);
      else p.codigo(QUEIMA, 3, 'a queima falha');
      p.codigo(bobinaDo(c), 4, `a bobina do cilindro ${c} também acusou o circuito`);
      if (s.contagem) p.a(2, `O próprio carro contou ${num(s.contagem.n)} falhas nesse cilindro${s.contagem.outros <= 5 ? ' e quase nenhuma nos outros' : ''}.`);
      p.efeito(POBRE, 'o que não queima sai com oxigênio, e a sonda lê como mistura pobre', fora(s) > 0 ? 'mistura' : null);
      p.efeito(CATALISADOR, 'o combustível cru esquenta e estraga o catalisador');
      p.queixa('Falhando', 1, 'Ele falha.');
      if (s.disse('quando', 'Acelerando')) p.a(1, 'Falha mais acelerando, quando a faísca é mais exigida.');
      if (s.resp.velas === 'Não') p.a(1, 'As velas não foram trocadas há pouco.');
      if (s.bico === c) p.contra(4, 'O bico desse cilindro acusou o circuito: comece por ele.');
      p.falta('Vela e bobina boas? Sobram o bico e a compressão desse cilindro.');
    },
    porque: 'Vela gasta pede mais tensão e, com o tempo, queima o cabo e a bobina. Trânsito parado gasta a vela antes do prazo do manual.',
    teste: (s) => `Troque a bobina do cilindro ${s.cilindro} com a do vizinho e leia de novo. A falha mudou de cilindro? É a bobina. Não mudou? Repita com a vela.`,
    cadeia: (s) => ['A vela se gasta', `Falta faísca no cilindro ${s.cilindro}`, 'O combustível sai sem queimar', ...(s.tem(POBRE) ? ['A sonda vê oxigênio sobrando e acusa mistura pobre'] : []), 'O catalisador esquenta e se estraga'],
  },
  {
    id: 'bobina-dupla', sistema: 'ignicao', titulo: (s) => `Bobina ou cabos dos cilindros ${emFrase(s.cilindros.map(String))}`,
    julgar(s, p) {
      if (!s.gemeos || s.diesel) return;
      p.codigo(QUEIMA, 6, `falham juntos os cilindros ${emFrase(s.cilindros.map(String))}, que em muitos motores dividem a mesma bobina`);
      p.codigo(BOBINA, 3, 'a bobina também acusou o circuito');
      p.efeito(POBRE, 'o que não queima sai com oxigênio, e a sonda lê como mistura pobre', fora(s) > 0 ? 'mistura' : null);
      p.efeito(CATALISADOR, 'o combustível cru esquenta e estraga o catalisador');
      p.falta('Confirme se neste motor os dois dividem a bobina (centelha perdida).');
    },
    porque: 'A bobina dupla dá faísca em dois cilindros ao mesmo tempo. Quando um lado dela falha, os dois falham juntos.',
    teste: 'Teste a faísca nos dois cabos. E troque a bobina antes de pôr central nova: num Gol 1.0, a bobina ruim queimou a central nova.',
    cadeia: (s) => ['A bobina dupla enfraquece', `Os cilindros ${emFrase(s.cilindros.map(String))} perdem a faísca juntos`, 'O combustível sai sem queimar', 'O catalisador esquenta e se estraga'],
    fontes: ['ob-ea111', 'om-vela-bobina'],
  },
  {
    id: 'velas', sistema: 'ignicao', titulo: (s) => (soUmSemNumero(s) ? 'Vela, cabo ou bobina de um cilindro' : 'Velas gastas: a falha é geral, não de um cilindro'),
    julgar(s, p) {
      if (s.diesel) return;
      if (s.queimaGeral) p.codigo(QUEIMA, 3, soUmSemNumero(s) ? 'um cilindro falha, e o carro não disse qual' : 'a queima falha em vários cilindros. A causa é comum a todos');
      else if (!s.queimaRuim && !s.cilindro && s.sintoma('Falhando')) p.queixa('Falhando', 1, 'Ele falha, e o carro não disse em qual cilindro.');
      else return;
      if (s.ajuste !== null && Math.abs(s.ajuste) <= 10) p.a(2, `A mistura está normal (${porCento(s.ajuste)}): sobra a faísca.`);
      if (temPobre(s) || temRica(s)) p.contra(1, 'A mistura também está fora: pode ser ela a causa.');
      if (s.resp.velas === 'Não') p.a(2, 'As velas não foram trocadas há pouco.');
      if (s.resp.velas === 'Sim') p.contra(3, 'As velas são novas.');
      if (s.disse('quando', 'Acelerando')) p.a(1, 'Falha mais acelerando.');
      p.efeito(CATALISADOR, 'o combustível cru esquenta e estraga o catalisador');
      p.falta('Tirar as velas e olhar a folga e a cor de cada uma.');
    },
    porque: 'Vela tem vida útil. No trânsito parado ela trabalha sem o carro andar, e acaba na metade do prazo.',
    teste: 'Tire as velas: eletrodo arredondado, folga grande ou trinca pedem jogo novo.',
    cadeia: () => ['As velas passam do prazo', 'A faísca fraca falha em vários cilindros', 'O combustível sai sem queimar', 'O catalisador esquenta e se estraga'],
  },
  {
    id: 'bico', sistema: 'combustivel', titulo: (s) => (s.bico ? `Bico injetor do cilindro ${s.bico}, ou o fio dele` : 'Bicos injetores, ou o fio deles'),
    julgar(s, p) {
      if (s.diesel) return;
      p.codigo(BICO, 5, 'defeito no circuito do bico');
      p.codigo(EQUILIBRIO, 4, 'um cilindro trabalha diferente dos outros');
      if (s.bico && s.cilindro === s.bico) p.efeito(QUEIMA, 'sem combustível, o cilindro não queima');
      p.falta('Há pulso no conector do bico? Sem pulso, o defeito é no fio ou na central.');
    },
    porque: 'Conector ou fio com defeito, bico entupido por combustível ruim ou tanque sujo, ou a bobina do bico queimada.',
    teste: 'Com a caneta de polaridade no conector do bico e o motor ligado, tem que piscar. Pisca e não injeta? É o bico.',
    fontes: ['ob-bico', 'ap-reserva'],
  },

  {
    id: 'reserva', naoGaste: null, sistema: 'combustivel', titulo: 'Tanque quase vazio quando falhou',
    julgar(s, p) {
      p.codigo(/^P0313/, 5, 'falhou com pouco combustível no tanque');
      p.efeito(QUEIMA, 'sem combustível, os cilindros falham');
      p.falta('A luz não volta com o tanque acima de um quarto.');
    },
    porque: 'Na reserva, a bomba puxa ar nas curvas e nas subidas, e também a sujeira do fundo do tanque.',
    teste: 'Abasteça e rode alguns dias antes de comprar peça. Voltou a falhar com o tanque cheio? Aí sim, procure a peça.',
    cadeia: () => ['O carro roda na reserva', 'Na curva ou na subida, a bomba puxa ar', 'Falta combustível por um instante', 'Os cilindros falham e a luz acende'],
    fontes: ['ap-reserva'],
  },

  // ---------- mistura ----------
  {
    id: 'ar-falso', sistema: 'pobre', titulo: 'Ar entrando onde não devia',
    julgar(s, p) {
      if (s.diesel || !(temPobre(s) || s.tem(VAZA_AR) || s.tem(/^P0068/))) return;
      p.codigo(VAZA_AR, 6, 'o próprio carro percebeu ar entrando fora do caminho');
      p.codigo(/^P0068/, 3, 'entra um ar que não combina com a abertura da borboleta');
      if (temPobre(s)) pobre(s, p, 3);
      if (s.temMAF) p.a(1, 'Este carro mede o ar no começo do caminho (MAF): o que entra depois não é contado.');
      else p.contra(1, 'Este carro mede o ar só pelo MAP, e aí a entrada de ar quase não mexe na correção.');
      if (s.tem(/^P218[79]/)) p.a(2, 'A mistura fica pobre na marcha lenta, quando um furo pesa mais.');
      if (exame(s, 'lenta') === 'alta') p.a(1, `A marcha lenta está alta: ${num(s.lentaQuente)} rpm.`);
      p.codigo(/^P0507/, 2, 'marcha lenta acima do esperado');
      p.falta('Compare a correção na marcha lenta e a 2.500 rpm: se melhora acelerando, é entrada de ar.');
    },
    porque: 'Mangueira de vácuo ressecada, junta do coletor ou o respiro do motor rachado pelo calor.',
    teste: 'Máquina de fumaça na admissão: ela sai pelo furo. Sem a máquina, procure mangueira rachada e chiado com o motor na lenta.',
    cadeia: () => ['Uma mangueira resseca e racha', 'Entra ar que ninguém mediu', 'A sonda acusa mistura pobre', 'A central compensa até não dar mais, e acende a luz'],
  },
  {
    id: 'pressao', naoGaste: null, sistema: 'combustivel', titulo: 'Pouca pressão de combustível: filtro ou bomba',
    julgar(s, p) {
      if (s.diesel) return;
      p.codigo(/^P0087/, 6, 'pressão de combustível baixa');
      p.codigo(/^P019[0-4]/, 3, 'defeito no sensor de pressão do combustível');
      p.codigo(/^P00(89|9[0-2])/, 4, 'o regulador de pressão do combustível não responde');
      p.codigo(/^P023[0-3]|^P062[7-9]|^P263[2-6]/, 4, 'defeito no circuito da bomba de combustível');
      if (temPobre(s)) {
        pobre(s, p, 3);
        if (!s.temMAF) p.a(2, 'Em carro só com MAP, mistura pobre quase sempre é combustível de menos.');
        if (s.tem(/^P2(177|179|191|193)/)) p.a(1, 'A mistura fica pobre fora da marcha lenta, quando o motor pede mais.');
      }
      p.sintoma('Sem força', 1, 'Ele está sem força.');
      if (s.disse('quando', 'Acelerando')) p.a(1, 'Piora acelerando.');
      if (!s.cilindro) p.efeito(QUEIMA, 'com pouco combustível, vários cilindros falham');
      p.falta('A pressão da linha na marcha lenta e com carga, comparada com a do fabricante.');
    },
    porque: 'Filtro vencido, sujeira do fundo do tanque ou bomba cansada.',
    teste: 'Meça a pressão da linha antes de trocar a bomba. Filtro vencido? Troque e leia de novo.',
    cadeia: () => ['O filtro entope ou a bomba cansa', 'Chega menos combustível ao motor', 'A sonda acusa mistura pobre', 'O carro perde força e falha acelerando'],
    fontes: ['obda-p0171', 'ob-maf-map', 'ap-reserva'],
  },
  {
    id: 'maf', naoGaste: null, sistema: 'medidorAr', titulo: 'Sensor de massa de ar (MAF) sujo ou com defeito',
    julgar(s, p) {
      if (!s.temMAF && !s.tem(/^P010[0-4]/)) return;
      p.codigo(/^P010[0-4]/, 5, 'o próprio sensor acusou defeito');
      p.codigo(/^P0068/, 2, 'o ar medido não combina com a borboleta');
      if (temPobre(s) && !s.diesel) pobre(s, p, 2);
      p.falta('Correção alta na lenta e também a 2.500 rpm aponta para ele.');
    },
    porque: 'Poeira e óleo no fio do sensor, por filtro de ar vencido, mal encaixado ou lavável com óleo demais.',
    teste: 'Limpe com produto próprio para MAF, nada de descarbonizante. Espere secar e leia de novo.',
    cadeia: () => ['O filtro de ar deixa passar poeira', 'O fio do sensor se suja e mede menos ar', 'A central manda menos combustível', 'A mistura fica pobre'],
    fontes: ['obda-p0171', 'ob-maf-map'],
  },
  {
    id: 'map', sistema: 'medidorAr', titulo: 'Sensor de pressão do coletor (MAP), o fio ou a mangueira dele',
    julgar(s, p) {
      p.codigo(/^P010[5-9]/, 5, 'o próprio sensor acusou defeito');
      p.codigo(/^P0069/, 4, 'ele não combina com a pressão do ar de fora');
      if (exame(s, 'vacuo') === 'não bate') p.a(2, `Com o motor desligado ele marca ${num(s.v(0x0b))} kPa. Deveria marcar perto de 100.`);
      if (!s.temMAF) p.efeito(/^P0(171|172|068)/, 'é por ele que este carro calcula o combustível', 'mistura');
      p.falta('Chegam 5 V no conector?');
    },
    porque: 'Mangueira furada, dobrada ou entupida, falta dos 5 V ou o sensor.',
    teste: 'Motor desligado e chave ligada: tem que marcar perto de 100 kPa ao nível do mar. Não marca? Mangueira e fio antes do sensor.',
    fontes: ['ob-pressoes', 'ob-maf-map'],
  },
  {
    id: 'purga', naoGaste: 'Não troque o catalisador antes de testar esta válvula: num Sandero 1.6 trocaram dois, e a causa era ela.', sistema: 'canister', titulo: (s) => (s.tem(/^P0496/) || temRica(s) || s.resp.depoisDeAbastecer === 'Sim' ? 'Válvula do cânister presa aberta' : 'Válvula do cânister, ou o fio dela'),
    julgar(s, p) {
      if (s.diesel) return;
      p.codigo(PURGA, 4, 'defeito na válvula que manda o vapor do tanque para o motor');
      if (temRica(s)) rica(s, p, 2);
      if (s.resp.depoisDeAbastecer === 'Sim') p.contou(4, 'Fica ruim de pegar logo depois de abastecer: é o sinal clássico dela.');
      p.efeito(CATALISADOR, 'vapor demais atrapalha o teste do catalisador. Num Sandero 1.6, trocaram dois catalisadores e a causa era esta');
      p.falta('Com o motor na lenta e o conector dela solto, a válvula não pode puxar ar.');
    },
    porque: 'Encher o tanque até a boca joga combustível líquido no carvão do cânister, e os grãos travam a válvula.',
    teste: 'Motor na lenta, solte a mangueira e o conector da válvula. Se ela ainda puxa ar, está presa aberta. Longe de chama.',
    cadeia: () => ['O tanque é cheio até a boca', 'Combustível líquido molha o carvão', 'A válvula trava aberta', 'O vapor entra o tempo todo: mistura rica e partida ruim'],
  },
  {
    id: 'rica', sistema: 'rica', titulo: 'Combustível demais: bico pingando ou pressão alta',
    julgar(s, p) {
      if (s.diesel) return;
      if (temRica(s)) rica(s, p, 3);
      p.codigo(/^P0088/, 4, 'pressão de combustível alta');
      p.sintoma('Gastando muito', 1, 'Ele gasta muito.');
      if (s.tem(/^P011[5-9]/) || exame(s, 'agua') === 'sensor aberto') p.contra(3, 'O sensor da água está com defeito, e ele sozinho já enriquece a mistura.');
      p.falta('Descarte primeiro o cânister e o sensor de temperatura, que são mais baratos.');
    },
    porque: 'Bico que não fecha direito, por sujeira ou desgaste, ou regulador que deixa a pressão subir.',
    teste: 'Pressão da linha e estanqueidade dos bicos na bancada.',
    cadeia: () => ['O bico não fecha direito', 'Pinga combustível a mais', 'As velas sujam e o carro gasta', 'O catalisador esquenta'],
  },
  {
    id: 'gnv', naoGaste: 'Bico e bomba, só depois da regulagem do kit.', sistema: 'combustivel', titulo: 'Regulagem do kit de GNV',
    julgar(s, p) {
      if (!s.gnv || !(temPobre(s) || temRica(s) || s.queimaRuim || s.sintoma('Falhando') || s.sintoma('Sem força'))) return;
      if (s.noGas === true) p.contou(6, 'A leitura foi feita no gás, e no gás quem dosa é o kit, não a central do carro.');
      else if (s.noGas === null) p.contou(2, 'O carro tem kit de gás, e não se sabe se estava no gás.');
      else p.contra(2, 'A leitura foi no álcool ou gasolina: o kit não estava dosando.');
      p.efeito(MISTURA, 'no gás, a central vê a mistura do kit e tenta corrigir', 'mistura');
      p.efeito(QUEIMA, 'mistura do gás fora do ponto também falha');
      p.falta('Leia de novo no álcool ou na gasolina. Se some, o problema é no kit.');
    },
    porque: 'Kit desregulado, filtro do gás sujo ou emulador que não engana direito a central.',
    teste: 'Rode uns 10 km no álcool ou na gasolina e leia de novo. Sumiu? Leve ao instalador do kit.',
    fontes: ['unb-gnv'],
  },
  {
    id: 'combustivel-ruim', naoGaste: null, sistema: 'combustivel', titulo: 'Combustível ruim, ou troca recente de combustível',
    julgar(s, p) {
      if (s.resp.outroPosto !== 'Sim') return;
      p.contou(4, 'Começou depois de abastecer.');
      if (temPobre(s) || temRica(s)) p.a(1, 'A mistura está fora do lugar.');
      if (s.queimaGeral) p.a(1, 'A falha é em vários cilindros.');
      if (s.cilindro) p.contra(3, 'Só um cilindro falha, e combustível ruim atinge todos.');
      p.efeito(MISTURA, 'o carro flex ainda não aprendeu a mistura nova', 'mistura');
      p.efeito(QUEIMA, 'combustível ruim falha em todos os cilindros');
      p.falta('Rode uns 10 km: o carro flex precisa disso para aprender o combustível novo.');
    },
    porque: 'Combustível adulterado, ou carro flex que ainda não aprendeu a mistura nova.',
    teste: 'Rode uns 10 km e leia de novo. Se continua, complete com combustível de um posto de confiança.',
    fontes: ['ap-flex'],
  },

  // ---------- sondas e catalisador ----------
  {
    id: 'aquecedor', sistema: 'sonda', titulo: (s) => `Aquecedor da sonda ${s.tem(/^P003[0-2]|^P005[0-39]|^P01[35]5/) ? 'da frente' : 'de trás'}`,
    julgar(s, p) {
      p.codigo(AQUECEDOR, 5, 'defeito na resistência que esquenta a sonda');
      p.efeito(SONDA, 'sem aquecer, a sonda demora a responder');
      p.falta('Chegam 12 V no conector da sonda?');
    },
    porque: 'Fio derretido no escapamento, fusível queimado ou a resistência da sonda, que abriu.',
    teste: 'Meça no conector. Chegam 12 V e a resistência da sonda está aberta? É a sonda. Não chegam? É fusível, relé ou fio.',
  },
  {
    id: 'sonda', sistema: 'sonda', titulo: 'Sonda lambda, ou o fio dela',
    julgar(s, p) {
      p.codigo(SONDA, 4, 'a sonda não responde como devia');
      if (s.sondaParada !== null && s.tem(SONDA)) p.a(2, `Com o motor quente, a sonda da frente ficou parada em ${num(s.sondaParada, 2)} V.`);
      if (s.tem(POBRE) || s.tem(RICA)) p.contra(2, 'Também há falha de mistura: a sonda pode estar dizendo a verdade.');
      p.falta('A sonda responde quando se acelera e solta?');
    },
    porque: 'Fio derretido, conector com água, combustível adulterado ou sonda no fim da vida.',
    teste: 'Olhe o fio perto do escapamento. Depois, com o motor quente, a da frente tem que ir e voltar entre 0,1 e 0,9 V.',
  },
  {
    id: 'catalisador', sistema: 'catalisador', titulo: 'Catalisador cansado, ou vazamento no escapamento',
    julgar(s, p) {
      p.codigo(CATALISADOR, 4, 'o catalisador não limpa como devia');
      if (s.queimaRuim) p.contra(3, 'Há falha de queima, e é ela que mata o catalisador. Conserte primeiro.');
      if (temPobre(s) || temRica(s)) p.contra(2, 'A mistura está fora: acerte antes de julgar o catalisador.');
      if (s.tem(PURGA)) p.contra(2, 'O cânister também acusou falha, e ele engana este teste.');
      if (s.tem(SONDA) || s.tem(AQUECEDOR)) p.contra(2, 'A sonda, que é quem julga o catalisador, está com falha.');
      if (s.ajuste !== null && Math.abs(s.ajuste) <= 10 && !s.queimaRuim) p.a(1, `A mistura está normal (${porCento(s.ajuste)}).`);
      p.falta('Escapamento sem vazamento, e a sonda de trás a 2.000 rpm com o motor bem quente.');
    },
    porque: 'Catalisador não morre sozinho: vela gasta, óleo queimando ou combustível adulterado matam. Ache quem matou, ou o novo morre também.',
    teste: 'Procure vazamento no escapamento. Depois, firme em 2.000 rpm com o motor quente: se a sonda de trás oscila igual à da frente, ele cansou.',
    cadeia: () => ['Uma falha manda combustível cru ou óleo', 'O catalisador esquenta e derrete por dentro', 'Ele para de limpar os gases', 'A sonda de trás percebe, e a luz acende'],
  },

  // ---------- vapor do tanque ----------
  {
    id: 'tampa', naoGaste: null, sistema: 'canister', titulo: 'Tampa do tanque ou mangueira do vapor',
    julgar(s, p) {
      p.codigo(/^P04(4[02]|5[5-7])/, 5, 'o sistema de vapor do tanque não segura a pressão');
      p.falta('A luz apaga sozinha depois de alguns dias com a tampa bem fechada.');
    },
    porque: 'Tampa mal fechada, borracha ressecada ou mangueira do cânister solta.',
    teste: 'Feche a tampa até o clique e rode alguns dias. Continua? Troque a tampa. Depois, fumaça no sistema.',
    cadeia: () => ['A borracha da tampa resseca', 'O vapor do tanque escapa', 'O carro testa e percebe o vazamento', 'A luz acende, mas o carro anda normal'],
  },

  // ---------- borboleta e pedal ----------
  {
    id: 'pedal', sistema: 'borboleta', titulo: (s) => (s.tem(/^P21(2\d|3[0-4]|38|40)/) ? 'Pedal do acelerador, ou o conector dele' : 'Corpo de borboleta: sensor ou conector'),
    julgar(s, p) {
      p.codigo(PEDAL, 5, 'os dois sensores não contam a mesma história');
      p.efeito(LIMITADO, 'a central limitou a força do motor de propósito, por segurança');
      p.sintoma('Sem força', 1, 'Ele está sem força.');
      p.falta('Os valores sobem e descem lisos quando se pisa devagar?');
    },
    porque: 'Conector oxidado ou pino torto é o mais comum. Depois vem o desgaste do sensor.',
    teste: 'Chave desligada, solte e limpe o conector do pedal e o da borboleta. Leia de novo antes de comprar peça.',
    cadeia: () => ['O conector oxida', 'Os dois sensores deixam de concordar', 'A central não confia no pedal', 'Ela corta a força do motor, por segurança'],
  },
  {
    id: 'borboleta', sistema: 'borboleta', titulo: 'Borboleta suja, ou sem o aprendizado',
    julgar(s, p) {
      p.codigo(/^P05(0[5-9]|1[189])/, 3, 'o carro não consegue segurar a marcha lenta');
      p.codigo(/^P2176/, 4, 'a central perdeu a posição de repouso da borboleta');
      p.codigo(/^P063[89]|^P21(0[0-378]|1[1289])/, 3, 'a borboleta não responde como a central pede');
      p.codigo(/^P217[2-5]/, 3, 'o ar que passa não combina com a abertura da borboleta');
      if (s.tem(LIMITADO) && !s.tem(PEDAL)) p.codigo(LIMITADO, 2, 'a central limitou a força do motor de propósito');
      if (s.resp.mexeuBateria === 'Sim') p.a(3, 'A bateria foi desligada há pouco, e aí o aprendizado se perde.');
      if (exame(s, 'lenta') === 'oscila') p.a(1, `A marcha lenta oscila ${num(s.oscila)} rpm.`);
      if (s.queimaRuim) p.contra(2, 'Há falha de queima, que também faz a lenta oscilar.');
      p.falta('O motor melhora depois do aprendizado por scanner?');
    },
    porque: 'Vapor de óleo e filtro de ar ruim formam uma crosta na borboleta, e ela para no lugar errado.',
    teste: 'Olhe a borboleta por dentro. Suja? Limpe e faça o aprendizado que o manual manda.',
    cadeia: () => ['O vapor de óleo suja a borboleta', 'Ela para fora do lugar', 'O ar da marcha lenta fica errado', 'O motor oscila ou apaga'],
  },

  // ---------- giro e ponto do motor ----------
  {
    id: 'ponto', naoGaste: null, sistema: 'sincronismo', pare: true, titulo: 'Correia ou corrente do motor fora de ponto',
    julgar(s, p) {
      p.codigo(/^P001[6-9]/, 6, 'o virabrequim e o comando fora de sincronismo');
      if (s.tem(ROTACAO) && s.tem(FASE)) {
        p.codigo(ROTACAO, 3, 'o sensor de rotação falhou');
        p.codigo(FASE, 3, 'o de fase falhou junto, e os dois ao mesmo tempo apontam para a correia');
      }
      if (s.mapNaLenta >= 55) p.a(3, `O motor puxa pouco ar: ${num(s.mapNaLenta)} kPa na lenta. O normal é de 30 a 45.`);
      p.sintoma('Não pega', 1, 'Ele não pega.');
      p.sintoma('Sem força', 1, 'Ele está sem força.');
      p.falta('As marcas de ponto do motor.');
    },
    porque: 'Correia vencida, tensor cansado ou, nas banhadas a óleo, óleo errado.',
    teste: 'Confira as marcas de ponto antes de trocar sensor. Com esta suspeita, não rode: se a correia quebra, as válvulas batem no pistão.',
    cadeia: () => ['A correia passa do prazo ou desfia', 'Ela pula um dente', 'As válvulas abrem fora da hora', 'O motor perde força e pode quebrar'],
  },
  {
    id: 'sensor-giro', sistema: 'rotacao', titulo: (s) => (s.tem(ROTACAO) ? 'Sensor de rotação, ou o fio dele' : 'Sensor de fase, ou o fio dele'),
    julgar(s, p) {
      if (s.tem(ROTACAO) && s.tem(FASE)) p.contra(3, 'Os dois sensores falharam juntos: confira o ponto da correia antes.');
      p.codigo(ROTACAO, 4, 'o sinal do giro do motor falhou');
      p.codigo(FASE, 4, 'o sinal do comando falhou');
      p.sintoma('Não pega', 1, 'Ele não pega.');
      if (exame(s, 'tensao') === 'descarregada') p.contra(2, 'A bateria está fraca, e partida lenta também dá esta falha.');
      p.falta('Tensão na partida acima de 10 V, e a roda dentada inteira.');
    },
    porque: 'Conector com óleo ou calor, folga errada, sujeira na roda dentada ou sensor no fim.',
    teste: 'Conector e fio primeiro, depois a folga do sensor.',
  },
  {
    id: 'vacuo', sistema: 'medidorAr', titulo: 'Motor que puxa pouco ar: válvula, ponto ou escapamento entupido',
    julgar(s, p) {
      if (!(s.mapNaLenta > 45) || !s.sintoma('Sem força')) return; // sozinho, o MAP alto é só observação
      p.queixa('Sem força', 2, 'Ele está sem força.');
      p.a(s.mapNaLenta >= 55 ? 3 : 1, `Na marcha lenta há ${num(s.mapNaLenta)} kPa no coletor. O normal é de 30 a 45.`);
      p.falta('Contrapressão do escapamento (catalisador entupido) e compressão dos cilindros.');
    },
    porque: 'Entrada de ar, correia fora de ponto, catalisador entupido ou válvula que não veda.',
    teste: 'Com o ar-condicionado desligado, leia de novo. Continua alto? Confira o ponto do motor e a contrapressão do escapamento.',
    fontes: ['ob-pressoes'],
  },
  {
    id: 'comando', naoGaste: null, sistema: 'comando', titulo: 'Comando variável: óleo ou válvula do comando',
    julgar(s, p) {
      p.codigo(COMANDO, 5, 'o comando de válvulas não responde como a central pede');
      if (s.resp.oleo === 'Não') p.a(2, 'A troca de óleo está atrasada, e quem move o comando é o óleo.');
      p.falta('Nível e idade do óleo.');
    },
    porque: 'Óleo velho, errado ou baixo: ele é quem empurra o comando. Depois vem a válvula entupida.',
    teste: 'Troque o óleo e o filtro pela especificação do manual e leia de novo antes de trocar peça.',
    cadeia: () => ['O óleo passa do prazo e forma borra', 'A borra entope a válvula do comando', 'O comando responde tarde', 'O motor perde força embaixo e gasta mais'],
  },

  // ---------- elétrica comum ----------
  {
    id: 'cinco-volts', sistema: 'modulo', antes: true, titulo: 'Linha de 5 V dos sensores, ou um terra ruim',
    julgar(s, p) {
      p.codigo(/^P06(4[1-3]|5[1-3]|9[7-9])/, 7, 'caiu a tensão que a central manda para os sensores');
      if (s.sensoresFora >= 3) p.codigo(new RegExp(`^(${s.circuitos.join('|')})$`), 6, 'vários sensores ao mesmo tempo. O que eles têm em comum é a alimentação e o terra');
      p.falta('5 V nos conectores. Soltando os sensores um a um, a tensão volta?');
    },
    porque: 'Um sensor ou fio em curto derruba os 5 V de todos. Ou um terra oxidado.',
    teste: 'Meça os 5 V num conector e vá soltando os sensores, um por vez. O que faz a tensão voltar é o culpado.',
    cadeia: () => ['Um sensor ou fio entra em curto', 'Os 5 V que alimentam todos caem', 'Vários sensores bons param de medir', 'A central acusa todos de uma vez'],
  },
  {
    id: 'central', sistema: 'modulo', titulo: 'Alimentação da central, antes da própria central',
    julgar(s, p) {
      p.codigo(/^P060[1-7]|^P0610|^P068[5-9]|^P0690|^P25(0[5-9]|1[01])/, 3, 'a central acusou erro nela mesma, ou no relé que a alimenta');
      if (exame(s, 'tensao') === 'descarregada' || exame(s, 'tensao') === 'baixa') p.contra(1, 'A bateria está baixa, e isso também grava este código.');
      p.falta('Positivo, pós-chave e terra da central, medidos com carga.');
    },
    porque: 'Relé, fio ou terra ruim é muito mais comum que central queimada. Tensão baixa também grava este código.',
    teste: 'Meça positivo, pós-chave e terra no conector da central. Só com tudo certo se suspeita dela.',
  },
  {
    id: 'rede', sistema: 'rede', titulo: (s) => `${maiuscula(emFrase(sumidos(s)) || 'um módulo')} fora da conversa: tensão, fio ou o próprio módulo`,
    julgar(s, p) {
      p.codigo(/^U0[0-2]|^P0600/, 4, 'um módulo reclama que outro sumiu da conversa');
      p.codigo(/^U04/, 3, 'um módulo recebeu do outro um dado que não serve. O defeito costuma estar em quem mandou');
      p.codigo(/^U[1-3]/, 2, 'falha de conversa entre módulos, com número próprio da marca');
      if (testemunhas(s).length > 1) p.a(1, fraseDasTestemunhas(testemunhas(s)));
      if (sumidos(s).length) p.a(2, `Procurado nesta leitura, não respondeu: ${emFrase(sumidos(s))}. É o suspeito.`);
      else if (voltaram(s).length) p.contra(1, `Respondeu agora: ${emFrase(voltaram(s))}. A falta vai e volta, ou foi queda de tensão.`);
      else p.falta('Quais módulos respondem no scanner. O que falta é o suspeito.');
      if (['descarregada', 'baixa'].includes(exame(s, 'tensao'))) p.contra(2, 'A bateria está baixa: carregue e leia de novo antes de procurar fio.');
    },
    porque: 'Bateria que caiu, conector com água, acessório ligado no fio da rede ou o módulo que parou.',
    teste: (s) => (sumidos(s).length
      ? 'Bateria boa, e leia de novo. Continua calado? Veja os fusíveis, o terra e o conector desse módulo antes de condenar ele.'
      : 'Bateria boa, leia de novo. Se fica, liste os módulos que respondem e procure o que sumiu.'),
    cadeia: (s) => (sumidos(s).length ? ['O módulo fica sem tensão, ou o fio dele abre', 'Ele some da rede', 'Os outros ficam sem a informação dele', 'Cada um grava uma falha, e as luzes acendem'] : []),
  },
  {
    id: 'programa', sistema: 'rede', titulo: 'Módulo trocado, ou programa que não combina',
    julgar(s, p) {
      p.codigo(/^U03/, 5, 'o programa de um módulo não combina com o do outro');
      p.falta('Foi trocado ou atualizado algum módulo há pouco?');
    },
    porque: 'Módulo usado no lugar do original, ou atualização feita em um e não no outro.',
    teste: 'Compare o número da peça e a versão do programa dos dois módulos no scanner da marca.',
  },

  // ---------- diesel ----------
  {
    id: 'dpf', sistema: 'dpf', titulo: 'Filtro de partículas cheio de fuligem',
    julgar(s, p) {
      p.codigo(FULIGEM, 5, 'o filtro de partículas está cheio, ou não limpa');
      if (s.curtas) p.a(3, 'O próprio carro mostra que quase todo trajeto é curto: o filtro não chega a se limpar.');
      if (s.resp.trajetoCurto === 'Sim') p.a(2, 'Ele só roda perto.');
      if (s.tem(/^P040\d/)) p.a(1, 'A EGR também falha, e ela presa aberta faz mais fuligem.');
      p.falta('Quanta fuligem há no filtro, em gramas, pelo scanner.');
    },
    porque: 'Só trajeto curto, diesel S500 no lugar do S10, óleo fora da norma, ou outra peça fazendo fuligem demais: EGR, turbo ou bico.',
    teste: 'Viagem de 15 a 20 minutos, em giro mais alto e sem parar. Não apagou? Veja a fuligem no scanner antes de forçar a limpeza.',
    cadeia: () => ['O carro só faz trajeto curto', 'O escapamento não esquenta', 'A fuligem não queima e enche o filtro', 'O carro acende a luz e corta a força'],
  },
  {
    id: 'sensor-dpf', naoGaste: null, sistema: 'dpf', titulo: 'Sensor do filtro de partículas, ou a mangueirinha dele',
    julgar(s, p) {
      p.codigo(/^P245[2-6]/, 4, 'o sensor que mede a sujeira do filtro acusou defeito');
      if (s.tem(FULIGEM)) p.a(1, 'Sem ele, a central erra a hora de limpar o filtro.');
      p.falta('Motor desligado: o sensor tem que marcar zero de diferença.');
    },
    porque: 'Mangueirinha entupida, rachada ou derretida pelo calor, conector ruim ou o próprio sensor.',
    teste: 'Comece pelas duas mangueirinhas que vão do escapamento ao sensor. Depois o conector, e só então o sensor.',
  },
  {
    id: 'egr', naoGaste: null, sistema: 'egr', titulo: 'EGR carbonizada',
    julgar(s, p) {
      p.codigo(/^P040\d|^P048[6-9]|^P0490|^P214[1-5]|^P24(13|2[5-7]|57)/, 4, 'a válvula que devolve o gás do escapamento não responde como devia');
      if (exame(s, 'egr') === 'não chega') p.a(2, `A central pede uma abertura e a válvula não chega: diferença de ${porCento(s.v(0x2d))}.`);
      if (s.curtas || s.resp.trajetoCurto === 'Sim') p.a(1, 'Trajeto curto acumula fuligem nela.');
      if (s.diesel) p.efeito(FULIGEM, 'EGR presa aberta faz mais fuligem e enche o filtro');
      p.falta('A válvula abre e fecha até o fim quando acionada?');
    },
    porque: 'Fuligem que endurece na válvula. Trajeto curto e motor frio aceleram.',
    teste: 'Tire a válvula e limpe antes de trocar. Depois, o aprendizado, se o carro pede.',
    cadeia: (s) => [s.curtas ? 'O carro só faz trajeto curto' : 'O motor roda pouco e frio', 'A fuligem endurece na válvula EGR', ...(s.tem(FULIGEM) ? ['Presa, ela faz mais fuligem ainda', 'O filtro de partículas enche', 'O carro acende a luz e corta a força'] : ['Ela trava', 'O motor falha ou solta fumaça'])],
  },
  {
    id: 'turbo', sistema: 'turbo',
    titulo: (s) => (s.tem(/^P0234|^P0049/) ? 'Turbo com pressão demais' : s.tem(/^P0299|^P226[23]/) ? 'Turbo com pressão de menos: mangueira, válvula ou turbina' : 'Controle do turbo: sensor, válvula ou fio'),
    julgar(s, p) {
      p.codigo(/^P02(34|99)|^P0049|^P226[1-3]/, 5, 'pressão do turbo fora do esperado');
      p.codigo(/^P00(3[3-59]|4[5-8])|^P02(3[5-9]|4\d|50)|^P256[2-6]/, 4, 'defeito no circuito que mede ou controla o turbo');
      p.sintoma('Sem força', 1, 'Ele está sem força.');
      p.falta('Mangueiras com o motor acelerado: chiado ou óleo mostram o furo.');
    },
    porque: 'Mangueira solta ou furada, válvula de alívio travada ou turbina gasta por falta de óleo limpo.',
    teste: 'Comece pelas mangueiras e abraçadeiras, que são baratas. Turbina só depois.',
    cadeia: () => ['Uma mangueira solta ou fura', 'O ar do turbo escapa', 'O motor recebe menos ar', 'O carro perde força na subida e na ultrapassagem'],
  },
  {
    id: 'alta-pressao', sistema: 'altaPressao', titulo: (s) => (s.tem(/^P2269/) ? 'Água no diesel' : 'Alta pressão do diesel: filtro, água ou bomba'),
    julgar(s, p) {
      if (!s.diesel) return;
      p.codigo(/^P2269/, 6, 'o próprio carro percebeu água no combustível');
      p.codigo(/^P00(0[1-4]|8[7-9]|9[0-4])|^P014[89]|^P019[0-4]|^P02(5[1-9]|60)|^P22(8[3-9]|9[0-6])/, 5, 'pressão do diesel fora do esperado');
      p.codigo(new RegExp(`${BICO.source}|${EQUILIBRIO.source}`), 3, 'defeito em um bico');
      p.sintoma('Não pega', 1, 'Ele não pega.');
      p.falta('Água ou limalha no filtro, e o retorno de cada bico.');
    },
    porque: 'Água no diesel, que o biodiesel puxa, ou filtro trocado sem tirar o ar.',
    teste: 'Tire o filtro e olhe: água ou limalha? Limalha: pare, porque ela destrói o sistema inteiro.',
    cadeia: () => ['A água entra no diesel', 'A bomba perde a lubrificação', 'Ela solta limalha', 'A limalha entope os bicos: conserto do sistema inteiro'],
  },
  {
    id: 'bico-diesel', naoGaste: null, sistema: 'altaPressao', titulo: (s) => `Bico injetor ${s.bico ?? s.cilindro ? `do cilindro ${s.bico ?? s.cilindro}` : 'do diesel'}, o fio dele ou a compressão`,
    julgar(s, p) {
      if (!s.diesel) return;
      p.codigo(BICO, 5, 'defeito no circuito do bico');
      p.codigo(EQUILIBRIO, 5, 'um cilindro trabalha diferente dos outros');
      p.codigo(QUEIMA, 4, s.cilindro ? `só o cilindro ${s.cilindro} falha` : 'a queima falha');
      p.sintoma('Falhando', 1, 'Ele falha.');
      p.falta('O retorno de cada bico, medido com o motor na lenta.');
    },
    porque: 'Bico gasto ou entupido por água, sujeira ou limalha no diesel. Motor diesel não tem vela de ignição: sem o bico certo, o cilindro não queima.',
    teste: 'Meça o retorno dos bicos: o que devolve bem mais que os outros está gasto. Todos iguais? Compare a compressão dos cilindros.',
    cadeia: () => ['Água ou sujeira passa pelo filtro', 'O bico se gasta e não pulveriza', 'O cilindro queima mal', 'O motor treme, falha e solta fumaça'],
  },
  {
    id: 'aquecedoras', naoGaste: null, sistema: 'aquecedoras', titulo: 'Velas aquecedoras, ou o relé delas',
    julgar(s, p) {
      if (!s.diesel) return;
      p.codigo(/^P038[0-4]|^P06(7\d|8[0-4])/, 5, 'defeito nas velas aquecedoras');
      p.sintoma('Não pega', 1, 'Ele não pega.');
      if (s.disse('quando', 'Frio')) p.a(1, 'Piora com o motor frio.');
    },
    porque: 'Vela aquecedora tem vida útil, e uma queimada já dificulta a partida fria.',
    teste: 'Meça a resistência de cada uma com o conector solto. A aberta está queimada.',
  },
  {
    id: 'arla', sistema: 'arla', titulo: (s) => (s.tem(ARLA) ? 'Arla 32: nível, qualidade ou injetor' : 'Sensor de NOx, ou o fio dele'),
    julgar(s, p) {
      p.codigo(ARLA, 5, 'defeito no tratamento dos gases com Arla');
      p.codigo(NOX, 4, 'o sensor que confere o gás já tratado acusou defeito');
      p.sintoma('Sem força', 1, 'Ele está sem força: é a punição da central quando o gás sai sem tratamento.');
      p.falta(s.tem(ARLA) ? 'Validade e pureza do Arla.' : 'O valor do sensor muda com o motor acelerado?');
    },
    porque: (s) => (s.tem(ARLA) ? 'Arla vencido, contaminado ou acabando. Depois vem o injetor entupido.' : 'Conector com água, fio danificado pelo calor do escapamento ou o sensor no fim da vida.'),
    teste: (s) => (s.tem(ARLA) ? 'Complete com Arla 32 certificado. Só depois mexa em injetor, sensor ou catalisador.' : 'Conector e fio primeiro: o sensor é uma das peças mais caras do sistema.'),
    cadeia: (s) => (s.tem(ARLA)
      ? ['O Arla acaba ou está contaminado', 'O gás sai sem tratamento', 'O sensor de NOx percebe', 'A central tira a força do motor, por norma']
      : ['O sensor de NOx para de medir', 'A central não sabe se o gás sai limpo', 'Na dúvida, ela tira a força do motor, por norma']),
  },

  // ---------- óleo e tração: param o carro ----------
  {
    id: 'oleo', sistema: 'oleo', antes: true, pare: true, titulo: 'Pressão do óleo do motor',
    julgar(s, p) {
      p.codigo(/^P052[0-4]/, 6, 'pressão do óleo fora do esperado, ou o sensor dela');
      if (s.resp.oleo === 'Não') p.a(2, 'A troca de óleo está atrasada.');
      p.falta('A pressão medida com manômetro.');
    },
    porque: 'Nível baixo, óleo vencido ou errado, ou só o sensor.',
    teste: 'Desligue o motor e veja o nível na vareta. Só ligue de novo com o nível certo e a pressão medida.',
    cadeia: () => ['O óleo falta ou perde a força', 'O metal raspa no metal', 'As bronzinas se gastam', 'O motor funde'],
  },
  {
    id: 'tracao', sistema: 'tracao', titulo: 'Sistema elétrico do híbrido ou elétrico',
    julgar(s, p) {
      p.codigo(/^P0[A-F]/, 5, 'defeito na parte de alta tensão');
      if (s.hibrido || s.eletrico) p.codigo(/^P1A/, 5, 'defeito na parte de alta tensão');
      if (s.volts !== null && s.volts < 12) p.a(1, `A bateria de 12 V está baixa (${volts(s.volts)}), e ela também acende avisos do sistema elétrico.`);
      p.falta('A saúde e a temperatura da bateria grande, pelo scanner da marca.');
    },
    porque: 'Bateria que esquenta, por filtro ou ventilação entupidos, uma célula fraca, ou a bateria de 12 V no fim.',
    teste: 'Alta tensão é serviço de quem tem curso. Você pode conferir a bateria de 12 V, o filtro de ar da bateria e a garantia.',
    cadeia: () => ['O filtro da bateria entope', 'Ela esquenta', 'As células envelhecem antes da hora', 'O carro limita a força e acende o aviso'],
  },
  ...HIPOTESES_DOS_MODULOS,
];

// ---------- câmbio automatizado: uma causa para cada família de falhas dele (ver saber/cambio.js) ----------
const PRESENTE = 'presente agora';
const simples = (x) => x.texto ?? x;

export function hipotesesDoCambio(s) {
  if (!s.cambio?.sistema || (!s.cambio.falhas.length && s.ex.cambio?.tom !== 'defeito')) return []; // sem sistema, é outro câmbio: estas famílias não valem
  const { falhas, sistema, valores } = s.cambio;
  const familias = new Map();
  for (const f of falhas) {
    const q = falhaDoCambio(f.codigo, sistema);
    if (q) familias.set(q.familia, [...(familias.get(q.familia) ?? []), { ...f, ...q }]);
  }
  if (s.ex.cambio?.tom === 'defeito' && !familias.has('pressao')) familias.set('pressao', []);
  return [...familias].map(([familia, dela]) => {
    const f = FAMILIAS[familia];
    const agora = dela.some((x) => x.situacao === PRESENTE);
    const emOrdem = [...dela].sort((a, b) => (b.situacao === PRESENTE) - (a.situacao === PRESENTE));
    return {
      id: `cambio-${familia}`, sistema: null, familia, titulo: f.causa, cadeia: () => f.cadeia ?? [],
      julgar(_, p) {
        const peso = agora ? 6 : sistema === 'dualogic' ? 5 : 3; // no Fiat a falha sai na lista do motor, já confirmada
        emOrdem.forEach((x, i) => p.codigo(new RegExp(`^${x.codigo}$`), i ? 1 : peso, x.viu ?? minuscula(f.nome)));
        if (familia === 'pressao' && s.ex.cambio?.estado === 'sem pressão') p.alerta('cambio', 6, `Só ${num(valores.pressao)} bar no óleo do robô, com o motor ligado. O normal é de 38 a 55.`);
        if (agora) p.a(0, `${emOrdem[0].codigo} está presente agora: não é falha antiga.`);
        p.sintoma('Câmbio ou embreagem', 2, 'A queixa é no câmbio.');
        if (valores.pressao >= 38 && familia === 'pressao') p.contra(2, `A pressão está boa agora: ${num(valores.pressao)} bar.`);
        if (valores.pressao >= 38 && familia === 'embreagem') p.a(1, `O óleo do robô tem pressão (${num(valores.pressao)} bar): a força chega, a embreagem é que não obedece.`);
        if (dela.length && !agora && sistema !== 'dualogic') p.contra(1, 'Está só guardada: pode ser antiga.');
        if (dela.length && !agora && sistema !== 'dualogic') p.falta('Ver se a falha volta: motor ligado, pé no freio, ponha em D. Apareceu o aviso no painel? Leia de novo sem desligar.');
        for (const x of f.confirma.slice(0, 2)) p.falta(simples(x));
      },
      porque: f.causas.slice(0, 3).map(simples).join(' '),
      teste: [simples(f.confirma[0]), f.cuidado].filter(Boolean).join(' '),
      evita: f.evita, fontes: f.fontes,
    };
  });
}
