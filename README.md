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

## Versão 7.2: o estado de cada falha e os blocos do câmbio Marelli

No 8º teste real (22/12/2026, 22:06 UTC, versão 7.1) a P175D passou de estado 20 para E0 logo depois da "Falha no sistema" no painel; a P0810 (21) e a P060A (25) ficaram iguais. O ao vivo usou a escolha automática e deixou de fora a pressão e os blocos que podem ser a posição da embreagem. A versão 7.2, só leitura como as outras:

| O quê | Como |
|---|---|
| Estado em palavras | Pela norma ISO 14230-3, os bits 6 e 5 do estado dizem a situação: 00 sem falha, 01 guardada, 10 pendente, 11 presente agora (a mesma leitura da biblioteca ecu_diagnostics). O bit 7 é o do aviso. Ex.: "P175D (estado E0: presente agora, aviso ligado)". Os bits 0 a 4 dependem do fabricante e ficam sem tradução. |
| Resumo do ao vivo | O relatório diz qual falha mudou de estado, entre quais releituras e com qual marca no meio. Falha que passou a "presente agora" vira pista: é a que acontece na hora. |
| Blocos do Marelli C348V | Quando a identificação é a do câmbio Marelli do I-Motion (peça 0C3 927 735), o site sugere 5, 7, 8, 10, 11, 22, 26 e 28: rotação e alavanca, pressão, correntes, números que podem ser a posição da embreagem e rotações (INFERÊNCIA sobre o que cada bloco mostra). Os outros câmbios seguem com a escolha automática. A pessoa ainda pode trocar. |

Demonstração: `?demo=marelli&auto=1` (identificação do câmbio real; P175D passa a presente 1 s depois do 1º engate, os outros estados como no carro).

## Versão 7.1: falhas e tensão relidas durante o ao vivo

No teste real da versão 7 (22/12/2026, 21:25 UTC) o câmbio deu a memória de falhas pelo pedido 18 00 FF 00: P060A, P0810 e P175D. No ao vivo, a "Falha no sistema" apareceu 3 a 6 s depois de cada engate (D e R), sem nada mudar nos blocos 4 a 9. A versão 7.1, só leitura como as outras:

| O quê | Como |
|---|---|
| Falhas no ao vivo | A cada 5 s, entre uma volta nos blocos e a outra, relê a memória de falhas com o mesmo pedido que funcionou no "Ler tudo". Cada mudança de falha ou de estado entra na linha do tempo como FALHAS, junto das marcas. |
| Tensão no ao vivo | No mesmo intervalo, lê a tensão na tomada (ATRV). Entra na linha do tempo quando muda 0,3 V ou mais; o relatório dá a menor e a maior. |
| Escolher os blocos | Os blocos que responderam viram botões: toque para pôr ou tirar. Até 8 (o site sugere 6). O campo de texto continua valendo. |
| Link com a lista | `?blocos=5,7,8,10` no endereço já deixa a lista escolhida depois de cada "Ler tudo", também no carro de verdade. Bloco que não respondeu fica de fora, com aviso. |
| Descrições | P060A (SAE: processador de monitoramento interno do módulo) e P175D (texto da VW no câmbio DSG: "embreagem 1 abre sem comando"; no I-Motion é INFERÊNCIA). |
| Fórmulas | 0x34 = Nm (b·0,02·a − a) e 0x4B = número de 16 bits, da mesma tabela do kw1281test. |

Demonstração: `?demo=marelli&auto=1&blocos=2,4,7,8,10,11` (as 3 falhas da v7, com o estado inventado mudando quando engata).

## Versão 7: memória de falhas, blocos com unidade e o ao vivo escolhido

No teste real da versão 6 (22/12/2026, 20:40 UTC) o câmbio respondeu no endereço 1A (o da faixa de câmbio da SAE J2178), depois da pausa. Ele se identificou como Magneti Marelli 0C3 927 735 D ("MARELLI C348V SQ200"), abriu a sessão 10 89 e deu os 12 blocos de medição. Só a memória de falhas não veio: o pedido da VW (18 02 FF 00) foi recusado com 7F 18 12 ("formato não suportado"). A versão 7 muda quatro coisas, todas só de leitura:

