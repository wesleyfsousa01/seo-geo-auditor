// Chrome/Edge já instalado na máquina, controlado pelo protocolo DevTools via WebSocket nativo do Node (>= 22).

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";

import { sleep } from "./util.mjs";

const CANDIDATES = {
  win32: ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].flatMap((v) =>
    process.env[v]
      ? ["Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe", "Chromium/Application/chrome.exe"].map((p) => join(process.env[v], p))
      : [],
  ),
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"],
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium", "/usr/bin/microsoft-edge", "/usr/bin/brave-browser"],
};

const NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "microsoft-edge-stable", "brave-browser", "brave"];
const inPath = () => (process.platform === "linux" ? (process.env.PATH ?? "").split(delimiter).filter(Boolean).flatMap((d) => NAMES.map((n) => join(d, n))) : []);
const inHome = () => (process.platform === "darwin" ? CANDIDATES.darwin.map((p) => join(homedir(), p)) : []);

export const findChrome = () => [process.env.CHROME_PATH, ...(CANDIDATES[process.platform] ?? []), ...inHome(), ...inPath()].find((p) => p && existsSync(p)) ?? null;

export const launchChrome = async (path = findChrome()) => {
  if (!path) throw new Error("Nenhum Chrome, Edge, Brave ou Chromium encontrado. Defina CHROME_PATH.");
  if (typeof WebSocket === "undefined") throw new Error("É preciso Node 22 ou superior.");
  const profile = mkdtempSync(join(tmpdir(), "seo-geo-"));
  const args = ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--mute-audio", "--hide-scrollbars", "--window-size=1366,900"];
  if (process.env.SEO_GEO_NO_SANDBOX === "1") args.push("--no-sandbox");
  const proc = spawn(path, [...args, "about:blank"], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  let exited = false;
  let stderr = "";
  proc.stderr.on("data", (d) => {
    if (stderr.length < 20000) stderr += d;
  });
  const killOnExit = () => proc.kill();
  process.once("exit", killOnExit);
  proc.on("exit", () => (exited = true));
  proc.on("error", () => (exited = true));

  const portFile = join(profile, "DevToolsActivePort");
  let endpoint = null;
  for (let i = 0; i < 150 && !endpoint && !exited; i++) {
    await sleep(100);
    // O snap do Chromium isola o /tmp: lá, só o stderr informa o endereço.
    endpoint = /DevTools listening on (ws:\/\/\S+)/.exec(stderr)?.[1] ?? null;
    if (endpoint || !existsSync(portFile)) continue;
    const [port, wsPath] = readFileSync(portFile, "utf8").trim().split("\n");
    if (port && wsPath) endpoint = `ws://127.0.0.1:${port}${wsPath}`;
  }
  const cleanup = async () => {
    process.off("exit", killOnExit);
    if (!exited) proc.kill();
    for (let i = 0; i < 10; i++) {
      await sleep(150);
      try {
        rmSync(profile, { recursive: true, force: true });
        return;
      } catch {
        // O navegador ainda segura arquivos do perfil temporário.
      }
    }
  };
  if (!endpoint) {
    await cleanup();
    const hint = /sandbox/i.test(stderr) || (process.platform === "linux" && process.getuid?.() === 0) ? " Em contêiner, CI ou como root, defina SEO_GEO_NO_SANDBOX=1." : "";
    throw new Error(`O navegador não iniciou no modo de depuração.${hint}`);
  }

  const ws = new WebSocket(endpoint);
  await new Promise((ok, fail) => {
    ws.addEventListener("open", ok, { once: true });
    ws.addEventListener("error", () => fail(new Error("Falha ao conectar ao navegador.")), { once: true });
  });
  let seq = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { ok, fail, timer } = pending.get(msg.id);
      pending.delete(msg.id);
      clearTimeout(timer);
      if (msg.error) fail(new Error(msg.error.message));
      else ok(msg.result);
    } else for (const l of listeners) l(msg);
  });
  const send = (method, params = {}, sessionId, timeout = 30000) =>
    new Promise((ok, fail) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        fail(new Error(`Tempo esgotado em ${method}`));
      }, timeout);
      pending.set(id, { ok, fail, timer });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const version = (await send("Browser.getVersion")).product;

  return {
    version,
    send,
    on: (l) => listeners.add(l),
    off: (l) => listeners.delete(l),
    close: async () => {
      try {
        await send("Browser.close", {}, undefined, 3000);
      } catch {
        // Já encerrado.
      }
      ws.close();
      await cleanup();
    },
  };
};

