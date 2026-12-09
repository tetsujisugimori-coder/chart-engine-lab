import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const [baseline, candidate, out] = process.argv.slice(2);
if (!baseline || !candidate || !out) throw new Error("Usage: node compare.mjs <v2 studio URL> <v3 studio URL> <JSON output>");

async function taskSet(browser, url, width, variant, profile) {
  const page = await browser.newPage({ viewport:{width,height:900},hasTouch:width === 390,acceptDownloads:true });
  page.setDefaultTimeout(5000);
  const root = page.locator("#studio");
  const cell = (row,column) => root.locator(`[data-cell="${row}:${column}"]`);
  const mark = (item,series) => root.locator(`[data-item-id="item-${item}"][data-series-id="series-${series}"][role=button]`);
  const action = (name) => root.locator(`[data-action="${name}"]`);
  const input = root.locator(".cell-edit");
  let count = 0;
  let panels = 0;
  let result;
  async function click(control) { await control.click(); count++; }
  async function fill(control,value) { await control.fill(value); count++; }
  async function enter(control) { await control.press("Enter"); count++; }
  async function panel(key) {
    if (!(await root.locator(`[data-panel="${key}"]`).isVisible())) {
      await click(root.locator(`[data-tab="${key}"]`));
      panels++;
    }
  }
  const editValue = async (value) => {
    await panel("data");
    await click(cell(2,1));
    await click(action("edit-cell"));
    await fill(input,value);
  };
  const operations = [
    async () => {
      await editValue("165");
      await enter(input);
      assert.equal(await cell(2,1).textContent(),"165");
    },
    async () => {
      await panel("data");
      await click(action("row-add"));
      await click(action("column-add"));
      assert.match(await root.locator("[data-count]").textContent(),/6項目.*3系列/);
    },
    async () => {
      if (variant !== "steps") await panel("settings");
      await click(root.locator('[data-type="line"]:visible'));
      await panel("preview");
      assert.equal(await root.locator(".chart-line").count(),2);
    },
    async () => {
      await panel("settings");
      for (const [key,value] of [["title","比較課題のタイトル"],["leftAxisTitle","人数"],["unit","名"]]) {
        const field = root.locator(`[data-setting="${key}"]`);
        await fill(field,value);
        await enter(field);
      }
      assert.equal(await root.locator(".chart-caption").textContent(),"比較課題のタイトル");
      assert.match(await root.locator("[data-preview] svg text").first().textContent(),/人数.*名/);
    },
    async () => {
      await editValue("165人");
      assert.equal(await input.getAttribute("aria-invalid"),"true");
      assert.equal(await mark(1,0).getAttribute("data-chart-value"),"154");
      await fill(input,"165");
      await enter(input);
      assert.equal(await cell(2,1).textContent(),"165");
    },
    async () => {
      await panel("preview");
      await click(mark(1,0));
      const direct = root.locator("[data-direct-value]");
      await fill(direct,"165");
      if (profile === "candidate") await click(action("confirm-value"));
      else await enter(direct);
      assert.match(await root.locator("[data-selection]").textContent(),/5月.*展示室.*165/);
      assert.equal(await cell(2,1).textContent(),"165");
    },
    async () => {
      await editValue("165");
      await enter(input);
      await click(action("undo"));
      assert.equal(await cell(2,1).textContent(),"154");
      await click(action("redo"));
      assert.equal(await cell(2,1).textContent(),"165");
    },
    async () => {
      await panel("output");
      const [download] = await Promise.all([page.waitForEvent("download"),click(root.locator('[data-output="svg"]'))]);
      assert.match(download.suggestedFilename(),/\.svg$/);
      assert.ok(await download.path());
    }
  ];
  const records = [];
  try {
    for (const [index,operation] of operations.entries()) {
      await page.goto(url);
      await root.locator("table").waitFor({state:"attached"});
      if (variant !== "integrated") await page.locator(`#variants [data-mode="${variant}"]`).click();
      count = panels = 0;
      const begin = performance.now();
      try { await operation(); result = {status:"PASS"}; }
      catch (error) { result = {status:"FAIL",message:error.message}; }
      records.push({profile,width,variant,task:`P0${index+1}`,operations:count,panelChanges:panels,
        driverMilliseconds:Math.round(performance.now()-begin),...result});
    }
  } finally { await page.close(); }
  return records;
}

const records = [];
const versions = {};
for (const [name,engine] of Object.entries({chromium,webkit})) {
  if (process.env.CHART_BROWSER && process.env.CHART_BROWSER !== name) continue;
  const browser = await engine.launch({ executablePath:name === "chromium" ? process.env.CHART_CHROMIUM_EXECUTABLE : undefined });
  versions[name] = browser.version();
  try {
    for (const [profile,url] of [["baseline",baseline],["candidate",candidate]]) {
      for (const width of [1440,390]) {
        const results = await Promise.all(["table","chart","steps","integrated"].map((variant) => taskSet(browser,url,width,variant,profile)));
        for (const row of results.flat()) records.push({engine:name,...row});
      }
    }
  } finally { await browser.close(); }
}
await writeFile(out,JSON.stringify({schemaVersion:1,versions,records,limits:"Driver time, scripted actions, no human usability score; scrolling and search time excluded"},null,2)+"\n");
const failures = records.filter(({status}) => status !== "PASS");
console.log(`${records.length-failures.length}/${records.length}`);
for (const row of failures) console.log(row);
assert.equal(failures.length,0);
