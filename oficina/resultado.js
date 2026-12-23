// A tela do resultado, na ordem que a casa pediu (23/12/2026): a ficha do carro, o levantamento, os alertas, o diagnóstico que parte deles
// e, só no fim, "O que está acontecendo com o carro?". Responder refaz o diagnóstico na hora, sem ler de novo.
import { diagnosticar, entender, entenderModulo, PERGUNTAS, tituloDaFalha } from './diagnostico.js';
import { veredito } from './exames.js';
import { dataHora, emFrase, maiuscula, num, numero, plural, valor } from './formato.js';
import { $, barras, botao, dobra, el, fontes, lista, par, parDoSensor, pergunta, preencher, regua, semPular, trecho } from './pecas.js';
import { falhaDoCambio, sobreOCambio } from './saber/cambio.js';
import { sobreAMarca } from './saber/marcas.js';
import { ONDE_LEMOS, TIPO_DO_DEFEITO } from './saber/modulos.js';
import {
  COMBUSTIVEIS, QUEIXA_DE_CAMBIO, QUEIXAS, aquecimento, ausentes, avisoDoCambio, medidas, naoLidos, nomeDoCarro, nomeNoCambio, notaDoMotorFrio, outroModulo, perguntaCombustivel,
} from './texto.js';

let caso = null; // a leitura na tela
let d = null; // o diagnóstico dela, com o que a pessoa já respondeu
let casos = null;
let acoes = {}; // { esquentar(), lerCambio() }: o que só a tela principal sabe fazer
let blocos = new Map(); // as perguntas: ficam no lugar e só aparecem ou somem, para a tela não pular embaixo do dedo

export function abrirResultado(novo, { casos: guarda, ...outras }) {
  [caso, casos, acoes] = [novo, guarda, outras];
  d = diagnosticar(caso.leitura, caso);
  pintarVeredito();
  pintarFicha();
  pintarLevantamento();
  pintarAlertas();
  pintarDiagnostico();
  montarPerguntas();
  pintarResto();
}

// O que a pessoa contou entra na leitura, e a conta é refeita. Serve para esta tela e para a caixa de mandar.
export function contar(campos) {
  const antes = d;
  casos.mudar(caso.n, campos);
  d = diagnosticar(caso.leitura, caso);
  if (JSON.stringify([antes.exames, antes.alertas]) !== JSON.stringify([d.exames, d.alertas])) { // no gás, por exemplo, a mistura não se julga
    pintarVeredito();
    pintarLevantamento();
    pintarAlertas();
  }
  pintarDiagnostico();
  mostrarPerguntas();
  for (const b of blocos.values()) b.repintar();
  dizerOQueMudou(antes);
}

const junto = (s) => valor(s).replace(' ', '\u00a0'); // número e unidade na mesma linha
const semLista = () => caso.leitura.listas.confirmada !== 'lida';
const irPara = (id) => $(id).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });

// ---------- veredito ----------
// O que muda o sentido do resultado e precisa ser visto antes de confiar nele.
function notaDoVeredito(r) {
  if (!casos.guardou) return 'O celular não guardou esta leitura. Mande agora, antes de sair desta tela.';
  if (semLista()) {
    return r.contagem
      ? `O carro diz ter ${plural(r.contagem, 'falha confirmada', 'falhas confirmadas')}, mas a lista não chegou inteira. Leia de novo.`
      : 'A lista de falhas não chegou. Leia de novo.';
  }
  const km = r.sensores.find((s) => s.pid === 0x31);
  if (km?.valor < 100) return `A memória de falhas foi apagada há só ${junto(km)}. Uma falha antiga ainda pode voltar.`;
  const faltam = r.testes?.filter((t) => !t.completo).length;
  if (!d.alertas.length && faltam) return `${plural(faltam, 'teste interno do carro ainda não rodou', 'testes internos do carro ainda não rodaram')}: uma falha ainda pode aparecer.`;
  if (!d.alertas.length && r.luz === false && r.motorLigado === false) return 'Com o motor parado, a luz acende no painel só como teste.';
  return '';
}

