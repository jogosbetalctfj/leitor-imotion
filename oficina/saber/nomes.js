// Os outros códigos genéricos da norma SAE J2012, em português: turbo, diesel, Arla, câmbio automático, híbrido, direção, acessórios e a conversa entre os módulos.
// É o NOME da falha, traduzido por nós, e não o diagnóstico. Os do motor mais comuns estão em ../falhas.js.
//
// Uma linha por peça: o primeiro código, uma letra por código seguido e o nome. "P0001 ofba Regulador…" são os códigos P0001 a P0004
// (a norma conta em hexadecimal: depois do P0A29 vem o P0A2A). Conferidos com listas públicas da norma em 23/12/2026.
const DEFEITO = {
  c: 'circuito com defeito', o: 'circuito aberto', f: 'fora do esperado', b: 'sinal baixo', a: 'sinal alto', i: 'sinal intermitente', m: 'sem sinal',
  d: 'não liga, ou responde fora do esperado', l: 'não desliga', e: 'defeito elétrico', A: 'não fecha', F: 'não abre', p: 'abaixo do limite', q: 'acima do limite',
};
const TABELA = `
P0001 ofba Regulador de volume de combustível
P0005 oba Válvula de corte de combustível A
P0008 ff Posição do motor (rotação e fase)
P0020 c Válvula do comando variável A
P0021 - Comando variável A adiantado demais
P0022 - Comando variável A atrasado demais
P0023 c Válvula do comando variável B
P0024 - Comando variável B adiantado demais
P0025 - Comando variável B atrasado demais
P0026 f Solenoide das válvulas de admissão
P0027 f Solenoide das válvulas de escape
P0028 f Solenoide das válvulas de admissão
P0029 f Solenoide das válvulas de escape
P0033 cba Válvula de alívio do turbo
P0039 f Válvula de alívio do turbo
P0040 - Sondas da frente dos bancos 1 e 2 trocadas: conectores invertidos
P0041 - Sondas de trás dos bancos 1 e 2 trocadas: conectores invertidos
P0042 cba Aquecedor da sonda
P0045 ofba Válvula que controla o turbo
P0049 - Turbina girando rápido demais
P0053 ccc Resistência do aquecedor da sonda
P0059 c Resistência do aquecedor da sonda
P0060 cc Resistência do aquecedor da sonda
P0062 cba Aquecedor da sonda
P0065 fba Bico injetor assistido por ar
P0069 - Pressão do coletor e do ar ambiente não combinam
P0070 cfbai Sensor de temperatura do lado de fora
P0075 cba Solenoide das válvulas de admissão
P0078 cb Solenoide das válvulas de escape
P0080 a Solenoide das válvulas de escape
P0081 cba Solenoide das válvulas de admissão
P0084 cba Solenoide das válvulas de escape
P0093 - Vazamento grande no sistema de combustível
P0094 - Vazamento pequeno no sistema de combustível
P0095 cfbai Sensor 2 de temperatura do ar
P0129 p Pressão do ar ambiente
P0148 - Erro na entrega de combustível
P0149 - Erro no ponto de injeção
P0168 q Temperatura do combustível
P0169 - Composição do combustível incorreta
P0176 cfba Sensor de composição do combustível (etanol)
P0185 cfbai Sensor B de temperatura do combustível
P0195 cfbai Sensor de temperatura do óleo do motor
P0213 c Bico de partida a frio 1
P0214 c Bico de partida a frio 2
P0215 c Solenoide que desliga o motor
P0216 c Controle do ponto de injeção
P0218 - Fluido do câmbio quente demais
P0239 c Sensor B de pressão do turbo
P0240 fba Sensor B de pressão do turbo
P0247 cfb Solenoide B da válvula de alívio do turbo
P0250 a Solenoide B da válvula de alívio do turbo
P0251 cfbai Dosagem da bomba injetora A
P0256 cfba Dosagem da bomba injetora B
P0260 i Dosagem da bomba injetora B
P0297 - Veículo passou da velocidade máxima
P0298 - Óleo do motor quente demais
P0315 - Sensor de rotação: a central ainda não aprendeu a variação
P0317 - Sensor de estrada ruim não encontrado
P0318 c Sensor A de estrada ruim
P0319 c Sensor B de estrada ruim
P0324 - Controle de detonação com erro
P0363 - Falha de combustão: a central cortou o combustível do cilindro
P0370 - Sinal de ponto A: circuito com defeito
P0371 - Sinal de ponto A: pulsos demais
P0372 - Sinal de ponto A: pulsos de menos
P0373 - Sinal de ponto A: pulsos intermitentes
P0374 - Sinal de ponto A: sem pulso
P0375 - Sinal de ponto B: circuito com defeito
P0376 - Sinal de ponto B: pulsos demais
P0377 - Sinal de ponto B: pulsos de menos
P0378 - Sinal de ponto B: pulsos intermitentes
P0379 - Sinal de ponto B: sem pulso
P0380 - Velas aquecedoras, circuito A: defeito
P0381 c Luz das velas aquecedoras no painel
P0382 - Velas aquecedoras, circuito B: defeito
P0385 cfbai Sensor B de rotação (CKP)
P0390 cfbai Sensor B de fase (CMP)
P0407 ba Sensor B da EGR
P0409 c Sensor A da EGR
P0412 c Válvula A do ar secundário
P0413 - Válvula A do ar secundário: circuito aberto
P0414 - Válvula A do ar secundário: circuito em curto
P0415 c Válvula B do ar secundário
P0416 - Válvula B do ar secundário: circuito aberto
P0417 - Válvula B do ar secundário: circuito em curto
P0418 c Controle A do ar secundário
P0419 c Controle B do ar secundário
P0422 - Catalisador principal abaixo da eficiência mínima
P0423 - Catalisador aquecido abaixo da eficiência mínima
P0424 - Catalisador aquecido não chega na temperatura
P0425 cfba Sensor de temperatura do catalisador
P0429 c Aquecedor do catalisador
P0432 - Catalisador principal abaixo da eficiência mínima
P0433 - Catalisador aquecido abaixo da eficiência mínima
P0434 - Catalisador aquecido não chega na temperatura
P0435 cfba Sensor de temperatura do catalisador
P0439 c Aquecedor do catalisador
P0447 - Respiro do vapor do tanque (cânister): circuito aberto
P0448 - Respiro do vapor do tanque (cânister): circuito em curto
P0449 c Válvula de respiro do cânister
P0450 cfbai Sensor de pressão do vapor do tanque
P0465 cfbai Sensor de fluxo da purga do cânister
P0470 cfbai Sensor de pressão do escapamento
P0475 cfbai Válvula de pressão do escapamento
P0483 - Eletroventilador: funcionamento sem lógica
P0484 - Eletroventilador: corrente alta demais
P0485 c Alimentação ou terra do eletroventilador
P0486 c Sensor B da EGR
P0487 cf Borboleta da EGR
P0489 b Válvula EGR
P0490 a Válvula EGR
P0491 -- Ar secundário no escapamento: vazão baixa
P0493 - Eletroventilador girando rápido demais
P0494 pq Velocidade do eletroventilador
P0496 - Purga do cânister: fluxo demais
P0497 - Purga do cânister: fluxo de menos
P0498 ba Válvula de respiro do cânister
P0510 c Interruptor de borboleta fechada
P0512 c Pedido de partida
P0513 - Chave não reconhecida pelo imobilizador
P0514 fcba Sensor de temperatura da bateria
P0518 if Controle da marcha lenta
P0525 f Atuador do piloto automático
P0526 cfmi Sensor de velocidade do eletroventilador
P0534 - Ar-condicionado sem gás
P0535 cfbai Sensor de temperatura do evaporador do ar-condicionado
P0540 cba Aquecedor A do ar de admissão
P0543 - Aquecedor A do ar de admissão: circuito aberto
P0544 cbacba Sensor de temperatura do escapamento
P0550 cfbai Sensor de pressão da direção hidráulica
P0555 cfbai Sensor de pressão do servofreio
P0564 c Botões do piloto automático A
P0565 c Botão do piloto automático (ligar)
P0566 c Botão do piloto automático (desligar)
P0567 c Botão do piloto automático (retomar)
P0568 c Botão do piloto automático (fixar)
P0569 c Botão do piloto automático (reduzir)
P0570 c Botão do piloto automático (acelerar)
P0572 ba Interruptor A do freio
P0574 q Piloto automático, velocidade do veículo
P0575 cba Entrada do piloto automático
P0578 - Botões do piloto automático A: sinal travado
P0579 f Botões do piloto automático A
P0580 ba Botões do piloto automático A
P0582 oba Vácuo do piloto automático
P0585 - Botões do piloto automático: sinais A e B não combinam
P0586 oba Respiro do piloto automático
P0589 c Botões do piloto automático B
P0590 - Botões do piloto automático B: sinal travado
P0591 fba Botões do piloto automático B
P0594 oba Atuador do piloto automático
P0597 oba Aquecedor da válvula termostática
P0608 - Saída A do sinal de velocidade da central: defeito
P0609 - Saída B do sinal de velocidade da central: defeito
P0610 - Central com as opções do veículo erradas
P0611 f Módulo dos bicos injetores
P0612 - Relé do módulo dos bicos injetores: defeito
P0613 - Processador do módulo do câmbio: defeito
P0614 - Módulos do motor e do câmbio não combinam
P0615 cba Relé do motor de partida
P0618 - Módulo do combustível alternativo: erro na memória que fica ligada
P0619 - Módulo do combustível alternativo: erro na memória
P0620 c Controle do alternador
P0621 c Alternador, fio da luz da bateria (L)
P0622 c Alternador, fio do campo (F)
P0623 c Luz da bateria no painel
P0624 c Luz da tampa do tanque no painel
P0625 ba Alternador, fio do campo (F)
P0630 - Chassi não gravado ou não combina (ECM/PCM)
P0631 - Chassi não gravado ou não combina (TCM)
P0632 - Hodômetro não gravado na central do motor
P0633 - Chave não cadastrada na central do motor
P0634 q Temperatura dentro do módulo
P0635 cba Controle da direção hidráulica
P0639 f Borboleta eletrônica
P0640 c Aquecedor do ar de admissão
P0642 ba Tensão de referência dos sensores (5 V), A
P0644 c Conversa da central com o painel
P0646 ba Relé do compressor do ar-condicionado
P0648 c Luz do imobilizador no painel
P0649 c Luz do piloto automático no painel
P0652 ba Tensão de referência dos sensores (5 V), B
P0654 c Saída do sinal de rotação
P0655 c Luz de motor quente no painel
P0656 c Saída do sinal de nível do tanque
P0657 oba Alimentação dos atuadores, A
P0660 obaoba Válvula do coletor de admissão variável
P0666 cfba Sensor de temperatura dentro do módulo
P0670 c Módulo das velas aquecedoras
P0671 c Vela aquecedora do cilindro 1
P0672 c Vela aquecedora do cilindro 2
P0673 c Vela aquecedora do cilindro 3
P0674 c Vela aquecedora do cilindro 4
P0675 c Vela aquecedora do cilindro 5
P0676 c Vela aquecedora do cilindro 6
P0677 c Vela aquecedora do cilindro 7
P0678 c Vela aquecedora do cilindro 8
P0679 c Vela aquecedora do cilindro 9
P0680 c Vela aquecedora do cilindro 10
P0681 c Vela aquecedora do cilindro 11
P0682 c Vela aquecedora do cilindro 12
P0683 cf Conversa entre o módulo das velas aquecedoras e a central
P0689 b Relé principal da central, retorno
P0690 a Relé principal da central, retorno
P0691 ba Eletroventilador 1
P0693 ba Eletroventilador 2
P0695 ba Eletroventilador 3
P0697 oba Tensão de referência dos sensores (5 V), C
P0704 c Interruptor da embreagem
P0707 bai Sensor da posição da alavanca (P, R, N, D)
P0711 fbai Sensor A de temperatura do fluido do câmbio
P0718 i Sensor A de rotação de entrada do câmbio
P0719 b Interruptor B do freio
P0723 i Sensor de rotação de saída do câmbio
P0724 a Interruptor B do freio
P0726 fmi Rotação do motor que chega ao câmbio
P0729 - Marcha 6 com relação errada: patina ou não engata
P0736 - Ré com relação errada: patina ou não engata
P0737 cba Saída do sinal de rotação do módulo do câmbio
P0740 odlei Embreagem do conversor de torque
P0745 cdlei Solenoide A de pressão do câmbio
P0750 cdlei Solenoide A de troca de marcha
P0755 cdlei Solenoide B de troca de marcha
P0760 cdlei Solenoide C de troca de marcha
P0765 cdlei Solenoide D de troca de marcha
P0770 cdlei Solenoide E de troca de marcha
P0775 cdlei Solenoide B de pressão do câmbio
P0780 - Erro na troca de marcha
P0781 - Troca da 1ª para a 2ª com defeito
P0782 - Troca da 2ª para a 3ª com defeito
P0783 - Troca da 3ª para a 4ª com defeito
P0784 - Troca da 4ª para a 5ª com defeito
P0785 cfbai Solenoide do tempo da troca de marcha
P0790 c Botão Normal ou Esporte do câmbio
P0791 cfmi Sensor A de rotação do eixo intermediário do câmbio
P0795 cdlei Solenoide C de pressão do câmbio
P0800 - Caixa de transferência (4x4) pediu para acender a luz da injeção
P0801 c Trava da ré
P0802 o Pedido do câmbio para acender a luz da injeção
P0803 c Solenoide do salto da 1ª para a 4ª
P0804 c Luz do salto da 1ª para a 4ª
P0811 - Embreagem patinando demais
P0812 c Entrada do sinal de ré
P0813 c Saída do sinal de ré
P0814 c Marcha mostrada no painel
P0815 c Interruptor de subir marcha
P0816 c Interruptor de descer marcha
P0817 c Bloqueio da partida
P0818 c Interruptor que desliga a transmissão
P0819 - Botões de marcha não combinam com a posição da alavanca
P0820 c Sensor de posição da alavanca
P0821 c Posição da alavanca, eixo X
P0822 c Posição da alavanca, eixo Y
P0823 i Posição da alavanca, eixo X
P0824 i Posição da alavanca, eixo Y
P0825 c Interruptor de empurrar e puxar da alavanca
P0826 cba Interruptor de subir e descer marcha
P0829 - Troca da 5ª para a 6ª com defeito
P0830 cba Interruptor A do pedal da embreagem
P0833 cba Interruptor B do pedal da embreagem
P0836 cfba Interruptor da tração 4x4
P0840 cfbai Sensor A de pressão do fluido do câmbio
P0845 cfbai Sensor B de pressão do fluido do câmbio
P0850 cba Interruptor de P e N
P0853 cba Interruptor de D
P0856 cfba Sinal do controle de tração
P0860 cba Conversa com o módulo da alavanca
P0863 cfba Conversa com o módulo do câmbio
P0867 fpq Pressão do fluido do câmbio
P0870 cfbai Sensor C de pressão do fluido do câmbio
P0875 cfbai Sensor D de pressão do fluido do câmbio
P0880 cfbai Alimentação do módulo do câmbio
P0885 oba Relé do módulo do câmbio, comando
P0888 cf Relé do módulo do câmbio, retorno
P0890 bai Relé do módulo do câmbio, retorno
P0893 - Duas marchas engatadas ao mesmo tempo
P0894 - Câmbio patinando
P0895 - Troca de marcha rápida demais
P0896 - Troca de marcha demorada demais
P0897 - Fluido do câmbio vencido
P0898 ba Pedido do câmbio para acender a luz da injeção
P0920 ofba Atuador das marchas à frente
P0924 ofba Atuador da ré
P0928 of Trava da alavanca do câmbio
P0930 ba Trava da alavanca do câmbio
P0932 cfbai Sensor de pressão do óleo do câmbio
P0937 cfb Sensor de temperatura do óleo do câmbio
P0940 ai Sensor de temperatura do óleo do câmbio
P0942 - Unidade hidráulica do câmbio: defeito
P0943 - Bomba do óleo do câmbio liga em intervalos curtos demais
P0950 cfbai Comando do câmbio automatizado
P0955 cfbai Modo do câmbio automatizado
P0960 ofba Solenoide A de pressão do câmbio, comando
P0964 ofba Solenoide B de pressão do câmbio, comando
P0968 of Solenoide C de pressão do câmbio, comando
P0970 ba Solenoide C de pressão do câmbio, comando
P0972 fba Solenoide A de troca de marcha, comando
P0975 fba Solenoide B de troca de marcha, comando
P0978 fb Solenoide C de troca de marcha, comando
P0980 a Solenoide C de troca de marcha, comando
P0981 fba Solenoide D de troca de marcha, comando
P0984 fba Solenoide E de troca de marcha, comando
P0987 cfb Sensor E de pressão do fluido do câmbio
P0990 ai Sensor E de pressão do fluido do câmbio
P0992 cfbai Sensor F de pressão do fluido do câmbio
P0997 fba Solenoide F de troca de marcha, comando
P0A00 cfpqi Temperatura da água da eletrônica do motor elétrico
P0A05 oba Bomba de água da eletrônica do motor elétrico
P0A08 cb Conversor da bateria grande para a de 12 V
P0A0A cfbai Trava de segurança da alta tensão
P0A0F - O motor a combustão não ligou, no híbrido
P0A10 aoba Conversor da bateria grande para a de 12 V
P0A14 oba Coxim ativo do motor
P0A17 cfb Sensor de torque do motor elétrico
P0A1A - Módulo do gerador com defeito
P0A1B - Módulo do motor elétrico A com defeito
P0A1C - Módulo do motor elétrico B com defeito
P0A1D - Módulo do sistema híbrido com defeito
P0A1E - Módulo do motor de partida e gerador com defeito
P0A1F - Módulo da bateria grande com defeito
P0A20 ai Sensor de torque do motor elétrico
P0A22 cfbai Sensor de torque do gerador
P0A27 cba Desligamento da bateria grande
P0A2A cfbai Sensor de temperatura do motor elétrico A
P0A2F - Motor elétrico A quente demais
P0A30 cfbai Sensor de temperatura do motor elétrico B
P0A35 - Motor elétrico B quente demais
P0A36 cfbai Sensor de temperatura do gerador
P0A3B - Gerador quente demais
P0A3C - Inversor do motor elétrico A quente demais
P0A3D - Inversor do motor elétrico B quente demais
P0A3E - Inversor do gerador quente demais
P0A3F cfbai Sensor de posição do motor elétrico A
P0A44 - Motor elétrico A acima da rotação
P0A45 cfbai Sensor de posição do motor elétrico B
P0A4A - Motor elétrico B acima da rotação
P0A4B cfbai Sensor de posição do gerador
P0A50 - Gerador acima da rotação
P0A51 cfba Sensor de corrente do motor elétrico A
P0A55 cfba Sensor de corrente do motor elétrico B
P0A59 cfba Sensor de corrente do gerador
P0A5D cba Motor elétrico A, corrente da fase U
P0A60 cba Motor elétrico A, corrente da fase V
P0A63 cba Motor elétrico A, corrente da fase W
P0A66 cba Motor elétrico B, corrente da fase U
P0A69 cba Motor elétrico B, corrente da fase V
P0A6C cba Motor elétrico B, corrente da fase W
P0A6F cba Gerador, corrente da fase U
P0A72 cba Gerador, corrente da fase V
P0A75 cba Gerador, corrente da fase W
P0A78 f Inversor do motor elétrico A
P0A79 f Inversor do motor elétrico B
P0A7A f Inversor do gerador
P0A7B - O módulo da bateria grande pediu para acender a luz
P0A7C - Eletrônica do motor elétrico quente demais
P0A7D - Bateria grande com carga baixa
P0A7E - Bateria grande quente demais
P0A7F - Bateria grande desgastada
P0A80 - Bateria grande no fim da vida: a central pede a troca
P0A81 odlba Ventilador 1 da bateria grande
P0A86 cfbai Sensor de corrente do módulo de 14 V
P0A8B fipqf Tensão do módulo de 14 V
P0A90 f Motor elétrico A
P0A91 f Motor elétrico B
P0A92 f Gerador do híbrido
P0A93 f Arrefecimento do inversor
P0A94 f Conversor da bateria grande para a de 12 V
P0A95 - Fusível de alta tensão
P0A96 odlba Ventilador 2 da bateria grande
P0A9B cfbai Sensor A de temperatura da bateria grande
P0AA0 cFA Contator positivo da bateria grande
P0AA3 cFA Contator negativo da bateria grande
P0AA6 - Alta tensão com fuga: o isolamento caiu
P0AA7 cfbai Sensor de isolamento da alta tensão
P0AAC cfbai Sensor A de temperatura do ar da bateria grande
P0AB1 cfbai Sensor B de temperatura do ar da bateria grande
P0AB6 oba Coxim ativo B do motor
P0AB9 f Sistema híbrido
P0ABA cfbai Sensor A de tensão da bateria grande
P0ABF cfbai Sensor A de corrente da bateria grande
P0AC4 - O módulo do sistema híbrido pediu para acender a luz
P0AC5 cfbai Sensor B de temperatura da bateria grande
P0ACA cfbai Sensor C de temperatura da bateria grande
P0ACF odlba Ventilador 3 da bateria grande
P0AD4 - Ventilação da bateria grande: ar de menos
P0AD5 ofba Válvula de ar A da bateria grande
P0AD9 ofba Contator positivo da bateria grande, comando
P0ADD ofba Contator negativo da bateria grande, comando
P0AE1 cFA Contator de pré-carga da bateria grande
P0AE4 cfba Contator de pré-carga da bateria grande, comando
P0AE8 cfbai Sensor D de temperatura da bateria grande
P0AED cfbai Sensor de temperatura do inversor A
P0AF2 cfbai Sensor de temperatura do inversor B
P0AF7 - Módulo de 14 V quente demais por dentro
P0AF8 fipq Tensão da bateria grande
P0AFC - Módulo dos sensores da bateria grande com defeito
P0AFD - Bateria grande fria demais
P2000 -- Catalisador de NOx abaixo da eficiência mínima
P2002 -- Filtro de partículas (DPF) abaixo da eficiência mínima
P2004 AAFFob Borboletas do coletor de admissão variável
P2010 aoba Borboletas do coletor de admissão variável
P2014 cfbaic Posição das borboletas do coletor variável
P2020 fbai Posição das borboletas do coletor variável
P2024 cfbai Sensor de temperatura do vapor do tanque
P2029 - Aquecedor a combustível desligado
P2030 f Aquecedor a combustível
P2031 cbacba Sensor de temperatura do escapamento
P2037 cfb Sensor de pressão do ar que injeta o Arla
P203A cfba Sensor de nível do Arla
P203F - Nível de Arla baixo demais
P2040 ai Sensor de pressão do ar que injeta o Arla
P2042 cfbai Sensor de temperatura do Arla
P2047 oba Injetor de Arla
P204F f Sistema do Arla
P2050 obaobaoba Injetor de Arla
P2059 o Bomba de ar que injeta o Arla
P2060 ba Bomba de ar que injeta o Arla
P2062 oba Alimentação de Arla
P2065 cfbai Sensor B de nível do tanque
P2070 AF Válvula do coletor de admissão variável
P2075 cfbai Posição da válvula do coletor variável
P207F f Qualidade do Arla
P2080 fifififi Sensor de temperatura do escapamento
P2092 ba Válvula do comando variável A
P2094 ba Válvula do comando variável B
P2098 - Mistura pobre depois do catalisador
P2099 - Mistura rica depois do catalisador
P20A1 f Válvula de limpeza do Arla
P20B9 ofba Aquecedor A do Arla
P20BD ofba Aquecedor B do Arla
P20E8 pq Pressão do Arla
P20EE - Catalisador do Arla (SCR) abaixo da eficiência mínima
P20EF - Pré-catalisador do Arla (SCR) abaixo da eficiência mínima
P20F4 pq Consumo de Arla
P2107 - Processador da borboleta eletrônica: defeito
P2108 f Módulo da borboleta eletrônica
P2109 f Borboleta ou pedal, sensor A, fim de curso fechado
P2113 f Borboleta ou pedal, sensor B, fim de curso fechado
P2114 f Borboleta ou pedal, sensor C, fim de curso fechado
P2115 f Borboleta ou pedal, sensor D, fim de curso fechado
P2116 f Borboleta ou pedal, sensor E, fim de curso fechado
P2117 f Borboleta ou pedal, sensor F, fim de curso fechado
P2130 cfbai Posição da borboleta ou do pedal, sensor F
P2139 - Borboleta ou pedal: os sensores D e F não combinam
P2140 - Borboleta ou pedal: os sensores E e F não combinam
P2141 ba Borboleta da EGR
P2143 oba Ventilação da EGR
P2146 oba Alimentação dos bicos injetores, grupo A
P2149 o Alimentação dos bicos injetores, grupo B
P2150 ba Alimentação dos bicos injetores, grupo B
P2152 oba Alimentação dos bicos injetores, grupo C
P2155 oba Alimentação dos bicos injetores, grupo D
P2158 cf Sensor B de velocidade
P2160 bi Sensor B de velocidade
P2162 - Sensores A e B de velocidade não combinam
P2163 f Borboleta ou pedal, sensor A, fim de curso aberto
P2164 f Borboleta ou pedal, sensor B, fim de curso aberto
P2165 f Borboleta ou pedal, sensor C, fim de curso aberto
P2166 f Borboleta ou pedal, sensor D, fim de curso aberto
P2167 f Borboleta ou pedal, sensor E, fim de curso aberto
P2168 f Borboleta ou pedal, sensor F, fim de curso aberto
P2169 o Solenoide de alívio da pressão do escapamento
P2170 ba Solenoide de alívio da pressão do escapamento
P2172 - Borboleta eletrônica: ar demais, de repente
P2173 - Borboleta eletrônica: ar demais
P2174 - Borboleta eletrônica: ar de menos, de repente
P2175 - Borboleta eletrônica: ar de menos
P2179 - Mistura pobre fora da marcha lenta
P2180 - Mistura rica fora da marcha lenta
P2181 f Sistema de arrefecimento
P2182 cfbai Sensor 2 de temperatura da água
P2189 - Mistura pobre na marcha lenta
P2190 - Mistura rica na marcha lenta
P2191 - Mistura pobre com o motor em esforço
P2192 - Mistura rica com o motor em esforço
P2193 - Mistura pobre com o motor em esforço
P2194 - Mistura rica com o motor em esforço
P2197 - Sonda travada em mistura pobre
P2198 - Sonda travada em mistura rica
P2199 - Sensores 1 e 2 de temperatura do ar não combinam
P2200 cfbai Sensor de NOx
P2205 obacf Aquecedor do sensor de NOx
P2210 bai Aquecedor do sensor de NOx
P2213 cfbai Sensor de NOx
P2218 ob Aquecedor do sensor de NOx
P2220 acfbai Aquecedor do sensor de NOx
P2226 cfba Sensor de pressão do ar ambiente
P2230 i Sensor de pressão do ar ambiente
P2231 cccccc Sinal da sonda em curto com o aquecedor
P2237 oba Sonda de banda larga, corrente positiva
P2240 oba Sonda de banda larga, corrente positiva
P2243 ofbaofb Sonda de banda larga, tensão de referência
P2250 a Sonda de banda larga, tensão de referência
P2251 obaoba Sonda de banda larga, corrente negativa
P2257 ba Controle A do ar secundário
P2259 b Controle B do ar secundário
P2260 a Controle B do ar secundário
P2261 - Válvula de alívio do turbo: defeito mecânico
P2262 - Turbo sem pressão: defeito mecânico
P2263 f Pressão do turbo
P2264 cfbai Sensor de água no combustível
P2269 - Água no combustível
P2272 - Sonda travada em mistura pobre
P2273 - Sonda travada em mistura rica
P2274 - Sonda travada em mistura pobre
P2275 - Sonda travada em mistura rica
P2276 - Sonda travada em mistura pobre
P2277 - Sonda travada em mistura rica
P2278 - Terceiras sondas dos bancos 1 e 2 trocadas: conectores invertidos
P2280 - Entre o filtro de ar e o MAF: passagem fechada ou ar entrando
P2281 - Ar entrando entre o MAF e a borboleta
P2282 - Ar entrando entre a borboleta e as válvulas
P2283 cfbai Sensor da pressão que comanda os bicos
P2288 q Pressão que comanda os bicos
P2289 - Pressão que comanda os bicos: alta com o motor desligado
P2290 p Pressão que comanda os bicos
P2291 - Pressão que comanda os bicos: baixa na partida
P2292 - Pressão que comanda os bicos: instável
P2293 fcba Regulador 2 de pressão do combustível
P2297 -- Sonda fora da faixa ao tirar o pé
P2299 - Freio e acelerador apertados ao mesmo tempo
P2300 ba Bobina A, comando da central
P2302 c Bobina A, lado da vela
P2303 ba Bobina B, comando da central
P2305 c Bobina B, lado da vela
P2306 ba Bobina C, comando da central
P2308 c Bobina C, lado da vela
P2309 b Bobina D, comando da central
P2310 a Bobina D, comando da central
P2311 c Bobina D, lado da vela
P2312 ba Bobina E, comando da central
P2314 c Bobina E, lado da vela
P2315 ba Bobina F, comando da central
P2317 c Bobina F, lado da vela
P2318 ba Bobina G, comando da central
P2320 c Bobina G, lado da vela
P2321 ba Bobina H, comando da central
P2323 c Bobina H, lado da vela
P2324 ba Bobina I, comando da central
P2326 c Bobina I, lado da vela
P2327 ba Bobina J, comando da central
P2329 c Bobina J, lado da vela
P2330 ba Bobina K, comando da central
P2332 c Bobina K, lado da vela
P2333 ba Bobina L, comando da central
P2335 c Bobina L, lado da vela
P2336 - Cilindro 1 batendo pino acima do limite
P2337 - Cilindro 2 batendo pino acima do limite
P2338 - Cilindro 3 batendo pino acima do limite
P2339 - Cilindro 4 batendo pino acima do limite
P2340 - Cilindro 5 batendo pino acima do limite
P2341 - Cilindro 6 batendo pino acima do limite
P2342 - Cilindro 7 batendo pino acima do limite
P2343 - Cilindro 8 batendo pino acima do limite
P2344 - Cilindro 9 batendo pino acima do limite
P2345 - Cilindro 10 batendo pino acima do limite
P2346 - Cilindro 11 batendo pino acima do limite
P2347 - Cilindro 12 batendo pino acima do limite
P2400 obaofbai Bomba que testa vazamento do tanque
P2408 cf Sensor da tampa do tanque
P2410 bai Sensor da tampa do tanque
P2413 f Sistema da EGR
P2414 -- Sonda: erro na amostra do escapamento
P2416 - Sondas 2 e 3 do banco 1 trocadas: conectores invertidos
P2417 - Sondas 2 e 3 do banco 2 trocadas: conectores invertidos
P2418 - Válvula de troca do cânister: circuito aberto
P2419 b Válvula de troca do cânister
P2420 a Válvula de troca do cânister
P2421 AF Válvula de respiro do cânister
P2423 -- Catalisador de hidrocarboneto abaixo da eficiência mínima
P2425 oba Válvula de arrefecimento da EGR
P2428 qq Temperatura do escapamento
P2430 cfbaicfbai Sensor do ar secundário
P2440 AFAF Válvula do ar secundário
P2444 l Bomba do ar secundário
P2445 - Bomba do ar secundário: não liga
P2446 l Bomba do ar secundário
P2447 - Bomba do ar secundário: não liga
P244A pq Diferença de pressão no filtro de partículas (DPF)
P2452 cfbai Sensor de pressão do filtro de partículas (DPF)
P2458 - Limpeza do filtro de partículas (DPF) demorada demais
P2459 - Limpeza do filtro de partículas (DPF) frequente demais
P2463 - Filtro de partículas (DPF) com fuligem demais
P2464 pq Diferença de pressão no segundo filtro de partículas
P2500 ba Alternador, fio da luz da bateria (L)
P2502 cba Tensão do sistema de carga
P2505 cfbai Alimentação da central
P2510 fi Relé principal da central, retorno
P2512 oba Pedido do gravador de dados (caixa-preta)
P2515 cfba Sensor B de pressão do ar-condicionado
P2519 c Pedido A do ar-condicionado
P2520 ba Pedido A do ar-condicionado
P2522 cba Pedido B do ar-condicionado
P2525 cfbai Sensor de pressão do reservatório de vácuo
P2530 cba Chave de ignição, posição ligada
P2533 cba Chave de ignição, posição ligada ou partida
P2536 cba Chave de ignição, posição acessórios
P2539 c Sensor da linha de baixa pressão do combustível
P2540 fbai Sensor da linha de baixa pressão do combustível
P2544 cfba Pedido A de redução de força
P2548 cf Pedido B de redução de força
P2550 ba Pedido B de redução de força
P2552 cfba Corte de aceleração ou de combustível
P2556 cfba Sensor de nível da água do motor
P2560 p Nível da água do motor
P2561 - O módulo do ar-condicionado pediu para acender a luz da injeção
P2562 cfbai Sensor de posição do controle do turbo
P2567 cfb Sensor do catalisador de ozônio
P2570 aicfbai Sensor do catalisador de ozônio
P2577 - Catalisador de ozônio abaixo da eficiência mínima
P2600 ofba Bomba elétrica de água
P2604 fo Aquecedor A do ar de admissão
P2606 fba Aquecedor B do ar de admissão
P2609 f Aquecedor do ar de admissão
P2610 f Relógio interno da central
P2611 oba Válvula de distribuição do ar-condicionado
P2614 oba Saída do sinal de fase
P2617 oba Saída do sinal de rotação do virabrequim
P2620 oba Saída do sinal de posição da borboleta
P2623 oba Regulador da pressão que comanda os bicos
P2626 obao Sonda de banda larga, ajuste de corrente
P2630 ba Sonda de banda larga, ajuste de corrente
P2632 oba Bomba de combustível B, comando
P2635 f Bomba de combustível A, vazão
P2636 f Bomba de combustível B, vazão
P2637 cfb Resposta A da redução de força
P2640 a Resposta A da redução de força
P2641 cfba Resposta B da redução de força
P2645 o Atuador A do balancim variável, comando
P2646 dl Atuador A do balancim variável
P2648 ba Atuador A do balancim variável, comando
P2650 o Atuador B do balancim variável, comando
P2651 dl Atuador B do balancim variável
P2653 ba Atuador B do balancim variável, comando
P2655 o Atuador A do balancim variável, comando
P2656 dl Atuador A do balancim variável
P2658 ba Atuador A do balancim variável, comando
P2660 o Atuador B do balancim variável, comando
P2661 dl Atuador B do balancim variável
P2663 ba Atuador B do balancim variável, comando
P2665 oba Válvula de corte de combustível B
P2668 c Luz do modo de combustível no painel
P2669 o Alimentação dos atuadores, B
P2670 ba Alimentação dos atuadores, B
P2700 f Conjunto A de discos do câmbio, tempo de acoplar
P2701 f Conjunto B de discos do câmbio, tempo de acoplar
P2702 f Conjunto C de discos do câmbio, tempo de acoplar
P2703 f Conjunto D de discos do câmbio, tempo de acoplar
P2704 f Conjunto E de discos do câmbio, tempo de acoplar
P2705 f Conjunto F de discos do câmbio, tempo de acoplar
P2706 cdle Solenoide F de troca de marcha
P2710 i Solenoide F de troca de marcha
P2711 - A marcha soltou sozinha
P2712 - Vazamento na unidade hidráulica do câmbio
P2713 cdlei Solenoide D de pressão do câmbio
P2718 - Solenoide D de pressão do câmbio, comando: circuito aberto
P2719 f Solenoide D de pressão do câmbio, comando
P2720 ba Solenoide D de pressão do câmbio, comando
P2722 cdlei Solenoide E de pressão do câmbio
P2727 - Solenoide E de pressão do câmbio, comando: circuito aberto
P2728 fb Solenoide E de pressão do câmbio, comando
P2730 a Solenoide E de pressão do câmbio, comando
P2731 cdlei Solenoide F de pressão do câmbio
P2736 ofba Solenoide F de pressão do câmbio, comando
P2740 cfbai Sensor B de temperatura do fluido do câmbio
P2745 cfmi Sensor B de rotação do eixo intermediário do câmbio
P2749 c Sensor C de rotação do eixo intermediário do câmbio
P2750 fmi Sensor C de rotação do eixo intermediário do câmbio
P2753 oba Radiador do fluido do câmbio
P2756 cdle Solenoide de pressão da embreagem do conversor de torque
P2760 iofab Solenoide de pressão da embreagem do conversor de torque
P2765 cfmi Sensor B de rotação de entrada do câmbio
P2769 b Embreagem do conversor de torque
P2770 a Embreagem do conversor de torque
P2771 cfba Interruptor da tração 4x4 reduzida
P2775 fbai Interruptor de subir marcha
P2779 f Interruptor de descer marcha
P2780 bai Interruptor de descer marcha
P2783 q Temperatura do conversor de torque
P2784 - Sensores A e B de rotação de entrada do câmbio não combinam
P2785 q Temperatura do atuador da embreagem
P2786 q Temperatura do atuador das marchas
P2787 q Temperatura da embreagem
P2788 - Câmbio automatizado no limite do aprendizado
P2789 - Embreagem no limite do aprendizado
P2790 cba Movimento de seleção da marcha
P2793 cba Movimento de engate da marcha
P2A00 ffffff Sonda lambda
`;

