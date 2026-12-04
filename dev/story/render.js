// Renders the Instagram story: dev/story/story.html over source/video/story-clip-2026-12.mp4.
//   node dev/story/render.js                -> dev/story/out/alex-mcinnes-story.mp4
//   node dev/story/render.js --stills 3,8   -> PNG stills of the finished frames at those seconds
// Needs ffmpeg and the preinstalled Playwright Chromium.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "../..");
const CLIP = path.join(ROOT, "source/video/story-clip-2026-12.mp4");
const OUT = path.join(__dirname, "out");
const FPS = 30;
const DURATION = 19.5;
const args = process.argv.slice(2);
const stillsArg = args.includes("--stills") ? args[args.indexOf("--stills") + 1] : null;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const frames = path.join(OUT, "frames");
  fs.rmSync(frames, { recursive: true, force: true });
  fs.mkdirSync(frames);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.goto("file://" + path.join(__dirname, "story.html"));
  // CSS masks can't load file:// URLs, so the two marks go in as data URIs.
  const svg = (f) => "data:image/svg+xml;base64," + fs.readFileSync(path.join(ROOT, "alex-mcinnes-site/assets/img", f)).toString("base64");
  await page.addStyleTag({ content: `.n21 { --src: url("${svg("number-21.svg")}") !important; } .logo { --src: url("${svg("mcinnes-racing.svg")}") !important; }` });
  await page.evaluate(() => document.fonts.ready);
  const times = stillsArg ? stillsArg.split(",").map(Number) : Array.from({ length: Math.round(DURATION * FPS) }, (_, i) => i / FPS);
  for (const [i, t] of times.entries()) {
    await page.evaluate((t) => window.seek(t), t);
    await page.screenshot({ path: path.join(frames, `f${String(i).padStart(4, "0")}.png`), omitBackground: true });
  }
  await browser.close();

  // The clip: 464×832 scaled to fill 1080×1920, lightly sharpened, 30 fps,
  // and its last frame held under the end card.
  const base = `[0:v]scale=1080:-2:flags=lanczos,crop=1080:1920,unsharp=5:5:0.6:5:5:0,fps=${FPS},tpad=stop_mode=clone:stop_duration=8,setpts=PTS-STARTPTS[bg]`;
  if (stillsArg) {
    times.forEach((t, i) => {
      execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.min(t, 13)), "-i", CLIP, "-i", path.join(frames, `f${String(i).padStart(4, "0")}.png`),
        "-filter_complex", `[0:v]scale=1080:-2:flags=lanczos,crop=1080:1920,unsharp=5:5:0.6:5:5:0[bg];[bg][1:v]overlay=0:0`, "-frames:v", "1", path.join(OUT, `still-${t}.png`)]);
    });
    console.log("stills in", OUT);
    return;
  }
  const dest = path.join(OUT, "alex-mcinnes-story.mp4");
  // Background first (clip held under the end card), then the overlay on top.
  const bg = path.join(OUT, "bg.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", CLIP, "-filter_complex", base, "-map", "[bg]", "-an",
    "-c:v", "libx264", "-crf", "10", "-preset", "fast", "-t", String(DURATION), bg], { stdio: "inherit" });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", bg, "-framerate", String(FPS), "-i", path.join(frames, "f%04d.png"),
    "-filter_complex", "[0:v][1:v]overlay=0:0,format=yuv420p[v]",
    "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-profile:v", "high", "-r", String(FPS),
    "-movflags", "+faststart", "-t", String(DURATION), dest], { stdio: "inherit" });
  fs.rmSync(bg);
  fs.rmSync(frames, { recursive: true, force: true });
  console.log("wrote", dest);
})();
