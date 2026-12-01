// Antes × depois. Só compara resultados da mesma régua; para mudar de régua, reavalie os dois snapshots com replay.

import { expectation, RULE_BY_ID, score } from "./evaluate.mjs";

export const compareResults = (before, after, { allowDifferentRuleset = false } = {}) => {
  const warnings = [];
  if (before.ruleset !== after.ruleset) {
    if (!allowDifferentRuleset) throw new Error(`Réguas diferentes (${before.ruleset} × ${after.ruleset}). Reavalie os dois snapshots com "replay" antes de comparar.`);
    warnings.push("**Réguas diferentes:** a diferença de nota mistura mudança do site e mudança da régua.");
  }
  if (before.local !== after.local) warnings.push("**Ambientes diferentes:** uma medição é local e a outra não. Os números não são equivalentes.");
  for (const [k, r] of [["antes", before], ["depois", after]]) if (!r.complete) warnings.push(`**Medição incompleta** em "${k}".`);
  if (before.options.render !== after.options.render || before.options.botParity !== after.options.botParity) warnings.push("**Opções de coleta diferentes** entre as medições.");

  const key = (r) => (u) => u.replace(r.origin, "");
  const kb = key(before);
  const ka = key(after);
  const afterKeys = new Set(after.pages.map((p) => ka(p.url)));
  const beforeKeys = new Set(before.pages.map((p) => kb(p.url)));
  const sameB = before.pages.filter((p) => afterKeys.has(kb(p.url)));
  const sameA = after.pages.filter((p) => beforeKeys.has(ka(p.url)));

  const fails = (siteChecks, pages, id) => siteChecks.filter((c) => c.id === id && c.s === "fail").length + pages.reduce((s, p) => s + p.checks.filter((c) => c.id === id && c.s === "fail").length, 0);
  const rows = [...RULE_BY_ID.values()].filter((r) => r.w > 0).map((r) => ({ id: r.id, title: r.title, before: fails(before.siteChecks, sameB, r.id), after: fails(after.siteChecks, sameA, r.id) }));

  const common = (checks) => checks.filter((c) => RULE_BY_ID.has(c.id));
  const tidy = (pages) => pages.map((p) => ({ ...p, checks: common(p.checks) }));
  return {
    before: { origin: before.origin, ruleset: before.ruleset, resultHash: before.resultHash, date: before.env.startedAt },
    after: { origin: after.origin, ruleset: after.ruleset, resultHash: after.resultHash, date: after.env.startedAt },
    warnings,
    samePages: sameA.length,
    same: { before: score(common(before.siteChecks), tidy(sameB)), after: score(common(after.siteChecks), tidy(sameA)) },
    full: { before: before.scores, after: after.scores },
    expected: before.ruleset === after.ruleset ? expectation(before).at(-1).scores : null,
    improved: rows.filter((r) => r.after < r.before),
    regressed: rows.filter((r) => r.after > r.before),
    remaining: rows.filter((r) => r.after > 0 && r.after === r.before),
    added: after.pages.filter((p) => !beforeKeys.has(ka(p.url))).map((p) => p.url),
    removed: before.pages.filter((p) => !afterKeys.has(kb(p.url))).map((p) => p.url),
  };
};

// Estabilidade: toda verificação cujo resultado mudou entre duas medições do mesmo alvo.
export const diffChecks = (a, b) => {
  const out = [];
  let compared = 0;
  const scan = (label, xs, ys) => {
    for (const x of xs) {
      const y = ys.find((k) => k.id === x.id);
      compared++;
      if (x.s !== y?.s) out.push({ url: label, id: x.id, a: x.s, b: y?.s ?? "ausente", da: x.d, db: y?.d });
    }
  };
  scan(null, a.siteChecks, b.siteChecks);
  for (const p of a.pages) {
    const q = b.pages.find((k) => k.url === p.url);
    if (q) scan(p.url, p.checks, q.checks);
    else out.push({ url: p.url, id: "(página)", a: "presente", b: "ausente" });
  }
  for (const q of b.pages) if (!a.pages.some((p) => p.url === q.url)) out.push({ url: q.url, id: "(página)", a: "ausente", b: "presente" });
  return { compared, diffs: out };
};
