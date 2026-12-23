// O levantamento: tudo o que a leitura mostra, área por área, com o valor e o que é normal.
// Regra da casa (23/12/2026), para não procurar cabelo em ovo: primeiro o levantamento inteiro; o diagnóstico só começa se há um ALERTA.
//   alerta      falha gravada (motor ou câmbio), falha de outro módulo que está acontecendo ou acendeu a luz dele, luz da injeção acesa
//               ou medida em vermelho ('defeito')
//   observação  medida só um pouco fora, ou falha antiga de outro módulo ('atencao'): aparece, mas não abre diagnóstico sozinha
// Os limites têm folga de propósito. São nossos, tirados do caderno de dicas; o manual do carro manda mais.
import { comSinal, emFrase, maiuscula, num, plural, valor, volts } from './formato.js';
import { falhaDoCambio, MODELOS_DUALOGIC } from './saber/cambio.js';
import { falhaDoModulo, nomeDoModulo } from './saber/modulos.js';
import { ehDiesel } from './sensores.js';

// Duas letras depois do P0 dizem de que sensor é o circuito: vários de uma vez apontam para a alimentação deles.
const CIRCUITO = [
  [/^P010[5-9]/, 'MAP'], [/^P010[0-4]/, 'MAF'], [/^P011[0-4]/, 'ar'], [/^P011[5-9]/, 'água'], [/^P012[0-4]|^P022\d/, 'borboleta'], [/^P21(2\d|3[0-3])/, 'pedal'],
  [/^P019[0-4]/, 'flauta'], [/^P033[5-9]/, 'rotação'], [/^P034\d/, 'fase'], [/^P045[0-4]/, 'tanque'], [/^P053[0-3]/, 'ar-condicionado'], [/^P052[0-3]/, 'óleo'],
];
const unico = (l) => (new Set(l).size === 1 ? l[0] : null);

// ABS, airbag e painel guardam falha por anos: só é alerta a que está acontecendo agora ou a que acendeu a luz dele.
const ehAlerta = (f) => f.situacao === 'presente agora' || f.acesa;

// As falhas dos outros módulos, juntas por código: o mesmo código em três módulos é um problema só, com três testemunhas.
function dosOutros(r) {
  const porCodigo = new Map();
  for (const m of r.outros?.modulos ?? []) {
    for (const f of m.falhas ?? []) {
      const x = porCodigo.get(f.codigo) ?? { codigo: f.codigo, ...falhaDoModulo(f.codigo, r.carro?.marca), modulos: [], defeitos: [], situacao: f.situacao, acesa: false, alerta: false };
      porCodigo.set(f.codigo, x);
      x.modulos.push(nomeDoModulo(m));
      if (f.tipo && f.tipo !== '00' && !x.defeitos.includes(f.tipo)) x.defeitos.push(f.tipo);
      if (f.situacao === 'presente agora') x.situacao = f.situacao;
      x.acesa ||= f.acesa;
      x.alerta ||= ehAlerta(f);
    }
  }
  return [...porCodigo.values()];
}

// As falhas do câmbio. No Volkswagen vêm do módulo dele (sistema null: respondeu, mas não é I-Motion). No Fiat, do módulo, se ele respondeu
// na busca, e do que sair junto com as do motor.
function doCambio(r) {
  const marca = r.carro?.marca;
  const modelo = r.carro?.modelo;
  if (r.cambio?.estado === 'lido') {
    return {
      sistema: r.cambio.sistema,
      falhas: (r.cambio.falhas ?? []).filter((f) => f.situacao !== 'sem falha'),
      valores: Object.fromEntries(r.cambio.valores.map((v) => [v.id, v.valor])),
    };
  }
  if (marca !== 'Fiat' || (modelo && !MODELOS_DUALOGIC.test(modelo))) return null;
  const doDualogic = (f) => /^P0[789]|^P060C|^P17|^P27|^P29|^U17/.test(f.codigo) && falhaDoCambio(f.codigo, 'dualogic');
  const noModulo = (r.outros?.modulos.find((m) => m.nome === 'câmbio')?.falhas ?? []).filter((f) => ehAlerta(f) && doDualogic(f));
  const noMotor = r.falhas.filter((f) => doDualogic(f) && !noModulo.some((x) => x.codigo === f.codigo)).map((f) => ({ codigo: f.codigo, situacao: f.tipos.join(', ') }));
  return noModulo.length || noMotor.length ? { sistema: 'dualogic', falhas: [...noModulo, ...noMotor], valores: {} } : null;
}

