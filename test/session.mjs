import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
export async function open(url = "", width = 1440, height = 900) {
  mkdirSync(".temp", { recursive: true });
  const browser = await chromium.launch({
    channel: "chrome",
    args: ["--enable-gpu", "--disable-background-timer-throttling"],
  });
  const p = await browser.newPage({ viewport: { width, height } });
  p.on("pageerror", (e) => console.log("ERROR", e));
  p.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log(m.text().slice(0, 800));
  });
  await p.goto((process.env.BASE || "http://localhost:5173/") + url);
  return { browser, p };
}
