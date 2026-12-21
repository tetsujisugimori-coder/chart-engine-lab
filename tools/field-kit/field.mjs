const tasks = [
  ["P01", "5月・展示室の154を165に変更", "表と棒の値が165で一致する。"],
  ["P02", "項目の行と系列の列を追加", "6項目・3系列に増える。"],
  ["P03", "棒を折れ線へ変更", "数値を維持して折れ線が表示される。"],
  ["P04", "タイトル、値の軸名、単位を変更", "設定した文字がグラフに反映される。"],
  ["P05", "数値に165人を入力し、165へ修正", "入力欄に理由を示し、修正までは以前の値を保つ。"],
  ["P06", "棒から5月・展示室を選択して165へ変更", "選択名と表の対応セルが一致する。"],
  ["P07", "変更を元に戻す・やり直す", "変更前・変更後の値を復元する。"],
  ["P08", "PNGまたはSVGを出力", "保存した画像にタイトルとデータが表示される。"],
  ["C01", "縦横を切り替え、ページ下端まで操作", "画面が収まり、必要な操作へ到達できる。"],
  ["C02", "編集中に別アプリへ移動してSafariへ戻る", "選択・表示・確定値を確認する。OSによる再読込は記録する。"],
  ["O01", "日本語IMEで項目名を変更", "変換中に確定されず、変換確定後に名前が反映される。"],
  ["O02", "数値入力時のソフトウェアキーボード", "数値編集・確定・閉じる操作に到達できる。"],
  ["O03", "指で棒を選択し、表とプレビュー間を移動", "意図した棒が選ばれ、横スクロールと縦スクロールを操作できる。"],
  ["O04", "5月・展示室をコピーして隣のセルへ貼り付け", "貼付先だけに値が入る。OSクリップボードとテキスト欄は別経路として記録。"],
  ["O05", "A・Dで異なる値を編集して切り替え", "AとDの値が混ざらない。"],
  ["O06", "JSONを保存、別の値へ変更、JSONを開く", "元の値・設定を復元する。"],
  ["O07", "PNGとSVGを個別に出力して開く", "両形式でタイトルとデータが表示される。"]
];
const byId = (id) => document.getElementById(id);
const form = byId("record");
const task = form.elements.namedItem("task");
const records = [];
let build;
let started = null;
let seconds = null;
for (const [code, label] of tasks) task.add(new Option(`${code} ${label}`, code));
function showTask() {
  byId("expected").textContent = "期待する動作　" + tasks.find(([code]) => code === task.value)[2];
  started = seconds = null;
  byId("elapsed").textContent = "未計測";
  byId("start").disabled = false;
  byId("stop").disabled = true;
}
task.addEventListener("change", showTask);
form.elements.namedItem("variant").addEventListener("change", showTask);
showTask();
byId("start").onclick = () => {
  started = performance.now();
  seconds = null;
  byId("elapsed").textContent = "計測中 · 終了後にこのタブへ戻る";
  byId("start").disabled = true;
  byId("stop").disabled = false;
};
byId("stop").onclick = () => {
  seconds = Math.round((performance.now() - started) / 100) / 10;
  byId("elapsed").textContent = `${seconds}秒（タブの切替時間を含む）`;
  byId("start").disabled = false;
  byId("stop").disabled = true;
};
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const row = Object.fromEntries(new FormData(form));
  for (const key of ["actions", "mistakes", "transitions"]) row[key] = row[key] === "" ? null : Number(row[key]);
  records.push({ ...row, elapsedSeconds: seconds, recordedAt: new Date().toISOString() });
  const item = document.createElement("li");
  item.textContent = `${row.variant} · ${row.task} · ${row.result} · ${seconds === null ? "未計測" : seconds + "秒"}`;
  byId("results").append(item);
  byId("status").textContent = `${records.length}件。タブを閉じる前にJSONを保存してください。`;
  byId("export").disabled = false;
  showTask();
});
byId("export").onclick = () => {
  const { head, tree, profile } = build;
  const json = { schemaVersion: 1, head, tree, profile, trialType: "manual-owner-entered", records };
  const href = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href, download: "chart-field-results.json" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
};
try {
  const response = await fetch("./build.json");
  if (!response.ok) throw new Error();
  build = await response.json();
  byId("build").textContent = `HEAD ${build.head} · tree ${build.tree}`;
  byId("add").disabled = false;
} catch { byId("build").textContent = "配信版を確認できません。試験サーバーを開き直してください。"; }
