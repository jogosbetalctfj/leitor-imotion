// Tela do leitor: conectar, ler tudo, mostrar resultado, ao vivo e relatório.
import { ELM } from './elm.js';
import { TransporteSerial, temSerial } from './transporte.js';
import { TransporteDemo } from './demo-carro.js';
import { PASSOS, PASSOS_TESTE, criarAoVivo, lerTudo, paraCSV, testarSoAdaptador } from './leitura.js';
import {
  MAX_BLOCOS_VIVO, blocosDoAoVivo, criarAoVivoBlocos, csvAoVivo, fonteAoVivo, lerListaBlocos, linhasAoVivo,
} from './gravacao.js';
import { criarAoVivoCambio } from './escuta.js';
import { cambioRespondeu, codigosLidos, memoriaCambio, pistas, textoRelatorio } from './relatorio.js';
import { fingidos } from './adaptador.js';
import { descrever } from './codigos.js';

// Demonstrações pelo endereço (?demo=...). Todos os dados são inventados.
const DEMOS = {
  clone: { adaptador: 'clone' },
  cortado: {
    adaptador: 'clone', finge: ['MA', 'CRA', 'CFCM', 'CAF0', 'KW'], cambioOBD: false,
    corta: ['0904', '03'], falhasMotor: [[0x01, 0x00], [0x01, 0x01], [0x01, 0x02], [0x01, 0x03]],
  },
  // v4: a tomada não mostra a rede do câmbio; ele só fala pelo diagnóstico (TP2.0)
  diag: { cambio: 'tp20', semRedeCambio: true, cambioOBD: false },
  // v5: imita o carro real com o adaptador novo (22/12/2026): rede da tomada calada, motor só no OBD padrão,
  // câmbio acorda na linha K em 02 com as palavras 6B 8F. Responder no endereço 18 e pedir sessão é HIPÓTESE.
  voyage: {
    cambio: 'linhaK', kbK: [0x6b, 0x8f], cabecalhoK: '18', sessaoK: true, motorK: false, motorTP20: false,
    cambioOBD: false, redeCalada: true, tensaoMv: 12300, motorParado: true, falhasMotor: [],
  },
  // v5: o mesmo carro, com o câmbio calado depois do início (o que o adaptador novo viu na v4 e na v5);
  // na v6 ele passa pela busca inteira e nada responde
  calado: {
    cambio: 'linhaK', kbK: [0x6b, 0x8f], cabecalhoK: null, motorK: false, motorTP20: false,
    cambioOBD: false, redeCalada: true, tensaoMv: 12300, motorParado: true, falhasMotor: [],
  },
  // v6, HIPÓTESE: o câmbio ignora o pedido que chega logo depois do início; com a pausa (ATSI), responde em 02
  pausa: {
    cambio: 'linhaK', kbK: [0x6b, 0x8f], cabecalhoK: '02', pausaK: 300, sessaoK: true, motorK: false, motorTP20: false,
    cambioOBD: false, redeCalada: true, tensaoMv: 12300, motorParado: true, falhasMotor: [],
  },
  // v7: o câmbio que respondeu na v6 (22/12/2026): calado no 02 e no 18, responde no 1A. Falhas pelo 18 00 FF 00
  // (o real confirmou na v7). 12 blocos com os tipos de campo reais (letras, °C, bar, A, números) e valores
  // inventados que mudam com a alavanca. v7.1: as 3 falhas da v7 (P060A, P0810, P175D), estado inventado.
  marelli: {
    cambio: 'linhaK', kbK: [0x6b, 0x8f], cabecalhoK: '1A', falhasK: '1800FF00', blocosK: 'marelli', falhasVivoK: true, motorK: false,
    motorTP20: false, cambioOBD: false, redeCalada: true, tensaoMv: 12200, falhasMotor: [],
    idK: '0C3927735D  2003MARELLI C348V SQ200', // v7.2: a identificação do câmbio real (o site sugere os blocos dele)
  },
  // v6, HIPÓTESE: o câmbio responde num endereço da faixa 18 a 1F e se revela à pergunta para todos (C1 33 F1)
  funcional: {
    cambio: 'linhaK', kbK: [0x6b, 0x8f], cabecalhoK: '1C', funcionalK: true, motorK: false, motorTP20: false,
    cambioOBD: false, redeCalada: true, tensaoMv: 12300, motorParado: true, falhasMotor: [],
  },
};

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SIMB = { ok: '✓', nada: '–', pulado: '–', falhou: '✗', alerta: '!', rodando: '✱', espera: '○' };
const num = (x, casas = 1) => (typeof x === 'number' ? x.toLocaleString('pt-BR', { maximumFractionDigits: casas }) : '—');
const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');

let transporte = null;
let elm = null;
let resultado = null;
let vivo = null;
let vivoCambio = null;
let blocosDigitados = null; // v7: a lista de blocos que a pessoa digitou para o ao vivo (null = a do site)
// v7.1: o link pode trazer a lista pronta (?blocos=5,7,8): vale no carro de verdade, depois de cada "Ler tudo"
const blocosDoLink = lerListaBlocos(params.get('blocos'));
let ocupado = false;
let telaAcesa = null;
const logLinhas = [];
let logAgendado = false;

