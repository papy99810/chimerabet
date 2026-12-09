/* =====================================================================
   CHIMERABET 設定ファイル
   ---------------------------------------------------------------------
   素材は「chimerabet_google drive_12/9素材」フォルダに入れて、
   tools/素材を書き出す.command をダブルクリックすると、サイト用に変換されて自動で反映されます。
     ・ターンテーブル/Aターンテーブル透過.mp4 … ターンテーブル（ファイル名の先頭の英字 = 文字）
     ・アニメーション/B混同透過.mp4 など     … アニメーション
     ・名前に「縦」が入った動画              … スマホ用の縦動画
     ・otf/〜.otf                         … 各文字の絵（イラスト・シルエット・ロゴ）
     （動画の黒背景は白背景に変換されます）
   アニメーション動画がない文字は、アニメーション表示には出ません（その文字のアニメーションボタンも出ません）。

   ここ（data.js）では、素材の使い分けと色などを決めます。
   ===================================================================== */

window.CHIMERABET = {
  // ロゴ画像（null の間は、下の logoFont の絵で「CHIMERABET」を並べて表示）
  logo: null, // 'assets/logo.png'

  // ロゴに使うフォント（One / Two / Three / Four / Five / silhouette）
  // silhouette のような単色のフォントは、各文字の色（下の colors）で塗ります
  logoFont: 'silhouette',

  // どのフォントの絵を使うか
  glyphs: {
    illust: 'Two',            // ターンテーブル動画がない文字の仮表示に使う絵（斜め向き）
    silhouette: 'silhouette', // シルエット表示（各文字の色で塗ります）
    front: 'Three',           // 正面の絵（ホームの表示切り替えボタンの位置合わせに使う）
  },

  // about ページの中身
  about: {
    title: 'About the work',
    // 説明文（段落ごとに1行）
    body: [
      '正面ではアルファベット、視点を変えれば異形のモンスター。文字と生物の境界を行き来する立体フォント「CHIMERABET」。読むだけで終わらない、“変身する文字”を目指した。',
    ],
    // 作者（アイコンは img フォルダの画像。SNS のアイコンは img/sns フォルダ。入手元とライセンスは img/sns/README.md）
    author: {
      name: 'papy',
      icon: 'img/S__114450435.jpg',
      links: [
        { service: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/papy_99810?evlk=bTgxczFsdXR4ZW5q&utm_source=qr' },
        { service: 'x', label: 'X', url: 'https://x.com/Papipurio0905' },
      ],
    },
    // いちばん下の灰色の帯（クレジット）。name の右に items を左から順に並べる（スマホは縦に並ぶ）。items の1つは [1行目, 2行目]
    // 1行の中にリンクを入れるときは、その行を [文字, { text: 'リンクの文字', url: '飛び先' }, 文字, …] と分けて書く（新しいタブで開く）
    credits: {
      name: 'chimerabet',
      items: [
        ['Artwork: papy', ['Instagram: ', { text: '@papy_99810', url: 'https://www.instagram.com/papy_99810?evlk=bTgxczFsdXR4ZW5q&utm_source=qr' },
          ' / X: ', { text: '@Papipurio0905', url: 'https://x.com/Papipurio0905' }]],
        ['Web Design & Development: Haruta Takemaru', ['Instagram: ', { text: '@tkemru', url: 'https://www.instagram.com/tkemru/' }]],
        ['Last updated: 2026.12.01', '© 2026 papy'],
      ],
    },
  },

  // 各文字の色（シルエットの色・詳細ページの見出しの色）
  // フォントの正面の絵（Three）でいちばん面積の大きい色。見出しは白の上で読める濃さに自動で調整します
  colors: {
    A: '#FE2600', B: '#6100FF', C: '#0DFE00', D: '#4200FE', E: '#FF9600',
    F: '#7B00FE', G: '#00EDFE', H: '#00B5FE', I: '#B6FF00', J: '#FEED5F',
    K: '#7FFE00', L: '#00FEA0', M: '#FE008E', N: '#FE3DCA', O: '#FEB500',
    P: '#FFEC00', Q: '#00FED8', R: '#FE5D00', S: '#B100FE', T: '#45FE00',
    U: '#007CFE', V: '#FE0055', W: '#EB00FE', X: '#FC0000', Y: '#00FF2D',
    Z: '#0043FE',
  },

  // 素材を個別に差し替えたいときだけ書く（書いたものが優先されます）
  assets: {
    // A: {
    //   illust:     'assets/A/illust.png',     // 透過PNG / SVG
    //   silhouette: 'assets/A/silhouette.png',
    //   animation:  'assets/A/animation.mp4',  // 黒背景のままの動画は { src: '...', keyBlack: true }
    //   turntable:  'assets/A/turntable.mp4',  // 1回転でつながるループ動画（一定の速さで回るもの）
    // },
  },

  // 動きの調整
  settings: {
    dragDegPerPx: 0.5,  // ターンテーブルをドラッグしたとき、1px で何度回るか
    // ※ ターンテーブルの回転の速さは tools/build_videos.swift の SECONDS_PER_TURN（今は 6秒で1回転）
  },
};
