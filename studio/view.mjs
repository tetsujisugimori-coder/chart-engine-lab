import { chartTypes } from "./model.mjs";

const panels = { data: "データ", preview: "プレビュー", settings: "設定", output: "保存・出力" };
export const steps = ["type", "data", "settings", "preview", "output"];
const modeText = {
  integrated: "表で値を編集するとグラフが更新されます。グラフからも対応するセルを選べます。",
  table: "行の項目と列の系列が交わるセルに値を入れます。",
  chart: "棒・点・円の区画を選び、選択した値を編集します。",
  steps: "種類を選び、データと設定を確認してから出力します。"
};
export const help = {
  title: "グラフの上に表示します。例　月別の来館者数",
  unit: "数値の意味を示します。例　人、件、kg",
  leftAxisTitle: "目盛りの対象を示します。例　来館者数",
  rightAxisTitle: "右側の目盛りの対象を示します。例　満足度",
  comboSecondaryUnit: "右側の目盛りに付ける単位です。例　%",
  showLegend: "色や記号が表す系列名をグラフの下に表示します。円では項目名を表示します。",
  values: "半角の数値を入力します。例　120、-0.5。円に使う表は全系列0以上です。",
  items: "1行につき1項目です。例　4月、5月。1〜50行。",
  series: "比較するデータのまとまりを列に置きます。例　展示室、体験室。1〜3列。",
  grid: "Enterで編集、Escで中止、矢印でセル移動。Shift＋矢印またはShift＋クリックで範囲を選びます。",
  save: "JSONはグラフ設定も保存します。CSVとTSVは表のみ、SVGとPNGは画像です。"
};

const textSetting = (name, label) => `<label class="setting"><span>${label}</span><input type="text" data-setting="${name}" aria-describedby="hint-${name}"><small id="hint-${name}">${help[name]}</small></label>`;
const selectSetting = (name, label, items = []) => `<label class="setting"><span>${label}</span><select data-setting="${name}">${items.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>`;
const flagSetting = (name, label) => `<label class="check"><input type="checkbox" data-setting="${name}">${label}</label>`;
const cards = () => `<div class="type-cards">${Object.entries(chartTypes).map(([key, [label, hint]]) =>
  `<button type="button" data-type="${key}" aria-pressed="false"><span class="type-icon ${key}" aria-hidden="true"><i></i><i></i><i></i></span><span><b>${label}</b><small>${hint}</small></span></button>`).join("")}</div>`;

