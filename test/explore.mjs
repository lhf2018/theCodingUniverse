import { open } from "./session.mjs";
const { browser, p } = await open();
try {
  await p.click("#explore");
  await p.click("#search");
  await p.waitForFunction(
    () =>
      document.querySelector("#result0") &&
      document.querySelector("#search").innerText === "开始探索",
  );
  console.log(await p.locator("#results").innerText());
  await p.click("#result0");
  await p.waitForFunction(() => sim.w.preset === 5 && sim.w.tick > 50);
  await p.screenshot({ path: ".temp/life.jpg" });
} finally {
  await browser.close();
}
