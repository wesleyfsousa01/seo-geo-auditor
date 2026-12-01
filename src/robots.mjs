// robots.txt conforme RFC 9309: grupo pelo token do produto, regra mais longa vence, empate favorece Allow.

export const SEARCH_BOTS = ["Googlebot", "Bingbot", "OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "Applebot"];
export const TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot", "meta-externalagent"];

const token = (s) => (/^[a-z_-]+/i.exec(s.trim())?.[0] ?? s.trim()).toLowerCase();

export const parseRobots = (text) => {
  const groups = [];
  const sitemaps = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text ?? "").replace(/^﻿/, "").split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "sitemap") {
      sitemaps.push(value);
    } else if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value === "*" ? "*" : token(value));
      lastWasAgent = true;
    } else if (key === "allow" || key === "disallow") {
      lastWasAgent = false;
      if (current && value) current.rules.push({ allow: key === "allow", path: value });
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
};

const toRegex = (path) => {
  const anchored = path.endsWith("$");
  const body = (anchored ? path.slice(0, -1) : path).replace(/[.+?^{}()|[\]\\$]/g, "\\$&").replace(/\*+/g, ".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
};

export const rulesFor = (robots, bot) => {
  const t = token(bot);
  const own = robots.groups.filter((g) => g.agents.includes(t));
  const used = own.length ? own : robots.groups.filter((g) => g.agents.includes("*"));
  return used.flatMap((g) => g.rules);
};

// robots null = arquivo inexistente (4xx) = tudo permitido.
export const isAllowed = (robots, bot, path) => {
  if (!robots) return true;
  if (path === "/robots.txt") return true;
  let best = { allow: true, len: -1 };
  for (const r of rulesFor(robots, bot)) {
    if (!toRegex(r.path).test(path)) continue;
    if (r.path.length > best.len || (r.path.length === best.len && r.allow)) best = { allow: r.allow, len: r.path.length };
  }
  return best.allow;
};
