import {
  chartCategoryLabels,
  chartDatumDescription,
  chartLabelLayout,
  chartNumericTicks,
  chartSeriesUnit,
  chartDivergingStacks,
  chartValidationError,
  chartValueAxisLayout,
  chartValueLabelLayout,
  chartValueRange,
  chartValueRatio,
  comboAxisRanges,
  comboChartLayout,
  formatChartAxisTitle,
  formatChartStackTotal,
  groupedBarLayout,
  horizontalBarSegments,
  lineChartPoints,
  normalizeChartBlock,
  pieChartSegments,
  resolvePieSeries,
  stackedBarSegments
} from "./core.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const ink = "#18233c";
const muted = "#465670";

function svgNode(parent, name, attributes = {}, text) {
  const element = parent.ownerDocument.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function htmlNode(parent, name, className, text) {
  const element = parent.ownerDocument.createElement(name);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  parent.append(element);
  return element;
}

function labeledItems(chart) {
  return chart.items.map((item, index) => ({ item, index })).filter(({ item }) => item.label);
}

function gridLine(svg, x1, y1, x2, y2, zero = false) {
  svgNode(svg, "line", { x1, y1, x2, y2, stroke: zero ? "#8f9db3" : "#e5eaf2",
    "stroke-width": zero ? 1.4 : 1 });
}

function label(svg, x, y, text, attributes = {}) {
  return svgNode(svg, "text", { x, y, fill: muted, "font-size": 12, ...attributes }, text);
}

function datum(chart, item, series, value, percentage) {
  return chartDatumDescription({ item, series, value, unit: chartSeriesUnit(chart, series), percentage });
}

function drawBars(svg, chart, segments) {
  for (const segment of segments) {
    const { x, y, width, height, item, series, value, percentage } = segment;
    const rect = svgNode(svg, "rect", { class: "chart-bar", x, y, width, height, rx: 2,
      fill: series.color, "data-item-id": item.id, "data-series-id": series.id, "data-chart-value": value });
    svgNode(rect, "title", {}, datum(chart, item, series, value,
      chart.appearance.barMode === "percent-stacked" && chart.chartType === "bar" ? percentage : null));
  }
}

function drawLine(svg, chart, series, points) {
  if (points.length > 1) {
    svgNode(svg, "polyline", { class: "chart-line", points: points.map(({ x, y }) => `${x},${y}`).join(" "),
      fill: "none", stroke: series.color, "stroke-width": 2.5, "stroke-linejoin": "round" });
  }
  if (chart.appearance.showPoints || points.length === 1) {
    for (const point of points) {
      const circle = svgNode(svg, "circle", { class: "chart-point", cx: point.x, cy: point.y, r: 4,
        fill: series.color, "data-item-id": point.id, "data-series-id": series.id });
      svgNode(circle, "title", {}, datum(chart, point, series, point.value, null));
    }
  }
}

function drawValueLabels(svg, entries, bounds) {
  const occupied = [];
  for (const { value, x, tip } of entries) {
    const info = chartValueLabelLayout(value, { ...bounds, x, tip, occupied, hideOnCollision: true });
    if (!info) continue;
    occupied.push(info.box);
    label(svg, info.x, info.y, info.text, { "text-anchor": "middle", fill: ink, "font-size": 10 });
  }
}

function drawVertical(svg, chart, entries) {
  const combo = chart.chartType === "combo";
  const line = chart.chartType === "line";
  const mode = chart.appearance.barMode;
  const stacked = chart.chartType === "bar" && mode !== "grouped";
  const percent = stacked && mode === "percent-stacked";
  const allValues = entries.flatMap(({ index }) => chart.series.map((series) => ({ value: series.values[index] })));
  const ranges = combo ? comboAxisRanges(chart) : null;
  const range = ranges?.leftRange ?? (stacked
    ? stackedBarSegments(chart.items, chart.series, { mode }).range
    : chartValueRange(allValues));
  const axis = chartValueAxisLayout(range, { characterWidth: 9, availableSpace: 210 });
  const dual = ranges?.mode === "dual";
  const rightAxis = dual ? chartValueAxisLayout(ranges.rightRange, { characterWidth: 9, availableSpace: 210 }) : null;
  const left = axis.margin + 11;
  const right = rightAxis ? rightAxis.margin + 9 : 24;
  const width = Math.max(460, left + right + entries.length * Math.max(72, chart.series.length * 27));
  const top = 43;
  const baseline = 248;
  const height = 295;
  const options = { left, right, top, baseline, width };
  fit(svg, width, height, Math.max(310, width - 150));
  const yAt = (value, domain) => baseline - chartValueRatio(value, domain) * (baseline - top);
  const title = formatChartAxisTitle(chart.appearance.leftAxisTitle, percent ? "%" : chart.unit);
  if (title) label(svg, left, 20, chartLabelLayout(title, { maximumWidth: width / 2, maximumLines: 1 }).text, { fill: ink });
  for (const tick of axis.ticks) {
    const y = yAt(tick.value, range);
    gridLine(svg, left, y, width - right, y, tick.value === 0);
    label(svg, left - 8, y + 4, percent ? `${tick.label}%` : tick.label, { "text-anchor": "end" });
  }
  if (rightAxis) {
    const axisTitle = formatChartAxisTitle(chart.appearance.rightAxisTitle, chart.appearance.comboSecondaryUnit);
    if (axisTitle) label(svg, width - right, 20,
      chartLabelLayout(axisTitle, { maximumWidth: width / 2, maximumLines: 1 }).text, { "text-anchor": "end", fill: ink });
    for (const tick of rightAxis.ticks) label(svg, width - right + 8, yAt(tick.value, ranges.rightRange) + 4, tick.label);
  }

  const plotWidth = width - left - right;
  const groupWidth = plotWidth / entries.length;
  const valueLabels = [];
  if (combo) {
    const layout = comboChartLayout(chart, options);
    drawBars(svg, chart, layout.segments);
    drawLine(svg, chart, layout.lineSeries, layout.points);
    valueLabels.push(...layout.segments.map((segment) => ({ value: segment.value, x: segment.x + segment.width / 2, tip: segment.tip })),
      ...layout.points.map((point) => ({ ...point, tip: point.y })));
  } else if (line) {
    for (const series of chart.series) {
      const points = lineChartPoints(entries.map(({ item, index }) => ({ ...item, value: series.values[index] })), width,
        { ...options, left: left + groupWidth / 2, right: right + groupWidth / 2, range });
      drawLine(svg, chart, series, points);
      valueLabels.push(...points.map((point) => ({ ...point, tip: point.y })));
    }
  } else {
    const layout = stacked ? stackedBarSegments(chart.items, chart.series, { ...options, mode })
      : groupedBarLayout(chart.items, chart.series, { ...options, range });
    drawBars(svg, chart, layout.segments);
    if (stacked && chart.appearance.showStackTotals && !percent) {
      for (const group of layout.groups) {
        for (const total of group.totals) {
          const x = left + (group.displayIndex + 0.5) * groupWidth;
          const y = baseline - total.ratio * (baseline - top) + (total.side === "negative" ? 14 : -8);
          label(svg, x, y, formatChartStackTotal(total), { "text-anchor": "middle" });
        }
      }
    }
    if (!stacked) valueLabels.push(...layout.segments.map((segment) => ({
      value: segment.value, x: segment.x + segment.width / 2, tip: segment.tip
    })));
  }
  if (chart.appearance.showValues) drawValueLabels(svg, valueLabels, { left, right: width - right, top: 24, bottom: baseline + 12 });
  chartCategoryLabels(entries.map(({ item }) => item), { plotWidth }).forEach((entry, index) => {
    if (!entry.visible) return;
    const x = left + (index + 0.5) * groupWidth;
    const text = label(svg, x, baseline + 19, "", { "text-anchor": "middle" });
    for (const [row, lineText] of entry.layout.lines.entries()) svgNode(text, "tspan", { x, dy: row * 14 }, lineText);
    if (entry.layout.shortened) svgNode(text, "title", {}, entry.fullText);
  });
}

function drawHorizontal(svg, chart) {
  const mode = chart.appearance.barMode;
  const percent = mode === "percent-stacked";
  const layout = horizontalBarSegments(chart.items, chart.series, { width: 516, left: 104, right: 30, top: 44, rowHeight: 57, mode });
  const { width, height, plotWidth, left, top, groups, range } = layout;
  fit(svg, width, height, 316);
  const title = formatChartAxisTitle(chart.appearance.leftAxisTitle, percent ? "%" : chart.unit);
  if (title) label(svg, left, 16, chartLabelLayout(title, { maximumWidth: plotWidth, maximumLines: 1 }).text, { fill: ink });
  for (const tick of chartNumericTicks(range, { availableSpace: plotWidth, minimumSpacing: 70, maximumCount: 5 })) {
    const x = left + chartValueRatio(tick.value, range) * plotWidth;
    gridLine(svg, x, top, x, height - 18, tick.value === 0);
    label(svg, x, top - 8, percent ? `${tick.label}%` : tick.label, { "text-anchor": "middle" });
  }
  for (const group of groups) {
    const shortened = chartLabelLayout(group.item.label, { maximumWidth: left - 16, maximumLines: 1 });
    const text = label(svg, left - 9, group.y + group.height / 2 + 4, shortened.text, { "text-anchor": "end" });
    if (shortened.shortened) svgNode(text, "title", {}, shortened.fullText);
  }
  drawBars(svg, chart, layout.segments);
}

function drawPie(svg, chart, series, entries) {
  const items = entries.map(({ item, index }) => ({ ...item, value: series.values[index], color: chart.appearance.pieItemColors?.[item.id] }));
  const { segments } = pieChartSegments(items);
  fit(svg, 460, 284, 282);
  const cx = 230;
  const cy = 142;
  const radius = 116;
  if (!segments.length) label(svg, cx, cy, "正の値を入力すると円グラフを表示します", { "text-anchor": "middle" });
  for (const segment of segments) {
    const { startAngle, endAngle, percentage, color, value, id } = segment;
    const attributes = { class: "chart-slice", fill: color, stroke: "white", "stroke-width": 2,
      "data-item-id": id, "data-series-id": series.id };
    const x = (angle) => cx + Math.cos(angle) * radius;
    const y = (angle) => cy + Math.sin(angle) * radius;
    const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
    const path = segments.length === 1
      ? svgNode(svg, "circle", { ...attributes, cx, cy, r: radius })
      : svgNode(svg, "path", { ...attributes,
        d: `M ${cx} ${cy} L ${x(startAngle)} ${y(startAngle)} A ${radius} ${radius} 0 ${largeArc} 1 ${x(endAngle)} ${y(endAngle)} Z` });
    svgNode(path, "title", {}, datum(chart, segment, series, value, percentage));
    const middle = (startAngle + endAngle) / 2;
    if (percentage >= 9 && chart.appearance.pieLabelMode !== "none") {
      const displayValue = chart.appearance.pieLabelMode === "value" ? formatChartStackTotal({ total: value }) : `${Math.round(percentage)}%`;
      label(svg, cx + Math.cos(middle) * radius * 0.66, cy + Math.sin(middle) * radius * 0.66,
        displayValue, { "text-anchor": "middle", "dominant-baseline": "middle", fill: "white",
          stroke: "#17213c", "stroke-width": 2.5, "paint-order": "stroke", "font-weight": 600 });
    }
  }
  return segments;
}

function fit(svg, width, height, minWidth) {
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  svg.style.minWidth = `${minWidth}px`;
}

function addLegend(figure, entries) {
  const list = htmlNode(figure, "ul", "chart-legend");
  list.setAttribute("aria-label", "凡例");
  for (const { color, name } of entries) {
    const item = htmlNode(list, "li", "chart-legend-entry");
    const swatch = htmlNode(item, "span", "chart-swatch");
    swatch.style.backgroundColor = color;
    htmlNode(item, "span", "", name);
  }
}

function addAccessibleData(figure, chart, entries, series, slices) {
  const list = htmlNode(figure, "ul", "chart-accessible-data");
  list.setAttribute("aria-label", "グラフのデータ");
  const percentages = new Map(slices.map((slice) => [slice.id, slice.percentage]));
  for (const { item, index } of entries) {
    for (const entry of series) htmlNode(list, "li", "", datum(
      chart, item, entry, entry.values[index], chart.chartType === "pie" ? percentages.get(item.id) ?? 0 : null
    ));
  }
  if (chart.chartType === "bar" && chart.appearance.barMode === "stacked" && chart.appearance.showStackTotals) {
    for (const total of chartDivergingStacks(chart.items, chart.series).groups) {
      for (const side of total.totals ?? [total]) {
        htmlNode(list, "li", "", `${total.item.label}、${side.labelPrefix || "合計"} ${formatChartStackTotal(side)}`);
      }
    }
  }
}

/** Replace the rendered chart in a caller-owned host. Rendering adds no listeners. */
export function render(host, chartValue) {
  let error;
  let chart;
  try {
    error = chartValidationError(chartValue);
    chart = normalizeChartBlock(chartValue);
  } catch {
    error = "グラフのデータを読み取れません";
    chart = normalizeChartBlock();
  }
  const title = chart.title || "無題のグラフ";
  host.replaceChildren();
  const figure = htmlNode(host, "figure", "chart-figure");
  htmlNode(figure, "figcaption", "chart-caption", title);
  if (chart.unit) htmlNode(figure, "p", "chart-unit", `単位 ${chart.unit}`);
  if (error) {
    htmlNode(figure, "p", "chart-empty", error);
    return null;
  }
  const entries = labeledItems(chart);
  if (!entries.length) {
    htmlNode(figure, "p", "chart-empty", "項目名を入力するとグラフを表示します");
    return null;
  }
  const scroller = htmlNode(figure, "div", "chart-scroll");
  scroller.tabIndex = 0;
  scroller.setAttribute("role", "region");
  scroller.setAttribute("aria-label", "グラフ表示");
  const svg = svgNode(scroller, "svg", { role: "img", "aria-label": title, "font-family": "system-ui, sans-serif" });
  svgNode(svg, "title", {}, title);
  const pieSeries = chart.chartType === "pie" ? resolvePieSeries(chart) : null;
  const series = pieSeries ? [pieSeries] : chart.series;
  let slices = [];
  if (pieSeries) {
    slices = drawPie(svg, chart, pieSeries, entries);
  } else if (chart.chartType === "bar" && chart.appearance.barOrientation === "horizontal") {
    drawHorizontal(svg, chart);
  } else {
    drawVertical(svg, chart, entries);
  }
  if (chart.appearance.showLegend) addLegend(figure, pieSeries
    ? slices.map((slice) => ({ color: slice.color, name: slice.label })) : series);
  addAccessibleData(figure, chart, entries, series, slices);
  return svg;
}
