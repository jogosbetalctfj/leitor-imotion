// Teste do adaptador: quais comandos o ELM327 cumpre de verdade e quais ele finge.
// Clones baratos respondem "OK" a comandos que não executam. Cada teste usa o motor (7E8)
// como referência e só manda o pedido OBD de leitura 01 00 (o mesmo do passo "Ligar com o carro").
import { analisar } from './protocolo.js';
import { TempoEsgotado } from './elm.js';

async function tentar(elm, cmd, opcoes) {
  try {
    return await elm.enviar(cmd, opcoes);
  } catch (e) {
    if (e instanceof TempoEsgotado) return '';
    throw e;
  }
}

const respostaDe = (texto) => String(texto ?? '').replace(/\n/g, ' | ').slice(0, 120) || '(nada)';
const so = (texto, palavra) => String(texto ?? '').trim().toUpperCase() === palavra;
const ids = (texto) => new Set(analisar(texto, '6').quadros.map((q) => q.id).filter(Boolean));

// Filtro e cabeçalho: com o pedido indo só para o câmbio (ou com o filtro só no 7E9),
// o motor (7E8) não pode aparecer. Se aparecer, o adaptador ignorou o comando.
function julgarFiltro(texto, oQue) {
  const a = analisar(texto, '6');
  if (ids(texto).has('7E8')) return { cumpre: false, detalhe: `o motor (7E8) apareceu: o adaptador ignorou ${oQue}` };
  if (a.quadros.length || a.erros.some((e) => e.linha.includes('NO DATA'))) return { cumpre: true, detalhe: 'o motor ficou de fora, como devia' };
  return { cumpre: null, detalhe: 'resposta inesperada: não deu para saber' };
}

export const TESTES = [
  { id: 'MA', comando: 'ATMA', nome: 'Escutar a rede' },
  { id: 'SH', comando: 'ATSH', nome: 'Endereçar o pedido a um módulo' },
  { id: 'CRA', comando: 'ATCRA', nome: 'Filtro de recepção' },
  { id: 'CFCM', comando: 'ATCF/ATCM', nome: 'Filtro por máscara' },
  { id: 'CAF0', comando: 'ATCAF0', nome: 'Modo cru (quadro inteiro)' },
  { id: 'KW', comando: 'ATKW', nome: 'Mostrar as palavras-chave da linha K' },
];

