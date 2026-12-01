// Relatórios em Markdown e PDF a partir do resultado da avaliação.

import { writeFileSync } from "node:fs";

import { htmlToPdf } from "./chrome.mjs";
import { CATEGORIES, expectation, RULE_BY_ID } from "./evaluate.mjs";
import { pathOf } from "./util.mjs";

const n = (x) => (x === null || x === undefined ? "—" : String(x).replace(".", ","));
const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").replace(/</g, "&lt;").trim();
const EFFORT = { S: "pequeno", M: "médio", L: "grande" };
const OWNER = { dev: "desenvolvimento", content: "conteúdo", infra: "infraestrutura" };
const PRIORITY = { P0: "P0 · crítico", P1: "P1 · alto impacto", P2: "P2 · refinamento", INFO: "Informativo" };
const day = (iso) => String(iso ?? "").slice(0, 10).split("-").reverse().join("/");

const scoreRow = (label, s) => `| ${label} | **${n(s.overall)}** | ${n(s.seo)} | ${n(s.geo)} | ${n(s.content)} |`;
const scoreHead = ["| | Geral | SEO técnico | GEO | Conteúdo |", "|---|---|---|---|---|"];

export const auditMarkdown = (r, { stack = null } = {}) => {
  const L = [];
  const steps = expectation(r);
  L.push(`# Auditoria de SEO e GEO: ${r.origin}`, "");
  L.push(`**Data:** ${day(r.env.startedAt)} · **Régua:** \`${r.ruleset}\` · **Assinatura do resultado:** \`${r.resultHash}\``, "");
  L.push(`A nota geral é **${n(r.scores.overall)} de 100**: ${n(r.scores.seo)} em SEO técnico, ${n(r.scores.geo)} em prontidão para IA e ${n(r.scores.content)} em conteúdo citável. Foram avaliadas ${r.counts.scored} páginas indexáveis, de ${r.counts.crawled} rastreadas.`, "");
  if (!r.complete) {
    L.push("> **Medição incompleta.** Erros de coleta contam como reprovação, para nunca inflar a nota. " + (r.renderUnavailable ? `Renderização indisponível: ${cell(r.renderUnavailable)} As regras que dependem do navegador ficaram de fora. ` : "") + (r.errors.length ? `${r.errors.length} verificações falharam; sem elas, a nota ficaria entre ${n(r.scores.overall)} e ${n(r.upperBound.overall)}.` : ""), "");
  }
  if (!r.counts.scored) L.push("> **Nenhuma página foi avaliada.** A nota acima só considera verificações do site e não descreve o conteúdo. Veja se o robots.txt, um noindex ou um firewall impede a leitura.", "");
  if (r.truncated) L.push(`> **Amostra:** o limite de ${r.options.maxPages} páginas foi atingido. Há páginas que não entraram na conta.`, "");
  if (r.local) L.push("> **Ambiente local:** regras de domínio (HTTPS, www, HSTS) não se aplicam. Compare local só com local.", "");

  L.push("## 1. Nota hoje e expectativa", "", ...scoreHead);
  steps.forEach((s) => L.push(scoreRow(s.items ? `${s.label} (${s.items} ${s.items === 1 ? "item" : "itens"})` : s.label, s.scores)));
  L.push("", "A expectativa é um cálculo: refaz a nota supondo que os itens passem. **Não é promessa de posição, tráfego ou citação em IA**, que dependem de concorrência, conteúdo e tempo.", "");

  L.push("## 2. O que melhorar, por prioridade", "");
  if (!r.findings.length) L.push("Nenhum problema encontrado pelas regras aplicáveis.", "");
  for (const p of ["P0", "P1", "P2", "INFO"]) {
    const fs = r.findings.filter((f) => f.priority === p);
    if (!fs.length) continue;
    L.push(`### ${PRIORITY[p]}`, "", "| Item | Área | Alcance | Ganho na nota | Esforço | Quem |", "|---|---|---|---|---|---|");
    fs.forEach((f) => L.push(`| ${cell(f.title)}${f.heuristic ? " ¹" : ""} | ${CATEGORIES[f.cat].label} | ${f.scope === "site" ? "site" : `${f.failing} de ${f.applicable} páginas`} | ${f.weight ? (f.gain >= 0.1 ? `+${n(f.gain)}` : "< 0,1") : "—"} | ${EFFORT[f.effort]} | ${OWNER[f.owner]} |`));
    L.push("");
  }
  if (r.findings.some((f) => f.heuristic)) L.push("¹ Heurística: aponta um indício e pede julgamento humano.", "");

  L.push("## 3. Como corrigir", "");
  r.findings.filter((f) => f.weight > 0).forEach((f, i) => {
    L.push(`### ${i + 1}. ${f.title}`, "", `- **Regra:** \`${f.id}\` · ${PRIORITY[f.priority]} · ${CATEGORIES[f.cat].label} · peso ${f.weight}`, `- **Por que importa:** ${f.why}`, `- **Correção:** ${f.fix}`);
    if (f.ref) L.push(`- **Referência:** [${f.ref}](${f.ref})`);
    L.push("- **Onde:**");
    f.occurrences.slice(0, 8).forEach((o) => L.push(`    - ${o.url ? `\`${pathOf(o.url)}\`` : "site"}${o.d ? `: ${cell(o.d)}` : ""}`));
    if (f.occurrences.length > 8) L.push(`    - e mais ${f.occurrences.length - 8} (lista completa em \`report.json\`)`);
    L.push("");
  });

  L.push("## 4. Verificações do site", "", "| Verificação | Área | Peso | Resultado | Detalhe |", "|---|---|---|---|---|");
  const label = { pass: "passou", fail: "**falhou**", na: "não se aplica", error: "**erro de medição**" };
  r.siteChecks.forEach((c) => { const x = RULE_BY_ID.get(c.id); L.push(`| ${cell(x.title)} | ${CATEGORIES[x.cat].label} | ${x.w} | ${label[c.s]} | ${cell(c.d)} |`); });

  L.push("", "## 5. Páginas, da pior para a melhor", "", "| Página | Geral | SEO | GEO | Conteúdo | Palavras | Falhas |", "|---|---|---|---|---|---|---|");
  [...r.pages].sort((a, b) => (a.score.overall ?? 0) - (b.score.overall ?? 0) || a.url.localeCompare(b.url)).slice(0, 60).forEach((p) => L.push(`| ${cell(pathOf(p.url))} | ${n(p.score.overall)} | ${n(p.score.seo)} | ${n(p.score.geo)} | ${n(p.score.content)} | ${p.words} | ${p.checks.filter((c) => c.s === "fail" && RULE_BY_ID.get(c.id).w > 0).length} |`));
  if (r.pages.length > 60) L.push("", `Mostradas 60 de ${r.pages.length}. A lista completa está em \`report.json\`.`);
  if (r.excluded.length) {
    L.push("", "### Fora da nota", "", "| Página | Motivo |", "|---|---|");
    r.excluded.slice(0, 40).forEach((e) => L.push(`| ${cell(pathOf(e.url))} | ${e.reason} |`));
  }
  if (r.errors.length) {
    L.push("", "### Erros de medição", "", "| Regra | Página | Detalhe |", "|---|---|---|");
    r.errors.slice(0, 40).forEach((e) => L.push(`| ${e.id} | ${e.url ? cell(pathOf(e.url)) : "site"} | ${cell(e.d)} |`));
  }
  if (stack) L.push("", ...scanSection(stack, "## 6. Análise do código"));

  L.push("", `## ${stack ? 7 : 6}. Método e limites`, "");
  L.push(
    "- **Coleta e avaliação separadas.** A coleta grava um snapshot. A avaliação é função pura: mesmo snapshot e mesma régua geram a mesma nota e a mesma assinatura. Confira com `seo-geo replay`.",
    "- **Nota por área:** soma ponderada das regras do site e da média das páginas. **Geral:** 45% SEO técnico, 40% GEO e 15% conteúdo. Os pesos são julgamento técnico, não medida de ranking.",
    "- **Prontidão, não resultado.** GEO mede se o robô acessa, lê e entende a página. Não mede citação em ChatGPT, Gemini, Perplexity ou Claude.",
    "- **Robôs imitados:** o teste usa o user-agent a partir do seu IP. Não prova que o firewall aceita o robô verdadeiro.",
    "- **Fora da nota:** velocidade (use Lighthouse e dados reais), links externos recebidos e concorrência.",
    `- **Ambiente:** Node ${r.env.node}, ${r.env.platform}, ${r.env.chrome ?? "sem navegador"}. ${r.counts.rendered} páginas renderizadas. ${r.counts.skippedByRobots} URLs puladas por respeito ao robots.txt.`,
  );
  return `${L.join("\n")}\n`;
};

export const scanSection = (scan, title = "## Análise do código") => {
  const L = [title, "", `**Tecnologia:** ${scan.frameworks.length ? scan.frameworks.map((f) => `${f.name}${f.version ? ` ${f.version}` : ""}`).join(", ") : "não identificada"} · ${scan.files} arquivos lidos`, ""];
  if (!scan.findings.length) return [...L, "Nenhum ponto encontrado na leitura estática."];
  L.push("| Gravidade | Achado | Onde | Como resolver |", "|---|---|---|---|");
  scan.findings.forEach((f) => L.push(`| ${f.severity} | ${cell(f.title)} | ${f.file ? `\`${f.file}${f.line ? `:${f.line}` : ""}\`` : "projeto"}${f.more ? ` e mais ${f.more}` : ""} | ${cell(f.fix)} |`));
  return L;
};

export const compareMarkdown = (c) => {
  const L = [`# Antes × depois: ${c.after.origin}`, "", `**Antes:** ${day(c.before.date)} (\`${c.before.resultHash}\`) · **Depois:** ${day(c.after.date)} (\`${c.after.resultHash}\`) · **Régua:** \`${c.after.ruleset}\``, ""];
  const d = c.same.after.overall - c.same.before.overall;
  L.push(`Nas mesmas ${c.samePages} páginas, a nota geral ${d > 0 ? "subiu" : d < 0 ? "caiu" : "ficou igual"}: de **${n(c.same.before.overall)}** para **${n(c.same.after.overall)}**.`, "");
  if (c.warnings.length) c.warnings.forEach((w) => L.push(`> ${w}`, ""));
  L.push("## Notas", "", ...scoreHead, scoreRow("Antes, mesmas páginas", c.same.before), scoreRow("Depois, mesmas páginas", c.same.after), scoreRow("Antes, todas", c.full.before), scoreRow("Depois, todas", c.full.after), "");
  if (c.expected) L.push("## Expectativa × realizado", "", ...scoreHead, scoreRow("Esperado (tudo)", c.expected), scoreRow("Realizado", c.full.after), "");
  const block = (title, rows, empty) => {
    L.push(`## ${title}`, "");
    if (!rows.length) L.push(empty, "");
    else {
      L.push("| Regra | Antes (falhas) | Depois (falhas) |", "|---|---|---|");
      rows.forEach((x) => L.push(`| ${cell(x.title)} | ${x.before} | ${x.after} |`));
      L.push("");
    }
  };
  block("Melhorou", c.improved, "Nada melhorou.");
  block("Regrediu", c.regressed, "Nenhuma regressão.");
  block("Continua falhando", c.remaining, "Nenhuma falha restante.");
  if (c.added.length || c.removed.length) L.push("## Páginas", "", `Novas: ${c.added.length ? c.added.map((u) => `\`${pathOf(u)}\``).join(", ") : "nenhuma"}. Saíram: ${c.removed.length ? c.removed.map((u) => `\`${pathOf(u)}\``).join(", ") : "nenhuma"}.`, "");
  return `${L.join("\n")}\n`;
};

// ---------- Markdown → HTML → PDF ----------
const esc = (s) => s.replace(/&(?!lt;|gt;|amp;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const inline = (s) => {
  const codes = [];
  let t = s.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(esc(c)) - 1}\u0000`);
  t = esc(t)
    .replace(/\[([^\]]+)\]\(((?:https?:|mailto:|#|\.{0,2}\/)[^)\s]*)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|\W)\*([^*\s][^*]*)\*(?=\W|$)/g, "$1<em>$2</em>");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
};
const splitRow = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export const markdownToHtml = (md) => {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const list = (indent) => {
    const ordered = /^\s*\d+\.\s/.test(lines[i]);
    const tag = ordered ? "ol" : "ul";
    out.push(`<${tag}>`);
    while (i < lines.length) {
      const m = /^(\s*)(?:[-*]|\d+\.)\s+(.*)$/.exec(lines[i]);
      if (!m || m[1].length < indent) break;
      if (m[1].length > indent) {
        list(m[1].length);
        continue;
      }
      const task = /^\[( |x)\]\s+(.*)$/i.exec(m[2]);
      out.push(`<li>${task ? `${task[1] === " " ? "☐" : "☑"} ${inline(task[2])}` : inline(m[2])}</li>`);
      i++;
    }
    out.push(`</${tag}>`);
  };
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) {
      i++;
    } else if (/^```/.test(l)) {
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(buf.join("\n"))}</code></pre>`);
    } else if (/^#{1,6}\s/.test(l)) {
      const level = /^#+/.exec(l)[0].length;
      out.push(`<h${level}>${inline(l.slice(level + 1))}</h${level}>`);
      i++;
    } else if (/^\s*\|/.test(l) && /^\s*\|?[\s:|-]+\|/.test(lines[i + 1] ?? "")) {
      const head = splitRow(l);
      i += 2;
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>`);
      while (i < lines.length && /^\s*\|/.test(lines[i])) out.push(`<tr>${splitRow(lines[i++]).map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`);
      out.push("</tbody></table>");
    } else if (/^>\s?/.test(l)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${inline(buf.join(" "))}</blockquote>`);
    } else if (/^\s*(?:[-*]|\d+\.)\s+/.test(l)) {
      list(/^\s*/.exec(l)[0].length);
    } else if (/^(-{3,}|\*{3,})$/.test(l.trim())) {
      out.push("<hr>");
      i++;
    } else {
      const buf = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>|\s*\||\s*(?:[-*]|\d+\.)\s)/.test(lines[i])) buf.push(lines[i++]);
      if (!buf.length) buf.push(lines[i++]);
      out.push(`<p>${inline(buf.join(" "))}</p>`);
    }
  }
  return out.join("\n");
};

