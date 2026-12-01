// Instala o auditor na máquina e o registra nas ferramentas de IA. Só escreve na pasta do usuário, nunca no projeto auditado.

import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PARTS = ["src", "cli", "skills", "docs", "package.json", "LICENSE", "README.md"];
const SERVER = "seo-geo";
// Auditoria completa leva minutos; o padrão de algumas ferramentas é 60 segundos.
const TIMEOUT_S = 1800;

const home = homedir();
export const APP_DIR = join(home, ".seo-geo-auditor");
const SKILLS_DIR = join(home, ".agents", "skills");
const CLI = join(APP_DIR, "cli", "seo-geo.mjs");
const server = { command: process.execPath, args: [CLI, "mcp"] };

const appData = (app) =>
  process.platform === "win32" ? join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), app) : process.platform === "darwin" ? join(home, "Library", "Application Support", app) : join(process.env.XDG_CONFIG_HOME ?? join(home, ".config"), app);

const json = (file, key, value = server) => ({ file, kind: "json", key, value });
const TOOLS = {
  codex: { label: "Codex", found: join(home, ".codex"), config: { file: join(home, ".codex", "config.toml"), kind: "toml" } },
  cursor: { label: "Cursor", found: join(home, ".cursor"), config: json(join(home, ".cursor", "mcp.json"), "mcpServers") },
  gemini: { label: "Gemini CLI", found: join(home, ".gemini", "settings.json"), config: json(join(home, ".gemini", "settings.json"), "mcpServers", { ...server, timeout: TIMEOUT_S * 1000 }) },
  antigravity: { label: "Antigravity", found: join(home, ".gemini", "config"), config: json(join(home, ".gemini", "config", "mcp_config.json"), "mcpServers") },
  vscode: { label: "VS Code (GitHub Copilot)", found: join(appData("Code"), "User"), config: json(join(appData("Code"), "User", "mcp.json"), "servers", { type: "stdio", ...server }) },
  "claude-desktop": { label: "Claude Desktop", found: appData("Claude"), config: json(join(appData("Claude"), "claude_desktop_config.json"), "mcpServers") },
};

const readJson = (file) => {
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim();
  const data = text ? JSON.parse(text) : {};
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("formato inesperado");
  return data;
};

const tomlString = (s) => (s.includes("'") ? JSON.stringify(s) : `'${s}'`);
const tomlBlock = () => `[mcp_servers.${SERVER}]\ncommand = ${tomlString(server.command)}\nargs = [${server.args.map(tomlString).join(", ")}]\nstartup_timeout_sec = 30\ntool_timeout_sec = ${TIMEOUT_S}\n`;
// Tira o bloco do servidor, até a próxima tabela, sem tocar no resto do arquivo.
const withoutToml = (text) => {
  const out = [];
  let inside = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*\[/.test(line)) inside = new RegExp(`^\\s*\\[mcp_servers\\.(${SERVER}|"${SERVER}")(\\.|\\])`).test(line);
    if (!inside) out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
};

const nextConfig = ({ file, kind, key, value }, remove) => {
  const exists = existsSync(file);
  if (kind === "toml") {
    const rest = exists ? withoutToml(readFileSync(file, "utf8")) : "";
    return remove ? (rest ? `${rest}\n` : "") : `${rest ? `${rest}\n\n` : ""}${tomlBlock()}`;
  }
  const data = exists ? readJson(file) : {};
  const servers = { ...(data[key] ?? {}) };
  if (remove) delete servers[SERVER];
  else servers[SERVER] = value;
  return `${JSON.stringify({ ...data, [key]: servers }, null, 2)}\n`;
};

const snippet = ({ kind, key, value }) => (kind === "toml" ? tomlBlock() : JSON.stringify({ [key]: { [SERVER]: value } }, null, 2));

const writeSafely = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file) && !existsSync(`${file}.seo-geo.bak`)) copyFileSync(file, `${file}.seo-geo.bak`);
  writeFileSync(`${file}.seo-geo.tmp`, text);
  renameSync(`${file}.seo-geo.tmp`, file);
};

const ours = (dir) => {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).name === "seo-geo-auditor";
  } catch {
    return false;
  }
};
const skillNames = (root) => readdirSync(join(root, "skills")).filter((n) => existsSync(join(root, "skills", n, "SKILL.md"))).sort();
// Só mexe em pasta de skill que este instalador criou.
const ownSkill = (dir) => existsSync(join(dir, "SKILL.md")) && readFileSync(join(dir, "SKILL.md"), "utf8").includes("seo-geo-auditor");

