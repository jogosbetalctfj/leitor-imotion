// Relatório em texto para colar na conversa com o Claude, e as pistas (INFERÊNCIA).
import { descrever, familia } from './codigos.js';

const SIMB = { ok: '✓', nada: '–', pulado: '–', falhou: '✗', rodando: '…', espera: '○' };
const num = (x) => (typeof x === 'number' ? x.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : String(x));
const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');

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
  ];
}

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
  const cambioOBD = Boolean(r.obd?.modulos?.['7E9'] || r.obd?.modulos?.['18']);
  if (r.protocolo?.ok && !cambioOBD && !r.uds?.respondeu && !r.tp20?.abriu) {
    p.push('O câmbio não respondeu por nenhum caminho testado. Próximo degrau: interface com suporte VW (VCDS ou OBDeleven) ou scanner de oficina com I-Motion.');
  }
  if (r.tp20?.abriu && !r.tp20.identificacao && !r.tp20.blocos.length) {
    p.push('O canal TP2.0 abriu, mas os dados não vieram: limite conhecido do ELM327 (confirmação lenta). O log mostra até onde chegou.');
  }
  if (r.tp20?.repetidos) p.push(`O câmbio repetiu ${r.tp20.repetidos} pacote(s): confirmação (ACK) atrasada pelo Bluetooth. Conferir se a leitura veio completa.`);
  if (r.protocolo?.ok && !codigos.length) {
    p.push('Nenhuma falha guardada nos caminhos lidos. Defeito hidráulico ou mecânico pode não gerar código (a Napro cita a válvula EV0).');
  }
  return p;
}

function linhaFalha(codigo, extra = '') {
  const d = descrever(codigo);
  return `${codigo}${extra} — ${d.texto} [${d.fonte}]`;
}

function campoBloco(c) {
  return 'valor' in c ? `${num(c.valor)} ${c.un}` : `tipo ${hex2(c.tipo)} (a=${c.a} b=${c.b}, sem fórmula confirmada)`;
}

export function textoRelatorio(r, log = []) {
  const L = [];
  const t = (s = '') => L.push(s);
  t('RELATÓRIO DO LEITOR I-MOTION (v1, só leitura)');
  t(`Data: ${new Date(r.quando).toLocaleString('pt-BR')}`);
  t(`Origem: ${r.demo ? 'DEMONSTRAÇÃO (dados inventados)' : 'carro real'}`);
  t('Tudo abaixo é FATO lido do carro, exceto PISTAS (INFERÊNCIA) e as descrições (fonte entre colchetes).');
  t();
  t('PASSOS');
  for (const p of r.passos) t(`- ${SIMB[p.estado] ?? '?'} ${p.nome}${p.detalhe ? `: ${p.detalhe}` : ''}`);
  if (r.erro) t(`- erro: ${r.erro}`);
  t();
  t('ADAPTADOR');
  const a = r.adaptador;
  t(a ? `- ${a.versao ?? 'versão AUSENTE'} · ${a.descricao ?? '—'} · tensão ${a.tensaoTxt ?? 'AUSENTE'}` : '- AUSENTE');
  t();
  t('LIGAÇÃO COM O CARRO');
  const pr = r.protocolo;
  t(pr?.ok ? `- protocolo ${pr.numero} = ${pr.nome}${pr.automatico ? ' (achado sozinho)' : ''}` : `- não ligou: ${pr?.motivo ?? 'AUSENTE'}`);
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
    if (!r.obd.falhas.length) t('- nenhuma');
    for (const f of r.obd.falhas) t(`- ${f.id} ${f.tipo}: ${linhaFalha(f.codigo)}`);
    t();
    t('VALORES NA HORA DA LEITURA');
    if (!r.obd.instantaneo.length) t('- AUSENTE');
    for (const v of r.obd.instantaneo) t(`- ${v.id} ${v.nome}: ${num(v.valor)} ${v.un}`);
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
        for (const f of c.falhas.lista) {
          const vag = f.vag ? ` · VAG ${f.vag}${f.vagP ? ` → ${f.vagP}` : ''} (a conferir)` : '';
          t(`  - ${linhaFalha(f.sae, ` (bytes ${f.bytes}, status ${f.status}${vag})`)}`);
        }
      } else t('- falhas: AUSENTE');
      for (const b of c.blocos) t(`- bloco ${String(b.bloco).padStart(3, '0')}: ${b.campos.map(campoBloco).join(' · ')}`);
      for (const x of c.recusas) t(`- ${x.pedido} → ${x.resposta}${x.recusa ? ` (${x.recusa.texto})` : ''}`);
      if (c.erro) t(`- parou em: ${c.erro}`);
    }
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
