const assert = require("node:assert/strict");
const { test } = require("node:test");
const { join } = require("node:path");
const { chromium, webkit } = require("playwright");

const url = process.env.CHART_SUPPLY_URL ?? "http://127.0.0.1:8791/research/chart-supply/";
const evidence = process.env.CHART_SUPPLY_EVIDENCE;
for (const [name, engine] of Object.entries({ chromium, webkit })) {
  if (process.env.CHART_BROWSER && process.env.CHART_BROWSER !== name) continue;
  for (const width of [1440, 390]) {
    test(`${name} ${width} 独立組込みと設定復元`, async (t) => {
      const executablePath = name === "chromium" ? process.env.CHART_CHROMIUM_EXECUTABLE : undefined;
      const browser = await engine.launch({ executablePath });
      t.diagnostic(browser.version());
      t.after(() => browser.close());
      const page = await browser.newPage({ viewport: { width, height: 900 }, acceptDownloads: true });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(url);
      const edit = page.locator("#editor-chart");
      const doc = page.locator("#document-charts");
      const captions = doc.locator(".chart-caption");
      const value = page.locator('input[name="value"]');
      await edit.locator("svg").waitFor();
      assert.deepEqual(await captions.allTextContents(), ["別館の来館者数", "前年の来館者数"]);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (evidence) await page.screenshot({ path: join(evidence, `chart-supply-${name}-${width}.png`), fullPage: true });

      await value.fill("84");
      await page.locator('input[name="legend"]').uncheck();
      await page.getByRole("button", { name: "編集を確定" }).click();
      assert.equal(await edit.locator(".chart-bar").first().getAttribute("data-chart-value"), "84");
      assert.equal(await edit.locator(".chart-legend").count(), 0);
      assert.deepEqual(await doc.locator("article").evaluateAll((cards) => cards.map((card) => card.querySelector(".chart-bar").dataset.chartValue)), ["12", "11"]);
      const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#save").click()]);
      const saved = await download.path();

      await value.fill("9");
      await page.locator('input[name="legend"]').check();
      await page.getByRole("button", { name: "編集を確定" }).click();
      await page.locator("#restore").setInputFiles(saved);
      await page.getByText("保存済みの設定を復元しました。").waitFor();
      assert.equal(await value.inputValue(), "84");
      assert.equal(await edit.locator(".chart-legend").count(), 0);

      await page.locator("#restore").setInputFiles({ name: "invalid.json", mimeType: "application/json", buffer: Buffer.from('{"schemaVersion":5}') });
      await page.getByText("保存設定の形式が未対応です。").waitFor();
      assert.equal(await edit.locator(".chart-bar").first().getAttribute("data-chart-value"), "84");

      const isolation = await page.evaluate(async () => {
        const { mountSuppliedChart } = await import("./supply.mjs");
        const { createChartBlock } = await import("../../src/core.mjs");
        const one = document.createElement("div");
        const two = document.createElement("div");
        const writable = mountSuppliedChart(one, createChartBlock("a"), { editable: true });
        const readonly = mountSuppliedChart(two, createChartBlock("b"));
        let changesA = 0;
        let changesB = 0;
        let reentrant;
        let nextListenerTitle;
        writable.subscribe((snapshot) => {
          changesA++;
          snapshot.title = "外部からの変更";
          try { writable.update(snapshot); }
          catch (error) { reentrant = error.message; }
        });
        writable.subscribe((snapshot) => { nextListenerTitle = snapshot.title; });
        readonly.subscribe(() => changesB++);
        writable.update({ ...writable.snapshot(), title: "独立" });
        try { readonly.update({ ...readonly.snapshot(), title: "拒否" }); }
        catch (error) {
          const updateError = error.message;
          const title = writable.snapshot().title;
          writable.destroy();
          return { changesA, changesB, title, updateError, reentrant, nextListenerTitle,
            disposed: !one.childNodes.length, readonlyVisible: Boolean(two.childNodes.length) };
        }
      });
      assert.deepEqual(isolation, { changesA: 1, changesB: 0, title: "独立", updateError: "このグラフは閲覧専用です。",
        reentrant: "グラフ変更の通知が終わってから更新してください。", nextListenerTitle: "独立",
        disposed: true, readonlyVisible: true });
      assert.deepEqual(errors, []);
    });
  }
}
