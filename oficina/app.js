// Tela da oficina: Ler → ver o que o carro respondeu → conferir e mandar no WhatsApp.
import { ELM } from '../src/elm.js';
import { temSerial } from '../src/transporte.js';
import { Casos, identidade, textoDaContagem } from './casos.js';
import { CARROS, CarroOficina } from './demo-oficina.js';
import { QUENTE, esperarEsquentar, faltam } from './esquentar.js';
import { nomeDaFalha } from './falhas.js';
import { PASSOS, lerMotor, veredito } from './leitura-oficina.js';
import { TransporteLembrado, motivoDaAbertura } from './ligacao.js';
import {
  ANOS, COMBUSTIVEIS, QUEIXAS, aquecimento, ausentes, avisoDoCambio, carroPelaCentral, dataHora, emFrase, foraDoAlcance, medidas, navegador, notaDoMotorFrio, numero, outroModulo, textoDaFalha,
  textoDaLeitura, valor,
} from './texto.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const demo = CARROS[params.get('demo')] ?? null;
const automatico = Boolean(demo) && params.has('auto');
// No carro simulado, a memória é só desta visita: dado inventado não entra na contagem do teste.
const casos = new Casos(demo ? memoriaPassageira() : localStorage);

let ocupado = false;
let telaAcesa = Promise.resolve(null);
let atual = null; // leitura na tela
let pedido = {}; // o último toque em Ler: "Tentar de novo" repete o mesmo
let espera = null; // AbortController, enquanto a página espera o motor esquentar
let falhaAtual = null; // última tentativa que não leu
let envio = null; // { texto(), aoMandar }
let mostrarTodas = false;

function memoriaPassageira() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const maiuscula = (t) => t[0].toUpperCase() + t.slice(1);
const junto = (s) => valor(s).replace(' ', '\u00a0'); // número e unidade na mesma linha

// ---------- telas ----------
function mostrar(tela) {
  const antes = document.body.dataset.tela;
  for (const t of ['inicio', 'lendo', 'esquentando', 'falhou', 'resultado']) $(`tela-${t}`).hidden = t !== tela;
  document.body.dataset.tela = tela;
  // o "voltar" do celular volta ao início em vez de sair da página
  if (tela !== 'inicio' && antes === 'inicio') history.pushState({ dentro: true }, '');
  if (tela === 'inicio') montarInicio();
  scrollTo(0, 0);
}
addEventListener('popstate', () => {
  if (!ocupado) return mostrar('inicio');
  history.pushState({ dentro: true }, ''); // no meio da leitura, fica
  espera?.abort('parar');
});

const voltarAoInicio = () => (history.state?.dentro ? history.back() : mostrar('inicio'));

function recado(texto = '') {
  $('recado').textContent = texto;
  $('recado').hidden = !texto;
}

// Um pedido por vez, na ordem. Sem suporte ou sem permissão, segue sem.
function manterTelaAcesa(sim) {
  telaAcesa = telaAcesa.then(async (trava) => {
    await trava?.release();
    return sim ? navigator.wakeLock?.request('screen') : null;
  }).catch(() => null);
}
// O navegador solta a trava quando a pessoa troca de app: ao voltar no meio da espera, pede de novo.
document.addEventListener('visibilitychange', () => {
  if (ocupado && document.visibilityState === 'visible') manterTelaAcesa(true);
});