// motor: o motor respondeu em 7E8 no passo "Ligar com o carro" (é a referência dos testes).
export async function testarAdaptador(elm, { motor = true } = {}) {
  const testes = [];
  const anotar = (id, r, resposta) => {
    const t = TESTES.find((x) => x.id === id);
    testes.push({ ...t, cumpre: r.cumpre, detalhe: r.detalhe, resposta: respostaDe(resposta) });
  };
  const semReferencia = { cumpre: null, detalhe: 'sem o motor em 7E8 para comparar' };

  // 1. ATMA: um ELM327 de verdade fica escutando até ser interrompido; nunca responde "OK".
  await tentar(elm, 'ATCRA');
  await tentar(elm, 'ATAR');
  let ma = '';
  try {
    ma = await elm.escutar(400);
  } catch (e) {
    if (!(e instanceof TempoEsgotado)) throw e;
    ma = null;
  }
  if (ma === null) anotar('MA', { cumpre: null, detalhe: 'o adaptador não voltou depois da escuta' }, '');
  else if (so(ma, 'OK')) anotar('MA', { cumpre: false, detalhe: 'respondeu "OK" e não escutou (um ELM327 de verdade fica escutando até ser interrompido)' }, ma);
  else if (ma.includes('?')) anotar('MA', { cumpre: false, detalhe: 'não conhece o comando (?)' }, ma);
  else {
    const n = analisar(ma, '6').quadros.length;
    anotar('MA', { cumpre: true, detalhe: n ? `escutou: ${n} quadro(s) da rede` : 'escutou (a rede estava calada nesse instante)' }, ma);
  }

  // 2. ATSH: pedido 01 00 endereçado ao câmbio (7E1). O motor não pode responder.
  await tentar(elm, 'ATSH7E1');
  // v6: ninguém responde a este pedido, e no modo automático o ELM327 refaz a busca do protocolo antes do
  // NO DATA. No carro real (22/12/2026) isso passou de 3 s e o teste ficou "não deu para saber".
  const sh = await tentar(elm, '0100', { timeout: 10000 });
  anotar('SH', motor ? julgarFiltro(sh, 'o endereço (ATSH7E1)') : semReferencia, sh);
  await tentar(elm, 'ATSH7DF');

  // 3. ATCRA: pedido a todos, mas só aceitando respostas de 7E9.
  await tentar(elm, 'ATCRA7E9');
  const cra = await tentar(elm, '0100', { timeout: 3000 });
  anotar('CRA', motor ? julgarFiltro(cra, 'o filtro (ATCRA7E9)') : semReferencia, cra);
  await tentar(elm, 'ATCRA');
  await tentar(elm, 'ATAR');

  // 4. ATCF/ATCM: o mesmo filtro, pelo outro jeito (o que a escuta usa).
  await tentar(elm, 'ATCF7E9');
  await tentar(elm, 'ATCM7FF');
  const cf = await tentar(elm, '0100', { timeout: 3000 });
  anotar('CFCM', motor ? julgarFiltro(cf, 'o filtro (ATCF/ATCM)') : semReferencia, cf);
  await tentar(elm, 'ATCRA');
  await tentar(elm, 'ATAR');

  // 5. ATCAF0: o pedido vai montado à mão (02 01 00) e a resposta mostra o byte de tamanho (06).
  await tentar(elm, 'ATCAF0');
  const caf = await tentar(elm, '020100', { ctx: 'cru', timeout: 3000 });
  await tentar(elm, 'ATCAF1');
  if (!motor) anotar('CAF0', semReferencia, caf);
  else {
    const q = analisar(caf, '6').quadros.find((x) => x.id === '7E8');
    const b = q?.bytes ?? [];
    if (b[0] === 0x06 && b[1] === 0x41 && b[2] === 0x00) anotar('CAF0', { cumpre: true, detalhe: 'mandou o quadro cru e mostrou o byte de tamanho' }, caf);
    else if (b[0] === 0x41 && b[1] === 0x00) anotar('CAF0', { cumpre: false, detalhe: 'esconde o byte de tamanho: continua formatando' }, caf);
    else anotar('CAF0', { cumpre: false, detalhe: 'o motor não reconheceu o pedido cru: o adaptador não mandou o quadro como veio' }, caf);
  }

  // 6. ATKW: mostra as palavras-chave ("1:xx 2:xx"). "OK" é sinal de comando fingido.
  //    v5: antes de qualquer início da linha K, o ELM327 mostra "1:-- 2:--" (adaptador novo, 22/12/2026): também vale.
  const kw = await tentar(elm, 'ATKW');
  if (/1:\s*[0-9A-F]{2}\s*2:\s*[0-9A-F]{2}/i.test(kw)) anotar('KW', { cumpre: true, detalhe: 'mostra as palavras-chave' }, kw);
  else if (/1:\s*--\s*2:\s*--/.test(kw)) anotar('KW', { cumpre: true, detalhe: 'mostra as palavras-chave no formato certo (ainda sem início da linha K)' }, kw);
  else if (so(kw, 'OK')) anotar('KW', { cumpre: false, detalhe: 'respondeu "OK" em vez de mostrar as palavras-chave' }, kw);
  else anotar('KW', { cumpre: null, detalhe: 'resposta sem palavras-chave: não deu para saber' }, kw);

  await tentar(elm, 'ATSH7DF');
  return { testes, ...veredito(testes) };
}

export function veredito(testes) {
  const falsos = testes.filter((t) => t.cumpre === false);
  const certos = testes.filter((t) => t.cumpre === true);
  if (falsos.length) {
    return {
      tipo: 'clone',
      falsos: falsos.map((t) => t.id),
      texto: `finge ${falsos.length} de ${testes.length} comando(s): ${falsos.map((t) => t.comando).join(', ')}`,
    };
  }
  if (certos.length === testes.length) return { tipo: 'cumpre', falsos: [], texto: `cumpre os ${testes.length} comandos testados` };
  return { tipo: 'parcial', falsos: [], texto: `${certos.length} de ${testes.length} confirmados; o resto não deu para testar` };
}

// O adaptador cumpre estes comandos? Só um "não" comprovado conta contra (sem teste = segue).
export function cumpre(teste, ...ids) {
  return ids.every((id) => teste?.testes?.find((t) => t.id === id)?.cumpre !== false);
}

// Comprovadamente cumpre (o teste rodou e passou).
export function comprovado(teste, ...ids) {
  return ids.every((id) => teste?.testes?.find((t) => t.id === id)?.cumpre === true);
}

export function fingidos(teste, ...ids) {
  const t = teste?.testes ?? [];
  return ids.filter((id) => t.find((x) => x.id === id)?.cumpre === false).map((id) => TESTES.find((x) => x.id === id).comando);
}
