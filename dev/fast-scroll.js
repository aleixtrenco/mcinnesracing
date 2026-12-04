// Flings the page down and up quickly on a phone with a 4× slower CPU and
// reports slow frames plus layout, style and paint work.
//   node dev/fast-scroll.js [url]
const { chromium, devices } = require("playwright");
(async () => {
  const url = process.argv[2] || "http://127.0.0.1:8123/";
  const b = await chromium.launch();
  const ctx = await b.newContext(devices["Pixel 7"]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const cdp = await ctx.newCDPSession(page);
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(1000);
  await cdp.send("Performance.enable");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const f = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  const metric = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const m0 = await metric();
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let round = 0; round < 2; round++) {
    for (let y = 0; y < total; y += 700) { await page.mouse.wheel(0, 700); await page.waitForTimeout(8); }
    for (let y = total; y > 0; y -= 700) { await page.mouse.wheel(0, -700); await page.waitForTimeout(8); }
  }
  await page.waitForTimeout(600);
  const m1 = await metric();
  const frames = await page.evaluate(() => window.__frames);
  const d = (k) => +(m1[k] - m0[k]).toFixed(3);
  const sorted = [...frames].sort((a, b) => a - b);
  console.log(JSON.stringify({
    frames: frames.length,
    over50ms: frames.filter((f) => f > 50).length,
    over100ms: frames.filter((f) => f > 100).length,
    worst: Math.round(sorted[sorted.length - 1]),
    p95: Math.round(sorted[Math.floor(sorted.length * 0.95)]),
    layouts: d("LayoutCount"), layoutSec: d("LayoutDuration"),
    styles: d("RecalcStyleCount"), styleSec: d("RecalcStyleDuration"),
    scriptSec: d("ScriptDuration"), taskSec: d("TaskDuration"),
    errors,
  }));
  await b.close();
})();
