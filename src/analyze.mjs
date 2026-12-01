// Extrai fatos de uma página a partir do HTML entregue. Função pura: mesma entrada, mesma saída.

import { byTag, closest, findAll, parseHtml, rawText, textLines, walk } from "./html.mjs";
import { countWords, normText, normUrl, squash } from "./util.mjs";

const STOPWORDS = {
  pt: ["de", "que", "não", "uma", "para", "com", "os", "dos", "como", "mais", "você", "são", "ao", "das", "seu", "sua", "também", "em", "é"],
  en: ["the", "and", "of", "to", "is", "that", "for", "with", "you", "are", "this", "your", "from", "have", "it", "on", "be"],
  es: ["de", "que", "los", "las", "una", "para", "con", "del", "por", "más", "como", "es", "el", "su", "también", "y", "en"],
  fr: ["le", "les", "des", "et", "une", "pour", "dans", "est", "que", "avec", "sur", "vous", "pas", "du", "nous"],
  de: ["der", "die", "und", "das", "ist", "nicht", "mit", "für", "ein", "eine", "von", "auf", "sie", "den", "zu"],
  nl: ["de", "het", "een", "van", "en", "is", "dat", "niet", "met", "voor", "zijn", "op", "ook", "naar", "bij", "wij"],
  it: ["di", "che", "il", "la", "per", "una", "con", "non", "del", "sono", "della", "gli", "più", "come", "è"],
};

// Idioma por palavras funcionais. Só responde com texto suficiente e vantagem clara.
export const detectLanguage = (text) => {
  const words = normText(text).match(/\p{L}+/gu) ?? [];
  if (words.length < 120) return null;
  const freq = new Map();
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
  const scores = Object.entries(STOPWORDS)
    .map(([lang, list]) => [lang, list.reduce((s, w) => s + (freq.get(w) ?? 0), 0) / words.length])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const [first, second] = scores;
  return first[1] >= 0.08 && first[1] >= second[1] * 1.2 ? first[0] : null;
};

export const DETECTABLE_LANGS = Object.keys(STOPWORDS);

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
export const ldTypes = (n) => asArray(n?.["@type"]).map(String);

export const collectLdNodes = (data) => {
  const out = [];
  const visit = (v) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === "object") {
      if (v["@type"]) out.push(v);
      for (const [k, c] of Object.entries(v)) if (k !== "@context") visit(c);
    }
  };
  visit(data);
  return out;
};

const REQUIRED = {
  Organization: ["name", "url"],
  LocalBusiness: ["name", "address"],
  WebSite: ["name", "url"],
  Person: ["name"],
  Product: ["name"],
  Service: ["name", "provider"],
  Article: ["headline", "datePublished", "author"],
  NewsArticle: ["headline", "datePublished", "author"],
  BlogPosting: ["headline", "datePublished", "author"],
  BreadcrumbList: ["itemListElement"],
  FAQPage: ["mainEntity"],
  Event: ["name", "startDate", "location"],
  Recipe: ["name", "image"],
  VideoObject: ["name", "thumbnailUrl", "uploadDate"],
  JobPosting: ["title", "description", "datePosted", "hiringOrganization"],
  SoftwareApplication: ["name"],
  Course: ["name", "description", "provider"],
};
const URL_FIELDS = ["url", "image", "logo", "sameAs", "mainEntityOfPage"];
const empty = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);
const isHttp = (v) => /^https?:\/\/[^\s/]+\.?[^\s]*$/i.test(v) || /^\/[^/]/.test(v);