// ---------- ler: abre o adaptador, lê e solta, para outro app poder usar ----------
// op: { escolher, mostrarTodos } para o adaptador; { antes } = releitura desta leitura; { esquentar } = espera o motor esquentar e só então lê
async function ler(op = {}) {
  if (ocupado) return;
  pedido = { antes: op.antes, esquentar: op.esquentar };
  recado();
  if (!demo && !temSerial()) return naoLeu({ etapa: 'sem-navegador' });
  ocupado = true;
  manterTelaAcesa(true);
  avancar(0);
  mostrar('lendo');
  const t = demo ? new CarroOficina(demo, { atraso: automatico ? 0 : 60 }) : new TransporteLembrado();
  const elm = new ELM(t);
  let semAdaptador = null;
  let aberto = false;
  try {
    await t.abrir(op);
    aberto = true;
    const calor = op.esquentar ? await esperarNaTela(elm) : null;
    if (calor?.etapa) return naoLeu(calor, elm.log);
    if (calor?.motivo === 'parar') return abrirLeitura(op.antes);
    if (calor) mostrar('lendo');
    const r = await lerMotor(elm, { aoPasso: ({ i }) => avancar(i) });
    if (!r.ok) return naoLeu(r, elm.log);
    if (calor) r.espera = calor;
    const caso = casos.novaLeitura(r, elm.log);
    if (releitura(caso, op)) casos.juntar(caso.n, op.antes.n);
    abrirLeitura(caso);
  } catch (e) {
    const etapa = aberto ? 'caiu' : motivoDaAbertura(e);
    if (etapa === 'cancelou' || etapa === 'toque') semAdaptador = etapa;
    else naoLeu({ etapa, motivo: e.message }, elm.log);
  } finally {
    await t.fechar();
    manterTelaAcesa(false);
    ocupado = false;
  }
  if (semAdaptador) semEscolha(semAdaptador);
}

// "Ler de novo" vale como o mesmo carro só quando a central confirma. Quem esperou o motor esquentar não trocou de carro.
const releitura = (caso, { antes, esquentar }) => antes && casos.anteriorIgual(caso)?.n === antes.n && (esquentar || identidade(caso.leitura));

async function esperarNaTela(elm) {
  espera = new AbortController();
  telaAcesa.then((trava) => ($('espera-apaga').hidden = Boolean(trava))); // bateria fraca do celular: o Android nega a trava
  try {
    return await esperarEsquentar(elm, { aoMedir: pintarEspera, sinal: espera.signal, ...(demo ? { intervalo: automatico ? 30 : 700 } : {}) });
  } finally {
    if (!espera.signal.aborted) navigator.vibrate?.([200, 100, 200]); // o celular ficou sozinho: chama quem esperava, tenha dado certo ou não
    espera = null;
  }
}

function pintarEspera(medidas) {
  if (document.body.dataset.tela !== 'esquentando') mostrar('esquentando');
  const comAgua = medidas.filter((m) => m.agua !== undefined);
  const agua = comAgua.at(-1)?.agua;
  const feito = Math.min(QUENTE, Math.max(0, agua ?? 0));
  const min = Math.floor(medidas.at(-1).s / 60);
  const mais = faltam(medidas);
  const titulo = !medidas.at(-1).ligado ? 'Motor desligado: ligue para ele esquentar' : agua >= QUENTE ? 'Quente: a leitura já vai começar' : 'Esperando o motor esquentar';
  if ($('espera-titulo').textContent !== titulo) $('espera-titulo').textContent = titulo; // o leitor de tela só fala quando muda
  $('temperatura').textContent = agua === undefined ? '…' : `${agua}°C`;
  $('termometro').style.setProperty('--feito', String((feito / QUENTE) * 100));
  $('termometro').setAttribute('aria-valuenow', String(feito));
  $('espera-tempo').textContent = [
    comAgua.length && `Começou em ${comAgua[0].agua}°C, há ${min < 1 ? 'menos de 1' : min} min.`,
    mais && `Nesse ritmo, ${mais === 1 ? 'falta' : 'faltam'} cerca de ${mais} min.`,
  ].filter(Boolean).join(' ');
}
$('bt-ler-agora').onclick = () => espera?.abort('a pedido');
$('bt-parar').onclick = () => espera?.abort('parar');

function avancar(i) {
  $('anel').style.setProperty('--feito', String((i / PASSOS.length) * 100));
  $('anel').setAttribute('aria-valuenow', String(i));
  $('anel-numero').textContent = String(i + 1);
  $('passo').textContent = PASSOS[i];
  $('passo-apoio').textContent = i === 1 ? 'Em carro mais antigo, leva até 20 segundos.' : 'Não desligue a ignição.';
}

