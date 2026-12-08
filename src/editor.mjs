import {
  CHART_SERIES_COLORS,
  MAX_CHART_ITEMS,
  MAX_CHART_SERIES,
  chartToTsv,
  chartValidationError,
  createChartBlock,
  isValidChartNumber,
  moveChartItem,
  moveChartSeries,
  normalizeChartBlock,
  parseChartTsv,
  replaceChartTable
} from "./core.mjs";
import { render } from "./renderer.mjs";

function add(parent, tag, text) {
  const node = parent.ownerDocument.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

function editingInput(parent, field, value, label, details = {}) {
  const input = add(parent, "input");
  input.type = details.type || "text";
  input.value = value;
  input.dataset.field = field;
  input.setAttribute("aria-label", label);
  if (details.itemId) input.dataset.itemId = details.itemId;
  if (details.seriesId) input.dataset.seriesId = details.seriesId;
  if (field === "value") {
    input.dataset.value = "";
    input.inputMode = "decimal";
    input.spellcheck = false;
  }
  return input;
}

function action(parent, name, symbol, label, disabled = false, ids = {}) {
  const button = add(parent, "button", symbol);
  button.type = "button";
  button.className = "icon-button";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.disabled = disabled;
  Object.assign(button.dataset, { action: name, ...ids });
  return button;
}

function options(select, series, value) {
  select.replaceChildren();
  for (const entry of series) {
    const option = add(select, "option", entry.name);
    option.value = entry.id;
  }
  select.value = value;
}

function applyField(chart, input) {
  const { field, itemId, seriesId } = input.dataset;
  const itemIndex = chart.items.findIndex((item) => item.id === itemId);
  const series = chart.series.find((entry) => entry.id === seriesId);
  const value = input.type === "checkbox" ? input.checked : input.value;
  if (field === "value") series.values[itemIndex] = value;
  else if (field === "label") chart.items[itemIndex].label = value;
  else if (field === "name" || field === "color") series[field] = value;
  else if (field === "title" || field === "unit" || field === "chartType") chart[field] = value;
  else chart.appearance[field] = value;
}

function fillTable(table, chart) {
  table.style.setProperty("--series-count", chart.series.length);
  const head = table.tHead.rows[0];
  const body = table.tBodies[0];
  head.replaceChildren();
  body.replaceChildren();
  add(head, "th", "項目").scope = "col";
  chart.series.forEach((series, index) => {
    const th = add(head, "th");
    th.scope = "col";
    const fields = add(th, "div");
    fields.className = "series-fields";
    editingInput(fields, "color", series.color, `系列 ${index + 1} の色`, { seriesId: series.id, type: "color" });
    editingInput(fields, "name", series.name, `系列 ${index + 1} の名前`, { seriesId: series.id });
    const actions = add(th, "div");
    actions.className = "row-actions";
    const ids = { seriesId: series.id };
    action(actions, "move-series-left", "←", `系列 ${index + 1} を左へ`, index === 0, ids);
    action(actions, "move-series-right", "→", `系列 ${index + 1} を右へ`, index === chart.series.length - 1, ids);
    action(actions, "remove-series", "×", `系列 ${index + 1} を削除`, chart.series.length === 1, ids);
  });
  add(head, "th", "操作").scope = "col";
  chart.items.forEach((item, index) => {
    const row = add(body, "tr");
    row.dataset.itemId = item.id;
    editingInput(add(row, "td"), "label", item.label, `項目 ${index + 1} の名前`, { itemId: item.id });
    chart.series.forEach((series, seriesIndex) => {
      editingInput(add(row, "td"), "value", series.values[index], `項目 ${index + 1}、系列 ${seriesIndex + 1} の値`,
        { itemId: item.id, seriesId: series.id });
    });
    const actions = add(add(row, "td"), "div");
    actions.className = "row-actions";
    const ids = { itemId: item.id };
    action(actions, "move-item-up", "↑", `項目 ${index + 1} を上へ`, index === 0, ids);
    action(actions, "move-item-down", "↓", `項目 ${index + 1} を下へ`, index === chart.items.length - 1, ids);
    action(actions, "remove-item", "×", `項目 ${index + 1} を削除`, chart.items.length === 1, ids);
  });
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function toError(chart) {
  if (!isRecord(chart)) return "グラフのデータ形式が不正です";
  if (chart?.schemaVersion !== undefined && chart.schemaVersion !== 1) return "対応するデータ形式はバージョン1です";
  if (!Array.isArray(chart?.items) || chart.items.length > MAX_CHART_ITEMS
    || (chart.series !== undefined && (!Array.isArray(chart.series) || chart.series.length > MAX_CHART_SERIES))) {
    return "項目は50件まで、系列は3件まで入力できます";
  }
  if (Array.from(chart.items).some((item) => !isRecord(item))
    || (chart.appearance !== undefined && !isRecord(chart.appearance))) return "項目や表示設定の形式が不正です";
  if (chart.series && Array.from(chart.series).some((series) => !isRecord(series) || !Array.isArray(series.values)
    || series.values.length !== chart.items.length || Array.from(series.values).some((value) => !isValidChartNumber(value)))) {
    return "全項目について有限な数値を入力してください";
  }
  return chartValidationError(chart);
}

/** Mount an editor whose controls and preview belong to the supplied root. */
export function mountEditor(root, { initialModel, example, newModel = createChartBlock, createId } = {}) {
  const find = (name) => root.querySelector(`[data-control="${name}"]`);
  const table = find("data");
  const preview = find("preview");
  const message = find("error");
  const tsv = find("tsv");
  const subscribers = new Set();
  const events = new AbortController();
  let idSequence = 0;
  let model;
  let draft;
  let disposed = false;

  const nextId = () => createId?.() || globalThis.crypto?.randomUUID?.() || `demo-${Date.now()}-${++idSequence}`;

  function show(text = "") {
    message.textContent = text;
  }

  function drawSettings() {
    for (const field of root.querySelectorAll("[data-settings] [data-field]")) {
      if (field.type === "checkbox") field.checked = Boolean(draft.appearance[field.dataset.field]);
      else if (field.dataset.field === "pieSeriesId") options(field, model.series, model.appearance.pieSeriesId);
      else if (field.dataset.field === "comboLineSeriesId") options(field, model.series, model.appearance.comboLineSeriesId);
      else field.value = draft[field.dataset.field] ?? draft.appearance[field.dataset.field] ?? "";
    }
    for (const section of root.querySelectorAll("[data-chart-types]")) {
      section.hidden = !section.dataset.chartTypes.split(" ").includes(model.chartType);
    }
    find("secondary-axis").hidden = model.chartType !== "combo" || model.appearance.comboAxisMode !== "dual";
    find("show-values").hidden = model.chartType === "pie" || (model.chartType === "bar"
      && (model.appearance.barMode !== "grouped" || model.appearance.barOrientation === "horizontal"));
    find("stack-totals").hidden = model.chartType !== "bar"
      || model.appearance.barMode !== "stacked" || model.appearance.barOrientation !== "vertical";
    find("add-item").disabled = model.items.length >= MAX_CHART_ITEMS;
    find("add-series").disabled = model.series.length >= MAX_CHART_SERIES;
    find("data-count").textContent = `${model.items.length} 項目 · ${model.series.length} 系列`;
  }

  function commit(candidate, { structural = false, refreshSettings = false } = {}) {
    if (disposed) return { ok: false, error: "エディターは終了済みです" };
    let nextModel;
    let nextDraft;
    let error;
    try {
      const snapshot = structuredClone(candidate);
      error = toError(snapshot);
      if (!error) {
        nextModel = normalizeChartBlock(snapshot, snapshot.id);
        if (structural) nextDraft = structuredClone(nextModel);
      }
    } catch {
      error = "グラフのデータを読み取れません";
    }
    show(error);
    if (error) return { ok: false, error };
    model = nextModel;
    if (structural) {
      draft = nextDraft;
      fillTable(table, model);
    }
    if (structural || refreshSettings) drawSettings();
    render(preview, model);
    for (const subscriber of subscribers) subscriber(structuredClone(model));
    return { ok: true };
  }

  function onInput(event) {
    const input = event.target;
    if (!input.dataset?.field) return;
    if (input.dataset.field === "value") {
      input.toggleAttribute("data-invalid", !isValidChartNumber(input.value));
      input.setAttribute("aria-invalid", String(!isValidChartNumber(input.value)));
    }
    const structuralSetting = ["chartType", "barOrientation", "barMode", "comboAxisMode"].includes(input.dataset.field);
    if (structuralSetting) {
      const candidate = structuredClone(draft);
      applyField(candidate, input);
      if (commit(candidate).ok) draft = candidate;
      drawSettings();
      return;
    }

    applyField(draft, input);
    commit(draft, { refreshSettings: input.dataset.field === "name" });
  }

  function reshape(operation, button) {
    const error = toError(draft);
    if (error) return show(error);
    const candidate = operation(normalizeChartBlock(draft));
    if (!commit(candidate, { structural: true }).ok) return;
    const { action: key, itemId, seriesId } = button.dataset;
    const replacement = [...root.querySelectorAll("[data-action]")].find((entry) =>
      !entry.disabled && entry.dataset.action === key && entry.dataset.itemId === itemId && entry.dataset.seriesId === seriesId);
    const related = [...table.querySelectorAll("input")].find((entry) =>
      (itemId && entry.dataset.itemId === itemId) || (seriesId && entry.dataset.seriesId === seriesId));
    (replacement || related || find(itemId ? "add-item" : "add-series")).focus();
  }

  function importTsv(button) {
    const text = tsv.value;
    if (text.length > 65_536) return show("TSVは65,536文字まで入力できます");
    const result = parseChartTsv(text);
    if (!result.ok) return show(`${result.error.row}行 ${result.error.column}列　${result.error.reason}`);
    reshape((chart) => replaceChartTable(chart, result.table, {
      items: result.table.items.map(nextId),
      series: result.table.series.map(nextId)
    }), button);
  }

  function showTsv() {
    const error = toError(draft);
    if (error) return show(error);
    const chart = normalizeChartBlock(draft);
    const names = [...chart.items.map(({ label }) => label), ...chart.series.map(({ name }) => name)];
    if (names.some((name) => /^(?:[=+\-@]|\u0000)/u.test(name) || name.includes("\0"))) {
      return show("表計算で数式と解釈される項目名・系列名やNUL文字が含まれています");
    }
    try {
      tsv.value = chartToTsv(chart);
      tsv.focus();
      tsv.select();
      show();
    } catch (error) {
      show(error.message);
    }
  }

  function onClick(event) {
    const button = event.target.closest("button[data-action]");
    if (!button || button.disabled || !root.contains(button)) return;
    const { action: key, itemId, seriesId } = button.dataset;
    if (key === "new") {
      commit(newModel(nextId()), { structural: true });
      find("title").focus();
      return;
    }
    if (key === "example") {
      if (example) commit(example(nextId()), { structural: true });
      return;
    }
    if (key === "import-tsv") return importTsv(button);
    if (key === "export-tsv") return showTsv();

    reshape((chart) => {
      const itemIndex = chart.items.findIndex((item) => item.id === itemId);
      const seriesIndex = chart.series.findIndex((series) => series.id === seriesId);
      switch (key) {
        case "add-item":
          chart.items.push({ id: nextId(), label: `項目 ${chart.items.length + 1}` });
          for (const series of chart.series) series.values.push(0);
          return chart;
        case "add-series":
          chart.series.push({ id: nextId(), name: `系列 ${chart.series.length + 1}`,
            color: CHART_SERIES_COLORS[chart.series.length], values: chart.items.map(() => 0) });
          return chart;
        case "remove-item":
          chart.items.splice(itemIndex, 1);
          for (const series of chart.series) series.values.splice(itemIndex, 1);
          return chart;
        case "remove-series":
          chart.series.splice(seriesIndex, 1);
          return chart;
        case "move-item-up":
          return moveChartItem(chart, itemIndex, -1);
        case "move-item-down":
          return moveChartItem(chart, itemIndex, 1);
        case "move-series-left":
          return moveChartSeries(chart, seriesIndex, -1);
        case "move-series-right":
          return moveChartSeries(chart, seriesIndex, 1);
        default:
          return chart;
      }
    }, button);
  }

  const first = commit(initialModel ?? newModel(nextId()), { structural: true });
  if (!first.ok) throw new TypeError(first.error);
  root.addEventListener("input", onInput, { signal: events.signal });
  root.addEventListener("click", onClick, { signal: events.signal });
  return {
    getModel: () => structuredClone(model),
    update: (next) => commit(next, { structural: true }),
    subscribe(listener) {
      if (disposed) return () => {};
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      events.abort();
      subscribers.clear();
      preview.replaceChildren();
    }
  };
}
