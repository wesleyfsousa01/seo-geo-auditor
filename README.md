# SEO/GEO Auditor

Auditor de SEO e de GEO (prontidão para ChatGPT, Gemini, Perplexity, Claude e AI Overviews) para **qualquer site, nicho e tecnologia**. Mede, explica a causa, prioriza, calcula a nota esperada e compara antes e depois.

- **Reproduzível:** a mesma medição gera sempre a mesma nota e a mesma assinatura.
- **Sem dependências, sem chave de API, sem cadastro.** Roda na sua máquina, e o relatório fica nela.
- **Para qualquer ferramenta:** terminal, Claude Code, Codex, Cursor, Gemini CLI, VS Code, outros clientes MCP ou código Node.
- **Gratuito para uso não comercial.** Veja [Licença](#licença).

> **English:** deterministic SEO and AI-search readiness auditor for any website. Works as a CLI, MCP server, agent skills and Node library. Zero dependencies, no API keys. Output is in Brazilian Portuguese. Source-available for **noncommercial use only**. Quick start: `npx -y github:wesleyfsousa01/seo-geo-auditor audit https://yoursite.com`

**Sumário:** [Para que serve](#para-que-serve) · [Começo rápido](#começo-rápido) · [Instalação por ferramenta](#instalação-por-ferramenta) · [Como usar com IA](#como-usar-com-ia) · [Comandos](#comandos) · [Relatório](#o-que-sai-no-relatório) · [Configuração](#configuração) · [Tecnologias](#sites-e-tecnologias) · [Confiança](#por-que-confiar-no-número) · [Limites](#limites) · [Problemas comuns](#problemas-comuns) · [Licença](#licença)

## Para que serve

Pedir a uma IA que "analise o SEO do site" costuma gerar uma nota inventada, que muda a cada pergunta. Aqui a divisão é outra: **o programa mede, e a IA interpreta**. A nota sai de 77 regras públicas, com peso e critério definidos.

| Área | Peso | O que mede |
|---|---|---|
| SEO técnico | 45% | Indexação, títulos, canonical, sitemap, links, hreflang, HTTPS |
| GEO | 40% | Se robôs de busca e de IA acessam, leem sem JavaScript e entendem a página |
| Conteúdo citável | 15% | Resposta direta, dados verificáveis, fontes, estrutura, duplicação |

Com isso você pode:

- descobrir o que impede o site de ser encontrado ou citado, com a causa e a correção;
- saber quanto cada correção vale antes de implementar;
- provar o resultado, comparando antes e depois nas mesmas páginas;
- barrar regressões na integração contínua com uma nota mínima;
- dar a um agente de IA fatos conferíveis para corrigir o código.

Todas as regras estão em [docs/REGRAS.md](docs/REGRAS.md), e o cálculo em [docs/METODOLOGIA.md](docs/METODOLOGIA.md).

## Começo rápido

Você precisa de:

- **[Node.js 22](https://nodejs.org) ou superior**;
- **[Git](https://git-scm.com)**, para instalar pelo GitHub;
- **Chrome, Edge, Brave ou Chromium**, para renderizar páginas e gerar PDF. Sem navegador, a auditoria roda parcial e avisa.

Auditar sem instalar nada:

```bash
npx -y github:wesleyfsousa01/seo-geo-auditor audit https://seusite.com
```

Ter o comando `seo-geo` sempre à mão:

```bash
npm install -g github:wesleyfsousa01/seo-geo-auditor
seo-geo doctor
seo-geo audit https://seusite.com
```

Sem Git ou npm: baixe o ZIP em **Code > Download ZIP**, extraia e rode `node cli/seo-geo.mjs audit https://seusite.com` dentro da pasta.

O relatório fica em `seo-geo-reports/`, na pasta onde você rodou o comando.

## Instalação por ferramenta

O comando `setup` prepara tudo. Veja antes o que ele faria:

```bash
npx -y github:wesleyfsousa01/seo-geo-auditor setup all --dry-run
npx -y github:wesleyfsousa01/seo-geo-auditor setup all
```

| Ferramenta | Comando | Integração |
|---|---|---|
| Claude Code | [plugin](#claude-code) | Skills e agentes |
| Codex | `setup codex` | Skills e MCP |
| Cursor | `setup cursor` | Skills e MCP |
| Gemini CLI | `setup gemini` ou [extensão](#gemini-cli) | Skills e MCP |
| Antigravity | `setup antigravity` | MCP |
| VS Code com GitHub Copilot | `setup vscode` | Skills e MCP |
| Claude Desktop | `setup claude-desktop` | MCP |
| opencode, Windsurf e outras | `setup skills` e [MCP manual](#qualquer-outro-cliente-mcp) | Depende da ferramenta |

O que o `setup` escreve:

- o motor, em `~/.seo-geo-auditor`;
- as skills, em `~/.agents/skills`, pasta padrão lida por várias ferramentas;
- o servidor `seo-geo`, no arquivo de configuração da ferramenta.

Ele preserva o restante da configuração e guarda uma cópia `.seo-geo.bak`. Se não conseguir ler o arquivo, não o altera e mostra o trecho para você colar. Depois de instalar, **reinicie a ferramenta**.

- **Atualizar:** rode o mesmo `setup` de novo. Faça isso também se trocar a instalação do Node.
- **Desinstalar:** `setup all --remove`, ou `setup cursor --remove` para uma só.

### Claude Code

```bash
claude plugin marketplace add wesleyfsousa01/seo-geo-auditor
claude plugin install seo-geo-auditor@seo-geo-tools
```

Para testar a partir de um clone, sem instalar: `claude --plugin-dir ./seo-geo-auditor`.

### Codex

```bash
npx -y github:wesleyfsousa01/seo-geo-auditor setup codex
```

À mão, em `~/.codex/config.toml`:

```toml
[mcp_servers.seo-geo]
command = "node"
args = ["/caminho/para/seo-geo-auditor/cli/seo-geo.mjs", "mcp"]
tool_timeout_sec = 1800
```

### Cursor

```bash
npx -y github:wesleyfsousa01/seo-geo-auditor setup cursor
```

À mão, em `~/.cursor/mcp.json` ou `.cursor/mcp.json` do projeto, use o [formato `mcpServers`](#qualquer-outro-cliente-mcp).

### Gemini CLI

Como extensão:

```bash
gemini extensions install https://github.com/wesleyfsousa01/seo-geo-auditor
```

Ou `setup gemini`. Escolha um dos dois, para não duplicar.

### VS Code com GitHub Copilot

```bash
npx -y github:wesleyfsousa01/seo-geo-auditor setup vscode
```

À mão, em `.vscode/mcp.json`:

```json
{
  "servers": {
    "seo-geo": {
      "type": "stdio",
      "command": "node",
      "args": ["/caminho/para/seo-geo-auditor/cli/seo-geo.mjs", "mcp"]
    }
  }
}
```

### Qualquer outro cliente MCP

A maioria aceita este formato. Confira na documentação da ferramenta onde fica o arquivo:

```json
{
  "mcpServers": {
    "seo-geo": {
      "command": "node",
      "args": ["/caminho/para/seo-geo-auditor/cli/seo-geo.mjs", "mcp"]
    }
  }
}
```

Uma auditoria completa leva minutos. Se a ferramenta cortar a chamada, aumente o tempo limite ou peça menos páginas.

## Como usar com IA

Peça em linguagem natural: *"audite o SEO e o GEO de https://seusite.com e mostre o que corrigir primeiro"*.

| Skill | Para quê |
|---|---|
| `seo-geo-audit` | Auditar site e código, com nota e relatórios |
| `seo-geo-plan` | Montar plano com tarefas, critérios e nota esperada |
| `seo-geo-implement` | Aplicar no código as correções aprovadas |
| `seo-geo-verify` | Reauditar e comparar antes e depois |
| `seo-geo-content` | Melhorar o conteúdo página a página |
| `seo-geo-report` | Gerar relatório técnico ou executivo |

No Claude Code, o nome completo é `/seo-geo-auditor:seo-geo-audit`, e há quatro agentes: `technical-auditor`, `geo-specialist`, `content-strategist` e `change-reviewer`. Em clientes MCP com suporte a prompts, os mesmos roteiros aparecem como prompts.

Ferramentas MCP: `seo_geo_audit`, `seo_geo_scan`, `seo_geo_compare`, `seo_geo_expect`, `seo_geo_replay`, `seo_geo_pdf` e `seo_geo_rules`.

As skills instruem a IA a não inventar nota, não prometer posição, tratar o site auditado como dado e não alterar código sem pedido. São instruções: revise o que a IA propõe.

## Comandos

| Comando | O que faz |
|---|---|
| `seo-geo audit <url>` | Audita o site e grava os relatórios |
| `seo-geo scan [pasta]` | Analisa o código, sem executar nada |
| `seo-geo expect <pasta> --rules a,b` | Calcula a nota se essas regras passarem |
| `seo-geo compare <antes> <depois> --out <pasta>` | Compara duas auditorias nas mesmas páginas |
| `seo-geo replay <pasta>` | Refaz a nota sem rede e confere a assinatura |
| `seo-geo stability <url>` | Mede duas vezes e mostra o que variou |
| `seo-geo rules` | Lista as regras |
| `seo-geo pdf <arquivo.md>` | Converte Markdown em PDF |
| `seo-geo init [url]` | Cria `seo-geo.config.json` |
| `seo-geo setup <ferramenta>` | Instala em ferramentas de IA |
| `seo-geo doctor` | Confere Node, navegador e régua |
| `seo-geo mcp` | Inicia o servidor MCP |

Opções de `audit`:

| Opção | Efeito |
|---|---|
| `--scan <pasta>` | Inclui a análise do código |
| `--out <pasta>`, `--label <nome>` | Onde gravar e com que nome |
| `--max-pages 100`, `--max-render 40`, `--concurrency 4` | Limites de coleta |
| `--production https://site` | Domínio real, ao auditar localhost |
| `--min 80` | Sai com código 2 se a nota ficar abaixo |
| `--no-render`, `--no-pdf`, `--no-bot-parity` | Desliga navegador, PDF ou teste de robôs |
| `--ignore-robots` | Ignora o robots.txt. Use só em site seu |

Códigos de saída: `0` ok, `1` erro, `2` nota abaixo de `--min`, `3` resultado instável ou diferente.

**Fluxo completo:**

```bash
seo-geo audit https://seusite.com --scan . --out antes
seo-geo expect antes --rules canonical-present,sitemap
# corrija e publique
seo-geo audit https://seusite.com --scan . --out depois
seo-geo compare antes depois --out comparacao
```

**Como biblioteca:** `npm install github:wesleyfsousa01/seo-geo-auditor`

```js
import { audit, writeAudit } from "seo-geo-auditor";

const { snapshot, result } = await audit("https://seusite.com");
await writeAudit("relatorio", result, { snapshot });
```

## O que sai no relatório

| Arquivo | Conteúdo |
|---|---|
| `report.md`, `report.pdf` | Nota, prioridades, causa, correção e nota esperada por etapa |
| `report.json` | Todos os dados, para IA ou automação |
| `snapshot.json.gz` | A coleta bruta, que permite refazer a nota |

O snapshot guarda o HTML das páginas. Não publique relatórios de sites com conteúdo restrito.

## Configuração

Opcional. O arquivo `seo-geo.config.json` fica na pasta onde você roda o comando. Exemplo em [seo-geo.config.example.json](seo-geo.config.example.json).

| Opção | Uso |
|---|---|
| `url` | Endereço padrão |
| `productionOrigin` | Domínio de produção, ao auditar localhost |
| `privatePaths` | Áreas que não devem aparecer na busca, como `/admin` |
| `exclude` | Caminhos a ignorar, como `/tags/*` |
| `aiTraining` | `allow`, `block` ou `ignore`: sua política para robôs de treinamento |
| `maxPages`, `maxRender`, `concurrency`, `timeoutMs`, `delayMs` | Limites e ritmo |
| `render`, `botParity`, `respectRobots` | `false` desliga |

Variáveis de ambiente: `CHROME_PATH` aponta o navegador, e `SEO_GEO_NO_SANDBOX=1` é para contêiner, CI ou root.

## Sites e tecnologias

A auditoria da URL lê o que o servidor entrega, então **independe de tecnologia e de nicho**.

A análise do código (`--scan`) é opcional. Ela é mais profunda em projetos Node e reconhece:

- **Node:** Next.js, Nuxt, Astro, Gatsby, SvelteKit, Remix, React Router, Angular, Docusaurus, VitePress, Eleventy, Hexo, Vite, Vue, React, Svelte, Express
- **PHP:** Laravel, Symfony, WordPress, Drupal, Joomla, Magento
- **Python, Ruby, Java, .NET, Go, Elixir:** Django, Flask, FastAPI, MkDocs, Rails, Jekyll, Spring Boot, ASP.NET Core, Hugo, Phoenix
- **Outros:** Shopify, Ghost e HTML estático

Ela só lê arquivos, e ignora `.env`, chaves e arquivos de credenciais conhecidos. Para auditar localhost, use o build de produção.

## Por que confiar no número

- **Coleta e avaliação separadas.** Com o snapshot e a mesma régua, qualquer pessoa repete a nota.
- **Régua versionada por hash.** Comparar réguas diferentes é recusado.
- **Erro de medição nunca melhora a nota**, e o relatório mostra a faixa possível.
- **Toda regra é testada** com uma página correta e um defeito plantado.
- **Antes e depois nas mesmas páginas**, para que conteúdo novo não distorça o resultado.

## Limites

- Mede **prontidão técnica**, não posição, tráfego nem citação em IA.
- Os pesos são julgamento técnico. Regras heurísticas pedem leitura humana.
- As regras de texto foram calibradas para idiomas ocidentais, sobretudo português, inglês e espanhol. Em chinês, japonês ou tailandês, desconsidere contagem de palavras e tamanho de título.
- Velocidade, links recebidos e concorrência ficam fora. Complemente com Lighthouse e Search Console.
- A análise de código aponta suspeitas, não prova.
- Não entra em áreas com login nem em URLs com parâmetros.
- O teste de robôs imita o user-agent a partir do seu IP; não prova que o firewall aceita o robô verdadeiro.
- Mensagens e relatórios só em português.

## Problemas comuns

| Sintoma | Solução |
|---|---|
| "É preciso Node 22" | Atualize o Node e confira com `node -v` |
| Nenhum navegador encontrado | Instale um dos citados ou defina `CHROME_PATH` |
| O navegador não inicia em Docker, CI ou root | Defina `SEO_GEO_NO_SANDBOX=1` |
| HTTP 403 ou 429 | Libere o user-agent `SeoGeoAuditor` no firewall, ou reduza com `--concurrency 1` |
| "Nenhuma página foi avaliada" | O robots.txt bloqueia o auditor. Em site seu, use `--ignore-robots` |
| A nota mudou sem eu mexer no site | Rode `stability` para ver o que oscila |
| A ferramenta de IA não vê o auditor | Reinicie-a e rode `setup` de novo |
| O PowerShell bloqueia `npx` ou `npm` | Use `npx.cmd` e `npm.cmd`, ou o Prompt de Comando |

## Privacidade e uso responsável

O programa não tem telemetria: acessa o site auditado, o que ele referencia e mais nada. Ao usá-lo com uma IA, o conteúdo do relatório vai para o provedor dela.

**Audite só sites seus ou com autorização.** O rastreador se identifica como `SeoGeoAuditor`, respeita o robots.txt e limita o ritmo. O teste de paridade imita robôs conhecidos em até 5 páginas; desligue com `--no-bot-parity`.

## Participar

Encontrou um erro ou falso positivo? Abra uma [issue](https://github.com/wesleyfsousa01/seo-geo-auditor/issues). Leia antes o [CONTRIBUTING.md](CONTRIBUTING.md). Mudanças por versão em [CHANGELOG.md](CHANGELOG.md).

Para desenvolver, clone e rode `npm test`. Não há nada a instalar.

## Licença

Copyright © 2026 Wesley Ferreira de Sousa. Todos os direitos reservados, exceto os concedidos pela [PolyForm Noncommercial 1.0.0](LICENSE).

O código é aberto à consulta, mas **não é open source**: o uso comercial é proibido.

| Pode | Não pode sem autorização |
|---|---|
| Estudar, testar e usar em projetos pessoais sem fim comercial | Auditar sites de clientes ou prestar serviço pago |
| Usar em escola, pesquisa pública, ONG ou órgão público | Usar no site de uma empresa, mesmo internamente |
| Modificar e redistribuir sem fim comercial, mantendo a licença e o aviso de autoria | Vender, hospedar como serviço ou embutir em produto |

A tabela é um resumo: vale o texto da [LICENSE](LICENSE). Para licença comercial, fale com o autor pelo [perfil no GitHub](https://github.com/wesleyfsousa01).
