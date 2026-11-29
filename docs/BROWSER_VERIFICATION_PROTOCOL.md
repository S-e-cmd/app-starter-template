# Browser Verification Protocol

公開Webアプリの画面・表示値・操作・通信が今回の目的に関係する場合に適用する。scope、authorization、verification stateは中央ruleを維持する。UIと無関係な変更に画面確認を機械的に要求しない。

## 共通基盤

PC上のPlaywrightを優先し、PC利用不能時のみCloudflare Browser Runを利用する。GitHub Actions、ChatGPT Work、外部AI APIを必須としない。共通基盤本体を各アプリへ複製しない。`tools/browser-verifier/` は参照用の初期kit。運用正本は独立した非公開リポジトリ。Cloudflare側の撮影・操作・結果保存・AIによる画像読み戻しは実証済み。PC側は未接続。

## アプリ設定

公開Webアプリは `verification/browser.config.json` を保持する。初期値は unconfigured。実際のprivate job repository、broker、許可対象を確認し、依頼・実行・結果JSON・画像を通常ChatGPTから取得して画像として認識できることを実証した後だけ configured とする。非公開接続情報・Secretは公開リポジトリへ入れない。

## 検証

1. 変更に必要な画面・操作・期待状態・配備buildを特定。
2. 接続済み共通基盤の非公開依頼先へ検証を依頼。
3. PC優先、利用不能時はCloudflareで実行。
4. 結果JSON、実画像、期待状態、対象build、必要なエラー・通信を照合。撮影成功・HTTP 200のみで機能成功としない。
5. 必要な修正・再配備・再検証を行う。未接続・失敗時は利用可能な代替手段を試し、未確認項目と具体的な残作業を記録する。

初期kitは公開画面の読み取りと許可された副作用のないUI操作のみ。実取引、注文、決済、データ変更、認証画面には別途安全なテスト環境と権限が必要。GETでも副作用があり得る。依頼と結果は非公開管理、保存期間・削除方針を決定する。既存アプリをtemplate形状に合わせるだけの改造はしない。

## 独立実行基盤

実行基盤は独立した非公開repositoryへ移行済み。公開starterのkitは初期実装の参照用であり、運用中の正本ではない。管理者から提供された非公開接続先を使用する。基盤全体の実証と個別アプリの接続状態を区別し、個別アプリは実際の登録・検証結果取得まで unconfigured を維持する。

## 個別アプリの登録

新規公開アプリのURLが確定したら、今回の対象・必要なページ・静的/API origin・副作用のない操作対象を確認する。管理者が許可した対象のみ共通基盤の非公開 `config/targets.json` に登録し、個別の `verification/browser.config.json` に実際のアプリID、公開URL、必要な検証項目を記録する。既存アプリも検証が必要になった段階で同じ方式を使用できる。登録後、非公開Issue経由で実行し、JSONと実画像の読み戻しまで確認する。共通基盤のURL・登録先・Secretを公開ファイルへ記載しない。登録機能の実環境試験は共通基盤の証跡を確認してから使用する。任意URLをIssueに書いて許可を回避しない。アプリ登録だけを理由にCloudflare側の変数・設定を追加しない。
