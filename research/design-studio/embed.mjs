import { serializeChartBlock } from "../../src/memo-adapter.mjs";
import { mountChart, chartsFromMarkdown, previewApiVersion } from "./api.mjs";
import { fixture } from "./chart.mjs";
import { themes } from "./themes.mjs";

const byId = (id) => document.getElementById(id);
const markdown = `## 独立したChart\n\n${serializeChartBlock(fixture("energy","line"))}\n`;
const left = mountChart(byId("left"),fixture(),themes.business);
const right = mountChart(byId("right"),chartsFromMarkdown(markdown)[0],themes.technical);
let web = false;
byId("status").textContent = `試作API ${previewApiVersion} · 2件を表示しました。`;
for (const [name, instance] of [["左",left],["右",right]]) {
  instance.subscribe(({ detail }) => {
    byId("status").textContent = `${name}・${detail.title}を更新しました。`;
  });
}
byId("update").onclick = () => {
  const incoming = left.getModel();
  incoming.series[0].values[1] += 10;
  left.update(incoming);
};
byId("theme").onclick = () => {
  web = !web;
  left.setTheme(web ? themes.web : themes.business);
};
byId("markdown").onclick = () => right.update(chartsFromMarkdown(markdown)[0]);
