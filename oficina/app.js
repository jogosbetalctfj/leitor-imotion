// Tela da oficina: Ler → ver o que o carro mostrou e a causa mais provável → conferir e mandar no WhatsApp.
import { temSerial } from '../src/transporte.js';
import { Casos, identidade, textoDaContagem } from './casos.js';
import { CARROS, CarroOficina } from './demo-oficina.js';
import { QUENTE, esperarEsquentar, faltam } from './esquentar.js';
import { acharAlertas, situacao, veredito } from './exames.js';
import { dataHora, emFrase, numero, plural } from './formato.js';
import { PASSOS, lerMotor, relerCambio } from './leitura-oficina.js';
import { TransporteLembrado, motivoDaAbertura } from './ligacao.js';
import { $, botao, el, pergunta } from './pecas.js';
import { abrirResultado, perguntaDasQueixas, perguntaDoCombustivel, perguntaDoGas } from './resultado.js';
import { ANOS, navegador, nomeDoCarro, perguntaCombustivel, textoDaFalha, textoDaLeitura, textoParaODono } from './texto.js';
import { ELMOficina } from './trava.js';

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
let busca = null; // outro, enquanto procura os outros módulos: parar aqui não perde o que já foi lido
let falhaAtual = null; // última tentativa que não leu
let envio = null; // { texto(), aoMandar }
let mostrarTodas = false;

