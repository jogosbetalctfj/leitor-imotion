// Os textos para o WhatsApp: o completo, para a oficina, e o simples, para o dono do carro.
// O completo leva o que o carro respondeu, o que a pessoa informou, o que ficou AUSENTE e, separada e com esse nome, a pista da página.
// Nenhum leva chassi, placa, nome nem o apelido do carro (o apelido fica no celular da oficina).
import { diagnosticar, PERGUNTAS } from './diagnostico.js';
import { nomeDaFalha } from './falhas.js';
import { dataHora, emFrase, minuscula, num, numero, plural, valor } from './formato.js';
import { VERSAO } from './leitura-oficina.js';
import { falhaDoCambio } from './saber/cambio.js';
import { falhaDoModulo, nomeDoModulo, TIPO_DO_DEFEITO } from './saber/modulos.js';
import { ehDiesel } from './sensores.js';

export const COMBUSTIVEIS = ['Gasolina', 'Etanol', 'Misturado', 'GNV', 'Diesel', 'Não sei'];
export const QUEIXA_DE_CAMBIO = 'Câmbio ou embreagem';
export const QUEIXAS = ['Luz acesa', 'Falhando', 'Sem força', 'Gastando muito', 'Não pega', 'Esquentando', QUEIXA_DE_CAMBIO, 'Revisão', 'Outra coisa'];
export const ANOS = ['Até 2008', '2009 ou 2010', '2011 em diante', 'Não sei'];
export const grupoDoAno = (ano) => (!ano ? null : ano <= 2008 ? ANOS[0] : ano <= 2010 ? ANOS[1] : ANOS[2]);

// "Volkswagen, ano-modelo 2015 · modelo provável: Voyage", só com o que a central informou. Vazio se ela não informou nada.
export function carroPelaCentral({ carro }) {
  const { marca, ano, modelo } = carro ?? {};
  const quem = marca ? (ano ? `${marca}, ano-modelo ${ano}` : marca) : ano ? `Ano-modelo ${ano}` : '';
  return modelo ? `${quem} · modelo provável: ${modelo}` : quem;
}
// "Volkswagen Voyage 2015", para título e lista. O que está entre parênteses ("Strada (2020 em diante)") fica de fora.
export function nomeDoCarro({ carro }, comAno = true) {
  const { marca, ano, modelo } = carro ?? {};
  if (!marca && !modelo) return ano ? `Ano-modelo ${ano}` : '';
  return [marca, modelo?.replace(/\s*\(.*?\)/g, ''), comAno && ano].filter(Boolean).join(' ');
}

// Tudo o que foi medido na hora. A tensão abre a lista: é medida pelo adaptador (por isso não tem PID) e existe mesmo sem nenhum sensor.
// O nome diz em que condição ela foi medida: com a chave ligada a bateria já gasta, e o valor não se compara com o de repouso.
export function medidas(r) {
  const v = r.adaptador?.tensao;
  const nome = r.motorLigado === null ? 'tensão da bateria' : `tensão com ${r.motorLigado ? 'o motor ligado' : 'a chave ligada'}`;
  return [...(v == null ? [] : [{ nome, un: 'V', casas: 1, valor: v }]), ...r.sensores, ...r.sondas];
}

// Frio: a central diz que está ("aberta, motor ainda frio") ou o motor roda com a água abaixo de 71 °C,
// o "motor aquecido" da norma do OBD-II (160 °F, CARB, 13 CCR 1968.2). No morno a sonda já corrige, mas a mistura ainda não se julga.
export function notaDoMotorFrio(r) {
  const agua = r.sensores.find((s) => s.pid === 0x05)?.valor;
  const frio = r.malha?.includes('ainda frio') || (r.motorLigado && agua < 71);
  return frio ? 'Com o motor frio, o ajuste de combustível e as sondas ainda não servem para julgar a mistura.' : '';
}

