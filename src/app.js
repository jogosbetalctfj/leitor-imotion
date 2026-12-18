// Tela do leitor: conectar, ler tudo, mostrar resultado, ao vivo e relatório.
import { ELM } from './elm.js';
import { TransporteSerial, temSerial } from './transporte.js';
import { TransporteDemo } from './demo-carro.js';
import { PASSOS, criarAoVivo, lerTudo, paraCSV } from './leitura.js';
import { criarAoVivoCambio } from './escuta.js';
import { ehCAN11 } from './protocolo.js';
import { cambioRespondeu, codigosLidos, memoriaCambio, pistas, textoRelatorio } from './relatorio.js';
import { comprovado, cumpre, fingidos } from './adaptador.js';
import { descrever } from './codigos.js';

// Demonstrações pelo endereço (?demo=...). Todos os dados são inventados.
const DEMOS = {
  clone: { adaptador: 'clone' },
  cortado: {
    adaptador: 'clone', finge: ['MA', 'CRA', 'CFCM', 'CAF0', 'KW'], cambioOBD: false,
    corta: ['0904', '03'], falhasMotor: [[0x01, 0x00], [0x01, 0x01], [0x01, 0x02], [0x01, 0x03]],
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

// Como escutar o câmbio com este adaptador: 'ma' (ATMA), 'carona' (pedido OBD com filtro) ou null (não dá).
function modoEscuta(r) {
  const t = r?.testeAdaptador;
  if (!t) return 'ma';
  if (cumpre(t, 'MA') && !(r.escuta?.naoEscuta && r.escuta?.modo === 'ma')) return 'ma';
  if (comprovado(t, 'CRA', 'CAF0')) return 'carona';
  return null;
}

function atualizarBotoes() {
  const rodandoMotor = Boolean(vivo?.ligado);
  const rodandoCambio = Boolean(vivoCambio?.ligado);
  const rodando = rodandoMotor || rodandoCambio;
  const leu = Boolean(elm && resultado?.protocolo?.ok);
  $('bt-ler').disabled = !elm || ocupado || rodando;
  $('bt-vivo').disabled = !leu || ocupado || rodandoCambio;
  $('bt-cambio').disabled = !leu || !ehCAN11(resultado?.protocolo?.numero) || !modoEscuta(resultado) || ocupado || rodandoMotor;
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

const campo = (c) => ('valor' in c ? `${num(c.valor, 2)} ${c.un}` : `tipo ${hex2(c.tipo)} (a=${c.a}, b=${c.b})`);

function mostrarResultado(r) {
  $('resultado').hidden = false;
  const mods = Object.values(r.obd?.modulos ?? {});
  const codigos = [...new Set(codigosLidos(r))];
  const cambioOBD = r.obd?.modulos?.['7E9'] ?? r.obd?.modulos?.['18'];
  const g1 = r.escuta?.cambio?.getriebe1;
  const [camb, cambPeq] = r.linhaK?.identificacao
    ? ['Sim', 'pela linha K']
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
    if (k.identificacao) itens.push(`Linha K: ${k.identificacao}${k.protocolo ? ` (${k.protocolo})` : ''}.`);
    else itens.push(`Linha K: ${k.palavras ? `palavras-chave ${k.palavras} (${k.protocolo}) · ` : ''}${k.erro ?? 'sem resposta'}.`);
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
    resultado = await lerTudo(elm, { demo: transporte.demo, aoPasso: (_i, _p, r) => desenharPassos(r.passos) });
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

function mostrarMudancas(mudancas) {
  $('mudancas').replaceChildren(
    ...mudancas.map((m) => {
      const g1 = m.estado.getriebe1;
      const li = el('li');
      const txt = g1 ? `alavanca ${g1.alavanca} · marcha ${g1.marcha} · emergência: ${g1.emergencia}${g1.falhaGuardada ? ' · falha guardada' : ''}` : 'só a mensagem 0x540';
      const alerta = g1 && (g1.falhaGuardada || ![0, 5, 6, 7].includes(g1.emergenciaCodigo));
      li.append(el('span', 't', `${num(m.s)} s`), el('span', alerta ? 'alerta' : '', txt));
      return li;
    }),
  );
}

async function alternarCambio() {
  if (vivoCambio?.ligado) return vivoCambio.parar();
  vivoCambio = criarAoVivoCambio(elm, {
    modo: modoEscuta(resultado),
    aoEstado: (e, semNada) => {
      mostrarEstadoCambio(e);
      mostrarMudancas(vivoCambio.mudancas);
      if (semNada >= 3) estado('Nenhuma mensagem do câmbio (0x440/0x540) chegou. Motor ligado? Se continuar assim, pare e copie o relatório.', 'aviso', 'estado-cambio');
      else if (e) estado('Escutando o câmbio…', 'ok', 'estado-cambio');
    },
  });
  estado('Escutando o câmbio…', '', 'estado-cambio');
  const rodando = vivoCambio.iniciar();
  $('bt-cambio').textContent = 'Parar';
  manterTelaAcesa(true);
  atualizarBotoes();
  try {
    await rodando;
    estado(`Parado. ${vivoCambio.mudancas.length} mudança(s) guardada(s) no relatório.`, 'ok', 'estado-cambio');
  } catch (e) {
    estado(`A escuta parou: ${e.message}`, 'erro', 'estado-cambio');
  }
  resultado.cambioAoVivo = { mudancas: vivoCambio.mudancas };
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
$('bt-vivo').onclick = alternarVivo;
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
  conectar('demo')
    .then(() => (params.get('auto') === '1' ? lerTudoUI() : null))
    .then(async () => {
      if (!resultado?.protocolo?.ok) return;
      if (params.get('cambio') === '1') {
        const fim = alternarCambio();
        setTimeout(() => vivoCambio?.parar(), 9000);
        await fim;
      }
      if (params.get('vivo') === '1') {
        alternarVivo();
        setTimeout(() => vivo?.parar(), 3000);
      }
    });
}