function pintarVeredito() {
  const r = caso.leitura;
  const v = veredito(r, caso, d.alertas);
  const n = d.alertas.length;
  const motor = r.motorLigado === null ? '' : ` · motor ${r.motorLigado ? 'ligado' : 'desligado'}`;
  $('veredito').className = `veredito ${v}`;
  $('leitura-numero').textContent = `Leitura ${numero(caso.n)} · ${dataHora(r.quando)}`;
  $('veredito-titulo').textContent = { falha: plural(n, 'alerta', 'alertas'), pendente: plural(n, 'alerta ainda não confirmado', 'alertas ainda não confirmados'), incompleta: 'Leitura incompleta', limpa: 'Nenhum alerta' }[v];
  $('veredito-apoio').textContent = `Luz da injeção ${r.luz === null ? 'não informada pelo carro' : r.luz ? 'acesa' : 'apagada'}${motor}`;
  $('veredito-nota').textContent = notaDoVeredito(r);
}

// A resposta em uma linha, logo no alto, com o caminho até a explicação. E o aviso de não rodar, quando é o caso.
function pintarAtalho() {
  const causa = d.problemas[0]?.causa;
  preencher('atalho', causa && [el('span', 'rotulo', causa.soSistema ? 'Onde está' : 'Causa mais provável'), el('b', '', causa.titulo)]);
  $('atalho').onclick = () => irPara('etapa-diagnostico');
  const graves = d.problemas.filter((x) => x.causa.pare).map((x) => x.causa.titulo);
  preencher('pare', graves.length > 0 && [el('b', '', 'Não rode com este carro agora'), el('p', '', `${graves.join('. ')}. Desligue o motor e faça o teste do diagnóstico antes de sair com ele.`)]);
}

// ---------- 1. ficha ----------
const emAssunto = (a) => el('div', 'trecho', el('h4', '', a.titulo), lista(a.linhas), fontes(a.fontes, a.linhas.some((x) => x.nossa)));

function pintarFicha() {
  const r = caso.leitura;
  const carro = r.carro ?? {};
  const falta = ['marca', 'ano', 'modelo'].filter((x) => !carro[x]).concat(r.combustivel ? [] : 'combustível');
  const { nomes, assuntos, ausente } = sobreAMarca({ ...carro, combustivel: r.combustivel });
  const lido = r.cambio?.estado === 'lido';
  const guia = (lido ? r.cambio.sistema : r.cambio || carro.marca === 'Fiat') && sobreOCambio(carro, lido);
  const linhas = [
    carro.ano && (carro.marca || carro.modelo) && par('ano-modelo', String(carro.ano)),
    r.combustivel && par('combustível', r.combustivel),
    lido && r.cambio.sistema && par('câmbio', 'I\u2011Motion'),
    r.central && par('número da central', r.central),
  ].filter(Boolean);
  preencher('ficha',
    el('p', 'grande', nomeDoCarro(r, false) || 'O carro não disse qual é'),
    linhas.length > 0 && el('dl', 'valores', linhas),
    r.carro && el('p', 'apoio', `${carro.modelo ? 'O modelo é o provável, pelo começo do chassi. ' : ''}Não bate com o carro? A central pode ter vindo de outro.`),
    falta.length > 0 && el('p', 'apoio', el('b', '', 'AUSENTE: '), `${emFrase(falta)}. O carro não informou.`),
    assuntos.length > 0 && dobra(`Cuidados: ${emFrase(nomes)}`, assuntos.map(emAssunto)),
    ausente && el('p', 'apoio', el('b', '', 'AUSENTE: '), 'cuidados próprios da marca. Vale o manual do carro.'),
    guia && dobra(guia.titulo, guia.assuntos.map(emAssunto)));
}

// ---------- 2. levantamento ----------
const SINAL = { defeito: '!', atencao: '!', bom: '✓', neutro: '○' };
const NO_PLACAR = [['defeito', 'em vermelho'], ['atencao', 'em amarelo'], ['bom', 'em ordem'], ['neutro', 'sem julgar']];
const estaFora = (e) => e.tom === 'defeito' || e.tom === 'atencao';

