# Memo-Nexus向け組込み試作

Chart-engine-lab内の供給候補。Memo-Nexus側の統合、保存方式の変更、APIの正式発行は所有者の判断待ち。

## 操作

リポジトリのルートで `python3 -m http.server 8791 --bind 127.0.0.1` を実行し、`http://127.0.0.1:8791/research/chart-supply/` を開く。HTML側で「4月の人数」や凡例を変更し、「編集を確定」を選ぶ。Markdown欄から読み込んだ2件のグラフには影響しない。JSONを書き出して値と凡例を変更し、書き出したファイルを開くと元の確定値とデザイン設定が復元される。保存先は利用者が指定するファイル。HTML側の操作によるノート更新とネットワーク送信は行われない。

## 照合したMemo-Nexus実装

対象 main は [4237b93735acb62e7e95934348119612c5188bce](https://github.com/tetsujisugimori-coder/memo/commit/4237b93735acb62e7e95934348119612c5188bce)、tree `c37ae017751e7d4300063402a91a7b3b37c30784`。

| 対象 | 現行実装と供給設計への反映 |
| --- | --- |
| [Chartブロック](https://github.com/tetsujisugimori-coder/memo/blob/4237b93735acb62e7e95934348119612c5188bce/chart-block-utils.js#L877-L925) | スキーマ1のJSONをUTF-8の16進符号化でMarkdownコメントに格納。コードフェンス・画像ブロックを除く既存アダプターを使用。元行と期待スナップショットが一致したときだけ置換候補を生成 |
| [Markdown編集](https://github.com/tetsujisugimori-coder/memo/blob/4237b93735acb62e7e95934348119612c5188bce/app.js#L11535-L11584) | 編集中のスナップショットと選択した対象ブロックを照合して文書へ反映。供給側は最新の全文と対象箇所を照合し、同IDの重複箇所を区別する。本文が同じ別ノートも区別できるよう、ホストがノートIDと期待版を照合する |
| [保存の衝突検出](https://github.com/tetsujisugimori-coder/memo/blob/4237b93735acb62e7e95934348119612c5188bce/app.js#L2641-L2657) と [保存基盤](https://github.com/tetsujisugimori-coder/memo/blob/4237b93735acb62e7e95934348119612c5188bce/note-save-foundation.js#L201-L229) | ノート本体と基底版照合はホストが所有。Chartから得た編集確定値はホストが既存の保存経路でコミットし、成功後に保存済みと表示する。衝突時は元ノートを維持し、既存の競合復旧へ渡す |
| [ローカルMarkdown](https://github.com/tetsujisugimori-coder/memo/blob/4237b93735acb62e7e95934348119612c5188bce/local-markdown.js) | front matterと本文を保存する責任はホスト側。置換試作は対象行だけを変更し、前後の改行、本文、別グラフの字列を維持する |

## 供給単位と責任

| 供給単位 | 入口と依存 |
| --- | --- |
| データモデル・入力検証 | `src/core.mjs` のスキーマ1・正規化・制約に、境界での構造チェックを追加。DOM・ネットワーク・保存への依存なし。項目に値を持つ旧単系列は既存の正規化を使用 |
| 描画 | `src/renderer.mjs` を呼ぶホスト所有のDOM描画。描画結果は派生データ。スタイルは供給側のCSSかホスト側で適用 |
| HTML組込み | `mountSuppliedChart(host, model, { editable })`。既定は閲覧専用。各インスタンスは別ホスト・別スナップショット・別通知。 `snapshot()` はコピー、`update(model)` は採用した場合 true、同値は false、権限や対象IDや入力が不正な場合は例外。 `subscribe(fn)` は停止関数を返す。 `destroy()` は表示と購読を解放 |
| Markdown組込み | `prepareMarkdownCharts(text)` がブロックごとのモデル・置換候補関数 `replace(currentText, nextModel)` または認識済みブロックの形式エラーを返す。元文書をHTMLとして実行しない。壊れた16進・JSONを含む認識不能行は既存アダプターで本文のまま保持 |
| デザイン設定 | 凡例等のCoreデザインは `chart.appearance` と共に保存。工房の試作テーマは独立形式の候補として残し、旧ノートへ書き込む前に互換性と切戻しを検証 |
| 編集UI・履歴 | 試作フォームは確定操作ごとにAPIへ反映。正式供給時は第4次UIの履歴を同じグラフ編集セッションで再利用するか、ホストのノート単位履歴で運用するかを決める。両方に同じ操作を二重登録しない。試作APIにUndo/Redoは未実装 |
| SVG・PNG | 試作の供給APIは描画とスナップショットまで。製品側 `studio/output.mjs` のSVG構成・PNG変換から、DOMと合成設定を明示した出力入口を分離できるか審査する。Clipboard権限はホスト側 |
| 保存・復元 | `writeChartSnapshot(model)`、`readChartSnapshot(text)`。包みの `schemaVersion: 1` とChartの `schemaVersion: 1` を別管理。JSON構文、未知の版、項目・系列数、全行の有限な値を検証し、失敗時はグラフやホスト文書を更新しない |

供給APIは `0.2.0-preview.1`。前回のデザイン工房API `0.1.0` に対する置換契約は未制定。依存するCore、描画、アダプターを同一のGit版で固定し、互換性のない変更にはメジャー更新、保存形式の変更には独立したスキーマ更新と旧版の読み戻しを必要とする。採用前にリビジョン衝突、外部保存、障害時の退避、旧版契約、一方の削除・破棄と他方の継続、テンプレートと出力の整合性をホスト側で検証する。Memo-Nexus側の窓口は [#475](https://github.com/tetsujisugimori-coder/memo/issues/475)。

通知中に同じインスタンスを再更新するとエラーを返す。通知を受けて同じグラフを更新する場合は通知完了後に行う。通知にはリスナーごとにコピーを渡すので、リスナーによる変更はモデルと他の購読者に伝播しない。

## 確認

`node --test research/chart-supply/verify.test.mjs` でスナップショット、旧形式・不正形式、Markdownの衝突、改行、重複IDとフェンスを確認する。HTTPサーバー起動後の `node --test research/chart-supply/verify-browser.cjs` では Chromium・Playwright WebKit の1440px・390pxでグラフ、イベント、破棄の独立性と保存・復元を確認する。`CHART_SUPPLY_URL` でURL、既存フォルダーを指す `CHART_SUPPLY_EVIDENCE` で撮影先を指定できる。独立審査、端末実機、Memo-Nexus本体での試験は別条件。