// A leitura e as respostas da pessoa, já em termos de oficina. null = não dá para dizer.
export function situacao(r, caso = {}) {
  const v = (pid) => r.sensores.find((s) => s.pid === pid)?.valor ?? null;
  const variou = (pid) => (r.variacao ?? []).find((s) => s.pid === pid) ?? null;
  const codigos = [...new Set(r.falhas.map((f) => f.codigo))];
  const agua = v(0x05);
  const ligado = r.motorLigado;
  const quente = ligado === true && agua !== null && agua >= 71 && agua < 140; // 71 °C: o "motor aquecido" da norma do OBD-II (160 °F)
  const diesel = ehDiesel(r);
  const hibrido = /híbrido/.test(r.combustivel ?? '');
  const parado = !(v(0x0d) > 0);
  const naLenta = quente && parado && v(0x0c) < 1300 && !hibrido;
  const fechada = r.malha ? r.malha.startsWith('fechada') : true;
  const bancos = [[0x06, 0x07], [0x08, 0x09]].map(([curto, longo]) => (v(curto) === null && v(longo) === null ? null : (v(curto) ?? 0) + (v(longo) ?? 0))).filter((x) => x !== null);
  const pior = bancos.length ? bancos.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)) : null;

  const doCilindro = (inicio, fim) => [...new Set(codigos.map((c) => Number(c.slice(1))).filter((n) => /^\d+$/.test(String(n)) && n >= inicio && n <= fim).map((n) => n - inicio + 1))];
  const queimam = doCilindro(301, 312);
  const bobinas = [...new Set([...doCilindro(351, 362), ...doCilindro(2300, 2335).map((n) => Math.ceil(n / 3))])]; // P2300 a P2302 são da bobina A, e assim por diante
  const bicos = [...new Set([...doCilindro(201, 212), ...doCilindro(261, 296).map((n) => Math.ceil(n / 3))])];
  const contas = (r.queima ?? []).map((q) => ({ cilindro: q.cilindro, n: Math.max(q.media ?? 0, q.ultimo ?? 0) })).sort((a, b) => b.n - a.n);
  const contagem = contas.length > 1 && contas[0].n >= 20 && contas[0].n >= 5 * (contas[1].n + 1) ? { ...contas[0], outros: contas[1].n } : null;
  const gemeos = queimam.length === 2 && ['1 4', '2 3'].includes([...queimam].sort().join(' '));
  // Qual cilindro falha: o código manda; sem código de cilindro, a bobina que acusou; sem ela, a conta que o próprio carro faz.
  const cilindro = queimam.length === 1 ? queimam[0] : queimam.length ? null : unico(bobinas) ?? contagem?.cilindro ?? null;
  const tem = (regra) => codigos.some((c) => regra.test(c));
  const queimaRuim = tem(/^P03(0\d|1[0-46]|5\d|6[0-3])|^P23([0-2]\d|3[0-5])/);
  const sonda = (r.variacao ?? []).find((s) => s.un === 'V' && s.nome.startsWith('sonda 1')) ?? null;

  const queixas = caso.queixas ?? [];
  const resp = caso.respostas ?? {};
  return {
    r, v, codigos, tem, diesel, hibrido, eletrico: r.combustivel === 'elétrico', ligado, quente, agua,
    volts: r.adaptador?.tensao ?? v(0x42), // adaptador que não mede: vale a tensão que a central informa
    voltsCentral: v(0x42),
    minutos: v(0x1f) ?? 0,
    espera: r.espera ?? null,
    ajuste: quente && fechada && !diesel ? pior : null,
    temAjuste: pior !== null,
    temMAF: v(0x10) !== null,
    mapNaLenta: naLenta && !diesel ? v(0x0b) : null,
    lentaQuente: naLenta ? v(0x0c) : null,
    oscila: naLenta && variou(0x0c) ? variou(0x0c).max - variou(0x0c).min : null,
    cilindro, cilindros: queimam, gemeos, contas, contagem: contagem && contagem.cilindro === (cilindro ?? contagem.cilindro) ? contagem : null,
    queimaRuim,
    queimaGeral: queimaRuim && !cilindro && !gemeos,
    bico: unico(bicos),
    sonda,
    sondaParada: sonda && quente && fechada && sonda.max - sonda.min < 0.1 ? (sonda.min + sonda.max) / 2 : null,
    circuitos: codigos.filter((c) => CIRCUITO.some(([regra]) => regra.test(c))),
    sensoresFora: new Set(codigos.flatMap((c) => CIRCUITO.filter(([regra]) => regra.test(c)).map(([, nome]) => nome))).size,
    curtas: r.viagens?.partidas >= 50 && r.viagens.parte < 0.25,
    noRetrato: (pid) => r.retrato?.valores.find((s) => s.pid === pid)?.valor ?? null,
    cambio: doCambio(r),
    outros: dosOutros(r),
    respondeu: new Set((r.outros?.modulos ?? []).map(nomeDoModulo)),
    calados: new Set(r.outros?.calados ?? []),
    gnv: caso.combustivel === 'GNV', noGas: caso.combustivel === 'GNV' ? caso.noGas ?? null : null,
    sintoma: (q) => queixas.includes(q),
    resp,
    disse: (id, opcao) => [resp[id]].flat().includes(opcao),
  };
}

