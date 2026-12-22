// Relatório em texto para colar na conversa com o Claude, e as pistas (INFERÊNCIA).
import { descrever, familia } from './codigos.js';
import { comprovado, fingidos } from './adaptador.js';
import { linhasAoVivo, mudancasDeFalhas } from './gravacao.js';
import { estadoKWP } from './protocolo.js';

const lista = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

const SIMB = { ok: '✓', nada: '–', pulado: '–', falhou: '✗', alerta: '!', rodando: '…', espera: '○' };
const num = (x) => (typeof x === 'number' ? x.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : String(x));
const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
const espacar = (cmd) => cmd.match(/../g).join(' ');
const faixaCambio = (cab) => /^1[89A-F]$/.test(cab ?? '');
const cabecalhoTxt = (cab) => (cab === 'funcional' ? 'C1 33 F1 (para todos)' : `${cab} no cabeçalho`);

// v7.2: o estado das falhas em KWP2000 (ver estadoKWP em protocolo.js)
const LEGENDA_ESTADO = 'estado pela norma ISO 14230-3: guardada = aconteceu antes; presente agora = acontecendo na hora da leitura';
const comEstado = (st) => (st === null ? '' : `${st} (${estadoKWP(st)?.texto ?? 'sem tradução'})`);
const textoMudancaFalha = (x) =>
  x.de === null ? `apareceu com ${comEstado(x.para)}` : x.para === null ? `sumiu (era ${comEstado(x.de)})` : `de ${comEstado(x.de)} para ${comEstado(x.para)}`;

// v6: como a busca achou o câmbio (FATO) e o que isso sugere (INFERÊNCIA).
function pistaBusca(k) {
  const b = k.busca.achou;
  const ped = espacar(b.pedido);
  const calados = k.busca.sondas.filter((x) => x.rodada <= b.rodada).slice(0, -1).length + (k.sondas?.length ?? 0);
  const onde = b.cab === 'funcional' ? `à pergunta para todos (cabeçalho C1 33 F1, pedido ${ped}) e se apresentou no endereço ${k.cabecalho}` : `ao pedido ${ped} com ${b.cab} no cabeçalho`;
  const fato = `Na busca da v6, o câmbio respondeu ${onde}, na rodada ${b.rodada}, com uma pausa de ${k.busca.pausa} ms depois do início. Antes disso, ${calados} pedido(s) ficaram sem resposta.`;
  let inf;
  if (b.cab === 'funcional') inf = k.cabecalho === k.alvo ? 'o endereço 02 estava certo; faltava o jeito de chegar a ele (a pausa ou a pergunta para todos).' : `o endereço dele para os pedidos é ${k.cabecalho}, não o ${k.alvo} do início.`;
  else if (b.cab !== k.alvo) inf = `o endereço dele para os pedidos é ${b.cab}, não o ${k.alvo} do início.`;
  else if (/^10/.test(b.pedido)) inf = 'ele ignora o testador presente (3E) e só conversa depois de abrir a sessão de diagnóstico.';
  else if (/^1A/.test(b.pedido) && b.pedido !== '1A9B') inf = `ele não atende a identificação 1A 9B (a da VW), mas atende a ${ped} da norma ISO 14230-3.`;
  else inf = 'o que mudou desde a v5 foi a pausa depois do início (ATSI): na v5 o 1º pedido saía logo em seguida.';
  return `${fato} INFERÊNCIA: ${inf} O leitor seguiu desse jeito, e o ao vivo também.`;
}

const DICAS = {
  'embreagem (posição, atuador, ponto de contato)':
    'Família embreagem: comum depois de troca de kit (peça paralela atrapalha) ou com desgaste. Costuma pedir o aprendizado do ponto de contato, que é procedimento de oficina e NÃO é feito por este site.',
  'seleção e engate de marchas': 'Família seleção/engate: atuadores e sensores de posição das marchas, e a pressão hidráulica.',
  'pressão hidráulica, bomba ou acumulador': 'Família hidráulica: bomba (V387), acumulador, sensor de pressão (G270), fluido.',
  'aprendizado do câmbio': 'Aprendizado incompleto: aparece depois de bateria desligada, troca de peças ou procedimento interrompido.',
  'rotação de entrada do câmbio': 'Família rotação de entrada: sensor G182, chicote e conector.',
  'rotação de saída do câmbio': 'Família rotação de saída: sensor, chicote e conector.',
  'relação de marcha (patinação ou sensor)': 'Relação de marcha errada: embreagem patinando ou leitura de rotação ruim.',
  'tensão da bateria': 'Família tensão: bateria, alternador e aterramentos primeiro; tensão baixa gera falhas falsas no câmbio.',
  'interruptor do freio': 'Interruptor do freio: o I-Motion usa esse sinal para sair do neutro e engatar.',
  'comunicação entre módulos': 'Comunicação: algum módulo parou de conversar na rede; olhar conectores, aterramento e tensão.',
  'aviso do motor: o câmbio tem falha guardada': 'P0700 no motor só avisa que o câmbio tem falha própria: o detalhe está no módulo do câmbio.',
};

