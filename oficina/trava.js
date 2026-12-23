// A trava desta página. Tudo passa antes pela trava do leitor principal (src/somente-leitura.js), que só deixa ler.
// Para conversar com os outros módulos do carro faltam poucos comandos do próprio adaptador, e só eles entram aqui. Nenhum escreve no carro:
//   ATFCSH, ATFCSD300000 e ATFCSM  "pode mandar o resto": sem isso, a resposta longa de um módulo para no primeiro pedaço
//   ATIIA 03, 09, 15 e 17          acordam, pela linha K, o ABS, a central elétrica, o airbag e o painel dos Volkswagen
// Apagar falha, ajustar, codificar, acionar peça e abrir sessão de programação continuam barrados pela outra trava.
import { ELM } from '../src/elm.js';
import { normalizar } from '../src/somente-leitura.js';

const DOS_MODULOS = [/^ATFCSH(?:[0-9A-F]{3}|[0-9A-F]{6})$/, /^ATFCSD300000$/, /^ATFCSM[01]$/, /^ATIIA(?:03|09|15|17)$/];
export const dosModulos = (cmd) => DOS_MODULOS.some((r) => r.test(normalizar(cmd)));

export class ELMOficina extends ELM {
  enviar(cmd, opcoes = {}) {
    if (!dosModulos(cmd)) return super.enviar(cmd, opcoes);
    const tarefa = this.fila.then(() => this._agora(cmd, opcoes.timeout ?? 4000)); // a mesma fila do leitor principal: um comando por vez
    this.fila = tarefa.catch(() => {});
    return tarefa;
  }
}
