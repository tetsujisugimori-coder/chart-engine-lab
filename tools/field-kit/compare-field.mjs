const oldTasks = [
  ["P01", "5月・展示室の値を変更", "表と棒の値が一致する。"],
  ["P02", "項目と系列を追加", "指定した行・列が増える。"],
  ["P03", "棒を折れ線へ変更", "数値を維持して折れ線が表示される。"],
  ["P04", "タイトル・軸名・単位を変更", "設定がグラフに反映される。"],
  ["P05", "165人を入力後、165に直す", "入力修正を案内し、修正までは以前の確定値を保つ。"],
  ["P06", "棒から編集対象を選ぶ", "選択名と対応セルが一致する。"],
  ["P07", "元に戻す・やり直す", "変更前・変更後の値を復元する。"],
  ["P08", "画像を出力", "画像にタイトルとデータが表示される。"],
  ["C01", "縦横表示・画面下端を確認", "必要な操作へ到達できる。"],
  ["C02", "編集中に別アプリから戻る", "画面状態とOSによる再読込の有無を記録する。"],
  ["O01", "日本語IMEで項目名を変更", "変換中の確定と変換後の確定を区別できる。"],
  ["O02", "画面キーボードで数値入力", "数値編集・確定・閉じる操作に手が届く。"],
  ["O03", "タップで棒を選んで表へ移動", "意図した棒が選べて前後に移動できる。"],
  ["O04", "値をコピーして隣へ貼る", "貼付先だけが変わる。OSと画面内貼付けは別に記録する。"],
  ["O05", "AとDで異なる値を編集して切り替える", "比較用のA・Dで値が混ざらない。"],
  ["O06", "JSON保存後に別の値へ変更し、JSONを開く", "元の値と設定を復元できる。"],
  ["O07", "PNGとSVGを出力して開く", "両形式に同じタイトルとデータが表示される。"]
];
const nextTasks = [
  ["F01", "初見で棒グラフを作る", "対象の画面から、別の説明を読まずに作成を完了できる。"],
  ["F02", "次の操作を見つける", "手順ごとに自力で見つけられたかを記録する。"],
  ["F03", "作成後にガイドから統合編集へ進む", "次の操作を予測でき、戻り方も分かる。"],
  ["F04", "ガイドで編集し、統合編集で履歴を確認", "データ・選択・デザインを維持し、確定編集を取り消せる。"],
  ["F05", "未確定・不正・確定済みの表示を読む", "編集中と、確定済み・保存済みの違いを説明できる。"],
  ["F06", "未確定値を残し、Tab・タップや画面切替を試す", "確定履歴が変わらず、保留・確定・取消を選べる。"],
  ["F07", "画面キーボードを表示して入力・確定", "縦画面でも編集と確定へ到達できる。"],
  ["F08", "グラフと表から同じ値をそれぞれ選ぶ", "対象の項目・系列・値が両画面で分かる。"],
  ["F09", "デザインを変えてSVG・PNGを開く", "系列名、文字、凡例、配色をプレビューと比較できる。"],
  ["F10", "保存・復元・Undo・Redoを試す", "保存版が復元され、確定編集だけが取り消し対象になる。"]
];
const byId = (id) => document.getElementById(id);
const form = byId("record");
const target = form.elements.namedItem("target");
const variant = form.elements.namedItem("variant");
const task = form.elements.namedItem("task");
const fields = ["actions", "mistakes", "transitions"];
const targetVersions = { v2: "v2", v3: "v3", "v4-guide": "v4", "v4-editor": "v4" };
const targetNames = Object.fromEntries(Array.from(target.options, (option) => [option.value, option.textContent]));
const results = byId("results");
const records = [];
let started = null;
let seconds = null;
let build;
let sessionKey;

function currentTasks(name) {
  if (name === "v4-guide") return [...nextTasks, ...oldTasks.filter(([id]) => id !== "O05")];
  if (name === "v4-editor") {
    return [...nextTasks.filter(([id]) => id !== "F03" && id !== "F04"), ...oldTasks.filter(([id]) => id !== "O05")];
  }
  return [...nextTasks.slice(0, 2), ...oldTasks];
}

function setChoices(select, entries) {
  select.replaceChildren(...entries.map(([id, label]) => new Option(label, id)));
}

function resetTimer() {
  started = seconds = null;
  byId("elapsed").textContent = "未計測";
  byId("start").disabled = false;
  byId("stop").disabled = true;
}

function pickTask() {
  byId("expected").textContent = currentTasks(target.value).find(([id]) => id === task.value)[2];
  resetTimer();
}

function variantsFor(name) {
  if (name === "v4-guide") return [["C-D", "C→D"]];
  if (name === "v4-editor") return [["D", "D 統合編集"]];
  return [["A", "A 表"], ["B", "B グラフ"], ["C", "C 手順"], ["D", "D 暫定統合"]];
}

