// Texto da leitura para o WhatsApp. Só fatos: o que o carro respondeu, o que a oficina informou e o que ficou AUSENTE.
// Não leva chassi, placa, nome nem o apelido do carro (o apelido fica no celular da oficina).
import { nomeDaFalha } from './falhas.js';
import { VERSAO } from './leitura-oficina.js';

export const COMBUSTIVEIS = ['Gasolina', 'Etanol', 'Misturado', 'GNV', 'Diesel', 'Não sei'];
const NO_CAMBIO = 'Câmbio ou embreagem';
export const QUEIXAS = ['Luz acesa', 'Falhando', 'Sem força', 'Gastando muito', 'Não pega', 'Esquentando', NO_CAMBIO, 'Revisão', 'Outra coisa'];
export const ANOS = ['Até 2008', '2009 ou 2010', '2011 em diante', 'Não sei'];
export const grupoDoAno = (ano) => (!ano ? null : ano <= 2008 ? ANOS[0] : ano <= 2010 ? ANOS[1] : ANOS[2]);

export const numero = (n) => String(n).padStart(3, '0');

// "Volkswagen, ano-modelo 2015", só com o que a central informou. Vazio se ela não informou nada.
export function carroPelaCentral({ carro }) {
  const { marca, ano } = carro ?? {};
  if (marca) return ano ? `${marca}, ano-modelo ${ano}` : marca;
  return ano ? `Ano-modelo ${ano}` : '';
}

export function valor({ valor: v, un, casas = 0, sinal }) {
  const n = v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  const junto = un === '%' || un?.startsWith('°');
  return `${sinal && v > 0 ? '+' : ''}${n}${un ? `${junto ? '' : ' '}${un}` : ''}`;
}

// Tudo o que foi medido na hora. A tensão abre a lista: é medida pelo adaptador (por isso não tem PID) e existe mesmo sem nenhum sensor.
// O nome diz em que condição ela foi medida: com a chave ligada a bateria já gasta, e o valor não se compara com o de repouso.
export function medidas(r) {
  const v = r.adaptador?.tensao;
  const nome = r.motorLigado === null ? 'tensão da bateria' : `tensão com ${r.motorLigado ? 'o motor ligado' : 'a chave ligada'}`;
  return [...(v == null ? [] : [{ nome, un: 'V', casas: 1, valor: v }]), ...r.sensores, ...r.sondas];
}

// Frio: a central diz que está ("aberta, motor ainda frio") ou o motor roda com a água abaixo de 71 °C,
// o "motor aquecido" da norma do OBD-II (160 °F, CARB, 13 CCR 1968.2). No morno a sonda já corrige, mas a mistura ainda não se julga.
export function notaDoMotorFrio(r) {
  const agua = r.sensores.find((s) => s.pid === 0x05)?.valor;
  const frio = r.malha?.includes('ainda frio') || (r.motorLigado && agua < 71);
  return frio ? 'Com o motor frio, o ajuste de combustível e as sondas ainda não servem para julgar a mistura.' : '';
}

// Quando a página esperou o motor esquentar antes de ler (ver esquentar.js).
export function aquecimento({ espera }) {
  if (espera?.de == null) return '';
  const tempo = espera.min < 1 ? 'menos de 1 min' : `${espera.min} min`;
  return `a água foi de ${espera.de}°C a ${espera.ate}°C em ${tempo}${espera.motivo === 'parou de subir' ? ' e parou de subir' : ''}`;
}

// Carro a gás também roda no álcool ou na gasolina: ter o kit não diz em qual estava. Sem a resposta, o texto não escolhe.
function combustivelNaHora({ combustivel, noGas }) {
  if (!combustivel) return null;
  if (combustivel !== 'GNV') return combustivel.toLowerCase();
  if (noGas == null) return 'não confirmado (o carro tem kit de gás)';
  return noGas ? 'GNV' : 'álcool ou gasolina (o carro tem kit de gás)';
}

// O navegador se apresenta com uma lista: a marca, o motor (Chromium) e uma marca falsa, posta de propósito ("Not A;Brand").
export function navegador(marcas = []) {
  const m = marcas.find(({ brand }) => !/^chromium$|not.a.brand/i.test(brand)) ?? marcas.find(({ brand }) => brand === 'Chromium');
  return m ? `${m.brand} ${m.version}` : null;
}