function semEscolha(etapa) {
  if (etapa === 'cancelou') $('primeira-vez').open = true;
  recado(etapa === 'cancelou' ? 'Nenhum adaptador escolhido. Se ele não apareceu na lista, siga os passos abaixo.' : 'Toque em Ler de novo para escolher o adaptador.');
  voltarAoInicio();
}

// ---------- não leu ----------
const DICAS = {
  'sem-navegador': ['Este navegador não fala com o adaptador', 'A leitura precisa do Chrome no Android.', [
    'Abra esta página no Chrome de um celular Android, versão 137 ou mais nova.',
    'No iPhone a leitura não funciona.',
    'Para conhecer a página sem carro, toque em "Ver com um carro simulado", no rodapé.',
  ]],
  'nao-pareou': ['O celular não abriu o adaptador', 'A ligação por Bluetooth não aconteceu.', [
    'Veja se o adaptador está na tomada do carro, com a luz dele acesa.',
    'Feche outros apps de leitura. Só um usa o adaptador por vez.',
    'Desligue e ligue o Bluetooth do celular.',
    'Se ainda não pareou: Configurações › Bluetooth › OBDII, senha 1234 ou 0000.',
  ]],
  'adaptador-mudo': ['O adaptador não respondeu', 'O celular abriu a ligação, mas o adaptador ficou calado.', [
    'Tire o adaptador da tomada, espere 5 segundos e ponha de novo.',
    'Feche outros apps de leitura.',
    'Se há mais de um adaptador pareado, escolha o outro.',
  ]],
  'carro-mudo': ['O carro não respondeu', 'O adaptador respondeu, o carro não.', [
    'Veja se a ignição está ligada, com o painel aceso.',
    'Empurre o adaptador até o fim na tomada.',
    'Leia outro carro. Se ele responder, o adaptador está bom.',
    'Carro até 2008 pode não ter o padrão que este leitor usa. Isso não é defeito do carro.',
  ]],
  caiu: ['A ligação caiu no meio da leitura', 'O que chegou até ali não vale. Leia de novo.', [
    'Fique perto do carro com o celular.',
    'Veja se o adaptador não está folgado na tomada.',
  ]],
};

function naoLeu({ etapa, motivo = null }, log = []) {
  const [titulo, resumo, dicas] = DICAS[etapa];
  const semNavegador = etapa === 'sem-navegador';
  $('falhou-titulo').textContent = titulo;
  $('falhou-resumo').textContent = resumo;
  $('falhou-dicas').replaceChildren(...dicas.map((d) => el('li', '', d)));
  for (const id of ['bt-de-novo', 'falhou-acoes', 'falhou-ano']) $(id).hidden = semNavegador;
  if (!semNavegador) {
    const registro = casos.tentativa(etapa);
    falhaAtual = { etapa, motivo, log, registro };
    $('falhou-ano').replaceChildren(pergunta('De que ano é o carro?', ANOS, () => registro.ano, (ano) => {
      registro.ano = ano;
      casos.gravar();
    }));
  }
  mostrar('falhou');
}

// ---------- perguntas em toques ----------
function pergunta(titulo, opcoes, obter, mudar, { apoio, varias } = {}) {
  const g = el('fieldset', 'pergunta');
  const lg = el('legend', '', titulo);
  if (apoio) lg.append(' ', el('small', '', apoio));
  const fila = el('div', 'opcoes');
  const marcada = (o) => (varias ? obter().includes(o) : obter() === o);
  const pintar = () => [...fila.children].forEach((b) => b.setAttribute('aria-pressed', String(marcada(b.textContent))));
  for (const o of opcoes) {
    const b = el('button', 'opcao', o);
    b.type = 'button';
    b.onclick = () => {
      if (varias) mudar(marcada(o) ? obter().filter((x) => x !== o) : [...obter(), o]);
      else mudar(marcada(o) ? null : o);
      pintar();
    };
    fila.append(b);
  }
  pintar();
  g.append(lg, fila);
  return g;
}

