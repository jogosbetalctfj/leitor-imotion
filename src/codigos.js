// Descrição dos códigos de falha. Fonte: títulos genéricos SAE J2012 (traduzidos).
// O fabricante pode detalhar diferente. Códigos P1xxx são do fabricante: só entram
// aqui quando há relato público, e vêm marcados como "relato de fórum".

const SAE = {
  P0560: 'Tensão do sistema (bateria)',
  P0601: 'Módulo de controle: erro na soma de verificação da memória',
  P0604: 'Módulo de controle: erro na memória RAM',
  P0605: 'Módulo de controle: erro na memória ROM',
  P0606: 'Módulo de controle: processador',
  P060A: 'Módulo de controle: desempenho do processador de monitoramento interno',
  P060B: 'Módulo de controle: desempenho da conversão analógico-digital',
  P060C: 'Módulo de controle: desempenho do processador principal',
  P0562: 'Tensão do sistema baixa',
  P0563: 'Tensão do sistema alta',
  P0571: 'Interruptor do freio "A": circuito',
  P0700: 'Sistema de controle do câmbio pediu a luz de falha (ler o módulo do câmbio)',
  P0701: 'Sistema de controle do câmbio: faixa/desempenho',
  P0702: 'Sistema de controle do câmbio: elétrico',
  P0703: 'Interruptor do freio "B": circuito',
  P0705: 'Sensor de posição da alavanca (P-R-N-D): circuito',
  P0706: 'Sensor de posição da alavanca: faixa/desempenho',
  P0710: 'Sensor de temperatura do óleo do câmbio: circuito',
  P0715: 'Sensor de rotação de entrada: circuito',
  P0716: 'Sensor de rotação de entrada: faixa/desempenho',
  P0717: 'Sensor de rotação de entrada: sem sinal',
  P0720: 'Sensor de rotação de saída: circuito',
  P0721: 'Sensor de rotação de saída: faixa/desempenho',
  P0722: 'Sensor de rotação de saída: sem sinal',
  P0725: 'Sinal de rotação do motor: circuito',
  P0730: 'Relação de marcha incorreta',
  P0731: '1ª marcha: relação incorreta',
  P0732: '2ª marcha: relação incorreta',
  P0733: '3ª marcha: relação incorreta',
  P0734: '4ª marcha: relação incorreta',
  P0735: '5ª marcha: relação incorreta',
  P0805: 'Sensor de posição da embreagem: circuito',
  P0806: 'Sensor de posição da embreagem: faixa/desempenho',
  P0807: 'Sensor de posição da embreagem: sinal baixo',
  P0808: 'Sensor de posição da embreagem: sinal alto',
  P0809: 'Sensor de posição da embreagem: intermitente',
  P0810: 'Controle de posição da embreagem: erro',
  P0900: 'Atuador da embreagem: circuito aberto',
  P0901: 'Atuador da embreagem: faixa/desempenho',
  P0902: 'Atuador da embreagem: sinal baixo',
  P0903: 'Atuador da embreagem: sinal alto',
  P0904: 'Posição de seleção (canal da marcha): circuito',
  P0905: 'Posição de seleção: faixa/desempenho',
  P0906: 'Posição de seleção: sinal baixo',
  P0907: 'Posição de seleção: sinal alto',
  P0908: 'Posição de seleção: intermitente',
  P0909: 'Controle de seleção: erro',
  P0910: 'Atuador de seleção: circuito aberto',
  P0911: 'Atuador de seleção: faixa/desempenho',
  P0912: 'Atuador de seleção: sinal baixo',
  P0913: 'Atuador de seleção: sinal alto',
  P0914: 'Posição de engate da marcha: circuito',
  P0915: 'Posição de engate: faixa/desempenho',
  P0916: 'Posição de engate: sinal baixo',
  P0917: 'Posição de engate: sinal alto',
  P0918: 'Posição de engate: intermitente',
  P0919: 'Controle de engate: erro',
  P0944: 'Unidade hidráulica: perda de pressão',
  P0945: 'Relé da bomba hidráulica: circuito aberto',
  P0946: 'Relé da bomba hidráulica: faixa/desempenho',
  P0947: 'Relé da bomba hidráulica: sinal baixo',
  P0948: 'Relé da bomba hidráulica: sinal alto',
  P0949: 'Aprendizado adaptativo do câmbio automatizado não concluído',
  U0001: 'Rede CAN de alta velocidade: comunicação',
  U0100: 'Perda de comunicação com o módulo do motor',
  U0101: 'Perda de comunicação com o módulo do câmbio',
};

// v7.1: códigos da VW (P1xxx) com texto publicado pela VW em OUTRO câmbio. A VW numera os P1 dela, então o
// texto costuma valer para os outros câmbios da marca, mas no I-Motion é INFERÊNCIA até aparecer fonte dele.
const VW = {
  P175D: ['Embreagem 1 abre sem comando (posição pedida não bate com a real)', 'texto da VW no câmbio DSG (ecutesting.com); no I-Motion é INFERÊNCIA'],
};

const FORUM = {
  P175F: 'Ponto de contato da embreagem',
  P1779: 'Rotação do eixo de entrada',
};

// Famílias que ajudam a pensar na causa (INFERÊNCIA, não diagnóstico).
const FAMILIAS = [
  [/^P080[5-9]$|^P0810$|^P090[0-3]$|^P175[DF]$/, 'embreagem (posição, atuador, ponto de contato)'],
  [/^P060[0-9A-F]$/, 'o próprio módulo (processador, memória)'],
  [/^P090[4-9]$|^P091\d$/, 'seleção e engate de marchas'],
  [/^P094[4-8]$/, 'pressão hidráulica, bomba ou acumulador'],
  [/^P0949$/, 'aprendizado do câmbio'],
  [/^P071[5-7]$|^P1779$/, 'rotação de entrada do câmbio'],
  [/^P072[0-2]$/, 'rotação de saída do câmbio'],
  [/^P073[0-5]$/, 'relação de marcha (patinação ou sensor)'],
  [/^P056[0-3]$/, 'tensão da bateria'],
  [/^P0571$|^P0703$/, 'interruptor do freio'],
  [/^U/, 'comunicação entre módulos'],
  [/^P0700$/, 'aviso do motor: o câmbio tem falha guardada'],
  [/^P07|^P08|^P09/, 'câmbio (genérico)'],
];

export function descrever(codigo) {
  const c = String(codigo).slice(0, 5).toUpperCase();
  if (SAE[c]) return { texto: SAE[c], fonte: 'SAE genérico' };
  if (VW[c]) return { texto: VW[c][0], fonte: VW[c][1] };
  if (FORUM[c]) return { texto: FORUM[c], fonte: 'relato de fórum, não é definição oficial' };
  if (/^P[13]/.test(c)) return { texto: 'código do fabricante (sem descrição pública confirmada)', fonte: 'AUSENTE' };
  return { texto: 'sem descrição nesta lista', fonte: 'AUSENTE' };
}

export function familia(codigo) {
  const c = String(codigo).slice(0, 5).toUpperCase();
  return FAMILIAS.find(([r]) => r.test(c))?.[1] ?? null;
}
