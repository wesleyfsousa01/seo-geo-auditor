// Avaliação: função pura sobre o snapshot. Mesmo snapshot + mesma régua = mesmo resultado e mesmo hash.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { analyzePage, hiddenByInteraction, ssrCoverage } from "./analyze.mjs";
import { parseRobots } from "./robots.mjs";
import { PAGE_RULES } from "./rules/page.mjs";
import { SITE_RULES } from "./rules/site.mjs";
import { normText, normUrl, round1, sha256, stableStringify } from "./util.mjs";

export const RULESET = "1.1.0";
export const CATEGORIES = { seo: { label: "SEO técnico", w: 0.45 }, geo: { label: "GEO (prontidão para IA)", w: 0.4 }, content: { label: "Conteúdo citável", w: 0.15 } };

const HERE = dirname(fileURLToPath(import.meta.url));
// O hash cobre tudo o que influencia a nota: régua, análise, parser e pontuação.
export const RULESET_HASH = (() => {
  const files = ["analyze.mjs", "evaluate.mjs", "html.mjs", "robots.mjs", "util.mjs", ...readdirSync(join(HERE, "rules")).sort().map((f) => `rules/${f}`)];
  return sha256(files.map((f) => `${f}\n${readFileSync(join(HERE, f), "utf8").replace(/\r\n/g, "\n")}`).join("\n")).slice(0, 12);
})();
export const RULESET_ID = `${RULESET}-${RULESET_HASH}`;

export const ALL_RULES = [...SITE_RULES.map((r) => ({ ...r, scope: "site" })), ...PAGE_RULES.map((r) => ({ ...r, scope: "page" }))];
export const RULE_BY_ID = new Map(ALL_RULES.map((r) => [r.id, r]));

const SOCIAL = { "linkedin.com": "LinkedIn", "instagram.com": "Instagram", "facebook.com": "Facebook", "youtube.com": "YouTube", "x.com": "X", "twitter.com": "X", "tiktok.com": "TikTok", "github.com": "GitHub" };
const SHARE = /\/(sharer|share|intent|shareArticle|sharing|watch|embed|reel|p|status|posts|pulse)(\/|\?|$)/i;

// Link malformado no site auditado não pode derrubar a avaliação.
const safeDecode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const normalize = (res) => {
  if (res === null || res === undefined) return { s: "na" };
  if (typeof res === "boolean") return { s: res ? "pass" : "fail" };
  return res;
};

const runRule = (rule, ctx) => {
  try {
    return normalize(rule.test(ctx));
  } catch (e) {
    return { s: "error", d: `erro interno da regra: ${String(e.message ?? e).slice(0, 120)}` };
  }
};

// Erro de medição conta como reprovado na nota oficial: falha de coleta nunca melhora o resultado.
const tally = (checks, errorAsPass) => {
  let total = 0;
  let got = 0;
  for (const c of checks) {
    const w = RULE_BY_ID.get(c.id).w;
    if (c.s === "na" || w === 0) continue;
    total += w;
    if (c.s === "pass" || (errorAsPass && c.s === "error")) got += w;
  }
  return { total, got };
};

// Cada regra pesa o que vale: as do site entram uma vez, as de página pela média das páginas em que se aplicam.
export const score = (siteChecks, pages, errorAsPass = false) => {
  const out = {};
  for (const cat of Object.keys(CATEGORIES)) {
    const inCat = (cs) => cs.filter((c) => RULE_BY_ID.get(c.id).cat === cat);
    const site = tally(inCat(siteChecks), errorAsPass);
    const per = pages.map((p) => tally(inCat(p.checks), errorAsPass)).filter((x) => x.total > 0);
    const pageWeight = per.length ? per.reduce((a, x) => a + x.total, 0) / per.length : 0;
    const pageRatio = per.length ? per.reduce((a, x) => a + x.got / x.total, 0) / per.length : 0;
    const total = site.total + pageWeight;
    out[cat] = total ? ((site.got + pageRatio * pageWeight) / total) * 100 : null;
  }
  const used = Object.entries(CATEGORIES).filter(([c]) => out[c] !== null);
  const wsum = used.reduce((s, [, v]) => s + v.w, 0);
  const overall = wsum ? used.reduce((s, [c, v]) => s + v.w * out[c], 0) / wsum : null;
  return { overall: overall === null ? null : round1(overall), ...Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v === null ? null : round1(v)])) };
};

const shinglesOf = (text) => {
  const w = normText(text).match(/[\p{L}\p{N}]+/gu) ?? [];
  if (w.length < 100) return null;
  const set = new Set();
  for (let i = 0; i + 5 <= w.length; i++) set.add(w.slice(i, i + 5).join(" "));
  return set;
};

