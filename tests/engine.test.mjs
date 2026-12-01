import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { findChrome } from "../src/chrome.mjs";
import { compareResults, diffChecks } from "../src/compare.mjs";
import { evaluate, expectation, projectRules } from "../src/evaluate.mjs";
import { byTag, parseHtml, rawText, textLines } from "../src/html.mjs";
import { audit, loadSnapshot, saveSnapshot, scanProject, writeAudit } from "../src/index.mjs";
import { auditMarkdown, compareMarkdown, markdownToHtml } from "../src/report.mjs";
import { isAllowed, parseRobots } from "../src/robots.mjs";
import { ssrCoverage } from "../src/analyze.mjs";
import { DEFAULT_PAGES, ORIGIN, snapshot } from "./helpers.mjs";

const CLI = fileURLToPath(new URL("../cli/seo-geo.mjs", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "seo-geo-test-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const run = (args, input) =>
  new Promise((ok) => {
    const p = spawn(process.execPath, [CLI, ...args], { cwd: tmp });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => ok({ code, out, err }));
    if (input !== undefined) p.stdin.end(input);
  });

describe("determinismo", () => {
  it("50 avaliações do mesmo snapshot dão a mesma assinatura", () => assert.equal(new Set(Array.from({ length: 50 }, () => evaluate(snapshot()).resultHash)).size, 1));
  it("a ordem das páginas e o horário não mudam o resultado", () => {
    const a = evaluate(snapshot());
    const s = snapshot();
    s.pages.reverse();
    s.env.finishedAt = "2030-01-01T00:00:00.000Z";
    s.env.node = "v99";
    assert.equal(evaluate(s).resultHash, a.resultHash);
  });
  it("avaliar não altera o snapshot", () => {
    const s = snapshot();
    const copy = JSON.stringify(s);
    evaluate(s);
    assert.equal(JSON.stringify(s), copy);
  });
  it("salvar e carregar preserva o resultado", () => {
    const f = join(tmp, "s.json.gz");
    saveSnapshot(f, snapshot());
    assert.equal(evaluate(loadSnapshot(f)).resultHash, evaluate(snapshot()).resultHash);
  });
});

describe("falha de medição nunca melhora a nota", () => {
  const broken = () => {
    const s = snapshot();
    s.pages[1].rendered = { rendered: "conteúdo que só existe no navegador, fora do HTML", revealed: "", clicked: 0 };
    return s;
  };
  it("erro de renderização não rende mais que a reprovação", () => {
    const fail = evaluate(broken());
    const s = broken();
    s.pages[1].rendered = { error: "timeout" };
    const err = evaluate(s);
    assert.ok(err.scores.overall <= fail.scores.overall, `${err.scores.overall} > ${fail.scores.overall}`);
    assert.equal(err.complete, false);
    assert.ok(err.upperBound.overall > err.scores.overall);
  });
  it("regra que quebra vira erro, não acerto", () => {
    const s = snapshot();
    s.http = { finalUrl: null, status: 200, hops: 0 };
    const r = evaluate(s);
    assert.equal(r.siteChecks.find((c) => c.id === "http-to-https").s, "error");
    assert.equal(r.complete, false);
  });
  it("relatório avisa quando está incompleto", () => {
    const s = broken();
    s.pages[1].rendered = { error: "timeout" };
    assert.match(auditMarkdown(evaluate(s)), /Medição incompleta/);
  });
});

describe("expectativa e comparação", () => {
  const worse = () => {
    const pages = DEFAULT_PAGES().map((p) => ({ ...p, html: p.html.replace(/<link rel="canonical"[^>]*>/, "").replace(/<meta name="description"[^>]*>/, "") }));
    return snapshot({ pages, robots: { status: 404, ok: false, error: null, body: "" } });
  };
  it("a expectativa só cresce e corrigir tudo leva a 100", () => {
    const steps = expectation(evaluate(worse()));
    assert.ok(steps[1].scores.overall >= steps[0].scores.overall && steps[2].scores.overall >= steps[1].scores.overall);
    assert.equal(steps.at(-1).scores.overall, 100);
  });
  it("a projeção de uma regra bate com a medição depois de corrigi-la", () => {
    const base = snapshot();
    base.notFound.status = 200;
    const r = evaluate(base);
    assert.deepEqual(projectRules(r.siteChecks, r.pages, ["real-404"]), evaluate(snapshot()).scores);
  });
  it("compara nas mesmas páginas e ignora página nova", () => {
    const a = evaluate(snapshot({ pages: DEFAULT_PAGES().slice(0, 3) }));
    const c = compareResults(a, evaluate(snapshot()));
    assert.equal(c.samePages, 3);
    assert.equal(c.added.length, 1);
  });
  it("mostra melhora e regressão", () => {
    const c = compareResults(evaluate(worse()), evaluate(snapshot()));
    assert.ok(c.improved.some((x) => x.id === "canonical-present"));
    assert.ok(compareResults(evaluate(snapshot()), evaluate(worse())).regressed.some((x) => x.id === "robots-txt"));
    assert.match(compareMarkdown(c), /Expectativa × realizado/);
  });
  it("recusa réguas diferentes e avisa ambientes diferentes", () => {
    const a = evaluate(snapshot());
    assert.throws(() => compareResults({ ...a, ruleset: "0.9-x" }, a), /Réguas diferentes/);
    assert.ok(compareResults({ ...a, local: true }, a).warnings.some((w) => /Ambientes/.test(w)));
  });
  it("diffChecks aponta o que variou", () => {
    const s = snapshot();
    s.notFound.status = 200;
    assert.deepEqual(diffChecks(evaluate(snapshot()), evaluate(s)).diffs.map((d) => d.id), ["real-404"]);
  });
});

describe("parser HTML", () => {
  it("lê atributos sem aspas, entidades e tags não fechadas", () => {
    const t = parseHtml('<ul><li class=a>Um<li data-x="1 &amp; 2">Dois &ccedil;</ul><p>a<p>b');
    assert.equal(byTag(t, "li").length, 2);
    assert.equal(byTag(t, "li")[1].attrs["data-x"], "1 & 2");
    assert.equal(rawText(byTag(t, "li")[1]), "Dois ç");
    assert.equal(byTag(t, "p").length, 2);
  });
  it("ignora tags dentro de script e comentário", () => assert.equal(byTag(parseHtml('<script>var a="<h1>x</h1>"</script><!-- <h1>y</h1> --><h1>z</h1>'), "h1").length, 1));
  it("detecta metadado depois do fim do head", () => {
    const t = parseHtml("<html><head><title>a</title></head><body><link rel=canonical href=/></body>");
    assert.equal(byTag(t, "title")[0].inHead, true);
    assert.equal(byTag(t, "link")[0].inHead, false);
  });
  it("elemento de corpo dentro do head encerra o head", () => assert.equal(byTag(parseHtml("<head><div></div><title>a</title></head>"), "title")[0].inHead, false));
  it("não trava com HTML quebrado", () => {
    for (const h of ["<", "<a", "<a href='", "</", "<!--", "<script>", "a < b > c", "<p <b>>", "\u0000<x/>"]) parseHtml(h);
  });
  it("documento grande em tempo razoável", () => {
    const t0 = performance.now();
    parseHtml("<div><p>texto</p>".repeat(40000));
    assert.ok(performance.now() - t0 < 5000);
  });
  it("texto por blocos", () => assert.deepEqual(textLines(parseHtml("<body><h1>A</h1><p>b <b>c</b></p><script>x</script></body>")), ["A", "b c"]));
});

describe("robots.txt (RFC 9309)", () => {
  const r = parseRobots("User-agent: *\nDisallow: /api/\nAllow: /api/og/\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: bot\nDisallow: /\nSitemap: https://a.com/s.xml");
  it("regra mais longa vence", () => assert.deepEqual([isAllowed(r, "Googlebot", "/api/x"), isAllowed(r, "Googlebot", "/api/og/x")], [false, true]));
  it("grupo próprio substitui o geral, e nome parcial não casa", () => assert.deepEqual([isAllowed(r, "GPTBot", "/"), isAllowed(r, "ClaudeBot", "/x"), isAllowed(r, "Googlebot", "/")], [false, false, true]));
  it("curinga, âncora e empate", () => {
    const x = parseRobots("User-agent: *\nDisallow: /*.pdf$\nDisallow: /a\nAllow: /a");
    assert.deepEqual([isAllowed(x, "Bingbot", "/f.pdf"), isAllowed(x, "Bingbot", "/f.pdf?x"), isAllowed(x, "Bingbot", "/a")], [false, true, true]);
  });
  it("inexistente libera tudo; Disallow vazio libera", () => assert.deepEqual([isAllowed(null, "x", "/"), isAllowed(parseRobots("User-agent: *\nDisallow:"), "x", "/")], [true, true]));
});

it("SSR: carrossel duplicado no navegador não derruba a cobertura", () => assert.equal(ssrCoverage(["Cliente A", "Cliente B"], "Cliente A\nCliente B\nCliente A\nCliente B").coverage, 1));

it("SSR: elementos em linha sem espaço no navegador não derrubam a cobertura", () => assert.equal(ssrCoverage(["J. Silva A. Souza, 2026"], "J. SilvaA. Souza\n2026").coverage, 1));

it("Markdown para HTML escapa conteúdo e só aceita links seguros", () => {
  const h = markdownToHtml("# T\n\n<script>alert(1)</script> [x](javascript:alert(1)) [y](https://a.com)\n\n| a | b |\n|---|---|\n| 1 | `<i>` |\n\n- um\n    - dois\n");
  assert.ok(!h.includes("<script>") && !h.includes('href="javascript'));
  assert.match(h, /<a href="https:\/\/a\.com">y<\/a>/);
  assert.match(h, /<td><code>&lt;i&gt;<\/code><\/td>/);
  assert.match(h, /<ul>[\s\S]*<ul>/);
});

describe("varredura do código", () => {
  it("identifica tecnologia e causas, sem ler .env", async () => {
    const dir = mkdtempSync(join(tmp, "proj-"));
    const { mkdirSync } = await import("node:fs");
    mkdirSync(join(dir, "app/blog"), { recursive: true });
    writeFileSync(join(dir, "package.json"), '{"dependencies":{"next":"^16.2.0","react":"19"}}');
    writeFileSync(join(dir, "robots.txt"), "User-agent: *\nDisallow: /");
    writeFileSync(join(dir, "next.config.mjs"), "export default {};");
    writeFileSync(join(dir, "app/layout.tsx"), "export const metadata = { openGraph: { url: 'https://a.com' } };\nexport default () => <html><body/></html>;");
    writeFileSync(join(dir, "app/blog/page.tsx"), '"use client";\nexport default () => <div>{open && <p>resposta</p>}</div>;');
    writeFileSync(join(dir, "app/blog/data.ts"), "export const generateMetadata = async () => ({});");
    writeFileSync(join(dir, ".env"), "CANONICAL=noindex nosnippet");
    const r = scanProject(dir);
    assert.ok(r.frameworks.some((f) => f.name === "Next.js" && f.version === "16.2.0"));
    const ids = r.findings.map((f) => f.id);
    for (const id of ["robots-misplaced", "next-streaming-metadata", "next-client-page", "next-metadata-base", "next-og-url-root", "conditional-content", "html-lang", "canonical-missing"]) assert.ok(ids.includes(id), id);
    assert.ok(!ids.includes("nosnippet"));
  });
});

// ---------- Ponta a ponta em servidor local ----------
const html = (title, body, head = "") => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${title}</title><link rel="canonical" href="https://producao.exemplo/"><meta name="viewport" content="width=device-width">${head}</head><body><nav><a href="/">Início</a><a href="/faq">Perguntas</a></nav><main><h1>${title}</h1>${body}</main></body></html>`;

describe("ponta a ponta", () => {
  let server;
  let base;
  const hits = [];
  before(async () => {
    server = createServer((q, s) => {
      hits.push(`${q.method} ${q.url}`);
      const send = (code, body, type = "text/html") => {
        s.writeHead(code, { "content-type": type });
        s.end(body);
      };
      if (q.url === "/robots.txt") return send(200, "User-agent: *\nDisallow: /secreto\nSitemap: https://producao.exemplo/sitemap.xml", "text/plain");
      if (q.url === "/sitemap.xml") return send(200, "<urlset><url><loc>https://producao.exemplo/</loc></url><url><loc>https://producao.exemplo/orfa</loc></url></urlset>", "application/xml");
      if (q.url === "/") return send(200, html("Página inicial de teste", '<a href="/quebrado">Link antigo</a><a href="/secreto/x">Secreto</a><a href="/faq?utm_source=a">FAQ</a>'));
      if (q.url === "/faq") return send(200, html("Perguntas frequentes", `<button aria-expanded="false" onclick="this.nextElementSibling.textContent='Resposta que só existe depois do clique aqui'">Abrir</button><div></div><p id="x"></p><script>document.getElementById('x').textContent='Texto inserido por JavaScript no navegador'</script>`));
      if (q.url === "/orfa") return send(200, html("Página órfã do sitemap", "<p>Texto</p>"));
      return send(404, "nada");
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => {
    server.closeAllConnections();
    server.close();
  });

  it("rastreia, respeita robots.txt e mapeia a origem de produção", async () => {
    const { result, snapshot: s } = await audit(base, { render: false, delayMs: 0 });
    const urls = result.pages.map((p) => p.url.replace(base, "") || "/").sort();
    assert.deepEqual(urls, ["/", "/faq", "/orfa"]);
    assert.equal(s.production, "https://producao.exemplo");
    assert.ok(!hits.some((h) => h.includes("/secreto")));
    const site = (id) => result.siteChecks.find((c) => c.id === id);
    assert.equal(site("broken-links").s, "fail");
    assert.equal(site("sitemap").s, "pass");
    assert.equal(site("sitemap-urls-ok").s, "pass");
    const orphan = result.pages.find((p) => p.url.endsWith("/orfa"));
    assert.equal(orphan.checks.find((c) => c.id === "not-orphan").s, "fail");
  });

  it("navegador detecta texto por JavaScript e FAQ escondida", { skip: !findChrome() }, async () => {
    const { result, snapshot: s } = await audit(base, { delayMs: 0, botParity: false });
    const faq = result.pages.find((p) => p.url.endsWith("/faq"));
    assert.equal(faq.checks.find((c) => c.id === "interactive-in-html").s, "fail");
    assert.equal(faq.checks.find((c) => c.id === "ssr-coverage").s, "fail");
    assert.equal(s.pages.filter((p) => p.rendered?.error).length, 0);
  });

  it("CLI gera report.json, report.md, report.pdf e snapshot; replay é idêntico", { skip: !findChrome() }, async () => {
    const out = join(tmp, "rel");
    const a = await run(["audit", base, "--out", out, "--no-bot-parity"]);
    assert.equal(a.code, 0, a.err);
    for (const f of ["report.json", "report.md", "report.pdf", "snapshot.json.gz"]) assert.ok(existsSync(join(out, f)), f);
    assert.equal(readFileSync(join(out, "report.pdf")).subarray(0, 4).toString(), "%PDF");
    const b = await run(["replay", out]);
    assert.equal(JSON.parse(b.out).identico, true);
    assert.equal((await run(["audit", base, "--out", out, "--no-render", "--no-pdf", "--min", "101"])).code, 2);
  });

  it("CLI recusa entrada inválida com mensagem clara", async () => {
    assert.equal((await run(["audit"])).code, 1);
    assert.match((await run(["naoexiste"])).err, /Comando desconhecido/);
    assert.match((await run(["audit", "http://127.0.0.1:1", "--no-render"])).err, /Não consegui acessar/);
    assert.match((await run(["audit", base, "--max-pages", "abc"])).err, /inteiro positivo/);
    assert.match((await run(["audit", base, "--min", "abc"])).err, /deve ser um número/);
    assert.match((await run(["audit", base, "--naoexiste"])).err, /^Erro: Unknown option/);
    assert.match((await run(["audit", "https://u:s@exemplo.com"])).err, /usuário e senha/);
    assert.match((await run(["--version"])).out, /^\d+\.\d+\.\d+/);
  });

  it("MCP audita, envia progresso, grava na pasta do projeto e refaz a nota", async () => {
    const dir = mkdtempSync(join(tmp, "mcp-"));
    const call = async (name, args) => {
      const { out } = await run(["mcp"], `${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, _meta: { progressToken: "p" } } })}\n`);
      const msgs = out.trim().split("\n").map((l) => JSON.parse(l));
      return { progress: msgs.filter((m) => m.method === "notifications/progress"), data: JSON.parse(msgs.find((m) => m.id === 1).result.content[0].text) };
    };
    const a = await call("seo_geo_audit", { url: base, projectDir: dir, render: false });
    assert.ok(a.progress.length > 0 && a.data.outDir.startsWith(join(dir, "seo-geo-reports")));
    assert.equal((await call("seo_geo_replay", { dir: a.data.outDir })).data.identical, true);
  });

  it("servidor MCP responde initialize, tools/list e tools/call", async () => {
    const lines = [
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "seo_geo_rules", arguments: {} } },
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "seo_geo_scan", arguments: { dir: "/nao/existe" } } },
      { jsonrpc: "2.0", id: 5, method: "x/y" },
      { jsonrpc: "2.0", id: 6, method: "prompts/list" },
      { jsonrpc: "2.0", id: 7, method: "prompts/get", params: { name: "seo-geo-audit", arguments: { alvo: "https://a.com" } } },
    ];
    const { out } = await run(["mcp"], `${lines.map((l) => JSON.stringify(l)).join("\n")}\n`);
    const by = Object.fromEntries(out.trim().split("\n").map((l) => JSON.parse(l)).map((m) => [m.id, m]));
    assert.equal(by[1].result.serverInfo.name, "seo-geo-auditor");
    assert.equal(by[2].result.tools.length, 7);
    assert.equal(by[6].result.prompts.length, 6);
    assert.match(by[7].result.messages[0].content.text, /seo_geo_<comando>[\s\S]*Alvo: https:\/\/a\.com/);
    assert.ok(JSON.parse(by[3].result.content[0].text).length > 70);
    assert.equal(by[4].result.isError, true);
    assert.equal(by[5].error.code, -32601);
  });
});

it("grava relatório sem PDF quando pedido", async () => {
  const out = join(tmp, "sem-pdf");
  await writeAudit(out, evaluate(snapshot()), { pdf: false });
  assert.ok(!existsSync(join(out, "report.pdf")));
  assert.match(readFileSync(join(out, "report.md"), "utf8"), new RegExp(ORIGIN));
});