// Quando a página esperou o motor esquentar antes de ler (ver esquentar.js).
export function aquecimento({ espera }) {
  if (espera?.de == null) return '';
  const tempo = espera.min < 1 ? 'menos de 1 min' : `${espera.min} min`;
  return `a água foi de ${espera.de}°C a ${espera.ate}°C em ${tempo}${espera.motivo === 'parou de subir' ? ' e parou de subir' : ''}`;
}

// Carro a gás também roda no álcool ou na gasolina: ter o kit não diz em qual estava. Sem a resposta, o texto não escolhe.
function combustivelNaHora({ combustivel, noGas }) {
  if (!combustivel) return null;
  if (combustivel !== 'GNV') return combustivel.toLowerCase();
  if (noGas == null) return 'não confirmado (o carro tem kit de gás)';
  return noGas ? 'GNV' : 'álcool ou gasolina (o carro tem kit de gás)';
}

// O navegador se apresenta com uma lista: a marca, o motor (Chromium) e uma marca falsa, posta de propósito ("Not A;Brand").
export function navegador(marcas = []) {
  const m = marcas.find(({ brand }) => !/^chromium$|not.a.brand/i.test(brand)) ?? marcas.find(({ brand }) => brand === 'Chromium');
  return m ? `${m.brand} ${m.version}` : null;
}

// O módulo do câmbio às vezes responde ao OBD padrão, mas só com o básico (7E9 no CAN, 18 na linha K).
const CAMBIO = /^(7E9|18|18DAF118)$/;
const cambioRespondeu = (r) => r.modulos.some((id) => CAMBIO.test(id));
const cambioLido = (r) => r.cambio?.estado === 'lido'; // o I-Motion, lido no módulo dele

// O câmbio, o ABS, o airbag e o painel que não deram a lista de falhas nesta leitura, e o porquê.
const deuALista = (r, nome) => Boolean(r.outros?.modulos.some((m) => m.nome === nome && m.falhas));
export const foraDoAlcance = (r) => [
  ...(cambioLido(r) || deuALista(r, 'câmbio') ? [] : [cambioRespondeu(r) ? 'detalhes do câmbio' : 'câmbio']),
  ...['ABS', 'airbag', 'painel'].filter((nome) => !deuALista(r, nome)),
];
const PAROU = { pessoa: 'você parou a busca antes do fim', tempo: 'a busca parou aos 45 segundos', andando: 'só procuro com o carro parado', rede: 'a rede deste carro só me deixa falar com o motor' };
export function porqueNaoLeu({ outros }) {
  if (outros === undefined) return 'a versão que fez esta leitura ainda não procurava'; // leitura guardada antes do ensaio 6
  const { estado, motivo } = outros;
  if (estado === 'lido') return 'procurei, e a lista de falhas não veio';
  if (estado === 'caiu') return 'a ligação caiu durante a busca';
  if (estado === 'adaptador') return 'este adaptador não consegue chamar os outros módulos';
  return PAROU[motivo];
}
const porquePoupei = ({ carro }) => `não perguntei de propósito: ${Number.isInteger(carro?.ano) ? '' : 'o ano do carro ficou AUSENTE, e '}em Volkswagen antigo só a pergunta já pode deixar a luz do airbag acesa para sempre. Quem lê esse é o scanner da marca`;
// "ABS e painel (procurei, e a lista de falhas não veio)". O câmbio I-Motion que não respondeu já tem a frase dele em ausentes().
export function naoLidos(r) {
  const poupados = r.outros?.poupados ?? []; // leitura guardada antes desta regra não tem
  const fora = foraDoAlcance(r).filter((x) => !r.cambio || !x.includes('câmbio'));
  const calados = fora.filter((x) => !poupados.includes(x));
  return [calados.length && `${emFrase(calados)} (${porqueNaoLeu(r)})`, poupados.length > 0 && `${emFrase(poupados)} (${porquePoupei(r)})`].filter(Boolean).join('; ');
}

