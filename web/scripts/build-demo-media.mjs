/**
 * Builds the demo 3D models + 360° spin frames from free CC0 scans on Poly Haven.
 *
 *   node scripts/build-demo-media.mjs            (all items)
 *   node scripts/build-demo-media.mjs croissant  (one item)
 *
 * For each item:
 *   1. downloads the 1k glTF from Poly Haven (CC0 — free for any use, no attribution required)
 *   2. packs it into one .glb  -> public/media/models/<slug>.glb
 *   3. renders N turntable frames in headless Chrome -> public/media/spin/<slug>/NN.webp
 *   4. renders a cover image -> public/media/covers/<slug>.webp
 *
 * Requires Google Chrome or Microsoft Edge installed (set CHROME_PATH to override).
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import os from "node:os";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import gltfPipeline from "gltf-pipeline";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUB = path.join(ROOT, "public", "media");
const FRAMES = 36;
const SIZE = 720;

// slug -> Poly Haven asset id, camera pitch (deg from top)
export const DEMO_ASSETS = {
  "strawberry-chocolate-cake": { ph: "strawberry_chocolate_cake", pitch: 62 },
  "carrot-cake": { ph: "carrot_cake", pitch: 62 },
  "butter-croissant": { ph: "croissant", pitch: 58 },
  "anaar-juice": { ph: "food_pomegranate_01", pitch: 65 },
  "avocado-smoothie": { ph: "food_avocado_01", pitch: 65 },
  "fresh-lime-soda": { ph: "food_lime_01", pitch: 65 },
  "banana-shake": { ph: "bananas", pitch: 60 },
  "lychee-cooler": { ph: "food_lychee_01", pitch: 65 },
};

const CHROME =
  process.env.CHROME_PATH ??
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
  ].find((p) => fs.existsSync(p));

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

async function buildGlb(slug, phId) {
  const out = path.join(PUB, "models", `${slug}.glb`);
  if (fs.existsSync(out)) return out;
  const files = await (await fetch(`https://api.polyhaven.com/files/${phId}`)).json();
  const entry = files.gltf["1k"].gltf;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `ph-${phId}-`));
  const gltfPath = path.join(tmp, "model.gltf");
  await download(entry.url, gltfPath);
  for (const [rel, inc] of Object.entries(entry.include)) await download(inc.url, path.join(tmp, rel));

  const gltf = JSON.parse(fs.readFileSync(gltfPath, "utf8"));
  const { glb } = await gltfPipeline.gltfToGlb(gltf, { resourceDirectory: tmp });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, glb);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`  glb  ${(glb.length / 1e6).toFixed(1)} MB`);
  return out;
}

function startServer() {
  const mvJs = path.join(ROOT, "node_modules", "@google", "model-viewer", "dist", "model-viewer.min.js");
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url === "/mv.js") {
      res.writeHead(200, { "Content-Type": "text/javascript" });
      return fs.createReadStream(mvJs).pipe(res);
    }
    if (url.startsWith("/models/")) {
      const f = path.join(PUB, url);
      if (!f.startsWith(PUB) || !fs.existsSync(f)) return res.writeHead(404).end();
      res.writeHead(200, { "Content-Type": "model/gltf-binary" });
      return fs.createReadStream(f).pipe(res);
    }
    const params = new URLSearchParams(req.url.split("?")[1]);
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(`<!doctype html><html><head><style>html,body{margin:0;background:transparent}
      model-viewer{width:${SIZE}px;height:${SIZE}px;--poster-color:transparent;background:transparent}
      model-viewer::part(default-progress-bar){display:none}</style>
      <script type="module" src="/mv.js"></script></head><body>
      <model-viewer id="mv" src="/models/${params.get("slug")}.glb" environment-image="neutral" exposure="1.05"
        shadow-intensity="1.1" shadow-softness="0.9" interaction-prompt="none" disable-zoom
        camera-orbit="0deg ${params.get("pitch")}deg auto" field-of-view="26deg"></model-viewer></body></html>`);
  });
  return new Promise((resolve) => server.listen(0, () => resolve(server)));
}

async function renderFrames(browser, port, slug, pitch) {
  const dir = path.join(PUB, "spin", slug);
  if (fs.existsSync(path.join(dir, `${String(FRAMES).padStart(2, "0")}.webp`))) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(PUB, "covers"), { recursive: true });

  const page = await browser.newPage();
  await page.setViewport({ width: SIZE, height: SIZE, deviceScaleFactor: 1 });
  await page.goto(`http://localhost:${port}/?slug=${slug}&pitch=${pitch}`);
  await page.waitForFunction(() => document.querySelector("#mv")?.loaded === true, { timeout: 120000 });
  const el = await page.$("#mv");

  for (let i = 0; i < FRAMES; i++) {
    const theta = (360 / FRAMES) * i;
    await page.evaluate(
      (t, p) =>
        new Promise((r) => {
          const mv = document.querySelector("#mv");
          mv.cameraOrbit = `${t}deg ${p}deg auto`;
          mv.jumpCameraToGoal();
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)));
        }),
      theta,
      pitch,
    );
    const file = path.join(dir, `${String(i + 1).padStart(2, "0")}.webp`);
    await el.screenshot({ path: file, type: "webp", quality: 82, omitBackground: true });
    if (i === 3) fs.copyFileSync(file, path.join(PUB, "covers", `${slug}.webp`));
  }
  await page.close();
  console.log(`  ${FRAMES} spin frames`);
}

async function main() {
  if (!CHROME) throw new Error("Chrome/Edge not found. Set CHROME_PATH.");
  const only = process.argv[2];
  const entries = Object.entries(DEMO_ASSETS).filter(([slug]) => !only || slug === only);

  for (const [slug, { ph }] of entries) {
    console.log(`• ${slug} (polyhaven:${ph})`);
    await buildGlb(slug, ph);
  }

  const server = await startServer();
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  try {
    for (const [slug, { pitch }] of entries) {
      console.log(`• render ${slug}`);
      await renderFrames(browser, server.address().port, slug, pitch);
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log("done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
