import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, webkit } from "playwright";
import { createChartServer } from "../scripts/serve.mjs";

const engines = { chromium, webkit };
const requested = process.env.CHART_BROWSER;
assert.ok(!requested || Object.hasOwn(engines, requested), "Unknown CHART_BROWSER");
const output = process.env.CHART_EVIDENCE_DIR;
const server = createChartServer();
let url;

before(async () => {
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  url = `http://127.0.0.1:${server.address().port}/`;
  if (output) await mkdir(output, { recursive: true });
});
after(() => new Promise(resolve => server.close(resolve)));

for (const [name, engine] of Object.entries(engines)) {
  if (requested && name !== requested) continue;
  test(name, { timeout: 40000 }, async t => {
    const executablePath = name === "chromium" ? process.env.CHART_CHROMIUM_EXECUTABLE : undefined;
    const browser = await engine.launch({ executablePath, timeout: 12000 });
    t.after(() => browser.close());
    t.diagnostic(`Browser ${browser.version()}`);
    for (const [label, viewport] of [["PC", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
      await t.test(label, { timeout: 15000 }, async () => {
        const page = await browser.newPage({ viewport });
        const errors = [];
        page.on("pageerror", error => errors.push(error.message));
        page.setDefaultTimeout(2500);
        try {
          await page.goto(url);
          const preview = page.locator("#chart-preview");
          await preview.locator("svg").waitFor();
          const bars = preview.locator(".chart-bar");
          assert.ok(await bars.count() > 0);
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          if (output) await page.screenshot({ path: join(output, `${name}-${label}.png`), fullPage: true });

          await page.locator("#chart-title").fill("<img src=x onerror=alert(1)>");
          assert.match(await preview.innerText(), /<img src=x onerror=alert\(1\)>/);
          assert.equal(await preview.locator("img").count(), 0);
          const values = page.locator("input[data-value]");
          const first = values.first();
          const initialId = await first.getAttribute("data-item-id");
          const initialSeries = await first.getAttribute("data-series-id");
          const before = await preview.locator("svg").innerHTML();
          await first.fill("-25");
          const afterEdit = await preview.locator("svg").innerHTML();
          assert.notEqual(afterEdit, before);
          assert.equal(await bars.first().getAttribute("data-chart-value"), "-25");
          assert.equal(await first.inputValue(), "-25");

          await first.fill("");
          assert.ok(await page.locator("#chart-error").innerText());
          assert.equal(await preview.locator("svg").innerHTML(), afterEdit);
          const moveItem = page.locator('[data-action="move-item-down"]').first();
          if (await moveItem.isEnabled()) await moveItem.click();
          assert.equal(await first.getAttribute("data-item-id"), initialId);
          await first.fill("-25");

          await moveItem.click();
          assert.notEqual(await first.getAttribute("data-item-id"), initialId);
          assert.equal(await page.locator(`input[data-item-id="${initialId}"][data-series-id="${initialSeries}"]`).inputValue(), "-25");
          const count = await page.locator("[data-action=remove-item]").count();
          await page.locator("#add-item").click();
          assert.equal(await page.locator("[data-action=remove-item]").count(), count + 1);
          await page.locator("[data-action=remove-item]").last().click();
          assert.equal(await page.locator("[data-action=remove-item]").count(), count);

          const seriesCount = await page.locator("[data-action=remove-series]").count();
          const firstSeries = await first.getAttribute("data-series-id");
          await page.locator("[data-action=move-series-right]").first().click();
          assert.notEqual(await first.getAttribute("data-series-id"), firstSeries);
          await page.locator("#add-series").click();
          assert.equal(await page.locator("[data-action=remove-series]").count(), seriesCount + 1);
          await page.locator("[data-action=remove-series]").last().click();
          assert.equal(await page.locator("[data-action=remove-series]").count(), seriesCount);
          await page.locator("#new-chart").click();
          assert.equal(await page.locator("#chart-title").inputValue(), "");
          assert.equal(await page.locator("[data-action=remove-item]").count(), 1);
          await page.locator("#load-example").click();
          assert.ok(await bars.count() > 0);
          const kind = page.locator("#chart-type");
          await kind.selectOption("line");
          assert.equal(await preview.locator(".chart-line").count(), 2);
          await kind.selectOption("pie");
          assert.equal(await preview.locator(".chart-slice").count(), 5);
          await values.first().fill("-1");
          assert.match(await page.locator("#chart-error").innerText(), /負数/);
          assert.equal(await preview.locator(".chart-slice").count(), 5);
          await values.first().fill("120");
          await kind.selectOption("combo");
          assert.equal(await preview.locator(".chart-line").count(), 1);
          await page.locator('[data-field="comboAxisMode"]').selectOption("dual");
          await page.locator('[data-field="rightAxisTitle"]').fill("右軸");
          assert.match(await preview.innerText(), /右軸/);
          await kind.selectOption("bar");
          await page.locator('[data-field="barMode"]').selectOption("percent-stacked");
          await page.locator('[data-field="barOrientation"]').selectOption("horizontal");
          assert.equal(await bars.count(), 10);
          await page.locator(".tsv-panel summary").click();
          const tsv = page.locator("#chart-tsv");
          await tsv.fill("項目\tA\tB\n甲\t-3\t0\n乙\t6\t7");
          await page.locator('[data-action="import-tsv"]').click();
          assert.equal(await values.count(), 4);
          assert.equal(await values.first().inputValue(), "-3");
          await page.locator('[data-action="export-tsv"]').click();
          assert.match(await tsv.inputValue(), /甲\t-3\t0/);
          const saved = await preview.innerText();
          await tsv.fill("項目\tA\n甲\t=1+2");
          await page.locator('[data-action="import-tsv"]').click();
          assert.match(await page.locator("#chart-error").innerText(), /有限な数値/);
          assert.equal(await preview.innerText(), saved);
          assert.deepEqual(errors, []);
        } finally {
          await page.close();
        }
      });
    }
    await t.test("editor API isolation and rejection", { timeout: 9000 }, async () => {
      const page = await browser.newPage();
      try {
        await page.goto(url);
        const result = await page.evaluate(async () => {
          const { mountEditor } = await import("/src/editor.mjs");
          const { createChartBlock } = await import("/src/core.mjs");
          function mount(id) {
            const template = document.querySelector("#chart-editor").cloneNode(true);
            document.body.append(template);
            return { template, editor: mountEditor(template, { initialModel: createChartBlock(id) }) };
          }
          const left = mount("left");
          const right = mount("right");
          const events = [];
          const unsubscribe = left.editor.subscribe(model => events.push(model.title));
          const changed = { ...left.editor.getModel(), title: "独立" };
          const first = left.editor.update(changed).ok;
          changed.items[0].label = "changed externally";
          const safeCopy = left.editor.getModel().items[0].label === "";
          const invalidItem = left.editor.update({ items: [null] }).ok;
          const invalidValue = left.editor.update({ ...left.editor.getModel(), series: [{ values: [Infinity] }] }).ok;
          const invalidExtension = left.editor.update({ ...left.editor.getModel(), extra: () => {} }).ok;
          const retained = left.editor.getModel().title;
          unsubscribe();
          left.editor.update({ ...left.editor.getModel(), title: "解除" });
          left.editor.dispose();
          const input = left.template.querySelector('[data-control="title"]');
          input.value = "after dispose";
          input.dispatchEvent(new Event("input", { bubbles: true }));
          return {
            first, safeCopy, invalidItem, invalidValue, invalidExtension, retained, events,
            isolated: right.editor.getModel().id === "right" && right.editor.getModel().title === "",
            disposed: left.editor.getModel().title === "解除" && !left.template.querySelector('[data-control="preview"]').children.length
          };
        });
        assert.deepEqual(result, {
          first: true, safeCopy: true, invalidItem: false, invalidValue: false, invalidExtension: false,
          retained: "独立", events: ["独立"], isolated: true, disposed: true
        });
      } finally {
        await page.close();
      }
    });
  });
}
