import { CHART_BLOCK_VERSION, MAX_CHART_ITEMS, MAX_CHART_SERIES, CHART_SERIES_COLORS,
  chartValidationError, chartFileRows, createChartBlock, normalizeChartBlock,
  moveChartItem, moveChartSeries } from "../src/core.mjs";

export const chartTypes = {
  bar: ["棒グラフ", "月ごとやグループごとの大きさを比べる"],
  line: ["折れ線グラフ", "時間に沿って増減を見る"],
  pie: ["円グラフ", "ひとつの系列の内訳を割合で見る"],
  combo: ["複合グラフ", "棒と線で異なる動きを見比べる"]
};

export function sample(type = "bar") {
  const names = type === "pie" ? ["展示", "体験", "案内", "その他"] : ["4月", "5月", "6月", "7月", "8月"];
  const values = type === "pie" ? [[42, 28, 20, 10]] : [[120, 154, 142, 188, 210], [78, 92, 110, 125, 149]];
  return normalizeChartBlock({
    ...createChartBlock("visitor-example"), chartType: type,
    title: type === "pie" ? "来館目的の内訳" : "月別の来館者数", unit: "人",
    items: names.map((label, index) => ({ id: `item-${index}`, label })),
    series: values.map((column, index) => ({
      id: `series-${index}`, name: type === "pie" ? "来館目的" : ["展示室", "体験室"][index],
      color: ["#175f51", "#526ad4"][index], values: column
    })),
    appearance: { showLegend: true, showValues: true, leftAxisTitle: type === "pie" ? "" : "来館者数" }
  });
}

const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const named = (value) => typeof value === "string" && !!value.trim() && !value.includes("\0");
const validId = (value) => named(value) && value.trim() === value;
const decimal = /^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:e[+-]?[0-9]+)?$/i;

export function readCell(value, numeric) {
  const input = String(value).trim();
  if (!numeric && named(input)) return input.replace(/\r\n?/g, "\n");
  if (!numeric) throw new Error("名前が空欄か、使用できない文字が含まれます。名前を入力してください。");
  if (decimal.test(input) && Number.isFinite(Number(input))) return Number(input);
  throw new Error("半角の数値を入力してください。例  −12.5 は -12.5、120人 は 120 と入力します。");
}

export function editCell(model, row, column, value) {
  let cell;
  try { cell = readCell(value, row > 0 && column > 0); }
  catch (error) {
    const label = row === 0 ? `列${column}の系列名` : column === 0 ? `行${row}の項目名` : `${model.items[row - 1].label}・${model.series[column - 1].name}`;
    throw new Error(`${label}  ${error.message}`);
  }
  if (row === 0) model.series[column - 1].name = cell;
  else if (column === 0) model.items[row - 1].label = cell;
  else {
    if (model.chartType === "pie" && cell < 0) {
      const label = `${model.items[row - 1].label}・${model.series[column - 1].name}`;
      throw new Error(`${label}  円グラフでは0以上を入力するか、棒または折れ線に変更してください。`);
    }
    model.series[column - 1].values[row - 1] = cell;
  }
}

