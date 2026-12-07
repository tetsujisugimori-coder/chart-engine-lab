# 第1便の設計・契約

## 責任境界とAPI

| 役割 | 入り口と責務 |
| --- | --- |
| Core | `src/core.mjs` の `createChartBlock(id)`、`normalizeChartBlock(model, fallbackId)`、`chartValidationError(model)`、`moveChartItem`、`moveChartSeries`。配置と軸は `groupedBarLayout`、`stackedBarSegments`、`horizontalBarSegments`、`lineChartPoints`、`pieChartSegments`、`comboChartLayout` など。 |
| Renderer | `src/renderer.mjs`。Coreの計算結果をSVGに変換し、入力文字列をテキストとして描画する。 |
| Editor | `src/editor.mjs`。入力中の値、反映、並べ替え、エラー状態、表示の寿命を管理する。 |
| IO | Coreの `parseChartTsv`、`replaceChartTable`、`chartToTsv`。TSVは長方形、見出し必須、式は解釈しない。 |
| Adapter | `src/memo-adapter.mjs` の `serializeChartBlock`、`parseChartBlockLine`、`splitChartBlocks`、`insertChartBlock`、`replaceChartBlock`。UTF-8 JSONの16進表現と既存コメントマーカーを使う。 |
| Demo | `index.html` と `demo/`。独立した合成データと編集画面。 |
| Diagnostics | `research/`。合成データだけでイベント順序を計測。 |

## データ契約

- 既存の `schemaVersion: 1`、`type: "chart"`、グラフ・項目・系列のIDを維持する。欠落・重複IDの補完は既存の規則に従う。
- `items[]` の添字と各 `series[].values[]` の添字は対応する。項目移動は全系列に同じ順序で適用する。系列移動はID、名前、色、全項目値を一体で動かす。
- 旧 `items[].value` を第1系列へ移す。系列色は `appearance.color` にも反映する。上限は50項目・3系列。
- 正規化は旧データを表示可能にする寛容処理で、編集確定の前には入力を検証する。有限な負数・ゼロ・小数を受理し、円は負数を拒否する。複合は2系列以上。
- ルート・appearanceの拡張フィールドは既存の正規化規則で保存する。items・series内の未知属性は正規化時に保持されない。rawオプションで受け取ったマーカーを読み取り専用で確認できる。
- 出典IDの語彙と重複除去は原実装と同じ。Coreには純粋な文字列リストの正規化だけがあり、出典台帳・保存・Undo・MemoのUI接続は後続のアダプターで扱う。
- エラー中は構造操作を止め、最後に受理したモデルを維持する。読み込み可能な形へ補正する処理と、編集を確定できるかの判定を呼び分ける。
- 安定APIの配布とスキーマの新しい版への変換は別PRで扱う。

## 試験方針

| 層 | 入口 |
| --- | --- |
| Core・データ契約・Markdown | `npm test` |
| 移管前後比較・Memo接続契約 | `npm run test:upstream -- /path/to/memo` で同一入力・同一原試験を旧実装と抽出版に適用 |
| SVG・編集・入出力・Chromium・Playwright WebKit | `npm run test:browser` |
| iPhone実機Safari | 実機のOSとSafari版を記録して編集、移動、不正値拒否、入出力を実機で確認 |
| 旧障害の合成研究 | `research/` 配下の実行方法に従い、製品回帰と分ける |

## ロードマップ

1. 固定版のCoreと独立試作を照合し、第1便の受入条件を判断する。
2. 実機Safari、旧データの追加サンプル、Memo側接続とUndo／保存の責任境界を確認する。
3. 入出力と描画機能を段階拡張し、利用元が増えた段階で公開APIを固定する。

### エディターの呼出し

`mountEditor(root, { initialModel, example, newModel, createId })` は、独立した `getModel()`、`update(model)`、`subscribe(listener)`、`dispose()` を返す。`root` にはデモと同じ `data-control` の各要素が必要。購読解除は `subscribe` の戻り値を呼び出す。破棄時にイベント・購読を解除し、プレビューを除去する。Editorの入力はJSON互換のChartオブジェクトを想定する。

既存アダプターの `splitChartBlocks` はCRLFをLFとして数える。CRLF原文で `replaceChartBlock` を使う場合は、分割と置換の両方に同じLF正規化済み本文を渡す。元本文のCRLFを保ったまま置換する仕様は後続の互換性課題。

### 第1便の実装範囲

棒（縦・横、集合・積み上げ・100%）、折れ線、円、複合（二軸含む）を編集し、SVGで表示する。TSVはテキスト欄で入出力する。CSV・JSON・PNG・SVGファイル入出力、ブラウザーを閉じた後の保存、Memo製品UIへの組込みは後続工程。

手動workflowの初回起動には既定ブランチへのworkflow登録が必要。CIの起動前確認を満たした後、CI定義だけの先行PRと製品候補の試験順序を判断する。