// ---------- resultado ----------
function par(s) {
  const d = el('div');
  d.append(el('dt', '', s.nome), el('dd', '', valor(s)));
  return d;
}
const parDeTexto = (nome, texto) => {
  const d = el('div');
  d.append(el('dt', '', nome), el('dd', '', texto));
  return d;
};

function tituloDoVeredito(r) {
  return {
    falha: plural(r.falhas.length, 'falha guardada', 'falhas guardadas'),
    pendente: plural(r.falhas.length, 'falha ainda não confirmada', 'falhas ainda não confirmadas'),
    incompleta: 'Leitura incompleta',
    limpa: 'Nenhuma falha guardada no motor',
  }[veredito(r)];
}

// O que muda o sentido do resultado e o mecânico precisa saber antes de confiar nele.
function notaDoVeredito(r) {
  if (r.listas.confirmada !== 'lida') {
    return r.contagem
      ? `O carro diz ter ${plural(r.contagem, 'falha confirmada', 'falhas confirmadas')}, mas a lista não chegou inteira. Leia de novo.`
      : 'A lista de falhas não chegou. Leia de novo.';
  }
  const km = r.sensores.find((s) => s.pid === 0x31);
  if (km?.valor < 100) return `A memória de falhas foi apagada há só ${junto(km)}. Uma falha antiga ainda pode voltar.`;
  const faltam = r.testes?.filter((t) => !t.completo).length;
  if (!r.falhas.length && faltam) return `${plural(faltam, 'teste interno do carro ainda não rodou', 'testes internos do carro ainda não rodaram')}: uma falha ainda pode aparecer.`;
  if (r.luz === false && r.motorLigado === false) return 'Com o motor parado, a luz acende no painel só como teste.';
  return '';
}

const NA_FRENTE = [0x0c, 0x05, 0x0b, 0x10, 0x11, 0x06, 0x07]; // o que se olha primeiro, depois da tensão; o resto fica na dobra