function el(tag, classe, texto) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function estado(texto, tipo = '', id = 'estado') {
  $(id).textContent = texto;
  $(id).className = `estado ${tipo}`;
}

function aviso(id, texto) {
  const b = $(id);
  const antes = b.textContent;
  b.textContent = texto;
  setTimeout(() => (b.textContent = antes), 1800);
}

async function manterTelaAcesa(ligar) {
  try {
    if (ligar && 'wakeLock' in navigator) telaAcesa = await navigator.wakeLock.request('screen');
    else if (!ligar && telaAcesa) {
      await telaAcesa.release();
      telaAcesa = null;
    }
  } catch {
    /* sem suporte: segue sem */
  }
}

function atualizarBotoes() {
  const rodandoMotor = Boolean(vivo?.ligado);
  const rodandoCambio = Boolean(vivoCambio?.ligado);
  const rodando = rodandoMotor || rodandoCambio;
  const leu = Boolean(elm && resultado?.protocolo?.ok);
  const fonte = fonteAoVivo(resultado);
  $('bt-ler').disabled = !elm || ocupado || rodando;
  $('bt-testar').disabled = !elm || ocupado || rodando;
  $('bt-vivo').disabled = !leu || ocupado || rodandoCambio;
  $('bt-cambio').disabled = !leu || !fonte.tipo || ocupado || (rodandoMotor && !rodandoCambio);
  $('bt-marcar').disabled = !rodandoCambio;
  $('bt-csv-cambio').disabled = rodandoCambio || !vivoCambio?.mudancas?.length;
  $('fonte-cambio').textContent = !resultado ? '' : fonte.tipo ? `Caminho: ${fonte.texto}.` : `Indisponível: ${fonte.motivo}.`;
  // v7: a lista de blocos do ao vivo (o site sugere; a pessoa pode trocar)
  const porBlocos = fonte.tipo === 'tp20' || fonte.tipo === 'linhaK';
  const lista = $('blocos-escolhidos');
  $('escolha-blocos').hidden = !porBlocos;
  lista.disabled = rodandoCambio;
  if (porBlocos && document.activeElement !== lista) lista.value = blocosDigitados ?? fonte.blocos.join(', ');
  if (porBlocos) desenharChips(fonte, rodandoCambio);
  for (const id of ['bt-copiar', 'bt-baixar', 'bt-json']) $(id).disabled = !resultado;
  $('bt-csv').disabled = !vivo?.amostras.length || rodandoMotor;
  for (const id of ['bt-conectar', 'bt-todos', 'bt-demo']) $(id).disabled = ocupado || rodando;
}

function mostrarLog(e) {
  logLinhas.push(`${(e.ms / 1000).toFixed(2)} ${e.dir} ${e.texto.replace(/\n/g, ' | ')}`);
  if (logLinhas.length > 400) logLinhas.shift();
  if (logAgendado) return;
  logAgendado = true;
  setTimeout(() => {
    logAgendado = false;
    $('log').textContent = logLinhas.join('\n');
    $('log').scrollTop = $('log').scrollHeight;
  }, 100);
}

async function conectar(tipo) {
  if (ocupado || vivo?.ligado) return;
  try {
    await transporte?.fechar();
  } catch {
    /* já estava fechado */
  }
  transporte = null;
  elm = null;
  try {
    if (tipo === 'demo') transporte = new TransporteDemo(DEMOS[params.get('demo')] ?? {});
    else {
      if (!temSerial()) {
        estado('Este navegador não tem a porta serial. Use o Chrome no Android (137 ou mais novo), ou teste a demonstração.', 'erro');
        return atualizarBotoes();
      }
      estado('Escolha o adaptador na lista…');
      const t = new TransporteSerial();
      await t.abrir({ mostrarTodos: tipo === 'todos' });
      transporte = t;
    }
    elm = new ELM(transporte, { aoLog: mostrarLog });
    $('aviso-demo').hidden = !transporte.demo;
    estado(`Conectado: ${transporte.nome}`, 'ok');
  } catch (e) {
    if (e.name === 'NotFoundError') estado('Nenhum adaptador escolhido. Confira o pareamento no Bluetooth e tente "Mostrar todos".', 'aviso');
    else estado(`Não conectou: ${e.message}`, 'erro');
  }
  atualizarBotoes();
}

function desenharPassos(passos) {
  $('passos').replaceChildren(
    ...passos.map((p) => {
      const li = el('li', p.estado);
      const corpo = el('span', '', p.nome);
      if (p.detalhe) corpo.append(el('span', 'detalhe', p.detalhe));
      li.append(el('span', 'simb', SIMB[p.estado] ?? '?'), corpo);
      return li;
    }),
  );
}

