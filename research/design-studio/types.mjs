import { chartNumericTicks, chartValueRange, chartValueRatio, resolvePieSeries } from "../../src/core.mjs";
import { addSvg, drawChart, fixture } from "./chart.mjs";
import { themes } from "./themes.mjs";

const host = document.getElementById("preview");
const table = document.getElementById("data-table");
const kind = document.getElementById("kind");
const method = document.getElementById("method");
const temperatures = [19.2,21.5,23.7,28.2,30.1];

function showTable(headings, rows) {
  const element = document.createElement("table");
  const heading = element.createTHead().insertRow();
  for (const text of headings) {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = text;
    heading.append(cell);
  }
  const body = element.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    for (const value of values) row.insertCell().textContent = value;
  }
  table.replaceChildren(element);
}

function scatter() {
  const chart = fixture("energy");
  const series = chart.series[0];
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 460 296");
  svg.setAttribute("width","460");
  svg.setAttribute("height","296");
  svg.setAttribute("role","img");
  svg.setAttribute("aria-label","平均気温と本館の月別電力量");
  const xDomain = [15,35];
  const yRange = chartValueRange(series.values.map((value) => ({ value })));
  const x = (value) => 64 + (value - xDomain[0]) / (xDomain[1] - xDomain[0]) * 355;
  const y = (value) => 248 - chartValueRatio(value,yRange) * 205;
  addSvg(svg,"title",{},"平均気温と本館の月別電力量");
  for (const { value,label } of chartNumericTicks(yRange,{maximumCount:5})) {
    addSvg(svg,"line",{x1:64,x2:419,y1:y(value),y2:y(value),stroke:"#ced8dc"});
    addSvg(svg,"text",{x:54,y:y(value)+4,"text-anchor":"end","font-size":12},label);
  }
  for (const value of [15,20,25,30,35]) {
    addSvg(svg,"line",{x1:x(value),x2:x(value),y1:42,y2:248,stroke:"#e0e8e4"});
    addSvg(svg,"text",{x:x(value),y:265,"text-anchor":"middle","font-size":12},value);
  }
  addSvg(svg,"text",{x:64,y:25,"font-size":13},"月別電力量（kWh）");
  addSvg(svg,"text",{x:240,y:286,"text-anchor":"middle","font-size":13},"平均気温（°C）");
  series.values.forEach((value,index) => {
    const point = addSvg(svg,"circle",{cx:x(temperatures[index]),cy:y(value),r:5,fill:"#236b50"});
    addSvg(point,"title",{},`${chart.items[index].label}・${temperatures[index]} °C・${value} kWh`);
    addSvg(svg,"text",{x:x(temperatures[index])+8,y:y(value)-5,"font-size":12},chart.items[index].label);
  });
  const figure = document.createElement("figure");
  figure.className = "chart-figure";
  const scroll = document.createElement("div");
  scroll.className = "chart-scroll";
  scroll.append(svg);
  figure.append(scroll);
  host.replaceChildren(figure);
  method.textContent = "気温の実数間隔を横軸に取り、月ごとの電力量を重ねます。試作データです。";
  showTable(["月","平均気温（°C）","電力量（kWh）"],chart.items.map(({ label },index) => [label,temperatures[index],series.values[index]]));
}

function area() {
  const chart = fixture("visitors","line");
  const { svg } = drawChart(host,chart,themes.standard);
  const grid = [...svg.querySelectorAll("line")];
  const zero = grid.find((line) => line.getAttribute("stroke-width") === "1.4");
  const baseline = Number(zero.getAttribute("y1"));
  for (const line of svg.querySelectorAll(".chart-line")) {
    const points = line.getAttribute("points").split(" ");
    const first = points[0].split(",")[0];
    const last = points.at(-1).split(",")[0];
    const area = addSvg(svg,"polygon",{
      points:`${first},${baseline} ${points.join(" ")} ${last},${baseline}`,
      fill:line.getAttribute("stroke"),"fill-opacity":.20
    });
    svg.insertBefore(area,svg.querySelector(".chart-line"));
  }
  method.textContent = "既存の折れ線と同じ座標を使う非積み上げ面です。色の重なりは合計を意味しません。";
  showTable(["月",...chart.series.map(({ name }) => name+"（人）")],chart.items.map(({ label },index) =>
    [label,...chart.series.map(({ values }) => values[index])]));
}

function donut() {
  const chart = fixture("visitors","pie");
  const { svg } = drawChart(host,chart,themes.business);
  const series = resolvePieSeries(chart);
  const total = series.values.reduce((a,b) => a+b,0);
  const circle = addSvg(svg,"circle",{cx:230,cy:142,r:53,fill:themes.business.paper,"aria-hidden":"true"});
  circle.style.pointerEvents = "none";
  addSvg(svg,"text",{x:230,y:145,"text-anchor":"middle",fill:themes.business.ink,"font-size":16},`${total} 人`);
  method.textContent = "円グラフと同じ扇形の角度を使います。中央は表示系列の合計、外周は項目別の割合です。";
  showTable(["月","人数（人）","割合（%）"],chart.items.map(({ label },index) =>
    [label,series.values[index],(100*series.values[index]/total).toFixed(1)]));
}
function bars(orientation, stacked, percentage = false) {
  const chart = fixture("visitors", "bar");
  const original = chart.series.map(({ values }) => values.slice());
  const totals = chart.items.map((_, index) => original.reduce((sum, values) => sum + values[index], 0));
  chart.appearance.barOrientation = orientation;
  chart.appearance.barMode = stacked ? "stacked" : "grouped";
  chart.appearance.showStackTotals = stacked && !percentage;
  if (percentage) {
    chart.unit = "%";
    chart.title = "月別の来館者構成比";
    chart.appearance.leftAxisTitle = "各月内の構成比";
    chart.series.forEach((series, column) => {
      series.values = original[column].map((value, index) => 100 * value / totals[index]);
    });
  }
  drawChart(host, chart, themes.business);
  method.textContent = percentage
    ? "合計が正のサンプルです。各月の合計を100%とし、表に人数と構成比を併記します。"
    : stacked ? "各月の人数を系列別に積み上げ、合計と内訳を表示します。"
      : "項目名を縦に並べ、人数を共通の横軸で比較します。";
  const headings = ["月", ...chart.series.map(({ name }) => name + "（人）")];
  if (percentage) headings.push(...chart.series.map(({ name }) => name + "（%）"));
  showTable(headings, chart.items.map(({ label }, index) => {
    const row = [label, ...original.map((values) => values[index])];
    if (percentage) row.push(...chart.series.map(({ values }) => values[index].toFixed(1)));
    return row;
  }));
}

const draw = {
  scatter, area, donut,
  horizontal:() => bars("horizontal", false),
  stacked:() => bars("vertical", true),
  percent:() => bars("vertical", true, true),
};
kind.onchange = () => draw[kind.value]();
draw[kind.value]();
