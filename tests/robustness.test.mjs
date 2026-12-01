// Sites imperfeitos não podem derrubar a auditoria nem receber nota enganosa.

import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";

import { analyzePage, isEntityType } from "../src/analyze.mjs";
import { evaluate } from "../src/evaluate.mjs";
import { audit, scanProject } from "../src/index.mjs";
import { auditMarkdown } from "../src/report.mjs";
import { isLocal } from "../src/util.mjs";
import { DEFAULT_PAGES, page, snapshot } from "./helpers.mjs";

const withServer = async (handler, fn) => {
  const server = createServer(handler);
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
};
const quick = { render: false, botParity: false, delayMs: 0 };
const ok = (s, body = "", type = "text/html; charset=utf-8") => {
  s.writeHead(200, { "content-type": type });
  s.end(body);
};

describe("coleta em sites imperfeitos", () => {
  it("<loc> inválido no sitemap vira achado, não falha geral", () =>
    withServer(
      (q, s) => (q.url === "/sitemap.xml" ? ok(s, "<urlset><url><loc>http://</loc></url></urlset>", "application/xml") : ok(s, "<title>Olá</title>")),
      async (base) => {
        const { result } = await audit(base, quick);
        assert.equal(result.counts.scored, 1);
        assert.equal(result.siteChecks.find((c) => c.id === "sitemap-urls-ok").s, "error");
      },
    ));
  for (const [label, header, meta] of [["cabeçalho", "text/html; charset=iso-8859-1", ""], ["meta", "text/html", '<meta charset="windows-1252">']])
    it(`lê codificação antiga declarada em ${label}`, () =>
      withServer(
        (q, s) => ok(s, Buffer.from(`<html><head>${meta}<title>Ação e reação</title></head>`, "latin1"), header),
        async (base) => assert.equal((await audit(base, quick)).result.pages[0].title, "Ação e reação"),
      ));
  it("tenta de novo quando o servidor limita o ritmo", async () => {
    let n = 0;
    await withServer(
      (q, s) => {
        if (q.url === "/" && n++ === 0) {
          s.writeHead(429, { "retry-after": "1" });
          return s.end();
        }
        return ok(s, "<title>Olá</title>");
      },
      async (base) => assert.equal((await audit(base, quick)).result.counts.scored, 1),
    );
  });
  it("site que recusa o acesso não recebe nota", () =>
    withServer(
      (q, s) => {
        s.writeHead(403);
        s.end();
      },
      async (base) => assert.rejects(audit(base, quick), /HTTP 403[\s\S]*firewall/),
    ));
  it("robots.txt que bloqueia tudo gera aviso no relatório", () =>
    withServer(
      (q, s) => (q.url === "/robots.txt" ? ok(s, "User-agent: *\nDisallow: /", "text/plain") : ok(s, "<title>Olá</title>")),
      async (base) => {
        const logs = [];
        const { result } = await audit(base, quick, (m) => logs.push(m));
        assert.ok(logs.some((m) => /--ignore-robots/.test(m)));
        assert.match(auditMarkdown(result), /Nenhuma página foi avaliada/);
      },
    ));
});

