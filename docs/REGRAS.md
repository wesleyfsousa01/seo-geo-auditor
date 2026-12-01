# Regras

Régua 1.1.0: 77 regras. Para ver a lista da versão instalada: `seo-geo rules`.

Peso de 1 a 5; 0 é só informativo. **H** marca heurística: aponta um indício e pede leitura humana.

## SEO técnico (45% da nota): site

| Regra | Peso | O que verifica | Correção | Esforço | Quem |
|---|---|---|---|---|---|
| `home-indexable` | 5 | Página inicial indexável | Remova noindex e o bloqueio no robots.txt da página inicial. | pequeno | desenvolvimento |
| `robots-txt` | 3 | robots.txt responde 200 | Publique /robots.txt na raiz do domínio. | pequeno | desenvolvimento |
| `robots-sitemap` | 2 | robots.txt declara o sitemap | Inclua a linha Sitemap com URL absoluta. | pequeno | desenvolvimento |
| `robots-assets` | 2 | robots.txt não bloqueia CSS e JavaScript | Libere os arquivos estáticos para o Googlebot. | pequeno | desenvolvimento |
| `private-noindex` | 3 | Áreas internas fora da busca do jeito certo | Exija login, ou use noindex sem bloquear no robots.txt. | pequeno | desenvolvimento |
| `private-not-in-sitemap` | 2 | Áreas internas fora do sitemap | Remova essas URLs do sitemap. | pequeno | desenvolvimento |
| `sitemap` | 4 | Sitemap XML válido | Publique um sitemap.xml válido. | pequeno | desenvolvimento |
| `sitemap-urls-ok` | 3 | Todas as URLs do sitemap respondem 200 | Liste só URLs finais que respondem 200. | pequeno | desenvolvimento |
| `sitemap-indexable-only` | 2 | Sitemap só com páginas indexáveis | Tire do sitemap páginas com noindex ou canonical para outra URL. | pequeno | desenvolvimento |
| `sitemap-coverage` | 3 | Sitemap cobre as páginas encontradas (≥ 95%) | Gere o sitemap da mesma fonte das rotas. | pequeno | desenvolvimento |
| `sitemap-lastmod` | 1 | lastmod plausível no sitemap **H** | Use a data real de alteração ou omita lastmod. | pequeno | desenvolvimento |
| `real-404` | 2 | Página inexistente devolve 404 | Devolva 404 ou 410. | pequeno | desenvolvimento |
| `http-to-https` | 2 | HTTP redireciona para HTTPS em 1 salto | Configure redirecionamento 301 ou 308. | pequeno | infraestrutura |
| `www-alternate` | 2 | Com e sem www levam ao mesmo endereço | Crie o registro DNS e redirecione para o domínio oficial. | pequeno | infraestrutura |
| `trailing-slash` | 1 | Barra final tratada sem duplicata | Redirecione para uma forma única. | pequeno | desenvolvimento |
| `broken-links` | 4 | Sem links internos quebrados | Corrija ou remova os links. | pequeno | desenvolvimento |
| `internal-redirects` | 1 | Links internos sem redirecionamento | Aponte direto para a URL final. | pequeno | desenvolvimento |
| `hsts` | 1 | HSTS ativo | Envie Strict-Transport-Security. | pequeno | infraestrutura |

## SEO técnico (45% da nota): cada página