function linhaDoExame(e) {
  return el('li', `exame tom-${e.tom}`,
    el('span', 'sinal', SINAL[e.tom]),
    el('div', 'exame-corpo',
      el('p', 'exame-nome', e.nome),
      el('p', 'exame-valor', el('b', '', e.valor), el('span', 'estado', e.estado)),
      estaFora(e) && e.regua && (e.regua.valor < e.regua.de || e.regua.valor > e.regua.ate) && regua(e.regua),
      estaFora(e) && e.contas?.length > 1 && barras(e.contas),
      el('p', 'apoio', e.frase, estaFora(e) && ` O normal: ${e.normal}.`)));
}

function pintarLevantamento() {
  const r = caso.leitura;
  const fora = d.exames.filter(estaFora);
  const resto = d.exames.filter((e) => !estaFora(e));
  const placar = NO_PLACAR.map(([tom, nome]) => ({ tom, nome, n: d.exames.filter((e) => e.tom === tom).length })).filter((x) => x.n);
  const agua = r.sensores.find((s) => s.pid === 0x05);
  const frio = notaDoMotorFrio(r);
  // Só com o motor ligado. E quem já esperou até o fim não ganha nada esperando de novo.
  const valeEsperar = frio && r.motorLigado && (r.espera?.motivo ?? 'a pedido') === 'a pedido';
  preencher('levantamento',
    d.exames.length ? el('ul', 'placar', placar.map((x) => el('li', `tom-${x.tom}`, el('span', 'sinal', SINAL[x.tom]), `${x.n} ${x.nome}`))) : el('p', '', 'O carro não informou nenhuma medida: AUSENTE.'),
    fora.length > 0 && el('ul', 'exames', fora.map(linhaDoExame)),
    resto.length > 0 && dobra(fora.length ? `Ver ${resto.length > 1 ? `as outras ${resto.length}` : 'a outra'}` : 'Ver área por área', el('ul', 'exames', resto.map(linhaDoExame))),
    r.motorLigado === false && el('p', 'apoio', 'Lido com o motor desligado. Ligado, dá para ver também a mistura, a marcha lenta e o alternador.'),
    aquecimento(r) && el('p', 'apoio', `Antes desta leitura, ${aquecimento(r)}.`),
    frio && !valeEsperar && el('p', 'apoio', frio),
    valeEsperar && el('div', 'chamada', el('b', '', `Lido com o motor frio${agua ? `: ${valor(agua)}` : ''}`), el('p', 'apoio', 'Com ele quente, dá para julgar também a mistura e as sondas.'), botao('Esperar esquentar e ler de novo', 'contorno largo', acoes.esquentar)),
    r.cambio && blocoDoCambio({ queixas: [], leitura: r })); // a página procurou o câmbio, e ele não respondeu
}

// O câmbio que não entrou na leitura: o que foi tentado e por onde seguir.
function blocoDoCambio(sobre) {
  const aviso = avisoDoCambio(sobre);
  if (!aviso) return null;
  const link = aviso.leitor && Object.assign(el('a', 'contorno largo', 'Abrir o leitor do câmbio'), { href: '../', target: '_blank' }); // a leitura do motor continua aberta aqui
  return el('div', 'chamada', el('b', '', aviso.titulo), el('p', 'apoio', aviso.texto), aviso.repetir && botao('Tentar o câmbio de novo', 'contorno largo', acoes.lerCambio), link);
}

// ---------- 3. alertas ----------
const ESTADO = {
  confirmada: 'O defeito se repetiu, e a central guardou a falha.',
  pendente: 'Apareceu, e a central ainda não confirmou. Se repetir, a luz acende.',
  permanente: 'Nem aparelho apaga: só some quando o próprio carro confere o conserto.',
  'presente agora': 'Está acontecendo agora.',
  guardada: 'Já aconteceu. Agora, não está acontecendo.',
};

