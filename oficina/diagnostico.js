// O diagnóstico: parte dos alertas do levantamento e procura a causa que explica o maior número deles.
// Sem alerta e sem queixa, não há causa nenhuma: a página diz que o carro não acusou nada.
import { SEM_ALERTA } from './saber/queixas.js';
import { SISTEMAS, sistemaDoCodigo } from './saber/causas.js';
import { FAMILIAS } from './saber/cambio.js';
import { acharAlertas, examinar, situacao } from './exames.js';
import { nomeDaFalha } from './falhas.js';
import { emFrase, maiuscula, minuscula } from './formato.js';
import { HIPOTESES, hipotesesDoCambio, MISTURA } from './hipoteses.js';
import { noModulo } from './saber/modulos.js';

const CAMBIO = /^(7E9|18|18DAF118)$/; // o módulo do câmbio, quando responde ao OBD padrão
const FORCAS = [[6, 'forte'], [3, 'média'], [-Infinity, 'fraca']];
const texto = (x, s) => (typeof x === 'function' ? x(s) : x);
const simples = (x) => x.texto ?? x;

// Junta as provas de uma causa. null: não abriu, ou o que pesa contra é maior.
function avaliar(h, s, ids) {
  const c = { peso: 0, pistas: [], contra: [], falta: [], explica: new Set(), responde: new Set(), aberta: false };
  const efeitos = [];
  const p = {
    a: (n, frase) => {
      c.peso += n;
      c.pistas.push(frase);
    },
    codigo: (regra, n, frase) => {
      const achados = [...ids].filter((id) => regra.test(id) && !c.explica.has(id));
      if (!achados.length) return;
      p.a(n, `${emFrase(achados)}: ${frase}.`);
      for (const id of achados) c.explica.add(id);
      c.aberta = true;
    },
    alerta: (id, n, frase) => {
      p.contou(n, frase);
      if (ids.has(id)) c.explica.add(id);
    },
    contou: (n, frase) => {
      p.a(n, frase);
      c.aberta = true;
    },
    sintoma: (qual, n, frase) => {
      if (!s.sintoma(qual)) return;
      p.a(n, frase);
      c.responde.add(qual);
    },
    queixa: (qual, n, frase) => {
      p.sintoma(qual, n, frase);
      if (s.sintoma(qual)) c.aberta = true;
    },
    efeito: (regra, frase, exame) => efeitos.push([regra, frase, exame]),
    contra: (n, frase) => {
      c.peso -= n;
      c.contra.push(frase);
    },
    falta: (frase) => c.falta.push(frase),
  };
  h.julgar(s, p);
  // Consequência só conta para quem já tem prova própria: não basta "poderia explicar".
  if (c.aberta || c.peso >= 2) {
    for (const [regra, frase, exame] of efeitos) {
      p.codigo(regra, 1, frase);
      if (c.aberta && ids.has(exame)) c.explica.add(exame);
    }
  }
  return c.aberta && c.peso > 0 ? c : null;
}

function montar(h, c, s) {
  const q = SISTEMAS[h.sistema];
  const soPendente = [...c.explica].length > 0 && s.r.falhas.length > 0 && [...c.explica].every((id) => s.r.falhas.some((f) => f.codigo === id && f.tipos.every((t) => t === 'pendente')));
  let forca = FORCAS.find(([n]) => c.peso >= n)[1];
  if (forca === 'forte' && (soPendente || !c.explica.size)) forca = 'média'; // o carro ainda não confirmou, ou só há a queixa
  if (h.soSistema) forca = 'fraca';
  return {
    id: h.id, titulo: texto(h.titulo, s), sistema: h.sistema ?? null, familia: h.familia ?? null, peso: c.peso, forca, explica: [...c.explica], responde: [...c.responde],
    pistas: c.pistas, contra: c.contra, falta: [...new Set(c.falta)], porque: texto(h.porque, s), teste: texto(h.teste, s), cadeia: h.cadeia?.(s) ?? [],
    evita: h.evita ?? q?.evita ?? [], naoGaste: h.naoGaste !== undefined ? h.naoGaste : q && !q.naoGaste.startsWith('AUSENTE') ? q.naoGaste : null, fontes: h.fontes ?? q?.fontes ?? [], pare: Boolean(texto(h.pare, s)), antes: Boolean(h.antes), soSistema: Boolean(h.soSistema),
  };
}

// Código que a norma deixa para cada fabricante. Os outros (P0, P2, U0…) valem para todas as marcas.
const DO_FABRICANTE = /^P1|^P3[0-3]|^[BCU][1-3]/;