export function validateModel(model) {
  if (!object(model) || model.type !== "chart" || model.schemaVersion !== CHART_BLOCK_VERSION) {
    throw new Error("ChartのJSON（schemaVersion 1）を選んでください。");
  }
  const { items, series, chartType } = model;
  if (!validId(model.id) || !Object.hasOwn(chartTypes, chartType) ||
      !Array.isArray(items) || items.length === 0 || items.length > MAX_CHART_ITEMS ||
      !Array.isArray(series) || series.length === 0 || series.length > MAX_CHART_SERIES) {
    throw new Error("グラフの識別子、種類、項目数（1〜50）、系列数（1〜3）を確認してください。");
  }
  const itemIds = new Set();
  const seriesIds = new Set();
  for (const [index, item] of items.entries()) {
    if (!object(item) || !validId(item.id) || itemIds.has(item.id) || typeof item.label !== "string" || item.label.includes("\0")) {
      throw new Error(`項目${index + 1}の名前と重複しない識別子を確認してください。`);
    }
    itemIds.add(item.id);
  }
  for (const [index, entry] of series.entries()) {
    if (!object(entry) || !validId(entry.id) || seriesIds.has(entry.id) || !named(entry.name)
        || !Array.isArray(entry.values) || entry.values.length !== items.length
        || !entry.values.every(Number.isFinite)) {
      throw new Error(`系列${index + 1}の名前、識別子、項目数分の有限な数値を確認してください。`);
    }
    seriesIds.add(entry.id);
  }
  const error = chartValidationError(model);
  if (error) throw new Error(error);
  return normalizeChartBlock(model);
}

export function parseJson(text) {
  let model;
  try { model = JSON.parse(text.replace(/^\uFEFF/, "")); }
  catch { throw new Error("JSONを読み取れません。Chartから保存したJSONファイルを選んでください。"); }
  return validateModel(model);
}

export function makeHistory(initial) {
  let versions = [validateModel(initial)];
  let cursor = 0;
  let saved = JSON.stringify(versions[0]);
  return {
    get model() { return versions[cursor]; },
    get dirty() { return saved !== JSON.stringify(versions[cursor]); },
    get canUndo() { return cursor > 0; },
    get canRedo() { return cursor + 1 < versions.length; },
    apply(next) {
      const validated = validateModel(next);
      if (JSON.stringify(validated) === JSON.stringify(versions[cursor])) return false;
      versions = [...versions.slice(Math.max(0, cursor - 98), cursor + 1), validated];
      cursor = versions.length - 1;
      return true;
    },
    undo() { if (cursor > 0) cursor--; },
    redo() { if (cursor < versions.length - 1) cursor++; },
    markSaved() { saved = JSON.stringify(versions[cursor]); }
  };
}

