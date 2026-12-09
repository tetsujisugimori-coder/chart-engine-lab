import { resolvePieSeries } from "../../src/core.mjs";
import { dataGeometry, download, drawChart, exportChart, fixture, pngBlob } from "./chart.mjs";
import { contrast, fields, themes, validateTheme } from "./themes.mjs";

const byId = (id) => document.getElementById(id);
const standard = byId("standard");
const styled = byId("styled");
const form = byId("settings");
const preset = byId("preset");
let style = { ...themes[preset.value] };
let graph;
let model;
let scheduled = 0;
let exportBusy = false;
const controls = new Map();

function node(root, tag, text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  root.append(element);
  return element;
}
for (const [heading, entries] of fields) {
  const group = node(form, "fieldset");
  node(group, "legend", heading);
  const grid = node(group, "div");
  grid.className = "control-grid";
  for (const [key, caption, type, min, max, step] of entries) {
    const label = node(grid, "label");
    const control = node(label, typeof type === "object" ? "select" : "input");
    control.name = key;
    if (typeof type === "object") {
      for (const [value, title] of Object.entries(type)) control.add(new Option(title, value));
    } else {
      control.type = type;
      if (type === "checkbox") label.className = "check";
      if (type === "number") Object.assign(control,{ min,max,step,required:true });
      if (type === "text") control.maxLength = 30;
    }
    const span = node(label, "span", caption);
    if (type !== "checkbox") label.prepend(span);
    controls.set(key, control);
  }
}

function showControls() {
  for (const [key, control] of controls) {
    if (control.type === "checkbox") control.checked = style[key];
    else control.value = style[key];
  }
}

function dataTable() {
  const host = byId("table");
  host.replaceChildren();
  const table = node(host,"table");
  table.setAttribute("aria-label",model.title);
  const series = model.chartType === "pie" ? [resolvePieSeries(model)] : model.series;
  const head = node(node(table,"thead"),"tr");
  for (const title of ["項目", ...series.map(({ name }) => `${name}（${model.unit}）`)]) node(head,"th",title).scope = "col";
  const body = node(table,"tbody");
  model.items.forEach(({ label },index) => {
    const row = node(body,"tr");
    node(row,"th",label).scope = "row";
    for (const entry of series) node(row,"td",String(entry.values[index]));
  });
}

function updateMetrics(baseline, elapsed) {
  const coordinates = JSON.stringify(dataGeometry(baseline.svg)) === JSON.stringify(dataGeometry(graph.svg));
  const ratio = contrast(style.ink,style.paper);
  const entries = [
    ["比較版のデータ座標", coordinates ? "一致" : "不一致"],
    ["本文コントラスト", `${ratio.toFixed(2)} : 1`],
    ["比較版 SVG 要素数", String(graph.svg.querySelectorAll("*").length)],
    ["比較版 DOM生成時間", `${elapsed.toFixed(2)} ms`]
  ];
  const metrics = byId("metrics");
  metrics.replaceChildren();
  for (const [label,value] of entries) {
    node(metrics,"dt",label);
    node(metrics,"dd",value);
  }
}

function redraw() {
  scheduled = 0;
  model = fixture(byId("dataset").value,byId("type").value);
  const baseline = drawChart(standard,model,themes.standard);
  const before = performance.now();
  graph = drawChart(styled,model,style);
  updateMetrics(baseline,performance.now() - before);
  byId("styled-title").textContent = `比較版 · ${preset.selectedOptions[0].textContent}`;
  dataTable();
  byId("selected").textContent = "グラフを選択するか、下のデータ一覧で値を確認できます。";
}
function schedule() {
  if (!scheduled) scheduled = requestAnimationFrame(redraw);
}
for (const key of ["dataset","type","preset"]) {
  byId(key).addEventListener("change", () => {
    if (key === "preset") {
      style = { ...themes[preset.value] };
      showControls();
    }
    schedule();
  });
}
form.addEventListener("submit",(event) => event.preventDefault());
form.addEventListener("input", () => {
  const candidate = {};
  for (const [key, control] of controls) {
    candidate[key] = control.type === "checkbox" ? control.checked : control.type === "number" ? control.valueAsNumber : control.value;
  }
  try {
    style = validateTheme(candidate);
    preset.value = "custom";
    byId("status").textContent = "";
    schedule();
  } catch (error) { byId("status").textContent = error.message; }
});
byId("load").onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    if (file.size > 16384) throw new Error("設定JSONは16 KB以下にしてください。");
    const payload = JSON.parse(await file.text());
    if (payload?.schemaVersion !== 1) throw new Error("設定JSONのバージョンに対応していません。");
    style = validateTheme(payload.style);
    showControls();
    preset.value = "custom";
    schedule();
    byId("status").textContent = "設定を読み込みました。";
  } catch (error) { byId("status").textContent = "設定を読み込めません。 " + error.message; }
};
for (const host of [standard,styled]) {
  host.addEventListener("click",(event) => {
    const mark = event.target.closest("[data-item-id][data-series-id]");
    if (!mark) return;
    for (const element of document.querySelectorAll(".chart-mark-selected")) element.classList.remove("chart-mark-selected");
    for (const element of document.querySelectorAll("[data-item-id][data-series-id]")) {
      if (element.dataset.itemId === mark.dataset.itemId && element.dataset.seriesId === mark.dataset.seriesId) element.classList.add("chart-mark-selected");
    }
    byId("selected").textContent = mark.querySelector("title").textContent;
  });
}
byId("save").onclick = () => download(new Blob([JSON.stringify({ schemaVersion:1, style },null,2)],{type:"application/json"}),"chart-style-v1.json");
for (const type of ["svg","png"]) {
  byId(type).onclick = async () => {
    if (exportBusy) return;
    exportBusy = true;
    byId("png").disabled = byId("svg").disabled = true;
    try {
      if (scheduled) {
        cancelAnimationFrame(scheduled);
        redraw();
      }
      const image = exportChart(styled,graph,style);
      const file = type === "svg" ? new Blob([image.text], {type:"image/svg+xml;charset=utf-8"}) : await pngBlob(image);
      download(file,`chart-design.${type}`);
      byId("status").textContent = `${type.toUpperCase()}を書き出しました。`;
    } catch (error) { byId("status").textContent = error.message; }
    finally { exportBusy = false; byId("png").disabled = byId("svg").disabled = false; }
  };
}
byId("print").onclick = () => window.print();
showControls();
redraw();