export function dataHora(iso, fuso) {
  const op = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: fuso };
  return new Intl.DateTimeFormat('pt-BR', op).format(new Date(iso)).replace(',', '');
}

// ['confirmada', 'pendente', 'permanente'] → "confirmada, pendente e permanente"
export const emFrase = (lista) => (lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista.at(-1)}` : lista.join(''));

// O módulo do câmbio às vezes responde ao OBD padrão, mas só com o básico (7E9 no CAN, 18 na linha K).
const CAMBIO = /^(7E9|18|18DAF118)$/;
const cambioRespondeu = (r) => r.modulos.some((id) => CAMBIO.test(id));
export const foraDoAlcance = (r) => [cambioRespondeu(r) ? 'detalhes do câmbio' : 'câmbio', 'ABS', 'airbag', 'painel'];

// Carro que veio pelo câmbio pode sair desta leitura sem falha nenhuma. O I-Motion, câmbio da Volkswagen, tem leitor próprio neste site.
// null: a queixa é outra. leitor: mostrar o caminho até ele, também quando a central não disse a marca. \u2011 é o hífen que não quebra a linha.
export function avisoDoCambio({ queixas, leitura: r }) {
  if (!queixas.includes(NO_CAMBIO)) return null;
  const marca = r.carro?.marca;
  const leitor = !marca || marca === 'Volkswagen';
  const [titulo, porque] = cambioRespondeu(r)
    ? ['Do câmbio, esta leitura só traz o básico', 'Os detalhes ficam no módulo dele.']
    : ['O defeito do câmbio não aparece nesta leitura', 'Ela é só do motor.'];
  const saida = leitor
    ? 'Para Volkswagen I\u2011Motion, este site tem um leitor do câmbio. Comece nele por "Só testar o adaptador": nem todo adaptador lê o câmbio.'
    : 'Câmbio automático ou automatizado pede um scanner que leia o módulo dele.';
  return { titulo, texto: `${porque} ${saida}`, leitor };
}

const MOTIVO = {
  'não suportado': 'o carro disse que não oferece essa lista',
  'sem resposta': 'o carro não respondeu a esse pedido',
  cortada: 'a resposta veio incompleta, leia de novo',
};

// O que ficou sem resposta, em frases. Vai para a tela e para o texto.
export function ausentes(r) {
  const lista = Object.entries(r.listas)
    .filter(([, estado]) => estado !== 'lida')
    .map(([tipo, estado]) => `falhas ${tipo}s (${MOTIVO[estado]})`);
  if (r.luz === null) lista.push('luz da injeção (o carro não respondeu)');
  if (r.falhas.length && r.retrato.estado !== 'lida') lista.push('retrato do momento da falha (o carro não respondeu)');
  if (!r.sensores.length) lista.push('sensores (o carro não respondeu)');
  // undefined = leitura guardada por uma versão que ainda não perguntava
  if (r.carro === null) lista.push('marca e ano do carro (não vieram da central)');
  else if (r.carro && !r.carro.marca) lista.push('marca do carro (fabricante fora da nossa lista)');
  else if (r.carro && !r.carro.ano) lista.push('ano do carro (o chassi não informa)');
  return lista;
}

export const outroModulo = (r, f) => (f.modulo !== r.motor ? f.modulo : null);

// Cada pedido e a resposta em uma linha: "0101: 7E8 06 41 01 81 07 65 01".
export function linhasDoLog(log) {
  const linhas = [];
  for (const { dir, texto } of log) {
    const t = texto.replace(/\s*\n\s*/g, ' | ');
    if (dir === '>') linhas.push(`${t}:`);
    else if (linhas.length) linhas[linhas.length - 1] += ` ${t}`;
  }
  return linhas;
}

const emLinha = (sensores) => sensores.map((s) => `${s.nome} ${valor(s)}`).join(' · ');
export const SIMULADO = '*CARRO SIMULADO, dados inventados*';
const bruto = (log) => (log.length ? ['', '*Dados brutos, para conferência:*', ...linhasDoLog(log)] : []);

// caso: { n, ano, combustivel, noGas, queixas, apagou, mesmoCarro }; aparelho: "SM-A546E · Android 16 · Google Chrome 147" (opcional)
export function textoDaLeitura(r, caso, { log = [], aparelho = null, fuso, simulado = false } = {}) {
  const t = [...(simulado ? [SIMULADO] : []), `*Leitura ${numero(caso.n)}* · ${dataHora(r.quando, fuso)}`];
  const motor = r.motorLigado === null ? '' : ` · motor ${r.motorLigado ? 'ligado' : 'desligado'}`;
  const carro = [carroPelaCentral(r), caso.mesmoCarro && `o mesmo da leitura ${numero(caso.mesmoCarro)}`].filter(Boolean).join(' · ');
  if (carro) t.push(`*Carro:* ${carro}`);
  t.push(`*Luz da injeção:* ${r.luz === null ? 'AUSENTE' : r.luz ? 'acesa' : 'apagada'}${motor}`, '');

  if (r.falhas.length) {
    t.push(`*Falhas (${r.falhas.length}):*`);
    for (const f of r.falhas) {
      const m = outroModulo(r, f);
      t.push(`• ${f.codigo} (${emFrase(f.tipos)}${m ? `, módulo ${m}` : ''}): ${nomeDaFalha(f.codigo).texto}`);
    }
  } else t.push(`*Falhas:* ${r.listas.confirmada === 'lida' ? 'nenhuma guardada no motor' : 'AUSENTE'}`);

  if (r.retrato.codigo) t.push('', `*Retrato do momento da ${r.retrato.codigo}:*`, emLinha(r.retrato.valores) || 'AUSENTE');
  const agora = medidas(r);
  if (agora.length) t.push('', '*Agora:*', emLinha(agora), ...[r.malha && `malha ${r.malha}`, notaDoMotorFrio(r)].filter(Boolean));
  if (aquecimento(r)) t.push(`*Antes de ler, esperei o motor esquentar:* ${aquecimento(r)}`);
  if (r.testes?.length) {
    const faltam = r.testes.filter((x) => !x.completo).map((x) => x.nome);
    t.push('', `*Testes internos do carro:* ${r.testes.length - faltam.length} de ${r.testes.length} completos${faltam.length ? `. Faltam: ${faltam.join(', ')}` : ''}`);
  }

  const combustivel = combustivelNaHora(caso);
  const informado = [
    caso.queixas?.length && `queixa: ${caso.queixas.join(', ').toLowerCase()}`,
    combustivel && `combustível na hora da leitura: ${combustivel}`,
    caso.ano && caso.ano !== grupoDoAno(r.carro?.ano) && `ano: ${caso.ano.toLowerCase()}`, // o que veio da central já está em "Carro"
    caso.apagou && 'precisou apagar a falha com outro aparelho',
  ].filter(Boolean);
  if (informado.length) t.push('', `*A oficina informou:* ${informado.join(' · ')}`);

  const aus = ausentes(r);
  t.push('', ...(aus.length ? [`*AUSENTE:* ${aus.join('; ')}`] : []));
  t.push(`*Não foi lido:* ${foraDoAlcance(r).join(', ')}`, 'Só leitura, nada foi apagado. Sem chassi e sem placa.', '');

  const tecnico = [
    r.rede?.nome,
    r.norma && `norma ${r.norma}`,
    r.combustivel && `combustível pelo módulo: ${r.combustivel}`,
    r.central !== undefined && `central ${r.central ?? 'AUSENTE'}`,
    `adaptador ${r.adaptador?.versao ?? 'AUSENTE'}`,
    `${r.segundos} s`,
    `página ${r.versao}`,
    aparelho,
  ];
  t.push(`Técnico: ${tecnico.filter(Boolean).join(' · ')}`, ...bruto(log));
  return t.join('\n');
}

const NAO_LEU = {
  'nao-pareou': 'o celular não abriu o adaptador',
  'adaptador-mudo': 'o adaptador não respondeu',
  'carro-mudo': 'o carro não respondeu',
  caiu: 'a ligação caiu no meio da leitura',
};

// Quando não leu: o que aconteceu, para quem dá suporte. Sem dado do carro nem do dono.
export function textoDaFalha({ etapa, motivo, quando, ano, log = [], aparelho = null, fuso, simulado = false }) {
  return [
    ...(simulado ? [SIMULADO] : []),
    `*Não leu* · ${dataHora(quando, fuso)}`,
    `*O que aconteceu:* ${NAO_LEU[etapa]}`,
    ...(ano ? [`*Ano do carro:* ${ano.toLowerCase()}`] : []),
    `Técnico: ${[motivo && `aviso "${motivo}"`, `página ${VERSAO}`, aparelho].filter(Boolean).join(' · ')}`,
    ...bruto(log),
  ].join('\n');
}