| Regra | Peso | O que verifica | Correção | Esforço | Quem |
|---|---|---|---|---|---|
| `title-present` | 5 | Título da página presente | Defina um &lt;title> específico por página. | pequeno | desenvolvimento |
| `title-length` | 1 | Título com 15 a 65 caracteres | Reescreva entre 15 e 65 caracteres, com o assunto no começo. | pequeno | conteúdo |
| `title-unique` | 2 | Título único no site | Dê a cada página um título que a diferencie. | pequeno | desenvolvimento |
| `title-single` | 1 | Uma única tag &lt;title> | Remova a tag duplicada. | pequeno | desenvolvimento |
| `description-present` | 3 | Meta description presente | Escreva uma descrição própria para a página. | pequeno | desenvolvimento |
| `description-length` | 1 | Meta description com 70 a 165 caracteres | Ajuste para 70 a 165 caracteres. | pequeno | conteúdo |
| `description-unique` | 2 | Meta description única no site | Escreva uma descrição por página. | pequeno | desenvolvimento |
| `canonical-present` | 3 | Canonical presente | Inclua &lt;link rel="canonical"> com a URL absoluta da própria página. | pequeno | desenvolvimento |
| `canonical-valid` | 3 | Canonical única e absoluta | Deixe uma só canonical, com URL absoluta. | pequeno | desenvolvimento |
| `canonical-target` | 2 | Canonical aponta para a própria página | Use a URL da própria página, salvo duplicata intencional. | pequeno | desenvolvimento |
| `metadata-in-head` | 3 | Metadados dentro do &lt;head> | Entregue os metadados no &lt;head> do HTML inicial (no Next.js 15.2+, veja htmlLimitedBots). | pequeno | desenvolvimento |
| `lang-valid` | 2 | Idioma declarado e válido | Defina &lt;html lang="..."> com um código válido, como pt-BR. | pequeno | desenvolvimento |
| `lang-matches` | 2 | Idioma declarado bate com o texto **H** | Corrija o lang ou sirva o conteúdo no idioma declarado. | pequeno | desenvolvimento |
| `h1-single` | 2 | Um H1 com texto | Deixe exatamente um &lt;h1> com texto. | pequeno | desenvolvimento |
| `heading-order` | 1 | Títulos sem salto de nível | Não pule níveis (H2 para H4). | pequeno | desenvolvimento |
| `main-landmark` | 1 | Uma região &lt;main> | Envolva o conteúdo principal em um único &lt;main>. | pequeno | desenvolvimento |
| `images-alt` | 1 | Imagens com atributo alt | Descreva a imagem, ou use alt="" se for decorativa. | pequeno | desenvolvimento |
| `viewport` | 2 | Meta viewport para celular | Inclua width=device-width, initial-scale=1. | pequeno | desenvolvimento |
| `charset` | 1 | Codificação declarada | Inclua &lt;meta charset="utf-8">. | pequeno | desenvolvimento |
| `no-meta-refresh` | 1 | Sem meta refresh | Use redirecionamento HTTP 301 ou 308. | pequeno | desenvolvimento |
| `og-complete` | 2 | Open Graph completo | Defina og:title, og:description, og:image e og:url. | pequeno | desenvolvimento |
| `og-image-works` | 1 | Imagem social acessível | Aponte og:image para uma imagem que responda 200. | pequeno | desenvolvimento |
| `og-url-consistent` | 1 | og:url igual à canonical | Use a mesma URL nas duas tags. | pequeno | desenvolvimento |
| `twitter-card` | 1 | twitter:card definido | Inclua twitter:card com summary_large_image. | pequeno | desenvolvimento |
| `hreflang-valid` | 2 | hreflang com códigos válidos e recíproco | Use códigos válidos, autorreferência e retorno em todas as versões. | médio | desenvolvimento |
| `url-friendly` | 1 | URL legível | Use minúsculas e hífens, até 100 caracteres. Se mudar, redirecione a antiga. | médio | desenvolvimento |
| `https` | 3 | Página em HTTPS | Instale certificado e redirecione o HTTP. | médio | infraestrutura |
| `mixed-content` | 1 | Sem recursos HTTP em página HTTPS | Troque http:// por https:// nos recursos. | pequeno | desenvolvimento |
| `crawl-depth` | 1 | Até 3 cliques da página inicial | Crie links de páginas mais próximas da inicial. | médio | desenvolvimento |
| `not-orphan` | 2 | Recebe ao menos um link interno | Adicione links contextuais para ela. | médio | desenvolvimento |
| `in-sitemap` | 2 | Presente no sitemap | Inclua a URL no sitemap. | pequeno | desenvolvimento |
| `anchor-text` | 1 | Links internos com texto descritivo | Use no link palavras que descrevam o destino. | pequeno | conteúdo |
| `no-placeholder` | 3 | Sem texto de preenchimento | Conclua o conteúdo ou tire a página da busca. | médio | conteúdo |

## GEO (prontidão para IA) (40% da nota): site

