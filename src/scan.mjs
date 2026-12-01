// Varredura estática do código: identifica a tecnologia e aponta causas prováveis. Só lê arquivos, nunca executa o projeto.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SKIP = new Set(["node_modules", ".git", ".next", ".nuxt", ".output", ".svelte-kit", "dist", "build", "out", "coverage", "vendor", ".turbo", ".cache", ".vercel", "target", "__pycache__", ".venv", "venv", "tmp", "storage", "seo-geo-reports", ".idea", ".vscode", "generated", "test-results", "playwright-report", "bin", "obj", "_site", ".angular", ".astro", ".docusaurus", "deps", "_build"]);
const TEXT = /\.(jsx?|tsx?|mjs|cjs|mts|vue|svelte|astro|html?|php|phtml|twig|erb|haml|slim|ejs|hbs|mustache|pug|liquid|njk|tpl|cshtml|razor|aspx|jsp|ftl|gohtml|tmpl|heex|eex|css|md|mdx|py|rb|go|cs|java|kt|exs?|toml|ya?ml|json|txt|xml|csproj|gradle|mod)$/i;
const SECRET = /(^|\/)(\.env|\.npmrc$|\.netrc$|id_(rsa|ed25519|ecdsa)|wp-config[^/]*\.php$|appsettings[^/]*\.json$|[^/]*(secret|credential|service-?account)[^/]*\.(json|ya?ml|toml|txt|xml)$|[^/]*\.(pem|key|p12|pfx|jks)$)/i;
const MAX_FILES = 6000;
const MAX_SIZE = 400 * 1024;

const FRAMEWORKS = [
  ["next", "Next.js"], ["nuxt", "Nuxt"], ["astro", "Astro"], ["gatsby", "Gatsby"], ["@sveltejs/kit", "SvelteKit"], ["@remix-run/react", "Remix"], ["@react-router/dev", "React Router"], ["@angular/core", "Angular"], ["@docusaurus/core", "Docusaurus"], ["vitepress", "VitePress"], ["@11ty/eleventy", "Eleventy"], ["hexo", "Hexo"], ["react-scripts", "Create React App"], ["vite", "Vite"], ["vue", "Vue"], ["react", "React"], ["svelte", "Svelte"], ["express", "Express"],
];
const SSR_CAPABLE = new Set(["Next.js", "Nuxt", "Astro", "Gatsby", "SvelteKit", "Remix", "React Router", "Docusaurus", "VitePress", "Eleventy", "Hexo", "Express"]);

const listFiles = (root) => {
  const out = [];
  const visit = (dir, depth) => {
    if (depth > 14 || out.length >= MAX_FILES) return;
    let entries = [];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.isSymbolicLink() || out.length >= MAX_FILES) continue;
      const full = join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.has(e.name)) visit(full, depth + 1);
      } else out.push(relative(root, full).replace(/\\/g, "/"));
    }
  };
  visit(root, 0);
  return out;
};

const major = (v) => Number(/(\d+)/.exec(v ?? "")?.[1] ?? 0);
const minor = (v) => Number(/\d+\.(\d+)/.exec(v ?? "")?.[1] ?? 0);
const RANK = { alta: 0, média: 1, baixa: 2 };