// O que a página sabe da falha, para abrir com um toque.
function sobreAFalha(a) {
  const noCambio = a.sistema && falhaDoCambio(a.codigo, a.sistema);
  const q = a.tipo === 'modulo' && !noCambio ? entenderModulo(a) : entender(a.codigo, noCambio?.familia);
  const estado = [...(a.tipos ?? [a.situacao]).map((t) => ESTADO[t]), a.tipo === 'modulo' && a.acesa && 'O módulo pede a luz dele acesa no painel.'].filter(Boolean);
  const defeitos = (a.defeitos ?? []).map((t) => TIPO_DO_DEFEITO[t]).filter(Boolean);
  return [
    estado.length > 0 && el('p', '', estado.join(' ')),
    defeitos.length > 0 && el('p', '', el('b', '', 'O módulo diz: '), `${emFrase(defeitos)}.`),
    noCambio?.efeito && el('p', '', el('b', '', 'O que o câmbio faz: '), `${noCambio.efeito}.`),
    q ? el('p', '', el('b', '', `${q.nome}. `), q.oQueE) : el('p', 'apoio', 'A explicação desta falha ainda não está nesta página: AUSENTE.'),
    q?.analogia && el('p', 'analogia', q.analogia),
    q && [
      trecho('Causas mais comuns', q.causas),
      trecho('Como confirmar', q.confirma),
      trecho('Como evitar', q.evita),
      q.naoGaste && !q.naoGaste.startsWith('AUSENTE') && el('p', '', el('b', '', 'Não gaste à toa. '), q.naoGaste),
      fontes(q.fontes, [...q.causas, ...q.confirma, ...q.evita].some((x) => x.nossa)),
    ],
  ];
}

function cartaoDoAlerta(a) {
  if (!a.codigo) return el('li', 'bloco', el('p', 'alerta-nome', a.titulo), el('p', 'apoio', a.frase));
  const r = caso.leitura;
  const doMotor = a.tipo === 'falha';
  const agora = a.situacao === 'presente agora';
  const certo = doMotor ? a.tipos.some((t) => t !== 'pendente') : agora || a.acesa;
  const modulo = doMotor && outroModulo(r, a);
  const quem = a.quem?.length > 2 ? `${a.quem.length} módulos` : emFrase(a.quem ?? []);
  const etiqueta = { falha: () => emFrase(a.tipos), cambio: () => `câmbio: ${a.situacao ?? 'estado AUSENTE'}`, modulo: () => `${quem}: ${agora ? a.situacao : 'acendeu a luz'}` }[a.tipo]();
  const titulo = [
    el('span', 'linha', el('b', 'codigo', a.codigo), el('span', `tipo tom-${certo ? 'defeito' : 'atencao'}`, etiqueta)),
    el('span', 'alerta-nome', a.sistema ? maiuscula(nomeNoCambio(a.codigo, a.sistema)) : a.texto ? maiuscula(a.texto) : tituloDaFalha(a.codigo)),
    modulo && el('span', 'apoio', `Veio ${/^(7E9|18|18DAF118)$/.test(modulo) ? 'do módulo do câmbio' : `de outro módulo do carro (${modulo})`}, não do motor.`),
    a.quem?.length > (doMotor ? 0 : 2) && el('span', 'apoio', `${doMotor ? 'Também acusa' : 'Acusa'}${a.quem.length > 1 ? 'm' : ''}: ${emFrase(a.quem)}.`),
  ];
  const noRetrato = r.retrato.codigo === a.codigo && r.retrato.valores.length > 0;
  const cartao = dobra(el('span', 'pilha', titulo), sobreAFalha(a), noRetrato && el('div', 'trecho', el('h4', '', 'O carro na hora em que ela apareceu'), el('dl', 'valores', r.retrato.valores.map(parDoSensor))));
  cartao.className = 'dobra alerta';
  return el('li', '', cartao);
}

function pintarAlertas() {
  const alertas = d.alertas.filter((a) => !(semLista() && a.tipo === 'luz')); // sem a lista, a luz acesa sem código não diz mais nada
  preencher('alertas',
    alertas.length > 0 && el('ul', 'alertas', alertas.map(cartaoDoAlerta)),
    semLista() ? el('p', 'bloco', `A lista de falhas não chegou inteira: AUSENTE.${alertas.length ? ' Pode haver mais.' : ''} Leia de novo.`)
      : !d.alertas.length && el('p', 'bloco', 'Nenhum: nem luz acesa, nem falha gravada, nem medida em vermelho.'));
}