// Espera o texto parar de mudar, rola até o fim e abre só controles de divulgação (FAQ, abas). Nunca clica em link, formulário ou menu.
const PAGE_SCRIPT = `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const text = () => (document.body ? document.body.innerText : "");
  const settle = async (max) => { let last = -1, same = 0; for (let t = 0; t < max; t += 300) { await wait(300); const n = text().length; same = n === last ? same + 1 : 0; last = n; if (same >= 3) return; } };
  await settle(8000);
  for (let y = 0, i = 0; y < document.body.scrollHeight && i < 80; y += 700, i++) { window.scrollTo(0, y); await wait(60); }
  window.scrollTo(0, 0);
  await settle(5000);
  const rendered = text();
  const sel = 'details:not([open]) > summary, button[aria-expanded="false"], [role="button"][aria-expanded="false"], [role="tab"][aria-selected="false"]';
  const skip = (el) => el.closest('nav, header, form, [role="navigation"], [role="dialog"]') || el.hasAttribute('aria-haspopup') || el.closest('a[href]');
  const toggles = [...document.querySelectorAll(sel)].filter((el) => !skip(el)).slice(0, 60);
  let revealed = rendered, clicked = 0;
  for (const el of toggles) { try { el.click(); clicked++; await wait(250); revealed += "\\n" + text(); } catch {} }
  return JSON.stringify({ rendered, revealed, clicked });
})()`;

export const renderPage = async (chrome, url, userAgent) => {
  const { targetId } = await chrome.send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p, t) => chrome.send(m, p, sessionId, t);
  const onEvent = (msg) => {
    if (msg.sessionId === sessionId && msg.method === "Page.javascriptDialogOpening") s("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
  };
  chrome.on(onEvent);
  try {
    await s("Page.enable");
    await s("Runtime.enable");
    if (userAgent) await s("Network.setUserAgentOverride", { userAgent });
    const loaded = new Promise((ok) => {
      const l = (msg) => {
        if (msg.sessionId === sessionId && msg.method === "Page.loadEventFired") {
          chrome.off(l);
          ok();
        }
      };
      chrome.on(l);
      setTimeout(() => {
        chrome.off(l);
        ok();
      }, 25000).unref();
    });
    const nav = await s("Page.navigate", { url }, 40000);
    if (nav.errorText) throw new Error(nav.errorText);
    await loaded;
    const res = await s("Runtime.evaluate", { expression: PAGE_SCRIPT, awaitPromise: true, returnByValue: true }, 60000);
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description?.slice(0, 150) ?? "Erro ao avaliar a página");
    return JSON.parse(res.result.value);
  } finally {
    chrome.off(onEvent);
    await chrome.send("Target.closeTarget", { targetId }).catch(() => {});
  }
};

export const htmlToPdf = async (html) => {
  const chrome = await launchChrome();
  try {
    const { targetId } = await chrome.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await chrome.send("Target.attachToTarget", { targetId, flatten: true });
    await chrome.send("Page.enable", {}, sessionId);
    const { frameTree } = await chrome.send("Page.getFrameTree", {}, sessionId);
    await chrome.send("Page.setDocumentContent", { frameId: frameTree.frame.id, html }, sessionId);
    const { data } = await chrome.send(
      "Page.printToPDF",
      { printBackground: true, paperWidth: 8.27, paperHeight: 11.69, marginTop: 0.6, marginBottom: 0.7, marginLeft: 0.6, marginRight: 0.6, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#777"><span class="pageNumber"></span> / <span class="totalPages"></span></div>' },
      sessionId,
      60000,
    );
    return Buffer.from(data, "base64");
  } finally {
    await chrome.close();
  }
};