// ---------- os exames: cada um devolve null quando o carro não informou ----------
// regua: onde o valor caiu, para a tela desenhar. min e max são as pontas do desenho; de e ate, a faixa normal.
const EXAMES = {
  tensao(s) {
    const lidas = [s.volts, s.voltsCentral].filter((v) => v !== null);
    if (!lidas.length) return null;
    // Adaptador barato erra por décimos: quando a central também diz a tensão, só há alerta se as duas concordam.
    const baixa = Math.max(...lidas);
    const alta = Math.min(...lidas);
    const regua = s.ligado ? { valor: lidas[0], min: 11, max: 16, de: 13.2, ate: 15, un: 'V', casas: 1 } : { valor: lidas[0], min: 10, max: 14, de: 12, ate: 13, un: 'V', casas: 1 };
    const e = (tom, estado, frase, normal) => ({ nome: 'Bateria e alternador', valor: `${volts(lidas[0])} com ${s.ligado ? 'o motor ligado' : 'a chave ligada'}`, tom, estado, frase, normal, regua });
    if (alta > 15.2) return e('defeito', 'carga alta', 'Carga alta demais: cozinha a bateria e queima lâmpada e módulo.', 'até 15 V');
    if (s.ligado) {
      const normal = 'de 13,2 a 15 V com o motor ligado';
      if (baixa < 12.4) return e('defeito', 'sem carga', 'O alternador não está carregando.', normal);
      if (baixa < 13.2) return e('atencao', 'carga baixa', 'Carga baixa. Carro com carga inteligente faz isso de propósito.', normal);
      return e('bom', 'carregando', 'O alternador está carregando.', normal);
    }
    const normal = '12 V ou mais com a chave ligada';
    if (baixa < 11.5) return e('defeito', 'descarregada', 'Bateria descarregada ou fraca. Ela sozinha já inventa falha em outros lugares.', normal);
    if (baixa < 12) return e('atencao', 'baixa', 'Um pouco baixa. Meça de novo com tudo desligado.', normal);
    return e('bom', 'boa', 'Boa para a chave ligada.', normal);
  },

  agua(s) {
    if (s.agua === null) return null;
    const regua = s.ligado && s.agua > -40 && s.agua < 140 ? { valor: s.agua, min: 20, max: 130, de: 80, ate: 107, un: '°C' } : null;
    const e = (tom, estado, frase, normal = 'de 80 a 107°C com o motor quente') => ({ nome: 'Temperatura do motor', valor: `${num(s.agua)}°C`.replace('-', '−'), tom, estado, frase, normal, regua });
    if (s.agua <= -40) return e('defeito', 'sensor aberto', 'Não é frio: −40°C aparece quando o sensor ou o fio dele está aberto.');
    if (s.agua >= 140) return e('defeito', 'sensor em curto', 'Quente demais para ser verdade: sensor ou fio em curto.');
    if (s.ligado && s.agua >= 115) return e('defeito', 'ferveu', 'Motor esquentando demais. Desligue e deixe esfriar.');
    if (s.agua >= 108) return e('atencao', 'no limite', s.ligado ? 'Perto do limite. Veja se o eletroventilador liga.' : 'Quente para um motor desligado. Leia de novo com ele ligado.');
    if (s.espera?.motivo === 'parou de subir' && s.espera.ate < 75) return e('defeito', 'não esquenta', `Esperei o motor esquentar, e ele parou em ${num(s.espera.ate)}°C.`);
    if (!s.ligado) return e('neutro', 'desligado', 'Com o motor desligado, não se julga.');
    if (s.agua < 71) return s.minutos >= 15 ? e('atencao', 'demora', `Já são ${num(s.minutos)} minutos ligado, e ainda está frio.`) : e('neutro', 'frio', 'Ainda frio. A mistura e as sondas ficam sem julgar.');
    return e('bom', 'normal', s.agua < 80 ? 'Quase na temperatura de trabalho.' : 'Na temperatura de trabalho.');
  },

  ar(s) {
    const t = s.v(0x0f);
    if (t === null) return null;
    const e = (tom, estado, frase) => ({ nome: 'Temperatura do ar que entra', valor: `${num(t)}°C`.replace('-', '−'), tom, estado, frase, normal: 'perto da temperatura do dia, ou um pouco mais' });
    if (t <= -40) return e('defeito', 'sensor aberto', 'Não é frio: o sensor ou o fio dele está aberto.');
    if (t >= 130) return e('defeito', 'sensor em curto', 'Quente demais para ser verdade: sensor ou fio em curto.');
    return e('bom', 'normal', 'O sensor responde.');
  },

  mistura(s) {
    if (s.diesel || !s.temAjuste) return null;
    const e = (tom, estado, frase, valorDele) => ({ nome: 'Mistura de ar e combustível', valor: valorDele ?? `correção de ${comSinal(s.ajuste)}%`, tom, estado, frase, normal: 'correção de até 10%', regua: s.ajuste === null ? null : { valor: s.ajuste, min: -30, max: 30, de: -10, ate: 10, un: '%', sinal: true } });
    if (s.ajuste === null) return e('neutro', 'sem julgar', 'Só se julga com o motor ligado, quente e a sonda trabalhando.', 'ainda não dá');
    const lado = s.ajuste > 0 ? 'pobre' : 'rica';
    const oQueFaz = s.ajuste > 0 ? 'põe combustível a mais' : 'tira combustível';
    if (Math.abs(s.ajuste) > 20) return e('defeito', lado, `Mistura ${lado}: a central ${oQueFaz} e está no limite do que consegue corrigir.`);
    if (Math.abs(s.ajuste) > 10) return e('atencao', lado, `Um pouco ${lado}: a central ${oQueFaz} para compensar.`);
    return e('bom', 'normal', 'A central quase não precisa corrigir.');
  },

  vacuo(s) {
    const map = s.v(0x0b);
    if (map === null || s.diesel) return null;
    const e = (tom, estado, frase, normal) => ({ nome: 'Pressão no coletor (MAP)', valor: `${num(map)} kPa`, tom, estado, frase, normal });
    if (s.ligado === false) {
      const fora = s.v(0x33) !== null ? Math.abs(map - s.v(0x33)) > 10 : map < 75;
      return fora ? e('atencao', 'não bate', 'Com o motor desligado, deveria marcar a pressão do ar. Olhe o sensor e a mangueira dele.', 'perto de 100 kPa com o motor desligado')
        : e('bom', 'normal', 'Marca a pressão do ar, como deve ser com o motor desligado.', 'perto de 100 kPa com o motor desligado');
    }
    if (s.mapNaLenta === null) return null;
    const normal = 'de 30 a 45 kPa na marcha lenta';
    const regua = { valor: map, min: 20, max: 100, de: 30, ate: 45, un: 'kPa' };
    return { ...(map > 45 ? e('atencao', 'alto', 'Acima do comum na marcha lenta. Ar ligado sobe um pouco, e há motor sem borboleta que trabalha assim.', normal) : e('bom', 'normal', 'O motor puxa bem o ar.', normal)), regua };
  },

  lenta(s) {
    if (s.lentaQuente === null) return null;
    const e = (tom, estado, frase) => ({ nome: 'Marcha lenta', valor: `${num(s.lentaQuente)} rpm`, tom, estado, frase, normal: 'de 600 a 1.000 rpm, firme', regua: { valor: s.lentaQuente, min: 400, max: 1600, de: 600, ate: 1000, un: 'rpm' } });
    if (s.oscila > 150) return e('atencao', 'oscila', `Oscila: variou ${num(s.oscila)} rpm em poucos segundos.`);
    if (s.lentaQuente > 1000) return e('atencao', 'alta', 'Alta para um motor quente e parado.');
    if (s.lentaQuente < 600) return e('atencao', 'baixa', 'Baixa: perto de apagar.');
    return e('bom', 'firme', s.oscila === null ? 'No lugar.' : 'No lugar e firme.');
  },

  queima(s) {
    if (!s.contas.length) return null;
    const e = (tom, estado, valorDele, frase) => ({ nome: 'Queima em cada cilindro', valor: valorDele, tom, estado, frase, normal: 'quase nenhuma falha', contas: [...s.contas].sort((a, b) => a.cilindro - b.cilindro) });
    const [pior] = s.contas;
    if (pior.n < 20) return e('bom', 'normal', `${plural(s.contas.length, 'cilindro', 'cilindros')} em ordem`, 'O carro conta as queimas que falham: quase nenhuma.');
    if (s.contagem) return e('atencao', 'um cilindro', `cilindro ${pior.cilindro}: ${num(pior.n)} falhas`, 'O carro conta as queimas que falham: um cilindro se destaca.');
    return e('atencao', 'vários', `até ${num(pior.n)} falhas`, 'O carro conta as queimas que falham: mais de um cilindro passa do comum.');
  },

  sonda(s) {
    if (!s.sonda || !s.quente || s.ajuste === null) return null;
    const { min, max } = s.sonda;
    const e = (tom, estado, frase) => ({ nome: 'Sonda da frente', valor: `${num(min, 2)} a ${num(max, 2)} V`, tom, estado, frase, normal: 'vai e volta entre 0,1 e 0,9 V' });
    return max - min >= 0.4 ? e('bom', 'trabalha', 'Vai e volta: está corrigindo a mistura.') : e('neutro', 'parada', 'Quase não mexeu nestes segundos. Sozinho, isso não é defeito.');
  },

  egr(s) {
    const [pedida, erro] = [s.v(0x2c), s.v(0x2d)];
    if (pedida === null || erro === null) return null;
    const fora = pedida > 5 && Math.abs(erro) >= 20;
    return { nome: 'EGR (gás que volta do escapamento)', valor: `diferença de ${comSinal(erro)}%`, tom: fora ? 'atencao' : 'bom', estado: fora ? 'não chega' : 'normal', frase: fora ? 'A central pede uma abertura, e a válvula não chega nela.' : 'A válvula faz o que a central pede.', normal: 'perto de zero' };
  },

  viagens(s) {
    const { longas, partidas } = s.r.viagens ?? {};
    if (!(partidas >= 50)) return null;
    const e = (tom, estado, frase) => ({ nome: 'Uso do carro', valor: `${num(longas)} de ${num(partidas)} partidas`, tom, estado, frase, normal: 'boa parte das partidas vira viagem de mais de 10 minutos' });
    if (!s.curtas) return e('bom', 'normal', 'O motor costuma rodar tempo bastante para esquentar.');
    if (s.hibrido) return e('neutro', 'pouco motor', 'No híbrido, o motor a combustão roda pouco e pode não esquentar. Use o modo híbrido de vez em quando.');
    return e('atencao', 'curto', 'Quase todo trajeto é curto: o motor não esquenta, o óleo envelhece antes e a sujeira não queima.');
  },

  memoria(s) {
    const km = s.v(0x31);
    if (km === null) return null;
    const e = (tom, estado, frase) => ({ nome: 'Memória de falhas', valor: `apagada há ${valor({ valor: km, un: 'km' })}`, tom, estado, frase, normal: 'mais de 100 km sem apagar' });
    return km < 100 ? e('atencao', 'recente', 'Apagada há pouco, por aparelho ou bateria desligada: uma falha antiga ainda pode voltar.') : e('bom', 'antiga', 'O carro já teve tempo de acusar o que tivesse.');
  },

  cambio(s) {
    if (s.r.cambio?.estado !== 'lido') return null;
    if (!s.cambio.sistema) return { nome: 'Câmbio', valor: 'respondeu', tom: 'neutro', estado: 'respondeu', frase: 'O módulo do câmbio respondeu. As medidas dele ainda não estão nesta página.', normal: 'AUSENTE' };
    const { pressao, temperatura, tensao } = s.cambio.valores;
    const e = (tom, estado, frase, valorDele = `${num(pressao)} bar`) => ({ nome: 'Câmbio I\u2011Motion', valor: valorDele, tom, estado, frase, normal: 'de 38 a 55 bar no óleo do robô', regua: valorDele.endsWith('bar') ? { valor: pressao, min: 0, max: 70, de: 38, ate: 55, un: 'bar' } : null });
    if (tensao < 10.5) return e('atencao', 'tensão baixa', 'Chega pouca tensão ao módulo do câmbio.', volts(tensao));
    if (temperatura > 100) return e('atencao', 'quente', 'Quente: espere esfriar antes de julgar.', `${num(temperatura)}°C`);
    if (pressao === undefined) return e('neutro', 'respondeu', 'O módulo do câmbio respondeu.', 'respondeu');
    if (pressao < 30) return s.ligado ? e('defeito', 'sem pressão', 'Pressão baixa com o motor ligado: o robô fica sem força.') : e('atencao', 'pressão baixa', 'Baixa, mas o motor está desligado. Ligue e leia de novo.');
    if (pressao < 38) return e('atencao', 'pressão baixa', 'Um pouco baixa. A bomba deveria ligar perto de 39 bar.');
    if (pressao > 60) return e('atencao', 'pressão alta', 'Acima do comum: olhe o relé da bomba.');
    return e('bom', 'normal', 'O robô tem pressão para trabalhar.');
  },
};

