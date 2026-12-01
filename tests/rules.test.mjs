import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ALL_RULES, evaluate } from "../src/evaluate.mjs";
import { DEFAULT_PAGES, ORIGIN, page, pageHtml, snapshot } from "./helpers.mjs";

const status = (snap, id) => {
  const r = evaluate(snap);
  const rule = ALL_RULES.find((x) => x.id === id);
  if (rule.scope === "site") return r.siteChecks.find((c) => c.id === id).s;
  const all = r.pages.map((p) => p.checks.find((c) => c.id === id).s);
  return all.includes("error") ? "error" : all.includes("fail") ? "fail" : all.includes("pass") ? "pass" : "na";
};

// Troca o HTML da página /sobre (ou de outra) por uma versão com um defeito.
const mutate = (fn, path = "/sobre") => {
  const pages = DEFAULT_PAGES().map((p) => (p.url === ORIGIN + (path === "/" ? "" : path) ? { ...p, html: fn(p.html) } : p));
  return snapshot({ pages });
};
const swap = (a, b, path) => mutate((h) => {
  assert.ok(typeof a === "string" ? h.includes(a) : a.test(h), `trecho não encontrado: ${a}`);
  return h.replace(a, b);
}, path);
const meta = (tag, path) => swap("</head>", `${tag}</head>`, path);
const extraPage = (p) => snapshot({ pages: [...DEFAULT_PAGES(), p] });
const patch = (fn) => {
  const s = snapshot();
  fn(s);
  return s;
};
const LONG = "palavra ".repeat(130);

