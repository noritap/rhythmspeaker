# RS レッスン日程 / Google Calendar 直読確認（owner-only）
2026-12-15 JST｜新方式の独立試験。**本番の変更ではない。**

## 目的・現時点の証拠
- 本番のGitHub Actions、Pages、既存の予約画面・RS Walletを変更せず、同じ日程の直読経路を比較する。
- 12/8〜14の現行JSONとGoogle Calendarの1日1回の比較は7回すべて差分0だった。ただしGitHub公開の遅延が再発しない証拠ではない。
- 12/15 04:58 JST、接続済みCalendarから取得した7日分をこの比較器へ入力し、実際のPages JSONと照合。12/15〜21は直読30件 / 現行30件、差分0開始枠。公開元の同期は03:26 JST。約92分前の同期で、実際のレッスン変更→反映の遅延を測った値ではない。
- Nodeテスト12件パス（11件の合成・実行アダプタ試験と1件の実データ比較）。**Apps ScriptホストでのOAuth・Google API呼び出し・画面公開は未実施。** 開発で本番データを書いたりダミーレッスンを作成したりしていない。

## 独立経路
閲覧時、サーバーでGoogle Calendar APIを直接読んで比較する。読み取り専用のOAuth、Asia/Tokyo、今日＋6日、ページング、固定カレンダー・講師・クラス許可リスト、受付状態の照合、個人情報非表示、障害時は未取得。別のカレンダーへフォールバックしない。現行JSONは比較専用でネットワーク失敗時も直読の代替にしない。試験画面が開いている間だけ5分間隔＋手動更新。

## 非公開試験の設置手順
1. [Google Apps Script](https://script.google.com/) で新しい独立プロジェクトを作成。レッスン296の正規アカウントを利用する。既存のプロジェクトは上書きしない。
2. このディレクトリの `Code.gs`、`Index.html`（Apps Script UIのファイル名は Index）、`appsscript.json` を設定する。プロジェクト設定でマニフェスト表示を有効にする。Calendar advanced service v3が有効であることを確認する。
3. Script Propertiesで `RS_LESSON_CALENDAR_ID` に、接続済みのレッスン296の正確なCalendar IDを設定。GitHub・チャット・クライアントHTMLにIDや認証情報を入れない。CalendarListの名前、タイムゾーン、読取権限、IDが一致しなければ取得停止。
4. [デプロイ](https://developers.google.com/apps-script/guides/web?hl=ja) のウェブアプリ設定は「自分として実行」「自分のみアクセス」。公開・全員・匿名は不可。OAuthはマニフェストにあるcalendarlist.readonly・events.readonly・外部GETのみ。画面・同意内容を確認し、本人が承認する。権限が過剰な場合は中止。
5. 取得を試行し、時刻・件数・開始枠差分・APIエラー表示を確認。別のアカウントやログアウト状態からアクセス不可であることも確認。ユーザーが実際のURLを開いた状態で確認できるようにする。到達確認前は設置済みと呼ばない。

## 次の合格条件
- その画面を開いた状態で、ノリさんが通常業務として行った実際の変更（追加・時間変更・代講・CLOSE・取消・新規／取消のゼロ日）を観測する。検証のために本番カレンダーを改変しない。
- 変更前後の公開フィールドが異なることを確認。カレンダーの更新メタデータと「差分を初めて観測した時刻」を分離し、本当に日程が15分以内に反映したことを測る。時刻だけ更新された行は成功に数えない。
- API失敗・非公開行・未知の形式はfail-closed。フィールドの許可リストは現行正本より厳しい試験用。未照合レッスンを0件とは表示しない。
- 実運用用APIには、既存の `tools/sync_public_classes.py` と `tools/public_class_projection.py` の正本を再利用して厳密な契約互換を検証する（HMAC由来の同一 opaque session ID、revision、曜日時刻、容量、CLOSE、取消、private filtering、正常0件、失敗時の期限切れ停止）。ここでは意図的に公開IDと決済revisionを生成しない。画面が閉じていても稼働するサーバー側キャッシュと独立監視は次段階。
- 現行HP・Wallet切替は承認後。Walletの参加／精算照合のrevision互換とロールバックを別途確認。TIPS・残高・決済・台帳は一切変更しない。

## ローカルテスト
```sh
node --test tools/calendar-direct-preview/test.cjs
```
実データ照合は手元の一時ファイルを指定する（生データやファイルをコミットしない）。比較器の合成テストとホストのライブアクセス検証は異なる。
```sh
RS_COMPARE_ACTUAL=/path/to/authorized-sanitized-calendar.json \
RS_COMPARE_PUBLIC=/path/to/live-public-json.json \
RS_COMPARE_AT=2026-12-15T04:58:59+09:00 \
node --test tools/calendar-direct-preview/test.cjs
```
