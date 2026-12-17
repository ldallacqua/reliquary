// The splash: asks the app to start, and shows each step it reports. The app looks for an update
// and installs one (the installer then opens the new version), or makes the main window, which
// closes this one once its first screen is drawn. See docs/desktop.md, "Starting".
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/inter";
import "./splash.css";
import { getVersion } from "@tauri-apps/api/app";
import { Channel, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

type Step =
  | { step: "checking" }
  | { step: "downloading"; done: number; total: number | null }
  | { step: "installing" }
  | { step: "opening" };

const WORDS = {
  en: {
    checking: "Checking for updates",
    downloading: "Downloading update",
    installing: "Installing update",
    opening: "Opening Reliquary",
    failed: "Reliquary couldn't open",
    again: "Try again",
    close: "Close",
  },
  "pt-BR": {
    checking: "Procurando atualizações",
    downloading: "Baixando atualização",
    installing: "Instalando atualização",
    opening: "Abrindo o Reliquary",
    failed: "Não deu para abrir o Reliquary",
    again: "Tentar de novo",
    close: "Fechar",
  },
} as const;

const $ = (id: string) => document.getElementById(id)!;
const status = $("status");
const bar = $("bar");
const fill = $("fill");
const failed = $("failed");
const again = $("again") as HTMLButtonElement;

/** The player's language as the app saved it, else Windows'. */
async function language(): Promise<keyof typeof WORDS> {
  const saved = (await invoke<{ language?: string } | null>("userdata_load").catch(() => null))?.language;
  if (saved === "en" || saved === "pt-BR") return saved;
  return navigator.language.toLowerCase().startsWith("pt") ? "pt-BR" : "en";
}

let words: (typeof WORDS)[keyof typeof WORDS] = WORDS.en;

function show(step: Step) {
  if (step.step === "downloading" && step.total) {
    const share = Math.min(100, Math.round((step.done / step.total) * 100));
    status.textContent = `${words.downloading} · ${share}%`;
    bar.removeAttribute("data-waiting");
    fill.style.width = `${share}%`;
    return;
  }
  status.textContent = words[step.step] ?? words.opening;
  bar.setAttribute("data-waiting", "");
  fill.style.width = "";
}

async function start() {
  again.disabled = true;
  failed.hidden = true;
  bar.hidden = false;
  show({ step: "opening" });
  const steps = new Channel<Step>();
  steps.onmessage = show;
  try {
    // Answers once the main window is made; it closes this one when its first screen is drawn.
    await invoke("start", { onStep: steps });
  } catch (error) {
    console.error(error);
    status.textContent = words.failed;
    bar.hidden = true;
    failed.hidden = false;
    again.disabled = false;
    again.focus();
  }
}

/**
 * Outside Tauri (`pnpm dev`, http://localhost:1430/splash.html) the splash shows one state for
 * review: `?step=checking|downloading|installing|opening|failed`, `?lang=en|pt-BR`.
 */
function preview(): boolean {
  if ("__TAURI_INTERNALS__" in window) return false;
  const q = new URLSearchParams(location.search);
  const lang = q.get("lang") === "pt-BR" ? "pt-BR" : "en";
  words = WORDS[lang];
  document.documentElement.lang = lang;
  again.textContent = words.again;
  $("close").textContent = words.close;
  $("version").textContent = `v${__APP_VERSION__}`;
  const step = q.get("step") ?? "opening";
  if (step === "failed") {
    status.textContent = words.failed;
    bar.hidden = true;
    failed.hidden = false;
  } else if (step === "downloading") {
    show({ step: "downloading", done: 62, total: 100 });
  } else {
    show({ step: step as "checking" | "installing" | "opening" });
  }
  return true;
}

/** Shows this window once its first frame is drawn (it is made hidden; see splash_ready). */
async function reveal() {
  await document.fonts.ready.catch(() => undefined);
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  await invoke("splash_ready").catch(() => undefined);
}

async function main() {
  if (preview()) return;
  const lang = await language();
  words = WORDS[lang];
  document.documentElement.lang = lang;
  again.textContent = words.again;
  $("close").textContent = words.close;
  $("close").addEventListener("click", () => void getCurrentWindow().close());
  again.addEventListener("click", () => void start());
  getVersion()
    .then((v) => ($("version").textContent = `v${v}`))
    .catch(() => {});
  void reveal();
  await start();
}

void main();
