// Coleta: a única etapa que toca rede e navegador. Produz um snapshot que a avaliação lê sem depender do site.

import { gunzipSync } from "node:zlib";

import { analyzePage } from "./analyze.mjs";
import { launchChrome, renderPage } from "./chrome.mjs";
import { isAllowed, parseRobots } from "./robots.mjs";
import { isLocal, normUrl, pathOf, pool, sleep } from "./util.mjs";

export const SNAPSHOT_SCHEMA = 1;
export const CRAWLER_TOKEN = "SeoGeoAuditor";
const CRAWLER_UA = `Mozilla/5.0 (compatible; ${CRAWLER_TOKEN}/0.1)`;
const BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const PARITY_UAS = {
  Googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  Bingbot: "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "OAI-SearchBot": "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
  "Claude-SearchBot": "Mozilla/5.0 (compatible; Claude-SearchBot/1.0)",
  PerplexityBot: "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  GPTBot: "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)",
};
const KEEP_HEADERS = ["content-type", "content-encoding", "x-robots-tag", "cache-control", "strict-transport-security", "location", "vary", "server", "link"];
const MAX_BODY = 5 * 1024 * 1024;
// Limite do protocolo de sitemaps: 50 MB sem compressão.
const MAX_SITEMAP = 52 * 1024 * 1024;

export const DEFAULTS = {
  maxPages: 100,
  maxRender: 40,
  concurrency: 4,
  render: true,
  botParity: true,
  respectRobots: true,
  timeoutMs: 20000,
  delayMs: 50,
  privatePaths: [],
  exclude: [],
  productionOrigin: null,
  aiTraining: "ignore",
};

const readBody = async (res, max) => {
  if (!res.body) return Buffer.alloc(0);
  const chunks = [];
  let size = 0;
  for await (const c of res.body) {
    chunks.push(c);
    size += c.length;
    if (size > max) break;
  }
  return Buffer.concat(chunks);
};

// Sites antigos ainda servem ISO-8859-1 ou Windows-1252: sem isso, acento vira lixo e a comparação com o navegador falha.
const decodeBody = (buf, contentType) => {
  const head = buf.subarray(0, 2048).toString("latin1");
  const label = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(label).decode(buf);
  } catch {
    return buf.toString("utf8");
  }
};

const fetchOnce = async (url, opt = {}) => {
  try {
    const res = await fetch(url, {
      method: opt.method ?? "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(opt.timeoutMs ?? DEFAULTS.timeoutMs),
      headers: { "user-agent": opt.ua ?? CRAWLER_UA, accept: "text/html,application/xhtml+xml,*/*;q=0.8", ...(opt.headers ?? {}) },
    });
    const headers = Object.fromEntries(KEEP_HEADERS.map((h) => [h, res.headers.get(h)]).filter(([, v]) => v));
    const buf = opt.method === "HEAD" ? Buffer.alloc(0) : await readBody(res, opt.maxBody ?? MAX_BODY);
    const body = opt.gunzip && buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf, { maxOutputLength: MAX_SITEMAP }).toString("utf8") : decodeBody(buf, headers["content-type"]);
    return { status: res.status, headers, body, retryAfter: Number(res.headers.get("retry-after")) || 0 };
  } catch (e) {
    return { status: 0, headers: {}, body: "", error: String(e.cause?.code ?? e.name ?? e) };
  }
};

// Uma nova tentativa em falha de rede ou limite de ritmo: evita que um soluço vire achado.
const get = async (url, opt) => {
  const first = await fetchOnce(url, opt);
  if (![0, 429, 503].includes(first.status)) return first;
  await sleep(first.status === 0 ? 500 : Math.min(Math.max(first.retryAfter, 1), 10) * 1000);
  return fetchOnce(url, opt);
};

const follow = async (url, opt) => {
  const chain = [];
  let current = url;
  for (let i = 0; i < 10; i++) {
    const r = await get(current, opt);
    chain.push({ url: current, status: r.status });
    if (r.status >= 300 && r.status < 400 && r.headers.location) {
      try {
        current = new URL(r.headers.location, current).toString();
      } catch {
        return { ...r, finalUrl: current, chain };
      }
      continue;
    }
    return { ...r, finalUrl: current, chain };
  }
  return { status: 0, headers: {}, body: "", error: "REDIRECT_LOOP", finalUrl: current, chain };
};