function nextId(entries, prefix) {
  let n = 1;
  while (entries.some(({ id }) => id === `${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

function available(entries, prefix, field) {
  let n = 1;
  while (entries.some((entry) => entry[field] === `${prefix} ${n}`)) n++;
  return `${prefix} ${n}`;
}

export function reshape(model, target, action, index) {
  const isRow = target === "row";
  const list = isRow ? model.items : model.series;
  if (action === "add") {
    if (list.length >= (isRow ? MAX_CHART_ITEMS : MAX_CHART_SERIES)) throw new Error("これ以上追加できません。");
    if (isRow) {
      model.items.push({ id: nextId(list, "row"), label: available(list, "項目", "label") });
      for (const entry of model.series) entry.values.push(0);
    } else {
      model.series.push({ id: nextId(list, "col"), name: available(list, "系列", "name"),
        color: CHART_SERIES_COLORS.find((color) => !list.some((entry) => entry.color === color)) ?? CHART_SERIES_COLORS[0],
        values: model.items.map(() => 0) });
    }
  } else if (action === "delete") {
    if (list.length <= (!isRow && model.chartType === "combo" ? 2 : 1)) {
      throw new Error("グラフの種類に必要な行・列を残してください。");
    }
    list.splice(index, 1);
    if (isRow) for (const entry of model.series) entry.values.splice(index, 1);
  } else {
    const move = isRow ? moveChartItem : moveChartSeries;
    return move(model, index, action === "up" ? -1 : 1);
  }
  return model;
}

export function rectCells(start, end = start) {
  return { top: Math.min(start.row, end.row), bottom: Math.max(start.row, end.row),
    left: Math.min(start.column, end.column), right: Math.max(start.column, end.column) };
}

export function cellText(model, row, column) {
  if (row === 0) return column ? model.series[column - 1].name : "項目";
  return column ? String(model.series[column - 1].values[row - 1]) : model.items[row - 1].label;
}

export function selectedRows(model, range) {
  return Array.from({ length: range.bottom - range.top + 1 }, (_, row) =>
    Array.from({ length: range.right - range.left + 1 }, (_, column) =>
      cellText(model, row + range.top, column + range.left)));
}

export function parseTable(source, delimiter) {
  const text = source.replace(/^\uFEFF/, "");
  if (!text.length || text.includes("\0") || text.length > 262144) throw new Error("空の表、NULを含む表、または文字数上限を超える表は読み込めません。");
  const rows = [];
  let row = [], field = "", quoted = false, closed = false;
  const endField = () => { row.push(field); field = ""; closed = false; };
  const endRow = () => { endField(); rows.push(row); row = []; };
  for (let position = 0; position < text.length; position++) {
    const char = text[position];
    if (quoted) {
      if (char === '"' && text[position + 1] === '"') { field += '"'; position++; }
      else if (char === '"') { quoted = false; closed = true; }
      else field += char;
    } else if (char === delimiter) endField();
    else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[position + 1] === "\n") position++;
      endRow();
    } else if (closed || (char === '"' && field)) throw new Error(`${rows.length + 1}行目・${row.length + 1}列目の引用符を修正してください。`);
    else if (char === '"') quoted = true;
    else field += char;
  }
  if (quoted) throw new Error(`${rows.length + 1}行目・${row.length + 1}列目の閉じ引用符がありません。`);
  if (row.length || field || closed) endRow();
  if (!rows.length || rows.some((entry) => entry.length !== rows[0].length)) {
    const index = rows.findIndex((entry) => entry.length !== rows[0].length);
    throw new Error(index < 0 ? "データ行を入力してください。" : `${index + 1}行目の列数を1行目に合わせてください。`);
  }
  return rows;
}

export function replaceTable(model, rows) {
  if (rows.length < 2 || rows.length > MAX_CHART_ITEMS + 1 || rows[0].length < 2 || rows[0].length > MAX_CHART_SERIES + 1) {
    throw new Error("1行目に系列名、1列目に項目名を置き、1〜50項目・1〜3系列に収めてください。");
  }
  while (model.items.length < rows.length - 1) reshape(model, "row", "add");
  model.items.length = rows.length - 1;
  while (model.series.length < rows[0].length - 1) reshape(model, "column", "add");
  model.series.length = rows[0].length - 1;
  for (const entry of model.series) entry.values.length = model.items.length;
  pasteCells(model, rows, { row: 0, column: 0 });
  return model;
}

export function pasteCells(model, rows, start) {
  if (start.row + rows.length > model.items.length + 1 || start.column + rows[0].length > model.series.length + 1) {
    throw new Error("貼り付け先が表からはみ出します。行・列を先に追加するか、ファイル操作で表全体を取り込んでください。");
  }
  for (const [row, entry] of rows.entries()) {
    for (const [column, value] of entry.entries()) {
      const r = start.row + row, c = start.column + column;
      if (r || c) editCell(model, r, c, value);
    }
  }
}

export function assertSafeTable(rows, range = { top: 0, left: 0 }) {
  for (const [row, entries] of rows.entries()) {
    for (const [column, value] of entries.entries()) {
      if (row + range.top !== 0 && column + range.left !== 0) continue;
      if (/^[\s\uFEFF]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value)) {
        throw new Error("表計算ソフトで数式になる可能性がある項目名・系列名です。名前の先頭を変更するか、JSONで保存してください。");
      }
    }
  }
}

export function writeTable(rows, delimiter) {
  return rows.map((row) => row.map((value) => {
    const text = String(value);
    return text.includes(delimiter) || /["\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  }).join(delimiter)).join("\r\n");
}

export function exportTable(model, delimiter) {
  const rows = chartFileRows(model);
  assertSafeTable(rows);
  return "\uFEFF" + writeTable(rows, delimiter);
}
