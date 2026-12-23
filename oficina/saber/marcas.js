// O que cada marca pede de cuidado: câmbio, revisão, garantia e o que já se sabe dela. Abre na ficha do carro, em "Cuidados".
// Só entra o que está em fonte aberta. Marca sem informação aparece como AUSENTE, e o manual do carro sempre manda mais que isto.
import { recallsDoCarro } from './cambio.js';

// Um assunto: título, linhas e fontes. `so`: 'eletrico', 'hibrido' ou uma expressão para o modelo; sem ele, vale para a marca inteira.
// `desde` e `ate`: anos-modelo, quando a fonte diz.
const MARCAS = {
  Audi: [{ titulo: 'Câmbio automático', linhas: ['S tronic: fluido a cada 60 mil km ou 3 anos.'], fontes: ['ap-fluido'] }],
  BMW: [{ titulo: 'Câmbio automático', linhas: ['A marca não prevê troca do fluido. Acima de 120 mil km e com sintoma, vale avaliar.'], fontes: ['ap-fluido'] }],
  BYD: [
    { titulo: 'Revisão', so: 'eletrico', linhas: ['A cada 12 meses ou 20 mil km.', 'Fluido de freio e óleo do redutor: 24 meses ou 40 mil km. Líquido de arrefecimento: 4 anos ou 100 mil km.', 'Terminais da bateria de 12 V: olhar todo mês.'], fontes: ['byd-eletrico'] },
    { titulo: 'Revisão', so: 'hibrido', linhas: ['Óleo e filtro do motor: 12 meses ou 12 mil km, mesmo rodando quase só no elétrico.', 'Velas: 48 meses ou 48 mil km. Óleo da transmissão (EHS), com filtro: 48 meses ou 72 mil km.', 'Use pelo menos 10% no modo híbrido: motor que roda pouco satura o cânister.'], fontes: ['byd-hibrido'] },
    { titulo: 'Bateria grande', linhas: ['Carga completa na tomada lenta pelo menos uma vez por mês.', 'Vai ficar parado mais de 7 dias? Deixe entre 40% e 60%.'], fontes: ['byd-song'] },
    { titulo: 'Garantia', so: 'eletrico', linhas: ['Bateria e motor: 8 anos ou 200 mil km, com pelo menos 60% de capacidade. Bateria de 12 V: 1 ano.', 'Perde quem atrasa a revisão, faz fora da rede, deixa mais de 14 dias abaixo de 5% de carga ou põe acessório elétrico não original.'], fontes: ['byd-eletrico'] },
  ],
  Chery: [
    { titulo: 'Revisão do Tiggo 5X', linhas: ['A cada 12 meses ou 10 mil km. Velas aos 60 mil km.', 'Fluido e filtro do câmbio CVT aos 80 mil e aos 120 mil km.'], fontes: ['tiggo-revisao'] },
    { titulo: 'Câmbio automático', linhas: ['CVT do Arrizo 5 e 6: fluido uma vez, aos 40 mil km. Tiggo 2: a cada 40 mil km.'], fontes: ['ap-fluido'] },
  ],
  Chevrolet: [
    { titulo: 'Correia banhada a óleo (1.0 e 1.2 de 3 cilindros)', desde: 2020, linhas: ['A marca fala em 240 mil km ou 15 anos, só com óleo Dexos1 Gen3. Óleo errado faz a correia inchar ou desfiar.'], fontes: ['ap-correia-oleo'] },
    { titulo: 'Câmbio automático', linhas: ['Onix: conferir o fluido a cada 10 mil km e, em uso severo, trocar aos 80 mil km.'], fontes: ['ap-fluido'] },
  ],
  Citroën: [
    { titulo: 'Correia banhada a óleo (1.2 PureTech)', linhas: ['Troca aos 80 mil km, só com óleo da norma PSA B71 2302.'], fontes: ['ap-correia-oleo'] },
    { titulo: 'Câmbio automático', linhas: ['A marca chama o fluido de vitalício.'], fontes: ['ap-fluido'] },
  ],
  Fiat: [
    { titulo: 'Câmbio automático', linhas: ['Automático de 6 e 9 marchas: sem troca prevista. O Dualogic e o GSR têm óleo próprio, o CS Speed: outro óleo estraga.'], fontes: ['ap-fluido', 'om-fluido'] },
    { titulo: 'Queixa de donos', so: /Strada \(2020/, linhas: ['Bomba de combustível nos motores 1.0 turbo e 1.3. É relato de dono, não teste de oficina.'], fontes: ['vrum-donos'] },
  ],
  Ford: [
    { titulo: 'Correia banhada a óleo (3 cilindros)', desde: 2015, linhas: ['Troca aos 160 mil km, só com óleo da norma WSS\u2011M2C948\u2011B.'], fontes: ['ap-correia-oleo'] },
    { titulo: 'Câmbio automático', linhas: ['Ranger: conferir o fluido aos 40 mil km; trocar em uso severo. EcoSport: 240 mil km. Edge ST: 120 mil km.'], fontes: ['ap-fluido'] },
  ],
  GAC: [{ titulo: 'Revisão', linhas: ['Aion UT: a cada 12 meses ou 10 mil km. Itens de cada revisão: AUSENTE em fonte aberta.'], fontes: ['gac-revisao'] }],
  Geely: [
    { titulo: 'Revisão do EX5', linhas: ['A cada 12 meses ou 20 mil km. Freio: 24 meses ou 40 mil km.', 'Arrefecimento e óleo do redutor: 48 meses ou 80 mil km.'], fontes: ['geely-ex5'] },
    { titulo: 'Garantia do EX5', linhas: ['Bateria grande: 8 anos ou 150 mil km, com pelo menos 70% de saúde. Carro: 6 anos ou 150 mil km.', 'Perde quem faz fora do plano ou da rede e quem altera a parte elétrica.'], fontes: ['geely-ex5'] },
  ],
  GWM: [
    { titulo: 'Revisão', linhas: ['Haval, Tank, Poer e Wey: 12 meses ou 12 mil km. Ora: 24 meses ou 24 mil km.', 'Revisão atrasada pode fazer perder a garantia.'], fontes: ['gwm-revisoes'] },
    { titulo: 'Haval H6 plug\u2011in que perde força', so: 'hibrido', desde: 2025, linhas: ['No PHEV34 de 2025, uma válvula termostática errada deixava a bateria esquentar, e o carro cortava a potência na estrada.', 'A marca troca a válvula e atualiza o programa. Pergunte pelo chamado na concessionária.'], fontes: ['haval-chamado'] },
    { titulo: 'Bateria do Ora 03', so: 'eletrico', linhas: ['Carga completa uma vez por semana. A cada 2 ou 3 meses, uma completa saindo de 20% ou menos.', 'Carga rápida o tempo todo encurta a vida da bateria.'], fontes: ['gwm-ora'] },
  ],
  Honda: [
    { titulo: 'Câmbio automático', linhas: ['CVT: fluido a cada 40 mil km ou 36 meses. Automático comum: 80 mil km.'], fontes: ['ap-fluido'] },
    { titulo: 'Híbrido', so: 'hibrido', linhas: ['Óleo da transmissão híbrida: 150 mil km ou 6 anos. O óleo do motor vence pelo tempo, mesmo rodando pouco.'], fontes: ['ap-hibrido-usado'] },
  ],
  Hyundai: [{ titulo: 'Câmbio automático', linhas: ['Sem troca prevista; em uso severo, aos 100 mil km.'], fontes: ['ap-fluido'] }],
  Jaecoo: [{ titulo: 'Jaecoo 7', linhas: ['Revisão a cada 12 meses ou 10 mil km.', 'Arrefecimento (dois circuitos) e freio: 40 mil km ou 24 meses. Fluido do câmbio: 40 mil km ou 48 meses.', 'A base é a do Tiggo 7: muita peça serve nos dois.'], fontes: ['omoda-garantia', 'om-jaecoo'] }],
  Jeep: [{ titulo: 'Câmbio automático', linhas: ['Automático de 6 e 9 marchas: sem troca prevista.'], fontes: ['ap-fluido'] }],
  Leapmotor: [
    { titulo: 'Revisão', linhas: ['A cada 12 meses ou 20 mil km, na rede da marca.'], fontes: ['leapmotor'] },
    { titulo: 'Garantia', linhas: ['Carro: 6 anos ou 150 mil km. Bateria grande, motor elétrico e inversor: 8 anos.'], fontes: ['leapmotor'] },
  ],
  'Mercedes-Benz': [{ titulo: 'Câmbio automático', linhas: ['Fluido entre 50 mil e 125 mil km, conforme o câmbio.'], fontes: ['ap-fluido'] }],
  MG: [
    { titulo: 'Revisão', linhas: ['A cada 12 meses ou 24 mil km.'], fontes: ['mg-revisao'] },
    { titulo: 'Garantia', linhas: ['Carro: 7 anos ou 150 mil km. Bateria grande: 8 anos.'], fontes: ['mg-revisao'] },
  ],
  Mitsubishi: [{ titulo: 'Câmbio automático', linhas: ['Fluido entre 40 mil km (CVT) e 100 mil km, conforme o câmbio.'], fontes: ['ap-fluido'] }],
  Nissan: [{ titulo: 'Câmbio automático', linhas: ['CVT: inspeção aos 100 mil km. Outros automáticos: 40 mil km ou 24 meses.'], fontes: ['ap-fluido'] }],
  Omoda: [
    { titulo: 'Revisão', linhas: ['Omoda E5: 12 meses ou 15 mil km. Com motor: óleo a cada 12 meses ou 10 mil km, metade disso em uso severo.'], fontes: ['omoda-garantia'] },
    { titulo: 'Garantia', linhas: ['Carro: 7 anos ou 150 mil km. Bateria grande: 8 anos ou 150 mil km.', 'Perde quem deixa parado mais de 15 dias com risco de cair de 30% de carga ou usa carregador incompatível.'], fontes: ['omoda-garantia'] },
  ],
  Peugeot: [
    { titulo: 'Correia banhada a óleo (1.2 PureTech)', desde: 2016, ate: 2020, linhas: ['Troca aos 80 mil km, só com óleo da norma PSA B71 2302.'], fontes: ['ap-correia-oleo', 'om-correia-oleo'] },
    { titulo: 'Câmbio automático', linhas: ['A marca chama o fluido de vitalício.'], fontes: ['ap-fluido'] },
  ],
  Renault: [{ titulo: 'Câmbio automático', linhas: ['Sem troca de fluido prevista pela marca.'], fontes: ['ap-fluido'] }],
  Toyota: [
    { titulo: 'Câmbio automático', linhas: ['Fluido a cada 80 mil km ou 48 meses.'], fontes: ['ap-fluido'] },
    { titulo: 'Híbrido', so: 'hibrido', linhas: ['Filtro de ar da bateria (embaixo do banco): limpar nas revisões e trocar por volta dos 30 mil km. Entupido, a bateria esquenta.', 'Líquido do inversor e fluido do câmbio: 40 mil km.'], fontes: ['ap-hibrido', 'ap-hibrido-usado'] },
  ],
  Volkswagen: [
    { titulo: 'Câmbio automático', linhas: ['Automático AQ: fluido para a vida toda. DSG (DQ): a cada 60 mil km. O I\u2011Motion tem óleo próprio no robô.'], fontes: ['ap-fluido', 'vw-asg'] },
  ],
  Volvo: [{ titulo: 'Câmbio automático', linhas: ['Fluido a cada 60 mil km ou 36 meses.'], fontes: ['ap-fluido'] }],
};
MARCAS.Lexus = MARCAS.Toyota.filter((a) => a.so === 'hibrido');
MARCAS['GAC Aion'] = MARCAS.GAC;

// O que a tomada de um elétrico responde. A lei não obriga o elétrico puro a responder o padrão, e cada marca tem os pedidos dela.
const TOMADA = {
  BYD: { linhas: ['Donos leram carga, tensão e temperatura da bateria com aplicativo. Depois do programa 2.1.0, alguns perderam a leitura.'], fontes: ['ha-byd', 'abrp-byd'] },
  MG: { linhas: ['Donos do ZS EV leram saúde, tensão e carga da bateria.'], fontes: ['mgevs'] },
};

export const COM_CUIDADOS = Object.keys(MARCAS);

// Estas só vendem elétrico e híbrido aqui (a GWM tem também diesel): "gasolina" na central não quer dizer que não é híbrido.
const SO_ELETRIFICADA = ['BYD', 'GWM'];
const incerto = (tipo, nome) => tipo === null || (tipo === 'comum' && SO_ELETRIFICADA.includes(nome));

const vale = (so, { modelo, tipo, nome }) => {
  if (!so) return true;
  if (so instanceof RegExp) return Boolean(modelo) && so.test(modelo);
  return tipo === so || incerto(tipo, nome); // sem saber se é híbrido ou elétrico, mostra os dois
};

// 'elétrico', 'híbrido a gasolina', 'gasolina'… (do carro) → 'eletrico', 'hibrido', 'comum' ou null.
const tipoDoCarro = (combustivel) => (!combustivel ? null : /híbrido/.test(combustivel) ? 'hibrido' : combustivel === 'elétrico' ? 'eletrico' : 'comum');

// → { nomes, assuntos: [{ titulo, linhas, fontes }], ausente }. A marca pode vir dupla ("Peugeot ou Citroën"): junta as duas.
export function sobreAMarca({ marca, modelo = null, ano = null, combustivel = null } = {}) {
  const nomes = String(marca ?? '').replace(/\s*\(.*\)/, '').split(/,\s*|\s+ou\s+/).filter(Boolean);
  const tipo = tipoDoCarro(combustivel);
  const assuntos = [];
  for (const nome of nomes) {
    for (const a of MARCAS[nome] ?? []) {
      if (!vale(a.so, { modelo, tipo, nome }) || (ano && (ano < (a.desde ?? 0) || ano > (a.ate ?? Infinity)))) continue;
      const titulo = nomes.length > 1 ? `${nome}: ${a.titulo}` : a.titulo + (incerto(tipo, nome) && typeof a.so === 'string' && !/^Híbrido/.test(a.titulo) ? (a.so === 'eletrico' ? ' (elétrico)' : ' (híbrido)') : '');
      assuntos.push({ titulo, linhas: a.linhas, fontes: a.fontes });
    }
    if (tipo === 'eletrico' && TOMADA[nome]) assuntos.push({ titulo: 'O que a tomada responde', ...TOMADA[nome] });
  }
  if (nomes.includes('Fiat')) for (const r of recallsDoCarro({ modelo, ano })) assuntos.unshift({ titulo: 'Recall do câmbio Dualogic', linhas: [r.texto, 'Só se o carro é automatizado. Confira pela placa na consulta oficial.'], fontes: [r.fonte, 'senatran'] });
  return { nomes, assuntos, ausente: nomes.length > 0 && !assuntos.length };
}
