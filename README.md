# FiboMap

Mapa de Fibonacci em vários tempos gráficos, para preparar o pregão (WIN, WDO, ouro, BTC, índices).

![Tela ao vivo com dados simulados](docs/ao-vivo.png)
*Tela ao vivo com dados simulados.*

Sem MT5: abra `fibomap.html` no navegador e carregue um CSV. `engine.js` faz os cálculos, `app.js` a tela; `python3 build.py` gera o HTML; `node --test test.js` testa.

## Repositórios analisados (nenhum código copiado)
- https://github.com/wickra-lib/wickra — confluência com swing de 5% e tolerância de 3% fixos (MIT/Apache)
- https://github.com/panzmoravylab/Fibonacci_Pro — Pine Script, ZigZag por ATR
- https://github.com/joshyattridge/smart-money-concepts — swing por janela de candles, usa candles futuros
- https://github.com/faraway1nspace/fibonacci_ml — detecção por drawdown, âncora na média entre pavio e corpo
- https://github.com/Youra82/fibot — bot de cripto com grade de Fibonacci
- https://github.com/passiontrader/The-Fibonacci-Confluence-Protocol — regras escritas, licença não comercial

## Pendências
- Testar o app ao vivo com um MT5 real (conta demo); até aqui só com simulação.
- Validar com um CSV real exportado do Profit.
- Compilar o script NTSL no Profit (assinatura tirada de documentação de terceiros).

## Ao vivo com o MT5 (Windows)
1. Instale o Python (marque "Add to PATH"), abra o MT5, faça login na conta DEMO e ligue "Algo Trading".
2. Dê dois cliques em `iniciar.bat`. O navegador abre em http://127.0.0.1:8618/
3. Análise: série contínua sem ajuste (ex.: `WIN$N`). Ordens: o contrato vigente (ex.: `WING27`). Os nomes variam por corretora.

Sem MT5: `python server.py --simular` (símbolo `WIN$N`, preços inventados).
Conta real: `iniciar.bat --permitir-real --max-lotes 1`. Teste antes na demo.
Testes: `python -m unittest test_server` e `node --test test.js`.

## Minhas Fibos
Informe os dois pontos da perna e o lado da projeção. Níveis: 0, 61,8, 100, 161,8, 200, 261,8, 300 e 361,8%. Para baixo, o 0% é o menor preço da perna; para cima, o maior. Ficam salvos no navegador, por símbolo, e não entram no teste de reação.

## Ícone e atalhos
No Windows, dê dois cliques em `criar-atalhos.bat` (com a pasta já extraída no lugar definitivo) para ter os dois atalhos com o ícone na Área de Trabalho.