// De onde saíram os limites. O que não está aqui é conclusão nossa.
export const FONTES_DOS_EXAMES = ['ob-repouso', 'ob-carga', 'om-alternador', 'ob-limites', 'ob-pressoes', 'ntk-sonda', 'om-termostatica', 'ford-06', 'iupr', 'aa1-testes'];

const PESO_DO_TOM = { defeito: 0, atencao: 1, neutro: 2, bom: 3 };

// Uma linha para cada módulo que respondeu. Dos que a página não sabe qual é, os que estão no mesmo caso cabem numa linha só.
function linhasDosModulos(s) {
  const linha = (m) => {
    const e = (tom, estado, valorDele, frase) => ({ id: `modulo-${m.endereco}`, modulo: true, endereco: m.nome ? null : m.endereco, nome: maiuscula(nomeDoModulo(m)), valor: valorDele, tom, estado, frase, normal: 'nenhuma falha' });
    if (m.antigo) return e('neutro', 'sem a lista', 'respondeu', 'Fala um protocolo antigo, que este adaptador não acompanha.');
    if (m.quantas) return e('atencao', 'sem a lista', plural(m.quantas, 'falha', 'falhas'), 'O módulo disse quantas falhas guarda, mas não quais. O scanner mostra.');
    if (!m.falhas) return e('neutro', 'sem a lista', 'respondeu', 'O módulo respondeu, mas não deu a lista de falhas.');
    const agora = m.falhas.filter(ehAlerta).map((f) => f.codigo);
    if (agora.length) return e('defeito', 'alerta', plural(agora.length, 'falha agora', 'falhas agora'), `Está nos alertas, logo abaixo: ${emFrase(agora)}.`);
    const antigas = m.falhas.map((f) => `${f.codigo}, ${falhaDoModulo(f.codigo, s.r.carro?.marca).texto}`);
    if (antigas.length) return e('atencao', 'guardada', plural(antigas.length, 'falha antiga', 'falhas antigas'), `Não está acontecendo agora: ${antigas.join('; ')}.`);
    return e('bom', 'em ordem', 'nenhuma falha', 'O módulo respondeu e não guarda falha.');
  };
  const linhas = (s.r.outros?.modulos ?? []).map(linha);
  return linhas.filter((e, i) => {
    const iguais = linhas.filter((x) => x.endereco && x.tom === e.tom && x.estado === e.estado);
    if (!e.endereco || iguais.length < 2 || !['bom', 'neutro'].includes(e.tom)) return true;
    if (iguais[0] !== e) return false;
    Object.assign(e, { nome: 'Outros módulos', valor: `${iguais.length} ${e.tom === 'bom' ? 'sem falha' : 'responderam'}`, frase: `A página não sabe qual é cada um: ${emFrase(iguais.map((x) => x.endereco))}.` });
    return true;
  });
}