export function codigosLidos(r) {
  return [
    ...(r.obd?.falhas ?? []).map((f) => f.codigo),
    ...(r.uds?.falhas ?? []).map((f) => f.codigo.slice(0, 5)),
    ...(r.tp20?.falhas?.lista ?? []).map((f) => f.sae),
    ...(r.linhaK?.falhas?.lista ?? []).map((f) => f.sae),
  ];
}

// O câmbio respondeu ao diagnóstico por algum caminho?
export function cambioRespondeu(r) {
  const cambioOBD = Boolean(r.obd?.modulos?.['7E9'] || r.obd?.modulos?.['18']);
  return cambioOBD || Boolean(r.uds?.respondeu || r.tp20?.abriu || r.linhaK?.identificacao || r.linhaK?.cabecalho);
}

// v5: o câmbio aceitou o início da linha K (palavras-chave KWP2000), mas não respondeu a nenhum pedido.
export const soInicioK = (r) => Boolean(r.linhaK?.protocolo === 'KWP2000' && r.linhaK.iniciou && !r.linhaK.cabecalho);

// Memória de falhas do câmbio lida por algum caminho (null = não foi lida).
export function memoriaCambio(r) {
  for (const f of [r.linhaK?.falhas, r.tp20?.falhas]) if (f) return f.lista;
  return r.uds?.falhas ?? null;
}

const EMERGENCIA_NORMAL = new Set([0, 5, 6, 7]);

