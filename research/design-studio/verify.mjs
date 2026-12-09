import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "playwright";

const url = new URL(process.argv[2] ?? "http://127.0.0.1:8791/research/design-studio/");
const output = process.argv[3];
if (output) await mkdir(output,{recursive:true});

async function grab(page,id) {
  const [file] = await Promise.all([page.waitForEvent("download"),page.locator(id).click()]);
  const path = await file.path();
  return readFile(path);
}
for (const [name,engine] of Object.entries({chromium,webkit})) {
  if (process.env.CHART_BROWSER && process.env.CHART_BROWSER !== name) continue;
  const browser = await engine.launch({
    executablePath: name === "chromium" ? process.env.CHART_CHROMIUM_EXECUTABLE : undefined,
    args:name === "chromium" ? ["--enable-unsafe-swiftshader"] : []
  });
  try {
    let comparisons = 0;
    for (const width of [1440,390]) {
      const page = await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce",acceptDownloads:true});
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(url.href);
      await page.locator("#styled svg").waitFor();
      for (const dataset of ["visitors","energy"]) {
        await page.locator("#dataset").selectOption(dataset);
        for (const type of ["bar","line","pie","combo"]) {
          await page.locator("#type").selectOption(type);
          for (const theme of ["standard","business","presentation","technical","web"]) {
            await page.locator("#preset").selectOption(theme);
            await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            assert.match(await page.locator("#metrics").innerText(), /データ座標\s*一致/);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            assert.equal(await page.locator("#styled svg").evaluate((svg) => new Set([...svg.querySelectorAll("[id]")].map((node) => node.id)).size), await page.locator("#styled svg [id]").count());
            comparisons++;
            if (output && width === 1440 && dataset === "visitors" && type === "combo" && name === "chromium") {
              await page.locator(".comparison").screenshot({path:join(output,`design-${theme}-compare.png`)});
            }
          }
        }
      }
      await page.locator("#dataset").selectOption("visitors");
      await page.locator("#type").selectOption("bar");
      await page.locator("#preset").selectOption("web");
      await page.locator('#settings input[name="note"]').fill("固定注釈");
      const settings = await grab(page,"#save");
      const parsed = JSON.parse(settings);
      assert.equal(parsed.style.note,"固定注釈");
      await page.locator("#preset").selectOption("business");
      await page.locator("#load").setInputFiles({name:"test.json",mimeType:"application/json",buffer:settings});
      await page.locator("#status").getByText("設定を読み込みました。").waitFor();
      assert.equal(await page.locator('#settings input[name="note"]').inputValue(),"固定注釈");
      const image = await grab(page,"#svg");
      assert.match(image.toString(),/固定注釈/);
      assert.match(image.toString(),/月別の来館者数/);
      assert.equal((await grab(page,"#png")).subarray(1,4).toString(),"PNG");
      await page.locator("#load").setInputFiles({name:"invalid.json",mimeType:"application/json",buffer:Buffer.from('{"schemaVersion":2}')});
      await page.locator("#status").getByText(/バージョン/).waitFor();
      assert.equal(await page.locator('#settings input[name="note"]').inputValue(),"固定注釈");
      assert.equal(await page.locator("#styled .reveal").evaluate((node) => getComputedStyle(node).animationName),"none");
      await page.locator("#preset").selectOption("web");
      await page.locator("h1").scrollIntoViewIfNeeded();
      await page.evaluate(() => scrollTo(0,0));
      if (output) await page.screenshot({path:join(output,`design-${name}-${width}.png`),fullPage:true});
      await page.goto(new URL("types.html",url).href);
      for (const type of ["scatter","area","donut"]) {
        await page.locator("#kind").selectOption(type);
        assert.equal(await page.locator("#data-table tbody tr").count(),5);
        assert.ok(await page.locator("#preview svg").isVisible());
        const selectors = {scatter:"circle",area:"polygon",donut:"path.chart-slice"};
        assert.ok(await page.locator(`#preview ${selectors[type]}`).count() >= 2);
      }
      await page.goto(new URL("embed.html",url).href);
      const oldRight = await page.locator("#right").innerText();
      await page.locator("#update").click();
      assert.match(await page.locator("#left [data-item-id='item-1'][data-series-id='series-0'] title").textContent(),/164/);
      await page.locator("#theme").click();
      assert.equal(await page.locator("#right").innerText(),oldRight);
      assert.deepEqual(errors,[]);
      await page.close();
    }
    const bench = await browser.newPage({viewport:{width:1440,height:900},acceptDownloads:true});
    await bench.goto(new URL("performance.html",url).href);
    let rows = 0;
    for (const backend of ["svg","canvas","webgl"]) {
      await bench.locator("#backend").selectOption(backend);
      for (const count of ["100","1000","10000","100000"]) {
        await bench.locator("#count").selectOption(count);
        await bench.locator("#measure").click();
        await bench.locator("#measurements tr").nth(rows++).waitFor({timeout:20000});
        if (count === "100" && (await bench.locator("#measurements tr").last().innerText()).includes("BLOCKED")) break;
      }
    }
    const packet = JSON.parse(await grab(bench,"#archive"));
    for (const row of packet.records) {
      if (row.status === "PASS") assert.equal(row.samples.length,7);
      else assert.equal(row.backend,"webgl");
    }
    if (output) {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(join(output,`performance-${name}.json`),JSON.stringify(packet,null,2)+"\n");
      await bench.screenshot({path:join(output,`performance-${name}.png`),fullPage:true});
    }
    console.log(JSON.stringify({engine:name,version:browser.version(),comparisons,
      exportsRoundTrip:true,types:3,embedIsolation:true,
      benchmarks:packet.records.map(({backend,count,status,summary,message}) => ({backend,count,status,summary,message}))}));
  } finally { await browser.close(); }
}