const jaccard = (a, b) => {
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  if (small.size / big.size < 0.8) return 0;
  let inter = 0;
  for (const x of small) if (big.has(x)) inter++;
  return inter / (a.size + b.size - inter);
};

const similar = (a, b) => {
  const [x, y] = [shinglesOf(a), shinglesOf(b)];
  return x && y ? jaccard(x, y) >= 0.85 : normText(a) === normText(b);
};

const buildSite = (s) => {
  const toBase = (u) => {
    try {
      const x = new URL(u, s.origin);
      return s.production && x.origin === s.production ? s.origin + x.pathname + x.search : x.toString();
    } catch {
      return u;
    }
  };
  const analyzed = s.pages.filter((p) => p.status === 200 && p.html).map((p) => ({ p, f: analyzePage(p.html, p.finalUrl, p.headers) }));
  const excluded = [];
  const indexable = [];
  const seen = new Set();
  for (const x of analyzed) {
    const canon = x.f.canonicals.length === 1 && x.f.canonicals[0].abs ? normUrl(toBase(x.f.canonicals[0].abs)) : null;
    // Só é duplicata declarada se o conteúdo for mesmo parecido; canonical errada continua na nota e reprova.
    const target = canon && canon !== x.p.finalUrl ? analyzed.find((q) => q.p.finalUrl === canon) : null;
    const other = target && similar(x.f.mainText, target.f.mainText);
    const why = x.f.robots.noindex ? "noindex" : x.p.finalUrl !== x.p.url && seen.has(x.p.finalUrl) ? "redireciona" : other ? "canonical para outra página" : seen.has(x.p.finalUrl) ? "duplicada" : null;
    if (why) excluded.push({ url: x.p.url, reason: why, inSitemap: x.p.inSitemap });
    else {
      seen.add(x.p.finalUrl);
      indexable.push(x);
    }
  }
  const count = (key) => indexable.reduce((m, { f }) => (f[key] ? m.set(f[key], (m.get(f[key]) ?? 0) + 1) : m), new Map());
  const linked = new Set(analyzed.flatMap(({ f }) => f.links.filter((l) => l.internal).map((l) => l.url)));
  const socials = new Map();
  for (const { f } of analyzed) {
    for (const l of f.links) {
      if (l.internal) continue;
      const u = new URL(l.url);
      const net = SOCIAL[u.hostname.replace(/^(www|[a-z]{2})\./, "")];
      if (!net || SHARE.test(u.pathname + u.search) || u.pathname === "/") continue;
      const handle = safeDecode(u.pathname).replace(/\/+$/, "").toLowerCase();
      if (f.links.filter((k) => k.url === l.url).length && !l.inMain) socials.set(net, new Set([...(socials.get(net) ?? []), handle]));
    }
  }
  const shingled = new Map(indexable.map(({ p, f }) => [p.finalUrl, shinglesOf(f.mainText)]).filter(([, v]) => v));
  const duplicates = new Map();
  const entries = [...shingled.entries()];
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      if (jaccard(entries[i][1], entries[j][1]) >= 0.85) {
        duplicates.set(entries[i][0], entries[j][0]);
        duplicates.set(entries[j][0], entries[i][0]);
      }
    }
  }
  return {
    origin: s.origin,
    local: s.local,
    truncated: s.truncated,
    toBase,
    robots: s.robots.ok ? parseRobots(s.robots.body) : null,
    sitemapOk: s.sitemaps.some((m) => m.valid) && s.sitemapUrls.length > 0,
    indexable,
    excluded,
    byUrl: new Map(analyzed.map((x) => [x.p.finalUrl, x])),
    home: analyzed.find((x) => x.p.finalUrl === s.origin) ?? analyzed.find((x) => x.p.depth === 0) ?? null,
    titles: count("title"),
    descriptions: count("description"),
    linked,
    socials,
    contactLinks: analyzed.some(({ p }) => /href=["'](mailto|tel):/i.test(p.html)),
    parity: new Map(s.parity.map((x) => [x.url, x])),
    ogImages: new Map(s.ogImages.map((x) => [x.url, x])),
    shingled,
    duplicates,
  };
};

const priorityOf = (rule, gain) => {
  if (rule.w === 0) return "INFO";
  if (rule.w >= 4 || ["no-placeholder", "private-noindex", "robots-txt", "https"].includes(rule.id)) return "P0";
  if (rule.w === 3 || gain >= 1) return "P1";
  return "P2";
};

export const evaluate = (snapshot) => {
  if (snapshot.schema !== 1) throw new Error(`Snapshot de versão desconhecida: ${snapshot.schema}`);
  const site = buildSite(snapshot);
  const siteChecks = SITE_RULES.map((r) => ({ id: r.id, ...runRule(r, { s: snapshot, site }) }));
  const pages = site.indexable
    .map(({ p, f }) => {
      const rendered = p.rendered && !p.rendered.error;
      const r = rendered ? { ssr: ssrCoverage(f.textLines, p.rendered.rendered), hidden: hiddenByInteraction(f.textLines, p.rendered.rendered, p.rendered.revealed) } : null;
      const checks = PAGE_RULES.map((rule) => ({ id: rule.id, ...runRule(rule, { p, f, r, site, s: snapshot }) }));
      return { url: p.finalUrl, title: f.title, words: f.words, isArticle: f.isArticle, depth: p.depth, ldTypes: f.ld.types, checks, score: score([], [{ checks }]) };
    })
    .sort((a, b) => a.url.localeCompare(b.url));

  const scores = score(siteChecks, pages);
  const upper = score(siteChecks, pages, true);
  const errors = [...siteChecks.map((c) => ({ ...c, url: null })), ...pages.flatMap((p) => p.checks.map((c) => ({ ...c, url: p.url })))].filter((c) => c.s === "error");

  const findings = [];
  for (const rule of ALL_RULES) {
    const fails = rule.scope === "site" ? siteChecks.filter((c) => c.id === rule.id && c.s === "fail").map((c) => ({ url: null, d: c.d })) : pages.flatMap((p) => p.checks.filter((c) => c.id === rule.id && c.s === "fail").map((c) => ({ url: p.url, d: c.d })));
    if (!fails.length) continue;
    const gain = rule.w === 0 ? 0 : round1(projectRules(siteChecks, pages, [rule.id]).overall - scores.overall);
    const applicable = rule.scope === "site" ? 1 : pages.filter((p) => ["pass", "fail", "error"].includes(p.checks.find((c) => c.id === rule.id).s)).length;
    findings.push({ id: rule.id, scope: rule.scope, cat: rule.cat, weight: rule.w, effort: rule.eff, owner: rule.own, heuristic: !!rule.h, title: rule.title, why: rule.why, fix: rule.fix, ref: rule.ref ?? null, priority: priorityOf(rule, gain), gain, failing: fails.length, applicable, occurrences: fails });
  }
  const effortRank = { S: 0, M: 1, L: 2 };
  findings.sort((a, b) => a.priority.localeCompare(b.priority) || b.gain - a.gain || effortRank[a.effort] - effortRank[b.effort] || a.id.localeCompare(b.id));

  // Só o que define a nota entra no hash; horário e ambiente ficam de fora.
  const resultHash = sha256(stableStringify({ ruleset: RULESET_ID, siteChecks: siteChecks.map(({ id, s }) => [id, s]), pages: pages.map((p) => [p.url, p.checks.map(({ id, s }) => [id, s])]) })).slice(0, 16);

  return {
    ruleset: RULESET_ID,
    resultHash,
    target: snapshot.startUrl,
    origin: snapshot.origin,
    local: snapshot.local,
    production: snapshot.production,
    env: snapshot.env,
    options: snapshot.options,
    truncated: snapshot.truncated,
    renderUnavailable: snapshot.renderUnavailable,
    counts: { crawled: snapshot.pages.length, scored: pages.length, excluded: site.excluded.length, rendered: snapshot.pages.filter((p) => p.rendered && !p.rendered.error).length, skippedByRobots: snapshot.skippedByRobots.length },
    complete: errors.length === 0 && !(snapshot.options.render && snapshot.renderUnavailable),
    scores,
    upperBound: upper,
    errors: errors.map(({ id, url, d }) => ({ id, url, d })),
    excluded: site.excluded,
    siteChecks,
    pages,
    findings,
  };
};

// Projeção: refaz a conta supondo que as regras escolhidas passem. É cálculo sobre a régua, não promessa de ranking.
export const projectRules = (siteChecks, pages, ids) => {
  const set = new Set(ids);
  const flip = (c) => (set.has(c.id) && c.s === "fail" ? { ...c, s: "pass" } : c);
  return score(
    siteChecks.map(flip),
    pages.map((p) => ({ ...p, checks: p.checks.map(flip) })),
  );
};

export const expectation = (result) => {
  const ids = (pred) => result.findings.filter((f) => f.weight > 0 && pred(f)).map((f) => f.id);
  const step = (label, pred) => {
    const list = ids(pred);
    return { label, items: list.length, scores: projectRules(result.siteChecks, result.pages, list) };
  };
  return [
    { label: "Hoje", items: 0, scores: result.scores },
    step("Depois de P0", (f) => f.priority === "P0"),
    step("Depois de P0 + P1", (f) => f.priority === "P0" || f.priority === "P1"),
    step("Tudo o que é de desenvolvimento", (f) => f.owner === "dev"),
    step("Tudo", () => true),
  ];
};