export function pistas(r) {
  const p = [];
  const v = r.adaptador?.tensao;
  const rpm = r.obd?.instantaneo?.find((x) => x.pid === 0x0c)?.valor;
  if (typeof v === 'number') {
    if (rpm > 400) {
      if (v < 13.2) p.push(`Motor ligado e só ${num(v)} V: o alternador pode não estar carregando.`);
    } else if (v < 12.0) p.push(`Bateria em ${num(v)} V com motor desligado: fraca. Carregar antes de qualquer teste.`);
    else if (v < 12.5) p.push(`Bateria em ${num(v)} V: abaixo de 12,5 V, o mínimo que a Napro pede para os procedimentos do I-Motion.`);
  }
  const codigos = codigosLidos(r);
  for (const f of new Set(codigos.map(familia).filter(Boolean))) if (DICAS[f]) p.push(DICAS[f]);
  // v7.2: a falha que passou a "presente agora" no ao vivo é a que acontece na hora (as só guardadas são de antes)
  const vb = r.cambioAoVivoBlocos;
  for (const x of mudancasDeFalhas(vb?.leiturasFalhas, vb?.mudancas)) {
    if (!estadoKWP(x.para)?.presente || estadoKWP(x.de)?.presente) continue;
    const marca = x.marcas.length ? `, junto da marca dos ${num(x.marcas[0])} s` : '';
    p.push(`No ao vivo, a ${x.sae} passou a presente agora (estado ${x.para}) entre ${num(x.entre[0])} s e ${num(x.entre[1])} s${marca}: é a falha que acontece na hora. As que continuaram só guardadas aconteceram antes.`);
  }

  // O próprio adaptador: o que ele finge muda o valor de cada teste
  const ta = r.testeAdaptador;
  if (ta?.tipo === 'clone') {
    p.push(
      `O adaptador finge ${lista(fingidos(ta, ...ta.falsos))}: responde como se tivesse feito e não faz. ` +
        'É um clone com firmware incompleto (INFERÊNCIA). Os testes que dependem desses comandos foram pulados ou trocados por outro caminho. ' +
        'Para ir além por este site, só com um adaptador que cumpra esses comandos; ou um scanner de oficina com I-Motion.',
    );
  }
  const e = r.escuta;
  if (e?.naoEscuta && e.modo === 'ma') p.push('O adaptador respondeu "OK" ao comando de escuta (ATMA) e não escutou: "nada ouvido" aqui não quer dizer rede calada.');
  if (e?.modo === 'carona' && !e.cambio) {
    p.push('Na escuta de carona não passou nada do câmbio em 0x440/0x540: ou este câmbio usa outros IDs, ou a rede da tomada não traz as mensagens dele (pode haver um gateway no caminho). INFERÊNCIA.');
  }

  // Escuta da rede: o que o próprio câmbio anuncia (formato VW PQ: conferir no carro)
  const g1 = r.escuta?.cambio?.getriebe1;
  const mem = memoriaCambio(r);
  if (g1?.falhaGuardada) {
    if (!mem) p.push('Na rede, o próprio câmbio avisa que tem falha guardada (mensagem 0x440). O código em si só sai pelo diagnóstico do câmbio.');
    else if (mem.length) p.push('Na rede, o câmbio também avisa que tem falha guardada (mensagem 0x440): bate com a memória de falhas lida.');
    else p.push('Na rede, o câmbio avisa falha guardada (mensagem 0x440), mas a memória lida veio vazia: conferir, porque o formato da mensagem é inferência.');
  }
  if (g1 && !EMERGENCIA_NORMAL.has(g1.emergenciaCodigo)) p.push(`Na rede, o câmbio indica modo de emergência: ${g1.emergencia}.`);
  for (const m of r.cambioAoVivo?.mudancas ?? []) {
    const e = m.estado?.getriebe1; // marcas da pessoa não têm estado
    if (e && !EMERGENCIA_NORMAL.has(e.emergenciaCodigo)) {
      p.push(`No ao vivo pela rede, aos ${num(m.s)} s, o câmbio entrou em modo de emergência (${e.emergencia}) com a alavanca em ${e.alavanca}.`);
      break;
    }
  }
  if (r.escuta?.ids?.length && !r.escuta.cambio) {
    p.push('Nenhuma mensagem conhecida do câmbio (0x440/0x540) na rede: este câmbio pode usar outros IDs. A lista de IDs ouvidos ajuda a achar.');
  }

  // Protocolos: motor como referência, câmbio pela linha K
  const mt = r.motorVW;
  // v2 não tinha teste do adaptador: aí vale o que o adaptador disse
  const confiavelCAN = !ta || comprovado(ta, 'SH', 'CRA', 'CAF0');
  if (mt?.tp20?.abriu && r.tp20 && !r.tp20.abriu) {
    p.push('O motor abriu o canal VW TP2.0 e o câmbio não: o câmbio não atende diagnóstico TP2.0 nesta rede.');
  }
  if (mt && !mt.tp20?.abriu && !mt.uds?.fala && confiavelCAN) {
    p.push('Nem o motor fala os protocolos VW pela rede CAN (TP2.0 ou UDS), com o adaptador cumprindo os comandos: o diagnóstico VW deste carro deve passar pela linha K.');
  }
  const k = r.linhaK;
  const km = r.linhaKMotor;
  if (k?.protocolo === 'KW1281') {
    p.push(`O câmbio atendeu na linha K${k.baud === 9600 ? ' a 9600' : ''} com o protocolo antigo KW1281, que o ELM327 não fala. Caminho barato: cabo KKL (USB) com o VCDS-Lite num notebook Windows.`);
  } else if (k?.cabecalho) {
    // v5: respondeu aos pedidos; v6: talvez só na busca
    if (k.busca?.achou) p.push(pistaBusca(k));
    if (k.cabecalho !== k.alvo) {
      const faixa = faixaCambio(k.cabecalho) ? ' (na faixa da norma SAE J2178 para câmbio, 18 a 1F)' : '';
      p.push(`O câmbio acorda no endereço ${k.alvo} e só responde aos pedidos no endereço ${k.cabecalho}${faixa}. O kw1281test documenta o mesmo na injeção EDC16 (01 → 10) e no ABS MK60 (03 → 28).`);
    }
    if (!k.sessao) p.push('O câmbio não abriu a sessão de diagnóstico (nem 10 89 nem 10 81): falhas e blocos podem ter ficado de fora. O log mostra a resposta.');
    // v7: respondeu, mas a memória de falhas não veio por nenhum dos pedidos de leitura
    const pedFalhas = (k.recusas ?? []).filter((x) => /^1[378]/.test(x.pedido.replace(/\s/g, '')));
    if (!k.falhas && pedFalhas.length) {
      const como = pedFalhas.map((x) => `${x.pedido} → ${x.resposta}`).join('; ');
      p.push(`O câmbio respondeu, mas a memória de falhas ficou AUSENTE: ${pedFalhas.length} pedido(s) de leitura sem resposta positiva (${como}). INFERÊNCIA: ele usa um pedido de falhas do fabricante, fora da norma; o próximo passo é ver o scanner da oficina fazer (escuta com cabo Y).`);
    }
  } else if (soInicioK(r)) {
    const c = k.conferencia;
    const b = k.busca;
    const fim = c?.resultado === 'incompleto'
      ? ' Na conferência (ATKW1), o adaptador acusou que o fim do início não veio (o byte que o módulo devolve). INFERÊNCIA: desencontro de tempo entre este adaptador e o módulo; um cabo KKL ou outro adaptador tira a dúvida.'
      : c?.resultado === 'completo'
        ? b
          ? ' Na conferência (ATKW1), o início veio completo: o módulo entrou em sessão e mesmo assim ficou calado.'
          : ' Na conferência (ATKW1), o início veio completo: o módulo entrou em sessão e mesmo assim ficou calado. INFERÊNCIA: ele espera outro endereço no cabeçalho ou outro jeito de começar; próximo passo é ver o scanner da oficina fazer (escuta com cabo Y).'
        : '';
    const cabs = [...new Set((k.sondas ?? []).map((x) => x.cabecalho))];
    const parou = b && !b.sondas.length ? ' A busca da v6 não chegou aos pedidos: o início falhou na 1ª rodada.' : '';
    p.push(`O câmbio (${k.alvo}) respondeu ao início da linha K com as palavras-chave ${k.palavras} (KWP2000): está vivo e ligado ao pino 7 da tomada. Mas não respondeu aos pedidos${cabs.length ? ` (endereços tentados no cabeçalho: ${lista(cabs)})` : ''}.${fim}${parou}`);
    if (b?.sondas.length && !b.achou) {
      const ends = [...new Set(b.sondas.map((x) => x.cabecalho).filter((x) => x !== 'funcional'))];
      const pausa = b.semSI ? `uma pausa de ${b.pausa} ms (o adaptador não aceitou o ATSI: a pausa veio depois do 1º pedido)` : `uma pausa de ${b.pausa} ms entre o início e o 1º pedido`;
      p.push(`A busca da v6 fez ${b.sondas.length} pedidos em ${b.rodadas} rodada(s), cada uma com início novo e ${pausa}: endereços ${lista(ends)}${b.sondas.some((x) => x.cabecalho === 'funcional') ? ', a pergunta para todos (C1 33 F1)' : ''}, a sessão (10 81 e 10 89) e identificações da norma. Nenhum respondeu. INFERÊNCIA: não é o endereço nem a pressa do 1º pedido; sobram o tempo entre os bytes que este adaptador manda (não dá para mudar no ELM327) e algum passo que o scanner da oficina faz e este leitor não. Próximo passo: cabo KKL (USB) com o kw1281test num computador, que controla esses tempos, ou escutar o scanner da oficina com um cabo Y.`);
    }
  } else if (km?.identificacao && k && !k.identificacao) {
    p.push('A linha K funciona neste carro e com este adaptador (o motor respondeu no endereço 01), mas o câmbio não atendeu nela, nem a 9600: o diagnóstico do câmbio deve ser pela rede CAN (TP2.0). INFERÊNCIA.');
  } else if (km && !km.identificacao && k && !k.identificacao && !k.palavras) {
    p.push('Nem o motor (01) nem o câmbio (02) responderam na linha K: ou este carro não usa a linha K no diagnóstico, ou o adaptador ignora o endereço pedido (ATIIA, que não dá para testar sozinho). Um cabo KKL ou outro adaptador separa as duas coisas.');
  } else if (!km && k && !k.identificacao && /BUS INIT|iniciar a linha K/i.test(k.erro ?? '')) {
    p.push('A linha K não iniciou no endereço 02: ou o câmbio não usa a linha K, ou o adaptador (clone) não faz bem o início lento. Um cabo KKL tira a dúvida.');
  }

  if (r.protocolo?.ok && !cambioRespondeu(r) && !soInicioK(r)) {
    const pulados = (r.passos ?? []).filter((x) => x.estado === 'pulado' && /finge/.test(x.detalhe)).length;
    p.push(
      pulados
        ? `O câmbio não respondeu nos caminhos que este adaptador consegue testar; ${pulados} caminho(s) ficaram de fora porque o adaptador finge comandos. Próximo degrau: adaptador que cumpra os comandos, interface com suporte VW (VCDS ou OBDeleven) ou scanner de oficina com I-Motion.`
        : 'O câmbio não respondeu a nenhum pedido de diagnóstico testado (OBD, UDS, TP2.0 e linha K). Próximo degrau: interface com suporte VW (VCDS ou OBDeleven) ou scanner de oficina com I-Motion.',
    );
  }
  if (r.tp20?.abriu && !r.tp20.identificacao && !r.tp20.blocos.length) {
    p.push('O canal TP2.0 abriu, mas os dados não vieram: limite conhecido do ELM327 (confirmação lenta). O log mostra até onde chegou.');
  }
  if (r.tp20?.repetidos) p.push(`O câmbio repetiu ${r.tp20.repetidos} pacote(s): confirmação (ACK) atrasada pelo Bluetooth. Conferir se a leitura veio completa.`);
  if (mem && !mem.length) {
    p.push('O câmbio respondeu e não tem falha guardada. Defeito hidráulico ou mecânico pode não gerar código (a Napro cita a válvula EV0).');
  }
  return p;
}

