# ピクセル天気（pixel-weather）

気象庁の予報を、小さなピクセルアートの風景で辿る天気アプリです。

絵の上を横にドラッグすると1日の中を移動でき、空の光・色・天気・気温が
連動します。下部の日付で日を切り替え、ダブルタップ・Esc・1分の放置で
現在時刻に戻ります。地点（気象庁の一次細分区域）の追加・切替、現在地の
区域特定、°C/°F切替に対応しています。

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

天気のソースは気象庁のみです。画面には発表官署と発表時刻を常時表示します。

- **地域時系列予報（VPFD）**: 絵の主データ。3時間ごと・約30時間分の
  区間予報で、天気・風は区域単位、気温は代表地点の値です。絵で辿れるのは
  この範囲（今日の残り〜明日）だけで、範囲外の時刻は端の値を表示し、
  その旨を明示します。
- **府県・週間予報**: 週間予報（天気・最高/最低気温・降水確率・信頼度）を
  文字で表示します。VPFD の範囲より先の日は、この文字表示のみです。
  存在しない時間別予報は作りません。
- **降水確率**: VPFD には無いため、府県予報の6時間降水確率を重ねて
  「降水確率◯%（6時間）」と明示します。
- **3時間スロットの展開**: 天気はスロットの区間（開始〜開始+3時間）の値を
  そのまま使い、気温はスロット開始時刻の代表地点の値を区間内は一定と
  します。画面の下部にスロットの時刻範囲（例「18時〜21時」）と、
  気温が何時の・どこの値か（例「東京 12°（18時）」）を表示します。
- **地点**: 気象庁の一次細分区域（class10）単位です。区域名・都道府県名・
  市区町村名で検索でき、現在地は最寄りのアメダス観測所から区域を特定
  します（特定できない場合はその旨を表示します）。
- **日の出・日の入り**: 予報ではなく天文計算（NOAA の近似式）です。
  座標は区域の代表地点で、気象庁の `forecast_area.json` 対応表にある
  アメダス観測所の座標（`amedastable.json`）を使います。
- **キャッシュ**: 予報は1時間キャッシュし、地点・単位・前回取得分を
  localStorage に保存します。取得に失敗したときは「未確認」と表示し、
  前回取得分がある場合はその旨を明示して表示します。

利用している JSON は、気象庁ホームページの画面表示用データ
（いわゆる bosai JSON）で、公式に提供される API ではありません。
仕様変更や提供終了で動かなくなる可能性があります。気象庁のコンテンツは
[公共データ利用規約（第1.0版）](https://www.jma.go.jp/jma/kishou/info/coment.html)
に基づいて利用でき、出典の表示が必要です。本アプリでは画面と本 README に
「予報：気象庁」と発表官署・発表時刻を表示しています。予報の内容を
改変して独自の予報として見せることはしていません（3時間区間の展開と
降水確率の重ね合わせは、上記のとおり明示した表示上の処理です）。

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

天気データは気象庁のもので、上記の公共データ利用規約に従います。

## 構成

| ファイル | 内容 |
| --- | --- |
| `index.html` | 入口 |
| `assets/app.css` | 画面のスタイル（atmos-weather-app 由来・改変） |
| `assets/fonts.css` / `assets/fonts/` | PixelMplus12（M+ FONT LICENSE）の @font-face と woff2 サブセット |
| `src/app.js` | アプリ本体（atmos-weather-app の panel.js 由来・改変） |
| `src/jma.js` | 気象庁データの取得・整形・区域検索 |
| `src/conditions.js` | 気象庁の天気語・天気コード → 絵とアイコンの対応 |
| `src/units.js` / `src/settings.js` / `src/sun.js` | 単位と日本時間 / 地点の保存 / 日の出・日の入り計算 |
| `src/print/` | 絵（chatcn Pixel weather、chatcn License） |
| `src/ui/` | ピクセルアイコンと日付・週間の行組み（atmos-weather-app 由来・改変） |
| `tests/` | `node --test` のテスト |
