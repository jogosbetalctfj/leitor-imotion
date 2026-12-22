// Texto da leitura para o WhatsApp. Só fatos: o que o carro respondeu, o que a oficina informou e o que ficou AUSENTE.
// Não leva chassi, placa, nome nem o apelido do carro (o apelido fica no celular da oficina).
import { nomeDaFalha } from './falhas.js';
import { VERSAO } from './leitura-oficina.js';

export const COMBUSTIVEIS = ['Gasolina', 'Etanol', 'Misturado', 'GNV', 'Diesel', 'Não sei'];
export const QUEIXAS = ['Luz acesa', 'Falhando', 'Sem força', 'Gastando muito', 'Não pega', 'Esquentando', 'Câmbio', 'Revisão', 'Outra coisa'];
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
export function medidas(r) {
  const v = r.adaptador?.tensao;
  return [...(v == null ? [] : [{ nome: 'tensão da bateria', un: 'V', casas: 1, valor: v }]), ...r.sensores, ...r.sondas];
}

// Com o motor frio, a central ainda não usa a sonda para corrigir a mistura.
export const notaDoMotorFrio = (r) => (r.malha?.includes('ainda frio') ? 'o ajuste de combustível e as sondas só valem com o motor quente' : '');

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
export const foraDoAlcance = (r) => [r.modulos.some((id) => CAMBIO.test(id)) ? 'detalhes do câmbio' : 'câmbio', 'ABS', 'airbag', 'painel'];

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

const minuscula = (s) => (s === 'GNV' ? s : s.toLowerCase());
const emLinha = (sensores) => sensores.map((s) => `${s.nome} ${valor(s)}`).join(' · ');
export const SIMULADO = '*CARRO SIMULADO, dados inventados*';
const bruto = (log) => (log.length ? ['', '*Dados brutos, para conferência:*', ...linhasDoLog(log)] : []);

// caso: { n, ano, combustivel, queixas, apagou }; aparelho: "SM-A546E · Android 16 · Google Chrome 147" (opcional)
export function textoDaLeitura(r, caso, { log = [], aparelho = null, fuso, simulado = false } = {}) {
  const t = [...(simulado ? [SIMULADO] : []), `*Leitura ${numero(caso.n)}* · ${dataHora(r.quando, fuso)}`];
  const motor = r.motorLigado === null ? '' : ` · motor ${r.motorLigado ? 'ligado' : 'desligado'}`;
  if (r.carro) t.push(`*Carro:* ${carroPelaCentral(r)}`);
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
  const frio = notaDoMotorFrio(r);
  if (agora.length) t.push('', '*Agora:*', emLinha(agora), ...(r.malha ? [`malha ${r.malha}${frio && `: ${frio}`}`] : []));
  if (r.testes?.length) {
    const faltam = r.testes.filter((x) => !x.completo).map((x) => x.nome);
    t.push('', `*Testes internos do carro:* ${r.testes.length - faltam.length} de ${r.testes.length} completos${faltam.length ? `. Faltam: ${faltam.join(', ')}` : ''}`);
  }

  const informado = [
    caso.queixas?.length && `queixa: ${caso.queixas.join(', ').toLowerCase()}`,
    caso.combustivel && `combustível na hora da leitura: ${minuscula(caso.combustivel)}`,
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
