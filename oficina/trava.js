// A trava desta página. Tudo passa antes pela trava do leitor principal (src/somente-leitura.js), que só deixa ler.
// Para conversar com os outros módulos do carro faltam poucos comandos do próprio adaptador, e só eles entram aqui. Nenhum escreve no carro:
//   ATSH 6A9, 6AD e 6B5            onde a Peugeot e a Citroën põem o câmbio, o ABS e a direção: fora da faixa 7xx, que a outra trava já aceita
//   ATFCSH, ATFCSD300000 e ATFCSM  "pode mandar o resto": sem isso, a resposta longa de um módulo para no primeiro pedaço
//   ATIIA 03, 09, 15 e 17          acordam, pela linha K, o ABS, a central elétrica, o airbag e o painel dos Volkswagen
//   21 xx 1                        o bloco de medição do câmbio que a outra trava já deixa ler. O 1 do fim é para o adaptador e não vai para o carro:
//                                  "a resposta é uma só, não espere outra" (manual do ELM327). O câmbio ao vivo anda mais depressa com ele.
// Apagar falha, ajustar, codificar, acionar peça e abrir sessão de programação continuam barrados pela outra trava.
// O airbag pela linha K (ATIIA 15) é à parte, porque ali só perguntar já pode estragar. Num Volkswagen de 2000 ou 2001 com o módulo 6Q0 909 605 A, a
// conversa por um adaptador simples já deixou a luz do airbag acesa para sempre, com uma falha que não se apaga (aviso da Ross-Tech, 'ross-airbag' em
// saber/fontes.js). Por isso ele só é acordado em carro que se sabe ser bem mais novo: sem o ano, fica de fora.
import { ELM } from '../src/elm.js';
import { ComandoBloqueado, normalizar, textoComum } from '../src/somente-leitura.js';

const DOS_MODULOS = [/^ATSH6(?:A9|AD|B5)$/, /^ATFCSH(?:7[0-9A-F]{2}|6A9|6AD|6B5)$/, /^ATFCSD300000$/, /^ATFCSM[01]$/, /^ATIIA(?:03|09|15|17)$/];
export const dosModulos = (cmd) => textoComum(cmd) && DOS_MODULOS.some((r) => r.test(normalizar(cmd)));

const COM_O_1_NO_FIM = /^21[0-9A-F]{2}1$/;
export const deUmaResposta = (cmd) => textoComum(cmd) && COM_O_1_NO_FIM.test(normalizar(cmd));

// O aviso fala de 2000 e 2001. Até quando a fábrica usou esse módulo no Brasil é AUSENTE: a folga até 2006 é nossa.
export const AIRBAG_NA_LINHA_K_DESDE = 2006;
export const podeAcordarOAirbag = (ano) => Number.isInteger(ano) && ano >= AIRBAG_NA_LINHA_K_DESDE;

export class ELMOficina extends ELM {
  anoDoCarro = null; // quem procura os módulos diz, a cada carro (modulos.js)

  enviar(cmd, opcoes = {}) {
    if (normalizar(cmd) === 'ATIIA15' && !podeAcordarOAirbag(this.anoDoCarro)) {
      this._registrar('x', `${cmd}  → BLOQUEADO (airbag de carro antigo, ou de ano AUSENTE)`);
      return Promise.reject(new ComandoBloqueado(cmd, 'airbag de carro antigo, ou de ano AUSENTE'));
    }
    if (!dosModulos(cmd) && !(opcoes.ctx === 'kwp' && deUmaResposta(cmd))) return super.enviar(cmd, opcoes);
    const tarefa = this.fila.then(() => this._agora(cmd, opcoes.timeout ?? 4000, opcoes.ctx)); // a mesma fila do leitor principal: um comando por vez
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }
}
