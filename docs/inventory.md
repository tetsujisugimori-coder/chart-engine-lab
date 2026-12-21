# 既存資産と依存関係

工程A-1・B-1の棚卸しは、固定版ごとの [移管台帳](migration-ledger.json) を正本とする。実行環境は Work Cloud、担当は Codex の資産・保全調査担当。Git の commit/tree/blob と履歴、Node の固定版試験、GitHub の Issue・PR を使用した。

## 固定版と採用基準

| 対象 | HEAD | tree | 用途 |
| --- | --- | --- | --- |
| Chart-engine-lab main | `c50fcc7aab975114991a6163abc4170507dbe34e` | `f5ec2a3276c285cb1c23fcd1f295054c50e316d2` | 作業ブランチの起点。開始時は README のみ |
| Memo-Nexus main | `4237b93735acb62e7e95934348119612c5188bce` | `c37ae017751e7d4300063402a91a7b3b37c30784` | 製品の移管元と比較の基準 |
| 旧障害時の PR #456 | `87a5ac2f2dbbb940e8f4b4dd6269e5c349e75fc1` | `b28b20bfe6a5b21da39b2c010e0ea4be42437932` | 障害時の観測条件を特定するための参照 |
| PR #458 研究固定版 | `96f2870d48865dd027e48b038dd2a6129e51209f` | `f4d88c03b294bde96a31581abbf624b0e720585f` | 研究用16ファイルと旧条件の参照 |

コミットオブジェクトと tree の対応を全版で照合した。現 PR #456 の HEAD `cfff2b9d5fd1edad53842a027d957f1a2ec58d3b` は旧障害時の固定版と区別する。Chartの主ユーティリティ・PNG関数・主単体試験・主E2Eは、製品基準と研究固定版で blob が一致する。配置・検証コードの提供元は製品基準に固定し、DOM・CSS・CIとブラウザー条件は各版の実体を使う。

## 製品側の依存

```mermaid
flowchart TD
  UI["Memo app.js / index.html"]
  Model["chart-block-utils.js"]
  Assets["style.css / 共有表示"]
  Store["Markdown / Undo / 保存"]
  PNG["chart-png-export.js"]
  Source["source-utils.js"]
  Fence["markdown-fence-utils.js"]
  Timeline["timeline-block-utils.js"]
  UI --> Model
  UI --> Assets
  UI --> Store
  UI --> PNG
  UI --> Source
  Model --> Fence
  Model -->|"citationIds が存在する場合"| Source
  Source --> Fence
  Source --> Timeline
  Source -. "ブロック出典解決時の遅延参照" .-> Model
```

| 範囲 | 関数・接続と移管判断 |
| --- | --- |
| モデル・編集操作 | `normalizeChartBlock` がスキーマ1、旧 `item.value`、既存ID、外観、系列の値と項目位置を維持。`chartValidationError` は有限数と円の負数禁止を扱い、`moveChartItem` は全系列の同じ位置を動かす。`moveChartSeries` は軸割当IDや線の選択参照を扱う。純粋関数を抽出 |
| 軸と配置 | 棒は `groupedBarLayout`、`stackedBarSegments` と `horizontalBarSegments`。折れ線は `lineChartPoints`、円は `pieChartSegments`、複合は `comboChartLayout` と `comboAxisRanges`。負値、0、積上げ・百分率、数値目盛、ラベル計算を抽出 |
| 表・TSV | `parseChartTsv` → `parseChartTableRows`、`replaceChartTable`。新規IDは呼出側、既存位置で保持可能なIDはモデル側。 `tableToChartDraft` は既存の表行と出典IDを受ける純変換。Memoの挿入・取消・保存は残置 |
| Markdown | `splitChartBlocks` は LF 正規化、fence、image marker、ソース位置に依存。`serializeChartBlock` と `parseChartBlockLine` は UTF-8 JSON の16進表現を使用。独立した Memo アダプターとfence parserに分離 |
| 出典 | `source-utils.js` の `normalizeCitationIds` のみ抽出。timeline・attachment・図表ブロックの出典解決、表示、保存は残置。旧ユーティリティ間の遅延循環は新Coreへ持ち込まない |
| SVG | `app.js` の `renderChartBlockContent` と `renderHorizontalBarChart` は計算結果とHTML/SVG、配色、操作属性、図表ラッパーを結合。初版は既存配置関数を使う独立Renderer。旧表示コードの Event/DOM 契約は直接採用しない |
| 編集・保存 | `createChartEditor`、`handleChartEditorInput/Change/Action`、`commitChartBlockChange`、snapshot helpersが、DOM、textarea、表由来draft、元のraw Markdown、`captureUndoSnapshot`、エディター再描画・保存の呼出しを結合。接続点は固定基準 `app.js` 10140〜12063行付近、呼出しは 7201、9039、9517、13354 行付近にも存在。独立編集は編集モデルを直接扱う |
| イベント | `bindChartDataTooltips` は focus・pointer・scroll・resize・可視領域・MutationObserverに依存。旧tooltipとクリップボード操作の寿命管理は今便の移管対象外 |
| HTML・CSS | `index.html` の挿入ボタン、`chartBlockEditors`、script順序に依存。`style.css` のChart主規則は6239〜6698行、共有テーマ／プレビュー／ボタン由来の継承あり。独立UIを用い、テーマ全体・素材を転写しない |
| 画像出力 | `chart-png-export.js` はSVGの複製、computed style、Canvas、XMLSerializer、Image、object URL、Blob、clipboard、フォント・配色を利用。テスト資産のある独立候補。実ブラウザーの描画・権限差と対象機能を確定してから移管 |

