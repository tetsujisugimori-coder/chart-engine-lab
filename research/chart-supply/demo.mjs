import { createChartBlock, isValidChartNumber } from "../../src/core.mjs";
import { serializeChartBlock } from "../../src/memo-adapter.mjs";
import { mountSuppliedChart, prepareMarkdownCharts, readChartSnapshot, writeChartSnapshot } from "./supply.mjs";

const byId = (id) => document.getElementById(id);
function sample(id, title, values) {
  return {
    ...createChartBlock(id), title, unit: "人",
    items: ["4月", "5月", "6月"].map((label, index) => ({ id: `${id}-${index}`, label })),
    series: [{ id: `${id}-series`, name: "来館者", color: "#17684d", values }],
    appearance: { showLegend: true, showValues: true }
  };
}
const editable = mountSuppliedChart(byId("editor-chart"),
  sample("edit", "編集用の来館者数", [40, 55, 73]), { editable: true });
const form = byId("edit");
let editGeneration = 0;
let restoreGeneration = 0;
form.addEventListener("input", () => { editGeneration++; });
editable.subscribe(() => { editGeneration++; });
function syncControls() {
  const chart = editable.snapshot();
  form.elements.title.value = chart.title;
  form.elements.value.value = chart.series[0].values[0];
  form.elements.legend.checked = chart.appearance.showLegend;
}
syncControls();
form.onsubmit = (event) => {
  event.preventDefault();
  const next = editable.snapshot();
  try {
    const raw = form.elements.value.value.trim();
    if (!raw || !isValidChartNumber(raw)) throw new Error("4月の人数に数値を入力してください。");
    next.title = form.elements.title.value;
    next.series[0].values[0] = Number(raw);
    next.appearance.showLegend = form.elements.legend.checked;
    const changed = editable.update(next);
    syncControls();
    byId("edit-status").textContent = changed ? "編集用グラフに反映しました。" : "変更はありません。";
  } catch (error) { byId("edit-status").textContent = error.message; }
};
byId("save").onclick = () => {
  const url = URL.createObjectURL(new Blob([writeChartSnapshot(editable.snapshot())], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "chart-supply-settings.json" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
byId("restore").onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const request = ++restoreGeneration;
  const expectedEdit = editGeneration;
  try {
    if (file.size > 131072) throw new Error("設定JSONは128 KiB以下にしてください。");
    const saved = await file.text();
    if (request !== restoreGeneration) return;
    if (expectedEdit !== editGeneration) throw new Error("読込み中に編集されました。設定ファイルを選び直してください。");
    editable.update(readChartSnapshot(saved));
    syncControls();
    byId("edit-status").textContent = "保存済みの設定を復元しました。";
  } catch (error) {
    if (request === restoreGeneration) byId("edit-status").textContent = error.message;
  }
};

const markdown = byId("markdown");
markdown.value = ["# 月次報告", "", serializeChartBlock(sample("memo-1", "別館の来館者数", [12, 18, 24])),
  "", "前年の比較", serializeChartBlock(sample("memo-2", "前年の来館者数", [11, 16, 17]))].join("\n");
let readonlyCharts = [];
function readMarkdown() {
  readonlyCharts.forEach((chart) => chart.destroy());
  const output = byId("document-charts");
  output.replaceChildren();
  const charts = prepareMarkdownCharts(markdown.value);
  readonlyCharts = [];
  for (const entry of charts) {
    const host = document.createElement(entry.error ? "p" : "article");
    output.append(host);
    if (entry.error) host.textContent = entry.error;
    else readonlyCharts.push(mountSuppliedChart(host, entry.model));
  }
  const errors = charts.length - readonlyCharts.length;
  byId("doc-status").textContent = `${readonlyCharts.length}件を表示しました。${errors ? `形式エラー ${errors}件。` : ""}`;
}
byId("read").onclick = readMarkdown;
readMarkdown();
