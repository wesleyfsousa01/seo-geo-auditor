import { createHash } from "node:crypto";

export const sha256 = (s) => createHash("sha256").update(s).digest("hex");

export const round1 = (n) => Math.round(n * 10) / 10;

// JSON com chaves ordenadas: base dos hashes de reprodutibilidade.
export const stableStringify = (v) => {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .filter((k) => v[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
};

export const countWords = (s) => (String(s).match(/[\p{L}\p{N}]+/gu) ?? []).length;

export const normText = (s) =>
  String(s)
    .toLowerCase()
    .replace(/[“”"'‘’`´]/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Só letras e números: forma de comparação imune a espaço, pontuação e aspas.
export const squash = (s) => normText(s).replace(/[^\p{L}\p{N}]+/gu, "");

// Remove hash, parâmetros de rastreio e barra final: a chave única de cada URL na auditoria.
export const normUrl = (u) => {
  try {
    const x = new URL(u);
    x.hash = "";
    for (const k of [...x.searchParams.keys()]) if (/^(utm_|gclid|fbclid|mc_)/i.test(k)) x.searchParams.delete(k);
    let s = x.toString();
    if (x.pathname === "/" && !x.search) return x.origin;
    if (x.pathname.endsWith("/") && !x.search) s = s.slice(0, -1);
    return s;
  } catch {
    return String(u);
  }
};

export const pathOf = (u) => {
  try {
    const x = new URL(u);
    return x.pathname + x.search;
  } catch {
    return String(u);
  }
};

export const isLocal = (u) => {
  try {
    const { hostname } = new URL(u);
    return ["localhost", "[::1]", "0.0.0.0"].includes(hostname) || /\.(local|localhost|test)$/.test(hostname) || /^((127|10)\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(hostname);
  } catch {
    return false;
  }
};

export const pool = async (items, size, fn) => {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(size, items.length)) }, worker));
  return out;
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