| Regra | Peso | O que verifica | Correção | Esforço | Quem |
|---|---|---|---|---|---|
| `org-entity` | 3 | Entidade declarada na página inicial | Inclua Organization (ou LocalBusiness/Person) com name, url e logo. | pequeno | desenvolvimento |
| `org-sameas` | 1 | Entidade ligada a perfis oficiais (sameAs) | Liste LinkedIn, Wikipedia, GitHub etc. em sameAs. | pequeno | desenvolvimento |
| `consistent-entity` | 1 | Um perfil por rede social **H** | Use a mesma fonte de links em todo o site. | pequeno | desenvolvimento |
| `about-contact` | 2 | Páginas de sobre e contato acessíveis **H** | Publique e ligue páginas de sobre e contato. | médio | conteúdo |
| `language-by-url` | 2 | Idioma definido pela URL, não pelo visitante | Dê uma URL a cada idioma, com hreflang. | grande | desenvolvimento |
| `ai-training-policy` | 1 | Política de treinamento de IA conforme a configuração | Ajuste o robots.txt para GPTBot, ClaudeBot, Google-Extended e similares. | pequeno | desenvolvimento |
| `llms-txt` | 0 | llms.txt (informativo) | Opcional: publique um resumo em Markdown com links. | pequeno | desenvolvimento |

## GEO (prontidão para IA) (40% da nota): cada página

| Regra | Peso | O que verifica | Correção | Esforço | Quem |
|---|---|---|---|---|---|
| `ai-search-bots` | 4 | robots.txt permite robôs de busca, inclusive de IA | Libere Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot, PerplexityBot e Applebot nas páginas públicas. | pequeno | desenvolvimento |
| `bot-parity` | 3 | Robôs recebem a mesma página que pessoas | Revise regras de firewall, CDN e proteção contra robôs. | médio | infraestrutura |
| `snippet-allowed` | 4 | Trechos liberados para busca e IA | Remova nosnippet, max-snippet:0 e data-nosnippet do conteúdo principal. | pequeno | desenvolvimento |
| `ssr-coverage` | 4 | Conteúdo no HTML sem depender de JavaScript (≥ 90%) | Renderize o conteúdo no servidor ou no build. | grande | desenvolvimento |
| `interactive-in-html` | 3 | FAQ e abas presentes no HTML | Mantenha a resposta no HTML e apenas oculte (&lt;details> ou hidden). | médio | desenvolvimento |
| `jsonld-present` | 3 | Dados estruturados (JSON-LD) legíveis | Inclua JSON-LD do schema.org válido. | médio | desenvolvimento |
| `jsonld-specific` | 2 | JSON-LD específico da página | Use o tipo da página: Article, Product, Service, FAQPage, BreadcrumbList etc. | médio | desenvolvimento |
| `jsonld-valid` | 2 | JSON-LD com campos essenciais | Preencha os campos apontados. | pequeno | desenvolvimento |
| `jsonld-faq-visible` | 2 | FAQ do JSON-LD igual ao da página | Gere o JSON-LD da mesma fonte do texto exibido. | pequeno | desenvolvimento |
| `article-author` | 2 | Artigo com autoria | Mostre o autor e declare author no JSON-LD. | pequeno | desenvolvimento |
| `article-dates` | 2 | Artigo com datas de publicação e atualização | Declare datePublished e dateModified reais. | pequeno | desenvolvimento |

## Conteúdo citável (15% da nota): cada página

| Regra | Peso | O que verifica | Correção | Esforço | Quem |
|---|---|---|---|---|---|
| `content-depth` | 2 | Conteúdo suficiente (150 palavras; 300 em artigo) **H** | Desenvolva o tema ou una a página a outra. | grande | conteúdo |
| `near-duplicate` | 2 | Sem quase duplicata no site **H** | Una, diferencie ou aponte a canonical. | médio | conteúdo |
| `direct-answer` | 2 | Seções com resposta direta logo abaixo do título **H** | Comece cada seção com 1 a 3 frases que respondam ao título. | médio | conteúdo |
| `question-headings` | 1 | Algum título em forma de pergunta **H** | Transforme ao menos um subtítulo em pergunta real do público. | pequeno | conteúdo |
| `verifiable-facts` | 1 | Dados concretos no texto **H** | Inclua dados reais, com contexto e fonte. | médio | conteúdo |
| `cites-sources` | 1 | Artigo com fonte externa **H** | Link para estudo, norma ou fonte oficial. | pequeno | conteúdo |
| `scannable` | 1 | Listas ou tabelas em texto longo **H** | Transforme enumerações em lista e comparações em tabela. | pequeno | conteúdo |
| `short-paragraphs` | 1 | Parágrafos de até 120 palavras **H** | Divida os parágrafos longos. | pequeno | conteúdo |
