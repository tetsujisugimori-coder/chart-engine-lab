import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { chromium, webkit } from "playwright";
import { createChartServer } from "../scripts/serve.mjs";

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  if (process.env.CHART_BROWSER && process.env.CHART_BROWSER !== name) continue;
  test(`第4次 C・D / ${name}`, async (t) => {
    const server = createChartServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const browser = await engine.launch({ executablePath: name === "chromium" ? process.env.CHART_CHROMIUM_EXECUTABLE : undefined });
    t.after(() => browser.close());
    for (const width of [390, 1440]) {
      await t.test(`明示確定・共有履歴 ${width}px`, async () => {
        const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width === 390, acceptDownloads: true });
        try {
          await page.goto(`http://127.0.0.1:${server.address().port}/studio/?flow=guided#steps`);
          const cell = page.locator('[data-cell="2:1"]');
          const input = page.locator(".cell-edit");
          const state = page.locator("[data-dirty]");
          const action = (key) => page.locator(`[data-action="${key}"]`);
          const tab = (key) => page.locator(`[data-tab="${key}"]`);
          await tab("data").click();
          await cell.press("Enter");
          await input.fill("165");
          await input.press("Tab");
          await page.keyboard.press("Shift+Tab");
          assert.equal(await cell.textContent(), "154");
          assert.equal(await state.getAttribute("data-save-state"), "editing");
          await input.fill("165人");
          assert.equal(await state.getAttribute("data-save-state"), "invalid");
          if (width === 390) await action("open-editor").tap();
          else await action("open-editor").click();
          assert.equal(await page.locator("#variants [data-mode=integrated]").evaluate((node) => node === document.activeElement), true);
          assert.equal(await input.inputValue(), "165人");
          assert.equal(await state.getAttribute("data-save-state"), "invalid");
          assert.equal(await cell.textContent(), "154");
          await input.fill("165");
          await input.dispatchEvent("compositionstart");
          await input.press("Enter");
          assert.equal(await cell.textContent(), "154");
          await input.dispatchEvent("compositionend");
          await input.press("Enter");
          assert.equal(await cell.textContent(), "165");
          await action("back-to-guide").click();
          await tab("data").click();
          assert.equal(await cell.getAttribute("data-current"), "");
          await action("undo").click();
          assert.equal(await cell.textContent(), "154");
          await action("redo").click();
          assert.equal(await cell.textContent(), "165");
          for (const [value, expected] of [["", "invalid"], ["0", "editing"], ["-1.25", "editing"]]) {
            await cell.press("Enter");
            await input.fill(value);
            assert.equal(await state.getAttribute("data-save-state"), expected);
            if (value) await input.press("Enter");
            else await input.press("Escape");
          }
          assert.equal(await cell.textContent(), "-1.25");
          await cell.press("Enter");
          await input.fill("-1.25");
          await input.press("Enter");
          await action("undo").click();
          assert.equal(await cell.textContent(), "0");
          await cell.press("Enter");
          await input.fill("200");
          await tab("output").click();
          const [download] = await Promise.all([page.waitForEvent("download"), page.locator('[data-output="json"]').click()]);
          const saved = JSON.parse(await readFile(await download.path()));
          assert.equal(saved.series[0].values[1], 0);
          assert.equal(await state.getAttribute("data-save-state"), "editing");
          await action("return-draft").click();
          assert.equal(await input.inputValue(), "200");
          await input.press("Escape");
          assert.equal(await cell.textContent(), "0");
          if (process.env.CHART_EVIDENCE_DIR && name === "chromium") {
            await page.screenshot({ path: join(process.env.CHART_EVIDENCE_DIR, `chart-v4-guide-${width}.png`), fullPage: true });
            await action("open-editor").click();
            await page.screenshot({ path: join(process.env.CHART_EVIDENCE_DIR, `chart-v4-editor-${width}.png`), fullPage: true });
          }
        } finally { await page.close(); }
      });
    }
  });
}
