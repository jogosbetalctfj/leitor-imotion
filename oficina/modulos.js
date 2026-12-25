// Os outros computadores do carro: ABS, airbag, painel, direção e os demais. Só leitura: quem está aí (3E), quem é (22) e que falhas guarda (19 ou 18).
// Onde cada marca põe cada um está em saber/modulos.js. Nenhum carro de verdade foi lido por aqui ainda, e por isso:
//   módulo calado sai como "não respondeu", nunca como "não tem";
//   antes de culpar o carro, a busca confere se o adaptador obedece: há clone que diz OK e não faz.
import { TempoEsgotado } from '../src/elm.js';
import { ascii, estadoKWP, hex2, lerDTCsKWP, lerDTCsUDS, mensagens } from '../src/protocolo.js';
import { estadoUDS, lerPelaLinhaK } from './cambio-vw.js';
import { DESCARTADO, temChassi } from './chassi.js';
import { LINHA_K_VW, nomePeloTexto, ondeProcurar, temLinhaKDaVW } from './saber/modulos.js';
import { podeAcordarOAirbag } from './trava.js';

const LIMITE = 45e3; // ms procurando: mais que isso, quem está no carro desiste
const COM_CALMA = 'ATST32'; // espera 200 ms: endereço conhecido, nomes e listas
const COM_PRESSA = 'ATST14'; // 80 ms: a norma dá 50 ms para o módulo dizer que está aí
const JEITO_ANTIGO = ['1800FF00', '1802FF00', '13']; // KWP2000: os pedidos de falhas de quem não fala UDS
const QUE_VALEM = 0x0d; // estados que contam como falha: acontecendo agora, pendente e confirmada

class NaoObedece extends Error {} // o adaptador recusou um comando sem o qual o silêncio do carro não quer dizer nada

const doUDS = ({ codigo, status }) => ({ codigo: codigo.slice(0, 5), tipo: codigo.slice(6), status, situacao: estadoUDS(status), acesa: (parseInt(status, 16) & 0x80) !== 0 });
const doKWP = (x, codigo = x.sae) => ({ codigo, tipo: null, status: x.status, situacao: estadoKWP(x.status)?.situacao ?? null, acesa: estadoKWP(x.status)?.aviso ?? false });
// Até 16383 o número é próprio da Volkswagen (00285), e a tradução para P, C ou B daria outra falha.
function numeroDaVW({ bytes, sae, vagP }) {
  const n = parseInt(bytes.replace(' ', ''), 16);
  return n >= 0xc000 ? sae : vagP ?? String(n).padStart(5, '0');
}

// O filtro mais fechado que ainda deixa passar todas estas respostas: a rede do carro tem outras conversas.
function filtroDe(respostas) {
  const ids = respostas.map((x) => parseInt(x, 16));
  const iguais = 0x7ff & ~ids.reduce((m, id) => m | (id ^ ids[0]), 0);
  const tres = (n) => n.toString(16).toUpperCase().padStart(3, '0');
  return [`ATCF${tres(ids[0] & iguais)}`, `ATCM${tres(iguais)}`];
}

// O motor e o câmbio respondem no lugar que a norma do OBD-II reserva: não provam que a lista da marca serve para este carro.
const doOBD = ({ endereco, caminho }) => caminho === 'rede CAN' && (/^7E/.test(endereco) || /^1[0-9A-F]$/.test(endereco));

