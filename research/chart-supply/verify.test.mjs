import assert from "node:assert/strict";
import { test } from "node:test";
import { createChartBlock } from "../../src/core.mjs";
import { serializeChartBlock } from "../../src/memo-adapter.mjs";
import { prepareMarkdownCharts, readChartSnapshot, writeChartSnapshot } from "./supply.mjs";

function model(id = "sample") {
  return { ...createChartBlock(id), title: "来館者", items: [{ id: "a", label: "4月" }],
    series: [{ id: "s", name: "展示", color: "#23586b", values: [23] }],
    appearance: { showLegend: false, showValues: true } };
}

test("JSONはデザイン設定と確定値を独立して復元する", () => {
  const chart = model();
  const saved = writeChartSnapshot(chart);
  chart.series[0].values[0] = 100;
  chart.appearance.showLegend = true;
  const recovered = readChartSnapshot(saved);
  assert.deepEqual(recovered.series[0].values, [23]);
  assert.equal(recovered.appearance.showLegend, false);
});

test("包み・モデルとも未知版を拒否する", () => {
  assert.throws(() => readChartSnapshot(JSON.stringify({ schemaVersion: 2, chart: model() })), /未対応/);
  assert.throws(() => writeChartSnapshot({ ...model(), schemaVersion: 99 }), /バージョン1/);
});

test("系列長と有限値を確認する", () => {
  const chart = model();
  chart.series[0].values = [23, 24];
  assert.throws(() => writeChartSnapshot(chart), /系列/);
  chart.series[0].values = [Infinity];
  assert.throws(() => writeChartSnapshot(chart), /系列/);
  chart.series[0].values = [NaN];
  assert.throws(() => writeChartSnapshot(chart), /系列/);
});

test("項目に値を持つ旧単系列を読み戻せる", () => {
  const { series, ...chart } = model();
  chart.items[0].value = -2.5;
  const decoded = readChartSnapshot(JSON.stringify({ schemaVersion: 1, chart }));
  assert.deepEqual(decoded.series[0].values, [-2.5]);
});

test("対象行だけを入れ替え、混在改行・重複ID・フェンスを保持する", () => {
  const first = serializeChartBlock(model("same"));
  const second = serializeChartBlock({ ...model("same"), title: "別ブロック" });
  const source = ["# 例\r\n", "```md\n", first + "\r\n", "```\r\n", first + "\n", second + "\r\n", "おわり"].join("");
  const [left, right, extras] = prepareMarkdownCharts(source);
  assert.equal(extras, undefined);
  assert.equal(left.model.title, "来館者");
  const replacement = { ...right.model, title: "編集済み" };
  const updated = right.replace(source, replacement);
  assert.equal(updated, source.replace(second, serializeChartBlock(replacement)));
  assert.throws(() => right.replace("別の本文" + source, replacement), /文書が更新/);
  assert.throws(() => right.replace(source, { ...replacement, id: "mismatch" }), /ID/);
  right.model.id = "outsider";
  assert.throws(() => right.replace(source, right.model), /ID/);
});

test("未知版のMarkdownブロックをエラーとして識別する", () => {
  const raw = Buffer.from(JSON.stringify({ ...model(), schemaVersion: 99 })).toString("hex");
  assert.match(prepareMarkdownCharts(`<!-- memo-nexus:chart-block:${raw} -->`)[0].error, /バージョン1/);
});