export function layout(root, mode) {
  const stepMode = mode === "steps";
  root.dataset.mode = mode;
  root.innerHTML = `
    <div class="workbar">
      <div><div class="context-line"><strong>${stepMode ? "作成ガイド" : "編集ワークスペース"}</strong></div><p>${modeText[mode]}</p></div>
      <div class="toolbar history" aria-label="作業履歴">
        <span data-dirty></span><button type="button" data-action="new">新規グラフ</button><button type="button" data-action="undo">元に戻す</button><button type="button" data-action="redo">やり直す</button>
      </div>
    </div>
    <nav class="panels-nav" aria-label="${stepMode ? "作成の手順" : "編集する画面"}">${(stepMode ? steps : Object.keys(panels)).map((key, index) =>
      `<button type="button" data-tab="${key}" aria-controls="panel-${key}">${stepMode ? `${index + 1}. ` : ""}${panels[key] || "種類"}</button>`).join("")}</nav>
    <div class="notice" role="status" aria-live="polite" data-status></div>
    <div class="toolbar" data-pending-controls hidden><button type="button" data-action="return-draft">編集中の値へ</button><button type="button" data-action="apply-draft">入力を確定</button><button type="button" data-action="cancel-draft">入力を取り消す</button></div>
    <div class="workspace-grid">
      ${stepMode ? `<section class="panel" id="panel-type" data-panel="type" aria-labelledby="heading-type"><header class="panel-head"><h2 id="heading-type">グラフの種類</h2><p>何を見たいかに合わせて選びます。</p></header><div class="panel-body">${cards()}</div></section>` : ""}
      <section class="panel" id="panel-data" data-panel="data" aria-labelledby="heading-data">
        <header class="panel-head">
          <div class="heading-row"><h2 id="heading-data">データ</h2><span class="data-count" data-count></span></div>
          <p><b>行</b>に項目（例  5月）、<b>列</b>に系列（例  展示室）、交わる場所に数値（例  154）を入れます。</p>
        </header>
        <div class="panel-body data-body">
          <div class="toolbar data-actions"><button type="button" data-action="row-add">＋ 項目の行</button><button type="button" data-action="column-add">＋ 系列の列</button><button type="button" data-action="edit-cell">選択セルを編集</button></div>
          <div class="table-scroll" tabindex="0" role="region" aria-label="グラフデータ編集表">
            <table aria-labelledby="heading-data"><thead></thead><tbody></tbody></table>
          </div>
          <p class="table-selection" data-table-selection></p>
          <div data-structure class="toolbar structure" aria-label="選択した行と列の操作"></div>
          <details class="field-help"><summary>表の操作と入力のヒント</summary><p>${help.items} ${help.series} ${help.values}</p><p>${help.grid} コピー・貼り付けはCtrl/Cmd＋C・Vを使用できます。</p>
            <label class="setting"><span>区切りテキストを選択セルに貼り付け</span><textarea rows="2" data-paste-text placeholder="例　154 ⇥ 92"></textarea></label>
            <div class="toolbar"><button type="button" data-action="paste-text">選択セルに貼り付け</button><button type="button" data-action="copy-text">選択セルを下の欄に表示</button></div>
            <label class="setting"><span>選択範囲のTSV</span><textarea rows="2" data-copy-text readonly></textarea></label>
          </details>
        </div>
      </section>
      <section class="panel" id="panel-preview" data-panel="preview" aria-labelledby="heading-preview">
        <header class="panel-head"><div class="heading-row"><h2 id="heading-preview">プレビュー</h2><span class="live-label">自動更新</span></div>
        <p>棒・点・円の区画を選ぶと、表の対応する場所が分かります。</p></header>
        <div class="panel-body preview-body">
          <div data-preview></div>
          <div class="selected-box" data-selection-zone>
            <p data-selection></p>
            <div class="toolbar"><button type="button" data-action="find-cell">対応セルを開く</button><button type="button" data-action="open-settings">このグラフの設定</button></div>
            <div data-direct-container hidden><label class="setting"><span data-direct-label>選択した値</span><input data-direct-value type="text" inputmode="decimal" aria-describedby="direct-hint direct-problem"></label><small id="direct-hint">半角の数値　例 165、-0.5</small><small class="input-problem" id="direct-problem"></small><button type="button" data-action="confirm-value">値を確定</button></div>
          </div>
          <div class="toolbar legend-actions" data-series aria-label="グラフの系列を選択"></div>
        </div>
      </section>
      <section class="panel settings-panel" id="panel-settings" data-panel="settings" aria-labelledby="heading-settings">
        <header class="panel-head"><h2 id="heading-settings">グラフ設定</h2><p>見出しと目盛りに付ける言葉、表示の仕方を変えます。</p></header>
        <div class="panel-body settings-body">
          ${stepMode ? "" : cards()}
          <div class="settings-grid">
            ${textSetting("title", "グラフタイトル")}${textSetting("unit", "数値の単位")}
            <div class="full" data-type-only="bar line combo">${textSetting("leftAxisTitle", "値の軸の名前")}</div>
            <div data-type-only="bar">${selectSetting("barMode", "棒の並べ方", [["grouped", "横に並べる"], ["stacked", "積み上げる"], ["percent-stacked", "割合で積み上げる"]])}</div>
            <div data-type-only="bar">${selectSetting("barOrientation", "棒の向き", [["vertical", "縦"], ["horizontal", "横"]])}</div>
            <div data-type-only="pie">${selectSetting("pieSeriesId", "円に表示する系列")}</div>
            <div data-type-only="pie">${selectSetting("pieLabelMode", "円の区画に付ける表示", [["percentage", "割合"], ["value", "数値"], ["none", "表示しない"]])}</div>
            <div data-type-only="combo">${selectSetting("comboLineSeriesId", "折れ線にする系列")}</div>
            <div data-type-only="combo">${selectSetting("comboAxisMode", "折れ線の目盛り", [["single", "棒と同じ軸"], ["dual", "折れ線用の右軸"]])}</div>
            <div data-dual>${textSetting("rightAxisTitle", "右軸の名前")}</div>
            <div data-dual>${textSetting("comboSecondaryUnit", "右軸の単位")}</div>
          </div>
          <div class="toolbar flags" aria-label="表示する要素">
            ${flagSetting("showLegend", "凡例")}
            <span data-type-only="bar line combo">${flagSetting("showValues", "値のラベル")}</span>
            <span data-type-only="line combo">${flagSetting("showPoints", "折れ線の点")}</span>
            <span data-stacks>${flagSetting("showStackTotals", "積み上げ合計")}</span>
          </div>
          <p class="field-note">${help.showLegend}</p>
          <div class="toolbar sample-actions"><label>サンプルの種類<select data-sample-kind>${Object.entries(chartTypes).map(([key, [label]]) => `<option value="${key}">${label}</option>`).join("")}</select></label><button type="button" data-action="sample">サンプルに置き換え</button></div>
        </div>
      </section>
      <section class="panel" id="panel-output" data-panel="output" aria-labelledby="heading-output">
        <header class="panel-head"><h2 id="heading-output">保存・出力</h2><p>${help.save}</p></header>
        <div class="panel-body output-body">
          <div class="file-group">
            <h3>編集中のグラフを保存・復元</h3>
            <div class="toolbar"><button class="primary" type="button" data-output="json">JSONを保存</button><button type="button" data-file="json">JSONを開く</button></div>
          </div>
          <div class="file-group">
            <h3>表データを入出力</h3><p>CSVとTSVはUTF-8。1行目に系列名、1列目に項目名を置きます。</p>
            <div class="toolbar"><button type="button" data-file="table">CSV・TSVを開く</button><button type="button" data-output="csv">CSVで出力</button><button type="button" data-output="tsv">TSVで出力</button></div>
          </div>
          <div class="file-group">
            <h3>画像をダウンロード</h3><p>タイトル・凡例・軸を含め、白い背景で出力します。</p>
            <div class="toolbar"><button type="button" data-output="svg">SVGで出力</button><label class="scale">PNG解像度<select data-scale><option value="1">1倍</option><option value="2" selected>2倍</option></select></label><button type="button" data-output="png">PNGで出力</button></div>
          </div>
          <input type="file" data-file-input hidden>
        </div>
      </section>
    </div>
    ${stepMode ? '<footer class="toolbar step-actions"><button type="button" data-action="back">前へ</button><button class="primary" type="button" data-action="next">次へ</button></footer>' : ""}`;
}
