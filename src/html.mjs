// Parser HTML tolerante, sem dependências. Cobre o necessário para auditoria: árvore, atributos, texto e posição em relação ao <head>.

// Mesmo teto dos navegadores: aninhamento absurdo não pode estourar a pilha nem o tempo.
const MAX_DEPTH = 400;
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "title", "iframe", "noembed", "xmp"]);
const HEAD_TAGS = new Set(["html", "head", "meta", "link", "title", "script", "style", "base", "noscript", "template"]);
const BLOCK = new Set(["address", "article", "aside", "blockquote", "body", "br", "button", "dd", "details", "dialog", "div", "dl", "dt", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "li", "main", "nav", "ol", "option", "p", "pre", "section", "summary", "table", "td", "th", "tr", "ul"]);
const CLOSES_P = new Set(["address", "article", "aside", "blockquote", "details", "div", "dl", "fieldset", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "main", "nav", "ol", "p", "pre", "section", "table", "ul"]);
const SAME_CLOSE = { li: ["li"], dt: ["dt", "dd"], dd: ["dt", "dd"], tr: ["tr", "td", "th"], td: ["td", "th"], th: ["td", "th"], option: ["option"] };
const SCOPE_STOP = new Set(["ul", "ol", "dl", "table", "select", "details"]);
const NON_TEXT = new Set(["script", "style", "template", "svg", "noscript", "head", "iframe", "title", "textarea"]);

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", laquo: "«", raquo: "»", bull: "•", middot: "·", aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", atilde: "ã", otilde: "õ", acirc: "â", ecirc: "ê", ocirc: "ô", ccedil: "ç", agrave: "à", ntilde: "ñ", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Atilde: "Ã", Otilde: "Õ", Ccedil: "Ç", euro: "€", deg: "°" };

const fromCode = (n) => {
  try {
    return n > 0 ? String.fromCodePoint(n) : "";
  } catch {
    return "";
  }
};

export const decodeEntities = (s) =>
  s.includes("&")
    ? s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (m, hex, dec, name) => {
        if (hex) return fromCode(parseInt(hex, 16));
        if (dec) return fromCode(Number(dec));
        return NAMED[name] ?? m;
      })
    : s;

const ATTR = /[\s/]*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y;

const readAttrs = (html, pos) => {
  const attrs = {};
  let i = pos;
  while (i < html.length) {
    ATTR.lastIndex = i;
    const m = ATTR.exec(html);
    if (m && m[0].length > 0) {
      const key = m[1].toLowerCase();
      if (!(key in attrs)) attrs[key] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
      i = ATTR.lastIndex;
      continue;
    }
    if (html[i] === ">") return { attrs, end: i + 1, selfClose: html[i - 1] === "/" };
    i++;
  }
  return { attrs, end: html.length, selfClose: false };
};

export const parseHtml = (html) => {
  const root = { tag: "#root", attrs: {}, children: [], parent: null, inHead: false };
  let current = root;
  let depth = 0;
  let headDone = false;
  let i = 0;

  const addText = (raw) => {
    if (!raw) return;
    if (!headDone && current.tag !== "title" && raw.trim() && current.tag !== "noscript") headDone = true;
    current.children.push({ text: decodeEntities(raw) });
  };
  const popTo = (node) => {
    while (current !== node) {
      current = current.parent;
      depth--;
    }
    current = node.parent;
    depth--;
  };
  const findOpen = (tags, stop) => {
    for (let n = current; n && n !== root; n = n.parent) {
      if (tags.includes(n.tag)) return n;
      if (stop.has(n.tag)) return null;
    }
    return null;
  };

  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      addText(html.slice(i));
      break;
    }
    if (lt > i) addText(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      const e = html.indexOf("-->", lt + 4);
      i = e < 0 ? html.length : e + 3;
      continue;
    }
    if (html[lt + 1] === "!" || html[lt + 1] === "?") {
      const e = html.indexOf(">", lt);
      i = e < 0 ? html.length : e + 1;
      continue;
    }
    const close = html[lt + 1] === "/";
    const nameMatch = /^[a-zA-Z][^\s/>]*/.exec(html.slice(lt + (close ? 2 : 1), lt + 80));
    if (!nameMatch) {
      addText("<");
      i = lt + 1;
      continue;
    }
    const tag = nameMatch[0].toLowerCase();
    if (close) {
      const e = html.indexOf(">", lt);
      i = e < 0 ? html.length : e + 1;
      if (tag === "head") headDone = true;
      const open = findOpen([tag], new Set());
      if (open) popTo(open);
      continue;
    }
    const { attrs, end, selfClose } = readAttrs(html, lt + 1 + tag.length);
    i = end;
    if (!headDone && !HEAD_TAGS.has(tag)) headDone = true;
    if (CLOSES_P.has(tag)) {
      const p = findOpen(["p"], new Set(["button", "td", "th", "li"]));
      if (p) popTo(p);
    }
    if (SAME_CLOSE[tag]) {
      const prev = findOpen(SAME_CLOSE[tag], SCOPE_STOP);
      if (prev) popTo(prev);
    }
    const node = { tag, attrs, children: [], parent: current, inHead: !headDone };
    current.children.push(node);
    if (VOID.has(tag) || (selfClose && !RAW.has(tag) && tag === "path")) continue;
    if (RAW.has(tag)) {
      const re = new RegExp(`</${tag}[\\s/>]`, "gi");
      re.lastIndex = i;
      const m = re.exec(html);
      const stop = m ? m.index : html.length;
      const body = html.slice(i, stop);
      node.children.push({ text: tag === "title" || tag === "textarea" ? decodeEntities(body) : body });
      const e = html.indexOf(">", stop);
      i = e < 0 ? html.length : e + 1;
      continue;
    }
    if (depth >= MAX_DEPTH) continue;
    current = node;
    depth++;
  }
  return root;
};

export const walk = (node, fn) => {
  for (const child of node.children ?? []) {
    if (!child.tag) continue;
    if (fn(child) === false) continue;
    walk(child, fn);
  }
};

export const findAll = (root, pred) => {
  const out = [];
  walk(root, (n) => {
    if (pred(n)) out.push(n);
  });
  return out;
};

export const byTag = (root, ...tags) => findAll(root, (n) => tags.includes(n.tag));

export const rawText = (node) => (node.children ?? []).map((c) => (c.tag ? rawText(c) : c.text)).join("");

// Texto por blocos, uma linha por bloco. Inclui texto oculto por CSS/hidden: o que importa é estar no HTML entregue.
export const textLines = (node, skip = () => false) => {
  let buf = "";
  const visit = (n) => {
    for (const c of n.children ?? []) {
      if (!c.tag) {
        buf += c.text.replace(/\s+/g, " ");
        continue;
      }
      if (NON_TEXT.has(c.tag) || skip(c)) continue;
      const block = BLOCK.has(c.tag);
      if (block) buf += "\n";
      visit(c);
      if (block) buf += "\n";
    }
  };
  visit(node);
  return buf.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
};

export const closest = (node, pred) => {
  for (let n = node; n; n = n.parent) if (pred(n)) return n;
  return null;
};