export const scanProject = (root) => {
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`Diretório não encontrado: ${root}`);
  const files = listFiles(root);
  const cache = new Map();
  const read = (f) => {
    if (!cache.has(f)) {
      let t = "";
      try {
        if (TEXT.test(f) && !SECRET.test(f) && statSync(join(root, f)).size <= MAX_SIZE) t = readFileSync(join(root, f), "utf8");
      } catch {
        // Arquivo ilegível: ignora.
      }
      cache.set(f, t);
    }
    return cache.get(f);
  };
  const has = (re) => files.filter((f) => re.test(f));
  const isTest = (f) => /(^|\/)(tests?|__tests__|e2e|fixtures?|__mocks__|stories|examples?)\/|\.(test|spec|stories)\./i.test(f);
  const code = files.filter((f) => /\.(jsx?|tsx?|mjs|cjs|mts|vue|svelte|astro|html?|php|phtml|twig|erb|haml|slim|ejs|hbs|mustache|pug|liquid|njk|tpl|cshtml|razor|aspx|jsp|ftl|gohtml|tmpl|heex|eex|py|rb|go|cs|java|kt|exs?)$/i.test(f) && !isTest(f));
  const grep = (re, list = code) => {
    const hits = [];
    for (const f of list) {
      const text = read(f);
      if (!re.test(text)) continue;
      text.split(/\r?\n/).forEach((l, i) => {
        if (re.test(l) && !/^\s*(\/\/|\*|#|<!--)/.test(l)) hits.push({ file: f, line: i + 1, text: l.trim().slice(0, 160) });
      });
    }
    return hits;
  };

  // ---------- Tecnologia ----------
  const frameworks = [];
  for (const pkgFile of has(/(^|\/)package\.json$/).slice(0, 30)) {
    try {
      const pkg = JSON.parse(read(pkgFile));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      for (const [dep, name] of FRAMEWORKS) if (deps[dep] && !frameworks.some((x) => x.name === name)) frameworks.push({ name, version: String(deps[dep]).replace(/^[^\d]*/, ""), from: pkgFile });
    } catch {
      // package.json inválido: ignora.
    }
  }
  const add = (cond, name) => cond && frameworks.push({ name, version: null });
  const composer = has(/^composer\.json$/)[0];
  add(composer && /laravel\/framework/.test(read(composer)), "Laravel");
  add(has(/(^|\/)wp-(config|content|load)/).length > 0 || has(/(^|\/)style\.css$/).some((f) => /Theme Name:/i.test(read(f).slice(0, 2000))), "WordPress");
  add(has(/(^|\/)manage\.py$/).length > 0, "Django");
  add(has(/(^|\/)config\/routes\.rb$/).length > 0, "Rails");
  add(has(/^(hugo|config)\.toml$/).some((f) => /baseURL/i.test(read(f))), "Hugo");
  add(has(/^_config\.yml$/).length > 0, "Jekyll");
  const mentions = (re, name) => add(has(re[0]).some((f) => re[1].test(read(f))), name);
  const PY = /(^|\/)(requirements[^/]*\.txt|pyproject\.toml|Pipfile)$/;
  add(composer && /symfony\/framework-bundle/.test(read(composer)), "Symfony");
  add(composer && /drupal\/core/.test(read(composer)), "Drupal");
  add(composer && /magento\//.test(read(composer)), "Magento");
  add(has(/^administrator\/manifests\/files\/joomla\.xml$/).length > 0, "Joomla");
  add(has(/^layout\/theme\.liquid$/).length > 0, "Shopify");
  add(has(/^default\.hbs$/).length > 0, "Ghost");
  add(has(/(^|\/)mkdocs\.ya?ml$/).length > 0, "MkDocs");
  mentions([PY, /^\s*["']?flask\b/im], "Flask");
  mentions([PY, /^\s*["']?fastapi\b/im], "FastAPI");
  mentions([/(^|\/)pom\.xml$|\.gradle(\.kts)?$/, /spring-boot/], "Spring Boot");
  mentions([/\.csproj$/, /Microsoft\.NET\.Sdk\.(Web|Razor|BlazorWebAssembly)/], "ASP.NET Core");
  mentions([/(^|\/)mix\.exs$/, /:phoenix\b/], "Phoenix");
  add(!frameworks.length && has(/(^|\/)go\.mod$/).length > 0, "Go");
  add(!frameworks.length && has(/\.html?$/).length > 0, "HTML estático");
  const fw = (name) => frameworks.find((f) => f.name === name);
  // Nestas, a própria plataforma ou um plugin gera robots, sitemap, canonical e JSON-LD: a ausência no código não prova nada.
  const managed = ["WordPress", "Drupal", "Joomla", "Magento", "Shopify", "Ghost", "Docusaurus", "MkDocs"].some(fw);

  const findings = [];
  const report = (severity, id, title, fix, hits = []) => findings.push({ severity, id, title, fix, file: hits[0]?.file ?? null, line: hits[0]?.line ?? null, more: Math.max(0, hits.length - 1) || null, hits: hits.slice(0, 20) });

  // ---------- Arquivos essenciais ----------
  const robotsServed = has(/(^|\/)(public|static|app|src\/app|src\/pages|pages|web|www|public_html)\/robots\.(txt|ts|js|tsx)$/).concat(has(/(^|\/)(app|src\/app|pages|src\/pages)\/(.*\/)?robots\.txt\/(route|index)\.(t|j)s$/), has(/(^|\/)robots\.txt\.(t|j)s$/));
  const robotsRoot = has(/^robots\.txt$/);
  const robotsElsewhere = has(/\/robots\.txt(\.\w+)?$/).length > 0 || grep(/robots\.txt/).length > 0;
  const needsPublic = ["Next.js", "Nuxt", "Astro", "Gatsby", "SvelteKit", "Vite", "Create React App", "Remix", "React Router", "Laravel"].some(fw);
  if (robotsRoot.length && !robotsServed.length && needsPublic) report("alta", "robots-misplaced", "robots.txt na raiz do repositório não é servido por esta tecnologia", "Mova para a pasta pública ou gere pela rota do framework.", [{ file: robotsRoot[0] }]);
  else if (!robotsServed.length && !robotsRoot.length && !robotsElsewhere && !managed) report("média", "robots-missing", "Nenhum robots.txt encontrado no código", "Crie o arquivo ou a rota, com a linha Sitemap.");
  const sitemap = has(/(^|\/)(sitemap[^/]*\.(xml|ts|js|tsx|mjs)|sitemap\.xml\/.*)$/i).length || grep(/next-sitemap|@astrojs\/sitemap|@nuxtjs\/sitemap|gatsby-plugin-sitemap|spatie\/laravel-sitemap|django\.contrib\.sitemaps|jekyll-sitemap|plugin-sitemap/, files.filter((f) => /(package\.json|composer\.json|config\.(t|j|m)js|settings\.py|_config\.yml)$/.test(f))).length;
  if (!sitemap && !managed && !fw("Hugo") && !grep(/sitemap[\w-]*\.xml/i).length) report("média", "sitemap-missing", "Nenhuma geração de sitemap encontrada", "Gere o sitemap a partir da mesma fonte das rotas.");
  if (!managed && !grep(/application\/ld\+json/).length) report("média", "jsonld-missing", "Nenhum JSON-LD no código", "Adicione Organization e WebSite no layout e o tipo específico em cada modelo de página.");
  if (!managed && !grep(/rel=["']canonical["']|rel:\s*["']canonical["']|canonical\s*:|canonicalUrl|alternates\s*:/).length) report("alta", "canonical-missing", "Nenhuma canonical definida no código", "Defina a canonical por página, com URL absoluta.");

  // ---------- Antipadrões ----------
  const noindex = grep(/noindex|index:\s*false/i).filter((h) => !/admin|dashboard|preview|login|auth|api\//i.test(h.file));
  if (noindex.length) report("média", "noindex-present", "noindex no código: confira se é intencional", "Mantenha só onde a página não deve aparecer na busca.", noindex);
  const snippet = grep(/nosnippet|max-snippet["']?\s*[:=]\s*["']?0\b/i);
  if (snippet.length) report("alta", "nosnippet", "Diretiva que impede trechos na busca e na IA", "Remova, salvo decisão explícita.", snippet);
  const localhostTag = grep(/(canonical|og:url|metadataBase|siteUrl|SITE_URL|baseUrl).{0,60}https?:\/\/localhost/i);
  if (localhostTag.length) report("alta", "localhost-url", "URL de localhost usada em metadados", "Use a URL de produção como padrão.", localhostTag);
  const robotsTexts = [...robotsServed, ...robotsRoot].filter((f) => /\.txt$/.test(f));
  for (const f of robotsTexts) if (/^\s*Disallow:\s*\/\s*$/im.test(read(f))) report("alta", "robots-block-all", "robots.txt bloqueia o site inteiro para algum robô", "Confirme se é intencional; em produção, libere as páginas públicas.", [{ file: f, line: read(f).split(/\r?\n/).findIndex((l) => /^\s*Disallow:\s*\/\s*$/i.test(l)) + 1 }]);
  const uaBlock = grep(/(GPTBot|ClaudeBot|PerplexityBot|OAI-SearchBot|CCBot)/, files.filter((f) => /(middleware|proxy)\.(t|j)s$|vercel\.json$|netlify\.toml$|nginx.*\.conf$|\.htaccess$/.test(f)));
  if (uaBlock.length) report("média", "ua-rules", "Regra específica para robôs de IA em middleware ou servidor", "Confirme se não bloqueia robôs de busca de IA.", uaBlock);
  const lorem = grep(/lorem ipsum/i, code.filter((f) => !/\.(json)$/.test(f)));
  if (lorem.length) report("baixa", "lorem", "Texto de preenchimento no código", "Confirme que não vai para produção.", lorem);
  const nativeImg = grep(/<img(?![^>]*\balt=)[^>]*>/i);
  if (nativeImg.length) report("baixa", "img-no-alt", "Imagem sem alt na mesma linha da tag", "Adicione alt, vazio se decorativa.", nativeImg);
  const collapsed = grep(/\{\s*(is)?(open|expanded|active\w*)(\s*===?\s*\w+)?\s*&&\s*[(<]/i);
  if (collapsed.length) report("média", "conditional-content", "Conteúdo montado só quando aberto (FAQ, aba): pode não estar no HTML", "Renderize sempre e oculte com hidden ou <details>.", collapsed);

  // ---------- Por tecnologia ----------
  const next = fw("Next.js");
  if (next) {
    const config = has(/(^|\/)next\.config\.(m?js|ts|mts)$/)[0];
    const streaming = major(next.version) > 15 || (major(next.version) === 15 && minor(next.version) >= 2);
    if (streaming && config && !/htmlLimitedBots/.test(read(config)) && grep(/generateMetadata/).length) report("média", "next-streaming-metadata", "Metadados assíncronos podem sair fora do <head> para robôs de IA", "Defina htmlLimitedBots em next.config (por exemplo /.*/) e meça o efeito no tempo de resposta.", [{ file: config }]);
    const clientPages = code.filter((f) => /(^|\/)app\/.*page\.(t|j)sx?$/.test(f) && /^\s*["']use client["']/.test(read(f)));
    if (clientPages.length) report("média", "next-client-page", "page com \"use client\" não pode exportar metadata", "Deixe a page no servidor e mova a interação para um componente cliente.", clientPages.map((file) => ({ file, line: 1 })));
    const layouts = code.filter((f) => /(^|\/)app\/layout\.(t|j)sx?$/.test(f));
    if (layouts.length && !layouts.some((f) => /metadataBase/.test(read(f)))) report("média", "next-metadata-base", "Layout raiz sem metadataBase", "Defina metadataBase com a URL de produção.", [{ file: layouts[0] }]);
    const ogUrl = layouts.filter((f) => /openGraph[\s\S]{0,400}\burl\s*:/.test(read(f)));
    if (ogUrl.length) report("média", "next-og-url-root", "og:url fixa no layout raiz é herdada pelas páginas", "Tire do layout e defina por página.", [{ file: ogUrl[0] }]);
    const dynamicRoot = layouts.filter((f) => /\b(headers|cookies)\(\)/.test(read(f)));
    if (dynamicRoot.length) report("baixa", "next-dynamic-root", "headers() ou cookies() no layout raiz torna todas as páginas dinâmicas", "Leia esses dados mais abaixo na árvore para permitir cache.", [{ file: dynamicRoot[0] }]);
  }
  const spa = frameworks.some((f) => ["Create React App", "Vite", "Angular", "Vue", "React"].includes(f.name)) && !frameworks.some((f) => SSR_CAPABLE.has(f.name)) && !grep(/vite-plugin-ssr|vike|@angular\/ssr|prerender|renderToString/, files.filter((f) => /package\.json$|config\.(t|j|m)js$/.test(f))).length;
  if (spa) report("alta", "spa-no-ssr", "Aplicação renderizada só no navegador", "Adote renderização no servidor ou pré-renderização das páginas públicas.");
  const astro = fw("Astro");
  if (astro) {
    const cfg = has(/(^|\/)astro\.config\.(m?js|ts)$/)[0];
    if (cfg && !/\bsite\s*:/.test(read(cfg))) report("média", "astro-site", "astro.config sem a propriedade site", "Defina site com a URL de produção.", [{ file: cfg }]);
    const only = grep(/client:only/);
    if (only.length) report("média", "astro-client-only", "client:only não gera HTML no servidor", "Troque por client:load ou client:visible se houver conteúdo.", only);
  }
  if (fw("Nuxt")) {
    const cfg = has(/(^|\/)nuxt\.config\.(t|j)s$/)[0];
    if (cfg && /ssr\s*:\s*false/.test(read(cfg))) report("alta", "nuxt-ssr-off", "ssr: false no Nuxt", "Ative SSR ou pré-renderize as páginas públicas.", [{ file: cfg }]);
  }
  const htmlShells = has(/(^|\/)(index|_document|_?layout|base|base_site|app|application\.html|root\.html|header|theme|default|baseof)\.(html?|tsx|jsx|astro|vue|svelte|php|blade\.php|html\.twig|erb|twig|njk|liquid|hbs|cshtml|heex|gohtml|tmpl)$/i).filter((f) => !isTest(f) && /<html[\s>]/i.test(read(f)));
  const noLang = htmlShells.filter((f) => !/<html[^>]*\blang\b/i.test(read(f)) && !/language_attributes/.test(read(f)));
  if (noLang.length) report("média", "html-lang", "<html> sem atributo lang", "Declare o idioma, como pt-BR.", noLang.map((file) => ({ file, line: read(file).split(/\r?\n/).findIndex((l) => /<html/i.test(l)) + 1 })));

  findings.sort((a, b) => RANK[a.severity] - RANK[b.severity] || a.id.localeCompare(b.id));
  return { root, frameworks, files: files.length, truncated: files.length >= MAX_FILES, seoFiles: { robots: [...robotsServed, ...robotsRoot], sitemap: has(/sitemap/i).slice(0, 10), llms: has(/llms(-full)?\.txt/i).slice(0, 5) }, findings };
};
