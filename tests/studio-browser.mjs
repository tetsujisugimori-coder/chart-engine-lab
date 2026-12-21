import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, webkit } from "playwright";
import { createChartServer } from "../scripts/serve.mjs";

const engines = { chromium, webkit };
const server = createChartServer();
const output = process.env.CHART_EVIDENCE_DIR;
let url;
before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${server.address().port}/studio/`;
  if (output) await mkdir(output, { recursive: true });
});
after(() => new Promise((resolve) => server.close(resolve)));

const pc = { width: 1440, height: 1000 };
const phone = { width: 390, height: 844 };
const cell = (page, row, column) => page.locator(`#studio [data-cell="${row}:${column}"]`);
const action = (page, name) => page.locator(`#studio [data-action="${name}"]`);
const section = (page, name) => page.locator(`#studio [data-tab="${name}"]`);
const mark = (page, item, series) => page.locator(`#studio [data-item-id="item-${item}"][data-series-id="series-${series}"][role="button"]`);
const direct = (page) => page.locator("#studio [data-direct-value]");
const mode = (page, name) => page.locator(`#variants [data-mode="${name}"]`);
const status = (page) => page.locator("#studio [data-status]");

async function until(page, selector, text) {
  await page.waitForFunction(([selector, text]) => document.querySelector(selector)?.textContent.includes(text), [selector, text]);
}