export const OUTROS_NOMES = {};
for (const linha of TABELA.trim().split('\n')) {
  const [, inicio, letras, nome] = linha.match(/^(\S{5}) (\S+) (.+)$/);
  [...letras].forEach((letra, i) => {
    const codigo = inicio.slice(0, 3) + (parseInt(inicio.slice(3), 16) + i).toString(16).toUpperCase().padStart(2, '0');
    if (OUTROS_NOMES[codigo]) throw new Error(`código repetido: ${codigo}`);
    OUTROS_NOMES[codigo] = letra === '-' ? nome : `${nome}: ${DEFEITO[letra]}`;
  });
}

// ---------- a conversa entre os módulos (códigos U) ----------
const guardar = (codigo, nome) => {
  if (OUTROS_NOMES[codigo]) throw new Error(`código repetido: ${codigo}`);
  OUTROS_NOMES[codigo] = nome;
};

// Os fios da rede. Cada uma ocupa nove códigos: a rede, a resposta, três do fio +, três do fio − e os dois em curto.
[['U0001', 'Rede CAN de alta velocidade'], ['U0010', 'Rede CAN de média velocidade'], ['U0019', 'Rede CAN de baixa velocidade'],
  ['U0028', 'Rede de bordo A'], ['U0037', 'Rede de bordo B'], ['U0046', 'Rede de bordo C'], ['U0055', 'Rede de bordo D'], ['U0064', 'Rede de bordo E']].forEach(([inicio, nome]) => {
  const n = Number(inicio.slice(1)); // esta parte da lista é contada em decimal
  const c = (i) => `U${String(n + i).padStart(4, '0')}`;
  if (inicio !== 'U0001') guardar(c(0), `${nome}: comunicação`); // o U0001 já está na lista do leitor principal
  guardar(c(1), `${nome}: fora do esperado`);
  ['fio +', 'fio −'].forEach((fio, f) => ['circuito aberto', 'sinal baixo', 'sinal alto'].forEach((d, i) => guardar(c(2 + 3 * f + i), `${nome}, ${fio}: ${d}`)));
  guardar(c(8), `${nome}: um fio em curto com o outro`);
});
guardar('U0073', 'Módulo desligou a própria comunicação com a rede');