function bloco(rotulo, grande, pequeno, alerta = false) {
  const d = el('div', alerta ? 'bloco alerta' : 'bloco');
  d.append(el('span', 'rotulo', rotulo), el('span', 'grande', grande));
  if (pequeno) d.append(el('span', 'pequeno', pequeno));
  return d;
}

const campo = (c) =>
  'valor' in c ? `${num(c.valor, 2)}${c.un ? ` ${c.un}` : ''}` : 'texto' in c ? c.texto : `tipo ${hex2(c.tipo)} (a=${c.a}, b=${c.b})`;

// v4: resultado do teste rápido do adaptador (fica ou devolve).
function mostrarTesteAdaptador(r) {
  $('resultado').hidden = false;
  const vd = r.veredito;
  const a = r.adaptador;
  const ta = r.testeAdaptador;
  const v = a?.tensao;
  $('resumo').replaceChildren(
    bloco('Veredito', vd.titulo, vd.texto, vd.aprovado === false),
    bloco('Adaptador', a?.versao ?? '—', a?.chip ? `chip: ${[a.chip.firmware, a.chip.hardware].filter(Boolean).join(' · ')}` : 'sem comandos ST (normal no ELM327)'),
    bloco('Tensão', typeof v === 'number' ? `${num(v)} V` : '—', 'na tomada OBD', typeof v === 'number' && v < 12.5),
  );
  $('falhas').replaceChildren(el('p', 'vazio', 'Não lidas: este foi só o teste do adaptador. Use "Ler tudo" para ler o carro.'));
  const ul = el('ul', 'pistas');
  const minuscula = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  for (const x of ta?.testes ?? []) ul.append(el('li', '', `${x.cumpre === true ? '✓' : x.cumpre === false ? '✗' : '?'} ${x.comando} · ${minuscula(x.nome)}: ${x.detalhe}`));
  if (!ta) ul.append(el('li', '', vd.texto));
  $('titulo-cambio').textContent = 'O que o adaptador fez';
  $('cambio').replaceChildren(ul);
  $('pistas').replaceChildren(el('li', '', vd.aprovado ? 'Adaptador aprovado: agora rode o "Ler tudo".' : vd.aprovado === false ? 'Com este adaptador o câmbio não vai ser lido de verdade.' : 'Sem conclusão: confira a ignição e rode de novo.'));
}