// O câmbio que não entrou na leitura. Diz o que foi tentado e por onde seguir. null: não há o que dizer.
// leitor: mostrar o caminho até o leitor do I-Motion deste site. repetir: esta página pode tentar de novo. \u2011 é o hífen que não quebra a linha.
const DO_LEITOR = 'este site tem um leitor do câmbio. Comece nele por "Só testar o adaptador": nem todo adaptador lê o câmbio.';
export function avisoDoCambio({ queixas, leitura: r }) {
  const queixa = queixas.includes(QUEIXA_DE_CAMBIO);
  const marca = r.carro?.marca;
  if (cambioLido(r)) {
    if (!queixa) return null;
    return { titulo: 'O câmbio já foi lido junto', ...(r.cambio.sistema ? { texto: 'Quer ver ele trabalhando, engatando a marcha? O leitor do câmbio mostra ao vivo.', leitor: true } : { texto: 'As falhas guardadas nele estão nos alertas.', leitor: false }) };
  }
  if (r.cambio) { // Volkswagen que pode ter I-Motion: a página procurou
    const porque = {
      calado: 'O módulo do câmbio acordou, mas não respondeu. Leia de novo com a ignição ligada.',
      caiu: 'A ligação caiu na hora de ler o câmbio. O que veio do motor vale.',
      'sem adaptador': 'O adaptador não respondeu desta vez. Veja se ele está na tomada, com a ignição ligada.',
    }[r.cambio.estado] ?? (cambioRespondeu(r)
      ? 'O módulo do câmbio respondeu só o básico. O resto fica guardado nele, e pode pedir um scanner próprio.'
      : 'Procurei o câmbio I\u2011Motion e ninguém respondeu. Se este carro é manual, está certo. Se é I\u2011Motion, o adaptador pode não falar com ele.');
    return { titulo: 'O câmbio não foi lido', texto: porque, leitor: queixa, repetir: true };
  }
  if (!queixa) return null;
  if (deuALista(r, 'câmbio')) return { titulo: 'O câmbio já foi lido junto', texto: 'O que ele guarda está no levantamento. Falha de agora está também nos alertas.', leitor: false };
  const leitor = !marca || marca === 'Volkswagen';
  const [titulo, porque] = cambioRespondeu(r)
    ? ['Do câmbio, esta leitura só traz o básico', 'Os detalhes ficam no módulo dele.']
    : ['O defeito do câmbio não aparece nesta leitura', r.outros?.estado === 'lido' ? 'Procurei o módulo dele, e ninguém respondeu.' : 'Ela não chegou ao módulo dele.'];
  const saida = leitor
    ? `Para Volkswagen I\u2011Motion, ${DO_LEITOR}`
    : marca === 'Fiat'
      ? 'Câmbio Dualogic ou GSR pede um scanner que leia o módulo dele. Antes, confira a bateria e o nível do óleo do robô.'
      : 'Câmbio automático ou automatizado pede um scanner que leia o módulo dele.';
  return { titulo, texto: `${porque} ${saida}`, leitor };
}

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
  if (r.cambio && !cambioLido(r)) lista.push(`câmbio I\u2011Motion (procurei: ${{ calado: 'acordou e não respondeu', caiu: 'a ligação caiu', 'sem adaptador': 'o adaptador não respondeu' }[r.cambio.estado] ?? 'ninguém respondeu'})`);
  else if (r.cambio?.falhas === null) lista.push('falhas do câmbio (o módulo respondeu, mas não deu a lista)');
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

const emLinha = (sensores) => sensores.map((s) => `${s.nome} ${valor(s)}`).join(' · ');
export const SIMULADO = '*CARRO SIMULADO, dados inventados*';

