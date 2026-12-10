import {
  CHART_BLOCK_VERSION, MAX_CHART_ITEMS, MAX_CHART_SERIES, chartValidationError, isValidChartNumber,
  normalizeChartBlock
} from "../../src/core.mjs";
import { parseChartBlockLine, replaceChartBlock, splitChartBlocks } from "../../src/memo-adapter.mjs";
import { render } from "../../src/renderer.mjs";

export const SUPPLY_API_VERSION = "0.2.0-preview.1";
export const SNAPSHOT_VERSION = 1;

function record(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateChart(chart) {
  if (!record(chart) || (chart.schemaVersion !== undefined && chart.schemaVersion !== CHART_BLOCK_VERSION)) {
    throw new TypeError("対応するグラフ形式はバージョン1です。");
  }
  if (!Array.isArray(chart.items) || chart.items.length > MAX_CHART_ITEMS
      || !chart.items.every(record) || (chart.appearance !== undefined && !record(chart.appearance))) {
    throw new TypeError("項目またはデザイン設定の形式を確認してください。");
  }
  if (chart.series !== undefined && (!Array.isArray(chart.series) || chart.series.length === 0
      || chart.series.length > MAX_CHART_SERIES || chart.series.some((series) => !record(series)
        || !Array.isArray(series.values) || series.values.length !== chart.items.length
        || !Array.from(series.values).every(isValidChartNumber)))) {
    throw new TypeError("系列の数値を項目ごとに確認してください。");
  }
  const error = chartValidationError(chart);
  if (error) throw new TypeError(error);
  return normalizeChartBlock(structuredClone(chart));
}

export function readChartSnapshot(source) {
  const snapshot = JSON.parse(source);
  if (!record(snapshot) || snapshot.schemaVersion !== SNAPSHOT_VERSION) {
    throw new TypeError("保存設定の形式が未対応です。");
  }
  return validateChart(snapshot.chart);
}

export function writeChartSnapshot(chart) {
  return JSON.stringify({ schemaVersion: SNAPSHOT_VERSION, chart: validateChart(chart) }, null, 2);
}

export function prepareMarkdownCharts(markdown) {
  const original = String(markdown);
  return splitChartBlocks(original).flatMap((block) => {
    if (block.type !== "chart") return [];
    // Adapter offsets use LF. Add the removed CRs before the selected marker.
    const removed = original.matchAll(/\r\n/g);
    let offset = block.start;
    for (const { index } of removed) {
      if (index >= offset) break;
      offset++;
    }
    try {
      const model = validateChart(parseChartBlockLine(block.raw, { normalize: false }));
      const targetId = model.id;
      return [{ model, replace(current, next) {
        if (current !== original) throw new Error("文書が更新されています。読み直してから反映してください。");
        const validated = validateChart(next);
        if (validated.id !== targetId) throw new Error("グラフIDが変わっています。");
        return replaceChartBlock(original, { ...block, start: offset }, validated);
      } }];
    } catch (error) {
      return [{ error: error.message }];
    }
  });
}

/** The caller owns the mount point and saves the snapshots through its own transaction. */
export function mountSuppliedChart(host, initialChart, { editable = false } = {}) {
  let chart = validateChart(initialChart);
  let disposed = false;
  let notifying = false;
  const events = new EventTarget();
  const subscriptions = new AbortController();
  const refresh = () => render(host, chart);
  refresh();
  return {
    snapshot: () => structuredClone(chart),
    update(next) {
      if (disposed) throw new Error("グラフの表示を終了しています。");
      if (!editable) throw new Error("このグラフは閲覧専用です。");
      if (notifying) throw new Error("グラフ変更の通知が終わってから更新してください。");
      const candidate = validateChart(next);
      if (candidate.id !== chart.id) throw new Error("保存済みの対象グラフを選び直してください。");
      if (JSON.stringify(candidate) === JSON.stringify(chart)) return false;
      chart = candidate;
      refresh();
      notifying = true;
      try { events.dispatchEvent(new CustomEvent("change", { detail: candidate })); }
      finally { notifying = false; }
      return true;
    },
    subscribe(listener) {
      if (disposed) throw new Error("グラフの表示を終了しています。");
      if (typeof listener !== "function") throw new TypeError("変更通知の関数を指定してください。");
      const callback = (event) => listener(structuredClone(event.detail));
      events.addEventListener("change", callback, { signal: subscriptions.signal });
      return () => events.removeEventListener("change", callback);
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      subscriptions.abort();
      host.replaceChildren();
    }
  };
}
