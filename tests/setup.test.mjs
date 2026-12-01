import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { ALL_RULES, RULESET } from "../src/evaluate.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const tmp = mkdtempSync(join(tmpdir(), "seo-geo-setup-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
let n = 0;
// Pasta de usuário falsa: o teste nunca toca a configuração real.
const sandbox = () => {
  const home = join(tmp, `home ${n++}`);
  mkdirSync(home);
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, "AppData", "Roaming"), XDG_CONFIG_HOME: join(home, ".config") };
  const run = (...args) => spawnSync(process.execPath, [join(ROOT, "cli/seo-geo.mjs"), "setup", ...args], { env, encoding: "utf8", cwd: home });
  const put = (f, text) => {
    mkdirSync(dirname(join(home, f)), { recursive: true });
    writeFileSync(join(home, f), text);
  };
  return { home, run, put, get: (f) => readFileSync(join(home, f), "utf8"), has: (f) => existsSync(join(home, f)) };
};

describe("setup", () => {
  it("sem argumento só mostra o uso e não escreve nada", () => {
    const b = sandbox();
    assert.match(b.run().stdout, /codex/);
    assert.deepEqual(readdirSync(b.home), []);
  });
  it("simulação não escreve nada", () => {
    const b = sandbox();
    assert.equal(b.run("codex", "cursor", "--dry-run").status, 0);
    assert.deepEqual(readdirSync(b.home), []);
  });
  it("motor instalado funciona sozinho, e as skills apontam para ele", () => {
    const b = sandbox();
    assert.equal(b.run("skills").status, 0);
    const cli = join(b.home, ".seo-geo-auditor", "cli", "seo-geo.mjs");
    assert.match(spawnSync(process.execPath, [cli, "rules"], { encoding: "utf8" }).stdout, /Régua/);
    const skill = b.get(".agents/skills/seo-geo-audit/SKILL.md");
    assert.ok(skill.includes(cli.replace(/\\/g, "/")));
    assert.ok(!skill.includes("CLAUDE_PLUGIN_ROOT"));
  });
  it("reinstalar atualiza o motor e as skills", () => {
    const b = sandbox();
    b.run("skills");
    b.put(".seo-geo-auditor/src/velho.mjs", "");
    b.put(".agents/skills/seo-geo-audit/SKILL.md", "versão antiga do seo-geo-auditor");
    b.run("skills");
    assert.ok(!b.has(".seo-geo-auditor/src/velho.mjs"));
    assert.match(b.get(".agents/skills/seo-geo-audit/SKILL.md"), /^---\r?\nname: seo-geo-audit/);
  });
  it("Codex: preserva o arquivo, não duplica e remove só o seu bloco", () => {
    const b = sandbox();
    const mine = 'model = "x"\n\n[mcp_servers.outro]\ncommand = "a"\n\n[mcp_servers.seo-geo-parecido]\ncommand = "b"\n';
    b.put(".codex/config.toml", mine);
    b.run("codex");
    b.run("codex");
    const text = b.get(".codex/config.toml");
    assert.equal(text.match(/\[mcp_servers\.seo-geo\]/g).length, 1);
    assert.ok(text.startsWith(mine.trimEnd()));
    assert.match(text, /tool_timeout_sec = 1800/);
    b.run("codex", "--remove");
    assert.equal(b.get(".codex/config.toml"), mine);
  });
  it("JSON: preserva o que existe, guarda cópia e remove só o seu servidor", () => {
    const b = sandbox();
    const mine = { outra: 1, mcpServers: { a: { command: "x" } } };
    b.put(".cursor/mcp.json", JSON.stringify(mine));
    b.run("cursor");
    const cfg = JSON.parse(b.get(".cursor/mcp.json"));
    assert.deepEqual(cfg.mcpServers.a, { command: "x" });
    assert.ok(existsSync(cfg.mcpServers["seo-geo"].args[0]));
    assert.deepEqual(JSON.parse(b.get(".cursor/mcp.json.seo-geo.bak")), mine);
    b.run("cursor", "--remove");
    assert.deepEqual(JSON.parse(b.get(".cursor/mcp.json")), mine);
  });
  it("a cópia guardada é a original, mesmo depois de rodar duas vezes", () => {
    const b = sandbox();
    b.put(".cursor/mcp.json", '{"mcpServers":{}}');
    b.run("cursor");
    b.run("cursor");
    assert.equal(b.get(".cursor/mcp.json.seo-geo.bak"), '{"mcpServers":{}}');
  });
  it("não toca em configuração que não consegue ler", () => {
    const b = sandbox();
    const text = '{ // comentário\n "mcpServers": {} }';
    b.put(".cursor/mcp.json", text);
    const r = b.run("cursor");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /Acrescente à mão/);
    assert.equal(b.get(".cursor/mcp.json"), text);
  });
  it("VS Code usa a chave servers", () => {
    const b = sandbox();
    b.run("vscode");
    const file = ["AppData/Roaming/Code/User/mcp.json", "Library/Application Support/Code/User/mcp.json", ".config/Code/User/mcp.json"].find(b.has);
    assert.equal(JSON.parse(b.get(file)).servers["seo-geo"].type, "stdio");
  });
  it("não sobrescreve skill nem pasta de terceiros", () => {
    const b = sandbox();
    b.put(".agents/skills/seo-geo-plan/SKILL.md", "minha skill");
    b.run("skills");
    assert.equal(b.get(".agents/skills/seo-geo-plan/SKILL.md"), "minha skill");
    const c = sandbox();
    c.put(".seo-geo-auditor/nota.txt", "meu");
    assert.equal(c.run("skills").status, 1);
    assert.deepEqual(readdirSync(join(c.home, ".seo-geo-auditor")), ["nota.txt"]);
  });
  it("all usa só as ferramentas encontradas, e --remove desfaz tudo", () => {
    const b = sandbox();
    b.put(".codex/config.toml", "");
    b.run("all");
    assert.ok(b.has(".agents/skills/seo-geo-audit/SKILL.md") && !b.has(".cursor"));
    b.run("all", "--remove");
    assert.ok(!b.has(".seo-geo-auditor") && !b.has(".agents/skills/seo-geo-audit"));
  });
  it("recusa ferramenta desconhecida", () => assert.equal(sandbox().run("xyz").status, 1));
});