// Quem sumiu da conversa. O número depois do código = quantos iguais em seguida (A, B, C…).
`U0102 a caixa de transferência (4x4)
U0103 o módulo da alavanca do câmbio
U0104 o módulo do piloto automático
U0105 o módulo dos bicos injetores
U0106 o módulo das velas aquecedoras
U0107 o módulo da borboleta eletrônica
U0108 o módulo do combustível alternativo
U0109 o módulo da bomba de combustível
U0110 o módulo do motor elétrico
U0111 2 o módulo da bateria grande
U0114 o módulo da tração 4x4
U0115 a segunda central do motor
U0121 o módulo do ABS
U0122 o módulo do controle de estabilidade
U0123 o sensor de guinada
U0124 o sensor de aceleração lateral
U0125 o sensor de aceleração de vários eixos
U0126 o sensor do ângulo do volante
U0127 o módulo da pressão dos pneus
U0128 o módulo do freio de estacionamento
U0129 o módulo do freio
U0130 o módulo do esforço da direção
U0131 o módulo da direção assistida
U0132 o módulo da altura da suspensão
U0140 o módulo da carroceria
U0141 5 o módulo da carroceria
U0146 5 a central da rede (gateway)
U0151 o módulo do airbag
U0152 o airbag lateral esquerdo
U0153 o airbag lateral direito
U0154 o sensor de ocupação do banco
U0155 o painel de instrumentos
U0156 2 o mostrador de informações
U0158 o projetor do para-brisa
U0159 o módulo do sensor de estacionamento
U0160 o módulo do aviso sonoro
U0161 a bússola
U0162 a tela do navegador
U0163 o módulo do navegador
U0164 o módulo do ar-condicionado
U0165 o módulo do ar-condicionado traseiro
U0166 o módulo do aquecedor auxiliar
U0167 o imobilizador
U0168 o módulo do alarme
U0169 o módulo do teto solar
U0170 10 o sensor do airbag
U0180 o módulo da iluminação automática
U0181 o módulo da altura dos faróis
U0182 o módulo das luzes da frente
U0183 o módulo das luzes de trás
U0184 o rádio
U0185 o módulo da antena
U0186 o amplificador de som
U0193 2 o módulo de áudio
U0197 o módulo do telefone
U0198 o módulo de telemática
U0199 7 o módulo da porta
U0206 a capota
U0207 o módulo do teto móvel
U0208 4 o módulo do banco
U0212 o módulo da coluna de direção
U0213 o módulo dos retrovisores
U0214 o comando da chave
U0215 7 o interruptor da porta
U0222 7 o motor do vidro
U0229 o volante aquecido
U0230 o módulo da porta traseira
U0231 o sensor de chuva
U0232 o sensor lateral de obstáculo, lado esquerdo
U0233 o sensor lateral de obstáculo, lado direito
U0235 o sensor de distância do piloto automático`.split('\n').forEach((linha) => {
  const [, inicio, quantos, quem] = linha.match(/^U(\d{4})(?: (\d+))? (.+)$/);
  for (let i = 0; i < Number(quantos ?? 1); i++) guardar(`U${String(Number(inicio) + i).padStart(4, '0')}`, `Perda de comunicação com ${quem}${quantos ? `, ${'ABCDEFGHIJ'[i]}` : ''}`);
});

