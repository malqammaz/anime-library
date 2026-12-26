import test from "node:test";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { readActiveEpisode } from "../sources/anime-slayer.mjs";
import assert from "node:assert/strict";

const chrome = process.env.CHROME_BIN || "/usr/bin/google-chrome";
for (const mismatch of [false, true]) {
  test(
    mismatch
      ? "stop if the active episode changes"
      : "switch away from an external default after a delayed finale loads",
    { skip: !process.env.GITHUB_ACTIONS && !existsSync(chrome) },
    async () => {
      const browser = await chromium.launch({ executablePath: chrome });
      try {
        const page = await browser.newPage();
        const url = "https://animeslayer.to/e/Fixture#final";
        await page.route("**/*", (route) => {
          const r = route.request();
          if (r.url().includes("/e/Fixture"))
            return route.fulfill({
              contentType: "text/html",
              body: `
 <meta charset="utf-8"><div>أنت تشاهد</div><span id="label">الحلقة 1</span>
 <iframe id="video-player" src="https://example.invalid/external"></iframe>
 <script>setTimeout(()=>{document.querySelector('#label').textContent='الحلقة 13 والأخيرة'},150)</script>
 <button data-server="foo" onclick="document.querySelector('#video-player').src='/assets/player/test';${mismatch ? "location.hash='other';" : ""}">New label</button>`,
            });
          if (r.url().includes("/assets/player/"))
            return route.fulfill({
              contentType: "text/html",
              body: '<video src="https://bkvideo.site/test.mp4"></video>',
            });
          return route.abort();
        });
        await page.goto(url, { waitUntil: "domcontentloaded" });
        let consumed = false;
        const run = readActiveEpisode(
          page,
          url,
          13,
          Date.now() + 5200,
          async (src) => {
            consumed = true;
            return src;
          },
        );
        if (mismatch) {
          await assert.rejects(run, /Unexpected active episode/);
          assert.equal(consumed, false);
        } else assert.equal(await run, "https://bkvideo.site/test.mp4");
      } finally {
        await browser.close();
      }
    },
  );
}

test("diagnose an external-only episode after inactive buttons disappear",
  { skip: !process.env.GITHUB_ACTIONS && !existsSync(chrome) }, async () => {
    const browser = await chromium.launch({ executablePath: chrome });
    try {
      const page = await browser.newPage();
      const url = "https://animeslayer.to/e/Fixture#last";
      await page.route("**/*", route => route.request().url().includes("/e/Fixture")
        ? route.fulfill({contentType:"text/html",body:`
          <meta charset="utf-8"><div>أنت تشاهد</div><span>الحلقة 12 والأخيرة</span>
          <iframe id="video-player" src="https://example.invalid/external"></iframe>
          <button id="inactive" data-server="a" onclick="location.hash='other'">M-FHD</button>
          <button data-server="b">SA</button>
          <script>setTimeout(()=>document.querySelector('#inactive').hidden=true,200)</script>`})
        : route.abort());
      await page.goto(url, {waitUntil:"domcontentloaded"});
      await assert.rejects(readActiveEpisode(page,url,12,Date.now()+7000,()=>assert.fail()),
        /^Error: SA: player frame — unsupported external frame$/);
      assert.equal(page.url(), url);
    } finally {await browser.close()}
  });