// ---------- 4. diagnóstico ----------
const BOLAS = { forte: '●●●', média: '●●○', fraca: '●○○' };
function pista(c) {
  if (c.soSistema) return el('span', 'pista', 'causa AUSENTE');
  const bolas = el('span', 'bolas', BOLAS[c.forca]);
  bolas.setAttribute('aria-hidden', 'true'); // o leitor de tela fala só "pista média"
  return el('span', `pista ${c.forca}`, bolas, ` pista ${c.forca}`);
}
const MEDIDA = { tensao: 'tensão', agua: 'temperatura do motor', ar: 'temperatura do ar', mistura: 'mistura', cambio: 'pressão do câmbio' };
const etiquetas = (titulo, itens) => itens.length > 0 && el('p', 'etiquetas', titulo, itens.map((x) => el('span', 'dado', x)));

// O miolo de uma causa: do que aponta para ela até como não deixar acontecer de novo.
function miolo({ causa: c, outras }) {
  return [
    etiquetas('Explica', c.explica.map((id) => MEDIDA[id] ?? id)),
    etiquetas('Combina com', c.responde),
    trecho(c.soSistema ? 'O que o carro acusou' : 'O que aponta para isso', c.pistas),
    el('div', 'trecho', el('h4', '', 'Por que acontece'), el('p', '', c.porque), c.cadeia.length > 0 && el('ol', 'cadeia', c.cadeia.map((x) => el('li', '', x)))),
    el('div', 'teste', el('h4', '', 'Antes de comprar peça, teste'), el('p', '', c.teste), c.naoGaste && el('p', '', el('b', '', 'Não gaste à toa. '), c.naoGaste)),
    trecho('Como evitar', c.evita),
    c.evita.some((x) => x.nossa) && fontes([], true),
    c.contra.length + outras.length + c.falta.length > 0 && dobra('E se não for isso?',
      trecho('O que pesa contra', c.contra),
      trecho('Para ter certeza, falta', c.falta),
      outras.length > 0 && el('div', 'trecho', el('h4', '', 'O que mais pode ser'), el('ul', 'lista', outras.map((o) => el('li', '', el('b', '', `${o.titulo}. `), o.teste))))),
    c.fontes.length > 0 && dobra('De onde veio', fontes(c.fontes)),
  ];
}

function pintarDiagnostico() {
  pintarAtalho();
  const [um, ...mais] = d.problemas;
  if (!um) return preencher('diagnostico', el('p', 'bloco', semLista() ? 'Sem a lista de falhas, não dá para dizer a causa: AUSENTE.' : 'Só começa quando há um alerta. O carro tem algum sintoma? Conte logo abaixo.'));
  const c = um.causa;
  preencher('diagnostico',
    el('p', 'apoio', `${d.alertas.length ? 'Parte dos alertas acima.' : 'Parte do que você contou.'} É conclusão desta página, e nenhum mecânico conferiu ainda.`),
    el('article', 'bloco causa',
      el('p', 'linha', el('span', 'rotulo', c.soSistema ? 'Onde está' : 'Causa mais provável'), pista(c)),
      el('h3', '', c.titulo),
      c.soSistema && el('p', 'apoio', 'O sistema é este. O que causou, dentro dele, só o teste diz.'),
      miolo(um)),
    mais.length > 0 && el('h3', 'mais', mais.length > 1 ? `Mais ${mais.length} problemas, separados deste` : 'Mais um problema, separado deste'),
    mais.map((x) => Object.assign(dobra([el('b', '', x.causa.titulo), pista(x.causa)], miolo(x)), { className: 'dobra outra' })));
}

// ---------- 5. o que está acontecendo com o carro? ----------
const NO_GAS = { true: 'Sim, no gás', false: 'Não, no álcool ou gasolina' };