既存HTMLのCDN（highlight.js、Mermaid、KaTeX、math.js）と、Memo 本体の MCP SDK・jose はこの移管範囲で不要。独立版の試験限定依存は Playwright と playwright-core 1.61.0。インストール済み配布物の package.json が Apache-2.0 を示し、各配布物の LICENSE、NOTICE、ThirdPartyNotices.txt を確認した。ブラウザー配布物と node_modules は配布対象外。

## 試験資産

| 試験群 | 依存と扱い |
| --- | --- |
| `chart-block-utils.test.js` | 大部分は node:test とユーティリティのみ。末尾の統合ケースは attachment、Markdown bundle、flag、local Markdown のMemo機能を起動する。旧repoに全件を保持し、汎用・アダプター部分を独立版で移植 |
| 表・PNG・SVG・clipboard・TSV | `chart-data-table.test.js`、`table-to-chart.test.js`、`chart-png*.test.js`、`chart-svg-export.test.js`、`chart-tsv-copy.test.js`。純関数・ブラウザーAPIスタブのほか、`app.js` や CSS の具体的な記述を検査する対照を含む。固定元での結果を独立UIの合格に転用しない |
| 主E2E | `chart-e2e-suite.js` から `chart-block.e2e.js` と `chart-file-export.e2e.js` を起動。Playwright、静的サーバー、一時成果物、`feature-palette.e2e-support.js`、`e2e-timing.js`、table parser、アプリの保存・初期化、PNG fixture、モバイル用対照に依存。軸、複合、表、PNG/SVG、tooltip、TSV、タッチの補助群は元契約と一緒に保持 |
| 観測 | actionability preload/run/smoke/analyzer、card open/frame/click trace、stable-delay、tooltip click、axis render wait。同じ試行を意味する相互呼出しがあり、card trace→frame参照と frame→card traceの遅延呼出しがある。製品モジュールの依存には加えない |
| CI | `.github/workflows/ci.yml` に固有メモ試験、Chrome系とWebKit系の実行、browser install、artifact保全が結合。PR #458 専用 workflow は旧承認で固定した研究資料として保管先を参照する。新CIは専用契約で起動 |
| 研究文書・公開用参照 | `docs/chart-axis-render-wait.md`、`docs/chart-c10-webkit-render-scheduling-investigation.md`、`docs/chart-timeout-v1/`。過去の測定・失敗・計画は参照のまま。公開リポジトリへの原ログ・配布物の転載を避ける |

Work CloudのNode v24.22.3で、Memoの固定版のChart関連単体7ファイルを走らせ、492/492に成功。主単体は原版217/217と抽出Core・Adapterを差し替えた原試験217/217で、後者にMemo保存・bundle統合1件を含む。独立repoで同じ期待値を持つ216/216にも成功し、直接比較は13入力の各14出力が一致した。結果はローカル試験の対象版に付随する。

## 権利と分類

3つのMemo固定treeのパスに LICENSE、COPYING、NOTICE、AUTHORS は検出されなかった。所有者から移管を指示されたコードの範囲を、固定blob・履歴の著者・コード中の外部出典・依存の検査で確認する。抽出したChart・fence・出典IDのコードと旧単体期待値には、確認範囲で第三者のライセンス表記・埋込み素材・製品ランタイム外部依存が見当たらない。所有者コードのプロジェクト内移管と配布ライセンスの新規宣言は別の判断となる。

- 分類1。無改変の独立ファイルとして採用した対象は今便なし。関数の計算式と試験期待値には原実装を保持した箇所がある。
- 分類2。独立単体試験は読み込み先のみ変更した範囲を採用。画像出力には独立可能な候補がある。
- 分類3。Chart計算、fence、出典ID、Markdownを抽出。旧エディター／SVGの分離点を台帳化。
- 分類4。Memo固有の出典本文、Undo、永続保存、表作成UI、旧統合試験、依存の大きいその他の機能は元の場所に保持。
- 分類5。旧観測器、CI、研究文書は元の公開Git履歴を参照。新合成を別に実施。
- 分類6。本人限定の原証拠、取得先、権限・内部識別情報は保護。台帳には存在区分のみ記載。
- 分類7。集約画像・報告添付・第三者由来の素材、再配布ライセンスの追加は必要時に所有者判断。今便へは混入させない。

旧 #458 の総合 PARTIAL、原因 UNKNOWN、原条件 B-P2-01〜03 BLOCKED、Stage B 完了 NO、Stage C/F 承認 NONE、固定4枠 NOT_TESTED、代替方式未採用、保全 PARTIAL、マージ NO を保持する。旧実験の参照には以下の公開記録を用いる。

- [旧障害 #456](https://github.com/tetsujisugimori-coder/memo/pull/456)・[調査 #457](https://github.com/tetsujisugimori-coder/memo/issues/457)
- [旧研究 #458 v7 総括](https://github.com/tetsujisugimori-coder/memo/pull/458#issuecomment-6917353481)・[v6独立照合](https://github.com/tetsujisugimori-coder/memo/pull/458#issuecomment-6916260653)・[移管元引継ぎ](https://github.com/tetsujisugimori-coder/memo/pull/458#issuecomment-7483843630)
