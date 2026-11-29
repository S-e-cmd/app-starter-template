> 初期kitの参照用スナップショットです。運用コードは独立した非公開repositoryへ移行済みです。新規配備には管理者が指定する独立リポジトリを使用してください。

# Shared Browser Verifier — 初期kit / 未配備

公開starterは配布元のみ。実際の依頼先は新規の非公開GitHub repository。PC側Playwright、Cloudflare Browser Run、D1排他claim、GitHub Issues / Contents APIを利用する。GitHub Actions不要。

## Cloudflare / GitHub設定（別工程）

1. 専用の非公開GitHub repositoryを作成、Issues有効。
2. Node.js 22以上。kitを独立ディレクトリへ配置し npm install、npm test、npx playwright install chromium。lockfileを保存する。
3. npx wrangler d1 create browser-verifier。wrangler.example.jsonをwrangler.jsoncへコピーし、実D1 ID、private JOB_REPO、REQUESTERS_JSON（許可されたIssue作成者login配列）、TARGETS_JSONを設定。初期はCLOUD_ENABLED=false。
4. npx wrangler d1 migrations apply DB --remote。
5. npx wrangler secret put AGENT_TOKEN、WEBHOOK_SECRET、GITHUB_TOKEN。最初の2つは別々の十分長い乱数。GitHub tokenは専用private repo限定のContents read/write、Metadata read。
6. npm run deploy。private repoのWebhookにWorkerの/webhook、application/json、WEBHOOK_SECRET、Issuesイベントのみを設定する。署名確認、非公開確認を行う。
7. TARGETS_JSONの例（実値に置換）: {"demo":{"origin":"https://example.com","paths":["/"],"resourceOrigins":[],"safeClickSelectors":[]}}。管理者が公開HTTPSアプリと必要な静的/API origin、許可path、操作対象を明示。任意URL・任意JS・未承認クリック・書込みメソッド・WebSocketを禁止。GETでも副作用がある対象は登録しない。

## Windows PC（実機操作時）

VERIFIER_URL（Worker HTTPS URL）、AGENT_TOKEN（Workerと同じ秘密）を安全なローカル環境変数として設定し npm run agent。手動試験後、タスクスケジューラでログオン時起動、失敗時再起動、多重起動禁止を設定。外部受信ポート不要。別headless Chromiumを1つだけ起動し、空きメモリ512MiB未満では受注しない。MT4への影響、CPU閾値、スリープ、再起動復旧を実測し、必要に応じ制御を追加する。MT4本体は変更しない。

## 依頼と結果

private job repoで件名 [verify] initial check、本文を次のJSONだけにしてIssue作成。

```json
{"appId":"demo","path":"/","viewport":{"width":1280,"height":800},"steps":[{"type":"expectText","selector":"body","text":"Example Domain"}]}
```

PCは30秒ごとにclaim。cloudはPCの最終claimから90秒以上かつ依頼作成から90秒以上経過した場合に代替（cron周期1分）。D1のleaseで重複claimを防ぎ、期限切れを再取得可能。起動失敗は再queue。cloudは日6回の起動予約上限、同じ依頼を同日中は再試行しない。これは秒数の厳密な計量ではなくprovider側の利用枠が別に適用される。無料枠と課金設定を確認してからCLOUD_ENABLED=trueにする。

結果は results/<issue番号>/report.json と screen.jpg（撮影成功時）。通常ChatGPTからreport取得およびJPEGのbase64取得・画像表示を実証する。observedは観測成功のみ、機能合格ではない。期待値とbuildを照合する。

## 残る実証

依存インストール・Worker配備・D1排他・Webhook署名・許可先・PC稼働/停止/復帰・Cloud制限・通常ChatGPT画像読み戻し・負荷を試験。認証・実データ書込み・注文・決済は別の安全なテスト環境で行う。GitHub履歴に画像が残るため、保存期間・履歴込み削除方針を確立するまで個人情報や機密画面を撮影しない。未配備を稼働済みと扱わない。