// As perguntas que esta tela e a caixa de mandar fazem do mesmo jeito.
export const perguntaDasQueixas = () => pergunta('O que você percebe', QUEIXAS, () => caso.queixas, (v) => contar({ queixas: v }), { varias: true, apoio: 'pode marcar mais de um' });
export const perguntaDoCombustivel = () => pergunta('Combustível na hora da leitura', COMBUSTIVEIS, () => caso.combustivel, (v) => contar({ combustivel: v }));
// Tocar em GNV só diz que o carro tem o kit. Em qual ele estava vem nesta pergunta, que só aparece nesse caso.
export const perguntaDoGas = () => pergunta('O motor estava mesmo no gás?', Object.values(NO_GAS), () => NO_GAS[caso.noGas], (v) => contar({ noGas: v && v === NO_GAS.true }));

function montarPerguntas() {
  blocos = new Map([['queixas', perguntaDasQueixas()]]);
  if (perguntaCombustivel(caso.leitura)) blocos.set('combustivel', perguntaDoCombustivel()).set('noGas', perguntaDoGas());
  for (const q of PERGUNTAS) {
    blocos.set(q.id, pergunta(q.titulo, q.opcoes, () => caso.respostas?.[q.id] ?? (q.varias ? [] : null), (v) => contar({ respostas: { ...caso.respostas, [q.id]: v } }), q));
  }
  const [queixas, ...outras] = blocos.values();
  $('perguntas').replaceChildren(queixas, $('cambio'), ...outras);
  mostrarPerguntas();
  dizerOQueMudou(null);
  pintarMesmoCarro();
}

function mostrarPerguntas() {
  const visiveis = new Set(['queixas', 'combustivel', caso.combustivel === 'GNV' && 'noGas', ...d.perguntas.map((q) => q.id)]);
  for (const [id, bloco] of blocos) bloco.hidden = !visiveis.has(id);
  preencher('cambio', caso.queixas.includes(QUEIXA_DE_CAMBIO) && blocoDoCambio(caso));
  preencher('guias', d.guias.map((g) => el('div', 'trecho', el('h3', '', `${g.queixa}: por onde começar`), lista(g.passos, 'lista', 'ol'), fontes(g.fontes, g.passos.some((x) => x.nossa)))));
}

// A linha que acompanha as respostas: o que elas mudaram no diagnóstico. antes = null: a tela acabou de abrir.
const FORCAS = ['fraca', 'média', 'forte'];
function dizerOQueMudou(antes) {
  const contou = antes && [...caso.queixas, caso.combustivel, ...Object.values(caso.respostas ?? {}).flat()].some(Boolean);
  const agora = d.problemas[0]?.causa;
  const semCausa = !agora && d.guias.length > 0;
  const frase = () => {
    if (!contou) return d.alertas.length ? 'A resposta ajusta o diagnóstico na hora.' : 'Ele anda normal? Pode parar aqui. Se tem algum sintoma, marque.';
    if (semCausa) return 'A leitura não explica isso. Veja por onde começar.';
    if (!agora) return 'Nada na leitura aponta defeito.';
    const era = antes.problemas[0]?.causa;
    if (!era) return `Pelo que você contou, o mais provável: ${agora.titulo}.`;
    if (agora.id !== era.id) return `Com isso, a causa mais provável mudou: ${agora.titulo}.`;
    const nova = d.problemas.find((x) => !antes.problemas.some((y) => y.causa.id === x.causa.id))?.causa;
    if (nova) return `Apareceu mais uma causa provável: ${nova.titulo}.`;
    const passo = FORCAS.indexOf(agora.forca) - FORCAS.indexOf(era.forca);
    return `${passo > 0 ? 'Isso reforça a causa' : passo < 0 ? 'Isso enfraquece a causa' : 'A causa mais provável continua'}: ${agora.titulo}.`;
  };
  preencher('retorno', el('p', '', frase()), contou && (agora || semCausa) && botao('Ver', 'ver', () => irPara(semCausa ? 'guias' : 'etapa-diagnostico')));
}

