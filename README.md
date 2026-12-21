# Chart-engine-lab

Memo-Nexusからデータ処理と配置計算を引き継いだ、独立Chartアプリの第1次試作です。ブラウザー内でグラフを編集できます。実行時の外部ライブラリはありません。

## 起動

Node.js 24以降で `npm start` を実行し、`http://127.0.0.1:4173/` を開きます。試験を実行する場合は `npm ci --ignore-scripts` を先に実行してください。

- `npm test` でCore・Markdown契約を確認します。
- `npm run test:upstream -- /path/to/memo` で指定した固定版の原試験と移管先を比較します。対象のHEADは `4237b93735acb62e7e95934348119612c5188bce` です。
- `npx playwright install chromium webkit` の後に `npm run test:browser` で主要操作を検証します。対応する開発環境では `CHART_BROWSER=chromium` または `CHART_BROWSER=webkit` で個別実行できます。

[データ・API・試験契約](docs/architecture.md) · [棚卸し](docs/inventory.md) · [移管台帳](docs/migration-ledger.json) · [保全](docs/preservation.md) · [作業記録と再開点](docs/progress.md) · [初期開発 Issue #1](https://github.com/tetsujisugimori-coder/chart-engine-lab/issues/1)

## 第2次UI比較試作

同じサーバーの `http://127.0.0.1:4173/studio/` を開くと、表から編集、グラフから編集、手順で作成、暫定統合案を比較できます。現在の画面は 所有者の採用審査に向けた候補です。 [操作確認と比較設計](docs/studio-v2.md) · [第2次開発 Issue #3](https://github.com/tetsujisugimori-coder/chart-engine-lab/issues/3)
