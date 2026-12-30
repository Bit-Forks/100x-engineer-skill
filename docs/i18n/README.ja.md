<!-- Built with github-readmes. The pictures are generated files, edit the spec and build again. -->

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (min-width: 760px)" srcset="../img/readme/ja/100x.lg.still.svg">
    <source media="(prefers-reduced-motion: reduce)" srcset="../img/readme/ja/100x.sm.still.svg">
    <source media="(min-width: 760px)" srcset="../img/readme/ja/100x.lg.svg">
    <img src="../img/readme/ja/100x.sm.svg" width="840" alt="100x Engineer Skill · 始めたことを最後まで · Cursor/SpaceXSI で 18 か月間の研究開発 · 夜の街角に明かりのついた理髪店とガイ・フォークスの仮面">
  </picture>
</p>

<div align="center">

# 100x ENGINEER SKILL

**完成したプロダクトひとつは、100 個のデモに勝る**

あなたのデモで、金曜日の理髪店の最後の一枠を私が予約しました。あなたも同じ枠を予約できてしまいます。

Claude Code · Codex · ほか70+<br>100x は、作り始めたアプリの完成をエージェントに手伝ってもらうためのスキルと CLI です。

**エージェントは「直った」と言う。100x はチェックを実行し、修正で何が変わったかを示します** · [クーポン修正の証跡](../examples/fix-receipt.md#historical-receipt)

**Node 22+ · Git** · [インストール（SHA-256）](../install.md#install-a-pinned-release)<br>CLI · `100x install --also claude`<br>Claude · `/100x-setup`<br>Codex · `$100x-setup`

**[アプリを完成させる](#じっくり仕上げる)** · [修正を試す](#クイックスタート) · [インストール](#インストール) · [モード](#モード) · [ドキュメント](#ドキュメント)

**今週、ベンチマーク第1弾を公開**

<p align="center">
  <a href="#スポンサー募集中"><picture><source media="(min-width: 760px)" srcset="../img/readme/ja/sponsor.lg.svg"><img src="../img/readme/ja/sponsor.sm.svg" width="840" alt="スポンサー · [ここにバナーを掲載]"></picture></a>
</p>

<p align="center">
<a href="https://trendshift.io/repositories/378317?utm_source=trendshift-badge&amp;utm_medium=badge&amp;utm_campaign=badge-trendshift-378317" target="_blank" rel="noopener noreferrer"><img src="../img/badges/trendshift.webp" alt="DeadInternetStudios/100x-engineer-skill | Trendshift" width="250" height="55"/></a>
<br>
<a href="https://github.com/DeadInternetStudios/100x-engineer-skill/actions/workflows/ci.yml?query=branch%3Amain" title="main ブランチのビルド状況"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/build.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/build.svg?row=lg&v=2" width="284"><img src="https://deadinternet.com/badges/100x-engineer-skill/build.svg?row=sm" alt="main ブランチのビルド状況"></picture></a>
<a href="https://github.com/sponsors/DeadInternetStudios" title="GitHub で 100x のスポンサーになる"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/sponsor.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/sponsor.svg?row=lg&v=2" width="284"><img src="https://deadinternet.com/badges/100x-engineer-skill/sponsor.svg?row=sm" alt="GitHub で 100x のスポンサーになる"></picture></a>
<br>
<a href="https://github.com/DeadInternetStudios/100x-engineer-skill/releases" title="バージョン: 0.2.1 · beta"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/release.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/release.svg?row=lg&v=2" width="140"><source media="(min-width: 0px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/release.svg?row=sm"><img src="../img/badges/release.svg" alt="バージョン: 0.2.1 · beta"></picture></a>
<a href="https://nodejs.org/" title="node: ≥ 22"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/node.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/node.svg?row=lg&v=2" width="140"><source media="(min-width: 0px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/node.svg?row=sm"><img src="../img/badges/node.svg" alt="node: ≥ 22"></picture></a>
<a href="../../LICENSE" title="ライセンス: MIT"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/license.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/license.svg?row=lg&v=2" width="140"><source media="(min-width: 0px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/license.svg?row=sm"><img src="../img/badges/license.svg" alt="ライセンス: MIT"></picture></a>
<a href="https://github.com/DeadInternetStudios/100x-engineer-skill" title="GitHub のスター数"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/stars.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/stars.svg?row=lg&v=2" width="140"><img src="https://deadinternet.com/badges/100x-engineer-skill/stars.svg?row=sm" alt="GitHub のスター数"></picture></a>
<br>
<a href="https://coderabbit.ai" title="CodeRabbit のレビュー数"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/reviews.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/reviews.svg?row=lg&v=2" width="140"><img src="https://deadinternet.com/badges/100x-engineer-skill/reviews.svg?row=sm" alt="CodeRabbit のレビュー数"></picture></a>
<a href="../readme/checks.md" title="Trust HubとSocketによるセキュリティ監査"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/security.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/security.svg?row=lg&v=2" width="140"><img src="https://deadinternet.com/badges/100x-engineer-skill/security.svg?row=sm" alt="Trust HubとSocketによるセキュリティ監査"></picture></a>
<a href="https://scorecard.dev/viewer/?uri=github.com/DeadInternetStudios/100x-engineer-skill" title="OpenSSF Scorecard"><picture><source media="(min-width: 1100px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/scorecard.svg?row=lg&v=2"><source media="(max-width: 540px)" srcset="https://deadinternet.com/badges/100x-engineer-skill/scorecard.svg?row=lg&v=2" width="140"><img src="https://deadinternet.com/badges/100x-engineer-skill/scorecard.svg?row=sm" alt="OpenSSF Scorecard"></picture></a>
</p>

</div>

## クイックスタート

[指定バージョンのインストール手順](../install.md#install-a-pinned-release)に従い、各コマンドが成功してから次に進みます。新しいセッションで、Claude Code なら `/100x-setup`、Codex なら `$100x-setup` だけを送信し、設定が保存されたことを確認してください。

**[問題のあるカートをダウンロード](../examples/100x-coupon.zip?raw=1)** · [ZIP のチェックサム](../examples/100x-coupon.zip.sha256)

ZIP を新しい一時フォルダーに展開します。[演習の手順](../examples/coupon/README.md)に従い、そこで `git init -q` と `node --test checks/cart.mjs` を実行します。最初のテストは失敗するはずです。そのコピーをエージェントで開き、次の一行を送信してください。

```text
/100x カート画面でクーポンを使うと、合計金額が下がるはずなのに上がってしまう
```

`SAVE10` を使うと、カートの合計が $49.00 から $53.90 に上がります。修正後は $44.10 になるはずです。コピーしたフォルダー内で `100x proof show` を実行すると、修正の証跡と未確認の項目が分かります。

## じっくり仕上げる

作りかけのアプリや新しいアイデアを Cook に渡します。顧客に必要なものを考え、足りない部分を作り、新しいコピーで README の手順を試します。

Cook には数時間かかることがあり、プランの利用枠を大きく消費する場合があります。既定では、見た目や使い勝手を改善する工程をレビュー付きで三回、通常のレビューを最大五回行います。回数は設定で変更できます。

レビューは合計 15 ラウンドまで延長できます。リリースできる状態になったとき、三回連続でリリース判定に改善が見られなかったとき、または残り時間が足りないときに終了します。Cook は締め切りが設定された場合にだけ計時します。

単独で導入したスキルでは、ホスティングサービスにサインインしているとプレビューが自動で公開されることがあります。Claude プラグインはビルドをローカルに保ちます。プレビューを既定で無効にするには `100x config set deploy.preview off --global` を実行します。プロジェクト内で `100x config get deploy.preview` を実行して、実際に適用される設定を確認してください。本番へのデプロイには明示的な許可が必要です。

**すでに作り始めていますか？** [プロジェクトのクリーンなコピーを開きます](../finish-an-app.md)。Claude Code ではコマンドだけを送信し、Codex では `$100x-cook` を使います。

```text
/100x-cook
```

**ゼロから始めますか？** 新しい空のプロジェクトを開きます。`/100x-mockup` なら独立したレビューなしで約 15 分で初期案を確認できます。全体を作るには次の一行を送ってください。

```text
/100x-cook a booking app for my barbershop
```

理髪店では、金曜日までに大事なテストがあります。二人が最後の枠を同時に予約しようとしても、予約できるのは一人だけです。[チェック項目](../../skills/100x/references/product.md) · [費用](#費用) · [権限](#触れる範囲)

<p align="center">
  <img src="../img/readme/ja/asked.svg" width="400" align="top" alt="入力したこと · 予約アプリ · 私の理髪店のために">
  <img src="../img/readme/ja/needed.svg" width="400" align="top" alt="ほかにも対応すべきこと · 二人が同じ枠を予約 — 枠を取れるのは一人だけ · 通信が途切れた場合 — 入力した内容は何も失われない · 他の人の予約 — 誰も見たり変更したりできない · パスワードを忘れた場合 — もう一度入る方法がある · スマートフォンで来る新規客 — 最初に何をすべきか分かりやすい · 新しいコードのコピー — README を読めば動かせる">
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (min-width: 760px)" srcset="../img/readme/ja/cook.lg.still.svg">
    <source media="(prefers-reduced-motion: reduce)" srcset="../img/readme/ja/cook.sm.still.svg">
    <source media="(min-width: 760px)" srcset="../img/readme/ja/cook.lg.svg">
    <img src="../img/readme/ja/cook.sm.svg" alt="洗い出す — 完成したアプリに必要なもの · 構築する — リストに沿って実装する · 確認する — 別の審査役に依頼する · 繰り返す — レビュー回数の上限まで">
  </picture>
</p>

`.100x/REPORT.html` で判定結果とその理由を確認してください。最終レビューが完了していない場合は `UNREVIEWED` と表示されます。前の段階でレビューが行われている場合はあります。

## アプリの例

<p align="center">
  <img src="../img/readme/ja/arcade.svg" width="400" align="top" alt="01 · [近日公開]">
  <img src="../img/readme/ja/desk.svg" width="400" align="top" alt="02 · [近日公開]">
</p>

## 一度にひとつの仕事を任せる

`/100x` は仕事の規模を見極め、必要な範囲を超えて手を広げません。

| 入力する内容 | 得られるもの |
|---|---|
| `/100x the coupon on the cart page adds money instead of taking it off` | **修正** · バグを再現して見せ、原因を直し、同じ手順でもう一度確認します |
| `/100x show a message when the coupon code doesn’t exist` | **新機能** · プロジェクトの既存のやり方に沿って実装し、実際に試し、別の担当者にレビューを依頼します |
| `/100x an invoice app for freelancers` | **アプリ** · アプリを一通り実装し、実際に行ったチェックとレビューをレポートにまとめます |

### 証跡で分かること

この[過去の実行例](../examples/fix-receipt.md)では、小さなショップにバグを仕込みました。新しい練習用プロジェクトでは、HTTP 経由でカートをチェックします。ブラウザーでの表示とフォーム自体は検証の対象外です。

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="../img/readme/ja/receipt.still.svg">
    <img src="../img/readme/ja/receipt.svg" width="400" align="top" alt="逆効果のクーポン · SAVE10 で $49.00 の合計が $53.90 に上がった · 出力に $44.10 がありません · 修正 · src/cart.mjs · SAVE10 で同じカートの合計が $44.10 に下がる">
  </picture>
  <img src="../img/readme/ja/norules.svg" width="400" align="top" alt="次の場合は証跡を出さない · バグが一度も示されなかった — 誰も見ていないバグの修正では何も証明できない · まだ失敗するものがある — 失敗するチェックが一つあれば十分 · あとからコードが変わった — もう一度試す必要がある">
</p>

<!-- benchmark: keep hidden until the owner approves the records -->

<div align="center">

<sub><a href="../../README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.zh.md">中文</a> · <a href="README.pt.md">Português</a> · <a href="README.ru.md">Русский</a> · <b>日本語</b> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.ar.md">العربية</a> · <a href="README.hi.md">हिन्दी</a> · <a href="README.ko.md">한국어</a> · <a href="README.id.md">Bahasa Indonesia</a> · <a href="README.tr.md">Türkçe</a> · <a href="README.vi.md">Tiếng Việt</a> · <a href="README.bn.md">বাংলা</a> · <a href="README.it.md">Italiano</a> · <a href="README.pl.md">Polski</a> · <a href="README.th.md">ไทย</a> · <a href="README.uk.md">Українська</a> · <a href="README.nl.md">Nederlands</a></sub>

</div>

## 手に入るもの

アプリを作った場合は、`.100x/REPORT.html` で起動手順、スクリーンショット、チェック結果、レビューを確認できます。[レポートのサンプルを見る](../readme/pictures/morning-gallery.jpg)

エージェントは[作業中の判断を記録します](../pipeline.md)。`verify/ledger.tsv` にはチェック項目と証拠が並びます。各チェックは、仕込んだバグを検出できることが条件です。チェック後にコードが変わったら、結果を使う前にもう一度実行してください。

<details>
<summary>形式検証の対象<br>&nbsp;</summary>

100x は要件を、変更後も常に成り立つべき規則である**不変条件**に変換し、形式検証で確かめます。

レストランの勘定を割り勘にするアプリを考えてみましょう。確認できるルールのひとつは、すべての分担額の合計が、一セント単位まで、勘定とチップの合計に一致することです。もうひとつは、誰の分担額もマイナスにならないことです。

100x はプログラムの小さな一部について、[六つの性質](../verification.md#the-six-properties)をモデル化します。実際の関数をそのモデルに対して実行し、次に[各部分の間で受け渡されるもの](../verification.md#blocks-and-the-system)を確認します。合格は、モデルと、チェッカーが実際に訪れた入力だけを対象にします。

</details>

私は [DollarFlow](https://dollarflow.com/) の開発に 100x を使いました。[ホームページ](../readme/pictures/dollarflow-home.webp) · [評価額のチャート](../readme/pictures/dollarflow-valuation.webp) · [ほかのプロジェクト](../built-with.md)

## エージェントが「ほぼ動く」で止まる理由

株式リサーチアプリで次のように依頼してみましょう。以下は架空の例です。

```text
/100x 私の株式リサーチアプリで、どの銘柄でも S&P 500 と比較できるようにして
```

### 1. 「動く」が実際に何を意味するのか、誰も書き留めていない

企業が株式を二分割すると、投資家は一セントも失わずに、各株の価格が半分になることがあります。未調整の株価をグラフにすると、チャートは暴落を示します。100x は構築を始める前に、株式分割を明記した[テスト可能な仕様](../examples/stock-comparison-prompt.md)を書きます。

### 2. エージェントが自分の作業を自分で確認する

レビュー担当者が新規上場株を試します。指数の線はその株の線より数か月前から始まるため、比較が誤解を招きます。構築担当者は両方の線を共通の最初の日に揃え、テストを追加します。

以前の README の[レビュー](../examples/readme-review.md)では、レビュー担当者が壊れた言語リンクを試し、リンクのテストがそれを通してしまうことを見つけました。スマートフォンサイズでのラベルも確認しました。

### 3. まとめは記憶から作られる

`100x finish` は保存された証拠から要約を書きます。完了した依頼には証拠が必要です。取りやめた依頼には、代わりに理由が必要です。以下は、株価チャートの例を模擬実行したときにコードが出力するメッセージです。

<details>
<summary>サンプルレポートを読む<br>&nbsp;</summary>

```text
Compare with the S&P 500: ready to ship.
The split math matches a hand count and both lines start on the same day. Dividends are not counted yet.

The moment: Type a ticker and both lines start at 0% on the same day, so the gap is the whole story
Run: npm run dev
Open: http://localhost:5173/compare
Try first:
1) Type a ticker you hold and read the gap to the index
2) Pick a stock that split two for one and check the split day shows no drop
3) Pick a stock listed this year and see where both lines start

Must not break: numbers passed (Percent change across a two-for-one split matches a hand count on 40 split cases, 0 failing)
Review (claude-opus-5-5): 9 flagged, 7 fixed, 1 rejected, 1 deferred
Judge rounds: 5 of 5 done, and the last word was ready to ship
Looked at: the code and how it behaves, the UI and UX and whether it is ready to ship
Screen sizes: 0 broken, 2 weak, 15 sizes and 148 elements checked
Asks: 9 of 9 closed

Report: file:///Users/you/projects/research-app/.100x/REPORT.html
Next likely asks: Count dividends in the comparison; Show the gap for several stocks in one table
```

</details>

## 費用

作業にはエージェントのプランの利用枠を使います。レビューを追加するほど消費は増えます。Cook の実行時間を制限するには、`by 6am` のように締め切りを指定してください。

通常のアプリ開発では、既定で見た目や使い勝手を改善する工程を一回、レビューを最大二回行います。機能追加は一回レビューします。修正は同じチェックを再実行して確認します。

`100x config preset lite --global` で通常の工程を軽くできます。Grind ではラウンドが追加される場合があります。[プランとセットアップ](../plans-and-setup.md)

## 触れる範囲

100x はあなたの権限でプロジェクトのコマンドを実行します。他人のリポジトリでチェックを実行する前に、`verify/ledger.tsv` を読んでください。作業内容は `.100x/` と `verify/` に保存されます。インストーラーはホームディレクトリにもファイルとリンクを作成します。

単独スキルでは、エージェントとレビュー担当者は、作業内容をそれぞれのモデル提供元に送信します。100x には独自の分析機能やサーバーはありません。単独で導入したスキルは、サインイン中にプレビューを自動でデプロイすることがあります。Claude プラグインではプレビューと本番へのアップロードはご自身で行います。本番へのデプロイには、あなたの明示的な依頼が必要です。[ファイル、権限、ダウンロード](../../SECURITY.md#what-the-tool-does-on-your-machine)。

## インストール

Node 22+、Git、`SKILL.md` ファイルを読み込めるエージェントが必要です。[指定バージョンとその SHA-256 を確認する](../install.md#install-a-pinned-release)。エラーが出たらそこで中断してください。

共有フォルダーを使うクライアントでは `100x install` を、Claude Code では `100x install --also claude` を実行します。`100x doctor` でファイルを確認し、新しいセッションでスキルが認識されることを確かめてください。

[Claude プラグイン](../../plugins/100x/README.md) の名前は `100x-engineer` です。`/100x-engineer:100x-setup` でセットアップします。CLI は別途インストールしてください。プラグインは `100x claude` を使い、設定をこのプロジェクトの `.100x/claude-config.json` にのみ保存します。共有スキルのリンクは作らず、依頼されたレビューには Claude のみを使います。[スキルのみを導入する方法](../install.md#with-skillssh)でも、プラグインを使う場合でも、コマンドラインツールは必要です。

セットアップコマンドだけを送信してください。実装とレビューの担当を選び、五つの選択内容と設定の適用範囲が依頼どおりか確認します。[セットアップとプラン](../plans-and-setup.md)

Claude Code、Cursor、Grok、Gemini CLI、GitHub Copilot は `/` でスキルを開始します。Codex は `$` を使い、`$100x-setup` や `$100x` のように入力します。Pi は `/skill:` を使い、`/skill:100x-setup` や `/skill:100x` のように入力します。OpenCode は `@` で呼び出し、`@100x` のように入力します。各アプリの呼び出し方法と、それを明記したページは [docs/harnesses.md](../harnesses.md) にあります。製品全体を作るなら `/100x-cook`、夜に席を離れるときは `/100x-overnight`、まず見てみたいときは `/100x-mockup` を使ってください。Pi では `/skill:100x-overnight` と `/skill:100x-mockup` です。

<details>
<summary>信頼できるチェックアウトからインストールする<br>&nbsp;</summary>

```bash
./scripts/install.sh --also claude --dry-run
./scripts/install.sh --also claude
```

表示されたパスを確認し、プレビューが成功した場合にだけ二つ目のコマンドを実行してください。スクリーンショットを撮るには、`100x browsers` で Playwright をインストールします。

`100x install --uninstall` は記録済みのリンクを削除します。[削除後に残るもの](../install.md#resolve-an-install-conflict)も確認してください。

</details>

<!-- harnesses:start -->
## お使いのエージェントに対応

100x のインストール先は、ユーザー単位で導入できるものが 72 種類、プロジェクト単位でのみ導入できるものが 2 種類あります。

- **共有フォルダーを使う 23 種類** · `100x install` で Codex、Cursor、Grok、OpenCode、Pi、Gemini CLI などが使う `~/.agents/skills` にリンクを作成
- **アプリ固有のリンクが必要な 49 種類** · Claude Code には `100x install --also claude`、ほかの対象には `100x install --also <id>` を使用。`100x install --also all` は既存のアプリ用フォルダーを使うため、複数のクライアントにリンクを作成する場合あり
- **指定フォルダーとプロジェクトへのインストール** · 指定パスには `100x install --also-dir <folder>`、リポジトリのコピーには `100x install --project` を使用。チェックアウト内でアプリ固有のフォルダーを使うには `--project-apps <id>` を追加
- **OpenCode** · 必要に応じて `100x install --also opencode` で専用のスキルフォルダーにリンクを作成。呼び出すときは `@100x` を使用
- **DeepSeek Harness** · [DSH バンドル](../dsh.md)をインストール

[対応するスキルフォルダーと呼び出し方を調べる](../harnesses.md)
<!-- harnesses:end -->

## モード

100x はスキルの集まりで、それぞれをモードと呼びます。使うにはモード名を入力します。メッセージ中の単語でモードが選ばれることはないので、`/100x an overnight oats app` はオーバーナイトオーツのアプリを作ります。

| 入力するもの | 用途 | 内容 |
|---|---|---|
| `/100x` | 構築 | 修正、機能追加、アプリ開発に対応。仕事の規模を見極め、最後に検証の証拠を示します |
| `/100x-cook` | 構築 | 製品を計画・実装し、新しいコピーで試して、制限内でレビューの指摘を修正します |
| `/100x-mockup` | 構築 | 15 分で試作を見られるようにします。中心となる操作が動けば十分で、レビューは省きます |

<details>
<summary>残り 11 種類のモードを表示<br>&nbsp;</summary>

| 入力するもの | 用途 | 内容 |
|---|---|---|
| `/100x-overnight` | 構築 | 席を離れるときに使います。一つ以上のアイデアを決めた時間だけ進め、エージェントが止まったら再開を促します |
| `/100x-wrapup` | 構築 | 締め切りに向けて主な操作の流れを動くようにし、残りを隠します |
| `/100x-solo` | 構築 | サブエージェント、ヘルパー、第二のモデルを使わず、一つのチャットで作業を終えます。自分の作業を別の視点から評価して書面に残し、第三者のレビューを受けていないことをレポートに明記します |
| `/100x-judge` | レビュー | 既存の成果物に絞ってレビューします |
| `/100x-grind` | レビュー | リリースできると判定されるまで、レビューと修正を繰り返します。改善が見られないリリース判定が三回続いたとき、15 ラウンドに達したとき、または時間切れで終了します |
| `/100x-status` | 実行 | 実行状況を六行以内で示します |
| `/100x-continue` | 実行 | 利用上限などで止まった実行を再開します |
| `/100x-report` | 実行 | 完了したすべての成果物を良いものから順に表示します。新規の構築は行いません |
| `/100x-adhd` | 計画 | 一問ずつ短くやり取りし、漠然としたアイデアを計画にまとめます。あなたの合図で構築を始めます |
| `/100x-setup` | セットアップ | 利用プランについて一つ質問し、モデルごとの役割を設定します |
| `/100x-bakeoff` | 100x のテスト | 同じエージェントが同じアイデアを 100x あり・なしの両方で実装し、使用の有無を伏せた審査で比較します。モード自体は比較テストを担います |

</details>

### 数字フレーズ

メッセージにこれらを加えると実行の内容が変わります。`/100x`、`/100x-cook`、`/100x-overnight` で使えます。`/100x-cook` では、時間は上限として扱われ、完了したら早めに止まります。「fast」や「quick」のようなほかの言葉は何も起こしません。

| 書くもの | 何が起きるか |
|---|---|
| `3 versions` | アイデアを 3 バージョン作り、いちばん良いものを仕上げます。1 から 12 まで指定できます |
| `for 10 hours`、`for 2 days`、`until 6am` | 指定した時間をすべて使って作業します |
| `5 rounds of judging` | 指定した回数だけレビューします |
| `max 5 subagents` | 同時に動かすサブエージェントは最大 5 体。既定はヘルパー 1 体 |

```text
/100x-overnight 3 versions of a farming game, for 8 hours, max 3 subagents
```

各実行は最初に、理解したフレーズを一覧表示するので、読み違いに気づけます。

時間を指定すると、時間切れまでラウンドを重ねて作業を続けます。各ラウンドはプロジェクトを新しい視点で見て、役に立った変更は残し、役に立たなかった変更は元に戻します。

## テストが見逃したもの

[Plain Reckoner](https://plainreckoner.com/blog/100x-engineer-skill-formal-verification-test/) は、支払いの例から[整数チェック](https://github.com/DeadInternetStudios/100x-engineer-skill/issues/26)を削除しました。テストは合格しました。小数を試したものはひとつもありませんでした。

その例に 95 件の変更を一つずつ試しました。元のチェッカーは **95 件中 77 件** を検出しました。チェックを書き直す時点で、どの変更を見逃したかは分かっていました。新しいチェッカーは同じセットで **95 件中 95 件** を検出しました。これは既知の抜けを塞いだことを示します。まだ試していないバグについては何も語りません。

[実験を読む](../verification.md#what-a-pass-can-hide) · [回帰テストを見る](../../test/property-checker-strength.test.mjs)

<details>
<summary>クローンで不具合を再現する<br>&nbsp;</summary>

提供されている例をそのまま実行します。

```sh
node skills/100x/assets/property-checker.mjs
```

そのファイルのコピーを作ります。コピーの中で、モデルはそのままにして、`pay` の実装から `!Number.isInteger(amount) ||` を削除します。コピーを実行します。`FAIL  guard:pay` と `Steps: pay(1.5)` を探します。

</details>

## よくある質問

**vibe coding で作り始めたアプリにも 100x を使えますか？** はい。[どこまで任せるか決めましょう](../finish-an-app.md)。一つのバグや機能には `/100x` を使います。Cook はプロダクトにほかに何が必要かも判断できます。

**うちのエージェントはすでに何時間も動かせます。なぜこれを使うのですか？** `/100x-cook` は作る内容と確認手順を明文化します。独立したレビューで、実装担当が見逃した問題を発見できることがあります。

**実行が止まったらどうなりますか？** 利用上限がリセットされた後、同じフォルダーで `/100x-continue` を使ってください。進捗は `.100x/STATE.md` に保存されています。

**単一のモデルでも使えますか？** はい。`/100x-solo` では、構築担当者が自分の作業に書面で異議を唱えます。ほかの誰もレビューしていないことをレポートに明記します。利用可能なレビュー担当者がいない通常の実行には、`UNREVIEWED` と表示されます。

**合格がアプリの正しさを証明しますか？** いいえ。網羅的なチェックは、そのモデルの到達可能なあらゆる状態を訪れます。有界探索は上限で止まります。サンプリングによるチェックは、試したケースだけを対象にします。[結果の読み方](../verification.md)。

**エージェントの設定を変更しますか？** セットアップは 100x の設定を保存し、エージェントのモデル、推論の強さ、サインイン状態はそのままにします。`.100x/` のないプロジェクトでローカルにセットアップする場合、`100x init` がプロジェクトファイルを作成し、必要なら Git を初期化して、`.100x/` を `.git/info/exclude` に追加します。

## ドキュメント

| ページ | 内容 |
|---|---|
| [インストールの詳細](../install.md) | すべてのインストール方法と、インストーラーが触れるすべてのファイル |
| [対応アプリ](../harnesses.md) | `SKILL.md` を読み込むすべてのアプリ、そのスキルフォルダー、スキルの呼び出し方法 |
| [100x の使い方](../using.md) | 一晩離れるとき、レポートページ、ヘルパースキル |
| [形式検証](../verification.md) | 六つの性質、チェック項目と証拠の一覧、検証済みの意味、ブロックがどう組み合わさってシステムになるか |
| [パイプラインと最終メッセージ](../pipeline.md) | すべてのステップの詳細と、`100x finish` が確認する内容 |
| [セットアップとプラン](../plans-and-setup.md) | おすすめの Claude Code 設定、lite プリセット、プランごとの設定 |
| [設定](../settings.md) | すべての設定キー |
| [CLI とファイル構成](../cli.md) | すべての `100x` コマンドと、ファイルの置き場所 |
| [実例](../examples/stock-comparison-prompt.md) | [修正の実際の証跡](../examples/fix-receipt.md)、株価チャートのプロンプト全文、[予算アプリ](../examples/budget-app-prompt.md)のプロンプト、そして[この README でレビュー担当者が見つけたもの](../examples/readme-review.md) |
| [コントリビュートの詳細](../contributing.md) | リポジトリの構造、各 CI チェックが証明するもの、変更をテストする方法 |
| [設計メモ](../design.md) | 100x がこう動く理由 |
| [セキュリティ](../../SECURITY.md) | 問題の報告方法、ツールがあなたのマシンで触れるもの、リリースを確認する方法 |

## コントリビュート

[バグを報告するか、修正を寄稿する](../../CONTRIBUTING.md)。脆弱性を報告する前に[セキュリティポリシー](../../SECURITY.md)を読んでください。

## スポンサー募集中

100x は無料のオープンソースで、一人で作られています。運営は無料ではなく、その費用を賄うスポンサーを探しています。

スポンサー資金の使い道

- **推論** · レビューや条件を揃えた比較テストでのモデルの呼び出し
- **テスト** · 二つの Node バージョンで実行する五つのビルドジョブと、定期的なパーサーのチェック
- **CI/CD** · セキュリティスキャン、リリースビルド、各アーカイブを元のソースまでたどれることの確認
- **保守** · モデルやエージェントアプリの変化に合わせたスキルの更新

### スポンサーが得られるもの

手頃な月額料金で、私が公開するすべてのスキルの README（翻訳版を含む）に、御社のバナーを掲載します。

### お問い合わせ

[numbers@deadinternet.com](mailto:numbers@deadinternet.com) までメールしてください。詳細をお送りします。

100x がお役に立ったなら、この活動を続けるための直接的な支援になります。ありがとうございます。

## クレジット

*100x は Lauren Tan の [pstack](https://github.com/cursor/plugins/tree/main/pstack) を発展させたものです*

私は元 Cursor のエンジニアです。[pstack からの変更点](../../NOTICE.md) · [上流プロジェクト](../upstream.md) · [MIT ライセンス](../../LICENSE)

<p align="center">
  <img src="../img/readme/ja/star.svg" width="400" alt="スターを付けて後から見つけやすくする">
</p>