const simNao = (b) => (b ? 'SIM' : 'não');

function linhasCambioRede(c) {
  const out = [];
  const g1 = c?.getriebe1;
  const g2 = c?.getriebe2;
  if (g1) {
    out.push(`- 0x440 (Getriebe_1): ${g1.bruto}`);
    out.push(`  · alavanca ${g1.alavanca} · marcha ${g1.marcha} · emergência: ${g1.emergencia} (código ${g1.emergenciaCodigo})`);
    out.push(`  · falha guardada: ${simNao(g1.falhaGuardada)} · pede luz de falha: ${simNao(g1.pedeLuzOBD)} · trocando marcha: ${simNao(g1.trocando)}`);
  } else out.push('- 0x440 (Getriebe_1): AUSENTE');
  if (g2) {
    out.push(`- 0x540 (Getriebe_2): ${g2.bruto}`);
    out.push(`  · luz da embreagem: ${simNao(g2.luzEmbreagem)} · pede adaptação do arrasto: ${simNao(g2.pedeAdaptacaoCreep)} · marcha lenta pedida: ${g2.marchaLentaAlvo} rpm · marcha no painel: código ${g2.marchaNoPainel}`);
  } else out.push('- 0x540 (Getriebe_2): AUSENTE');
  return out;
}

const resumoEstado = (e) => {
  const g1 = e.getriebe1;
  const g2 = e.getriebe2;
  return [
    g1 ? `alavanca ${g1.alavanca}` : 'alavanca AUSENTE',
    g1 ? `marcha ${g1.marcha}` : null,
    g1 ? `emergência: ${g1.emergencia}` : null,
    g1 ? `falha guardada: ${simNao(g1.falhaGuardada)}` : null,
    g2 ? `luz da embreagem: ${simNao(g2.luzEmbreagem)}` : null,
  ].filter(Boolean).join(' · ');
};