// ['pressão do óleo do robô 52 bar', …] e as falhas do módulo do câmbio, uma por linha.
export const nomeNoCambio = (codigo, sistema = 'imotion') => falhaDoCambio(codigo, sistema)?.viu ?? nomeDaFalha(codigo).texto;
function linhasDoCambio(r) {
  if (!cambioLido(r)) return [];
  const falhas = r.cambio.falhas?.filter((f) => f.situacao !== 'sem falha');
  return [
    '',
    `*Câmbio${r.cambio.sistema ? ' I\u2011Motion' : ''}:* ${falhas === undefined ? 'falhas AUSENTE' : falhas.length ? plural(falhas.length, 'falha', 'falhas') : 'nenhuma falha'}`,
    ...(falhas ?? []).map((f) => `• ${f.codigo} (${f.situacao ?? 'estado AUSENTE'}): ${nomeNoCambio(f.codigo)}`),
    ...(r.cambio.valores.length ? [emLinha(r.cambio.valores)] : []),
    ...(r.cambio.identificacao ? [`módulo ${r.cambio.identificacao}`] : []),
  ];
}

// "presente agora, acendeu a luz dele, circuito aberto": o que o módulo diz da falha que guarda.
export const estadoNoModulo = (f) => [f.situacao ?? 'estado AUSENTE', f.acesa && 'acendeu a luz dele', TIPO_DO_DEFEITO[f.tipo]].filter(Boolean).join(', ');
function linhasDosModulos(r) {
  const { modulos = [] } = r.outros ?? {};
  if (!modulos.length) return [];
  const quem = (m) => (m.nome ? `${m.nome} (${m.endereco})` : nomeDoModulo(m));
  const vazios = modulos.filter((m) => m.falhas && !m.falhas.length);
  const calados = modulos.filter((m) => !m.falhas);
  return [
    '',
    `*Outros módulos que responderam (${modulos.length}):*`,
    ...modulos.flatMap((m) => (m.falhas ?? []).map((f) => `• ${quem(m)}: ${f.codigo}${f.tipo && f.tipo !== '00' ? `-${f.tipo}` : ''} (${estadoNoModulo(f)}): ${falhaDoModulo(f.codigo, r.carro?.marca).texto}`)),
    ...(vazios.length ? [`• nenhuma falha: ${vazios.map(quem).join(', ')}`] : []),
    ...(calados.length ? [`• sem a lista de falhas: ${calados.map((m) => `${quem(m)}${m.quantas ? `, diz ter ${m.quantas}` : ''}`).join(', ')}`] : []),
  ];
}

// O levantamento em uma linha: só o que está fora. O que está em ordem fica na tela. Os outros módulos têm bloco próprio.
function linhaDoLevantamento(todos) {
  const exames = todos.filter((e) => !e.modulo);
  const de = (tom) => exames.filter((e) => e.tom === tom).map((e) => `${minuscula(e.nome)} (${e.valor}, ${e.estado})`);
  const [vermelho, amarelo] = [de('defeito'), de('atencao')];
  const bons = exames.filter((e) => e.tom === 'bom').length;
  return `*Levantamento:* ${[vermelho.length && `em vermelho: ${vermelho.join('; ')}`, amarelo.length && `em amarelo: ${amarelo.join('; ')}`, `${plural(bons, 'área', 'áreas')} em ordem`].filter(Boolean).join('. ')}`;
}

// A pista fica separada dos fatos e com o nome dela: é conclusão da página, e o teste vem junto.
function linhasDaPista(d) {
  if (!d.problemas.length) return [];
  return ['', '*Pista da página, ainda sem conferir no carro:*', ...d.problemas.flatMap(({ causa: c, outras }) => [
    `• ${c.titulo} (${c.soSistema ? 'só o sistema; causa AUSENTE' : `pista ${c.forca}`}${c.explica.length ? `; explica ${emFrase(c.explica.map(comoSeChama))}` : ''})`,
    `  Teste: ${c.teste}`,
    ...(outras.length ? [`  Se não for: ${outras.map((o) => minuscula(o.titulo)).join('; ')}`] : []),
  ])];
}
const MEDIDA = { tensao: 'a tensão', agua: 'a temperatura do motor', ar: 'a temperatura do ar', mistura: 'a mistura', cambio: 'a pressão do câmbio' };
const comoSeChama = (id) => MEDIDA[id] ?? id;