describe("avaliação em qualquer nicho e idioma", () => {
  it("link social malformado não quebra a avaliação", () => {
    const pages = DEFAULT_PAGES();
    pages[1].html = pages[1].html.replace("</footer>", '<a href="https://www.instagram.com/%E0%A4%A">x</a></footer>');
    assert.ok(evaluate(snapshot({ pages })).scores.overall > 0);
  });
  it("entidade por subtipo do nicho conta como entidade", () => {
    for (const t of ["Dentist", "Hotel", "Attorney", "LegalService", "MedicalBusiness", "ClothingStore", "Restaurant", "School", "NGO"]) assert.ok(isEntityType(t), t);
    for (const t of ["Article", "Product", "WebSite", "ContactPoint"]) assert.ok(!isEntityType(t), t);
  });
  it("idioma fora da lista do detector não é acusado de errado", () => {
    const text = "de que en la los las una para con del por como es el su y en de que la ".repeat(20);
    const p = page("/ca", { lang: "ca", title: "Una pàgina en llengua catalana", description: "r".repeat(90), body: `<h1>Títol</h1><p>${text}</p>` });
    const r = evaluate(snapshot({ pages: [...DEFAULT_PAGES(), p] }));
    assert.equal(r.pages.find((x) => x.url.endsWith("/ca")).checks.find((c) => c.id === "lang-matches").s, "na");
  });
  it("holandês não é confundido com espanhol", () => {
    const text = "Wij zijn een bedrijf dat het beste van de stad naar u brengt en dat is niet alles wat wij voor u doen met de fiets op het plein bij de haven. ".repeat(8);
    assert.equal(analyzePage(`<html lang="nl"><body><main><p>${text}</p></main></body></html>`, "https://a.nl/").detectedLang, "nl");
  });
  it("limite de ritmo em link interno é erro de medição, não link quebrado", () => {
    const pages = DEFAULT_PAGES();
    pages[1].html = pages[1].html.replace("</main>", '<p><a href="/lenta">Página lenta demais</a></p></main>');
    const url = `${new URL(pages[1].url).origin}/lenta`;
    assert.equal(evaluate(snapshot({ pages, linkChecks: [{ url, status: 429, hops: 0 }] })).siteChecks.find((c) => c.id === "broken-links").s, "error");
  });
  it("reconhece endereços locais e de rede interna", () => {
    for (const u of ["http://localhost:3000", "http://app.localhost", "http://192.168.0.10", "http://10.1.2.3", "http://172.20.0.2"]) assert.ok(isLocal(u), u);
    for (const u of ["https://10.exemplo.com", "https://172.15.0.1", "https://exemplo.com"]) assert.ok(!isLocal(u), u);
  });
});

describe("varredura em outras tecnologias", () => {
  const tmp = mkdtempSync(join(tmpdir(), "seo-geo-scan-"));
  after(() => rmSync(tmp, { recursive: true, force: true }));
  let n = 0;
  const project = (files) => {
    const dir = join(tmp, String(n++));
    for (const [f, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, f)), { recursive: true });
      writeFileSync(join(dir, f), text);
    }
    return scanProject(dir);
  };
  for (const [name, files] of Object.entries({
    WordPress: { "style.css": "/*\nTheme Name: Meu tema\n*/", "header.php": "<html <?php language_attributes(); ?>>" },
    Shopify: { "layout/theme.liquid": '<html lang="pt-BR">' },
    Flask: { "requirements.txt": "flask==3.0\n" },
    FastAPI: { "pyproject.toml": 'dependencies = [\n  "fastapi>=0.110",\n]' },
    "Spring Boot": { "pom.xml": "<artifactId>spring-boot-starter-web</artifactId>" },
    "ASP.NET Core": { "Site.csproj": '<Project Sdk="Microsoft.NET.Sdk.Web">' },
    Phoenix: { "mix.exs": '{:phoenix, "~> 1.7"}' },
    Symfony: { "composer.json": '{"require":{"symfony/framework-bundle":"7"}}' },
    Go: { "go.mod": "module exemplo" },
    "HTML estático": { "index.html": '<html lang="pt-BR">' },
  }))
    it(name, () => assert.ok(project(files).frameworks.some((f) => f.name === name)));
  it("não cobra de plataformas o que elas mesmas geram", () => {
    const ids = project({ "style.css": "/* Theme Name: X */", "header.php": "<html <?php language_attributes(); ?>>" }).findings.map((f) => f.id);
    for (const id of ["robots-missing", "sitemap-missing", "canonical-missing", "jsonld-missing"]) assert.ok(!ids.includes(id), id);
  });
  it("robots.txt servido por rota não é dado como ausente", () => {
    const ids = project({ "requirements.txt": "flask", "app.py": '@app.route("/robots.txt")\ndef r(): pass\n@app.route("/sitemap.xml")' }).findings.map((f) => f.id);
    assert.ok(!ids.includes("robots-missing") && !ids.includes("sitemap-missing"));
  });
  it("não lê arquivos com segredo", () => {
    const r = project({ "wp-config.php": "define('X', 'noindex');", "wp-config-local.php": "'noindex'", "config/credentials.json": "noindex", "appsettings.json": "noindex", ".env.local": "noindex" });
    assert.ok(!r.findings.some((f) => f.id === "noindex-present"));
  });
});