// Falha que nenhuma causa explica: a página aponta ao menos o sistema dela, sem chamar isso de causa.
function doSistema(alertas) {
  const grupos = new Map();
  const noProprio = (a) => a.tipo === 'cambio' || (a.tipo === 'modulo' && a.quem.includes('câmbio')); // veio do módulo do câmbio, não pelo motor
  const doProprio = alertas.some(noProprio);
  for (const a of alertas) {
    const c = a.codigo;
    const deOutro = a.tipo === 'modulo' && !/^[PU]/.test(c); // C, B e os números da Volkswagen só dizem algo junto com o nome do módulo
    const id = CAMBIO.test(a.modulo) || noProprio(a) ? 'cambio' : deOutro ? a.quem[0] : sistemaDoCodigo(c) ?? (/^P(0[789]|27|28)/.test(c) ? 'cambio' : DO_FABRICANTE.test(c) ? 'marca' : c);
    grupos.set(id, [...(grupos.get(id) ?? []), c]);
  }
  return [...grupos].map(([id, cs]) => {
    const doModulo = alertas.filter((a) => cs.includes(a.codigo) && a.quem?.[0] === id);
    if (doModulo.length) {
      return {
        id: `modulo-${id}`, sistema: null, soSistema: true, titulo: `Falha ${noModulo(id)}`,
        julgar: (s, p) => doModulo.forEach((a) => p.codigo(new RegExp(`^${a.codigo}$`), 1, minuscula(a.texto))),
        porque: 'A causa mais comum dela ainda não está nesta página: AUSENTE.',
        teste: 'Bateria boa primeiro: tensão baixa grava falha em qualquer módulo. Se ela volta, veja o conector e o fio da peça que o código cita, ou pesquise o código junto com a marca e o nome do módulo.',
      };
    }
    const q = SISTEMAS[id];
    const julgar = (s, p) => p.codigo(new RegExp(`^(${cs.join('|')})$`), 1, q ? `${cs.length > 1 ? 'são' : 'é'} do sistema "${q.nome}"` : id === 'cambio' ? `${cs.length > 1 ? 'vieram' : 'veio'} do câmbio` : id === 'marca' ? 'sem descrição pública confirmada' : 'ainda sem explicação nesta página');
    if (q) return { id: `sistema-${id}`, sistema: id, soSistema: true, julgar, titulo: q.nome, porque: q.causas.slice(0, 2).map(simples).join(' '), teste: simples(q.confirma[0]) };
    if (id === 'cambio') {
      return {
        id: 'sistema-cambio', sistema: null, soSistema: true, julgar, titulo: 'Falha do câmbio',
        porque: doProprio ? 'O próprio módulo do câmbio guardou a falha. A causa mais comum dela ainda não está nesta página: AUSENTE.' : 'O motor só repassa o aviso. O detalhe fica no módulo do câmbio.',
        teste: doProprio ? 'Bateria boa primeiro, e depois o nível e o estado do fluido do câmbio. Só então pesquise o código junto com o nome do câmbio.' : 'Peça a leitura do módulo do câmbio num scanner que fale com ele. Antes, bateria boa e o nível do fluido.',
      };
    }
    if (id === 'marca') return { id: 'sistema-marca', sistema: null, soSistema: true, julgar, titulo: 'Falha própria da marca', porque: 'O código é do fabricante, e não há descrição pública confirmada nesta página: AUSENTE.', teste: 'Pesquise o código junto com a marca e o motor, ou leia no scanner da marca.' };
    const nome = nomeDaFalha(id);
    return { id: `sistema-${id}`, sistema: null, soSistema: true, julgar, titulo: nome.fonte === 'AUSENTE' ? 'Falha sem explicação nesta página' : maiuscula(nome.texto), porque: 'A causa mais comum dela ainda não está nesta página: AUSENTE.', teste: 'Comece pelo conector e pelo fio da peça que o código cita, com a chave desligada. Depois pesquise o código junto com a marca e o motor.' };
  });
}

