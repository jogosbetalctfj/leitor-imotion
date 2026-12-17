# Leitor I-Motion (só leitura)

Site para ler o módulo do câmbio automatizado **I-Motion (ASG)** com um adaptador **ELM327 Bluetooth** comum, direto do **Chrome no Android**. Não precisa instalar nada.

> **Este site só lê.** Nunca apaga falhas e não faz ajuste básico, purga, aprendizado (ponto de contato, grid), adaptação, codificação nem teste de atuadores. A trava fica em [`src/somente-leitura.js`](src/somente-leitura.js): todo comando passa por ela **antes** de sair do celular, e o que não é leitura é barrado.

## Como usar

| Passo | O que fazer |
|---|---|
| 1 | Parear o ELM327 no Bluetooth do Android (senha costuma ser 1234 ou 0000). |
| 2 | Fechar o Car Scanner (só um app usa o adaptador por vez). |
| 3 | Adaptador na tomada de diagnóstico, ignição ligada, motor desligado. |
| 4 | Abrir o site no Chrome (versão 137 ou mais nova), tocar em **Conectar** e escolher o adaptador. |
| 5 | Tocar em **Ler tudo** e esperar (1 a 2 min). |
| 6 | Opcional: **Câmbio ao vivo pela rede**, com motor ligado, freio de mão puxado e pé firme no freio, mexendo a alavanca N → D → N → R → N. |
| 7 | Tocar em **Copiar relatório** e colar na conversa com o Claude. |

Sem o carro: **Testar sem o carro (demonstração)**, ou abra o endereço com `?demo=1`. Na demonstração tudo é inventado.

## O que ele tenta ler

| Caminho | O que é | Resultado esperado |
|---|---|---|
| OBD padrão (7DF) | O mesmo que qualquer leitor genérico: falhas confirmadas, pendentes e permanentes, nome dos módulos, chassi, valores do motor. | Funciona em qualquer carro com OBD. Mostra se o câmbio responde no 7E9. |
| Sonda UDS (7E1 → 7E9) | Pergunta ao câmbio dados de identificação e falhas no padrão novo. | Pode não responder: o I-Motion é de 2014. |
| Escuta da rede (versão 2) | O adaptador só ouve a rede CAN (ATMA), uma faixa de IDs por vez, sem enviar nada. Procura as mensagens que o câmbio manda ao painel (0x440 e 0x540, formato da tabela pública opendbc `vw_pq.dbc`). | Mostra alavanca, marcha, modo de emergência e o aviso de "falha guardada", mesmo se o câmbio não atender diagnóstico. O formato é inferência até a alavanca bater com o que se fez. |
| Sonda VW TP2.0 (endereço 02) | Abre um canal só de leitura com o câmbio, como as ferramentas VW fazem: identificação, falhas e blocos de medição. | O ELM327 confirma pacotes devagar, então pode vir parcial. Tudo fica no log. |
| Motor pelos protocolos VW (versão 2) | Só a identificação do motor por UDS e por TP2.0 (endereço 01). | Diz qual caminho de diagnóstico o carro usa. |
| Linha K (versão 2) | Início lento (5 baud) no endereço 02 e KWP2000 só de leitura: identificação, falhas e blocos. | Se as palavras-chave forem 01 8A (KW1281), o ELM327 não fala: o caminho é um cabo KKL com VCDS-Lite. |

## Fato e inferência

- **Fato**: o que o carro respondeu, e as descrições SAE genéricas dos códigos.
- **Inferência**: a seção **Pistas** e qualquer conversão marcada "a conferir".
- **Ausente**: o que não veio aparece como AUSENTE. Nada é preenchido por estimativa.

## Privacidade

Nada vai para servidor. Os dados ficam no celular até você copiar ou baixar.

## Para quem mexe no código

```
node --test test/*.test.mjs
```

| Arquivo | Papel |
|---|---|
| `src/somente-leitura.js` | Lista fechada de comandos permitidos (a trava). |
| `src/elm.js` | Conversa com o ELM327, um comando por vez, com log. |
| `src/transporte.js` | Web Serial por Bluetooth (Chrome Android). |
| `src/protocolo.js` | Traduz respostas: quadros CAN, falhas, valores. |
| `src/tp20.js` | Canal VW TP2.0 só de leitura. |
| `src/escuta.js` / `src/rede-vw.js` | Escuta passiva da rede e leitura das mensagens do câmbio. |
| `src/leitura.js` | Roteiro "Ler tudo" e o ao vivo. |
| `src/relatorio.js` / `src/codigos.js` | Relatório, pistas e descrições. |
| `src/demo-carro.js` | Carro de demonstração (dados inventados). |