// → { estado, motivo, modulos, calados, poupados }. Nunca falha: o que deu errado vira o estado.
//   estado: 'lido' (foi até o fim), 'parado' (motivo: 'pessoa' ou 'tempo'), 'caiu', 'adaptador' (ele não deixa) ou 'não procurado' (motivo: 'andando' ou 'rede').
//   módulo: { nome, endereco, caminho, identificacao, falhas, quantas, antigo }. nome null: respondeu, e não se sabe qual é. falhas null: não deu a lista;
//   quantas: disse só o número. antigo: fala um protocolo que o adaptador não fala. calados: os que a lista da marca tem e não responderam.
//   poupados: os que a página não chamou de propósito, para não estragar (o airbag de Volkswagen antigo: ver trava.js).
export async function lerOutrosModulos(elm, { numero, marca = null, ano = null, andando = false, comCambio = true, limite = LIMITE, aoAchar = () => {}, sinal = null } = {}) {
  const r = { estado: 'lido', motivo: null, modulos: [], calados: [], poupados: [] };
  elm.anoDoCarro = ano; // a trava também confere
  const can = /^[6-9]$/.test(numero);
  if (andando || (!can && !temLinhaKDaVW(marca))) return Object.assign(r, { estado: 'não procurado', motivo: andando ? 'andando' : 'rede' });

  const fim = Date.now() + limite;
  const acabou = () => {
    if (!sinal?.aborted && Date.now() < fim) return false;
    Object.assign(r, { estado: 'parado', motivo: sinal?.aborted ? 'pessoa' : 'tempo' });
    return true;
  };
  const calados = new Set();
  const guardar = (m) => {
    r.modulos.push({ nome: null, identificacao: null, falhas: null, quantas: null, ...m });
    aoAchar(r.modulos);
  };

  // ---------- a conversa: um comando por vez; dois silêncios seguidos do adaptador = a ligação caiu ----------
  let mudo = 0;
  let rede = numero;
  let alvo = null;
  let passagem = false; // o "pode mandar o resto" está por nossa conta?
  const enviar = async (cmd, ctx = 'obd') => {
    try {
      const t = await elm.enviar(cmd, { ctx, timeout: 5000 });
      mudo = 0;
      return t;
    } catch (e) {
      if (!(e instanceof TempoEsgotado) || ++mudo >= 2) throw e;
      return '';
    }
  };
  const mandar = async (...cmds) => {
    for (const c of cmds) if ((await enviar(c)).includes('?')) throw new NaoObedece(c);
  };
  const mirar = async (b, novo) => {
    alvo = novo;
    await mandar(`ATSH${b.bits === 29 ? `DA${novo.pede}F1` : novo.pede}`);
  };
  const perguntar = async (cmd, ctx = 'uds') => mensagens(await enviar(cmd, ctx), rede).porId.get(alvo.responde) ?? [];
  const estaAi = async (...jeitos) => {
    for (const [cmd, ctx] of jeitos) if ((await perguntar(cmd, ctx)).some((m) => m[0] === 0x7e || (m[0] === 0x7f && m[1] === 0x3e))) return true;
    return false;
  };
  // "Recebi, já respondo" (7F xx 78): pergunta de novo, com 1 segundo de espera.
  const pedir = async (cmd, ctx) => {
    const resp = await perguntar(cmd, ctx);
    if (!resp.length || !resp.every((m) => m[0] === 0x7f && m[2] === 0x78)) return resp;
    await enviar('ATSTFF');
    const outra = await perguntar(cmd, ctx);
    await enviar(COM_CALMA);
    return outra;
  };

  // ---------- um módulo: quem é e que falhas guarda ----------
  // Resposta longa vem em pedaços, e alguém precisa dizer "pode mandar o resto". O adaptador diz sozinho a quem responde 8 acima; nas outras
  // marcas é preciso informar o endereço. Adaptador que não aceita isso recebe só o primeiro pedaço, e aí vale a contagem.
  const darPassagem = async (b) => {
    const nossa = b.bits === 11 && parseInt(alvo.responde, 16) - parseInt(alvo.pede, 16) !== 8;
    if (nossa) for (const c of [`ATFCSH${alvo.pede}`, 'ATFCSD300000', 'ATFCSM1']) await enviar(c);
    else if (passagem) await enviar('ATFCSM0');
    passagem = nossa;
  };
  // Módulo que manda o chassi junto com o nome: o número sai do resultado e do registro.
  const semChassi = (texto, pedido) => {
    if (!temChassi(texto)) return texto;
    let dele = false;
    for (const e of elm.log) {
      if (e.dir === '>') dele = e.texto === pedido;
      else if (dele && e.dir === '<') e.texto = DESCARTADO;
    }
    return null;
  };
  const lerTexto = async (item) => {
    const m = (await pedir(`22${item}`)).find((x) => x[0] === 0x62 && !x.incompleta);
    const texto = semChassi(m ? ascii(m.slice(3)).replace(/\s+/g, ' ') : '', `22${item}`);
    return /[A-Z\d]{3}/i.test(texto ?? '') ? texto : null;
  };
  const lerFalhas = async () => {
    const lista = (await pedir('19020D')).find((m) => m[0] === 0x59 && m[1] === 0x02);
    if (lista && !lista.incompleta) return { falhas: lerDTCsUDS(lista).filter((f) => f.codigo !== 'P0000-00' && parseInt(f.status, 16) & QUE_VALEM).map(doUDS) };
    const conta = (await pedir('19010D')).find((m) => m[0] === 0x59 && m[1] === 0x01 && m.length >= 6);
    if (conta) return conta[4] || conta[5] ? { quantas: (conta[4] << 8) | conta[5] } : { falhas: [] };
    for (const p of JEITO_ANTIGO) {
      const f = (await pedir(p, 'kwp')).find((m) => (m[0] === 0x58 || m[0] === 0x53) && !m.incompleta);
      if (f) return { falhas: lerDTCsKWP(f).map((x) => doKWP(x)).filter((x) => x.situacao !== 'sem falha') };
    }
    return {};
  };
  const lerModulo = async (b) => {
    const { nome, pede } = alvo;
    await darPassagem(b);
    const quem = await lerTexto('F197'); // o que ele diz ser. O F190 é o chassi, e esta página não pede
    const peca = await lerTexto('F187');
    guardar({ nome: nome ?? nomePeloTexto(quem), endereco: pede, caminho: 'rede CAN', identificacao: [quem, peca].filter(Boolean).join(' · ') || null, ...(await lerFalhas()) });
  };

  // ---------- as buscas ----------
  const conhecidos = async (b) => {
    for (const x of b.conhecidos) {
      if (acabou()) return;
      await mirar(b, x);
      if (b.bits === 11) await mandar(`ATCRA${x.responde}`);
      if (await estaAi(['3E00', 'uds'], ['3E', 'kwp'])) await lerModulo(b);
      else if (x.nome) calados.add(x.nome);
    }
  };
  // Endereço por endereço, para achar o que a lista não tem. São mais de cem perguntas sem resposta: no registro fica só quem respondeu, e a conta.
  const varrer = async (b) => {
    let vazios = 0;
    await enviar(COM_PRESSA);
    for (const grupo of Map.groupBy(b.faixa, (x) => (b.bits === 29 ? '' : x.pede.slice(0, 2))).values()) {
      await enviar('ATAR');
      if (b.bits === 11) await mandar(...filtroDe(grupo.map((x) => x.responde)));
      for (const x of grupo) {
        if (acabou()) break;
        const marca = elm.log.length;
        await mirar(b, x);
        if (await estaAi(['3E00', 'uds'])) {
          await enviar(COM_CALMA);
          await lerModulo(b);
          await enviar(COM_PRESSA);
        } else if (elm.log.at(-1)?.texto === 'NO DATA') {
          elm.log.splice(marca);
          vazios++;
        }
      }
      if (r.estado === 'parado') break;
    }
    elm.log.push({ ms: elm.log.at(-1)?.ms ?? 0, dir: '>', texto: 'busca nos outros endereços' }, { ms: elm.log.at(-1)?.ms ?? 0, dir: '<', texto: `${vazios} sem resposta` });
  };
  const pelaLinhaK = async () => {
    try {
      for (const onde of LINHA_K_VW) {
        if (acabou()) return;
        if (onde.nome === 'airbag' && !podeAcordarOAirbag(ano)) {
          r.poupados.push(onde.nome);
          continue;
        }
        const k = await lerPelaLinhaK(elm, onde);
        if (/não aceitou/.test(k.erro ?? '')) throw new NaoObedece(k.erro);
        const antigo = k.palavras === '01 8A'; // KW1281
        if (k.estado !== 'lido' && !antigo) {
          calados.add(onde.nome);
          continue;
        }
        const falhas = k.falhas?.map((x) => doKWP(x, numeroDaVW(x))).filter((x) => x.situacao !== 'sem falha') ?? null;
        guardar({ nome: onde.nome, endereco: hex2(onde.endereco), caminho: 'linha K', identificacao: semChassi(k.identificacao, '1A9B') || null, falhas, ...(antigo && { antigo }) });
      }
    } finally {
      await enviar('ATPC').catch(() => ''); // encerra a conversa, mesmo que ela tenha parado no meio
    }
  };
  // Ninguém respondeu: foi o carro ou o adaptador? Pergunta ao motor por um endereço que ninguém usa e, depois, com o filtro fechado.
  // Se ele responder, o adaptador disse OK e não fez.
  const finge = async () => {
    const motor = async (...cmds) => {
      for (const c of cmds) await enviar(c);
      return mensagens(await enviar('0100'), numero).porId.size > 0;
    };
    const longo = numero === '7' || numero === '9';
    if (await motor(`ATSP${numero}`, 'ATAR', longo ? 'ATSHDAFEF1' : 'ATSH7DE')) return true;
    return !longo && motor('ATSH7DF', 'ATCF710', 'ATCM7F0');
  };

  const achou = () => r.modulos.some((m) => !doOBD(m));
  try {
    for (const b of can ? ondeProcurar(marca, numero, { comCambio }) : []) {
      rede = b.rede;
      await mandar(`ATSP${b.rede}`);
      for (const c of ['ATAT0', COM_CALMA, 'ATAR']) await enviar(c); // sem estes três a busca ainda funciona, só que mais devagar
      await conhecidos(b);
      if (!achou() && temLinhaKDaVW(marca) && !acabou()) {
        await pelaLinhaK();
        if (achou()) break;
        await mandar(`ATSP${b.rede}`);
      }
      if (b.faixa.length && (achou() || b.rede === numero) && !acabou()) await varrer(b);
      if (achou() || acabou()) break;
    }
    if (!can) await pelaLinhaK();
    else if (!achou() && r.estado === 'lido' && (await finge())) throw new NaoObedece('o motor respondeu no lugar de outro');
  } catch (e) {
    r.estado = e instanceof NaoObedece ? 'adaptador' : 'caiu';
    if (e instanceof NaoObedece) r.modulos = r.modulos.filter((m) => !doOBD(m)); // adaptador que finge: a resposta do câmbio pode ser a do motor
  }
  const responderam = new Set(r.modulos.map((m) => m.nome));
  r.calados = r.estado === 'adaptador' ? [] : [...calados].filter((nome) => !responderam.has(nome));
  return r;
}
