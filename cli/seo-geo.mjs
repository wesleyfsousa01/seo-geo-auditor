#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const HELP = `seo-geo — auditor determinístico de SEO e GEO

Uso:
  seo-geo audit <url> [--label nome] [--out pasta] [--scan pasta] [--max-pages 100] [--max-render 40]
                      [--no-render] [--no-bot-parity] [--ignore-robots] [--production https://site] [--no-pdf]
  seo-geo scan [pasta] [--json]             análise estática do código, sem executar nada
  seo-geo stability <url> [--out pasta]     mede duas vezes e lista o que variou
  seo-geo replay <pasta|snapshot> [--out]   reavalia um snapshot com a régua atual
  seo-geo compare <antes> <depois> [--out]  antes × depois, nas mesmas páginas
  seo-geo expect <pasta> [--rules a,b]      nota esperada se as regras passarem
  seo-geo rules [--json]                    lista a régua
  seo-geo pdf <arquivo.md> [-o saida.pdf]   converte Markdown em PDF
  seo-geo init                              cria seo-geo.config.json
  seo-geo doctor                            confere o ambiente
  seo-geo setup <ferramenta|all>            instala em Codex, Cursor, Gemini CLI, VS Code e outras [--dry-run] [--remove]
  seo-geo mcp                               servidor MCP (stdio) para outras ferramentas de LLM

Outras opções: --version, --help, --concurrency n, --min nota (audit), --allow-different-ruleset (compare)

Códigos de saída: 0 ok · 1 erro · 2 nota abaixo de --min · 3 resultado instável ou diferente`;

if (Number(process.versions.node.split(".")[0]) < 22) {
  console.error(`É preciso Node 22 ou superior (atual: ${process.version}).`);
  process.exit(1);
}

const sdk = await import("../src/index.mjs");

const parse = (config) => {
  try {
    return parseArgs(config);
  } catch (e) {
    console.error(`Erro: ${e.message.split(". To specify")[0]}. Use --help.`);
    process.exit(1);
  }
};
const { values: v, positionals } = parse({
  allowPositionals: true,
  options: {
    label: { type: "string" },
    out: { type: "string", short: "o" },
    scan: { type: "string" },
    "max-pages": { type: "string" },
    "max-render": { type: "string" },
    concurrency: { type: "string" },
    "no-render": { type: "boolean" },
    "no-bot-parity": { type: "boolean" },
    "ignore-robots": { type: "boolean" },
    "no-pdf": { type: "boolean" },
    production: { type: "string" },
    rules: { type: "string" },
    min: { type: "string" },
    "allow-different-ruleset": { type: "boolean" },
    json: { type: "boolean" },
    "dry-run": { type: "boolean" },
    remove: { type: "boolean" },
    version: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
});
const [cmd, ...args] = positionals;
const log = (m) => console.error(`[seo-geo] ${m}`);
const need = (value, what) => {
  if (!value) throw new Error(`Faltou informar ${what}. Use --help.`);
  return value;
};
const int = (x, name) => {
  if (x === undefined) return undefined;
  const k = Number(x);
  if (!Number.isInteger(k) || k < 1) throw new Error(`--${name} deve ser um inteiro positivo`);
  return k;
};
const { asUrl } = sdk;
const options = (cfg) =>
  Object.fromEntries(
    Object.entries({
      ...cfg,
      maxPages: int(v["max-pages"], "max-pages") ?? cfg.maxPages,
      maxRender: int(v["max-render"], "max-render") ?? cfg.maxRender,
      concurrency: int(v.concurrency, "concurrency") ?? cfg.concurrency,
      render: v["no-render"] ? false : cfg.render,
      botParity: v["no-bot-parity"] ? false : cfg.botParity,
      respectRobots: v["ignore-robots"] ? false : cfg.respectRobots,
      productionOrigin: v.production ?? cfg.productionOrigin,
    }).filter(([, x]) => x !== undefined),
  );
const summary = (r) => ({ alvo: r.origin, regua: r.ruleset, assinatura: r.resultHash, completa: r.complete, notas: r.scores, paginas: r.counts, problemas: Object.fromEntries(["P0", "P1", "P2"].map((p) => [p, r.findings.filter((f) => f.priority === p).length])) });
const resultFrom = (p) => {
  const full = resolve(p);
  if (!existsSync(full)) throw new Error(`Não encontrei ${full}`);
  return sdk.loadResult(full);
};

const commands = {
  audit: async () => {
    const cfg = sdk.loadConfig();
    const url = asUrl(need(args[0] ?? cfg.url, "a URL"));
    const min = v.min === undefined ? null : Number(v.min);
    if (Number.isNaN(min)) throw new Error("--min deve ser um número");
    const stack = v.scan ? sdk.scanProject(resolve(v.scan)) : null;
    const { snapshot, result } = await sdk.audit(url, options(cfg), log);
    const out = v.out ?? sdk.defaultOutDir(v.label ?? new URL(url).host);
    const { outDir, pdfError } = await sdk.writeAudit(out, result, { snapshot, stack, pdf: !v["no-pdf"] });
    console.log(JSON.stringify({ ...summary(result), saida: outDir, pdf: v["no-pdf"] ? "desligado" : pdfError ?? "ok" }, null, 2));
    if (min !== null && (result.scores.overall ?? 0) < min) process.exitCode = 2;
  },
  scan: async () => {
    const r = sdk.scanProject(resolve(args[0] ?? "."));
    console.log(v.json ? JSON.stringify(r, null, 2) : sdk.scanSection(r).join("\n"));
  },
  stability: async () => {
    const cfg = sdk.loadConfig();
    const url = asUrl(need(args[0] ?? cfg.url, "a URL"));
    const a = await sdk.audit(url, options(cfg), log);
    const b = await sdk.audit(url, options(cfg), log);
    const d = sdk.diffChecks(a.result, b.result);
    console.log(JSON.stringify({ alvo: a.result.origin, comparadas: d.compared, divergentes: d.diffs.length, assinaturas: [a.result.resultHash, b.result.resultHash], notas: [a.result.scores, b.result.scores], divergencias: d.diffs.slice(0, 50) }, null, 2));
    if (v.out) {
      await sdk.writeAudit(join(v.out, "a"), a.result, { snapshot: a.snapshot, pdf: false });
      await sdk.writeAudit(join(v.out, "b"), b.result, { snapshot: b.snapshot, pdf: false });
    }
    if (d.diffs.length) process.exitCode = 3;
  },
  replay: async () => {
    const p = resolve(need(args[0], "a pasta ou o snapshot"));
    const file = p.endsWith(".gz") ? p : join(p, "snapshot.json.gz");
    const result = sdk.evaluate(sdk.loadSnapshot(file));
    const savedFile = join(dirname(file), "report.json");
    const saved = existsSync(savedFile) ? sdk.loadResult(savedFile) : null;
    const same = saved ? saved.resultHash === result.resultHash : null;
    if (v.out) await sdk.writeAudit(v.out, result, { pdf: !v["no-pdf"] });
    console.log(JSON.stringify({ ...summary(result), salvo: saved ? { regua: saved.ruleset, assinatura: saved.resultHash, notas: saved.scores } : null, identico: same }, null, 2));
    if (same === false && saved.ruleset === result.ruleset) process.exitCode = 3;
  },
  compare: async () => {
    const c = sdk.compareResults(resultFrom(need(args[0], "o resultado de antes")), resultFrom(need(args[1], "o resultado de depois")), { allowDifferentRuleset: v["allow-different-ruleset"] });
    const md = sdk.compareMarkdown(c);
    if (v.out) {
      mkdirSync(v.out, { recursive: true });
      writeFileSync(join(v.out, "compare.json"), JSON.stringify(c, null, 2));
      writeFileSync(join(v.out, "compare.md"), md);
      if (!v["no-pdf"]) await sdk.markdownToPdf(md, join(v.out, "compare.pdf"), "Antes × depois").catch((e) => log(`PDF não gerado: ${e.message}`));
    }
    console.log(v.json ? JSON.stringify(c, null, 2) : md);
  },
  expect: async () => {
    const r = resultFrom(need(args[0], "a pasta do relatório"));
    if (v.rules) {
      const ids = v.rules.split(",").map((s) => s.trim());
      const unknown = ids.filter((i) => !sdk.ALL_RULES.some((x) => x.id === i));
      if (unknown.length) throw new Error(`Regras desconhecidas: ${unknown.join(", ")}`);
      console.log(JSON.stringify({ hoje: r.scores, esperado: sdk.projectRules(r.siteChecks, r.pages, ids) }, null, 2));
    } else console.log(JSON.stringify(sdk.expectation(r), null, 2));
  },
  rules: async () => {
    const rows = sdk.ALL_RULES.map(({ id, scope, cat, w, eff, own, h, title, why, fix, ref }) => ({ id, scope, cat, weight: w, effort: eff, owner: own, heuristic: !!h, title, why, fix, ref: ref ?? null }));
    if (v.json) console.log(JSON.stringify({ ruleset: sdk.RULESET_ID, rules: rows }, null, 2));
    else console.log([`Régua ${sdk.RULESET_ID}: ${rows.length} regras`, "", "| Regra | Escopo | Área | Peso | Título |", "|---|---|---|---|---|", ...rows.map((r) => `| ${r.id} | ${r.scope} | ${r.cat} | ${r.weight} | ${r.title}${r.heuristic ? " (heurística)" : ""} |`)].join("\n"));
  },
  pdf: async () => {
    const input = resolve(need(args[0], "o arquivo .md"));
    const output = resolve(v.out ?? input.replace(/\.md$/i, "") + ".pdf");
    if (output === input) throw new Error("A saída não pode ser o próprio arquivo de entrada.");
    const md = readFileSync(input, "utf8");
    await sdk.markdownToPdf(md, output, /^#\s+(.+)$/m.exec(md)?.[1] ?? basename(input));
    console.log(output);
  },
  init: async () => {
    if (existsSync(sdk.CONFIG_FILE)) throw new Error(`${sdk.CONFIG_FILE} já existe.`);
    writeFileSync(sdk.CONFIG_FILE, `${JSON.stringify({ url: args[0] ? asUrl(args[0]) : "https://exemplo.com", productionOrigin: null, maxPages: 100, privatePaths: [], exclude: [], aiTraining: "ignore" }, null, 2)}\n`);
    console.log(`${sdk.CONFIG_FILE} criado.`);
  },
  doctor: async () => {
    const { findChrome, launchChrome } = await import("../src/chrome.mjs");
    const path = findChrome();
    let chrome = null;
    let error = null;
    try {
      const c = await launchChrome();
      chrome = c.version;
      await c.close();
    } catch (e) {
      error = String(e.message ?? e);
    }
    console.log(JSON.stringify({ auditor: sdk.VERSION, node: process.version, navegador: path, versao: chrome, erro: error, regua: sdk.RULESET_ID, regras: sdk.ALL_RULES.length }, null, 2));
    if (error) process.exitCode = 1;
  },
  setup: async () => {
    const { setup } = await import("./setup.mjs");
    if (!setup(args, { dryRun: v["dry-run"], remove: v.remove })) process.exitCode = 1;
  },
  mcp: async () => (await import("../src/mcp.mjs")).serve(),
};

try {
  if (v.version) console.log(sdk.VERSION);
  else if (v.help || !cmd) console.log(HELP);
  else if (!commands[cmd]) throw new Error(`Comando desconhecido: ${cmd}\n\n${HELP}`);
  else await commands[cmd]();
} catch (e) {
  console.error(`Erro: ${e.message ?? e}`);
  process.exitCode = 1;
}
