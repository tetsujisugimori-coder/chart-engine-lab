import { chartValidationError, normalizeChartBlock, CHART_BLOCK_VERSION } from "../../src/core.mjs";
import { splitChartBlocks } from "../../src/memo-adapter.mjs";
import { drawChart } from "./chart.mjs";
import { themes, validateTheme } from "./themes.mjs";

export const previewApiVersion = "0.1.0";

export function mountChart(host, initialChart, initialTheme = themes.standard) {
  let model;
  let currentTheme = validateTheme(initialTheme);
  let disposed = false;
  const changes = new EventTarget();
  const subscriptions = new AbortController();
  function update(next, theme = currentTheme) {
    if (disposed) throw new Error("Chartを終了しました。");
    const error = next?.schemaVersion !== CHART_BLOCK_VERSION ? "対応するChartデータ形式はバージョン1です。" : chartValidationError(next);
    if (error) throw new TypeError(error);
    const snapshot = normalizeChartBlock(structuredClone(next),next.id);
    const style = validateTheme(theme);
    drawChart(host,snapshot,style);
    model = snapshot;
    currentTheme = style;
    changes.dispatchEvent(new CustomEvent("chartchange",{ detail:structuredClone(model) }));
  }
  update(initialChart);
  return {
    getModel:() => structuredClone(model),
    update,
    setTheme:(theme) => update(model,theme),
    subscribe(listener) {
      if (disposed) throw new Error("Chartを終了しました。");
      changes.addEventListener("chartchange",listener,{ signal:subscriptions.signal });
      return () => changes.removeEventListener("chartchange",listener);
    },
    destroy() {
      if (disposed) return;
      disposed = true;
      subscriptions.abort();
      host.replaceChildren();
    }
  };
}

export function chartsFromMarkdown(source) {
  return splitChartBlocks(source).filter(({ type }) => type === "chart").map(({ chart }) => chart);
}
