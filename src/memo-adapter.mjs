// Extracted Markdown adapter. See docs/migration-ledger.json.
import { chartValidationError, normalizeChartBlock } from "./core.mjs";
import { scanFencedLines } from "./markdown-fence.mjs";

const CHART_BLOCK_PATTERN = /^\s*<!-- memo-nexus:chart-block:([0-9a-f]+) -->\s*$/i;
const IMAGE_BLOCK_START = "<!-- memo-nexus:image-block -->";
const IMAGE_BLOCK_END = "<!-- /memo-nexus:image-block -->";

function utf8ToHex(value) {
  return Array.from(new TextEncoder().encode(String(value))).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToUtf8(value) {
  const source = String(value || "");
  if (!source || source.length % 2 !== 0 || /[^0-9a-f]/i.test(source)) throw new Error("グラフブロックのデータ形式が不正です");
  const bytes = new Uint8Array(source.length / 2);
  for (let index = 0; index < source.length; index += 2) bytes[index / 2] = Number.parseInt(source.slice(index, index + 2), 16);
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

function serializeChartBlock(chart) {
  const error = chartValidationError(chart);
  if (error) throw new Error(error);
  return `<!-- memo-nexus:chart-block:${utf8ToHex(JSON.stringify(normalizeChartBlock(chart, chart && chart.id)))} -->`;
}

function parseChartBlockLine(line, { normalize = true } = {}) {
  const match = String(line || "").match(CHART_BLOCK_PATTERN);
  if (!match) return null;
  try {
    const source = JSON.parse(hexToUtf8(match[1]));
    return normalize ? normalizeChartBlock(source) : source;
  } catch (error) {
    return null;
  }
}

function splitChartBlocks(markdown) {
  const source = String(markdown || "").replace(/\r\n?/g, "\n");
  const lines = source.split("\n");
  const offsets = [];
  let offset = 0;
  lines.forEach((line, index) => { offsets.push(offset); offset += line.length + (index < lines.length - 1 ? 1 : 0); });
  const segments = [];
  let textStart = 0;
  const fencedLines = scanFencedLines(source).lines;
  let inImageBlock = false;
  const pushText = (end) => { if (end > textStart) segments.push({ type: "text", text: source.slice(textStart, end), start: textStart, end }); };
  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (fencedLines[index]?.code) return;
    if (trimmed === IMAGE_BLOCK_START) { inImageBlock = true; return; }
    if (trimmed === IMAGE_BLOCK_END) { inImageBlock = false; return; }
    if (inImageBlock) return;
    const chart = parseChartBlockLine(line);
    if (!chart) return;
    const start = offsets[index];
    const end = index < lines.length - 1 ? start + line.length + 1 : source.length;
    pushText(start);
    segments.push({ type: "chart", chart, start, end, raw: source.slice(start, end).replace(/\n$/, "") });
    textStart = end;
  });
  pushText(source.length);
  return segments.length ? segments : [{ type: "text", text: source, start: 0, end: source.length }];
}

function insertChartBlock(markdown, selectionStart, selectionEnd, chart) {
  const source = String(markdown || "");
  const requestedStart = Math.min(source.length, Math.max(0, Number(selectionStart) || 0));
  const requestedEnd = Math.min(source.length, Math.max(requestedStart, Number(selectionEnd) || requestedStart));
  const existing = splitChartBlocks(source).filter((segment) => segment.type === "chart");
  const boundary = (position) => existing.find((block) => position > block.start && position < block.end)?.end ?? position;
  const start = boundary(requestedStart);
  const end = Math.max(start, boundary(requestedEnd));
  const marker = serializeChartBlock(chart);
  const prefix = start > 0 && source[start - 1] !== "\n" ? "\n" : "";
  const suffix = end < source.length && source[end] !== "\n" ? "\n" : "";
  const insertedText = `${prefix}${marker}${suffix}`;
  return { value: `${source.slice(0, start)}${insertedText}${source.slice(end)}`, selectionStart: start + insertedText.length, selectionEnd: start + insertedText.length, insertedText };
}

function replaceChartBlock(markdown, block, chart) {
  const source = String(markdown || "");
  if (!block || block.type !== "chart" || source.slice(block.start, block.start + block.raw.length) !== block.raw) throw new Error("グラフブロックが変更されたため更新できませんでした");
  return `${source.slice(0, block.start)}${chart ? serializeChartBlock(chart) : ""}${source.slice(block.start + block.raw.length)}`;
}

function chartBlockPlainText(markdown) {
  return splitChartBlocks(markdown).map((segment) => segment.type === "text"
    ? segment.text
    : [segment.chart.title, segment.chart.unit, ...segment.chart.items.flatMap((item, itemIndex) => [item.label, ...segment.chart.series.map((series) => String(series.values[itemIndex]))])].filter(Boolean).join(" ")).join("");
}


export { chartBlockPlainText, insertChartBlock, parseChartBlockLine, replaceChartBlock, serializeChartBlock, splitChartBlocks };