// Nos U03 (programa que não combina) e nos U04 (dado que não serve), a ordem dos módulos é a mesma.
guardar('U0300', 'Programa interno do módulo não combina com o carro');
guardar('U0400', 'Dado inválido recebido de outro módulo');
['o módulo do motor', 'o módulo do câmbio', 'a caixa de transferência (4x4)', 'o módulo da alavanca do câmbio', 'o módulo do piloto automático', 'o módulo dos bicos injetores', 'o módulo das velas aquecedoras',
  'o módulo da borboleta eletrônica', 'o módulo do combustível alternativo', 'o módulo da bomba de combustível', 'o módulo do motor elétrico', 'o módulo A da bateria grande', 'o módulo B da bateria grande', 'o módulo da tração 4x4',
  'o módulo do ABS', 'o módulo do controle de estabilidade', 'o módulo do freio de estacionamento', 'o módulo do freio', 'o módulo do esforço da direção', 'o módulo da direção assistida', 'o módulo da altura da suspensão',
  'o módulo da carroceria', 'o painel de instrumentos', 'o módulo do ar-condicionado', 'o módulo do aquecedor auxiliar', 'o imobilizador', 'o módulo do alarme', 'o sensor do ângulo do volante', 'o módulo da coluna de direção',
  'o módulo da pressão dos pneus', 'o módulo A da carroceria'].forEach((quem, i) => {
  guardar(`U03${String(i + 1).padStart(2, '0')}`, `Programa não combina com ${quem}`);
  guardar(`U04${String(i + 1).padStart(2, '0')}`, `Dado inválido recebido d${quem}`);
});