function linhaFalha(codigo, extra = '') {
  const d = descrever(codigo);
  return `${codigo}${extra} — ${d.texto} [${d.fonte}]`;
}

function campoBloco(c) {
  if ('valor' in c) return `${num(c.valor)}${c.un ? ` ${c.un}` : ''}`;
  if ('texto' in c) return c.texto;
  return `tipo ${hex2(c.tipo)} (a=${c.a} b=${c.b}, sem fórmula confirmada)`;
}

export function textoRelatorio(r, log = []) {
  const L = [];
  const t = (s = '') => L.push(s);
  t(`RELATÓRIO DO LEITOR I-MOTION (v${r.versao ?? 2}, só leitura)`);
  t(`Data: ${new Date(r.quando).toLocaleString('pt-BR')}`);
  t(`Origem: ${r.demo ? 'DEMONSTRAÇÃO (dados inventados)' : 'carro real'}`);
  t('Tudo abaixo é FATO lido do carro, exceto PISTAS (INFERÊNCIA) e as descrições (fonte entre colchetes).');
  if (r.veredito) {
    t();
    t(`VEREDITO DO TESTE DO ADAPTADOR: ${r.veredito.titulo.toUpperCase()} · ${r.veredito.texto}`);
    if (r.soAdaptador) t('(só o teste do adaptador: o carro não foi lido; para isso, "Ler tudo")');
  }
  t();
  t('PASSOS');
  for (const p of r.passos) t(`- ${SIMB[p.estado] ?? '?'} ${p.nome}${p.detalhe ? `: ${p.detalhe}` : ''}`);
  if (r.erro) t(`- erro: ${r.erro}`);
  t();
  t('ADAPTADOR');
  const a = r.adaptador;
  t(a ? `- ${a.versao ?? 'versão AUSENTE'} · ${a.descricao ?? '—'} · tensão ${a.tensaoTxt ?? 'AUSENTE'}` : '- AUSENTE');
  if (a && 'chip' in a) {
    t(`- chip: ${a.chip ? [a.chip.firmware, a.chip.hardware].filter(Boolean).join(' · ') : 'não respondeu aos comandos ST (normal no ELM327 original e nos clones)'}`);
  }
  t();
  t('LIGAÇÃO COM O CARRO');
  const pr = r.protocolo;
  t(pr?.ok ? `- protocolo ${pr.numero} = ${pr.nome}${pr.automatico ? ' (achado sozinho)' : ''}` : `- não ligou: ${pr?.motivo ?? 'AUSENTE'}`);
  if (r.testeAdaptador) {
    const ta = r.testeAdaptador;
    t();
    t('TESTE DO ADAPTADOR (cada comando conferido com o motor 7E8 como referência)');
    t(`- resultado: ${ta.tipo === 'clone' ? 'CLONE' : ta.tipo === 'cumpre' ? 'cumpre' : 'em parte'} · ${ta.texto}`);
    for (const x of ta.testes) {
      const marca = x.cumpre === true ? '✓' : x.cumpre === false ? '✗' : '?';
      t(`- ${marca} ${x.comando} (${x.nome.toLowerCase()}): ${x.detalhe}${x.cumpre === true ? '' : ` · resposta: ${x.resposta}`}`);
    }
  }
  if (r.obd) {
    t();
    t('MÓDULOS QUE RESPONDERAM (OBD padrão)');
    for (const m of Object.values(r.obd.modulos)) {
      const st = m.status ? ` · luz de falha ${m.status.luzAcesa ? 'ACESA' : 'apagada'}, ${m.status.falhas} falha(s) de emissão` : '';
      t(`- ${m.id} (${m.papel})${m.nome ? ` · nome: ${m.nome}` : ''}${st}`);
    }
    t(`- chassi (VIN): ${r.obd.vin ?? 'AUSENTE'} · calibração: ${r.obd.calibracao ?? 'AUSENTE'}`);
    t();
    t('FALHAS (OBD padrão)');
    const cortouFalhas = (r.obd.cortadas ?? []).some((c) => c.falhas);
    if (!r.obd.falhas.length) t(cortouFalhas ? '- nenhuma lida inteira: a resposta veio cortada (ver AUSENTE)' : '- nenhuma');
    else if (cortouFalhas) t('- ATENÇÃO: outra resposta de falhas veio cortada (ver AUSENTE)');
    for (const f of r.obd.falhas) t(`- ${f.id} ${f.tipo}: ${linhaFalha(f.codigo)}`);
    t();
    t('VALORES NA HORA DA LEITURA');
    if (!r.obd.instantaneo.length) t('- AUSENTE');
    for (const v of r.obd.instantaneo) t(`- ${v.id} ${v.nome}: ${num(v.valor)} ${v.un}`);
  }
  if (r.escuta) {
    const e = r.escuta;
    t();
    const modo = {
      ma: 'ATMA (o adaptador só ouviu, não enviou nada)',
      carona: 'de carona: pedido OBD padrão 01 00 com o filtro em 0x440 e 0x540 (o adaptador finge o ATMA)',
      nenhum: 'não deu: o adaptador não sabe escutar',
    }[e.modo ?? 'ma'];
    t('ESCUTA DA REDE');
    t(`- modo: ${modo}`);
    if (e.naoEscuta && e.modo === 'ma') t(`- o adaptador respondeu "OK" ao ATMA em ${e.fingida} de 8 faixas: a escuta não aconteceu`);
    t(`- ${e.quadros} quadro(s), ${e.ids.length} ID(s)${e.bufferCheio ? ' · a memória do adaptador lotou em alguma faixa: a lista é uma amostra' : ''}`);
    for (const x of e.ids) t(`- ${x.id}${x.cambio ? ` (${x.cambio}, câmbio)` : ''}: ${x.n}x · último ${x.ultimo}${x.mudou ? ' · variou' : ''}`);
    t('Mensagens do câmbio (posições da tabela pública VW PQ: INFERÊNCIA até conferir no carro)');
    for (const l of linhasCambioRede(e.cambio)) t(l);
  }
  if (r.uds) {
    const u = r.uds;
    t();
    t('CÂMBIO: SONDA UDS (7E1 → 7E9)');
    t(`- ${u.fala ? 'fala UDS' : u.respondeu ? 'respondeu, mas não fala UDS' : 'sem resposta'}`);
    for (const i of u.itens) t(`- ${i.did} ${i.nome}: ${i.valor}`);
    for (const f of u.falhas ?? []) t(`- falha ${linhaFalha(f.codigo.slice(0, 5), ` (${f.codigo}, status ${f.status})`)}`);
    for (const x of u.recusas) t(`- ${x.pedido} → ${x.resposta}${x.recusa ? ` (${x.recusa.texto})` : ''}`);
  }
  if (r.tp20) {
    const c = r.tp20;
    t();
    t('CÂMBIO: SONDA VW TP2.0 (endereço 02)');
    t(c.abriu ? `- canal aberto: leitor → ${c.canal.tx}, câmbio → ${c.canal.rx}` : `- não abriu: ${c.erro ?? 'AUSENTE'}`);
    if (c.abriu) {
      t(`- sessão: ${c.sessao}`);
      t(`- identificação: ${c.identificacao?.texto ?? 'AUSENTE'}`);
      if (c.falhas) {
        t(`- falhas: ${c.falhas.quantidade}`);
        if (c.falhas.lista.some((f) => f.estado)) t(`  (${LEGENDA_ESTADO})`);
        for (const f of c.falhas.lista) {
          const vag = f.vag ? ` · VAG ${f.vag}${f.vagP ? ` → ${f.vagP}` : ''} (a conferir)` : '';
          t(`  - ${linhaFalha(f.sae, ` (bytes ${f.bytes}, status ${f.status}${f.estado ? `: ${f.estado}` : ''}${vag})`)}`);
        }
      } else t('- falhas: AUSENTE');
      for (const b of c.blocos) t(`- bloco ${String(b.bloco).padStart(3, '0')}: ${b.campos.map(campoBloco).join(' · ')}`);
      for (const x of c.recusas) t(`- ${x.pedido} → ${x.resposta}${x.recusa ? ` (${x.recusa.texto})` : ''}`);
      if (c.erro) t(`- parou em: ${c.erro}`);
    }
  }
  if (r.motorVW) {
    const m = r.motorVW;
    t();
    t('MOTOR: PROTOCOLOS VW (só identificação, para saber o caminho do diagnóstico)');
    const u = m.uds;
    t(`- UDS (7E0 → 7E8): ${u?.fala ? `fala · ${u.valor}` : `não fala (${u?.resposta ?? 'AUSENTE'}${u?.recusa ? `: ${u.recusa.texto}` : ''})`}`);
    const c = m.tp20;
    t(`- TP2.0 (endereço 01): ${c?.abriu ? `abriu${c.identificacao ? ` · ${c.identificacao.texto}` : ' · identificação AUSENTE'}` : `não abriu (${c?.erro ?? 'AUSENTE'})`}`);
  }
  if (r.linhaKMotor) {
    const m = r.linhaKMotor;
    t();
    t('MOTOR: LINHA K (endereço 01, 10400; só identificação, como prova de que a linha K funciona)');
    t(`- ${m.identificacao ? `respondeu: ${m.identificacao}` : `não respondeu: ${m.erro ?? 'AUSENTE'}`} · palavras-chave: ${m.palavras ?? 'AUSENTE'} (ATKW: ${m.kwBruto ?? 'AUSENTE'})`);
  }
  if (r.linhaK) {
    const k = r.linhaK;
    t();
    t('CÂMBIO: LINHA K (início lento no endereço 02, KWP2000)');
    for (const x of k.tentativas ?? []) {
      t(`- a ${x.baud}${x.busca ? ' (busca da v6)' : ''}: ${x.identificacao ? 'respondeu' : `não respondeu (${x.erro ?? 'sem resposta'})`} · palavras-chave: ${x.palavras ?? 'AUSENTE'}${x.protocolo ? ` (${x.protocolo})` : ''} (ATKW: ${x.kwBruto ?? 'AUSENTE'})`);
    }
    t(`- início: ${k.iniciou ? 'sim' : 'não'} · palavras-chave: ${k.palavras ?? 'AUSENTE'}${k.protocolo ? ` (${k.protocolo})` : ''}`);
    for (const x of k.sondas ?? []) t(`- sonda ${x.pedido} com ${x.cabecalho} no cabeçalho → ${x.resposta}`);
    if (k.sondas?.length) t(`- endereço que respondeu: ${k.cabecalho ? `${k.cabecalho}${k.cabecalho !== k.alvo ? ` (acorda em ${k.alvo})` : ''}` : 'nenhum'}`);
    if (k.conferencia) t(`- conferência do início (ATKW1): ${{ completo: 'completo', incompleto: 'o fim do início não veio', 'sem resposta': 'sem resposta' }[k.conferencia.resultado]} (${String(k.conferencia.bruto).replace(/\n/g, ' | ').slice(0, 120)})`);
    const b = k.busca;
    if (b) {
      const extra = b.semSI ? ' (adaptador sem ATSI: pausa depois do 1º pedido)' : b.siFalhou ? ` (ATSI: ${String(b.siFalhou).replace(/\n/g, ' | ').slice(0, 60)}; início pelo 1º pedido)` : '';
      const fim = b.achou ? `respondeu na rodada ${b.achou.rodada}: ${cabecalhoTxt(b.achou.cab)}, pedido ${espacar(b.achou.pedido)}` : 'nenhuma resposta';
      t(`- busca da v6: ${b.rodadas} rodada(s), pausa de ${b.pausa} ms depois do início${extra} → ${fim}`);
      for (const x of b.sondas) t(`  - rodada ${x.rodada}: ${x.pedido} com ${cabecalhoTxt(x.cabecalho)} → ${x.resposta}`);
    }
    if (k.outraId) t(`- identificação pela ${k.outraId.pedido}: ${k.outraId.texto || 'AUSENTE'} (${k.outraId.bruto})`);
    t(`- identificação: ${k.identificacao ?? 'AUSENTE'}`);
    if (k.cabecalho) t(`- sessão: ${k.sessao ?? 'AUSENTE'}`);
    if (k.falhas) {
      t(`- falhas: ${k.falhas.quantidade}${k.falhas.pedido && k.falhas.pedido !== '18 02 FF 00' ? ` (lidas pelo pedido ${k.falhas.pedido})` : ''}`);
      if (k.falhas.lista.some((f) => f.estado)) t(`  (${LEGENDA_ESTADO})`);
      for (const f of k.falhas.lista) {
        const vag = f.vag ? ` · VAG ${f.vag}${f.vagP ? ` → ${f.vagP}` : ''} (a conferir)` : '';
        t(`  - ${linhaFalha(f.sae, ` (bytes ${f.bytes}, status ${f.status}${f.estado ? `: ${f.estado}` : ''}${vag})`)}`);
      }
    } else if (k.identificacao) t('- falhas: AUSENTE');
    for (const b of k.blocos) t(`- bloco ${String(b.bloco).padStart(3, '0')}: ${b.campos.map(campoBloco).join(' · ')}`);
    for (const x of k.recusas ?? []) t(`- ${x.pedido} → ${x.resposta}${x.recusa ? ` (${x.recusa.texto})` : ''}`);
    if (k.erro) t(`- parou em: ${k.erro}`);
    if (!k.identificacao && k.bruto) t(`- resposta bruta: ${String(k.bruto).replace(/\n/g, ' | ').slice(0, 300)}`);
  }
  const vivo = r.cambioAoVivo;
  if (vivo?.mudancas?.length) {
    t();
    t('CÂMBIO AO VIVO PELA REDE (cada mudança, em segundos desde o início)');
    for (const m of vivo.mudancas) t(`- ${num(m.s)} s: ${m.marca ? `MARCA: ${m.marca}` : resumoEstado(m.estado)}`);
    if (!vivo.mudancas.some((m) => m.estado)) t('- nenhuma mensagem do câmbio ouvida');
  } else if (vivo) {
    t();
    t('CÂMBIO AO VIVO PELA REDE');
    t('- nenhuma mensagem do câmbio ouvida');
  }
  const vb = r.cambioAoVivoBlocos;
  if (vb) {
    t();
    t(`CÂMBIO AO VIVO PELO DIAGNÓSTICO (${vb.fonte === 'tp20' ? 'TP2.0' : 'linha K'}; blocos ${vb.blocos.map((n) => String(n).padStart(3, '0')).join(', ')}; ${vb.leituras} leitura(s); cada mudança, em segundos desde o início)`);
    // v7.1: as falhas e a tensão relidas durante o ao vivo
    if (vb.pedidoFalhas) {
      t(`- falhas relidas a cada 5 s pelo pedido ${vb.pedidoFalhas.match(/../g).join(' ')}: ${vb.leiturasFalhas?.length ?? 0} leitura(s); cada mudança de falha ou de estado aparece como FALHAS`);
    } else if (vb.leiturasFalhas) t('- falhas: não relidas (o "Ler tudo" não conseguiu ler a memória de falhas)');
    // v7.2: o resumo do que mudou nas falhas (o detalhe continua nas linhas FALHAS)
    if ((vb.leiturasFalhas ?? []).filter((l) => l.bruto).length >= 2) {
      const mf = mudancasDeFalhas(vb.leiturasFalhas, vb.mudancas);
      if (!mf.length) t('- nenhuma falha mudou de estado durante o ao vivo');
      for (const x of mf) {
        const marca = x.marcas.length ? ` (marca aos ${x.marcas.map(num).join(' e ')} s)` : '';
        t(`- falha que mudou: ${x.sae}, ${textoMudancaFalha(x)}, entre ${num(x.entre[0])} s e ${num(x.entre[1])} s${marca}`);
      }
    }
    if (vb.tensoes?.length) {
      const vs = vb.tensoes.map((x) => x.v);
      t(`- tensão na tomada (ATRV, a cada 5 s): de ${num(Math.min(...vs))} V a ${num(Math.max(...vs))} V em ${vs.length} leitura(s)`);
    }
    if (!vb.mudancas.length) t('- nenhuma leitura de bloco');
    for (const l of linhasAoVivo(vb.mudancas)) t(`- ${num(l.s)} s: ${l.oque === 'MARCA' ? `MARCA: ${l.texto}` : `${l.oque}: ${l.texto}`}`);
    if (vb.erro) t(`- parou: ${vb.erro}`);
  }
  t();
  t('PISTAS (INFERÊNCIA: conferir antes de agir)');
  const ps = pistas(r);
  if (!ps.length) t('- nenhuma');
  for (const p of ps) t(`- ${p}`);
  t();
  t('AUSENTE');
  const aus = r.obd?.ausentes ?? [];
  if (!aus.length) t('- nada além do marcado acima');
  for (const x of aus) t(`- ${x}`);
  t();
  t('LOG BRUTO (> enviado, < recebido, ! sem resposta, x bloqueado)');
  for (const e of log) t(`${(e.ms / 1000).toFixed(2)} ${e.dir} ${String(e.texto).replace(/\n/g, ' | ')}`);
  return L.join('\n');
}
