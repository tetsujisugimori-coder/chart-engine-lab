# 2026-12-08 JST・第1便

管理先は [Issue #1](https://github.com/tetsujisugimori-coder/chart-engine-lab/issues/1)。基点はChart-engine-lab main `c50fcc7aab975114991a6163abc4170507dbe34e` / `f5ec2a3276c285cb1c23fcd1f295054c50e316d2`。移管元基点はMemo main `4237b93735acb62e7e95934348119612c5188bce` / `c37ae017751e7d4300063402a91a7b3b37c30784`。

| 担当と環境 | 内容とツール |
| --- | --- |
| Work Cloud・主担当 | Git/Node/npmで固定版照合、Core・アダプター抽出、試験ハーネス、手動CI候補。GitHub連携で進捗と候補を記録。 |
| Work Cloud・棚卸し担当 | 固定Gitオブジェクト、Memo依存、元試験、中央規約、移管台帳を確認。 |
| Work Cloud・編集画面担当 | SVGレンダラーとブラウザー内エディターの実装。 |
| Work Cloud・合成研究担当 | 分離した最小HTMLを作成、Playwrightでイベント順序対照を測定。 |

## 再開点

- 実装候補と試験原票はIssue #1・Draft PRで確認する。再開時にmain/PRのHEADとtreeを再取得し、前回の証拠対象と照合する。
- 中央規約の案件適用、正式CIの起動前確認、独立再取得と原票の保持条件が残る場合は確定する。
- 旧Memo-Nexus #458はPARTIAL、B-P2-01〜03原条件BLOCKED、Stage B完了NO、原因UNKNOWN、C/F承認NONE、固定4枠NOT_TESTED、代替未採用、保全PARTIAL、マージNO。

## Draft提出時の技術状況

- 元実装の関連7スイート492件成功。独立リポジトリ216件、元の全テストを元実装・抽出版で各217件、同一入力13件×14出力で照合。
- Chromium 149.0.7827.0とPlaywright WebKit 26.5でPC 1440px・携帯390px、描画形式、編集拒否、TSV、複数インスタンスと解除を検証。実機Safariは未試験。
- 独立担当の初回審査でエディターAPIの不正データ例外を再現。修正後は無効な項目、有限値違反、複製不能なデータを拒否し、プレビューと前回モデルを維持する。
- 手動CI候補を用意。Actionsの実残量・上限停止・ストレージ参照は未確認のため正式CI未起動。10分のジョブ上限は設定値で、予測実行時間・課金の実測値は未取得。
- 新規合成試験・旧研究の責任境界は `research/README.md`。関連5件への共有結果はIssue #1で追跡する。