function pickTarget() {
  setChoices(variant, variantsFor(target.value));
  setChoices(task, currentTasks(target.value).map(([id, label]) => [id, `${id} ${label}`]));
  pickTask();
}
target.addEventListener("change", pickTarget);
variant.addEventListener("change", resetTimer);
task.addEventListener("change", pickTask);
pickTarget();

byId("start").onclick = () => {
  started = performance.now();
  seconds = null;
  byId("elapsed").textContent = "計測中。終了後にこのタブへ戻ります。";
  byId("start").disabled = true;
  byId("stop").disabled = false;
};
byId("stop").onclick = () => {
  seconds = Math.round((performance.now() - started) / 100) / 10;
  byId("elapsed").textContent = `${seconds}秒（タブの切替時間を含む）`;
  byId("start").disabled = false;
  byId("stop").disabled = true;
};

function envelope() {
  return { schemaVersion: 2, trialType: "manual-owner-entered", kitId: build.kitId, versions: build.versions, records };
}

function renderRows() {
  results.replaceChildren(...records.map((row) => {
    const item = document.createElement("li");
    const time = row.elapsedSeconds === null ? "未計測" : `${row.elapsedSeconds}秒`;
    item.textContent = `${targetNames[row.target]} · ${row.variant} · ${row.task} · ${row.result} · ${time}`;
    return item;
  }));
  byId("export").disabled = !records.length;
  byId("resume").disabled = records.length > 0;
}

function retain() {
  let note = "";
  try { sessionStorage.setItem(sessionKey, JSON.stringify(envelope())); }
  catch { note = " このタブの一時保存は利用できません。"; }
  renderRows();
  byId("status").textContent = `${records.length}件。試験結果JSONを保存してください。${note}`;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!build) return;
  if (records.length >= 500) {
    byId("status").textContent = "500件です。JSONを保存し、新しいタブで試験を続けてください。";
    return;
  }
  if (started !== null && seconds === null) {
    byId("status").textContent = "計測終了を押してから追加してください。";
    return;
  }
  const row = Object.fromEntries(new FormData(form));
  for (const key of fields) row[key] = row[key] === "" ? null : Number(row[key]);
  const source = targetVersions[row.target];
  records.push({ ...row, ...build.versions[source], elapsedSeconds: seconds, recordedAt: new Date().toISOString() });
  resetTimer();
  retain();
});

function restore(text) {
  const saved = JSON.parse(text);
  if (saved?.schemaVersion !== 2 || saved.kitId !== build.kitId || !Array.isArray(saved.records) || saved.records.length > 500) {
    throw new Error("この配布版の試験結果JSONを指定してください。");
  }
  for (const row of saved.records) {
    const source = Object.hasOwn(targetVersions, row?.target) ? targetVersions[row.target] : null;
    const version = build.versions[source];
    if (!version || row.head !== version.head || row.tree !== version.tree || !currentTasks(row.target).some(([id]) => id === row.task)
        || !variantsFor(row.target).some(([id]) => id === row.variant)
        || !["NOT_TESTED", "PASS", "FAIL", "PARTIAL", "BLOCKED"].includes(row.result)
        || !(row.elapsedSeconds === null || (Number.isFinite(row.elapsedSeconds) && row.elapsedSeconds >= 0))) {
      throw new Error("試験結果に異なる対象版または不正な記録があります。");
    }
  }
  records.push(...saved.records);
  retain();
}

byId("resume").onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file || records.length) return;
  try {
    if (file.size > 2_000_000) throw new Error("試験結果JSONは2 MB以下にしてください。");
    const content = await file.text();
    if (!records.length) restore(content);
  } catch (error) { byId("status").textContent = error.message; }
};

byId("export").onclick = () => {
  const json = JSON.stringify(envelope(), null, 2) + "\n";
  const href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href, download: `Chart-field-${build.kitId.slice(0, 8)}.json` });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 30_000);
};

try {
  const response = await fetch("./build.json");
  if (!response.ok) throw new Error();
  build = await response.json();
  for (const [version, { head, tree }] of Object.entries(build.versions)) {
    const item = document.createElement("li");
    const value = document.createElement("samp");
    value.textContent = `${version.toUpperCase()} HEAD ${head} · tree ${tree}`;
    item.append(value);
    byId("builds").append(item);
  }
  sessionKey = `chart-field-${build.kitId}`;
  byId("input-fields").disabled = false;
  byId("resume").disabled = false;
  byId("status").textContent = "配布版を確認しました。";
  try {
    const previous = sessionStorage.getItem(sessionKey);
    if (previous) restore(previous);
  } catch { byId("status").textContent = "一時保存からの再開に失敗しました。保存済みのJSONを使用してください。"; }
} catch { byId("status").textContent = "配布版を確認できません。試験サーバーから開き直してください。"; }