function memoriaPassageira() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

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
  if (!$('bt-chega').hidden) busca?.abort();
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
// op: { escolher, mostrarTodos } para o adaptador; { antes } = releitura desta leitura; { esquentar } = espera o motor esquentar e só então lê;
//     { soCambio } = procura só o câmbio e junta na leitura de antes
async function ler(op = {}) {
  if (ocupado) return;
  pedido = { antes: op.antes, esquentar: op.esquentar, soCambio: op.soCambio };
  recado();
  if (!demo && !temSerial()) return naoLeu({ etapa: 'sem-navegador' });
  ocupado = true;
  manterTelaAcesa(true);
  avancar({ i: 0, de: op.soCambio ? 2 : 6, texto: PASSOS.adaptador, id: 'adaptador' });
  mostrar('lendo');
  const t = demo ? new CarroOficina(demo, { atraso: automatico ? 0 : 60 }) : new TransporteLembrado();
  const elm = new ELMOficina(t);
  let semAdaptador = null;
  let aberto = false;
  try {
    await t.abrir(op);
    aberto = true;
    if (op.soCambio) return await juntarCambio(elm, op.antes);
    const calor = op.esquentar ? await esperarNaTela(elm) : null;
    if (calor?.etapa) return naoLeu(calor, elm.log);
    if (calor?.motivo === 'parar') return abrirLeitura(op.antes);
    if (calor) mostrar('lendo');
    busca = new AbortController();
    const r = await lerMotor(elm, { aoPasso: avancar, sinal: busca.signal });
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
  if (semAdaptador && op.soCambio) abrirLeitura(op.antes);
  else if (semAdaptador) semEscolha(semAdaptador);
}

// "Ler de novo" vale como o mesmo carro só quando a central confirma. Quem esperou o motor esquentar não trocou de carro.
const releitura = (caso, { antes, esquentar }) => antes && casos.anteriorIgual(caso)?.n === antes.n && (esquentar || identidade(caso.leitura));

// O câmbio que não respondeu na hora: tenta só ele, sem repetir o motor. O que vier entra na mesma leitura.
async function juntarCambio(elm, caso) {
  const cambio = await relerCambio(elm, caso.leitura, { aoPasso: avancar });
  casos.mudar(caso.n, { leitura: { ...caso.leitura, cambio }, log: [...caso.log, ...elm.log] });
  abrirLeitura(caso);
  $('t-levantamento').scrollIntoView();
}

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

const APOIO_DO_PASSO = {
  carro: 'Em carro mais antigo, leva até 20 segundos.',
  ficha: 'Marca, ano e modelo saem do próprio carro.',
  cambio: 'Leva uns 10 segundos. Não desligue a ignição.',
  outros: 'ABS, airbag, painel e o que mais responder. Leva até 45 segundos.',
};
function avancar({ i, de, texto, id, achados = [] }) {
  $('anel').style.setProperty('--feito', String((i / de) * 100));
  $('anel').setAttribute('aria-valuemax', String(de));
  $('anel').setAttribute('aria-valuenow', String(i));
  $('anel-numero').textContent = String(i + 1);
  $('anel-de').textContent = `de ${de}`;
  $('passo').textContent = texto;
  $('passo-apoio').textContent = APOIO_DO_PASSO[id] ?? 'Não desligue a ignição.';
  $('achados').hidden = !achados.length;
  $('achados').textContent = achados.length ? `Já responderam: ${emFrase(achados)}` : '';
  $('bt-chega').hidden = id !== 'outros';
}
$('bt-chega').onclick = () => {
  busca?.abort();
  $('bt-chega').hidden = true;
  $('passo-apoio').textContent = 'Parando: falta só terminar a conversa com este módulo.';
};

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
    'Carro até 2008 pode não ter o padrão que este leitor usa. Elétrico puro também pode não responder. Isso não é defeito do carro.',
  ]],
  voltagem: ['Tire o adaptador da tomada agora', 'Esta tomada tem mais de 18 V, e o adaptador é feito para 12 V.', [
    'Caminhão ou ônibus de 24 V: este adaptador não serve direto na tomada. Existe cabo conversor de 24 para 12 V, que ainda não testamos.',
    'É carro ou picape? Tensão assim é defeito grave na carga da bateria. Desligue o motor e chame um eletricista.',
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
  const naoInsistir = etapa === 'voltagem'; // repetir com o adaptador numa tomada de 24 V estraga o adaptador
  $('falhou-resumo').parentElement.className = `veredito ${naoInsistir ? 'falha' : 'aviso'}`;
  for (const id of ['bt-de-novo', 'bt-falhou-trocar', 'falhou-ano']) $(id).hidden = semNavegador || naoInsistir;
  $('falhou-acoes').hidden = semNavegador;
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

// ---------- resultado (a tela em si está em resultado.js) ----------
function abrirLeitura(caso) {
  atual = caso;
  abrirResultado(caso, { casos, esquentar: () => ler({ antes: atual, esquentar: true }), lerCambio: () => ler({ antes: atual, soCambio: true }) });
  $('bt-mandar').textContent = caso.enviada ? 'Mandar de novo' : 'Mandar no WhatsApp';
  mostrar('resultado');
}

// ---------- início ----------
function montarInicio() {
  const { leituras, tentativas } = casos.d;
  const lista = mostrarTodas ? leituras : leituras.slice(0, 4);
  $('guardadas').hidden = !leituras.length;
  $('leituras').replaceChildren(...lista.map((c) => {
    const alertas = acharAlertas(situacao(c.leitura, c));
    const v = veredito(c.leitura, c, alertas);
    const resumo = { falha: plural(alertas.length, 'alerta', 'alertas'), pendente: 'não confirmado', limpa: 'sem alerta', incompleta: 'incompleta' }[v];
    return el('li', '', botao([
      el('span', 'n', numero(c.n)), el('span', 'quem', c.apelido || nomeDoCarro(c.leitura) || 'Sem apelido'),
      el('span', 'quando', `${dataHora(c.quando)}${c.enviada ? ' · mandada' : ''}`), el('span', `marca tom-${v}`, resumo),
    ], '', () => abrirLeitura(c)));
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

// texto(): o que vai ser enviado, refeito a cada resposta. perguntas: o que ainda vale perguntar antes de mandar.
function abrirEnvio(titulo, texto, { versao = [], perguntas = [], depois = '', aoMandar } = {}) {
  envio = { texto, aoMandar };
  $('envio-titulo').textContent = titulo;
  $('envio-versao').replaceChildren(...versao);
  $('envio-perguntas').replaceChildren(...perguntas);
  $('envio-perguntas').hidden = !perguntas.length;
  $('envio-depois').textContent = depois;
  $('bt-enviar').hidden = !navigator.share;
  $('bt-copiar').textContent = 'Copiar';
  $('envio-dobra').open = !perguntas.length;
  refazerTexto();
  $('envio').showModal();
  $('envio').scrollTop = 0;
}
const refazerTexto = () => ($('envio-texto').textContent = envio.texto());

const PARA_QUEM = ['Completa, para a oficina', 'Simples, para o dono do carro'];
$('bt-mandar').onclick = async () => {
  const caso = atual;
  const { leitura: r, log } = caso;
  const ap = await aparelho();
  const simulado = Boolean(demo);
  let simples = false;
  // Só o que ainda não foi respondido na tela. Responder aqui também refaz o diagnóstico de lá.
  const gas = caso.noGas == null && perguntaCombustivel(r) && perguntaDoGas();
  const perguntas = [
    !caso.queixas.length && perguntaDasQueixas(),
    !caso.combustivel && perguntaCombustivel(r) && perguntaDoCombustivel(),
    gas,
    !r.carro?.ano && pergunta('Ano do carro', ANOS, () => caso.ano, (v) => casos.mudar(caso.n, { ano: v })),
  ].filter(Boolean);
  const ajustar = () => {
    if (gas) gas.hidden = caso.combustivel !== 'GNV';
    $('envio-perguntas').hidden = simples || perguntas.every((p) => p.hidden);
    $('envio-depois').hidden = simples;
    refazerTexto();
  };
  $('envio-perguntas').onclick = ajustar; // chega aqui depois do toque na resposta
  const versao = pergunta('Qual leitura mandar?', PARA_QUEM, () => PARA_QUEM[Number(simples)], (v) => {
    if (v) simples = v === PARA_QUEM[1];
    ajustar();
    $('envio-dobra').open = simples || $('envio-perguntas').hidden;
  });
  abrirEnvio(`Mandar a leitura ${numero(caso.n)}`, () => (simples ? textoParaODono(r, caso, { simulado }) : textoDaLeitura(r, caso, { log, aparelho: ap, simulado })), {
    versao: [versao],
    perguntas,
    depois: `No WhatsApp, escreva embaixo: ${emFrase([!r.carro?.modelo && 'modelo', !r.carro?.ano && 'ano', 'motor', 'o que você testaria primeiro'].filter(Boolean))}.`,
    aoMandar: () => {
      if (simples) return; // a contagem do teste é de leituras que voltam para conferência
      casos.mudar(caso.n, { enviada: true });
      $('bt-mandar').textContent = 'Mandar de novo';
    },
  });
  ajustar();
  $('envio-dobra').open = $('envio-perguntas').hidden;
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