function mostrarResultado(r) {
  if (r.soAdaptador) return mostrarTesteAdaptador(r);
  $('resultado').hidden = false;
  $('titulo-cambio').textContent = 'O que o câmbio respondeu';
  const mods = Object.values(r.obd?.modulos ?? {});
  const codigos = [...new Set(codigosLidos(r))];
  const cambioOBD = r.obd?.modulos?.['7E9'] ?? r.obd?.modulos?.['18'];
  const g1 = r.escuta?.cambio?.getriebe1;
  const [camb, cambPeq] = r.linhaK?.identificacao
    ? ['Sim', 'pela linha K']
    : r.linhaK?.cabecalho
      ? ['Em parte', 'linha K sem identificação']
      : r.linhaK?.palavras && r.linhaK.protocolo === 'KWP2000'
        ? ['Em parte', 'só o início da linha K']
        : r.tp20?.abriu
      ? ['Sim', 'TP2.0 aberto']
      : cambioOBD
        ? ['Em parte', 'só OBD padrão']
        : r.uds?.respondeu
          ? ['Em parte', 'só UDS']
          : ['Não', r.escuta?.cambio ? 'mas fala na rede' : 'nenhum caminho'];
  const v = r.adaptador?.tensao;
  const rpm = r.obd?.instantaneo?.find((x) => x.pid === 0x0c)?.valor;
  const ta = r.testeAdaptador;
  const blocos = [];
  if (ta) {
    const nome = { clone: 'Clone', cumpre: 'Cumpre', parcial: 'Em parte' }[ta.tipo];
    const peq = ta.tipo === 'clone' ? `finge ${fingidos(ta, ...ta.falsos).join(', ')}` : `${ta.testes.filter((x) => x.cumpre).length} de ${ta.testes.length} comandos`;
    blocos.push(bloco('Adaptador', nome, peq, ta.tipo === 'clone'));
  }
  blocos.push(
    bloco('Módulos', String(mods.length), mods.map((m) => m.id).join(' · ') || 'nenhum'),
    bloco('Falhas', String(codigos.length), codigos.join(' · ') || 'nenhuma', codigos.length > 0),
    bloco('Câmbio respondeu', camb, cambPeq, camb === 'Não'),
  );
  const e = r.escuta;
  const naoEscuta = e && (e.modo === 'nenhum' || (e.naoEscuta && e.modo === 'ma'));
  if (e) {
    blocos.push(
      g1
        ? bloco('Câmbio na rede', g1.falhaGuardada ? 'Com falha' : 'Sem falha', `alavanca ${g1.alavanca} · ${g1.emergencia}`, g1.falhaGuardada)
        : naoEscuta
          ? bloco('Câmbio na rede', 'Não deu', 'o adaptador não escuta', true)
          : bloco('Câmbio na rede', 'Não ouvido', e.ids.length ? `${e.ids.length} ID(s) na rede` : e.modo === 'carona' ? 'nada em 0x440/0x540' : 'rede calada', true),
    );
  }
  blocos.push(bloco('Tensão', typeof v === 'number' ? `${num(v)} V` : '—', rpm > 400 ? 'motor ligado' : 'na tomada OBD', typeof v === 'number' && v < 12.5 && !(rpm > 400)));
  $('resumo').replaceChildren(...blocos);

  const linhas = [
    ...(r.obd?.falhas ?? []).map((f) => ({ codigo: f.codigo, onde: `${f.id} · ${f.tipo}`, extra: '' })),
    ...(r.uds?.falhas ?? []).map((f) => ({ codigo: f.codigo.slice(0, 5), onde: 'câmbio (UDS)', extra: f.codigo })),
    ...[
      ['câmbio (TP2.0)', r.tp20?.falhas?.lista],
      ['câmbio (linha K)', r.linhaK?.falhas?.lista],
    ].flatMap(([onde, lista]) =>
      (lista ?? []).map((f) => ({
        codigo: f.sae,
        onde,
        extra: `status ${f.status}${f.vag ? ` · VAG ${f.vag}${f.vagP ? ` → ${f.vagP} (a conferir)` : ''}` : ''}`,
      })),
    ),
  ];
  const cortouFalhas = (r.obd?.cortadas ?? []).some((c) => c.falhas);
  if (!linhas.length) {
    const vazio = !r.protocolo?.ok
      ? 'A leitura não chegou ao carro.'
      : cortouFalhas
        ? 'Falhas do motor: a resposta veio cortada, então a lista está AUSENTE. Leia de novo.'
      : memoriaCambio(r)
        ? 'Nenhuma falha guardada no motor nem no câmbio.'
        : cambioRespondeu(r)
          ? 'Nenhuma falha nos caminhos lidos.'
          : 'Nenhuma falha no motor. A memória do câmbio não foi lida (ele não respondeu ao diagnóstico).';
    $('falhas').replaceChildren(el('p', 'vazio', vazio));
  } else {
    const t = el('table', 'tabela');
    const cab = el('tr');
    cab.append(el('th', '', 'Código'), el('th', '', 'O que é'), el('th', '', 'Onde'));
    t.append(cab);
    for (const l of linhas) {
      const d = descrever(l.codigo);
      const tr = el('tr');
      const c1 = el('td');
      c1.append(el('span', 'codigo', l.codigo));
      const c2 = el('td', '', d.texto);
      c2.append(el('span', 'fonte', d.fonte));
      const c3 = el('td', '', l.onde);
      if (l.extra) c3.append(el('span', 'fonte', l.extra));
      tr.append(c1, c2, c3);
      t.append(tr);
    }
    $('falhas').replaceChildren(t);
    if (cortouFalhas) $('falhas').append(el('p', 'vazio', 'Atenção: uma resposta de falhas veio cortada. Pode haver mais falhas: leia de novo.'));
  }

  const itens = [];
  if (ta) itens.push(`Adaptador: ${ta.tipo === 'clone' ? `clone, ${ta.texto}` : ta.texto}.`);
  if (e) {
    const como = e.modo === 'carona' ? 'escuta de carona' : 'só escutando';
    if (g1) {
      itens.push(`Na rede (${como}): alavanca ${g1.alavanca} · marcha ${g1.marcha} · emergência: ${g1.emergencia} · falha guardada: ${g1.falhaGuardada ? 'SIM' : 'não'}.`);
    } else if (naoEscuta) itens.push('Na rede: não deu para escutar, porque o adaptador finge o comando de escuta.');
    else itens.push(`Na rede (${como}): nenhuma mensagem conhecida do câmbio${e.modo === 'carona' ? ' em 0x440/0x540' : ` entre ${e.ids.length} ID(s)`}.`);
  }
  if (r.linhaKMotor) {
    const m = r.linhaKMotor;
    itens.push(`Linha K, motor (01): ${m.identificacao ? `respondeu (${m.identificacao})` : 'não respondeu'}.`);
  }
  if (r.linhaK) {
    const k = r.linhaK;
    const onde = k.cabecalho && k.cabecalho !== k.alvo ? `, no endereço ${k.cabecalho}` : '';
    if (k.identificacao) itens.push(`Linha K: ${k.identificacao}${k.protocolo ? ` (${k.protocolo}${onde})` : ''}.`);
    else itens.push(`Linha K: ${k.palavras ? `palavras-chave ${k.palavras} (${k.protocolo}) · ` : ''}${k.erro ?? 'sem resposta'}.`);
    const b = k.busca;
    if (b?.achou) {
      const como = b.achou.cab === 'funcional' ? 'pergunta para todos' : `cabeçalho ${b.achou.cab}`;
      itens.push(`Busca da v6: respondeu na rodada ${b.achou.rodada} (${como}, pedido ${b.achou.pedido.match(/../g).join(' ')}, pausa de ${b.pausa} ms depois do início).`);
    } else if (b?.sondas.length) itens.push(`Busca da v6: ${b.sondas.length} pedidos em ${b.rodadas} rodada(s), com pausa depois do início; nenhum respondeu.`);
    if (k.cabecalho) itens.push(`Sessão de diagnóstico (linha K): ${k.sessao ?? 'não abriu'}.`);
    if (k.falhas) itens.push(`Falhas do câmbio (linha K): ${k.falhas.quantidade}.`);
    for (const b of k.blocos) itens.push(`Bloco ${String(b.bloco).padStart(3, '0')} (linha K): ${b.campos.map(campo).join(' · ')}`);
  }
  if (cambioOBD) itens.push(`OBD padrão: respondeu em ${cambioOBD.id}${cambioOBD.nome ? ` (${cambioOBD.nome})` : ''}.`);
  if (r.uds) {
    if (r.uds.fala) itens.push(`UDS: ${r.uds.itens.map((i) => `${i.nome}: ${i.valor}`).join(' · ')}`);
    else itens.push(r.uds.respondeu ? `UDS: respondeu, mas recusou (${r.uds.recusas[0]?.recusa?.texto ?? 'sem motivo'}).` : 'UDS: sem resposta.');
  }
  if (r.tp20?.abriu) {
    itens.push(`TP2.0: canal aberto (leitor → ${r.tp20.canal.tx}, câmbio → ${r.tp20.canal.rx}).`);
    if (r.tp20.identificacao) itens.push(`Identificação: ${r.tp20.identificacao.texto}`);
    for (const b of r.tp20.blocos) itens.push(`Bloco ${String(b.bloco).padStart(3, '0')}: ${b.campos.map(campo).join(' · ')}`);
    if (r.tp20.erro) itens.push(`Parou em: ${r.tp20.erro}`);
  } else if (r.tp20) itens.push(`TP2.0: não abriu (${r.tp20.erro}).`);
  if (r.motorVW) {
    const m = r.motorVW;
    itens.push(`Motor (referência): TP2.0 ${m.tp20?.abriu ? 'sim' : 'não'} · UDS ${m.uds?.fala ? 'sim' : 'não'}.`);
  }
  if (!itens.length) itens.push('Sem sondas do câmbio nesta leitura.');
  const ul = el('ul', 'pistas');
  ul.append(...itens.map((x) => el('li', '', x)));
  $('cambio').replaceChildren(ul);

  const ps = pistas(r);
  $('pistas').replaceChildren(...(ps.length ? ps : ['Nenhuma.']).map((x) => el('li', '', x)));
}

