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
| 5 | Tocar em **Ler tudo** e esperar (1 a 3 min). |
| 6 | Opcional: **Câmbio ao vivo pela rede**, com motor ligado, freio de mão puxado e pé firme no freio, mexendo a alavanca N → D → N → R → N. |
| 7 | Tocar em **Copiar relatório** e colar na conversa com o Claude. |

Sem o carro: **Testar sem o carro (demonstração)**, ou abra o endereço com `?demo=1`. Com `?demo=clone`, a demonstração usa um adaptador que finge comandos. Com `?demo=cortado`, usa o clone do teste real (finge 5 de 6 comandos) e corta as respostas longas. Com `?demo=diag`, a tomada não mostra a rede do câmbio e ele só fala pelo diagnóstico (TP2.0). Na demonstração tudo é inventado.

## Versão 3: o teste do próprio adaptador

No teste real de 18/12/2026, o adaptador respondeu "OK" ao comando de escuta (ATMA) e não escutou nada. Um ELM327 de verdade fica escutando até ser interrompido. Clones baratos fazem isso: dizem "OK" e não executam. Por isso a versão 3 começa conferindo o adaptador, sempre com o motor (7E8) como referência e só com o pedido OBD de leitura 01 00.

| Comando | Como o site confere | Clone que finge |
|---|---|---|
| ATMA (escutar) | Escuta 0,4 s. | Responde "OK" na hora. |
| ATSH (endereço) | Pede 01 00 só ao câmbio (7E1). O motor não pode responder. | O motor responde: o pedido foi para todos. |
| ATCRA (filtro) | Pede 01 00 a todos, aceitando só 7E9. | O motor aparece mesmo assim. |
| ATCF/ATCM (máscara) | O mesmo filtro, pelo outro jeito. | O motor aparece mesmo assim. |
| ATCAF0 (modo cru) | Manda 02 01 00 montado à mão. A resposta deve vir com o byte de tamanho (06). | O motor não reconhece, ou o byte some. |
| ATKW (palavras-chave) | Deve mostrar "1:xx 2:xx". | Responde "OK". |

Os passos que dependem de um comando fingido são pulados, com o motivo escrito. Se o adaptador finge o ATMA mas cumpre o filtro e o modo cru, a escuta vai **de carona**: o pedido 01 00 sai com o filtro em 0x440 (depois 0x540), e o que o câmbio estiver mandando ao painel passa pelo filtro enquanto o adaptador espera.

## Versão 4: adaptador novo e câmbio ao vivo por qualquer caminho

**Só testar o adaptador** (cerca de 30 segundos, ignição ligada): roda só os 6 testes do adaptador e dá o veredito. Aprovado (cumpre os 6) = pode ficar com ele. Reprovado = finge comandos, e com ele o câmbio não vai ser lido de verdade. Se o adaptador tiver comandos ST (chip STN, como o OBDLink, ou compatível, como o vLinker), o site mostra o modelo do chip (STI e STDI, só leitura).

**Câmbio ao vivo** usa o caminho que funcionou no "Ler tudo":

| Caminho | Quando | O que lê |
|---|---|---|
| Rede | O câmbio aparece na escuta (0x440/0x540) | Alavanca, marcha, emergência, falha guardada, luz da embreagem |
| Diagnóstico TP2.0 | A tomada não mostra a rede do câmbio, mas o canal TP2.0 abriu | Até 4 blocos de medição (21 xx), em ciclo |
| Linha K | O câmbio respondeu pela linha K | Até 4 blocos de medição (21 xx), em ciclo |

O botão **Marcar** põe na linha do tempo o momento em que aparece "Falha no sistema" no painel. A linha do tempo vai para o relatório e para uma planilha (CSV). Só pedidos de leitura: sessão padrão (10 89), identificação (1A 9B) e blocos (21 xx), os mesmos do "Ler tudo".

## Versão 5: o câmbio acordou na linha K

No teste real de 22/12/2026, com o adaptador novo, o câmbio respondeu ao início da linha K no endereço 02 com as palavras-chave 6B 8F (KWP2000): está vivo e ligado ao pino 7 da tomada. Mas o pedido seguinte (identificação, 1A 9B) ficou sem resposta. A versão 5 tenta o que a ferramenta aberta kw1281test documenta para esse sintoma ("o início completa e o 1º pedido fica sem nada"):