function abrirLeitura(caso) {
  atual = caso;
  const r = caso.leitura;
  const motor = r.motorLigado === null ? '' : ` · motor ${r.motorLigado ? 'ligado' : 'desligado'}`;
  $('veredito').className = `veredito ${veredito(r)}`;
  $('leitura-numero').textContent = `Leitura ${numero(caso.n)} · ${dataHora(r.quando)}`;
  $('veredito-titulo').textContent = tituloDoVeredito(r);
  $('veredito-apoio').textContent = `Luz da injeção ${r.luz === null ? 'não informada pelo carro' : r.luz ? 'acesa' : 'apagada'}${motor}`;
  $('veredito-nota').textContent = casos.guardou ? notaDoVeredito(r) : 'O celular não guardou esta leitura. Mande agora, antes de sair desta tela.';
  $('anotar-numero').textContent = numero(caso.n);
  $('carro').hidden = !r.carro;
  $('carro-nome').textContent = carroPelaCentral(r);
  pintarMesmoCarro();

  $('falhas').replaceChildren(...r.falhas.map((f) => {
    const d = el('article', 'falha-item');
    const l = el('div', 'linha');
    const tom = f.tipos.some((t) => t !== 'pendente') ? 'falha' : 'pendente';
    l.append(el('span', 'codigo', f.codigo), el('span', `tipo tom-${tom}`, emFrase(f.tipos)));
    const { texto } = nomeDaFalha(f.codigo);
    d.append(l, el('p', 'texto', maiuscula(texto)));
    const m = outroModulo(r, f);
    if (m) d.append(el('p', 'modulo', `Veio de outro módulo do carro (${m}), não do motor.`));
    return d;
  }));
  $('proximo').textContent = r.falhas.length
    ? 'O código mostra onde dói, não qual peça trocar. Mande a leitura: o que testar primeiro volta pelo WhatsApp.'
    : veredito(r) === 'limpa' ? `${maiuscula(emFrase(foraDoAlcance(r)))} não entram nesta leitura. O carro tem sintoma mesmo sem código? Mande a leitura também.` : '';

  $('bloco-retrato').hidden = !r.retrato.valores.length;
  $('retrato-titulo').textContent = `Quando a ${r.retrato.codigo} apareceu`;
  $('retrato').replaceChildren(...r.retrato.valores.map(par));

  const agora = medidas(r);
  const frio = notaDoMotorFrio(r);
  const esperou = aquecimento(r);
  const agua = r.sensores.find((s) => s.pid === 0x05);
  // Só com o motor ligado. E quem já esperou até o fim não ganha nada esperando de novo.
  $('frio').hidden = !frio || !r.motorLigado || (r.espera?.motivo ?? 'a pedido') !== 'a pedido';
  $('frio-titulo').textContent = `Lido com o motor frio${agua ? `: ${valor(agua)}` : ''}`;
  $('bloco-agora').hidden = !agora.length;
  $('agora-titulo').textContent = r.motorLigado === null ? 'Agora' : `Agora, com o motor ${r.motorLigado ? 'ligado' : 'desligado'}`;
  $('agora').replaceChildren(...agora.filter((s) => !s.pid || NA_FRENTE.includes(s.pid)).map(par));
  $('agora-nota').textContent = [esperou && `Antes desta leitura, ${esperou}.`, frio].filter(Boolean).join(' ');
  $('dobra-sensores').open = false;
  $('todos-sensores').replaceChildren(
    ...agora.map(par),
    ...[['malha', r.malha], ['combustível, segundo o carro', r.combustivel], ['norma do carro', r.norma], ['número da central', r.central], ['ligação', r.rede.nome]].filter(([, v]) => v).map(([n, v]) => parDeTexto(n, v)),
  );

  const testes = r.testes ?? [];
  const km = r.sensores.find((s) => s.pid === 0x31);
  $('bloco-testes').hidden = !testes.length;
  $('testes-titulo').textContent = `Testes internos do carro: ${testes.filter((t) => t.completo).length} de ${testes.length} completos`;
  $('testes-apoio').textContent = km
    ? `A memória de falhas foi apagada há ${junto(km)}, por aparelho ou bateria desligada. Os testes rodam de novo com o uso.`
    : 'Eles voltam a rodar com o uso depois que a memória de falhas é apagada.';
  $('testes').replaceChildren(...testes.map((t) => el('li', t.completo ? '' : 'falta', t.completo ? t.nome : `${t.nome}: ainda não rodou`)));

  $('ausentes').replaceChildren(...[`${emFrase(foraDoAlcance(r))} (este leitor só lê o motor)`, ...ausentes(r)].map((t) => el('li', '', t)));
  $('apagou').hidden = veredito(r) === 'limpa';
  $('apagou').replaceChildren(pergunta('Precisou apagar a falha com outro aparelho?', ['Sim'], () => (atual.apagou ? 'Sim' : null), (v) => casos.mudar(atual.n, { apagou: Boolean(v) })));
  $('bt-mandar').textContent = caso.enviada ? 'Mandar de novo' : 'Mandar no WhatsApp';
  mostrar('resultado');
}

// Aparece junto da pergunta, na hora de mandar, e fica na tela da leitura.
function pintarCambio(caso, onde = $('cambio')) {
  const aviso = avisoDoCambio(caso);
  onde.hidden = !aviso;
  if (!aviso) return;
  const link = el('a', 'contorno', 'Abrir o leitor do câmbio');
  link.href = '../';
  link.target = '_blank'; // a leitura do motor continua aberta aqui
  link.hidden = !aviso.leitor;
  onde.replaceChildren(el('h2', '', aviso.titulo), el('p', 'apoio', aviso.texto), link);
}

// "É o mesmo carro da leitura 003": aparece quando a central disse a mesma coisa há pouco. Ligado, traz o que já foi respondido.
function pintarMesmoCarro() {
  pintarCambio(atual); // a queixa também vem junto
  const outra = atual.mesmoCarro ? casos.achar(atual.mesmoCarro) : casos.anteriorIgual(atual);
  $('mesmo').hidden = !outra;
  $('apelido').value = atual.apelido;
  if (!outra) return;
  $('bt-mesmo').textContent = `É o mesmo carro da leitura ${numero(outra.n)}`;
  $('bt-mesmo').setAttribute('aria-pressed', String(Boolean(atual.mesmoCarro)));
  $('mesmo-apoio').textContent = atual.mesmoCarro ? 'O que você respondeu nela veio junto. É outro carro? Toque para desfazer.' : 'Toque para trazer o que você respondeu nela.';
  $('bt-mesmo').onclick = () => {
    if (atual.mesmoCarro) casos.separar(atual.n);
    else casos.juntar(atual.n, outra.n);
    pintarMesmoCarro();
  };
}

