// API pública do SDK.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

import { collect, DEFAULTS } from "./collect.mjs";
import { compareResults, diffChecks } from "./compare.mjs";
import { ALL_RULES, CATEGORIES, evaluate, expectation, projectRules, RULESET_ID } from "./evaluate.mjs";
import { auditMarkdown, compareMarkdown, markdownToPdf, scanSection } from "./report.mjs";
import { scanProject } from "./scan.mjs";

export const CONFIG_FILE = "seo-geo.config.json";
export const REPORTS_DIR = "seo-geo-reports";
export const VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

export const asUrl = (u) => {
  const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
  if (url.username || url.password) throw new Error("Não informe usuário e senha na URL: eles ficariam gravados no relatório.");
  return url.toString();
};

const slug = (s) => s.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase();
export const defaultOutDir = (label) => join(REPORTS_DIR, `${new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}-${slug(label)}`);

export const loadConfig = (dir = process.cwd()) => {
  const file = join(dir, CONFIG_FILE);
  if (!existsSync(file)) return {};
  let cfg;
  try {
    cfg = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    throw new Error(`${file} não é um JSON válido: ${e.message}`);
  }
  const allowed = new Set([...Object.keys(DEFAULTS), "url", "$schema"]);
  const unknown = Object.keys(cfg).filter((k) => !allowed.has(k));
  if (unknown.length) throw new Error(`${CONFIG_FILE}: opções desconhecidas: ${unknown.join(", ")}`);
  if (cfg.aiTraining && !["allow", "block", "ignore"].includes(cfg.aiTraining)) throw new Error(`${CONFIG_FILE}: aiTraining deve ser allow, block ou ignore`);
  return cfg;
};

export const saveSnapshot = (file, snapshot) => writeFileSync(file, gzipSync(JSON.stringify(snapshot)));
export const loadSnapshot = (file) => JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));
export const loadResult = (dirOrFile) => JSON.parse(readFileSync(dirOrFile.endsWith(".json") ? dirOrFile : join(dirOrFile, "report.json"), "utf8"));

export const writeAudit = async (outDir, result, { snapshot = null, stack = null, pdf = true } = {}) => {
  mkdirSync(outDir, { recursive: true });
  const md = auditMarkdown(result, { stack });
  if (snapshot) saveSnapshot(join(outDir, "snapshot.json.gz"), snapshot);
  writeFileSync(join(outDir, "report.json"), JSON.stringify({ ...result, expectation: expectation(result), stack }, null, 2));
  writeFileSync(join(outDir, "report.md"), md);
  let pdfError = null;
  if (pdf) {
    try {
      await markdownToPdf(md, join(outDir, "report.pdf"), `Auditoria SEO/GEO ${result.origin}`);
    } catch (e) {
      pdfError = String(e.message ?? e);
    }
  }
  return { outDir: resolve(outDir), pdfError };
};

export const audit = async (url, options = {}, log) => {
  const snapshot = await collect(url, options, log);
  return { snapshot, result: evaluate(snapshot) };
};

export { ALL_RULES, auditMarkdown, CATEGORIES, collect, compareMarkdown, compareResults, DEFAULTS, diffChecks, evaluate, expectation, markdownToPdf, projectRules, RULESET_ID, scanProject, scanSection };
