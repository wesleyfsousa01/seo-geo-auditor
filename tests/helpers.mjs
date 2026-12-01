// Site-modelo em memória: passa em todas as regras. Cada teste parte dele e quebra uma coisa.

export const ORIGIN = "https://exemplo.com.br";

const PARAGRAPH = "A torrefação artesanal controla temperatura e tempo para revelar o sabor de cada grão, e por isso a equipe registra a curva de torra de cada lote com data e hora. ";
const filler = (seed, n) => Array.from({ length: n }, (_, i) => `<p>No lote ${seed}${i}, a curva ${seed}-${i} chegou a ${180 + i} graus em ${8 + i} minutos, com perda de ${10 + i}% de massa e nota ${80 + i} na avaliação sensorial de ${seed}. Para quem compra, isso significa um café de sabor mais estável e uma entrega que não depende da sorte, como mostra o registro ${seed}${i * 7}.</p>`).join("");

export const pageHtml = ({ path = "/", title = "Café Serra Alta: torrefação artesanal", description = "Torrefação artesanal de cafés especiais em Minas Gerais, com rastreio de lote, curva de torra publicada e entrega em todo o Brasil.", lang = "pt-BR", ld, head = "", body, seed = "inicial", article = false, links = "" } = {}) => {
  const url = ORIGIN + (path === "/" ? "" : path);
  const graph = ld ?? [
    { "@type": "Organization", "@id": `${ORIGIN}/#org`, name: "Café Serra Alta", url: ORIGIN, logo: `${ORIGIN}/logo.png`, sameAs: ["https://www.instagram.com/cafeserraalta"] },
    ...(article
      ? [{ "@type": "BlogPosting", headline: title, datePublished: "2026-01-10", dateModified: "2026-02-01", author: { "@type": "Person", name: "Ana Prado" }, image: `${ORIGIN}/capa.png` }]
      : [{ "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Quanto tempo leva a entrega?", acceptedAnswer: { "@type": "Answer", text: "A entrega leva até cinco dias úteis em todo o Brasil." } }] }]),
  ];
  const main =
    body ??
    `<h1>${title}</h1><p>${PARAGRAPH}</p>
     <h2>Como funciona a torra em ${seed}?</h2><p>A torra leva de 8 a 14 minutos e é registrada em um gráfico público, para que cada cliente confira o ponto exato do seu lote.</p>${filler(seed, 10)}
     <h2>Quanto tempo leva a entrega?</h2><p>A entrega leva até cinco dias úteis em todo o Brasil.</p>
     <ul><li>Rastreio por lote</li><li>Frete fixo</li></ul>
     <p>Segundo a <a href="https://www.abic.com.br/">Associação Brasileira da Indústria de Café</a>, o consumo cresceu 2,5% em 2025.</p>
     <p>Veja também o <a href="/blog/torra">guia completo de torra</a>.</p>
     <img src="/grao.png" alt="Grãos torrados">${links}`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${url}"><meta property="og:title" content="${title}"><meta property="og:description" content="${description}"><meta property="og:image" content="${ORIGIN}/og.png"><meta property="og:url" content="${url}">${article ? '<meta property="og:type" content="article">' : ""}<meta name="twitter:card" content="summary_large_image">${head}<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script></head><body><header><nav><a href="/">Início</a><a href="/sobre">Sobre a torrefação</a><a href="/contato">Contato</a><a href="/blog/torra">Guia de torra</a></nav></header><main>${main}</main><footer><a href="https://www.instagram.com/cafeserraalta">Instagram</a><a href="mailto:oi@exemplo.com.br">E-mail</a></footer></body></html>`;
};

export const page = (path, opts = {}, extra = {}) => {
  const url = ORIGIN + (path === "/" ? "" : path);
  return { url, depth: path === "/" ? 0 : 1, finalUrl: url, chain: [{ url, status: 200 }], status: 200, error: null, headers: { "content-type": "text/html; charset=utf-8" }, html: pageHtml({ path, ...opts }), inlinks: [ORIGIN], inSitemap: true, ...extra };
};

export const DEFAULT_PAGES = () => [
  page("/"),
  page("/sobre", { title: "Sobre a torrefação Café Serra Alta", description: "Conheça a história da Café Serra Alta, quem assina as torras e como escolhemos os produtores parceiros em Minas Gerais e São Paulo.", seed: "sobre" }),
  page("/contato", { title: "Contato e atendimento Café Serra Alta", description: "Fale com a Café Serra Alta por e-mail ou telefone, veja o endereço da torrefação e o horário de atendimento para visitas e retiradas.", seed: "contato" }),
  page("/blog/torra", { title: "Guia de torra: do grão verde à xícara", description: "Entenda as fases da torra de café, os tempos de cada uma e como o ponto muda acidez, doçura e corpo, com exemplos medidos em lotes reais.", seed: "torra", article: true }),
];

const withRender = (p) => {
  const text = p.html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<head>[\s\S]*?<\/head>/, "").replace(/<\/?(p|h\d|li|ul|main|nav|header|footer|body|html|div|a)[^>]*>/g, "\n").replace(/<[^>]+>/g, "");
  return { ...p, rendered: { rendered: text, revealed: text, clicked: 0 } };
};

export const snapshot = (over = {}) => {
  const pages = (over.pages ?? DEFAULT_PAGES()).map((p) => (p.rendered === undefined && p.html ? withRender(p) : p));
  const urls = pages.map((p) => p.url);
  const view = (bot) => ({ bot, status: 200, words: 300, titleInHead: true });
  return {
    schema: 1,
    startUrl: ORIGIN,
    origin: ORIGIN,
    production: null,
    local: false,
    options: { maxPages: 100, maxRender: 40, render: true, botParity: true, privatePaths: ["/admin"], exclude: [], aiTraining: "allow" },
    env: { node: "v22", platform: "test", chrome: "Chrome/1", startedAt: "2026-03-01T10:00:00.000Z", finishedAt: "2026-03-01T10:01:00.000Z" },
    renderUnavailable: null,
    truncated: false,
    skippedByRobots: [],
    robots: { status: 200, ok: true, error: null, body: `User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${ORIGIN}/sitemap.xml` },
    sitemaps: [{ url: `${ORIGIN}/sitemap.xml`, status: 200, valid: true, isIndex: false, urls, lastmods: ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-02-01"] }],
    sitemapUrls: urls,
    sitemapChecks: [],
    notFound: { status: 404 },
    llms: { status: 200, body: "# Café Serra Alta\n\n> Torrefação" },
    home: { status: 200, chain: [], headers: { "strict-transport-security": "max-age=31536000" } },
    http: { start: "http://exemplo.com.br/", finalUrl: ORIGIN, status: 200, hops: 1, error: null },
    alternate: { start: "https://www.exemplo.com.br/", finalUrl: ORIGIN, status: 200, hops: 1, error: null },
    trailing: { start: `${ORIGIN}/sobre/`, finalUrl: `${ORIGIN}/sobre`, status: 200, hops: 1, error: null },
    languages: ["pt-BR", "en-US", "es-ES"].map((value) => ({ value, status: 200, finalUrl: ORIGIN, lang: "pt-BR" })),
    privateChecks: [{ path: "/admin", status: 200, redirected: false, noindex: true, blocked: false, inSitemap: false }],
    parity: [{ url: ORIGIN, baseline: view("navegador"), bots: ["Googlebot", "GPTBot"].map(view) }],
    ogImages: [{ url: `${ORIGIN}/og.png`, status: 200, type: "image/png" }],
    linkChecks: [],
    ...over,
    pages,
  };
};
