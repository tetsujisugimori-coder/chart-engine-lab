import { mountEditor } from "../src/editor.mjs";
import { createChartBlock } from "../src/core.mjs";

function sampleChart(id) {
  const labels = ["4月", "5月", "6月", "7月", "8月"];
  return {
    ...createChartBlock(id),
    title: "月別の来館者数",
    unit: "人",
    items: labels.map((label, index) => ({ id: `${id}-item-${index + 1}`, label })),
    series: [
      { id: `${id}-series-1`, name: "展示室", color: "#5143d3", values: [120, 154, 142, 188, 210] },
      { id: `${id}-series-2`, name: "体験室", color: "#16847a", values: [78, 92, 110, 125, 149] }
    ],
    appearance: { barMode: "grouped", barOrientation: "vertical", showLegend: true, showValues: true }
  };
}

mountEditor(document.querySelector("#chart-editor"), {
  initialModel: sampleChart("visitor-example"),
  example: sampleChart
});
