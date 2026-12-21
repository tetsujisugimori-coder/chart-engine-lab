"use strict";

const assert = require("node:assert/strict");
const { createRequire, registerHooks } = require("node:module");
const { spawnSync, execFileSync } = require("node:child_process");
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

const upstreamHead = "4237b93735acb62e7e95934348119612c5188bce";
const upstreamTree = "c37ae017751e7d4300063402a91a7b3b37c30784";
const upstream = resolve(process.env.CHART_UPSTREAM_PATH || process.argv[2] || "../memo");
const file = join(upstream, "chart-block-utils.js");
const testFile = join(upstream, "chart-block-utils.test.js");
const git = (...args) => execFileSync("git", ["-C", upstream, ...args], { encoding: "utf8" }).trim();
assert.equal(git("rev-parse", "HEAD"), upstreamHead);
assert.equal(git("rev-parse", "HEAD^{tree}"), upstreamTree);
assert.equal(git("status", "--porcelain", "--untracked-files=no"), "");

if (process.env.CHART_TEST_MIGRATED_UPSTREAM === "1") {
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "./chart-block-utils.js" && context.parentURL?.startsWith(pathToFileURL(upstream + "/").href)) {
        return { url: "chart:replacement", shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === "chart:replacement") {
        return { format: "commonjs", source: `module.exports = { ...require(${JSON.stringify(join(__dirname, "../src/core.mjs"))}), ...require(${JSON.stringify(join(__dirname, "../src/memo-adapter.mjs"))}) };`, shortCircuit: true };
      }
      return nextLoad(url, context);
    }
  });
  require(testFile);
} else {
  const original = createRequire(file)(file);
  const migrated = { ...require("../src/core.mjs"), ...require("../src/memo-adapter.mjs") };
  const fixtures = [
    { id: "old", items: [{ id: "a", label: "甲", value: -2 }, { id: "b", label: "乙", value: 0 }], meta: { source: "fixture" } },
    ...["bar", "line", "pie", "combo"].flatMap(chartType => ["grouped", "stacked", "percent-stacked"].map(barMode => ({
      id: chartType, chartType, title: "四半期", unit: "件", citationIds: ["a", "a", " bad ", "b"],
      items: [{ id: "a", label: "4月" }, { id: "b", label: "5月" }],
      series: [{ id: "s", name: "A", color: "#123456", values: [12, 0] }, { id: "t", name: "B", values: [4, 8] }],
      appearance: { barMode, comboAxisMode: "dual", comboSecondaryUnit: "率", pieSeriesId: "t", leftAxisTitle: "軸" }
    })))
  ];
  function outputs(api, input) {
    const chart = api.normalizeChartBlock(input);
    const { items, series } = chart;
    const marker = api.serializeChartBlock(chart);
    return {
      chart, marker, roundTrip: api.parseChartBlockLine(marker), tsv: api.chartToTsv(chart),
      itemMoved: api.moveChartItem(chart, 0, 1), seriesMoved: api.moveChartSeries(chart, 0, 1),
      grouped: api.groupedBarLayout(items, series), stacked: api.stackedBarSegments(items, series),
      percent: api.stackedBarSegments(items, series, { mode: "percent-stacked" }),
      horizontal: api.horizontalBarSegments(items, series), combo: api.comboChartLayout(chart),
      pie: api.pieChartSegments(items.map((item, i) => ({ ...item, value: series[0].values[i] }))),
      line: api.lineChartPoints(items.map((item, i) => ({ ...item, value: series[0].values[i] })), 420),
      ticks: api.chartNumericTicks({ minimum: -4, maximum: 6 })
    };
  }
  for (const fixture of fixtures) assert.deepEqual(outputs(migrated, fixture), outputs(original, fixture), fixture.id);
  console.log(`Differential fixtures: ${fixtures.length}/${fixtures.length}, 14 output fields each`);
  for (const migratedMode of [false, true]) {
    const result = spawnSync(process.execPath, ["--test", migratedMode ? __filename : testFile], {
      stdio: "inherit",
      env: { ...process.env, CHART_TEST_MIGRATED_UPSTREAM: migratedMode ? "1" : "0", CHART_UPSTREAM_PATH: upstream },
      cwd: migratedMode ? resolve(upstream, "..") : upstream
    });
    if (result.status !== 0) process.exitCode = 1;
  }
}
