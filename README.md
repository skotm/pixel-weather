# ピクセル天気（pixel-weather）

気象庁の予報を、小さなピクセルアートの風景で辿る天気アプリです。
気温バーと大きな気温数字だけは Open-Meteo の時間別予報を使います。

絵の上を横にドラッグすると1日の中を移動でき、空の光・色・天気・気温が
連動します。真夜中を跨ぐと前後の日へ移り、ダブルタップ・Esc・1分の放置で
現在時刻に戻ります。詳細・週間予報・地点（気象庁の一次細分区域）の
追加・切替・現在地の区域特定・日本語/English・°C/°F切替は、右下の
≡ から開くシートにあります。

**Pixel art by [Aaditya Chowdhury](https://x.com/AadiChowdhury7)**,
from [chatcn](https://chatcn.dev/docs/components/pixel-weather).

## 動かし方

ビルド不要の静的Webアプリです。ES modules と Web Worker を使うため、
`file://` ではなく HTTP サーバー経由で開いてください。

```sh
npm run serve   # python3 -m http.server 8000
# http://localhost:8000/ を開く
npm test        # node --test
```

GitHub Pages では main ブランチの直下をそのまま公開できます。

## PWA

ホーム画面に追加できます（iPhone は Safari の共有メニューから
「ホーム画面に追加」、Android はブラウザの「アプリをインストール」）。
アプリ本体は端末にキャッシュされ、オフラインでも開きます。その場合
予報は前回取得分を、その旨を明示して表示します（予報そのものは
Service Worker ではキャッシュしません）。

## データについて

天気は気象庁、気温バーと大きな気温数字だけ Open-Meteo です。
画面下部には出典を分けて常時表示します
（例「予報：気象庁（12月24日17時発表）・気温：Open-Meteo」）。
発表官署と詳細はシートにあります。

- **地域時系列予報（VPFD、気象庁）**: 絵の主データ。3時間ごと・約30時間分の
  区間予報で、天気・風は区域単位です。絵で辿れるのはこの範囲
  （今日の残り〜明日）だけで、範囲外の時刻は天気を端の値で表示し、
  その旨を明示します（気温は下記の Open-Meteo の実値です）。
- **気温（Open-Meteo）**: 区域の代表地点座標で取る時間別気温で、
  気温バーと大きな気温数字に使います。取得できないときは気象庁の
  3時間ごとの代表地点気温へフォールバックし、出典行とシートで
  その旨を表示します（バーの高さは3時間区間ごとに一定になります）。
  気象庁の気温と数度ずれることがあります。
- **府県・週間予報（気象庁）**: 週間予報（天気・最高/最低気温・降水確率・
  信頼度）をシートに文字で表示します。VPFD の範囲より先の日は、
  この文字表示のみです。
- **降水確率**: VPFD には無いため、府県予報の6時間降水確率を重ねて
  シートに「降水確率◯%（6時間）」と明示します。
- **3時間スロットの展開**: 天気はスロットの区間（開始〜開始+3時間）の値を
  そのまま使います。シートにスロットの時刻範囲（例「18時〜21時」）と
  気温の出典を表示します。
- **英語表示**: 区域名は気象庁 `area.json` の英語名、天気の言葉は
  天気コードから遷移（時々・後など）を落とさない英語文にします。
  官署名の英名は無いため、出典は JMA と発表時刻で表示します。
- **地点**: 気象庁の一次細分区域（class10）単位です。区域名・都道府県名・
  市区町村名で検索でき、現在地は最寄りのアメダス観測所から区域を特定
  します（特定できない場合はその旨を表示します）。
- **日の出・日の入り**: 予報ではなく天文計算（NOAA の近似式）です。
  座標は区域の代表地点で、気象庁の `forecast_area.json` 対応表にある
  アメダス観測所の座標（`amedastable.json`）を使います。
- **キャッシュ**: 予報は1時間キャッシュし、地点・単位・前回取得分を
  localStorage に保存します。取得に失敗したときは「未確認」と表示し、
  前回取得分がある場合はその旨を明示して表示します。

気象庁の JSON は、気象庁ホームページの画面表示用データ
（いわゆる bosai JSON）で、公式に提供される API ではありません。
仕様変更や提供終了で動かなくなる可能性があります。気象庁のコンテンツは
[公共データ利用規約（第1.0版）](https://www.jma.go.jp/jma/kishou/info/coment.html)
に基づいて利用でき、出典の表示が必要です。本アプリでは画面と本 README に
「予報：気象庁」と発表時刻、シートに発表官署を表示しています。予報の内容を
改変して独自の予報として見せることはしていません（3時間区間の展開と
降水確率の重ね合わせは、上記のとおり明示した表示上の処理です）。

Open-Meteo の無料APIは非商用のみです。データ自体は
[CC BY 4.0](https://open-meteo.com/en/terms) で、出典表示
（Weather data by Open-Meteo.com）により利用できます。本アプリでは
画面の出典行・シート・本 README に出典を表示しています。商用利用する
場合は Open-Meteo の有料プラン等が別途必要です。

## ライセンス

ライセンスは部分ごとに分かれています。全文はそれぞれのファイルに
同梱しています。

- **アプリ本体のコードは GPL-3.0**（[LICENSE](LICENSE)）。
  [atmos-weather-app](https://github.com/samsaraserenade/atmos-weather-app)
  （Atmos 向け天気アプリ、本体 GPL-3.0）のコードを流用・改変しています。
  流用したファイルには、その旨と GPL であることのヘッダーを付けています。
- **絵（`src/print/`）は chatcn License**（[src/print/LICENSE](src/print/LICENSE)）。
  © 2026 Aaditya Chowdhury。オープンソースではなく、GPL の対象外です。
  アプリに組み込んで使う・改変する・公開ソースの完成品に含めることは
  できますが、コンポーネント単体として再配布・販売すること、公開
  レジストリ等へ公開すること（完成品の一部である場合を除く）、chatcn と
  競合する製品を作ること、自作と偽ること・ライセンス表示を消すことは
  できません。

- **フォント（`assets/fonts/`）は PixelMplus12**（itouhiro 作、
  https://itouhiro.hatenablog.com/entry/20130602/font ）で、
  **M+ FONT LICENSE**（[assets/fonts/LICENSE.txt](assets/fonts/LICENSE.txt)）。
  GPL の対象外です。改変・商用・再配布が自由で無保証のライセンスです。
  woff2 は仮名・英数などのベースと漢字（JIS第1水準／第2水準）に分割し、
  `assets/fonts.css` の unicode-range で必要な分だけ読み込みます
  （グリフ自体は変更していません）。

GPL のコードとこの絵・フォントを組み合わせて、ピクセル天気全体として
渡すことはできます（atmos-weather-app が Weather で行っているのと
同じ形です）。

天気データは気象庁（公共データ利用規約）と Open-Meteo（CC BY 4.0）のもので、上記の条件に従います。

## 構成

| ファイル | 内容 |
| --- | --- |
| `index.html` | 入口 |
| `assets/app.css` | 画面のスタイル（atmos-weather-app 由来・改変） |
| `assets/fonts.css` / `assets/fonts/` | PixelMplus12（M+ FONT LICENSE）の @font-face と woff2 サブセット |
| `src/app.js` | アプリ本体（atmos-weather-app の panel.js 由来・改変） |
| `src/jma.js` | 気象庁データの取得・整形・区域検索 |
| `src/openmeteo.js` | Open-Meteo の時間別気温（バーと大きな気温数字） |
| `src/i18n.js` | 画面の言葉（日本語／英語） |
| `src/conditions.js` | 気象庁の天気語・天気コード → 絵とアイコンの対応、英語の天気文 |
| `src/units.js` / `src/settings.js` / `src/sun.js` | 単位と日本時間 / 地点の保存 / 日の出・日の入り計算 |
| `src/print/` | 絵（chatcn Pixel weather、chatcn License） |
| `src/ui/` | ピクセルアイコンと週間の行組み（atmos-weather-app 由来・改変） |
| `tests/` | `node --test` のテスト |