const CSS = `
  body{font:10.5pt/1.5 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;color:#1d2430;margin:0}
  h1{font-size:21pt;line-height:1.2;margin:0 0 10pt;color:#0f2a43}
  h2{font-size:14pt;margin:20pt 0 6pt;padding-bottom:3pt;border-bottom:1.5pt solid #d5dde6;color:#0f2a43;break-after:avoid}
  h3{font-size:11.5pt;margin:14pt 0 4pt;break-after:avoid}
  p,ul,ol{margin:0 0 7pt} li{margin:1pt 0}
  table{border-collapse:collapse;width:100%;margin:4pt 0 10pt;font-size:8.8pt}
  th,td{border:.6pt solid #cfd8e1;padding:3.5pt 5pt;text-align:left;vertical-align:top;overflow-wrap:break-word}
  th{background:#eef3f8} tr{break-inside:avoid} thead{display:table-header-group}
  code{font:8.8pt Consolas,Menlo,monospace;background:#f1f4f7;padding:0 2pt;border-radius:2pt;overflow-wrap:anywhere}
  pre{background:#f1f4f7;padding:7pt;border-radius:4pt;white-space:pre-wrap;break-inside:avoid} pre code{background:none;padding:0}
  blockquote{margin:6pt 0;padding:6pt 9pt;background:#fff6e0;border:.6pt solid #ecd9a3;border-radius:4pt}
  a{color:#0b5cad;text-decoration:none}`;

export const markdownToPdf = async (md, pdfPath, title = "Relatório") => {
  writeFileSync(pdfPath, await htmlToPdf(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${markdownToHtml(md)}</body></html>`));
};