const resposta = (v) => [v].flat().join(', ').toLowerCase();
const respondidas = (caso) => PERGUNTAS.filter((q) => [caso.respostas?.[q.id] ?? []].flat().length).map((q) => `${q.curto}: ${resposta(caso.respostas[q.id])}`);

const bruto = (log) => (log.length ? ['', '*Dados brutos, para conferência:*', ...linhasDoLog(log)] : []);

// caso: { n, ano, combustivel, noGas, queixas, respostas, apagou, mesmoCarro }; aparelho: "SM-A546E · Android 16 · Google Chrome 147" (opcional)
export function textoDaLeitura(r, caso, { log = [], aparelho = null, fuso, simulado = false } = {}) {
  const t = [...(simulado ? [SIMULADO] : []), `*Leitura ${numero(caso.n)}* · ${dataHora(r.quando, fuso)}`];
  const motor = r.motorLigado === null ? '' : ` · motor ${r.motorLigado ? 'ligado' : 'desligado'}`;
  const carro = [carroPelaCentral(r), caso.mesmoCarro && `o mesmo da leitura ${numero(caso.mesmoCarro)}`].filter(Boolean).join(' · ');
  if (carro) t.push(`*Carro:* ${carro}`);
  t.push(`*Luz da injeção:* ${r.luz === null ? 'AUSENTE' : r.luz ? 'acesa' : 'apagada'}${motor}`, '');

  if (r.falhas.length) {
    t.push(`*Falhas (${r.falhas.length}):*`);
    for (const f of r.falhas) {
      const m = outroModulo(r, f);
      t.push(`• ${f.codigo} (${emFrase(f.tipos)}${m ? `, módulo ${m}` : ''}): ${nomeDaFalha(f.codigo).texto}`);
    }
  } else t.push(`*Falhas:* ${r.listas.confirmada === 'lida' ? 'nenhuma guardada no motor' : 'AUSENTE'}`);
  t.push(...linhasDoCambio(r), ...linhasDosModulos(r));

  if (r.retrato.codigo) t.push('', `*Retrato do momento da ${r.retrato.codigo}:*`, emLinha(r.retrato.valores) || 'AUSENTE');
  const agora = medidas(r);
  if (agora.length) t.push('', '*Agora:*', emLinha(agora), ...[r.malha && `malha ${r.malha}`, notaDoMotorFrio(r)].filter(Boolean));
  if (aquecimento(r)) t.push(`*Antes de ler, esperei o motor esquentar:* ${aquecimento(r)}`);
  if (r.testes?.length) {
    const faltam = r.testes.filter((x) => !x.completo).map((x) => x.nome);
    t.push('', `*Testes internos do carro:* ${r.testes.length - faltam.length} de ${r.testes.length} completos${faltam.length ? `. Faltam: ${faltam.join(', ')}` : ''}`);
  }

  if (r.queima?.length) t.push(`*Queimas que falharam, na conta do carro:* ${r.queima.map((q) => `cilindro ${q.cilindro}: ${num(Math.max(q.media ?? 0, q.ultimo ?? 0))}`).join(' · ')}`);
  const d = diagnosticar(r, caso);
  if (d.exames.length) t.push('', linhaDoLevantamento(d.exames));

  const combustivel = combustivelNaHora(caso);
  const informado = [
    caso.queixas?.length && `queixa: ${caso.queixas.join(', ').toLowerCase()}`,
    combustivel && `combustível na hora da leitura: ${combustivel}`,
    ...respondidas(caso),
    caso.ano && caso.ano !== grupoDoAno(r.carro?.ano) && `ano: ${caso.ano.toLowerCase()}`, // o que veio da central já está em "Carro"
    caso.apagou && 'precisou apagar a falha com outro aparelho',
  ].filter(Boolean);
  if (informado.length) t.push('', `*A oficina informou:* ${informado.join(' · ')}`);
  t.push(...linhasDaPista(d));

  const aus = ausentes(r);
  t.push('', ...(aus.length ? [`*AUSENTE:* ${aus.join('; ')}`] : []));
  if (naoLidos(r)) t.push(`*Não foi lido:* ${naoLidos(r)}`);
  t.push('Só leitura, nada foi apagado. Sem chassi e sem placa.', '');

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

// Para o dono do carro: sem código e sem sigla. O que o carro acusou, o que deve ser, por quê, o que será conferido e como evitar.
export function textoParaODono(r, caso, { fuso, simulado = false } = {}) {
  const d = diagnosticar(r, caso);
  const [primeiro, ...mais] = d.problemas;
  const c = primeiro?.causa;
  const t = [...(simulado ? [SIMULADO, ''] : []), `*Seu carro${nomeDoCarro(r) ? `: ${nomeDoCarro(r)}` : ''}*`, `Leitura do computador do carro em ${dataHora(r.quando, fuso)}.`, ''];
  const n = d.alertas.length;
  const luz = r.luz ? 'a luz da injeção está acesa' : '';
  if (r.listas.confirmada !== 'lida') t.push('*O que ele acusou:* a leitura veio incompleta. Vamos ler de novo.');
  else if (n) t.push(`*O que ele acusou:* ${[luz, plural(n, 'alerta', 'alertas')].filter(Boolean).join(' e ')}.`);
  else t.push('*O que ele acusou:* nada. Nenhum alerta no que esta leitura alcança.');
  if (c?.pare) t.push('*Atenção:* não rode com o carro até conferir isto.');
  if (c && !c.soSistema) {
    t.push(`*O que deve ser:* ${minuscula(c.titulo)}.`, `*Por que acontece:* ${c.porque}`, `*O teste antes de trocar peça:* ${c.teste}`);
    const evita = c.evita.slice(0, 2).map((x) => x.texto ?? x);
    if (evita.length) t.push(`*Como evitar:* ${evita.join(' ')}`);
  } else if (c) t.push(`*Onde está:* ${minuscula(c.titulo)}. A causa ainda não se sabe: precisa de teste na oficina.`);
  if (mais.length) t.push(`*Também apareceu:* ${mais.map((x) => minuscula(x.causa.titulo)).join('; ')}.`);
  const semSigla = (nome) => (nome === 'ABS' ? 'freio ABS' : minuscula(nome).replace(/ \([A-Z]+\)/, '')); // "pressão no coletor (MAP)": a sigla não diz nada a ele
  const bons = d.exames.filter((e) => e.tom === 'bom' && e.id !== 'memoria' && !e.endereco); // módulo que a página não sabe qual é também não diz nada a ele
  const nomes = (modulo) => emFrase(bons.filter((e) => Boolean(e.modulo) === modulo).map((e) => semSigla(e.nome)));
  if (bons.length) t.push('');
  if (nomes(false)) t.push(`*Em ordem:* ${nomes(false)}.`);
  if (nomes(true)) t.push(`*Sem falha guardada:* ${nomes(true)}.`);
  const fora = foraDoAlcance(r).map(semSigla);
  if (fora.length) t.push(`*Esta leitura não vê:* ${emFrase(fora)}.`);
  t.push('', c ? 'Isto é uma pista tirada da leitura, ainda sem o teste no carro. Não é orçamento.' : 'Isto é só a leitura do computador do carro. Não é revisão nem orçamento.');
  return t.join('\n');
}

// O que ainda vale perguntar sobre o combustível: diesel e elétrico já se sabe pela leitura.
export const perguntaCombustivel = (r) => !ehDiesel(r) && r.combustivel !== 'elétrico';

const NAO_LEU = {
  'nao-pareou': 'o celular não abriu o adaptador',
  'adaptador-mudo': 'o adaptador não respondeu',
  'carro-mudo': 'o carro não respondeu',
  voltagem: 'a tomada tem 24 V, e o adaptador é de 12 V',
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