| O quê | Como |
|---|---|
| Memória de falhas | Se o 18 02 FF 00 for recusado, tenta os outros pedidos de LEITURA da norma ISO 14230-3, um por vez, e para no 1º que responder: 18 02 00 00, 18 00 FF 00, 18 00 00 00, 17 FF 00, 17 00 00 e 13. Se nenhum responder, a memória fica AUSENTE e o relatório diz qual foi a recusa de cada um. Apagar falhas (14) continua barrado na trava. |
| Blocos com unidade | Fórmulas da tabela pública de valores de medição da VW (a mesma do kw1281test): 0x0E vira bar, 0x18 vira A, 0x05 vira °C, 0x11 vira duas letras, 0x30 e 0x63 viram números. O que cada campo mede continua AUSENTE (sem o arquivo de rótulos da VW). O 0x25 segue sem fórmula. |
| Mais blocos | Lê do bloco 1 até o 64 e para depois de 4 sem resposta seguidos (a v6 parava no 12). |
| Ao vivo escolhido | Até 6 blocos. O site sugere 4 com unidade física e 2 com letras (alavanca e marcha); a pessoa pode digitar outros. Só valem os blocos que responderam no "Ler tudo". |

A 1ª tentativa agora chama o 02, o 1A e o 18, nessa ordem, ainda sem a pausa. Se o câmbio responder no 1A logo de cara, a busca em rodadas nem começa (e fica sabido que a pausa não era necessária). Também mudou: no modo 09 pela linha K, um texto com pedaço faltando (chassi, calibração, nome do módulo) vira AUSENTE, como já era no CAN. Demonstração (dados inventados, hipótese): `?demo=marelli` (o câmbio da v6, com as falhas aceitas no 18 00 FF 00). `&blocos=2,7,8` digita a lista do ao vivo.

## Versão 6: pausa depois do início, pergunta para todos e a faixa 18 a 1F

No teste real da versão 5 (22/12/2026, 19:50 UTC), o câmbio aceitou o início de novo, até o fim (conferência ATKW1 completa), e ficou calado aos 4 pedidos: 3E e 1A 9B, com 02 e com 18 no cabeçalho. Todos saíram logo depois do início. A versão 6 faz o mesmo e, se nada responder, uma busca em até 4 rodadas. Cada rodada fecha a conversa (ATPC), espera 6 s para o módulo largar, faz o início sozinho (ATSI, com a conferência ligada) e espera 0,5 s antes do 1º pedido, como o kw1281test faz (300 ms) "em hardware real". Para na 1ª resposta, positiva ou recusa:

| Rodada | Cabeçalho | Pedidos |
|---|---|---|
| 1 | 02 (o do início) | 3E, sessão 10 81 e 10 89, identificações 1A 9B, 1A 80, 1A 90 e 1A 91 |
| 2 | C1 33 F1 (para todos: quem responde diz o próprio endereço) e 18 | 3E e 10 81; no 18 também 1A 9B |
| 3 | 19, 1A, 1B e 1C | 3E |
| 4 | 1D, 1E, 1F e 10 | 3E |

O que achar vira o caminho do resto da leitura (identificação, sessão, falhas e blocos) e do câmbio ao vivo. Se o adaptador não aceitar o ATSI, o 1º pedido faz o início e a pausa vem logo depois dele. Também mudou: no "Só testar o adaptador", o pedido ao 7E1 espera até 10 s, porque no modo automático o ELM327 refaz a busca do protocolo antes do NO DATA (no carro real passou de 3 s e o teste deu "não deu para saber").

Se nenhuma rodada responder, o relatório diz isso e aponta os dois próximos passos: cabo KKL (USB) com o kw1281test num computador, que controla o tempo entre os bytes, ou escutar o scanner da oficina com um cabo Y. Demonstrações (dados inventados, hipóteses): `?demo=pausa` (o câmbio só responde com a pausa), `?demo=funcional` (responde no 1C e se revela à pergunta para todos) e `?demo=calado` (nada responde).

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
