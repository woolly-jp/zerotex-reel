# ZERO-TEX 投稿づくり — 設定チェックリスト

⚠ = BasShu・BIG JOHN INTLでつまずいた箇所

## 1. GitHub
- [ ] woolly-jp で右上「+」→ New repository。**公開**(Public)で作る。⚠ **Repository name** 欄に `zerotex-reel`(Description欄ではない)。READMEなどは追加しない(空のまま)
- [ ] 中身はClaudeが入れる(リポジトリを作ったことを伝える)
- [ ] Settings → Pages: `main` / `/docs`。公開先は `https://woolly-jp.github.io/zerotex-reel/`

## 2. Apps Script(ZERO-TEX専用の新しいプロジェクト)
- [ ] script.new で新規作成、名前「ZERO-TEX投稿づくり」。`Code.gs`、`Review.html` を貼る
- [ ] ⚠ `appsscript.json` は「プロジェクトの設定」→「appsscript.json を表示」にチェックしてから貼る
- [ ] `setup` を実行 → ログの「合言葉」を控える(チャットには貼らない)。管理シートの「投稿曜日」が **空** のままか確認
- [ ] 管理シート「設定」に「スタッフのメール」(投稿する人)を入れる
- [ ] デプロイ → 新しいデプロイ → ウェブアプリ。⚠ アクセスは最初から **「全員」**
- [ ] ⚠ URLに `/a/macros/ドメイン名/` が入っていたら `/macros/` に縮める → 同じURLを ① GitHubの `WEBAPP_URL` ② 管理シートの「確認画面URL」に入れる
- [ ] ⚠ シークレット ウィンドウでそのURLを開き、「投稿の確認」が出るか確認
- [ ] GitHub → Settings → Secrets and variables → Actions に `WEBAPP_URL` と `WEBAPP_KEY`(合言葉。スクリプト プロパティの `WEBAPP_KEY` でも見られる)
- [ ] ⚠ 以後コードを差し替えたら「デプロイを管理 → 鉛筆 → 新バージョン」

## 3. AIの接続
- [ ] console.anthropic.com で ZERO-TEX 用のAPIキーを新しく作る
- [ ] スクリプト プロパティ `ANTHROPIC_API_KEY` に入れ、`testAI` →「AIに接続できました」

## 4. 使用シーンの写真の判定
- [ ] `suggestScenePhotos` を「残り0件」になるまでくり返す
- [ ] 「商品」シートの「使用シーンの写真番号」「季節」をざっと見て、違うものだけ直す
- [ ] 「ブランドの考え」シートの5件を読み、使ってよい内容か確認する(違えば消すか直す)

## 5. 最初の1本
- [ ] `makeNow` を実行 → GitHub の Actions →「動画づくり」→ Run workflow
- [ ] メールが届き、本文にドライブの保存先とキャプション(日本語+英語)が入っているか確認
- [ ] ドライブの「ZERO-TEX投稿素材 / できあがり」に、動画とキャプション.txt が入っているか確認。スマホのドライブアプリから端末に保存できるか確認
- [ ] 確認画面で、動画・キャプション・「要確認」のメモが出るか確認
- [ ] もう一度 `makeNow` → Run workflow。2本目はカルーセル(写真 1.jpg, 2.jpg …)になるか確認
- [ ] 試しに1本、Instagram(@zerotex.official)に手で投稿 → 確認画面の「投稿済みにする」

## 6. 運用開始
- [ ] 管理シートの「投稿曜日」に `月,水,金` を入れる(ここから自動で作られる)
- [ ] 投稿するスタッフに、README の「投稿までの流れ」を渡す