export const validateLdNode = (node) => {
  const errors = [];
  if (Object.keys(node).every((k) => k === "@type" || k === "@id") && !node["@id"]) errors.push(`${ldTypes(node).join("/")} sem nenhuma propriedade`);
  for (const t of ldTypes(node)) {
    const isRef = Object.keys(node).every((k) => k === "@type" || k === "@id") && node["@id"];
    if (!isRef) for (const f of REQUIRED[t] ?? []) if (empty(node[f])) errors.push(`${t}.${f} ausente`);
    if (t === "BreadcrumbList") {
      asArray(node.itemListElement).forEach((it, i) => {
        if (it?.position == null) errors.push(`BreadcrumbList[${i}].position ausente`);
        if (!it?.name && !it?.item?.name) errors.push(`BreadcrumbList[${i}].name ausente`);
      });
    }
    if (t === "FAQPage") {
      asArray(node.mainEntity).forEach((q, i) => {
        if (!q?.name) errors.push(`FAQPage[${i}].name ausente`);
        if (!asArray(q?.acceptedAnswer)[0]?.text) errors.push(`FAQPage[${i}].acceptedAnswer.text ausente`);
      });
    }
  }
  for (const f of URL_FIELDS) {
    for (const v of asArray(node[f])) if (typeof v === "string" && v && !isHttp(v)) errors.push(`${ldTypes(node)[0]}.${f} não é URL: ${v.slice(0, 40)}`);
  }
  for (const f of ["datePublished", "dateModified", "startDate", "uploadDate", "datePosted"]) {
    if (typeof node[f] === "string" && Number.isNaN(Date.parse(node[f]))) errors.push(`${ldTypes(node)[0]}.${f} com data inválida`);
  }
  return errors;
};

const GENERIC_LD = new Set(["Organization", "WebSite", "PostalAddress", "ContactPoint", "ImageObject", "SearchAction", "EntryPoint", "WebPage", "Country", "Person"]);
export const isSpecificType = (t) => !GENERIC_LD.has(t);
export const ARTICLE_TYPES = ["Article", "NewsArticle", "BlogPosting", "TechArticle", "Report", "ScholarlyArticle"];

const GENERIC_ANCHOR = /^(clique aqui|aqui|saiba mais|leia mais|ver mais|veja mais|click here|here|read more|learn more|more|see more|ver más|leer más|aquí|en savoir plus|cliquez ici|ici|mehr erfahren|hier klicken|hier|weiterlesen|scopri di più|clicca qui|lees meer|link)$/i;

// Subtipos do schema.org que também declaram a entidade dona do site: cada nicho usa o seu.
const ENTITY_TYPES = new Set("Organization|Person|Corporation|NGO|Airline|Consortium|Cooperative|LibrarySystem|Project|WorkersUnion|Brand|Restaurant|Bakery|Brewery|Winery|CafeOrCoffeeShop|BarOrPub|Distillery|Hotel|Hostel|Motel|Resort|BedAndBreakfast|Campground|Dentist|Physician|Hospital|Pharmacy|Optician|VeterinaryCare|MedicalClinic|DiagnosticLab|Attorney|Notary|LegalService|ProfessionalService|FinancialService|AccountingService|InsuranceAgency|RealEstateAgent|TravelAgency|EmploymentAgency|School|Preschool|ElementarySchool|MiddleSchool|HighSchool|CollegeOrUniversity|Museum|Library|Church|Mosque|Synagogue|BuddhistTemple|HinduTemple|PlaceOfWorship|ChildCare|Locksmith|Electrician|Plumber|HousePainter|RoofingContractor|MovingCompany|GeneralContractor|AutoRepair|AutoDealer|AutoRental|GasStation|HealthClub|ExerciseGym|GolfCourse|SportsClub|StadiumOrArena|BeautySalon|DaySpa|HairSalon|NailSalon|TattooParlor|BankOrCreditUnion|RecyclingCenter|SelfStorage|ShoppingCenter|AnimalShelter|ArtGallery|NightClub|MovieTheater|ComedyClub|AmusementPark|Casino|RadioStation|TelevisionStation|PoliceStation|FireStation|MusicGroup|DanceGroup|TheaterGroup|SportsTeam".split("|"));
export const isEntityType = (t) => ENTITY_TYPES.has(t) || /(Organization|Business|Store)$/.test(t);
const NON_PAGE = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|mp4|webm|mp3|zip|rar|gz|docx?|xlsx?|pptx?|css|js|mjs|json|xml|txt|rss|woff2?)$/i;
const PLACEHOLDER = /lorem ipsum|dolor sit amet/i;
const FACT = /\d+(?:[.,]\d+)?\s?%|(?:R\$|US\$|\$|€|£)\s?\d|\b(?:19|20)\d{2}\b|\b\d{1,3}(?:[.,]\d{3})+\b|\b\d+(?:[.,]\d+)?\s?(?:mil|milhões|million|thousand|kg|km|horas|hours|dias|days|anos|years|pessoas|people|clientes|customers|usuários|users)\b/gi;
const QUESTION_START = /^(o que|como|por que|porque|quando|quanto|quantos|qual|quais|onde|quem|what|how|why|when|which|where|who|can|does|is|qué|cómo|por qué|cuándo|cuál)\b/i;