// "É o mesmo carro da leitura 003": aparece quando a central disse a mesma coisa há pouco. Ligado, traz o que já foi respondido.
function pintarMesmoCarro() {
  const outra = caso.mesmoCarro ? casos.achar(caso.mesmoCarro) : casos.anteriorIgual(caso);
  $('mesmo').hidden = !outra;
  $('apelido').value = caso.apelido;
  if (!outra) return;
  $('bt-mesmo').textContent = `É o mesmo carro da leitura ${numero(outra.n)}`;
  $('bt-mesmo').setAttribute('aria-pressed', String(Boolean(caso.mesmoCarro)));
  $('mesmo-apoio').textContent = caso.mesmoCarro ? 'O que você respondeu nela veio junto. É outro carro? Toque para desfazer.' : 'Toque para trazer o que você respondeu nela.';
  $('bt-mesmo').onclick = () => semPular($('bt-mesmo'), () => {
    if (caso.mesmoCarro) casos.separar(caso.n);
    else casos.juntar(caso.n, outra.n);
    contar({});
    pintarMesmoCarro();
  });
}

// ---------- o resto: anotar, números, testes e o que ficou de fora ----------
function pintarResto() {
  const r = caso.leitura;
  $('anotar-numero').textContent = numero(caso.n);
  const agora = medidas(r);
  const daCentral = [['malha', r.malha], ['combustível, segundo o carro', r.combustivel], ['norma do carro', r.norma], ['número da central', r.central], ['ligação', r.rede?.nome]].filter(([, v]) => v).map(([n, v]) => par(n, v));
  const variou = (r.variacao ?? []).map((v) => par(v.nome, `${num(v.min, v.casas)} a ${num(v.max, v.casas)}${v.un ? ` ${v.un}` : ''}`));
  const doCambio = r.cambio?.estado === 'lido' ? [...r.cambio.valores.map(parDoSensor), r.cambio.identificacao && par('módulo do câmbio', r.cambio.identificacao)] : [];
  const outros = (r.outros?.modulos ?? []).map((m) => par(m.nome ?? 'módulo sem nome', [m.endereco, m.identificacao].filter(Boolean).join(' · ')));
  const numeros = (titulo, linhas) => linhas.length > 0 && el('div', 'trecho', titulo && el('h4', '', titulo), el('dl', 'valores em-lista', linhas));
  $('bloco-numeros').hidden = !agora.length;
  preencher('numeros', numeros('', [...agora.map(parDoSensor), ...daCentral]), numeros('De quanto a quanto, em alguns segundos', variou), numeros('Câmbio', doCambio),
    numeros('Outros módulos: o endereço de cada um e o que ele diz ser', outros), outros.length > 0 && dobra('De onde vieram os endereços e os nomes', fontes(ONDE_LEMOS)));

  const testes = r.testes ?? [];
  const km = r.sensores.find((s) => s.pid === 0x31);
  $('bloco-testes').hidden = !testes.length;
  $('testes-titulo').textContent = `Testes internos do carro: ${testes.filter((t) => t.completo).length} de ${testes.length} completos`;
  $('testes-apoio').textContent = km
    ? `A memória de falhas foi apagada há ${junto(km)}, por aparelho ou bateria desligada. Os testes rodam de novo com o uso.`
    : 'Eles voltam a rodar com o uso depois que a memória de falhas é apagada.';
  $('testes').replaceChildren(...testes.map((t) => el('li', t.completo ? '' : 'falta', t.completo ? t.nome : `${t.nome}: ainda não rodou`)));

  const faltou = [naoLidos(r), ...ausentes(r)].filter(Boolean);
  preencher('nao-lido', faltou.length > 0 && [el('h2', '', 'Não foi lido'), el('ul', 'ausentes', faltou.map((t) => el('li', '', t)))]);
  preencher('apagou', r.falhas.length > 0 && pergunta('Precisou apagar a falha com outro aparelho?', ['Sim'], () => (caso.apagou ? 'Sim' : null), (v) => casos.mudar(caso.n, { apagou: Boolean(v) })));
}