const installApp = () => {
  if (resolve(SOURCE) === resolve(APP_DIR)) return;
  if (existsSync(APP_DIR) && readdirSync(APP_DIR).length && !ours(APP_DIR)) throw new Error(`${APP_DIR} já existe e não é deste projeto. Renomeie a pasta e rode de novo.`);
  for (const p of PARTS) {
    if (!existsSync(join(SOURCE, p))) continue;
    rmSync(join(APP_DIR, p), { recursive: true, force: true });
    cpSync(join(SOURCE, p), join(APP_DIR, p), { recursive: true });
  }
};

const installSkills = (say) => {
  const command = `node "${CLI.replace(/\\/g, "/")}"`;
  for (const name of skillNames(APP_DIR)) {
    const dir = join(SKILLS_DIR, name);
    if (existsSync(dir) && !ownSkill(dir)) {
      say(`  ! ${dir} já existe e não é deste projeto: mantida como está`);
      continue;
    }
    mkdirSync(dir, { recursive: true });
    const text = readFileSync(join(APP_DIR, "skills", name, "SKILL.md"), "utf8");
    writeFileSync(join(dir, "SKILL.md"), text.replace(/<!-- comando -->[\s\S]*?<!-- \/comando -->/, () => `Ferramenta: onde aparecer \`seo-geo\`, execute \`${command}\` (projeto seo-geo-auditor).`));
  }
};

const USAGE = () => `Uso: seo-geo setup <ferramenta...|all> [--dry-run] [--remove]

Ferramentas:
${Object.entries(TOOLS).map(([id, t]) => `  ${id.padEnd(16)}${t.label}${existsSync(t.found) ? "  (encontrada)" : ""}`).join("\n")}
  skills          só o motor e as skills em ~/.agents/skills (opencode, Windsurf e outras)
  all             todas as encontradas nesta máquina

Claude Code: instale como plugin
  claude plugin marketplace add wesleyfsousa01/seo-geo-auditor
  claude plugin install seo-geo-auditor@seo-geo-tools`;

export const setup = (targets, { dryRun = false, remove = false } = {}, say = console.log) => {
  if (!targets.length) {
    say(USAGE());
    return true;
  }
  const unknown = targets.filter((t) => !TOOLS[t] && !["all", "skills"].includes(t));
  if (unknown.length) throw new Error(`Ferramenta desconhecida: ${unknown.join(", ")}\n\n${USAGE()}`);
  const all = targets.includes("all");
  const tools = all ? Object.keys(TOOLS).filter((t) => existsSync(TOOLS[t].found)) : targets.filter((t) => TOOLS[t]);
  const prefix = dryRun ? "[simulação] " : "";
  let ok = true;

  if (!remove) {
    say(`${prefix}Motor: ${APP_DIR}`);
    say(`${prefix}Skills: ${SKILLS_DIR} (${skillNames(SOURCE).join(", ")})`);
    if (!dryRun) {
      installApp();
      installSkills(say);
    }
  }
  for (const id of tools) {
    const { label, config } = TOOLS[id];
    if (remove && !existsSync(config.file)) continue;
    try {
      const text = nextConfig(config, remove);
      say(`${prefix}${label}: ${remove ? "servidor removido de" : "servidor MCP em"} ${config.file}`);
      if (!dryRun) writeSafely(config.file, text);
    } catch (e) {
      ok = false;
      say(`${label}: não alterei ${config.file} (${e.message}).${remove ? ` Remova "${SERVER}" à mão.` : ` Acrescente à mão:\n${snippet(config)}`}`);
    }
  }
  // Motor e skills são compartilhados: só saem quando a pessoa remove tudo.
  if (remove && (all || targets.includes("skills"))) {
    for (const name of skillNames(SOURCE)) {
      const dir = join(SKILLS_DIR, name);
      if (!existsSync(dir) || !ownSkill(dir)) continue;
      say(`${prefix}Skill removida: ${dir}`);
      if (!dryRun) rmSync(dir, { recursive: true, force: true });
    }
    if (all && ours(APP_DIR)) {
      say(`${prefix}Motor removido: ${APP_DIR}`);
      if (!dryRun) rmSync(APP_DIR, { recursive: true, force: true });
    }
  }
  if (!remove && !dryRun) say("\nPronto. Reinicie a ferramenta e peça: \"audite o SEO e o GEO de https://seusite.com\".");
  return ok;
};