const logDaLeitura = () => elm?.log.slice(0, resultado?.logAte ?? elm.log.length) ?? [];
const textoAtual = () => textoRelatorio(resultado, logDaLeitura());
const carimbo = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

function baixar(nome, conteudo, tipo) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = el('a');
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function copiar() {
  try {
    await navigator.clipboard.writeText(textoAtual());
    aviso('bt-copiar', 'Copiado ✓');
  } catch {
    const pre = $('texto-relatorio');
    pre.closest('details').open = true;
    const faixa = document.createRange();
    faixa.selectNodeContents(pre);
    getSelection().removeAllRanges();
    getSelection().addRange(faixa);
    aviso('bt-copiar', 'Selecionado: copie');
  }
}

async function lerTudoUI() {
  if (!elm || ocupado) return;
  ocupado = true;
  atualizarBotoes();
  manterTelaAcesa(true);
  desenharPassos(PASSOS.map((nome) => ({ nome, estado: 'espera', detalhe: '' })));
  estado('Lendo…', '', 'estado-leitura');
  try {
    // v5: na demonstração o módulo inventado não larga a sessão, então a espera da linha K (6 s no carro) é curta
    blocosDigitados = blocosDoLink?.join(', ') ?? null; // leitura nova: a lista do link ou a sugestão do site
    resultado = await lerTudo(elm, { demo: transporte.demo, esperaK: transporte.demo ? 300 : 6000, aoPasso: (_i, _p, r) => desenharPassos(r.passos) });
    resultado.logAte = elm.log.length;
    mostrarResultado(resultado);
    $('texto-relatorio').textContent = textoAtual();
    const ok = resultado.protocolo?.ok;
    estado(ok ? 'Leitura concluída. Veja o resultado e copie o relatório.' : 'A leitura parou: veja o passo marcado com ✗.', ok ? 'ok' : 'aviso', 'estado-leitura');
  } catch (e) {
    estado(`Erro na leitura: ${e.message}`, 'erro', 'estado-leitura');
  }
  ocupado = false;
  manterTelaAcesa(false);
  atualizarBotoes();
  if (resultado && !params.has('auto')) $('resultado').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function testarAdaptadorUI() {
  if (!elm || ocupado) return;
  ocupado = true;
  atualizarBotoes();
  manterTelaAcesa(true);
  desenharPassos(PASSOS_TESTE.map((nome) => ({ nome, estado: 'espera', detalhe: '' })));
  estado('Testando o adaptador…', '', 'estado-leitura');
  try {
    resultado = await testarSoAdaptador(elm, { demo: transporte.demo, aoPasso: (_i, _p, r) => desenharPassos(r.passos) });
    resultado.logAte = elm.log.length;
    mostrarResultado(resultado);
    $('texto-relatorio').textContent = textoAtual();
    const vd = resultado.veredito;
    estado(`${vd.titulo}: ${vd.texto}.`, vd.aprovado ? 'ok' : vd.aprovado === false ? 'erro' : 'aviso', 'estado-leitura');
  } catch (e) {
    estado(`Erro no teste: ${e.message}`, 'erro', 'estado-leitura');
  }
  ocupado = false;
  manterTelaAcesa(false);
  atualizarBotoes();
  if (resultado && !params.has('teste')) $('resultado').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function alternarVivo() {
  if (vivo?.ligado) return vivo.parar();
  vivo = criarAoVivo(elm, resultado.protocolo.numero, {
    aoValor: (v) => {
      const alvo = $(`v-${v.pid.toString(16).padStart(2, '0')}`);
      if (alvo) alvo.textContent = num(v.valor, v.pid === 0x42 ? 2 : 0);
    },
  });
  const rodando = vivo.iniciar();
  $('bt-vivo').textContent = 'Parar';
  manterTelaAcesa(true);
  atualizarBotoes();
  try {
    await rodando;
  } catch (e) {
    estado(`O ao vivo parou: ${e.message}`, 'erro', 'estado-leitura');
  }
  $('bt-vivo').textContent = 'Começar de novo';
  manterTelaAcesa(false);
  atualizarBotoes();
}

function mostrarEstadoCambio(e) {
  const g1 = e?.getriebe1;
  const g2 = e?.getriebe2;
  const por = (id, texto, alerta = false) => {
    $(`c-${id}`).textContent = texto;
    $(`m-${id}`).classList.toggle('alerta', alerta);
  };
  por('alavanca', g1?.alavanca ?? '—');
  por('marcha', g1?.marcha ?? '—');
  por('emergencia', g1?.emergencia ?? '—', Boolean(g1) && ![0, 5, 6, 7].includes(g1.emergenciaCodigo));
  por('falha', g1 ? (g1.falhaGuardada ? 'SIM' : 'não') : '—', Boolean(g1?.falhaGuardada));
  por('embreagem', g2 ? (g2.luzEmbreagem ? 'ACESA' : 'apagada') : '—', Boolean(g2?.luzEmbreagem));
}

// Linha do tempo: mudanças da rede ou dos blocos, e as marcas da pessoa.
function mostrarMudancas(mudancas) {
  const linhas = linhasAoVivo(mudancas);
  $('mudancas').replaceChildren(
    ...mudancas.map((m, i) => {
      const l = linhas[i];
      const g1 = m.estado?.getriebe1;
      const alerta = g1 && (g1.falhaGuardada || ![0, 5, 6, 7].includes(g1.emergenciaCodigo));
      const li = el('li', m.marca ? 'marca' : m.falhas !== undefined ? 'falhas' : '');
      const txt = m.marca ? `MARCA: ${l.texto}` : m.estado ? l.texto : `${l.oque}: ${l.texto}`;
      li.append(el('span', 't', `${num(m.s)} s`), el('span', alerta ? 'alerta' : '', txt));
      return li;
    }),
  );
}

// v7.1: os blocos que responderam viram botões: toque para pôr ou tirar do ao vivo (até 8). O campo de texto
// continua valendo; os dois mostram a mesma lista.
let chipsDesenhados = '';
function desenharChips(fonte, travado) {
  const lista = $('blocos-escolhidos');
  const pedidos = lerListaBlocos(lista.value) ?? fonte.blocos;
  const escolhidos = pedidos.filter((n) => fonte.disponiveis.includes(n));
  const fora = pedidos.filter((n) => !fonte.disponiveis.includes(n));
  const chave = `${fonte.perfil}|${fonte.disponiveis.join(',')}|${pedidos.join(',')}|${travado}`;
  if (chave === chipsDesenhados) return;
  chipsDesenhados = chave;
  // v7.2: quando o câmbio é conhecido, o site diz que a sugestão é a dele
  const perfil = fonte.perfil ? `Sugestão para este câmbio (${fonte.perfil}): ${fonte.blocos.join(', ')}. ` : '';
  $('blocos-existem').textContent = `${perfil}Responderam no "Ler tudo": ${fonte.disponiveis.length} blocos. Escolhidos: ${escolhidos.length} de até ${MAX_BLOCOS_VIVO}.${fora.length ? ` Ficam de fora (não responderam): ${fora.join(', ')}.` : ''}`;
  $('blocos-chips').replaceChildren(
    ...fonte.disponiveis.map((n) => {
      const b = el('button', escolhidos.includes(n) ? 'chip ligado' : 'chip', String(n));
      b.type = 'button';
      b.disabled = travado;
      b.setAttribute('aria-pressed', String(escolhidos.includes(n)));
      b.onclick = () => {
        const atual = (lerListaBlocos(lista.value) ?? fonte.blocos).filter((x) => fonte.disponiveis.includes(x));
        let novo;
        if (atual.includes(n)) novo = atual.filter((x) => x !== n);
        else if (atual.length >= MAX_BLOCOS_VIVO) {
          $('blocos-existem').textContent = `Já são ${MAX_BLOCOS_VIVO} blocos: tire um antes de pôr o ${n}.`;
          return;
        } else novo = [...atual, n].sort((x, y) => x - y);
        lista.value = novo.join(', ');
        blocosDigitados = novo.length ? lista.value : null;
        desenharChips(fonte, travado);
      };
      return b;
    }),
  );
}

function mostrarBlocos(atual) {
  $('blocos-vivo').replaceChildren(
    ...[...atual].map(([n, texto]) => {
      const d = el('div', 'bloco-vivo');
      d.append(el('span', 'rotulo', `Bloco ${String(n).padStart(3, '0')}`), el('span', 'campos', texto));
      return d;
    }),
  );
}

async function alternarCambio() {
  if (vivoCambio?.ligado) return vivoCambio.parar();
  const fonte = fonteAoVivo(resultado);
  if (!fonte.tipo) return;
  const porBlocos = fonte.tipo !== 'rede';
  $('blocos-vivo').hidden = !porBlocos;
  $('mostradores-cambio').hidden = porBlocos;
  $('mudancas').replaceChildren();
  let aviso = '';
  if (porBlocos) {
    // v7: os blocos digitados (só os que existem); vazio = a escolha automática do site
    const { blocos, foraDaLista } = blocosDoAoVivo(fonte, $('blocos-escolhidos').value);
    fonte.blocos = blocos;
    if (foraDaLista.length) aviso = ` Ficaram de fora (não responderam no "Ler tudo"): ${foraDaLista.join(', ')}.`;
    $('blocos-escolhidos').value = blocos.join(', ');
    const atual = new Map();
    $('extras-vivo').hidden = false;
    $('extras-vivo').textContent = fonte.pedidoFalhas
      ? 'Falhas e tensão: a 1ª leitura sai depois da 1ª volta nos blocos.'
      : 'Tensão: a 1ª leitura sai depois da 1ª volta nos blocos. (As falhas não foram lidas no "Ler tudo", então não são relidas aqui.)';
    vivoCambio = criarAoVivoBlocos(elm, fonte, {
      aoExtra: ({ falhas, tensao }) => {
        const partes = [];
        if (fonte.pedidoFalhas) partes.push(`Falhas agora: ${falhas ?? 'sem resposta'}`);
        if (tensao !== null) partes.push(`tensão na tomada: ${num(tensao, 1)} V`);
        $('extras-vivo').textContent = `${partes.join(' · ')} (relidas a cada 5 s)`;
        mostrarMudancas(vivoCambio.mudancas);
      },
      aoAmostra: (a) => {
        atual.set(a.bloco, a.texto);
        mostrarBlocos(atual);
        mostrarMudancas(vivoCambio.mudancas);
        estado(`Lendo os blocos ${fonte.blocos.join(', ')} do câmbio (${fonte.tipo === 'tp20' ? 'TP2.0' : 'linha K'})…${aviso}`, 'ok', 'estado-cambio');
      },
    });
    estado(fonte.tipo === 'tp20' ? 'Abrindo o canal com o câmbio…' : 'Chamando o câmbio pela linha K (leva uns 3 s)…', '', 'estado-cambio');
  } else {
    vivoCambio = criarAoVivoCambio(elm, {
      modo: fonte.modo,
      aoEstado: (e, semNada) => {
        mostrarEstadoCambio(e);
        mostrarMudancas(vivoCambio.mudancas);
        if (semNada >= 3) estado('Nenhuma mensagem do câmbio (0x440/0x540) chegou. Motor ligado? Se continuar assim, pare e copie o relatório.', 'aviso', 'estado-cambio');
        else if (e) estado('Escutando o câmbio…', 'ok', 'estado-cambio');
      },
    });
    estado('Escutando o câmbio…', '', 'estado-cambio');
  }
  const rodando = vivoCambio.iniciar();
  $('bt-cambio').textContent = 'Parar';
  manterTelaAcesa(true);
  atualizarBotoes();
  try {
    await rodando;
    if (vivoCambio.erro) estado(`Parou: ${vivoCambio.erro}. O que foi lido está no relatório.`, 'aviso', 'estado-cambio');
    else estado(`Parado. ${vivoCambio.mudancas.length} mudança(s) guardada(s) no relatório.`, 'ok', 'estado-cambio');
  } catch (e) {
    estado(`O ao vivo do câmbio parou: ${e.message}`, 'erro', 'estado-cambio');
  }
  if (porBlocos) {
    resultado.cambioAoVivoBlocos = {
      fonte: fonte.tipo, blocos: fonte.blocos, mudancas: vivoCambio.mudancas, leituras: vivoCambio.amostras.length, erro: vivoCambio.erro,
      // v7.1: as releituras das falhas e da tensão
      pedidoFalhas: fonte.pedidoFalhas ?? null, leiturasFalhas: vivoCambio.leiturasFalhas, tensoes: vivoCambio.tensoes,
    };
  } else resultado.cambioAoVivo = { mudancas: vivoCambio.mudancas };
  mostrarResultado(resultado);
  $('texto-relatorio').textContent = textoAtual();
  $('bt-cambio').textContent = 'Começar de novo';
  manterTelaAcesa(false);
  atualizarBotoes();
}

$('bt-conectar').onclick = () => conectar('serial');
$('bt-todos').onclick = () => conectar('todos');
$('bt-demo').onclick = () => conectar('demo');
$('bt-ler').onclick = lerTudoUI;
$('bt-testar').onclick = testarAdaptadorUI;
$('bt-marcar').onclick = () => {
  if (!vivoCambio?.ligado) return;
  vivoCambio.marcar('apareceu “Falha no sistema” no painel');
  mostrarMudancas(vivoCambio.mudancas);
  aviso('bt-marcar', 'Marcado ✓');
};
$('bt-csv-cambio').onclick = () => baixar(`cambio-ao-vivo-${carimbo()}.csv`, `\uFEFF${csvAoVivo(vivoCambio.mudancas)}`, 'text/csv;charset=utf-8');
$('bt-vivo').onclick = alternarVivo;
$('blocos-escolhidos').oninput = (e) => {
  blocosDigitados = e.target.value.trim() ? e.target.value : null;
  const fonte = fonteAoVivo(resultado);
  if (fonte.disponiveis) desenharChips(fonte, false);
};
$('blocos-escolhidos').onblur = atualizarBotoes;
$('bt-cambio').onclick = alternarCambio;
$('bt-csv').onclick = () => baixar(`ao-vivo-${carimbo()}.csv`, `\uFEFF${paraCSV(vivo.amostras)}`, 'text/csv;charset=utf-8');
$('bt-copiar').onclick = copiar;
$('bt-baixar').onclick = () => baixar(`relatorio-imotion-${carimbo()}.txt`, textoAtual(), 'text/plain;charset=utf-8');
$('bt-json').onclick = () => baixar(`dados-imotion-${carimbo()}.json`, JSON.stringify({ resultado, log: logDaLeitura() }, null, 2), 'application/json');

$('suporte').textContent = temSerial()
  ? '✓ Este navegador fala com a porta serial.'
  : '✗ Este navegador não fala com a porta serial: use o Chrome no Android (137 ou mais novo). A demonstração funciona em qualquer navegador.';

if (temSerial()) {
  navigator.serial.addEventListener('disconnect', () => {
    if (!transporte || transporte.demo) return;
    vivo?.parar();
    vivoCambio?.parar();
    elm = null;
    estado('O adaptador desconectou. Conecte de novo.', 'erro');
    atualizarBotoes();
  });
}

atualizarBotoes();
if (['1', ...Object.keys(DEMOS)].includes(params.get('demo'))) {
  // demo=clone usa um adaptador que finge comandos; demo=cortado, o clone do teste real (finge 5 de 6) com
  // respostas longas cortadas (calibração e 4 falhas do motor); auto=1 lê sozinho; vivo=1 liga o ao vivo do motor
  // por 3 s; cambio=1 liga o do câmbio por 9 s (testes de tela)
  // v4: demo=diag (câmbio só pelo diagnóstico TP2.0); teste=1 roda o teste rápido do adaptador;
  // marcar=1 aperta Marcar aos 3 s do ao vivo do câmbio
  // v5: demo=voyage (o carro real, com o câmbio respondendo no endereço 18: hipótese) e demo=calado (câmbio calado
  // depois do início, como o adaptador novo viu na v4)
  // v6: demo=pausa (o câmbio só responde com pausa depois do início) e demo=funcional (responde no 1C e se revela
  // à pergunta para todos); demo=calado passa pela busca inteira e nada responde
  // v7: demo=marelli (o câmbio da v6: responde no 1A, falhas só por outro formato, 12 blocos com os tipos reais);
  // blocos=2,7,8 já digita a lista do ao vivo do câmbio
  conectar('demo')
    .then(() => (params.get('teste') === '1' ? testarAdaptadorUI() : params.get('auto') === '1' ? lerTudoUI() : null))
    .then(async () => {
      if (!resultado?.protocolo?.ok || resultado.soAdaptador) return;
      if (params.get('cambio') === '1') {
        const fim = alternarCambio();
        if (params.get('marcar') === '1') setTimeout(() => $('bt-marcar').click(), 3000);
        setTimeout(() => vivoCambio?.parar(), 9000);
        await fim;
      }
      if (params.get('vivo') === '1') {
        alternarVivo();
        setTimeout(() => vivo?.parar(), 3000);
      }
    });
}