// ---------- início ----------
function montarInicio() {
  const { leituras, tentativas } = casos.d;
  const lista = mostrarTodas ? leituras : leituras.slice(0, 4);
  $('guardadas').hidden = !leituras.length;
  $('leituras').replaceChildren(...lista.map((c) => {
    const v = veredito(c.leitura);
    const b = el('button');
    b.type = 'button';
    const resumo = { falha: plural(c.leitura.falhas.length, 'falha', 'falhas'), pendente: 'não confirmada', limpa: 'sem falha', incompleta: 'incompleta' }[v];
    b.append(el('span', 'n', numero(c.n)), el('span', 'quem', c.apelido || carroPelaCentral(c.leitura) || 'Sem apelido'), el('span', 'quando', `${dataHora(c.quando)}${c.enviada ? ' · mandada' : ''}`), el('span', `marca tom-${v}`, resumo));
    b.onclick = () => abrirLeitura(c);
    const li = el('li');
    li.append(b);
    return li;
  }));
  $('bt-mais').hidden = mostrarTodas || leituras.length <= 4;
  $('dobra-contagem').hidden = !tentativas.length;
  $('contagem').textContent = tentativas.length ? contagemEmTexto() : '';
}
const contagemEmTexto = () => textoDaContagem(casos.contagem(), { dia: (iso) => dataHora(iso).slice(0, 10), simulado: Boolean(demo) });

// ---------- mandar ----------
async function aparelho() {
  try {
    const d = await navigator.userAgentData.getHighEntropyValues(['model', 'platformVersion', 'fullVersionList']);
    return [d.model, `${d.platform} ${d.platformVersion}`, navegador(d.fullVersionList)].filter(Boolean).join(' · ');
  } catch {
    return null;
  }
}

function abrirEnvio(titulo, texto, { perguntas = [], aoMandar } = {}) {
  envio = { texto, aoMandar };
  $('envio-titulo').textContent = titulo;
  $('envio-perguntas').replaceChildren(...perguntas);
  $('envio-perguntas').hidden = $('envio-depois').hidden = !perguntas.length;
  $('bt-enviar').hidden = !navigator.share;
  $('bt-copiar').textContent = 'Copiar';
  $('envio-texto').textContent = texto();
  $('envio-dobra').open = !perguntas.length;
  $('envio').showModal();
  $('envio').scrollTop = 0;
}
const refazerTexto = () => ($('envio-texto').textContent = envio.texto());

