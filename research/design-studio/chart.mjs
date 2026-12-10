import { createChartBlock, normalizeChartBlock, resolvePieSeries } from "../../src/core.mjs";
import { render } from "../../src/renderer.mjs";
import { adjustSeriesColor, fonts, validateTheme } from "./themes.mjs";

const namespace = "http://www.w3.org/2000/svg";
let instanceId = 0;

export function addSvg(parent, name, attributes = {}, text) {
  const node = parent.ownerDocument.createElementNS(namespace, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

export function fixture(key = "visitors", kind = "bar") {
  const energy = key === "energy";
  const labels = ["4月", "5月", "6月", "7月", "8月"];
  const columns = energy ? [[98, 107, 121, 165, 183], [76, 82, 94, 120, 145]]
    : [[120, 154, 142, 188, 210], [78, 92, 110, 125, 149]];
  return normalizeChartBlock({
    ...createChartBlock(key), chartType:kind, title:energy ? "月別の使用電力量" : "月別の来館者数",
    unit:energy ? "kWh" : "人", items:labels.map((label, index) => ({ id:`item-${index}`, label })),
    series:columns.map((values, index) => ({
      id:`series-${index}`, name:[energy ? "本館" : "展示室", energy ? "別館" : "体験室"][index],
      color:["#236b50","#5959ab"][index], values
    })),
    appearance:{ showLegend:true, showPoints:true, showValues:true, leftAxisTitle:energy ? "電力量" : "来館者数" }
  });
}

export function dataGeometry(svg) {
  return [...svg.querySelectorAll(".chart-bar,.chart-point,.chart-slice,.chart-line")]
    .map((element) => ["class","data-item-id","data-series-id","x","y","width","height","cx","cy","d","points"]
      .map((attribute) => element.getAttribute(attribute)));
}

function paletteColor(style, index) {
  const color = [style.first, style.second, "#6d4ca0", "#a84b3b", "#497387", "#993d75"][index % 6];
  return adjustSeriesColor(color, style.lightness, style.saturation);
}

function legendSwatch(graphic, entry, x = 0, y = 0) {
  const identity = { "data-legend-swatch":"", "aria-hidden":"true" };
  if (entry.line) {
    return addSvg(graphic, "line", { ...identity, x1:x, x2:x+11, y1:y+5, y2:y+5,
      stroke:entry.fill, "stroke-width":2, ...(entry.dashed ? { "stroke-dasharray":"4 2" } : {}) });
  }
  return addSvg(graphic, "rect", { ...identity, x, y, width:11, height:11, fill:entry.fill });
}

function applyTheme(host, svg, model, style) {
  const id = `design-${++instanceId}`;
  const pie = model.chartType === "pie";
  const figure = host.querySelector("figure");
  const width = Number(svg.getAttribute("width"));
  const height = Number(svg.getAttribute("height"));
  figure.style.setProperty("--chart-ink", style.ink);
  figure.style.setProperty("--chart-paper", style.paper);
  figure.style.setProperty("--chart-padding", `${style.padding}px`);
  figure.style.setProperty("--chart-font", fonts[style.font]);
  svg.setAttribute("font-family", fonts[style.font]);
  const grid = [...svg.querySelectorAll("line")];
  for (const line of grid) {
    line.setAttribute("stroke", style.grid);
    if (!style.gridLines) line.setAttribute("visibility", "hidden");
  }
  if (style.axis && grid.length) {
    const coordinates = grid.map((line) => ["x1","y1","x2","y2"].map((name) => Number(line.getAttribute(name))));
    const x = Math.min(...coordinates.flatMap(([x1,,x2]) => [x1,x2]));
    const yStart = Math.min(...coordinates.flatMap(([,y1,,y2]) => [y1,y2]));
    const yEnd = Math.max(...coordinates.flatMap(([,y1,,y2]) => [y1,y2]));
    const axis = addSvg(svg, "line", { x1:x, y1:yStart, x2:x, y2:yEnd, stroke:style.ink, "stroke-width":1 });
    svg.insertBefore(axis, grid[0]);
  }
  for (const text of svg.querySelectorAll("text")) {
    const dataLabel = text.getAttribute("font-size") === "10" || text.getAttribute("paint-order") === "stroke";
    if (dataLabel && !style.values) text.setAttribute("visibility", "hidden");
    text.setAttribute("font-size", dataLabel ? Math.max(9, style.size - 2) : style.size);
    if (!text.hasAttribute("paint-order")) text.setAttribute("fill", style.ink);
  }

  const defs = addSvg(svg, "defs");
  const fillFor = (index) => {
    const color = paletteColor(style, index);
    if (!style.gradient && !(style.pattern && index % 2)) return color;
    const name = `${id}-shade-${index}`;
    const patterned = style.pattern && index % 2;
    if (patterned && !defs.querySelector(`#${name}`)) {
      const pattern = addSvg(defs, "pattern", { id:name, width:8, height:8, patternUnits:"userSpaceOnUse" });
      addSvg(pattern, "rect", { width:8, height:8, fill:color });
      addSvg(pattern, "path", { d:"M-2 2L2-2M0 8L8 0M6 10L10 6", stroke:style.paper, "stroke-opacity":.6, "stroke-width":1.15 });
    }
    if (patterned) return `url(#${name})`;
    if (!defs.querySelector(`#${name}-gradient`)) {
      const gradient = addSvg(defs, "linearGradient", { id:`${name}-gradient`, x1:"0%", y1:"0%", x2:"0%", y2:"100%" });
      addSvg(gradient, "stop", { offset:"0%", "stop-color":color });
      addSvg(gradient, "stop", { offset:"100%", "stop-color":color, "stop-opacity":.54 });
    }
    return `url(#${name}-gradient)`;
  };
  const filter = style.shadow && addSvg(defs, "filter", { id:`${id}-shadow`, x:"-30%", y:"-30%", width:"160%", height:"165%" });
  if (filter) addSvg(filter, "feDropShadow", { dx:0, dy:2, stdDeviation:2, "flood-color":"#000000", "flood-opacity":.33 });

  const lineSeries = model.chartType === "combo" ? [model.series.findIndex((series) => series.id === model.appearance.comboLineSeriesId)] : model.series.map((_, index) => index);
  const isDashed = (index) => style.line === "dashed" || (style.line === "mixed" && index % 2);
  [...svg.querySelectorAll(".chart-line")].forEach((line, lineIndex) => {
    const index = Math.max(0, lineSeries[lineIndex]);
    line.setAttribute("stroke", paletteColor(style, index));
    line.setAttribute("stroke-width", style.weight);
    line.setAttribute("opacity", style.opacity / 100);
    if (isDashed(index)) line.setAttribute("stroke-dasharray", "7 4");
  });

  const positions = new Map(model.items.map(({ id }, index) => [id, index]));
  const seriesPositions = new Map(model.series.map(({ id }, index) => [id, index]));
  const marks = [...svg.querySelectorAll(".chart-bar,.chart-point,.chart-slice")];
  for (const mark of marks) {
    const index = pie ? positions.get(mark.dataset.itemId) : seriesPositions.get(mark.dataset.seriesId);
    mark.setAttribute("fill", mark.classList.contains("chart-point") ? paletteColor(style, index) : fillFor(index));
    mark.setAttribute("opacity", style.opacity / 100);
    if (style.shadow && !mark.classList.contains("chart-point")) mark.setAttribute("filter", `url(#${id}-shadow)`);
    if (style.emphasis && positions.get(mark.dataset.itemId) === 0) {
      mark.setAttribute("stroke", style.ink);
      mark.setAttribute("stroke-width", 2.2);
      if (pie) mark.setAttribute("stroke-linejoin", "round");
    } else if (pie) mark.setAttribute("stroke", style.paper);
    if (!style.markers && mark.classList.contains("chart-point")) mark.setAttribute("visibility","hidden");
  }
  if (style.note) {
    const noteX = style.notePosition === "end" ? width - 12 : 12;
    const noteY = height - 6;
    addSvg(svg, "text", { x:noteX, y:noteY, fill:style.ink, "font-size":10,
      "text-anchor":style.notePosition === "end" ? "end" : "start" }, style.note);
  }

  const legend = figure.querySelector(".chart-legend");
  const visibleItems = pie
    ? model.items.map((item, index) => ({ ...item, index })).filter(({ label, index }) => label && resolvePieSeries(model).values[index] > 0)
    : model.series.map(({ name }, index) => ({ label:name, index }));
  const legendEntries = legend ? [...legend.children].map((entry, index) => {
    const { label: name, index: actualIndex } = visibleItems[index];
    const line = (model.chartType === "line" || model.chartType === "combo") && lineSeries.includes(actualIndex);
    const dashed = line && isDashed(actualIndex);
    const patterned = !line && style.pattern && actualIndex % 2;
    const descriptor = {
      line, dashed,
      fill:line ? paletteColor(style, actualIndex) : fillFor(actualIndex),
      text:patterned ? `${name}（斜線）` : dashed ? `${name}（破線）` : name,
    };
    const swatch = addSvg(entry.firstElementChild, "svg", { viewBox:"0 0 11 11", "aria-hidden":"true" });
    entry.firstElementChild.style.backgroundColor = "transparent";
    legendSwatch(swatch, descriptor);
    entry.lastElementChild.textContent = descriptor.text;
    return descriptor;
  }) : [];
  if (legend) {
    legend.hidden = !style.legend;
    if (style.legendPosition === "top") figure.insertBefore(legend, svg.parentElement);
  }
  if (style.motion) svg.classList.add("reveal");
  return { svg, legend:style.legend ? legendEntries : [], style };
}

/** Owns only the supplied host; the product renderer computes geometry first. */
export function drawChart(host, source, theme) {
  const style = validateTheme(theme);
  const svg = render(host, source);
  if (!svg) return null;
  if (host.dataset.regionLabel) host.querySelector(".chart-scroll").setAttribute("aria-label", host.dataset.regionLabel);
  return applyTheme(host, svg, normalizeChartBlock(source), style);
}

export function exportChart(host, result) {
  const { svg, legend, style } = result;
  const plot = svg.cloneNode(true);
  plot.classList.remove("reveal");
  plot.removeAttribute("style");
  const p = 12 + style.padding;
  const plotWidth = Number(svg.getAttribute("width"));
  const plotHeight = Number(svg.getAttribute("height"));
  const rows = legend.length;
  const legendAbove = style.legendPosition === "top";
  const top = p + 42;
  const width = plotWidth + p * 2;
  const height = plotHeight + 55 + p * 2 + rows * 18;
  const graphic = host.ownerDocument.createElementNS(namespace, "svg");
  for (const [name, value] of Object.entries({ width,height,viewBox:`0 0 ${width} ${height}`,"font-family":fonts[style.font] })) graphic.setAttribute(name,value);
  const title = host.querySelector(".chart-caption").textContent;
  addSvg(graphic, "title", {}, title);
  addSvg(graphic, "rect", { width,height,fill:style.paper });
  addSvg(graphic, "text", { x:p,y:p+19,fill:style.ink,"font-size":18 }, title);
  const unit = host.querySelector(".chart-unit");
  if (unit) addSvg(graphic, "text", { x:p,y:p+38,fill:style.ink,"font-size":12 }, unit.textContent);
  plot.setAttribute("x",p);
  plot.setAttribute("y", top + (legendAbove ? rows * 18 : 0));
  graphic.append(plot);
  legend.forEach((entry, index) => {
    const y = top + (legendAbove ? 0 : plotHeight + 8) + index * 18;
    legendSwatch(graphic, entry, p, y);
    addSvg(graphic,"text",{x:p+17,y:y+11,fill:style.ink,"font-size":12,"data-legend-label":""},entry.text);
  });
  return { text:new XMLSerializer().serializeToString(graphic), width, height };
}

export function download(blob, name) {
  const anchor = document.createElement("a");
  const href = URL.createObjectURL(blob);
  Object.assign(anchor, { href, download:name });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
}

export async function pngBlob(image, scale = 1) {
  const url = URL.createObjectURL(new Blob([image.text], { type:"image/svg+xml;charset=utf-8" }));
  try {
    const raster = new Image();
    await new Promise((resolve, reject) => {
      raster.onload = resolve;
      raster.onerror = () => reject(new Error("PNG変換に失敗しました。SVGも利用できます。"));
      raster.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.width * scale;
    canvas.height = image.height * scale;
    canvas.getContext("2d").drawImage(raster, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNGを書き出せません。"))));
  } finally { URL.revokeObjectURL(url); }
}