async function withPage(browser, viewport, callback) {
  const page = await browser.newPage({ viewport, hasTouch: viewport === phone, acceptDownloads: true, locale: "ja-JP" });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.goto(url);
    await page.locator("#studio table").waitFor({ state: "attached" });
    await callback(page);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

for (const [name, engine] of Object.entries(engines)) {
  if (process.env.CHART_BROWSER && process.env.CHART_BROWSER !== name) continue;
  test(`Studio ${name}`, { timeout: 115000 }, async (t) => {
    const browser = await engine.launch({ executablePath: name === "chromium" ? process.env.CHART_CHROMIUM_EXECUTABLE : undefined });
    t.after(() => browser.close());
    t.diagnostic(browser.version());
    for (const viewport of [pc, phone]) for (const variant of ["table", "chart", "steps", "integrated"]) {
      await t.test(`${variant} common task ${viewport.width}`, async () => withPage(browser, viewport, async (page) => {
        if (variant !== "integrated") await mode(page, variant).click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (output) await page.screenshot({ path: join(output, `studio-${name}-${variant}-${viewport.width}.png`), fullPage: true });
        if (variant === "steps") {
          await page.locator('#studio [data-type="line"]').click();
          await action(page, "next").click();
        }
        if (variant === "chart") {
          await mark(page, 1, 0).click();
          await direct(page).fill("165");
          await direct(page).press("Enter");
          if (viewport === phone) await section(page, "data").click();
        } else {
          if (viewport === phone) await cell(page, 2, 1).tap();
          else await cell(page, 2, 1).click();
          await action(page, "edit-cell").click();
          await page.locator("#studio .cell-edit").fill("165");
          await page.locator("#studio .cell-edit").press("Enter");
        }
        assert.equal(await cell(page, 2, 1).textContent(), "165");
        if (variant === "steps") {
          await action(page, "next").click();
          await action(page, "next").click();
        } else {
          await section(page, "settings").click();
          await page.locator('#studio [data-type="line"]').click();
          await section(page, "preview").click();
        }
        assert.equal(await page.locator("#studio .chart-line").count(), 2);
        assert.ok(await page.locator("#studio .chart-line").first().isVisible());
        assert.match(await mark(page, 1, 0).getAttribute("aria-label"), /5月.*展示室.*165/);
        if (variant === "steps") await action(page, "next").click();
        else await section(page, "output").click();
        const [download] = await Promise.all([page.waitForEvent("download"), page.locator("#studio [data-output=png]").click()]);
        const bytes = await readFile(await download.path());
        assert.equal(bytes.subarray(1, 4).toString(), "PNG");
        assert.ok(bytes.readUInt32BE(16) >= 900);
      }));
    }
    await t.test("keyboard, touch-sized targets, invalid draft, paste, reorder and undo/redo", async () =>
      withPage(browser, phone, async (page) => {
        assert.match(await cell(page, 1, 1).getAttribute("aria-label"), /4月.*展示室.*120/);
        assert.ok((await cell(page, 1, 1).boundingBox()).height >= 44);
        await cell(page, 1, 1).focus();
        await page.keyboard.press("Shift+ArrowRight");
        assert.equal(await cell(page, 1, 1).getAttribute("aria-pressed"), "true");
        assert.equal(await cell(page, 1, 2).getAttribute("aria-pressed"), "true");
        await cell(page, 1, 2).press("Enter");
        const editor = page.locator("#studio .cell-edit");
        await editor.fill("88人");
        assert.equal(await editor.getAttribute("aria-invalid"), "true");
        assert.match(await status(page).textContent(), /体験室.*半角/);
        assert.equal(await mark(page, 0, 1).getAttribute("data-chart-value"), "78");
        await editor.press("Escape");
        await cell(page, 1, 2).focus();
        await page.keyboard.press("ArrowLeft");
        await page.locator("#studio .field-help summary").click();
        const textarea = page.locator("#studio [data-paste-text]");
        await textarea.fill("130\t90\n160\t100");
        await action(page, "paste-text").click();
        assert.equal(await cell(page, 1, 1).textContent(), "130");
        assert.equal(await cell(page, 2, 2).textContent(), "100");
        await action(page, "row-down").click();
        assert.equal(await cell(page, 1, 1).textContent(), "160");
        await action(page, "undo").click();
        assert.equal(await cell(page, 1, 1).textContent(), "130");
        await action(page, "redo").click();
        assert.equal(await cell(page, 1, 1).textContent(), "160");
        await page.setViewportSize({ width: 844, height: 390 });
        await page.setViewportSize(phone);
        assert.equal(await cell(page, 1, 1).textContent(), "160");
      }));
    await t.test("plot focus, chart types, repeated direct edit, and isolated variant state", async () =>
      withPage(browser, pc, async (page) => {
        await cell(page, 1, 1).press("Enter");
        await page.locator("#studio .cell-edit").fill("121");
        await cell(page, 1, 2).click({ delay: 110 });
        assert.equal(await cell(page, 1, 1).textContent(), "120");
        await action(page, "apply-draft").click();
        await cell(page, 1, 2).click();
        assert.equal(await cell(page, 1, 1).textContent(), "121");
        assert.equal(await cell(page, 1, 2).getAttribute("data-current"), "");
        await cell(page, 1, 2).press("Enter");
        await page.locator("#studio .cell-edit").fill("81");
        await mark(page, 1, 0).click({ delay: 110 });
        assert.equal(await cell(page, 1, 2).textContent(), "78");
        await action(page, "apply-draft").click();
        await mark(page, 1, 0).click();
        assert.equal(await cell(page, 1, 2).textContent(), "81");
        assert.equal(await cell(page, 2, 1).getAttribute("data-current"), "");
        await direct(page).fill("161");
        await direct(page).press("Enter");
        await direct(page).fill("162");
        await direct(page).press("Enter");
        assert.equal(await cell(page, 2, 1).textContent(), "162");
        await page.locator('#studio [data-type="combo"]').click();
        assert.ok(await page.locator("#studio .chart-point").count());
        await page.locator('#studio [data-type="pie"]').click();
        await mark(page, 2, 0).press("Enter");
        assert.match(await page.locator("#studio [data-selection]").textContent(), /6月・展示室/);
        await mode(page, "table").click();
        assert.equal(await cell(page, 2, 1).textContent(), "154");
        await mode(page, "integrated").click();
        assert.equal(await cell(page, 2, 1).textContent(), "162");
        await page.evaluate(async (src) => {
          const { mountStudio } = await import(src);
          const second = document.createElement("section");
          second.id = "second-studio";
          document.body.append(second);
          mountStudio(second);
        }, new URL("main.mjs", url).href);
        assert.ok(await page.evaluate(() => {
          const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
          return ids.length === new Set(ids).size;
        }));
        assert.equal(await page.locator('#second-studio [data-cell="2:1"]').textContent(), "154");
      }));
    await t.test("UTF-8 file intake, read rejection, SVG/Japanese rendering and JSON savepoint", async () =>
      withPage(browser, pc, async (page) => {
        page.on("dialog", (dialog) => dialog.accept());
        await section(page, "output").click();
        const input = page.locator("#studio [data-file-input]");
        const setFile = async (fileKind, file, buffer) => {
          const [picker] = await Promise.all([page.waitForEvent("filechooser"),
            page.locator(`#studio [data-file=${fileKind}]`).click()]);
          await picker.setFiles({ name: file, mimeType: "text/plain", buffer });
          assert.equal(await input.count(), 1);
        };
        await setFile("table", "try.csv", Buffer.from('項目,"展示,室"\r\n"北\n館",-12.5\r\n'));
        await until(page, "#studio [data-status]", "読み込みました");
        assert.equal(await cell(page, 1, 1).textContent(), "-12.5");
        await setFile("table", "bad.tsv", Buffer.from([0xe9, 0xff]));
        await until(page, "#studio [data-status]", "UTF-8");
        assert.equal(await cell(page, 1, 1).textContent(), "-12.5");
        await setFile("json", "unsupported.json", Buffer.from('{"type":"chart","schemaVersion":2}'));
        await until(page, "#studio [data-status]", "schemaVersion 1");
        const getFile = async (kind) => {
          const [file] = await Promise.all([page.waitForEvent("download"), page.locator(`#studio [data-output=${kind}]`).click()]);
          return readFile(await file.path());
        };
        assert.match((await getFile("tsv")).toString(), /"北\n館"\t-12.5/);
        const image = (await getFile("svg")).toString();
        assert.match(image, /月別の来館者数/);
        assert.match(image, /来館者数.*人/);
        assert.match(image, /展示,室/);
        assert.match(image, /#ffffff/);
        const saved = await getFile("json");
        assert.equal(JSON.parse(saved).schemaVersion, 1);
        await until(page, "#studio [data-dirty]", "変更なし");
        await action(page, "undo").click();
        assert.equal(await cell(page, 1, 1).textContent(), "120");
        await until(page, "#studio [data-dirty]", "未保存");
        await setFile("json", "saved.json", saved);
        await until(page, "#studio [data-status]", "読み込みました");
        assert.equal(await cell(page, 1, 1).textContent(), "-12.5");
        await action(page, "new").click();
        assert.equal(await cell(page, 1, 0).textContent(), "未入力");
        await cell(page, 1, 0).press("Enter");
        await page.locator("#studio .cell-edit").fill("新しい項目");
        await page.locator("#studio .cell-edit").press("Enter");
        assert.equal(await cell(page, 1, 0).textContent(), "新しい項目");
        assert.equal(await page.locator("#studio .chart-bar").count(), 1);
      }));
  });
}