$('bt-mandar').onclick = async () => {
  const caso = atual;
  const anoLido = caso.leitura.carro?.ano;
  const ap = await aparelho();
  const mudar = (campo) => (v) => {
    casos.mudar(caso.n, { [campo]: v });
    refazerTexto();
  };
  // Tocar em GNV só diz que o carro tem o kit. Em qual ele estava vem na pergunta seguinte, que só aparece nesse caso.
  const NO_GAS = { true: 'Sim, no gás', false: 'Não, no álcool ou gasolina' };
  const gas = pergunta('O motor estava mesmo no gás?', Object.values(NO_GAS), () => NO_GAS[caso.noGas], (v) => mudar('noGas')(v && v === NO_GAS.true));
  gas.hidden = caso.combustivel !== 'GNV';
  const mudarCombustivel = (v) => {
    gas.hidden = v !== 'GNV';
    mudar('combustivel')(v);
  };
  const cambio = el('div', 'bloco');
  cambio.setAttribute('role', 'status');
  pintarCambio(caso, cambio);
  const mudarQueixas = (v) => {
    mudar('queixas')(v);
    pintarCambio(caso, cambio);
    pintarCambio(caso);
  };
  abrirEnvio(`Mandar a leitura ${numero(caso.n)}`, () => textoDaLeitura(caso.leitura, caso, { log: caso.log, aparelho: ap, simulado: Boolean(demo) }), {
    perguntas: [
      pergunta('Por que o carro veio?', QUEIXAS, () => caso.queixas, mudarQueixas, { varias: true, apoio: 'pode marcar mais de um' }),
      cambio,
      pergunta('Combustível na hora da leitura', COMBUSTIVEIS, () => caso.combustivel, mudarCombustivel),
      gas,
      pergunta('Ano do carro', ANOS, () => caso.ano, mudar('ano'), { apoio: anoLido && `a central diz ${anoLido}; toque em outro se estiver errado` }),
    ],
    aoMandar: () => {
      casos.mudar(caso.n, { enviada: true });
      $('bt-mandar').textContent = 'Mandar de novo';
    },
  });
  $('envio-depois').textContent = `No WhatsApp, escreva embaixo: ${emFrase(['modelo', ...(anoLido ? [] : ['ano']), 'motor', 'o que você testaria primeiro'])}.`;
};
$('bt-mandar-falha').onclick = async () => {
  const { registro, ...f } = falhaAtual;
  const ap = await aparelho();
  abrirEnvio('Mandar o que aconteceu', () => textoDaFalha({ ...f, quando: registro.quando, ano: registro.ano, aparelho: ap, simulado: Boolean(demo) }));
};
$('bt-contagem').onclick = () => abrirEnvio('Mandar a contagem', contagemEmTexto);

$('bt-enviar').onclick = async () => {
  try {
    await navigator.share({ text: envio.texto() });
    envio.aoMandar?.();
    $('envio').close();
  } catch (e) {
    if (e.name !== 'AbortError') $('bt-enviar').hidden = true; // sem o compartilhar do celular, fica o Copiar
  }
};
$('bt-copiar').onclick = async () => {
  try {
    await navigator.clipboard.writeText(envio.texto());
    $('bt-copiar').textContent = 'Copiado';
    envio.aoMandar?.();
  } catch {
    $('envio-dobra').open = true;
    getSelection().selectAllChildren($('envio-texto'));
    $('bt-copiar').textContent = 'Selecionado: copie';
  }
};

// ---------- botões ----------
$('bt-ler').onclick = () => ler();
$('bt-de-novo').onclick = () => ler(pedido);
$('bt-outra').onclick = () => ler({ antes: atual });
$('bt-esquentar').onclick = () => ler({ antes: atual, esquentar: true });
$('bt-trocar').onclick = () => ler({ escolher: true });
$('bt-falhou-trocar').onclick = () => ler({ ...pedido, escolher: true });
$('bt-todos').onclick = () => ler({ mostrarTodos: true });
$('bt-inicio').onclick = voltarAoInicio;
$('bt-mais').onclick = () => {
  mostrarTodas = true;
  montarInicio();
};
$('apelido').oninput = (e) => casos.mudar(atual.n, { apelido: e.target.value.trim() });

// Apagar pede dois toques em até 4 segundos.
let certeza = 0;
function desarmar() {
  clearTimeout(certeza);
  certeza = 0;
  $('bt-apagar').textContent = 'Apagar tudo deste celular';
}
$('bt-apagar').onclick = () => {
  if (!certeza) {
    $('bt-apagar').textContent = 'Toque de novo para apagar';
    certeza = setTimeout(desarmar, 4000);
    return;
  }
  desarmar();
  casos.apagarTudo();
  montarInicio();
  recado('Leituras e contagem apagadas deste celular.');
  scrollTo(0, 0);
};

navigator.storage?.persist?.().catch(() => {}); // pede ao Android para não limpar as leituras sozinho
$('faixa-demo').hidden = !demo;
if (demo) Object.assign($('link-demo'), { textContent: 'Sair do carro simulado', href: location.pathname });
else $('primeira-vez').open = !casos.d.tentativas.length;
montarInicio();
if (automatico) ler();
