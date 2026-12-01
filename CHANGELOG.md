# Histórico

## 0.2.0

Primeira versão preparada para distribuição pública. Régua **1.1.0**: notas da 1.0.0 não são comparáveis diretamente; refaça os dois snapshots com `replay`.

### Novo

- `seo-geo setup`: instala o motor, as skills e o servidor MCP em Codex, Cursor, Gemini CLI, Antigravity, VS Code e Claude Desktop, com simulação, cópia de segurança e remoção.
- Skills no padrão aberto `SKILL.md`, com nome único (`seo-geo-audit`, `seo-geo-plan` etc.) e sem depender do Claude Code.
- Extensão para Gemini CLI.
- MCP: ferramentas `seo_geo_replay` e `seo_geo_pdf`, skills como prompts, avisos de progresso e gravação segura quando a pasta atual não permite escrita.
- Análise de código reconhece Symfony, Flask, FastAPI, Spring Boot, ASP.NET Core, Phoenix, Go, Drupal, Joomla, Magento, Shopify, Ghost e MkDocs.
- `--version`.

### Corrigido

- Um `<loc>` inválido no sitemap ou um link social malformado derrubava a auditoria inteira.
- Sites em ISO-8859-1 ou Windows-1252 eram lidos com acentos corrompidos.
- Site que respondia 403 recebia nota sem nenhuma página lida; agora a auditoria para e explica.
- Limite de ritmo (HTTP 429) contava como link quebrado.
- Subtipos de empresa do schema.org (`Dentist`, `Hotel`, `LegalService` etc.) não contavam como entidade.
- Sites em idiomas fora da lista do detector podiam ser acusados de idioma errado.
- Páginas de sobre e contato em francês, alemão, italiano e outros idiomas não eram reconhecidas.
- Temas WordPress não eram reconhecidos, e plataformas prontas recebiam cobrança de recursos que elas mesmas geram.
- Chromium em snap não iniciava nem gerava PDF no Linux.
- Opção desconhecida exibia erro interno; `--min` com texto era ignorado; falha no PDF interrompia `compare`.

## 0.1.0

Versão inicial, de uso pessoal.
