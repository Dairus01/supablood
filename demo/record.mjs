// Records the todo demo in two browser tabs side by side, for the README and the launch video.
//   SUPABLOOD_ANON_KEY=... node demo/record.mjs   (Supablood on :54321, the demo page on :8080)
import { chromium } from "playwright";

const key = process.env.SUPABLOOD_ANON_KEY;
const size = { width: 560, height: 640 };
const browser = await chromium.launch();
const open = async () => {
  const ctx = await browser.newContext({ viewport: size, recordVideo: { dir: "demo/out", size } });
  await ctx.addInitScript((k) => {
    localStorage.setItem("supablood-demo", JSON.stringify({ url: "http://localhost:54321", key: k }));
  }, key);
  const page = await ctx.newPage();
  await page.goto("http://127.0.0.1:8080/index.html");
  return { ctx, page };
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const type = async (page, sel, text) => { await page.click(sel); await page.keyboard.type(text, { delay: 30 }); };

const a = await open();
const b = await open();
const email = `demo${Date.now()}@example.com`;
for (const [i, t] of [a, b].entries()) {
  await t.page.fill("#email", email);
  await t.page.fill("#password", "a-long-demo-password");
  await t.page.click(i === 0 ? "#signup" : "#signin");
  await t.page.waitForSelector("#app:not([hidden])");
}
await a.page.waitForSelector("#dot.on");
await b.page.waitForSelector("#dot.on");
await pause(600);
for (const [t, text] of [[a, "Write the README"], [b, "Record the demo"], [a, "Ship Supablood"]]) {
  await type(t.page, "#title", text);
  await t.page.keyboard.press("Enter");
  await a.page.waitForSelector(`li:has-text("${text}")`);
  await b.page.waitForSelector(`li:has-text("${text}")`);
  await pause(900);
}
await b.page.click('li:has-text("Write the README") button');
await a.page.waitForSelector('li:has-text("Write the README")', { state: "detached" });
await pause(1500);
const va = a.page.video(), vb = b.page.video();
for (const t of [a, b]) await t.ctx.close();
await va.saveAs("demo/out/left.webm");
await vb.saveAs("demo/out/right.webm");
await browser.close();
console.log("videos in demo/out");