describe("pacote coerente", () => {
  const pkg = JSON.parse(read("package.json"));
  it("mesma versão em todos os manifestos", () => {
    for (const f of [".claude-plugin/plugin.json", "gemini-extension.json"]) assert.equal(JSON.parse(read(f)).version, pkg.version, f);
    assert.ok(read("CHANGELOG.md").includes(`## ${pkg.version}`));
  });
  it("sem dependências", () => assert.ok(!pkg.dependencies && !pkg.devDependencies));
  it("skills seguem o padrão aberto: nome igual à pasta e descrição até 1024 caracteres", () => {
    for (const name of readdirSync(join(ROOT, "skills"))) {
      const text = read(`skills/${name}/SKILL.md`);
      assert.equal(/^name: (.+)$/m.exec(text)[1].trim(), name);
      assert.ok(/^description: (.+)$/m.exec(text)[1].length <= 1024, name);
      assert.ok(text.includes("<!-- comando -->") && text.includes("<!-- /comando -->"), name);
    }
  });
  it("nada de caminho pessoal no que é publicado", () => {
    for (const f of ["README.md", "AGENTS.md", "CHANGELOG.md", "CONTRIBUTING.md", "docs/METODOLOGIA.md"]) assert.doesNotMatch(read(f), /[A-Z]:[\\/](Projetos|Users)/, f);
  });
  it("docs/REGRAS.md acompanha a régua", () => {
    const doc = read("docs/REGRAS.md");
    assert.ok(doc.includes(`Régua ${RULESET}`));
    for (const r of ALL_RULES) assert.ok(doc.includes(`| \`${r.id}\` | ${r.w} |`), r.id);
  });
});