// Um defeito por regra. O teste final garante que nenhuma regra fica sem caso de reprovação.
const FAILS = {
  "title-present": () => swap(/<title>.*?<\/title>/, ""),
  "title-length": () => swap(/<title>.*?<\/title>/, "<title>Curto</title>"),
  "title-unique": () => swap(/<title>.*?<\/title>/, "<title>Café Serra Alta: torrefação artesanal</title>"),
  "title-single": () => meta("<title>Outro título qualquer</title>"),
  "description-present": () => swap(/<meta name="description"[^>]*>/, ""),
  "description-length": () => swap(/<meta name="description"[^>]*>/, '<meta name="description" content="curta">'),
  "description-unique": () => swap(/<meta name="description"[^>]*>/, '<meta name="description" content="Torrefação artesanal de cafés especiais em Minas Gerais, com rastreio de lote, curva de torra publicada e entrega em todo o Brasil.">'),
  "canonical-present": () => swap(/<link rel="canonical"[^>]*>/, ""),
  "canonical-valid": () => meta('<link rel="canonical" href="https://outro.com/">'),
  "canonical-target": () => swap(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${ORIGIN}">`),
  "metadata-in-head": () => mutate((h) => { const t = /<title>.*?<\/title>/.exec(h)[0]; return h.replace(t, "").replace("<main>", `${t}<main>`); }),
  "lang-valid": () => swap('lang="pt-BR"', 'lang="portugues"'),
  "lang-matches": () => swap('lang="pt-BR"', 'lang="en"'),
  "h1-single": () => swap(/<h1>.*?<\/h1>/, "<h1></h1>"),
  "heading-order": () => swap("<h2>", "<h4>"),
  "main-landmark": () => swap("<footer>", "<main>b</main><footer>"),
  "images-alt": () => swap(' alt="Grãos torrados"', ""),
  viewport: () => swap(/<meta name="viewport"[^>]*>/, ""),
  charset: () => patch((s) => { s.pages[1].html = s.pages[1].html.replace('<meta charset="utf-8">', ""); s.pages[1].headers = { "content-type": "text/html" }; }),
  "no-meta-refresh": () => meta('<meta http-equiv="refresh" content="0;url=/x">'),
  "og-complete": () => swap(/<meta property="og:image"[^>]*>/, ""),
  "og-image-works": () => patch((s) => (s.ogImages[0].status = 404)),
  "og-url-consistent": () => swap(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${ORIGIN}">`),
  "twitter-card": () => swap(/<meta name="twitter:card"[^>]*>/, ""),
  "hreflang-valid": () => meta(`<link rel="alternate" hreflang="portugues" href="${ORIGIN}/sobre">`),
  "url-friendly": () => extraPage(page("/Pagina_Feia", { title: "Uma página de endereço ruim", description: "x".repeat(90), seed: "feia" })),
  https: () => patch((s) => { s.pages[1].finalUrl = s.pages[1].finalUrl.replace("https", "http"); }),
  "mixed-content": () => swap('src="/grao.png"', 'src="http://cdn.exemplo.com/grao.png"'),
  "crawl-depth": () => patch((s) => (s.pages[1].depth = 5)),
  "not-orphan": () => patch((s) => (s.pages[1].inlinks = [])),
  "in-sitemap": () => patch((s) => (s.pages[1].inSitemap = false)),
  "anchor-text": () => swap("</main>", '<p><a href="/contato">clique aqui</a></p></main>'),
  "no-placeholder": () => swap("</main>", "<p>Lorem ipsum dolor sit amet</p></main>"),
  "ai-search-bots": () => patch((s) => (s.robots.body += "\n\nUser-agent: OAI-SearchBot\nDisallow: /")),
  "bot-parity": () => patch((s) => (s.parity[0].bots[1].status = 403)),
  "snippet-allowed": () => meta('<meta name="robots" content="max-snippet:0">'),
  "ssr-coverage": () => patch((s) => { s.pages[1].rendered = { rendered: "Texto que só existe no navegador e nunca no servidor", revealed: "", clicked: 0 }; }),
  "interactive-in-html": () => patch((s) => { const r = s.pages[1].rendered; s.pages[1].rendered = { ...r, revealed: `${r.rendered}\nResposta que só aparece depois do clique no botão` }; }),
  "jsonld-present": () => swap(/<script type="application\/ld\+json">/, '<script type="application/ld+json">{'),
  "jsonld-specific": () => extraPage(page("/loja", { title: "Loja da Café Serra Alta online", description: "y".repeat(90), seed: "loja", ld: [{ "@type": "Organization", name: "Café Serra Alta", url: ORIGIN }] })),
  "jsonld-valid": () => swap('"name":"Café Serra Alta","url":"https://exemplo.com.br"', '"url":"isto nao e url"'),
  "jsonld-faq-visible": () => swap("<p>A entrega leva até cinco dias úteis em todo o Brasil.</p>", ""),
  "article-author": () => swap(',"author":{"@type":"Person","name":"Ana Prado"}', "", "/blog/torra"),
  "article-dates": () => swap(',"dateModified":"2026-02-01"', "", "/blog/torra"),
  "content-depth": () => extraPage(page("/rasa", { title: "Uma página bem rasa mesmo", description: "z".repeat(90), body: "<h1>Página rasa</h1><p>Pouco texto.</p>" })),
  "near-duplicate": () => extraPage(page("/sobre-nos", { title: "Sobre nós, outra versão da página", description: "w".repeat(90), seed: "sobre" })),
  "direct-answer": () => swap(/<\/h2><p>/g, "</h2><ul><li>item</li></ul><p>"),
  "question-headings": () => mutate((h) => h.replace(/<h2>[^<]*<\/h2>/g, "<h2>Fases</h2>"), "/blog/torra"),
  "verifiable-facts": () => mutate((h) => h.replace(/(<main>[\s\S]*<\/main>)/, (m) => m.replace(/\d+[%.,]?\d*/g, "x"))),
  "cites-sources": () => swap(/<a href="https:\/\/www\.abic[^>]*>/, '<a href="/sobre">', "/blog/torra"),
  scannable: () => mutate((h) => h.replace(/<ul>[\s\S]*?<\/ul>/g, "").replace("</main>", `${"<p>texto corrido sem lista nenhuma nesta parte do artigo publicado aqui</p>".repeat(60)}</main>`)),
  "short-paragraphs": () => swap("</main>", `<p>${LONG}</p></main>`),

  "home-indexable": () => meta('<meta name="robots" content="none">', "/"),
  "robots-txt": () => patch((s) => (s.robots = { status: 404, ok: false, error: null, body: "" })),
  "robots-sitemap": () => patch((s) => (s.robots.body = "User-agent: *\nAllow: /")),
  "robots-assets": () => patch((s) => (s.robots.body += "\nDisallow: /*.js$")),
  "private-noindex": () => patch((s) => (s.privateChecks[0].blocked = true)),
  "private-not-in-sitemap": () => patch((s) => (s.privateChecks[0].inSitemap = true)),
  sitemap: () => patch((s) => (s.sitemaps[0].valid = false)),
  "sitemap-urls-ok": () => patch((s) => { s.sitemapUrls.push(`${ORIGIN}/sumiu`); s.sitemapChecks.push({ url: `${ORIGIN}/sumiu`, status: 404 }); }),
  "sitemap-indexable-only": () => meta('<meta name="robots" content="noindex">'),
  "sitemap-coverage": () => patch((s) => (s.pages[1].inSitemap = false)),
  "sitemap-lastmod": () => patch((s) => (s.sitemaps[0].lastmods = Array(6).fill("2026-03-01"))),
  "real-404": () => patch((s) => (s.notFound.status = 200)),
  "http-to-https": () => patch((s) => (s.http = { ...s.http, finalUrl: "http://exemplo.com.br", hops: 0 })),
  "www-alternate": () => patch((s) => (s.alternate = { ...s.alternate, status: 0, error: "ENOTFOUND" })),
  "trailing-slash": () => patch((s) => { s.trailing = { ...s.trailing, hops: 3 }; }),
  "broken-links": () => swap("</main>", '<p><a href="/nao-existe">Página antiga</a></p></main>') && patch((s) => { s.pages[1].html = s.pages[1].html.replace("</main>", '<p><a href="/nao-existe">Página antiga</a></p></main>'); s.linkChecks.push({ url: `${ORIGIN}/nao-existe`, status: 404, hops: 0 }); }),
  "internal-redirects": () => patch((s) => s.linkChecks.push({ url: `${ORIGIN}/antiga`, status: 200, hops: 1 })),
  hsts: () => patch((s) => (s.home.headers = {})),
  "org-entity": () => swap('"name":"Café Serra Alta",', "", "/"),
  "org-sameas": () => swap(/,"sameAs":\[[^\]]*\]/, "", "/"),
  "consistent-entity": () => swap('<footer><a href="https://www.instagram.com/cafeserraalta">', '<footer><a href="https://www.instagram.com/outro.perfil">'),
  "about-contact": () => patch((s) => { s.pages = s.pages.filter((p) => !/sobre|contato/.test(p.url)).map((p) => ({ ...p, html: p.html.replace(/<a href="\/(sobre|contato)">[^<]*<\/a>/g, "").replace(/<a href="mailto[^<]*<\/a>/, "") })); }),
  "language-by-url": () => patch((s) => (s.languages[1].lang = "en")),
  "ai-training-policy": () => patch((s) => (s.options.aiTraining = "block")),
  "llms-txt": () => patch((s) => (s.llms = { status: 404, body: "" })),
};

describe("site-modelo", () => {
  const r = evaluate(snapshot());
  it("não reprova em nenhuma regra", () => {
    const bad = [...r.siteChecks, ...r.pages.flatMap((p) => p.checks.map((c) => ({ ...c, url: p.url })))].filter((c) => c.s === "fail" || c.s === "error");
    assert.deepEqual(bad, []);
  });
  it("tira 100 em tudo", () => assert.deepEqual(r.scores, { overall: 100, seo: 100, geo: 100, content: 100 }));
  it("toda regra chega a ser aplicada, salvo hreflang, sem versão de idioma", () => {
    const never = ALL_RULES.filter((x) => ![...r.siteChecks, ...r.pages.flatMap((p) => p.checks)].some((c) => c.id === x.id && c.s === "pass")).map((x) => x.id);
    assert.deepEqual(never.sort(), ["hreflang-valid", "interactive-in-html"]);
  });
});

describe("cada regra reprova o defeito que deve pegar", () => {
  for (const [id, build] of Object.entries(FAILS)) it(id, () => assert.equal(status(build(), id), "fail"));
  it("nenhuma regra sem caso de reprovação", () => assert.deepEqual(ALL_RULES.map((r) => r.id).filter((id) => !FAILS[id]), []));
});

describe("regras com leitura delicada", () => {
  it("hreflang recíproco passa", () => {
    const tags = `<link rel="alternate" hreflang="pt-BR" href="${ORIGIN}/sobre"><link rel="alternate" hreflang="en" href="${ORIGIN}/en/about"><link rel="alternate" hreflang="x-default" href="${ORIGIN}/sobre">`;
    const pages = DEFAULT_PAGES().map((p) => (p.url.endsWith("/sobre") ? { ...p, html: p.html.replace("</head>", `${tags}</head>`) } : p));
    pages.push(page("/en/about", { title: "About the Serra Alta roastery", description: "k".repeat(90), seed: "about", head: tags }));
    assert.equal(status(snapshot({ pages }), "hreflang-valid"), "pass");
  });
  it("FAQ oculta mas presente no HTML passa", () => {
    const s = snapshot();
    const p = s.pages[1];
    p.html = p.html.replace("</main>", "<div hidden>Resposta escondida por CSS, porém presente no HTML</div></main>");
    p.rendered = { ...p.rendered, revealed: `${p.rendered.rendered}\nResposta escondida por CSS, porém presente no HTML` };
    assert.equal(status(s, "interactive-in-html"), "pass");
  });
  it("alt vazio (decorativa) passa", () => assert.equal(status(swap('alt="Grãos torrados"', 'alt=""'), "images-alt"), "pass"));
  it("noindex tira a página da nota, sem reprovar as demais", () => {
    const r = evaluate(meta('<meta name="googlebot" content="noindex">'));
    assert.ok(r.excluded.some((e) => e.url.endsWith("/sobre") && e.reason === "noindex"));
    assert.equal(r.pages.length, 3);
  });
  it("X-Robots-Tag de outro robô não conta; geral conta", () => {
    const other = patch((s) => (s.pages[1].headers = { ...s.pages[1].headers, "x-robots-tag": "otherbot: noindex" }));
    assert.equal(evaluate(other).pages.length, 4);
    const general = patch((s) => (s.pages[1].headers = { ...s.pages[1].headers, "x-robots-tag": "noindex, nofollow" }));
    assert.equal(evaluate(general).pages.length, 3);
  });
  it("canonical errada para a inicial continua na nota e reprova", () => {
    const r = evaluate(FAILS["canonical-target"]());
    assert.equal(r.pages.length, 4);
  });
  it("área interna com login passa; só noindex passa", () => {
    assert.equal(status(patch((s) => (s.privateChecks[0] = { path: "/admin", status: 401, redirected: false, noindex: false, blocked: true, inSitemap: false })), "private-noindex"), "pass");
    assert.equal(status(snapshot(), "private-noindex"), "pass");
  });
  it("em localhost, canonical de produção vale", () => {
    const s = JSON.parse(JSON.stringify(snapshot()).replaceAll(`"url":"${ORIGIN}`, '"url":"http://localhost:3000').replaceAll(`"finalUrl":"${ORIGIN}`, '"finalUrl":"http://localhost:3000'));
    s.origin = "http://localhost:3000";
    s.production = ORIGIN;
    s.local = true;
    assert.equal(status(s, "canonical-target"), "pass");
    assert.equal(status(s, "https"), "na");
  });
});

it("pageHtml é um HTML completo", () => assert.match(pageHtml(), /<\/html>$/));