| O quê | Como |
|---|---|
| Endereço do cabeçalho | Alguns módulos VW acordam num endereço e respondem em outro, o da norma SAE J2178 (injeção EDC16: 01 → 10; ABS MK60: 03 → 28). O site sonda 02 e depois 18 (câmbio na norma) com "manter conexão" (3E) e com a identificação (1A 9B), dentro dos 5 s que o módulo espera. |
| Sessão de diagnóstico | Antes das falhas e dos blocos: 10 89 (a da VW) e, se não, 10 81 (a padrão da norma). |
| Conferência do início | Se ninguém responder, espera o módulo largar a sessão (6 s) e repete o início com a conferência do adaptador ligada (ATKW1): diz se o fim do início veio. |

O câmbio ao vivo pela linha K usa o endereço e a sessão que funcionaram no "Ler tudo". Demonstrações: `?demo=voyage` (o carro real, com o câmbio respondendo no 18: hipótese) e `?demo=calado` (o que a versão 4 viu).

## Versão 3.1: resposta cortada vira AUSENTE

No teste real de 18/12/2026, o adaptador mandou só o começo da calibração do motor (o primeiro quadro, duas vezes) e a versão 3 mostrou esse pedaço ("032") como se fosse o valor inteiro. Na 3.1, mensagem longa que chega cortada (faltou quadro, ou quadro fora de ordem) não vira valor: o relatório diz AUSENTE e mostra o pedaço que chegou. Lista de falhas cortada também não aparece pela metade: o site avisa e pede para ler de novo.

## O que ele tenta ler

| Caminho | O que é | Resultado esperado |
|---|---|---|
| OBD padrão (7DF) | O mesmo que qualquer leitor genérico: falhas confirmadas, pendentes e permanentes, nome dos módulos, chassi, valores do motor. | Funciona em qualquer carro com OBD. Mostra se o câmbio responde no 7E9. |
| Sonda UDS (7E1 → 7E9) | Pergunta ao câmbio dados de identificação e falhas no padrão novo. | Pode não responder: o I-Motion é de 2014. |
| Escuta da rede (versão 2) | O adaptador só ouve a rede CAN (ATMA), uma faixa de IDs por vez, sem enviar nada. Procura as mensagens que o câmbio manda ao painel (0x440 e 0x540, formato da tabela pública opendbc `vw_pq.dbc`). | Mostra alavanca, marcha, modo de emergência e o aviso de "falha guardada", mesmo se o câmbio não atender diagnóstico. O formato é inferência até a alavanca bater com o que se fez. |
| Sonda VW TP2.0 (endereço 02) | Abre um canal só de leitura com o câmbio, como as ferramentas VW fazem: identificação, falhas e blocos de medição. | O ELM327 confirma pacotes devagar, então pode vir parcial. Tudo fica no log. |
| Motor pelos protocolos VW (versão 2) | Só a identificação do motor por UDS e por TP2.0 (endereço 01). | Diz qual caminho de diagnóstico o carro usa. |
| Linha K (versão 2; motor e 9600 na versão 3) | Início lento (5 baud) e KWP2000 só de leitura. Primeiro o motor (01), como prova de que a linha K e o endereço funcionam; depois o câmbio (02) a 10400 e, se não identificar, a 9600. | Se as palavras-chave forem 01 8A (KW1281), o ELM327 não fala: o caminho é um cabo KKL com VCDS-Lite. |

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
| `src/adaptador.js` | Teste do adaptador: o que ele cumpre e o que finge. |
| `src/transporte.js` | Web Serial por Bluetooth (Chrome Android). |
| `src/protocolo.js` | Traduz respostas: quadros CAN, falhas, valores. |
| `src/tp20.js` | Canal VW TP2.0 só de leitura. |
| `src/escuta.js` / `src/rede-vw.js` | Escuta da rede (ATMA ou de carona) e leitura das mensagens do câmbio. |
| `src/leitura.js` | Roteiro "Ler tudo" e o ao vivo. |
| `src/relatorio.js` / `src/codigos.js` | Relatório, pistas e descrições. |
| `src/demo-carro.js` | Carro de demonstração (dados inventados). |