const matches = (patterns, path) => patterns.some((p) => (p.endsWith("*") ? path.startsWith(p.slice(0, -1)) : path === p));
const locs = (xml) => [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/gi)].map((m) => m[1].trim().replace(/&amp;/g, "&"));

export const collect = async (startUrl, options = {}, log = () => {}) => {
  const opt = { ...DEFAULTS, ...options };
  const net = { timeoutMs: opt.timeoutMs };
  const startedAt = new Date().toISOString();
  const start = await follow(startUrl, net);
  if (start.status === 0) throw new Error(`Não consegui acessar ${startUrl}: ${start.error}`);
  if (start.status >= 400) throw new Error(`${start.finalUrl} respondeu HTTP ${start.status}. ${[401, 403, 429, 503].includes(start.status) ? `O site exige login ou o firewall bloqueou o auditor: libere o user-agent ${CRAWLER_TOKEN} ou audite um ambiente sem essa proteção.` : "Confira o endereço."}`);
  const origin = new URL(start.finalUrl).origin;
  const local = isLocal(origin);

  const robotsRes = await get(`${origin}/robots.txt`, net);
  const robotsOk = robotsRes.status === 200 && !/<html/i.test(robotsRes.body.slice(0, 500));
  const robots = robotsOk ? parseRobots(robotsRes.body) : null;

  // Em localhost, sitemap e canonical apontam para produção: a origem de produção equivale à local.
  let production = opt.productionOrigin ? new URL(opt.productionOrigin).origin : null;
  const toBase = (u) => {
    try {
      const x = new URL(u, origin);
      return production && x.origin === production ? origin + x.pathname + x.search : x.toString();
    } catch {
      return u;
    }
  };
  if (local && !production && robots?.sitemaps[0]) {
    try {
      const o = new URL(robots.sitemaps[0]).origin;
      if (o !== origin) production = o;
    } catch {
      // Declaração de sitemap inválida: vira achado na avaliação.
    }
  }

  const sitemaps = [];
  const sitemapQueue = (robots?.sitemaps.length ? robots.sitemaps : [`${origin}/sitemap.xml`]).map(toBase);
  const seenMaps = new Set();
  while (sitemapQueue.length && sitemaps.length < 20) {
    const u = sitemapQueue.shift();
    if (seenMaps.has(u)) continue;
    seenMaps.add(u);
    const r = await follow(u, { ...net, gunzip: true, maxBody: MAX_SITEMAP });
    const isIndex = /<sitemapindex/i.test(r.body);
    const valid = r.status === 200 && /<(urlset|sitemapindex)/i.test(r.body);
    const urls = valid ? locs(r.body) : [];
    sitemaps.push({ url: u, status: r.status, valid, isIndex, urls: isIndex ? [] : urls, lastmods: valid && !isIndex ? [...r.body.matchAll(/<lastmod>\s*([^<]+)/gi)].map((m) => m[1].trim().slice(0, 10)) : [] });
    if (isIndex) sitemapQueue.push(...urls.map(toBase));
  }
  const sitemapUrls = [...new Set(sitemaps.flatMap((s) => s.urls).map((u) => normUrl(toBase(u))))];

  // ---------- Rastreamento ----------
  const pages = new Map();
  const queued = new Map();
  const inlinks = new Map();
  const skippedByRobots = [];
  const enqueue = (u, depth) => {
    const n = normUrl(u);
    if (queued.has(n)) return;
    // <loc> malformado: a regra sitemap-urls-ok acusa, e o rastreamento segue.
    if (!URL.canParse(n)) return;
    const path = pathOf(n);
    if (new URL(n).origin !== origin || matches(opt.exclude, path)) return;
    if (opt.respectRobots && !isAllowed(robots, CRAWLER_TOKEN, path)) {
      queued.set(n, depth);
      skippedByRobots.push(n);
      return;
    }
    queued.set(n, depth);
    frontier.push({ url: n, depth });
  };
  let frontier = [];
  enqueue(start.finalUrl, 0);
  const drain = async () => {
    while (frontier.length && pages.size < opt.maxPages) {
      const batch = frontier.splice(0, opt.maxPages - pages.size);
      const done = await pool(batch, opt.concurrency, async ({ url, depth }) => {
        if (opt.delayMs) await sleep(opt.delayMs);
        const r = await follow(url, net);
        const isHtml = /html/i.test(r.headers["content-type"] ?? "");
        const facts = r.status === 200 && isHtml && new URL(r.finalUrl).origin === origin ? analyzePage(r.body, r.finalUrl, r.headers) : null;
        return { url, depth, r, facts };
      });
      for (const { url, depth, r, facts } of done) {
        pages.set(url, { url, depth, finalUrl: normUrl(r.finalUrl), chain: r.chain, status: r.status, error: r.error ?? null, headers: r.headers, html: facts ? r.body : "" });
        for (const l of facts?.links ?? []) {
          if (!l.internal) continue;
          if (!inlinks.has(l.url)) inlinks.set(l.url, new Set());
          if (l.url !== url) inlinks.get(l.url).add(url);
          if (l.isPage && !l.hasQuery && !l.nofollow) enqueue(l.url, depth + 1);
        }
      }
      log(`rastreadas ${pages.size} páginas`);
    }
  };
  await drain();
  for (const u of sitemapUrls) enqueue(u, null);
  await drain();
  const truncated = frontier.length > 0;
  if (![...pages.values()].some((p) => p.html)) log(skippedByRobots.length ? "ATENÇÃO: o robots.txt impede o auditor de ler o site. Se o site é seu, use --ignore-robots." : "ATENÇÃO: nenhuma página HTML foi lida.");

  // ---------- Links internos ainda não verificados ----------
  const targets = [...inlinks.keys()].filter((u) => !pages.has(u) && !skippedByRobots.includes(u)).sort().slice(0, 400);
  const linkChecks = await pool(targets, opt.concurrency, async (u) => {
    let r = await follow(u, { ...net, method: "HEAD" });
    if ([0, 403, 405, 501].includes(r.status)) r = await follow(u, net);
    return { url: u, status: r.status, hops: r.chain.length - 1 };
  });
  const uncheckedSitemap = sitemapUrls.filter((u) => !pages.has(u) && !skippedByRobots.includes(u)).slice(0, 300);
  const sitemapChecks = await pool(uncheckedSitemap, opt.concurrency, async (u) => {
    const r = await get(u, net);
    return { url: u, status: r.status };
  });

  // ---------- Sondas do site ----------
  log("sondas do site");
  const notFound = await get(`${origin}/seo-geo-auditor-pagina-inexistente-404`, net);
  const llms = await get(`${origin}/llms.txt`, net);
  const host = new URL(origin).host;
  const bare = host.replace(/^www\./, "");
  const isApexLike = bare.split(".").length <= 2 || /\.(com|net|org|gov|edu|co|ind|art|blog|app|dev)\.[a-z]{2}$/.test(bare) && bare.split(".").length === 3;
  const probe = async (u) => {
    const r = await follow(u, { ...net, ua: BROWSER_UA });
    return { start: u, finalUrl: normUrl(r.finalUrl), status: r.status, hops: r.chain.length - 1, error: r.error ?? null };
  };
  const http = !local && origin.startsWith("https:") ? await probe(origin.replace("https:", "http:") + "/") : null;
  const alternate = !local && isApexLike ? await probe(`https://${host.startsWith("www.") ? bare : `www.${bare}`}/`) : null;
  const sample = [...pages.values()].find((p) => p.status === 200 && p.url !== normUrl(origin) && p.html);
  const trailing = sample ? await probe(`${sample.url}/`) : null;
  const langProbe = async (value) => {
    const r = await follow(`${origin}/`, { ...net, headers: { "accept-language": value } });
    return { value, status: r.status, finalUrl: normUrl(r.finalUrl), lang: r.status === 200 ? analyzePage(r.body, r.finalUrl, r.headers).lang : null };
  };
  const languages = [await langProbe("pt-BR"), await langProbe("en-US"), await langProbe("es-ES")];
  const privateChecks = await pool(opt.privatePaths, 2, async (path) => {
    const r = await follow(origin + path, net);
    const facts = r.status === 200 && r.body ? analyzePage(r.body, r.finalUrl, r.headers) : null;
    return { path, status: r.status, redirected: normUrl(r.finalUrl) !== normUrl(origin + path), noindex: facts?.robots.noindex ?? false, blocked: !!robots && !isAllowed(robots, "Googlebot", path), inSitemap: sitemapUrls.includes(normUrl(origin + path)) };
  });

  // ---------- Paridade entre robôs ----------
  const okPages = [...pages.values()].filter((p) => p.html).sort((a, b) => (a.depth ?? 99) - (b.depth ?? 99) || a.url.localeCompare(b.url));
  const parity = [];
  if (opt.botParity) {
    for (const p of okPages.slice(0, 5)) {
      const base = { bot: "navegador", ...(await get(p.url, { ...net, ua: BROWSER_UA })) };
      const bots = await pool(Object.entries(PARITY_UAS), 2, async ([bot, ua]) => ({ bot, ...(await get(p.url, { ...net, ua })) }));
      const view = (x) => {
        const f = x.status === 200 ? analyzePage(x.body, p.url, x.headers) : null;
        return { bot: x.bot, status: x.status, words: f?.words ?? 0, titleInHead: f ? f.metaInHead && !!f.title : null };
      };
      parity.push({ url: p.url, baseline: view(base), bots: bots.map(view) });
    }
  }

  // ---------- Imagens sociais ----------
  const ogUrls = [...new Set(okPages.map((p) => analyzePage(p.html, p.finalUrl, p.headers).ogImage).filter(Boolean))].slice(0, 60);
  const ogImages = await pool(ogUrls, opt.concurrency, async (u) => {
    let r = await follow(toBase(u), { ...net, method: "HEAD" });
    if (r.status !== 200) r = await follow(toBase(u), net);
    return { url: u, status: r.status, type: r.headers["content-type"] ?? null };
  });

  // ---------- Renderização ----------
  let chromeVersion = null;
  let renderUnavailable = null;
  if (opt.render && okPages.length) {
    try {
      const chrome = await launchChrome();
      chromeVersion = chrome.version;
      try {
        const list = okPages.slice(0, opt.maxRender);
        log(`renderizando ${list.length} páginas com ${chrome.version}`);
        await pool(list, 2, async (p) => {
          try {
            p.rendered = await renderPage(chrome, p.finalUrl, BROWSER_UA);
          } catch (e) {
            p.rendered = { error: String(e.message ?? e).slice(0, 160) };
          }
        });
      } finally {
        await chrome.close();
      }
    } catch (e) {
      renderUnavailable = String(e.message ?? e);
    }
  }

  return {
    schema: SNAPSHOT_SCHEMA,
    startUrl,
    origin,
    production,
    local,
    options: { maxPages: opt.maxPages, maxRender: opt.maxRender, render: opt.render, botParity: opt.botParity, privatePaths: opt.privatePaths, exclude: opt.exclude, aiTraining: opt.aiTraining },
    env: { node: process.version, platform: process.platform, chrome: chromeVersion, startedAt, finishedAt: new Date().toISOString() },
    renderUnavailable,
    truncated,
    skippedByRobots: skippedByRobots.sort(),
    robots: { status: robotsRes.status, ok: robotsOk, error: robotsRes.error ?? null, body: robotsOk ? robotsRes.body : "" },
    sitemaps,
    sitemapUrls,
    sitemapChecks,
    notFound: { status: notFound.status },
    llms: { status: llms.status, body: llms.status === 200 && !/<html/i.test(llms.body.slice(0, 300)) ? llms.body.slice(0, 20000) : "" },
    home: { status: start.status, chain: start.chain, headers: start.headers },
    http,
    alternate,
    trailing,
    languages,
    privateChecks,
    parity,
    ogImages,
    linkChecks,
    pages: [...pages.values()].sort((a, b) => a.url.localeCompare(b.url)).map((p) => ({ ...p, inlinks: [...(inlinks.get(p.url) ?? [])].sort(), inSitemap: sitemapUrls.includes(p.url) })),
  };
};
