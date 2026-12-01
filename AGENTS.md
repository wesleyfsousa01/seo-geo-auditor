# seo-geo-auditor: guia para agentes

Motor em Node >= 22, **sem dependências**. Textos para pessoas em português; código em inglês; comentário só para o porquê não óbvio.

- `src/collect.mjs` e `src/chrome.mjs`: única parte que toca rede e navegador. Produz o snapshot.
- `src/evaluate.mjs`, `src/analyze.mjs`, `src/html.mjs`, `src/robots.mjs`, `src/rules/`: avaliação pura. Nada de rede, relógio, aleatoriedade ou estado aqui.
- `src/report.mjs`, `src/compare.mjs`, `src/scan.mjs`, `src/mcp.mjs`, `cli/`: saídas e interfaces.
- `cli/setup.mjs`: única parte que escreve na pasta do usuário. Nunca altera configuração que não conseguiu ler.
- `skills/`: padrão aberto SKILL.md, neutro quanto à ferramenta. O bloco `<!-- comando -->` é trocado na instalação.
- `claude-agents/`: formato exclusivo do Claude Code. Não use `agents/`: o Gemini CLI tentaria carregá-los e falharia.

Invariantes, todas com teste:
1. Mesmo snapshot e mesma régua: mesma assinatura.
2. Erro de medição nunca melhora a nota.
3. Toda regra tem um defeito que a reprova em `tests/rules.test.mjs`, e o site-modelo tira 100.
4. A varredura de código só lê arquivos, e nunca lê `.env` nem chaves.

Mudou peso, critério ou regra: suba `RULESET` em `src/evaluate.mjs` e atualize `docs/REGRAS.md`. O hash muda sozinho, e comparar réguas diferentes é recusado.

Nova versão: mesma versão em `package.json`, `.claude-plugin/plugin.json`, `gemini-extension.json` e `CHANGELOG.md`.

Antes de concluir: `npm test` e `claude plugin validate .`.