const content = (n) => (n?.attrs.content ?? "").trim();
const robotsFlags = (s) => String(s ?? "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);

export const directives = (values) => {
  const flags = values.flatMap(robotsFlags);
  return {
    noindex: flags.some((f) => f === "noindex" || f === "none"),
    nofollow: flags.some((f) => f === "nofollow" || f === "none"),
    nosnippet: flags.includes("nosnippet") || flags.some((f) => /^max-snippet:\s*0$/.test(f)),
  };
};

// X-Robots-Tag pode mirar um robô ("otherbot: noindex"): só valem as diretivas gerais e as do Googlebot.
const xRobotsFor = (value) => {
  let applies = true;
  const out = [];
  for (const part of String(value ?? "").split(",")) {
    const m = /^\s*([a-z-]+)\s*:\s*(.*)$/i.exec(part);
    const isDirective = m && /^(max-snippet|max-image-preview|max-video-preview|unavailable_after)$/i.test(m[1]);
    if (m && !isDirective) {
      applies = /^googlebot$/i.test(m[1]);
      if (applies) out.push(m[2]);
    } else if (applies) out.push(part);
  }
  return out;
};

export const analyzePage = (html, url, headers = {}) => {
  const root = parseHtml(html);
  const all = findAll(root, () => true);
  const tag = (t) => all.filter((n) => n.tag === t);
  const metas = tag("meta");
  const metaNamed = (name) => metas.filter((m) => (m.attrs.name ?? "").toLowerCase() === name);
  const metaProp = (prop) => metas.filter((m) => [m.attrs.property, m.attrs.name].some((v) => (v ?? "").toLowerCase() === prop));
  const firstProp = (p) => content(metaProp(p).find((m) => content(m)));

  const titles = tag("title").filter((n) => !closest(n, (x) => x.tag === "svg"));
  const descriptions = metaNamed("description");
  const canonicals = tag("link").filter((l) => /(^|\s)canonical(\s|$)/i.test(l.attrs.rel ?? ""));
  const htmlNode = tag("html")[0];
  const body = tag("body")[0] ?? root;
  const mains = all.filter((n) => n.tag === "main" || n.attrs.role === "main");
  const scope = mains[0] ?? body;
  const chrome = (n) => ["nav", "header", "footer", "aside"].includes(n.tag) && scope !== n;

  const lines = textLines(body);
  const mainLines = textLines(scope, chrome);
  const mainText = mainLines.join(" ");

  const headings = all
    .filter((n) => /^h[1-6]$/.test(n.tag))
    .map((n) => ({ level: Number(n.tag[1]), text: rawText(n).replace(/\s+/g, " ").trim() || byTag(n, "img").map((i) => i.attrs.alt ?? "").join(" ").trim() }));
  let headingSkips = 0;
  headings.reduce((prev, h) => {
    if (prev && h.level > prev + 1) headingSkips++;
    return h.level;
  }, 0);

  // Ordem de leitura do conteúdo principal, para avaliar se o título é respondido logo abaixo.
  const flow = [];
  walk(scope, (n) => {
    if (chrome(n)) return false;
    if (/^h[1-6]$/.test(n.tag) || ["p", "ul", "ol", "table", "dl"].includes(n.tag)) {
      flow.push({ tag: n.tag, words: countWords(rawText(n)), text: rawText(n).replace(/\s+/g, " ").trim() });
      return false;
    }
    return undefined;
  });
  let answered = 0;
  let sections = 0;
  flow.forEach((f, i) => {
    if (!/^h[23]$/.test(f.tag)) return;
    sections++;
    const next = flow[i + 1];
    if (next?.tag === "p" && next.words >= 12 && next.words <= 90) answered++;
  });
  const paragraphs = flow.filter((f) => f.tag === "p" && f.words >= 5);

  const ldBlocks = tag("script")
    .filter((s) => /application\/ld\+json/i.test(s.attrs.type ?? ""))
    .map((s) => {
      try {
        const data = JSON.parse(rawText(s));
        const nodes = collectLdNodes(data);
        const ctx = asArray(data).some((d) => /schema\.org/i.test(JSON.stringify(d?.["@context"] ?? "")));
        return { ok: true, context: ctx, nodes };
      } catch {
        return { ok: false, context: false, nodes: [] };
      }
    });
  const ldNodes = ldBlocks.flatMap((b) => b.nodes);
  const rawNorm = squash(lines.join(" "));
  const faqAnswers = ldNodes
    .filter((n) => ldTypes(n).includes("FAQPage"))
    .flatMap((n) => asArray(n.mainEntity).flatMap((q) => asArray(q?.acceptedAnswer).map((a) => a?.text).filter(Boolean)));
  const faqMissing = faqAnswers.filter((a) => !rawNorm.includes(squash(textLines(parseHtml(String(a))).join(" "))));

  const base = tag("base")[0]?.attrs.href;
  const baseUrl = (() => {
    try {
      return base ? new URL(base, url).toString() : url;
    } catch {
      return url;
    }
  })();
  const resolve = (h) => {
    try {
      return new URL(h, baseUrl);
    } catch {
      return null;
    }
  };
  const host = new URL(url).host;
  const links = tag("a")
    .filter((a) => a.attrs.href != null && !/^(mailto|tel|javascript|data|whatsapp|sms):/i.test(a.attrs.href.trim()))
    .map((a) => {
      const u = resolve(a.attrs.href.trim());
      if (!u || !/^https?:$/.test(u.protocol)) return null;
      const text = (rawText(a).replace(/\s+/g, " ").trim() || a.attrs["aria-label"] || byTag(a, "img").map((i) => i.attrs.alt ?? "").join(" ")).trim();
      return { url: normUrl(u.toString()), internal: u.host === host, isPage: !NON_PAGE.test(u.pathname), hasQuery: !!u.search, text, generic: GENERIC_ANCHOR.test(text), nofollow: /nofollow/i.test(a.attrs.rel ?? ""), inMain: !!closest(a, (x) => x === scope) && !closest(a, chrome) };
    })
    .filter(Boolean);

  const imgs = tag("img");
  const og = {};
  for (const m of metas) {
    const p = (m.attrs.property ?? m.attrs.name ?? "").toLowerCase();
    if (/^(og|twitter|article):/.test(p) && !(p in og)) og[p] = content(m);
  }
  const abs = (v) => (v ? resolve(v)?.toString() ?? null : null);

  const metaRobots = metaNamed("robots").map(content);
  const googleRobots = metaNamed("googlebot").map(content);
  const xGeneral = xRobotsFor(headers["x-robots-tag"]);
  const robots = directives([...metaRobots, ...googleRobots, ...xGeneral]);
  robots.allBlockedSnippet = scope.attrs["data-nosnippet"] != null || body.attrs["data-nosnippet"] != null;

  const ogType = (og["og:type"] ?? "").toLowerCase();
  const ldArticle = ldNodes.find((n) => ldTypes(n).some((t) => ARTICLE_TYPES.includes(t)));
  const words = countWords(mainText);
  const isArticle = ogType === "article" || !!ldArticle;
  const timeNodes = tag("time").filter((t) => t.attrs.datetime);
  const bylineNode = all.find((n) => n.attrs.rel === "author" || n.attrs.itemprop === "author" || /(^|[\s_-])(author|autor|byline)([\s_-]|$)/i.test(n.attrs.class ?? ""));

  return {
    title: titles.length ? rawText(titles[0]).replace(/\s+/g, " ").trim() : "",
    titleCount: titles.length,
    description: descriptions.length ? content(descriptions[0]) : "",
    descriptionCount: descriptions.length,
    canonicals: canonicals.map((c) => ({ href: c.attrs.href ?? "", abs: abs(c.attrs.href), inHead: c.inHead })),
    metaInHead: titles.slice(0, 1).every((n) => n.inHead) && descriptions.slice(0, 1).every((n) => n.inHead) && canonicals.every((n) => n.inHead) && metaNamed("robots").every((n) => n.inHead),
    lang: htmlNode?.attrs.lang?.trim() ?? "",
    detectedLang: detectLanguage(mainText),
    viewport: content(metaNamed("viewport")[0]),
    charset: metas.some((m) => m.attrs.charset) || /charset=/i.test(headers["content-type"] ?? "") || metas.some((m) => /content-type/i.test(m.attrs["http-equiv"] ?? "")),
    refresh: metas.some((m) => /^refresh$/i.test(m.attrs["http-equiv"] ?? "")),
    robots,
    hreflangs: tag("link").filter((l) => l.attrs.hreflang && /alternate/i.test(l.attrs.rel ?? "")).map((l) => ({ lang: l.attrs.hreflang, url: abs(l.attrs.href) })),
    og,
    ogImage: abs(og["og:image"]),
    ogUrl: abs(og["og:url"]),
    headings,
    headingSkips,
    mainCount: mains.length,
    imgCount: imgs.length,
    imgsNoAlt: imgs.filter((i) => i.attrs.alt === undefined && i.attrs.role !== "presentation" && i.attrs["aria-hidden"] !== "true").length,
    ld: { blocks: ldBlocks.length, invalid: ldBlocks.filter((b) => !b.ok).length, noContext: ldBlocks.filter((b) => b.ok && (!b.context || b.nodes.length === 0)).length, types: [...new Set(ldNodes.flatMap(ldTypes))].sort(), errors: ldNodes.flatMap(validateLdNode) },
    ldOrg: ldNodes.filter((n) => ldTypes(n).some(isEntityType)).map((n) => ({ type: ldTypes(n)[0], name: n.name ?? null, sameAs: asArray(n.sameAs).length, logo: !empty(n.logo), url: n.url ?? null })),
    faq: { answers: faqAnswers.length, missing: faqMissing.length },
    isArticle,
    hasAuthor: !!firstProp("article:author") || !!content(metaNamed("author")[0]) || !empty(ldArticle?.author) || !!bylineNode,
    hasPublished: !!og["article:published_time"] || !empty(ldArticle?.datePublished) || timeNodes.length > 0,
    hasModified: !!og["article:modified_time"] || !empty(ldArticle?.dateModified),
    links,
    words,
    textLines: lines,
    mainText,
    sections,
    answered,
    questionHeadings: headings.filter((h) => h.level >= 2 && (/\?\s*$/.test(h.text) || QUESTION_START.test(h.text))).length,
    facts: (mainText.match(FACT) ?? []).length,
    lists: byTag(scope, "ul", "ol", "table", "dl").filter((n) => !closest(n, chrome)).length,
    longParagraphs: paragraphs.filter((p) => p.words > 120).length,
    paragraphs: paragraphs.length,
    placeholder: PLACEHOLDER.test(lines.join(" ")),
    mixedContent: /^https:/.test(url) ? all.filter((n) => ["img", "script", "iframe", "source", "video", "audio"].includes(n.tag) && /^http:\/\//i.test(n.attrs.src ?? "")).length + tag("link").filter((l) => /stylesheet/i.test(l.attrs.rel ?? "") && /^http:\/\//i.test(l.attrs.href ?? "")).length : 0,
    htmlBytes: Buffer.byteLength(html),
  };
};

// Trechos vistos no navegador que não existem no HTML entregue. Por trecho único: carrosséis duplicam texto.
// Compara sem espaço e pontuação: o navegador junta elementos em linha de modo diferente do HTML.
export const ssrCoverage = (rawLines, renderedText) => {
  const raw = squash(rawLines.join(" "));
  const lines = [...new Set(String(renderedText).split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => squash(l).length >= 3))];
  const total = lines.reduce((n, l) => n + countWords(l), 0);
  const missing = lines.filter((l) => !raw.includes(squash(l)));
  const missingWords = missing.reduce((n, l) => n + countWords(l), 0);
  return { coverage: total ? Math.round((1 - missingWords / total) * 1000) / 1000 : 1, samples: missing.slice(0, 5) };
};

export const hiddenByInteraction = (rawLines, renderedText, revealedText) => {
  const raw = squash(rawLines.join(" "));
  const before = squash(renderedText);
  const lines = [...new Set(String(revealedText).split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length >= 25))].filter((l) => !before.includes(squash(l)));
  const missing = lines.filter((l) => !raw.includes(squash(l)));
  return { revealed: lines.length, missing: missing.length, samples: missing.slice(0, 3) };
};
