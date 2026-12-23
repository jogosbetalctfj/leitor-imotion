// Quando a pessoa conta um sintoma e a leitura não acusa nada: por onde começar, do mais barato para o mais caro.
// É a hora em que a leitura diz "aqui não achei", e não a hora de inventar causa.
import { nossa } from './causas.js';

export const SEM_ALERTA = {
  'Luz acesa': {
    passos: [nossa('A central do motor diz que a luz dela está apagada. Olhe o desenho no painel: pode ser ABS, airbag, óleo ou bateria.'), nossa('Luz vermelha do óleo ou da água: pare o carro e desligue o motor.'), nossa('Acende e apaga? Leia de novo com ela acesa.')],
    fontes: [],
  },
  Falhando: {
    passos: ['Velas, cabos e bobinas: são o que mais falha e o que menos custa olhar.', 'Bico e compressão, se é sempre o mesmo cilindro.', nossa('Leia de novo com o defeito acontecendo: muita falha só aparece na hora.')],
    fontes: ['om-vela-bobina', 'ngk-gastas', 'obda-p0300'],
  },
  'Sem força': {
    passos: ['Filtro de ar e de combustível vencidos.', nossa('Embreagem patinando: o giro sobe e o carro não acompanha.'), 'Escapamento entupido: contrapressão alta é catalisador derretido.', nossa('Freio agarrando: roda quente depois de rodar pouco.')],
    fontes: ['ap-reserva', 'om-catalisador'],
  },
  'Gastando muito': {
    passos: [nossa('Pneus murchos e freio agarrando: não aparecem na tomada.'), 'Válvula termostática aberta: o motor trabalha frio e gasta mais.', nossa('Trajeto curto e trânsito parado gastam mais, sem defeito nenhum. Compare com o mesmo caminho.')],
    fontes: ['om-termostatica'],
  },
  'Não pega': {
    passos: [nossa('O motor gira quando você dá a partida? Não gira: bateria, terminal ou motor de partida.'), 'Gira e não pega: pressão de combustível e faísca.', 'Bateria na hora da partida: abaixo de 10 V, ela é fraca.', nossa('Luz do imobilizador (chave) acesa ou piscando: o carro não reconheceu a chave.')],
    fontes: ['om-sondas-voyage', 'obda-bateria'],
  },
  Esquentando: {
    passos: ['Nível do reservatório, só com o motor frio.', nossa('O eletroventilador liga? Fica ligado o tempo todo ou nunca?'), 'Completa a água toda semana? Tem vazamento.', nossa('Leia de novo quando ele esquentar: é nessa hora que o número aparece.')],
    fontes: ['ap-radiador', 'om-termostatica'],
  },
};
