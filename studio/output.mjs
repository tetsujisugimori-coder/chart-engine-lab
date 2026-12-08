import { render } from "../src/renderer.mjs";

export function graphic(model) {
  const ns = "http://www.w3.org/2000/svg";
  const host = document.createElement("div");
  const plot = render(host, model);
  if (!plot) throw new Error("プレビューにグラフを表示してから出力してください。");
  const add = (parent, tag, attributes, text) => {
    const node = document.createElementNS(ns, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  };
  const width = Number(plot.getAttribute("width")) + 40;
  const plotHeight = Number(plot.getAttribute("height"));
  const title = host.querySelector("figcaption").textContent;
  const unit = host.querySelector(".chart-unit")?.textContent;
  const legend = [...host.querySelectorAll(".chart-legend-entry")].map((li) => ({
    color: li.firstElementChild.style.backgroundColor, label: li.lastElementChild.textContent
  }));
  const measure = document.createElement("canvas").getContext("2d");
  const wrap = (text, size, space) => {
    measure.font = `${size}px system-ui`;
    const lines = [""];
    for (const char of text) {
      if (char === "\n") lines.push("");
      else {
        const last = lines.length - 1;
        if (lines[last] && measure.measureText(lines[last] + char).width > space) lines.push(char);
        else lines[last] += char;
      }
    }
    return lines;
  };
  const titleLines = wrap(title, 24, width - 40);
  const unitLines = unit ? wrap(unit, 13, width - 40) : [];
  const legendColumns = Math.max(1, Math.floor((width - 40) / 150));
  const legendWidth = (width - 40) / legendColumns;
  const legendGroups = [];
  for (let index = 0; index < legend.length; index += legendColumns) {
    legendGroups.push(legend.slice(index, index + legendColumns).map(({ color, label }) => ({
      color, lines: wrap(label, 13, legendWidth - 24)
    })));
  }
  const legendHeights = legendGroups.map((group) => 8 + 17 * Math.max(...group.map(({ lines }) => lines.length)));
  const top = 20 + titleLines.length * 30 + unitLines.length * 18;
  const height = top + plotHeight + legendHeights.reduce((sum, value) => sum + value, 0) + 20;
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("font-family", "system-ui, sans-serif");
  add(svg, "title", {}, title);
  add(svg, "rect", { width, height, fill: "#ffffff" });
  titleLines.forEach((line, index) => add(svg, "text", { x: 20, y: 37 + index * 30, "font-size": 24, fill: "#18233c" }, line));
  unitLines.forEach((line, index) => add(svg, "text", { x: 20, y: 36 + titleLines.length * 30 + index * 18, "font-size": 13, fill: "#465670" }, line));
  plot.removeAttribute("style");
  plot.setAttribute("x", 20);
  plot.setAttribute("y", top);
  svg.append(plot);
  let legendY = top + plotHeight + 9;
  for (const [row, group] of legendGroups.entries()) {
    group.forEach(({ color, lines }, index) => {
      const x = 20 + index * legendWidth;
      add(svg, "rect", { x, y: legendY, width: 10, height: 10, rx: 2, fill: color });
      lines.forEach((line, part) => add(svg, "text", {
        x: x + 16, y: legendY + 10 + part * 17, "font-size": 13, fill: "#18233c"
      }, line));
    });
    legendY += legendHeights[row];
  }
  return { text: new XMLSerializer().serializeToString(svg), width, height };
}

export async function pngBlob(image, scale) {
  const width = image.width * scale, height = image.height * scale;
  if (width > 8192 || height > 8192 || width * height > 16000000) {
    throw new Error("画像が大きすぎます。1倍またはSVGを選ぶか、グラフの項目を減らしてください。");
  }
  const url = URL.createObjectURL(new Blob([image.text], { type: "image/svg+xml;charset=utf-8" }));
  const element = new Image();
  try {
    await new Promise((resolve, reject) => {
      element.onload = resolve;
      element.onerror = () => reject(new Error("PNG用の画像を読み取れません。SVGで出力できます。"));
      element.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(element, 0, 0, width, height);
    return await new Promise((resolve, reject) => canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("PNGを作成できません。SVGで出力できます。"));
    }, "image/png"));
  } finally { URL.revokeObjectURL(url); }
}

export function download(name, file) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