// Cada problema: a causa mais provável e as outras que explicariam a mesma coisa.
function acharProblemas(s, alertas) {
  const ids = new Set(alertas.filter((a) => a.tipo !== 'luz').map((a) => a.id));
  const avaliadas = [...HIPOTESES, ...hipotesesDoCambio(s)].map((h) => ({ h, c: avaliar(h, s, ids) })).filter((x) => x.c).map(({ h, c }) => montar(h, c, s)).sort((a, b) => b.peso - a.peso);
  const explicados = new Set(avaliadas.flatMap((c) => c.explica));
  const orfaos = alertas.filter((a) => a.codigo && !explicados.has(a.id));
  const todas = [...avaliadas, ...doSistema(orfaos).map((h) => montar(h, avaliar(h, s, ids), s))];

  // Uma causa que explica dois alertas vale mais que duas causas separadas: é isso que se chama de raiz do problema.
  const alcance = (c, faltam) => c.peso + 2 * c.explica.filter((id) => faltam.has(id)).length;
  const problemas = [];
  const faltam = new Set(ids);
  const servem = (c) => !problemas.some((x) => x.causa === c) && c.explica.some((id) => faltam.has(id));
  for (let c = todas.filter(servem); c.length; c = todas.filter(servem)) {
    const causa = c.reduce((a, b) => (alcance(b, faltam) > alcance(a, faltam) ? b : a));
    problemas.push({ causa, outras: [] });
    for (const id of causa.explica) faltam.delete(id);
  }
  // Causa que só a pessoa abriu, contando: entra se nenhum problema já responde ao que ela contou.
  const daPessoa = todas.filter((c) => !c.explica.length && !c.responde.every((q) => problemas.some((x) => x.causa.responde.includes(q))))
    .concat(todas.filter((c) => !c.explica.length && !c.responde.length));
  if (daPessoa.length) problemas.push({ causa: daPessoa.reduce((a, b) => (b.peso > a.peso ? b : a)), outras: [] });
  for (const x of problemas) {
    const mesma = (c) => (x.causa.explica.length ? c.explica.some((id) => x.causa.explica.includes(id)) : !c.explica.length);
    x.outras = todas.filter((c) => !problemas.some((y) => y.causa === c) && c.peso >= 2 && mesma(c)).slice(0, 2);
  }
  const vez = (c) => (c.pare ? 0 : c.antes ? 1 : 2);
  return problemas.sort((a, b) => vez(a.causa) - vez(b.causa) || b.causa.peso - a.causa.peso);
}

// ---------- perguntas: só depois do diagnóstico, e só as que podem mudar a causa ----------
const SIM_NAO = ['Sim', 'Não'];
const algum = (s, ...sintomas) => sintomas.some((q) => s.sintoma(q));
const misturaFora = (s) => s.tem(MISTURA) || Math.abs(s.ajuste ?? 0) > 10;
// se(s): a pergunta tem a ver com o que este carro acusou, ou com o sintoma que a pessoa marcou?
export const PERGUNTAS = [
  {
    id: 'quando', curto: 'quando acontece', titulo: 'Quando acontece?', apoio: 'pode marcar mais de um', varias: true, opcoes: ['Frio', 'Quente', 'Na marcha lenta', 'Acelerando', 'Na chuva', 'O tempo todo'],
    se: (s) => s.queimaRuim || misturaFora(s) || s.tem(/^P038|^P06[78]/) || algum(s, 'Falhando', 'Sem força', 'Não pega'),
  },
  { id: 'velas', curto: 'velas trocadas há pouco', titulo: 'As velas foram trocadas há pouco?', apoio: 'nos últimos 20 mil km', opcoes: SIM_NAO, se: (s) => s.queimaRuim || algum(s, 'Falhando') },
  { id: 'depoisDeAbastecer', curto: 'ruim de pegar depois de abastecer', titulo: 'Fica ruim de pegar logo depois de abastecer?', opcoes: SIM_NAO, se: (s) => !s.diesel && (s.tem(/^P04[2-5]/) || s.ajuste < -10 || s.tem(/^P017[25]/) || algum(s, 'Não pega')) },
  { id: 'outroPosto', curto: 'começou depois de abastecer', titulo: 'Começou depois de abastecer, ou de trocar o combustível?', opcoes: SIM_NAO, se: (s) => misturaFora(s) || s.queimaGeral || algum(s, 'Falhando') },
  { id: 'completaAgua', curto: 'completa a água', titulo: 'Precisa completar a água do motor?', opcoes: SIM_NAO, se: (s) => s.tem(/^P0217|^P048[0-5]|^P012[568]|^P2560/) || s.agua >= 108 || algum(s, 'Esquentando') },
  { id: 'mexeuBateria', curto: 'bateria desligada há pouco', titulo: 'A bateria foi desligada ou trocada há pouco?', opcoes: SIM_NAO, se: (s) => s.tem(/^P05(0[5-9]|1[0189])|^P063[89]|^P21(0\d|1\d|7[2-6])/) },
  { id: 'parado', curto: 'ficou dias parado', titulo: 'Ficou vários dias parado?', opcoes: SIM_NAO, se: (s) => s.tem(/^P056[0-2]/) || ['descarregada', 'baixa'].includes(s.ex.tensao?.estado) || algum(s, 'Não pega') },
  { id: 'oleo', curto: 'óleo em dia', titulo: 'A troca de óleo está em dia?', opcoes: SIM_NAO, se: (s) => s.tem(/^P00(1|2[0-5])|^P052[0-4]|^P20(8[89]|9[0-5])|^P26(4[5-9]|5\d|6[0-4])/) },
  { id: 'trajetoCurto', curto: 'só roda perto', titulo: 'Só roda perto, menos de 15 minutos por vez?', opcoes: SIM_NAO, se: (s) => s.diesel && !s.r.viagens && s.tem(/^P200[23]|^P24(4[AB]|5|6)|^P040/) },
];
const NO_MAXIMO = 3;