// A lista pronta para a tela: o que pede atenção vem primeiro.
export function examinar(s) {
  return [...Object.entries(EXAMES).map(([id, exame]) => ({ id, ...exame(s) })), ...linhasDosModulos(s)]
    .filter((e) => e.nome)
    .sort((a, b) => PESO_DO_TOM[a.tom] - PESO_DO_TOM[b.tom]);
}

// Medida em vermelho que o próprio carro já acusou em código: é um alerta só, e o código conta.
const JA_DITO = { tensao: /^P056[0-3]/, agua: /^P01(1[5-9]|2[568])|^P0217/, ar: /^P011[0-4]/, mistura: /^P017[0-5]|^P2(17[7-9]|180|18[7-9]|19[0-4])/, cambio: /^P09(3|4)|^P2(712|901)/ };

// O que o carro acusou. Cada item: { id, tipo, … }. id = o código da falha ou o nome do exame em vermelho.
// tipo: 'falha' (lista do motor), 'cambio', 'modulo' (ABS, airbag, painel…), 'medida' ou 'luz'. quem: os módulos que acusam o mesmo código.
// texto e assunto: o nome da falha na lista da marca, e de que ela trata (ver saber/modulos.js).
// sistema: 'imotion', 'sq100' ou 'dualogic', quando a falha é do câmbio automatizado.
export function acharAlertas(s, exames = examinar(s)) {
  const { sistema, falhas: noCambio = [] } = s.cambio ?? {};
  const doDualogic = (codigo) => (sistema === 'dualogic' && noCambio.some((f) => f.codigo === codigo) ? sistema : null);
  const lista = s.r.falhas.map((f) => ({ id: f.codigo, tipo: 'falha', codigo: f.codigo, modulo: f.modulo, tipos: f.tipos, sistema: doDualogic(f.codigo) }));
  if (sistema !== 'dualogic') lista.push(...noCambio.map((f) => ({ id: f.codigo, tipo: 'cambio', codigo: f.codigo, situacao: f.situacao, sistema })));
  for (const f of s.outros) {
    const ja = lista.find((a) => a.codigo === f.codigo);
    if (ja) ja.quem = [...(ja.quem ?? []), ...f.modulos]; // o motor (ou o câmbio) já acusou: o módulo é mais uma testemunha
    else if (f.alerta) lista.push({ id: f.codigo, tipo: 'modulo', codigo: f.codigo, texto: f.texto, assunto: f.assunto, quem: f.modulos, situacao: f.situacao, acesa: f.acesa, defeitos: f.defeitos, sistema: doDualogic(f.codigo) });
  }
  const acusou = (id) => lista.some((a) => JA_DITO[id]?.test(a.codigo));
  lista.push(...exames.filter((e) => e.tom === 'defeito' && !e.modulo && !acusou(e.id)).map((e) => ({ id: e.id, tipo: 'medida', titulo: `${e.nome}: ${e.valor}`, frase: e.frase })));
  if (s.r.luz && !s.r.falhas.length) lista.push({ id: 'luz', tipo: 'luz', titulo: 'Luz da injeção acesa', frase: 'O carro acendeu a luz, mas não deu o código. Leia de novo.' });
  return lista.filter((a, i) => lista.findIndex((b) => b.id === a.id) === i);
}

// Resumo em uma palavra, para a tela e para a lista de leituras. alertas: os que já foram achados, se já foram.
export function veredito(r, caso = {}, alertas = acharAlertas(situacao(r, caso))) {
  if (!r.ok) return 'parou';
  if (alertas.some((a) => ['cambio', 'modulo', 'medida'].includes(a.tipo) || a.tipos?.some((t) => t !== 'pendente'))) return 'falha';
  if (r.listas.confirmada !== 'lida') return 'incompleta'; // vem antes da luz acesa: sem a lista, o que fazer é ler de novo
  if (alertas.some((a) => a.tipo === 'luz')) return 'falha';
  return alertas.length ? 'pendente' : 'limpa';
}