const marcaDoResultado = (problemas) => problemas.map((x) => `${x.causa.id} ${x.causa.forca}`).join('|');

// Faz a conta com cada resposta possível: pergunta que não muda nada não aparece. Respondida continua à vista, para poder desfazer.
function escolherPerguntas(r, caso, { s, problemas }) {
  const respostas = caso.respostas ?? {};
  const agora = marcaDoResultado(problemas);
  const muda = ({ id, opcoes, varias }) => opcoes.some((o) => marcaDoResultado(problemasDe(r, { ...caso, respostas: { ...respostas, [id]: varias ? [o] : o } }).problemas) !== agora);
  const feitas = PERGUNTAS.filter((q) => (Array.isArray(respostas[q.id]) ? respostas[q.id].length : respostas[q.id] != null));
  const novas = PERGUNTAS.filter((q) => !feitas.includes(q) && q.se(s) && muda(q)).slice(0, Math.max(0, NO_MAXIMO - feitas.length));
  return PERGUNTAS.filter((q) => feitas.includes(q) || novas.includes(q));
}

function problemasDe(r, caso) {
  const s = situacao(r, caso);
  const exames = examinar(s);
  s.ex = Object.fromEntries(exames.map((e) => [e.id, e]));
  const alertas = acharAlertas(s, exames);
  return { s, exames, alertas, problemas: acharProblemas(s, alertas) };
}

// r: a leitura. caso: { queixas, combustivel, noGas, respostas }, tudo informado depois dela.
// → { exames, alertas, problemas: [{ causa, outras }], guias: [{ queixa, passos, fontes }], perguntas }
export function diagnosticar(r, caso = {}) {
  const tudo = problemasDe(r, caso);
  const { exames, alertas, problemas } = tudo;
  // Sintoma que nenhuma causa com alguma força responde: a página mostra por onde começar, em vez de adivinhar.
  const semResposta = (q) => !problemas.some((x) => x.causa.forca !== 'fraca' && x.causa.responde.includes(q)) && !(q === 'Luz acesa' && (r.luz !== false || alertas.length));
  const guias = (caso.queixas ?? []).filter((q) => SEM_ALERTA[q] && semResposta(q)).map((q) => ({ queixa: q, ...SEM_ALERTA[q] }));
  return { exames, alertas, problemas, guias, perguntas: escolherPerguntas(r, caso, tudo) };
}

// O que a página sabe sobre uma falha: o sistema dela, para o "Entenda esta falha".
export function entender(codigo, familia = null) {
  if (familia) return { ...FAMILIAS[familia], analogia: null, naoGaste: FAMILIAS[familia].cuidado ?? null };
  return SISTEMAS[sistemaDoCodigo(codigo)] ?? null;
}
// A mesma coisa para a falha de outro módulo: quem diz o sistema é o assunto dela e, sem ele, quem a guardou.
const DO_ASSUNTO = { r: 'abs', b: 'abs', f: 'abs', g: 'abs', i: 'freio', t: 'bateria', a: 'airbag', p: 'airbag', l: 'airbag', c: 'airbag', x: 'airbag', o: 'airbag' };
const DO_MODULO = { ABS: 'abs', airbag: 'airbag', direção: 'direcao' };
const COM_CAUSAS = /[rait]/; // as causas mais comuns do sistema são as desta peça. Nas outras, a página conta só o que o sistema faz
export function entenderModulo({ codigo, assunto, quem }) {
  if (!assunto && /^[PU]/.test(codigo)) return entender(codigo);
  const q = SISTEMAS[DO_ASSUNTO[assunto] ?? quem.map((m) => DO_MODULO[m]).find(Boolean)];
  if (!q) return null;
  return COM_CAUSAS.test(assunto ?? '') || q === SISTEMAS.direcao ? q : { ...q, causas: [], confirma: [], evita: [] };
}
export const tituloDaFalha = (codigo) => maiuscula(nomeDaFalha(codigo).texto);
