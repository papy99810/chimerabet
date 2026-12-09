/* =====================================================================
   CHIMERABET
   #/grid/{mode}       … ホーム（A〜Z）※ターンテーブル表示のときだけ回転、それ以外は静止
   #/{A-Z}/{mode}      … 個別ページ（ホームの上にポップアップで表示）
   #/about             … about ページ（別ページ）
   mode = animation | silhouette | turntable
   素材の一覧は js/assets.js（tools/素材を書き出す.command で自動生成）
   ===================================================================== */
(function () {
  'use strict';

  const CFG = window.CHIMERABET || {};
  const AS = Object.assign({ fonts: [], metrics: null, mono: {}, animation: {}, turntable: {}, turntableGrid: {},
    animationVertical: {}, turntableVertical: {} }, window.CHIMERA_ASSETS);
  const S = Object.assign({
    secondsPerTurn: 6,
    dragDegPerPx: 0.5,
  }, CFG.settings);

  const MODES = ['turntable', 'animation', 'silhouette']; // 表示切り替えボタンの並び（左から）
  const LABEL = { animation: 'Animation', silhouette: 'Silhouette', turntable: 'Turntable' };
  const LABEL_JA = { animation: 'アニメーション表示', silhouette: 'シルエット表示', turntable: 'ターンテーブル表示' };
  const LOGO_COLORS = ['#5BB32F', '#1E9BD7', '#9CC31B', '#E4007F', '#F39800', '#EA5514', '#E60012', '#3E3A8E', '#F6AB00', '#6AB72D'];
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  /* ---------- 小物 ---------- */
  const noop = () => {};
  const mod = (n, m) => ((n % m) + m) % m;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const root = document.documentElement;

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid);
    if (tag === 'img') fadeIn(el);
    return el;
  }
  const img = (src, cls) => h('img', { src, class: cls, alt: '', draggable: 'false' });

  /* 重いとき：絵（画像・動画の最初のコマの静止画）がパッと出ないよう、読み込めてからふわっと出す（style.css の .fade-in）
     すでに読み込んである絵は、待たずにそのまま出す */
  function fadeIn(el, src, vid) {
    let probe = el.tagName === 'IMG' ? el : null;
    if (!probe && src) { probe = new Image(); probe.src = src; }
    if (probe ? probe.complete : !vid) return el;
    el.classList.add('fade-in');
    const show = () => el.classList.add('is-loaded');
    if (probe) { probe.addEventListener('load', show, { once: true }); probe.addEventListener('error', show, { once: true }); }
    if (vid) vid.addEventListener('loadeddata', show, { once: true }); // 静止画がない動画は、最初のコマが届いたら
    return el;
  }

  // 動画の最初のコマの静止画（tools が書き出したもの。読み込み中に先に見せる）
  const posterOf = (src) => (AS.posters || {})[Array.isArray(src) ? src[0] : src] || null;

  function makeVideo(src, loop) {
    const v = h('video', { class: 'media', playsinline: true, muted: true, preload: 'auto', disablepictureinpicture: true, poster: posterOf(src) });
    v.muted = true;
    v.playsInline = true;
    v.loop = !!loop;
    const types = { webm: 'video/webm', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4; codecs="hvc1"' };
    (Array.isArray(src) ? src : [src]).forEach((s) => {
      const ext = s.split('?')[0].split('.').pop().toLowerCase();
      v.append(h('source', { src: s, type: types[ext] }));
    });
    return v;
  }
  /* 再生位置を飛ばす（iPhone 対策）
     iPhone（Safari・Chrome とも）は、再生中や再生を始める直前に位置を飛ばすと、そのあと絵が止まったまま
     （次のループで最初に戻るまで、最大 5 秒ほど）になることがある。
     なので、いったん止めてから飛ばし、飛び終わってから after()（ふつうは再生）を呼ぶ */
  function seekThen(v, t, after) {
    let done = false;
    const go = () => { if (done) return; done = true; clearTimeout(timer); after(); };
    const timer = setTimeout(go, 1000); // 飛び終わりの知らせが来なくても進める
    v.pause();
    v.addEventListener('seeked', go, { once: true });
    try { v.currentTime = t; } catch (e) { go(); }
  }

  /* 止まってしまった動画の見回り
     動いているはずなのに止まっている動画（iPhone で別のアプリから戻ったとき・低電力モード・読み込みの詰まり など）を
     1.5 秒ごと・ページに戻ってきたとき・画面に触れたときに見つけて、再生し直す */
  const keepers = new Map(); // video → 動いているべきかを返す関数
  const keepPlaying = (v, should) => keepers.set(v, { should, last: -1, still: 0 });
  function patrolVideos() {
    keepers.forEach((k, v) => {
      if (!v.isConnected) { keepers.delete(v); return; }
      if (!k.should() || v.readyState < 2) { k.still = 0; return; }
      if (v.paused) { v.play().catch(noop); k.still = 0; return; }
      // 再生中なのに位置が進んでいない（詰まっている）→ 少しだけ位置を動かして再開させる
      if (v.readyState >= 3 && !v.seeking && Math.abs(v.currentTime - k.last) < 0.001) {
        if (++k.still >= 2) { seekThen(v, v.currentTime + 0.04, () => { if (k.should()) v.play().catch(noop); }); k.still = 0; }
      } else k.still = 0;
      k.last = v.currentTime;
    });
  }
  setInterval(patrolVideos, 1500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) patrolVideos(); });
  document.addEventListener('pointerdown', patrolVideos, { capture: true, passive: true }); // 低電力モードでも、触れたときなら再生できる

  // 一覧のマス：動画の後ろに、最初のコマの静止画を敷く
  // （スマホはスクロールで画面の外に出た動画の映像を一度捨てることがあり、戻ったとき一瞬マスが空になるため。
  //   そのあいだも、キャラクターが消えずに静止画が見える）
  function gridVideoBox(cls, vid) {
    const el = h('div', { class: cls }, vid);
    const poster = vid.getAttribute('poster');
    if (poster) el.style.backgroundImage = `url("${poster}")`;
    return fadeIn(el, poster, vid);
  }

  // 使い終わった動画の読み込みを止めてメモリを空ける
  function releaseVideo(v) {
    keepers.delete(v);
    v.pause();
    v.querySelectorAll('source').forEach((s) => s.remove());
    v.removeAttribute('src');
    v.load();
  }

  // 白い背景の上でも読める濃さにした色（見出し用）
  function readable(hex, min) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    for (let k = 1; k > 0.1; k -= 0.02) {
      const [r, g, b] = rgb.map((v) => v * k);
      const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      if (1.05 / (L + 0.05) >= (min || 2.4)) return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;
    }
    return hex;
  }

  /* =====================================================================
     ロード画面（読み込み係）
     最初の画面に必要なもの（静止画・動画・フォント）が、本当に使える状態になったら消す。
     ・進み具合 = 実際に届いた量（ファイルの大きさで重み付け。大きさは js/assets.js の sizes）
     ・動画は「止まらずに最後まで再生できる」とブラウザが判断したら完了
     ・画面の数字は実際の進み具合に向かって数え上がり、100% を見せてから消す
     ・0.3 秒以内に終われば出さない / 一度見えたら最低 0.4 秒は見せる（ちらつき防止）
     ・15 秒たっても終わらなければ、読み込めた分で表示する（残りは届きしだい表示される）
     ===================================================================== */
  const loader = (() => {
    const el = document.getElementById('loader');
    const pct = el && el.querySelector('.loader-pct');
    const t0 = performance.now();
    const tasks = new Map(); // key → { weight, done: 0〜1 }
    let collecting = true;   // 最初の画面を作り終えるまで、読み込むものを受け付ける
    let finished = false;
    let open;
    const done = new Promise((r) => { open = r; });
    const sizeOf = (src) => (AS.sizes || {})[src] || 100000;
    function add(key, weight) {
      if (!collecting || tasks.has(key)) return false;
      tasks.set(key, { weight, done: 0 });
      return true;
    }
    function set(key, f) {
      const t = tasks.get(key);
      if (!t || finished) return;
      t.done = Math.max(t.done, clamp(f, 0, 1));
      render();
    }
    // 画面の数字は、実際の進み具合に向かって数え上がる（追い越さない）
    // スマホは動画を1本ずつ「0% → 読み終わり」でしか知らせず、回線が速いと全部ほぼ同時に終わるため、
    // そのままだと 5% から一気にホームになる。100% まで数え上がってから消す
    const COUNT_SPEED = 1.6; // 1 秒に 160%（5% → 100% は約 0.6 秒）
    let target = 0;
    let shown = 0;
    let lastFrame = 0;
    let raf = 0;
    let reached = null; // 100% まで数え上がったら呼ぶ
    function paint() {
      el.style.setProperty('--p', `${(shown * 100).toFixed(1)}%`);
      el.setAttribute('aria-valuenow', String(Math.floor(shown * 100)));
      if (pct) pct.textContent = `${Math.floor(shown * 100)}%`;
    }
    function countUp(now) {
      const dt = lastFrame ? (now - lastFrame) / 1000 : 0;
      lastFrame = now;
      shown = Math.min(target, shown + dt * COUNT_SPEED);
      paint();
      if (shown < target) { raf = requestAnimationFrame(countUp); return; }
      raf = 0;
      lastFrame = 0;
      if (shown >= 1 && reached) { reached(); reached = null; }
    }
    function aim(p) {
      target = Math.max(target, p);
      if (el && !raf && shown < target) raf = requestAnimationFrame(countUp);
    }
    function render() {
      let all = 0;
      let got = 0;
      tasks.forEach((t) => { all += t.weight; got += t.weight * t.done; });
      aim(all ? got / all : 1);
      if (!collecting && [...tasks.values()].every((t) => t.done >= 1)) finish();
    }
    function finish() {
      if (finished) return;
      finished = true;
      if (performance.now() - t0 < 300 || !el) { open(); if (el) el.remove(); return; } // 見える前に終わった
      new Promise((r) => { reached = r; aim(1); if (shown >= 1) r(); }).then(() => {
        // 見えてから 0.4 秒たつまで待ってから、フェードアウトと同時に画面を動かし始める
        setTimeout(() => {
          open();
          el.classList.add('is-done');
          setTimeout(() => el.remove(), 450);
        }, Math.max(0, 300 + 400 - (performance.now() - t0)));
      });
    }
    return {
      done,
      get collecting() { return collecting; },
      get finished() { return finished; },
      // ロゴ（薄い灰色の上に、進み具合の分だけ色付きのロゴを重ねる）
      paint() {
        const box = el && el.querySelector('.loader-logo');
        if (!box || CFG.logo) return;
        const base = h('div', { class: 'logo logo-text' });
        const fill = h('div', { class: 'logo logo-text' });
        box.append(base, fill);
        paintLogo(base);
        paintLogo(fill);
      },
      image(src) {
        if (!src || !add(`img:${src}`, sizeOf(src))) return;
        const im = new Image();
        im.onload = im.onerror = () => set(`img:${src}`, 1);
        im.src = src;
      },
      video(v) {
        const source = v.querySelector('source');
        const src = source ? source.getAttribute('src') : v.getAttribute('src');
        const key = `video:${src}:${tasks.size}`;
        if (!add(key, sizeOf(src))) return;
        const update = () => {
          if (v.readyState >= 4) { set(key, 1); return; }
          const d = v.duration;
          const b = v.buffered;
          if (d && isFinite(d) && b.length) set(key, Math.min(0.99, b.end(b.length - 1) / d));
        };
        ['loadedmetadata', 'loadeddata', 'progress', 'canplay', 'canplaythrough'].forEach((ev) => v.addEventListener(ev, update));
        v.addEventListener('error', () => set(key, 1)); // 読み込めなかったものは待たない
        update();
      },
      task(key, weight, promise) {
        if (!add(key, weight)) return;
        Promise.resolve(promise).catch(noop).then(() => set(key, 1));
      },
      // 最初の画面を作り終えた：ここまでに受け付けたものが全部そろうのを待つ（最長 15 秒）
      seal() {
        collecting = false;
        setTimeout(finish, 15000);
        render();
      },
    };
  })();

  /* =====================================================================
     フォントの絵（素材フォルダの otf から書き出した各文字の SVG）
     ===================================================================== */
  const FONTS = AS.fonts.map((f) => Object.assign({ dir: `assets/glyphs/${f.id}/` }, f));
  function findFont(key) {
    if (!key) return null;
    const k = String(key).toLowerCase();
    return FONTS.find((f) => f.id.toLowerCase() === k || f.label.toLowerCase() === k)
      || FONTS.find((f) => f.id.toLowerCase().includes(k)) || null;
  }
  const svgURL = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const glyphCache = new Map();
  // f の文字 L の画像。単色フォント（シルエット）は color で塗る
  function glyphURL(f, L, color) {
    if (!f || !f.glyphs || !f.glyphs[L]) return null;
    const svgs = f.svg || AS.mono[f.id];
    if (!svgs) return f.dir + L + '.svg';
    const key = `${f.id}/${L}/${f.mono ? color : ''}`;
    if (!glyphCache.has(key)) glyphCache.set(key, svgURL(f.mono ? svgs[L].replace('__COLOR__', color || '#000') : svgs[L]));
    return glyphCache.get(key);
  }

  const G = CFG.glyphs || {};
  const ILLUST_FONT = findFont(G.illust || 'Two');
  const SIL_FONT = findFont(G.silhouette || 'silhouette');
  const FRONT_FONT = findFont(G.front || 'Three');

  /* ---------- キャラクター ---------- */
  const CHARS = LETTERS.map((letter, index) => {
    const color = (CFG.colors || {})[letter] || '#888888';
    const a = (CFG.assets || {})[letter] || {};
    const ph = window.CHIMERA_PH.make(letter, color);
    const animSrc = a.animation || AS.animation[letter] || null;
    const anim = animSrc && animSrc.src ? animSrc : { src: animSrc };
    const silGlyph = !a.silhouette && glyphURL(SIL_FONT, letter, color);
    return {
      letter, index, color, ph,
      illust: a.illust || glyphURL(ILLUST_FONT, letter) || ph.illust,
      silhouette: a.silhouette || silGlyph || ph.silhouette,
      // 表示切り替えボタン用（白いシルエット）
      silhouetteIcon: silGlyph ? glyphURL(SIL_FONT, letter, '#fff') : null,
      animation: anim.src || null,
      animationKeyBlack: !!anim.keyBlack,
      animationGrid: (!a.animation && AS.animationGrid[letter]) || null, // ホーム一覧用（ターンテーブルと同じ切り抜き）
      turntable: a.turntable || AS.turntable[letter] || null,
      turntableGrid: a.turntableGrid || AS.turntableGrid[letter] || null,
      // スマホ用の縦動画（ある文字だけ。ないときはスマホでも横の動画）
      animationVertical: a.animationVertical || AS.animationVertical[letter] || null,
      turntableVertical: a.turntableVertical || AS.turntableVertical[letter] || null,
      hasIllust: !!(a.illust || ILLUST_FONT),
      hasSilhouette: !!(a.silhouette || silGlyph),
    };
  });
  const BY = {};
  CHARS.forEach((c) => { BY[c.letter] = c; });
  // ホームの一覧（アニメーション表示）に出す文字：横の動画がある文字だけ（一覧はスマホでも横の動画を切り抜いて使う）
  const ANIM_CHARS = CHARS.filter((c) => c.animation);
  const inGrid = (c, mode) => mode !== 'animation' || !!c.animation;
  // カードでアニメーションを出せるか：スマホ（縦）は、縦の動画だけある文字（P・Q など）も出せる
  // （useVertical は下で決める。ここは画面を作るときに呼ばれるので、先に使っても大丈夫）
  const hasMode = (c, mode) => mode !== 'animation' || !!(c.animation || (useVertical() && c.animationVertical));
  // カードの前へ・次へで回る文字（アニメーション表示は、アニメーションを出せる文字だけ）
  const charsFor = (mode) => CHARS.filter((c) => hasMode(c, mode));
  function stepOf(c, mode, d) {
    const list = charsFor(mode);
    const i = list.indexOf(c);
    return list[((i < 0 ? 0 : i) + d + list.length) % list.length];
  }
  const prevOf = (c, mode) => stepOf(c, mode, -1);
  const nextOf = (c, mode) => stepOf(c, mode, 1);

  // 左右矢印（幅 w・高さ h・線の太さ s。矢じりは 45°、端は丸）
  function arrowSVG(w, h, s, cls) {
    const r = s / 2, m = h / 2;
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="M${r} ${m}H${w - r}M${m} ${r} ${r} ${m} ${m} ${h - r}M${w - m} ${r} ${w - r} ${m} ${w - m} ${h - r}" fill="none" stroke="currentColor" stroke-width="${s}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  const ICON = {
    // 文字の間隔（2本の縦線と、そのあいだの左右の矢印）
    cols: '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="6" y="15" width="9" height="18" rx="2" stroke="#fff" stroke-width="2.8"/><rect x="19.5" y="15" width="9" height="18" rx="2" stroke="#fff" stroke-width="2.8"/><rect x="33" y="15" width="9" height="18" rx="2" stroke="#fff" stroke-width="2.8"/></svg>',
    keyboard: '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="5.5" y="13" width="37" height="23" rx="4" stroke="#fff" stroke-width="2.8"/><path d="M12 20.2h1.6M18.2 20.2h1.6M24.4 20.2h1.6M30.6 20.2h1.6M36 20.2h.4M12 26.2h1.6M18.2 26.2h1.6M24.4 26.2h1.6M30.6 26.2h1.6M36 26.2h.4M16.5 31h15" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/></svg>',
    animation: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M18 11.8v24.4c0 1.3 1.4 2 2.5 1.3l18.6-12.2a1.5 1.5 0 0 0 0-2.6L20.5 10.5c-1.1-.7-2.5 0-2.5 1.3z" fill="#fff"/></svg>',
    turntable: '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="18.5" r="11" fill="#fff"/><path d="M9 31.4C6.4 32.5 5 33.8 5 35.2 5 39 13.5 42 24 42s19-3 19-6.8c0-1.5-1.4-2.9-3.8-4" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/><path d="M44.4 29.2l-5.2 1.2 2.6 5" stroke="#fff" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    chevL: '<svg viewBox="0 0 130 240" aria-hidden="true"><path d="M116 8L16 120l100 112" fill="none" stroke="currentColor" stroke-width="22"/></svg>',
    chevR: '<svg viewBox="0 0 130 240" aria-hidden="true"><path d="M14 8l100 112L14 232" fill="none" stroke="currentColor" stroke-width="22"/></svg>',
    // ターンテーブルの「ドラッグで回転」の左右矢印（もらったデザイン画像どおり。PC 用と、少し短いスマホ用）
    dragArrow: arrowSVG(330, 54, 8, 'arrow-pc') + arrowSVG(231, 52, 7, 'arrow-sp'),
  };

  /* ---------- 仮のターンテーブル用の共通タイマー ---------- */
  const ticker = {
    items: new Set(),
    raf: 0,
    last: 0,
    add(it) {
      this.items.add(it);
      if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this.tick); }
    },
    remove(it) {
      this.items.delete(it);
      if (!this.items.size && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    },
    tick(now) {
      const dt = Math.min(now - ticker.last, 64);
      ticker.last = now;
      ticker.items.forEach((it) => it.update(dt));
      ticker.raf = requestAnimationFrame(ticker.tick);
    },
  };

  /* =====================================================================
     表示パーツ。どれも { el, start(), stop() } を返す
     ===================================================================== */

  // 個別ページは、どの表示も同じ 16:9 の表示枠（.stage）いっぱいに置く。
  // アニメーションとターンテーブルの動画はどちらも 1920×1080 なので、外枠がぴったり重なる
  // シルエットは、ターンテーブルの動画と同じ枠（.sil-frame）の中で、動画のキャラクターと同じ位置・大きさに置く（style.css）
  function viewSilhouette(c) {
    return { el: h('div', { class: 'view view-silhouette', 'data-letter': c.letter }, h('div', { class: 'sil-frame' }, img(c.silhouette, 'media'))), start: noop, stop: noop };
  }

  // 一覧用：シルエット表示の絵
  function viewStill(c) {
    return h('div', { class: 'view view-still' }, img(c.silhouette, 'media'));
  }

  // 縦動画を使うのは、スマホ（幅が狭く、指で操作する端末）のカードだけ。
  // PC はブラウザの幅を狭めても横の動画。ホームの一覧は、スマホでも横の動画（viewGridAnimation）
  const VERTICAL_MQ = window.matchMedia('(max-width: 600px) and (pointer: coarse)');
  const useVertical = () => VERTICAL_MQ.matches;

  // アニメーション動画（終わったら最初から繰り返す）。アニメーションがある文字だけで使う
  // スマホでは、縦動画があればそちらを使う（画面いっぱいに表示：.is-vertical）
  function viewAnimation(c) {
    const vertical = useVertical() && c.animationVertical;
    const vid = makeVideo(vertical || c.animation, true);
    if (c.animationKeyBlack) vid.classList.add('key-black');
    fadeIn(vid, vid.getAttribute('poster'), vid);
    let started = false;
    keepPlaying(vid, () => started);
    return {
      el: h('div', { class: `view view-animation${vertical ? ' is-vertical' : ''}` }, vid),
      start() {
        started = true;
        if (vid.currentTime > 0.05) seekThen(vid, 0, () => { if (started) vid.play().catch(noop); }); // 最初から
        else vid.play().catch(noop);
      },
      stop() { started = false; releaseVideo(vid); },
    };
  }

  /* 一覧の動画のまとめ役
     まず最初のコマの静止画を読み込んで見せ、それが届いてから動画を読み込み始める（回線を取り合わないように）。
     全部の動画が読み込めたら、そろって最初から動かす。
     （最大 8 秒待っても読み込めない動画は、読み込めた時点で、ほかと同じ向き・位置に合わせて動き出す）
     あとから足したマスの動画も、読み込めたらほかと同じ位置に合わせて動き出す。
     動き出したあとは 2 秒ごとに見回って、ずれた動画だけ合わせ直す（読み込み途中で位置合わせが遅れた分なども）
     iPhone は再生中に位置を飛ばすと絵が止まってしまうので、合わせ直しはなるべく飛ばさない：
       ・全員そろって遅れている分（iPhone はループの切れ目で少しずつ遅れる）は、基準の時計のほうを動画に合わせる
       ・1本だけのずれは、再生の速さを少し変えて 2 秒かけて追いつかせる
       ・大きくずれたときだけ、いったん止めて飛ばす（seekThen） */
  // gate：最初のロード画面の完了（このときは「全部そろったら」ではなく、ロード画面が消えるのと同時に動かす）
  // startAt：動き出す位置（秒）。アニメーションは始まりが白からのフェードなので、フェードし終わった位置から動かす
  //          （それまで見せている静止画も、その位置のコマ。静止画から動画へ切り替わるときに一度消えないように）
  function makeVideoGroup(gate, startAt = 0) {
    const items = new Set();
    let live = false;     // 動き出したか
    let active = false;   // 動かしてよいか（個別ページを開いている間は止める）
    let t0 = 0;           // 動き出した時刻（止めていた時間はずらす）
    let pausedAt = null;
    let timer = 0;
    let patrol = 0;
    let begun = false;    // 動画の読み込みを始めたか
    let scheduled = false;
    const posters = [];
    const isReady = (v) => v.readyState >= 3;
    const synced = new WeakSet(); // 動き出したあと、ほかと位置を合わせた動画
    const elapsed = () => ((pausedAt == null ? performance.now() : pausedAt) - t0) / 1000;
    const lenOf = (v) => (v.duration && isFinite(v.duration) ? v.duration : 0);
    // 本来の位置からのずれ（秒。+ = 進みすぎ / − = 遅れ。ループの切れ目をまたぐずれも考える）
    const lagOf = (v) => { const d = lenOf(v); return d ? mod(v.currentTime - elapsed() + d / 2, d) - d / 2 : 0; };
    function join(v) {
      const d = lenOf(v);
      synced.add(v);
      v.playbackRate = 1;
      const play = () => { if (active && synced.has(v)) v.play().catch(noop); };
      if (d && Math.abs(lagOf(v)) > 0.15) {
        if (active) seekThen(v, mod(elapsed(), d), play);
        else { v.pause(); try { v.currentTime = mod(elapsed(), d); } catch (e) { /* まだ位置を変えられない */ } }
      } else if (active) play();
      else v.pause();
    }
    function goLive() {
      if (live) return;
      live = true;
      clearTimeout(timer);
      const now = performance.now();
      t0 = now - startAt * 1000;
      if (!active) pausedAt = now;
      items.forEach((v) => { if (isReady(v)) join(v); });
      patrol = setInterval(resync, 2000);
    }
    function resync() {
      if (!items.size) { clearInterval(patrol); return; }
      if (!active) return;
      const list = [...items].filter((v) => synced.has(v) && !v.paused && !v.seeking && isReady(v) && lenOf(v));
      if (!list.length) return;
      // 全員そろったずれ（真ん中の値）は、基準の時計のほうを合わせる（動画は飛ばさない）
      const lags = list.map(lagOf).sort((a, b) => a - b);
      t0 -= lags[lags.length >> 1] * 1000;
      list.forEach((v) => {
        const lag = lagOf(v);
        if (Math.abs(lag) > 1.5) { v.playbackRate = 1; seekThen(v, mod(elapsed(), lenOf(v)), () => { if (active) v.play().catch(noop); }); }
        else v.playbackRate = Math.abs(lag) > 0.05 ? clamp(1 - lag / 2, 0.6, 1.4) : 1; // 2 秒かけて追いつく
      });
    }
    const check = () => { if (!gate && !live && items.size && [...items].every(isReady)) goLive(); };
    if (gate) gate.then(goLive);
    // 動画の読み込みを始める。スマホは再生しないと読み込みを始めないことがあるので、いったん再生してすぐ止める
    // （止める前に動き出してしまったら、ほかと位置を合わせる）
    function load(v) {
      v.preload = 'auto';
      v.play().then(() => { if (!live) v.pause(); else if (!synced.has(v)) join(v); }).catch(noop);
    }
    function begin() {
      if (begun) return;
      begun = true;
      items.forEach((v) => { if (!synced.has(v)) load(v); });
    }
    // 静止画が全部届いたら（最大 2.5 秒）動画の読み込みを始める
    function scheduleBegin() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => {
        const waits = posters.map((src) => new Promise((done) => { const im = new Image(); im.onload = im.onerror = done; im.src = src; }));
        Promise.race([Promise.all(waits), new Promise((done) => setTimeout(done, 2500))]).then(begin);
      }, 0);
    }
    return {
      add(v) {
        items.add(v);
        keepPlaying(v, () => live && active && synced.has(v));
        if (loader.collecting) { loader.image(v.getAttribute('poster')); loader.video(v); } // 最初の画面ならロード画面で待つ
        v.addEventListener('canplay', () => {
          if (!live) check();
          else if (!synced.has(v)) join(v); // 遅れて読み込めた動画・あとから足した動画は、ほかと同じ位置から
        });
        if (!begun) {
          v.preload = 'none'; // 静止画が届くまで、動画はまだ読み込まない
          if (v.poster) posters.push(v.poster);
          scheduleBegin();
        } else if (live && isReady(v)) {
          join(v);
        } else {
          load(v); // あとから足したマスの動画
        }
        return v;
      },
      remove(v) { items.delete(v); check(); },
      start() {
        if (active) return;
        active = true;
        if (live) {
          if (pausedAt != null) { t0 += performance.now() - pausedAt; pausedAt = null; }
          items.forEach((v) => { if (isReady(v)) join(v); });
        } else {
          check();
          if (!gate && !timer) timer = setTimeout(goLive, 8000);
        }
      },
      pause() {
        if (!active) return;
        active = false;
        if (live) pausedAt = performance.now();
        items.forEach((v) => { v.pause(); v.playbackRate = 1; });
      },
    };
  }

  // 一覧：アニメーション動画をマスの中で流す（大きさ・位置は一覧のターンテーブルと同じ）
  // PC・スマホとも横の動画（から切り抜いた正方形）。マスの左右で切れるので、左右の端はぼかす（.grid-animation）
  function viewGridAnimation(c, group) {
    const vid = makeVideo(c.animationGrid || c.animation, true);
    if (c.animationKeyBlack) vid.classList.add('key-black');
    group.add(vid);
    return {
      el: gridVideoBox(`view grid-video grid-animation${c.animationGrid ? '' : ' is-full'}`, vid),
      start: group.start,
      pause: group.pause,
      stop() { group.remove(vid); releaseVideo(vid); },
    };
  }

  const isVideoSrc = (src) => typeof src === 'string' || Array.isArray(src);
  // アニメーション動画の始まりと終わりのフェードの秒数（tools/build_videos.swift の FADE_SECONDS と合わせる）
  const ANIM_FADE = 0.5;

  function viewTurntable(c, ctx, group) {
    if (ctx === 'grid') {
      const src = c.turntableGrid || c.turntable;
      if (isVideoSrc(src)) return spinGridVideo(src, group);
    } else if (isVideoSrc(c.turntable)) {
      // スマホでは、縦動画があればそちらを使う（画面いっぱいに表示：.is-vertical）
      const vertical = useVertical() && c.turntableVertical;
      const v = spinVideo(vertical || c.turntable);
      if (vertical) v.el.classList.add('is-vertical');
      return v;
    }
    return spinLayers(c, ctx);
  }

  // 一覧：小さい回転動画（全員の向きがそろうよう、まとめ役が再生位置を合わせる）
  function spinGridVideo(src, group) {
    const vid = makeVideo(src, true);
    group.add(vid);
    return {
      el: gridVideoBox('view view-turntable grid-video', vid),
      start: group.start,
      pause: group.pause,
      stop() { group.remove(vid); releaseVideo(vid); },
    };
  }

  /* 個別ページ：回転動画を「手で回している」ように動かす
     ・ふだんは動画をそのまま再生（一定の速さで回り続ける）
     ・押した瞬間に止まる → 押したまま左右にドラッグすると、その分だけ回る
     ・はじくように離すと勢いよく回り、だんだん元の速さに戻る
     回転の角度と動画の再生位置は比例している（tools/build_videos.swift で並べ直し済み） */
  function spinVideo(src) {
    const vid = makeVideo(src, true);
    fadeIn(vid, vid.getAttribute('poster'), vid);
    const el = h('div', { class: 'view view-turntable tt-detail' }, vid);
    keepPlaying(vid, () => active && !manual);
    const period = () => (vid.duration && isFinite(vid.duration) ? vid.duration : S.secondsPerTurn);
    const secPerPx = () => (period() / 360) * S.dragDegPerPx;

    let active = false; // 表示中
    let manual = false; // 動画の再生ではなく、こちらで位置を動かしている間
    let held = false;
    let pos = 0;        // 再生位置（秒・1周を超えても続けて数える）
    let vel = 1;        // 1 = ふつうの速さ、0 = 停止、マイナス = 逆回転
    let raf = 0;
    let last = 0;
    let x0 = 0, pos0 = 0, lastX = 0, lastT = 0, vx = 0;

    // シークが終わる前に次を頼むと詰まるので、終わってから最新の位置だけを頼む
    let pending = null;
    let shown = -1;
    function seek(t) {
      if (vid.readyState < 1) return;
      t = mod(t, period());
      if (Math.abs(t - shown) < 0.004) return;
      shown = t;
      if (vid.seeking) pending = t;
      else vid.currentTime = t;
    }
    vid.addEventListener('seeked', () => {
      if (pending == null) return;
      const t = pending;
      pending = null;
      vid.currentTime = t;
    });

    function loop(now) {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!held) {
        // 摩擦で、ふつうの速さ（1）へ近づける
        vel += (1 - vel) * (1 - Math.exp(-dt / 0.55));
        pos += vel * dt;
        if (Math.abs(vel - 1) < 0.03) {
          // ふつうの速さに戻ったら動画の再生に任せる
          raf = 0;
          manual = false;
          pending = null;
          shown = -1;
          // 今の向きへ飛ばしてから再生（飛び終わる前に再生すると、iPhone で絵が止まったままになることがある）
          const resume = () => { if (active && !manual) vid.play().catch(noop); };
          if (vid.readyState >= 1) seekThen(vid, mod(pos, period()), resume);
          else resume();
          return;
        }
      }
      seek(pos);
      raf = requestAnimationFrame(loop);
    }
    function runLoop() {
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    }

    const hold = {
      begin(x) {
        if (!manual) { pos = vid.currentTime || 0; } // 押したその瞬間の向きで止める
        manual = true;
        held = true;
        vel = 0;
        vid.pause();
        x0 = lastX = x;
        pos0 = pos;
        lastT = performance.now();
        vx = 0;
        runLoop();
      },
      move(x) {
        const now = performance.now();
        // 左へドラッグ = 正面が左へ流れる向き（再生と同じ向き）
        pos = pos0 - (x - x0) * secPerPx();
        const dt = Math.max(now - lastT, 1) / 1000;
        vx = vx * 0.5 + ((x - lastX) / dt) * 0.5;
        lastX = x;
        lastT = now;
      },
      end() {
        held = false;
        // 離す直前に指が止まっていたら勢いはつけない
        const still = performance.now() - lastT > 90;
        vel = still ? 0 : clamp(-vx * secPerPx(), -14, 14);
        runLoop();
      },
    };

    function pause() {
      active = false;
      vid.pause();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }
    return {
      el,
      hold,
      start() { active = true; if (manual) runLoop(); else vid.play().catch(noop); },
      pause,
      stop() { pause(); releaseVideo(vid); },
    };
  }

  // 動画がないとき：連番画像、またはイラストを重ねた仮の3D回転
  function spinLayers(c, ctx) {
    const rotor = h('div', { class: 'tt-rotor' });
    const el = h('div', { class: 'view view-turntable' }, h('div', { class: 'tt-stage' }, rotor));
    const src = c.turntable;
    const speed = 360 / (S.secondsPerTurn * 1000); // 度/ms
    let angle = 0;
    let held = false;
    let render = noop;
    let ro = null;

    if (src && src.frames) {
      // 連番画像：角度 → コマ番号
      const count = src.count;
      const start = src.start == null ? 1 : src.start;
      const urls = Array.from({ length: count }, (_, i) =>
        src.frames.replace(/#+/, (m) => String(start + i).padStart(m.length, '0')));
      urls.forEach((u) => { new Image().src = u; });
      const im = img(urls[0], 'media');
      rotor.append(im);
      let last = 0;
      render = () => {
        const i = Math.floor((mod(angle, 360) / 360) * count) % count;
        if (i !== last) { im.src = urls[i]; last = i; }
      };
    } else {
      const n = ctx === 'grid' ? 12 : 32;
      for (let i = 0; i < n; i++) {
        let s = c.ph.edge;
        let cls = 'media tt-layer';
        if (i === n - 1) s = c.illust;
        else if (i === 0) s = c.ph.back;
        const layer = img(s, cls);
        layer.style.setProperty('--z', i - (n - 1) / 2);
        rotor.append(layer);
      }
      ro = new ResizeObserver(([e]) => {
        rotor.style.setProperty('--gap', ((e.contentRect.width * 0.12) / (n - 1)).toFixed(2) + 'px');
      });
      ro.observe(rotor);
      render = () => { rotor.style.transform = `rotateY(${angle.toFixed(2)}deg)`; };
    }
    let a0 = 0;
    let x0 = 0;
    const hold = {
      begin(x) { held = true; a0 = angle; x0 = x; },
      move(x) { angle = mod(a0 + (x - x0) * S.dragDegPerPx, 360); },
      end() { held = false; },
    };
    const item = {
      update(dt) {
        if (!held) angle = (angle + dt * speed) % 360;
        render();
      },
    };
    const pause = () => ticker.remove(item);
    return {
      el,
      hold,
      start() { ticker.add(item); },
      pause,
      stop() { pause(); if (ro) ro.disconnect(); },
    };
  }

  function makeView(c, mode) {
    if (mode === 'animation') return viewAnimation(c);
    if (mode === 'turntable') return viewTurntable(c, 'detail');
    return viewSilhouette(c);
  }

  // 押している間は止まる（そのままドラッグで回せる）
  function bindHold(target, hold) {
    let id = null;
    target.addEventListener('pointerdown', (e) => {
      if (id !== null || e.button > 0) return;
      id = e.pointerId;
      target.setPointerCapture(id);
      target.classList.add('is-held');
      hold.begin(e.clientX);
    });
    target.addEventListener('pointermove', (e) => {
      if (e.pointerId === id) hold.move(e.clientX);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      target.classList.remove('is-held');
      hold.end();
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    target.addEventListener('lostpointercapture', end); // 通知などで指の追跡が切れたときも
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /* =====================================================================
     ロゴ（クリックするとホームへ）
     文字はフォントの絵（画像）で表示。どのフォントを使うかは data.js の logoFont
     ===================================================================== */
  const LOGO_TEXT = 'CHIMERABET';
  const LOGO_GAP = 30; // 絵と絵の間（1000 = 文字の大きさ）
  const LOGO_FONT = findFont(CFG.logoFont || 'Three');

  // 字送りだけのフォント（絵は背景画像で重ねる）
  // 文字の箱の上端から並ぶ線（ベースライン）までの距離はブラウザによって違うので、読み込み後に測る
  let ascentEm = AS.metrics ? AS.metrics.ascent / AS.metrics.em : 1;
  function measureAscent() {
    const probe = h('span', { style: 'display:inline-block;width:0;height:0;vertical-align:baseline' });
    const inner = h('span', { style: 'font:100px/1 ChimerabetMetrics' }, 'A', probe);
    const box = h('div', { style: 'position:absolute;left:-9999px;top:0;white-space:nowrap' }, inner);
    document.body.append(box);
    const a = (probe.getBoundingClientRect().top - inner.getBoundingClientRect().top) / 100;
    box.remove();
    return a > 0.3 && a < 2 ? a : ascentEm;
  }
  if (AS.metrics && LOGO_FONT) {
    const metricsFont = new FontFace('ChimerabetMetrics', 'url("fonts/chimerabet-metrics.otf")').load();
    loader.task('font', (AS.sizes || {})['fonts/chimerabet-metrics.otf'] || 2000, metricsFont);
    metricsFont
      .then((f) => {
        document.fonts.add(f);
        ascentEm = measureAscent();
        document.querySelectorAll('.logo-text').forEach(paintLogo);
      })
      .catch(() => console.warn('fonts/chimerabet-metrics.otf を読み込めませんでした'))
      .finally(() => root.classList.add('metrics-ready'));
  } else {
    root.classList.add('metrics-ready');
  }

  // 1文字ずつ並べる。フォントにある英字は絵、それ以外はふつうの文字
  function paintLogo(el) {
    const f = LOGO_FONT;
    const glyphMode = !!f && !!AS.metrics;
    el.dataset.font = glyphMode ? 'glyph' : 'plain';
    el.replaceChildren(...Array.from(LOGO_TEXT, (ch, i) => {
      const g = glyphMode && f.glyphs[ch];
      if (!g) return h('span', { class: 't', style: `color:${LOGO_COLORS[i % LOGO_COLORS.length]}` }, ch);
      const em = AS.metrics.em;
      const adv = (AS.metrics.adv[ch] || em) / em;
      // 絵の左端・右端に合わせて詰める（フォントの字送りは全部同じ幅なので）
      const left = (LOGO_GAP / 2 - g.x0) / em;
      const width = (g.x1 - g.x0 + LOGO_GAP) / em;
      // 絵の足元（baseline）を文字の並ぶ線に合わせる
      const top = ascentEm - f.baseline / em;
      return h('span', {
        class: 'g',
        style: `background-image:url("${glyphURL(f, ch, BY[ch].color)}");margin-left:${left.toFixed(3)}em;letter-spacing:${(width - left - adv).toFixed(3)}em;background-position:0 ${top.toFixed(3)}em`,
      }, ch);
    }));
  }

  function logoLink(mode) {
    const a = h('a', { class: 'logo logo-text', href: `#/grid/${mode}`, 'aria-label': 'CHIMERABET（ホームへ）' });
    if (CFG.logo) a.append(h('img', { src: CFG.logo, alt: 'CHIMERABET' }));
    else paintLogo(a);
    return a;
  }

  function siteHead(logoEl, current) {
    return h('header', { class: 'site-head' },
      logoEl,
      h('nav', { class: 'site-nav', 'aria-label': 'サイト内リンク' },
        h('a', { href: '#/about', 'aria-current': current === 'about' ? 'page' : null }, 'about')));
  }

  function modeButtons(current, opt) {
    const c = opt.iconChar;
    const silIcon = () => {
      if (c.silhouetteIcon) return h('img', { src: c.silhouetteIcon, alt: '', draggable: 'false' });
      if (c.hasSilhouette) return h('img', { src: c.silhouette, alt: '', class: 'to-white', draggable: 'false' });
      return h('img', { src: c.ph.icon, alt: '', draggable: 'false' });
    };
    // opt.disabled(m) が true のモードは、薄い灰色で出して押せないようにする（カードで、アニメーションがない文字など）
    return h('nav', { class: `modes ${opt.className || ''}`, 'aria-label': '表示の切り替え', style: opt.style || null },
      (opt.modes || MODES).map((m) => {
        const off = !!(opt.disabled && opt.disabled(m));
        return h(off ? 'span' : 'a', {
          class: `mode-btn mode-${m}${off ? ' is-disabled' : ''}`,
          href: off ? null : opt.href(m),
          title: off ? `${LABEL_JA[m]}（この文字にはありません）` : LABEL_JA[m],
          'aria-label': off ? `${LABEL_JA[m]}（この文字にはありません）` : LABEL_JA[m],
          'aria-disabled': off ? 'true' : null,
          'aria-current': m === current ? 'true' : null,
          html: m === 'silhouette' ? null : ICON[m],
        }, m === 'silhouette' ? silIcon() : null);
      }));
  }

  /* =====================================================================
     ページ
     ホームは常に下に表示し、個別ページはその上にポップアップで開く
     ===================================================================== */
  const app = document.getElementById('app');

  /* ---------- ホーム ---------- */
  // 表示切り替えボタンを、T の絵の左端〜U の絵の右端に収める（マスの幅に対する割合）
  // ホームの3つの表示で、ボタンの大きさと位置は同じにする（ターンテーブル＝正面の絵の T・U に合わせる）
  const STILL_PAD = 0.08; // .view-still の余白（style.css と合わせる）
  function controlInsets() {
    const f = FRONT_FONT;
    const custom = CFG.assets || {};
    if (!f || (custom.T && custom.T.silhouette) || (custom.U && custom.U.silhouette)) return null;
    const T = f.glyphs.T;
    const U = f.glyphs.U;
    if (!T || !U) return null;
    const inner = 1 - 2 * STILL_PAD;
    return `--inset-l:${(STILL_PAD + (T.x0 / 1000) * inner).toFixed(3)};--inset-r:${(STILL_PAD + (1 - U.x1 / 1000) * inner).toFixed(3)}`;
  }

  // ホームに並べる文字と、編集のカーソルの位置（文字と文字の間。0 = 先頭）
  // キーボードで消したり足したりできる。再読み込みすると A〜Z に戻る
  let sequence = LETTERS.join('');
  let caretPos = sequence.length;
  // ホームで横に並ぶキャラクターの数（null = 画面の幅で決まるいつもの数）。スマホでキーボードを出している間のバーで変える
  // 表示モードを切り替えてもそのまま。再読み込みすると戻る
  let homeCols = null;
  const COLS_MIN = 1;
  const COLS_MAX = 7;

  // 横に並ぶ数のバー（スマホ：キーボードが出ている間、左下のキーボードボタンの場所に出る。つまみに今の数を表示）
  // 指で押しても入力欄から外れない（キーボードが閉じない）よう、ふつうの input ではなく自前のバーにしている
  // 指の操作は touch で受け取り、ページのスクロールを止める（iPhone は、なぞると先に画面がずれ始めて、
  // 最初の1回が途中で打ち切られることがあるため）。マウス・ペンは pointer で受け取る
  function makeColsBar(get, set) {
    const thumb = h('span', { class: 'cols-thumb' });
    const track = h('span', { class: 'cols-track' }, thumb);
    const el = h('div', { class: 'cols-bar', role: 'slider', 'aria-label': '横に並ぶキャラクターの数', 'aria-valuemin': String(COLS_MIN), 'aria-valuemax': String(COLS_MAX) },
      h('span', { class: 'cols-icon', html: ICON.cols }), track);
    let shown = 0;
    const show = (n) => {
      shown = n;
      thumb.style.left = `${(((n - COLS_MIN) / (COLS_MAX - COLS_MIN)) * 100).toFixed(2)}%`;
      thumb.textContent = String(n);
      el.setAttribute('aria-valuenow', String(n));
    };
    const at = (x) => { const r = track.getBoundingClientRect(); return COLS_MIN + Math.round(clamp((x - r.left) / r.width, 0, 1) * (COLS_MAX - COLS_MIN)); };
    let dragging = false;
    const move = (x) => { const n = at(x); if (n !== shown) { show(n); set(n); } };
    const end = () => { dragging = false; };
    // 指
    el.addEventListener('touchstart', (e) => {
      e.preventDefault(); // 入力欄からフォーカスが外れない（キーボードが閉じない）・ページがずれない
      e.stopPropagation();
      dragging = true;
      move(e.touches[0].clientX);
    }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      e.preventDefault();
      if (dragging) move(e.touches[0].clientX);
    }, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    // マウス・ペン
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); // 入力欄からフォーカスが外れないように
      e.stopPropagation(); // ホームのタップ（カーソルを動かす）にしない
      if (e.pointerType === 'touch') return;
      dragging = true;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* 離したあと */ }
      move(e.clientX);
    });
    el.addEventListener('pointermove', (e) => { if (dragging && e.pointerType !== 'touch') move(e.clientX); });
    el.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') end(); });
    el.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') end(); });
    el.addEventListener('mousedown', (e) => e.preventDefault());
    el.addEventListener('click', (e) => e.stopPropagation());
    return { el, sync: () => show(get()) };
  }

  function renderGrid(mode) {
    // ターンテーブル：全員そろって回転 / アニメーション：アニメーションがある文字だけ再生 / シルエット：静止画
    const gridEl = h('div', { class: 'grid' });
    let entries = []; // { letter, idx（並びの中の位置）, el, view }
    let playing = false;
    // 一覧の動画のまとめ役（全部読み込めたら、そろって動かす）
    const group = makeVideoGroup(loader.collecting ? loader.done : null, mode === 'animation' ? ANIM_FADE : 0);

    function makeCell(c) {
      let view = null;
      let content;
      if (mode === 'silhouette') {
        content = viewStill(c);
      } else {
        view = mode === 'turntable' ? viewTurntable(c, 'grid', group) : viewGridAnimation(c, group);
        content = view.el;
      }
      const el = h('a', {
        class: 'cell',
        href: `#/${c.letter}/${mode}`,
        style: `--c:${c.color}`,
        'aria-label': `${c.letter} ${LABEL[mode]}`,
      }, content);
      return { letter: c.letter, idx: 0, el, view };
    }

    // 表示切り替えボタン（一覧の最後の項目。スマホでは画面の右下に固定される）
    const controls = modeButtons(mode, {
      className: 'grid-controls',
      href: (m) => `#/grid/${m}`,
      iconChar: BY.A,
      style: controlInsets(),
      modes: MODES.filter((m) => m !== 'animation' || ANIM_CHARS.length), // アニメーションが1つもなければボタンを出さない
    });
    gridEl.append(controls);

    // PC：表示切り替えボタンは、文字を減らしても、A〜Z の26文字が並ぶときの行より上には上がらない
    //     （アニメーションのホームは、アニメーションがある文字だけなので少ないが、ほかのホームと同じ位置にする。
    //       足していってその行より下へ回るときは、今までどおり下がる）
    const baseCount = CHARS.length;
    const colCount = () => getComputedStyle(gridEl).gridTemplateColumns.split(' ').filter((t) => t && t !== 'none').length || 7;
    // マスが n 個のとき、ボタン（右側 2 マス分）が入る行（1 から数える）
    const controlsRow = (n, cols) => {
      if (!n) return 1;
      const last = Math.ceil(n / cols);
      return n - (last - 1) * cols <= cols - 2 ? last : last + 1;
    };
    function placeControls() {
      const cols = colCount();
      controls.style.gridRowStart = String(Math.max(controlsRow(entries.length, cols), controlsRow(baseCount, cols)));
      // キャラクターがいない行も、マスと同じ高さにする（全部消しても、ボタンの位置が変わらないように）
      const cell = parseFloat(getComputedStyle(gridEl).gridTemplateColumns);
      if (cell > 0) gridEl.style.gridAutoRows = `${cell}px`;
    }

    // 並びが変わったら、変わった部分のマスだけ作り直す（前後の同じ部分はそのまま。動画も読み直さない）
    function update(seq) {
      const letters = [];
      Array.from(seq).forEach((L, idx) => { if (BY[L] && inGrid(BY[L], mode)) letters.push({ L, idx }); });
      let k = 0;
      while (k < entries.length && k < letters.length && entries[k].letter === letters[k].L) k++;
      let m = 0;
      while (m < entries.length - k && m < letters.length - k
        && entries[entries.length - 1 - m].letter === letters[letters.length - 1 - m].L) m++;
      entries.splice(k, entries.length - k - m).forEach((e) => { if (e.view) e.view.stop(); e.el.remove(); });
      const anchor = entries[k] ? entries[k].el : controls;
      const added = letters.slice(k, letters.length - m).map(({ L }) => makeCell(BY[L]));
      added.forEach((e) => {
        gridEl.insertBefore(e.el, anchor);
        if (playing && e.view) e.view.start();
      });
      entries.splice(k, 0, ...added);
      entries.forEach((e, j) => { e.idx = letters[j].idx; });
      placeControls();
      renderCaret();
    }

    // 編集のカーソル：カーソルの前にある最後のマスのすぐ右に出す（先頭なら最初のマスの左、空なら一覧の先頭）
    function renderCaret() {
      let j = -1;
      entries.forEach((e, i) => {
        e.el.classList.remove('caret-after', 'caret-before');
        if (e.idx < caretPos) j = i;
      });
      gridEl.classList.toggle('is-empty', !entries.length);
      const prev = entries[j];
      const next = entries[j + 1];
      // 行の折り返しをまたぐ位置では、次に打つ文字が入る「次の行の先頭」に出す
      if (prev && next && next.el.offsetTop > prev.el.offsetTop) next.el.classList.add('caret-before');
      else if (prev) prev.el.classList.add('caret-after');
      else if (next) next.el.classList.add('caret-before');
    }
    const caretCell = () => gridEl.querySelector('.caret-after, .caret-before');

    // 画面上の点 (x, y) に一番近い「文字と文字の間」（クリックしたところにカーソルを置く）
    function pointToCaret(x, y) {
      if (!entries.length) return sequence.length;
      const gap = parseFloat(getComputedStyle(gridEl).rowGap) || 0;
      const rows = [];
      entries.forEach((e) => {
        const r = e.el.getBoundingClientRect();
        const row = rows[rows.length - 1];
        if (row && Math.abs(row.top - r.top) < 2) row.items.push({ e, r });
        else rows.push({ top: r.top, bottom: r.bottom, items: [{ e, r }] });
      });
      if (y < rows[0].top - gap) return sequence.length; // 一覧より上（見出しのあたり）→ 最後
      const row = rows.find((rw) => y <= rw.bottom + gap / 2);
      if (!row) return sequence.length; // 一覧より下 → 最後
      for (const { e, r } of row.items) if (x < r.left + r.width / 2) return e.idx;
      return row.items[row.items.length - 1].e.idx + 1; // 行の右の余白 → その行の最後
    }
    // ← → で止まる位置：先頭と、見えている各マスのすぐうしろ
    // （アニメーション表示で隠れている文字の前後のように、画面で見て同じ場所には止まらない）
    function caretStops() {
      return [...new Set([0, ...entries.map((e) => e.idx + 1)])].sort((p, q) => p - q);
    }
    // ↑ ↓：1行上・下の同じ列あたりへ
    function verticalCaret(dir) {
      const cell = caretCell();
      if (!cell) return caretPos;
      const st = getComputedStyle(gridEl);
      const r = cell.getBoundingClientRect();
      const x = cell.classList.contains('caret-after') ? r.right + (parseFloat(st.columnGap) || 0) / 2 : r.left;
      const y = r.top + r.height / 2 + dir * (r.height + (parseFloat(st.rowGap) || 0));
      if (y < entries[0].el.getBoundingClientRect().top) return 0;
      if (y > entries[entries.length - 1].el.getBoundingClientRect().bottom) return sequence.length;
      return pointToCaret(x, y);
    }

    update(sequence);

    const typing = makeTyping({
      // 文字が増えたり減ったりしたとき（atEnd：最後を編集した / grew：増えた）
      edit(atEnd, grew) {
        const before = controls.getBoundingClientRect().top;
        update(sequence);
        const dy = controls.getBoundingClientRect().top - before;
        // PC で最後に足したとき：表示切り替えボタンが次の行へ回ったら、「一段増えた」として画面をその分だけ下げる
        // （ボタンは画面上の同じ場所に留まり、並びが一段上へ送られる。消して戻るときも同じ）
        if (atEnd && dy && !isPhone()) {
          // ページの下が足りず一段分下げられないときは、下に余白を足してから下げる
          const need = window.scrollY + dy + window.innerHeight;
          if (dy > 0 && document.documentElement.scrollHeight < need) main.style.minHeight = `${Math.ceil(need)}px`;
          window.scrollBy(0, dy);
        }
        showCaret(atEnd && grew);
      },
      // カーソルだけ動いたとき
      move() { renderCaret(); showCaret(false); },
      // 編集を始めたとき（スマホ：キーボードが出たら、打つ場所を画面の上へ）
      opened() {
        if (!isPhone()) return;
        setTimeout(() => pinCaret(true), 120);
        setTimeout(() => pinCaret(true), 480); // キーボードが出きって、見える範囲が決まってからもう一度
      },
      stops: caretStops,
      vertical: verticalCaret,
    });
    // カーソルのあたりが隠れていたら、見える所までスクロール（最後に足したときは、うしろのボタンまで）
    function showCaret(atEnd) {
      if (isPhone()) {
        // カーソルの行が、見えている範囲（キーボードより上）から出たら、また画面の上に合わせる
        const r = (caretCell() || gridEl).getBoundingClientRect();
        const vv = window.visualViewport;
        const top = vv ? vv.offsetTop : 0;
        const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
        if (r.top < top || r.bottom > bottom - 80) pinCaret(true);
      } else if (atEnd && caretPos === sequence.length) {
        reveal(controls.getBoundingClientRect(), 24); // 最後に足しているときは、うしろのボタンまで
      } else {
        const cell = caretCell();
        if (cell) reveal(cell.getBoundingClientRect(), 24);
      }
    }

    // スマホ：今打つ場所の1つ上の行を、見えている画面の上端に合わせる
    // （横に並ぶ数が1つのときは、カーソルのある行。カーソルが1行目のときも1行目から）
    function pinCaret(smooth) {
      if (!isPhone() || document.activeElement !== typing.input) return;
      const cell = caretCell();
      const r = (cell || gridEl).getBoundingClientRect();
      let top = r.top;
      if (cell && colCount() > 1) {
        const step = r.height + (parseFloat(getComputedStyle(gridEl).rowGap) || 0); // 1行分
        top = Math.max(r.top - step, gridEl.getBoundingClientRect().top);
      }
      const vv = window.visualViewport;
      const want = 12; // 画面の上端からの余白
      const dy = top - (vv ? vv.offsetTop : 0) - want;
      if (Math.abs(dy) > 2) window.scrollTo({ top: window.scrollY + dy, behavior: smooth ? 'smooth' : 'auto' });
    }

    // PC：キャラクター（やリンク・ボタン）以外の場所をクリックすると、そこにカーソルを置いて編集を始める
    // スマホ：キーボードを出して編集している間は、タップした所（キャラクターの上でも）へカーソルを動かす。カードは開かない
    //        （ロゴ・about・ボタンは、いつもどおり）
    const onBackground = (e) => !e.target.closest('a, button, input');
    const onGridOrBackground = (e) => !e.target.closest('a:not(.cell), button, input');
    const editingNow = () => document.activeElement === typing.input;
    let tapWhileEditing = false; // 指が触れた時点で編集中だったか（触れたことで入力欄から外れても分かるように）
    const main = h('main', {
      class: 'page-grid',
      onpointerdown: (e) => {
        tapWhileEditing = isPhone() && editingNow() && onGridOrBackground(e);
        if (tapWhileEditing) e.preventDefault(); // タップでキーボードが閉じないように（スクロールはできる）
      },
      onmousedown: (e) => { if ((onBackground(e) || tapWhileEditing) && editingNow()) e.preventDefault(); }, // 編集中にクリックしても続ける
      onclick: (e) => {
        if (tapWhileEditing) {
          tapWhileEditing = false;
          if (!onGridOrBackground(e)) return;
          e.preventDefault(); // キャラクターをタップしても、カードは開かない
          const caret = pointToCaret(e.clientX, e.clientY);
          if (editingNow()) typing.moveTo(caret);
          else typing.start(caret); // タップで入力欄から外れてしまった端末では、キーボードを出し直す
          return;
        }
        if (isPhone() || !onBackground(e)) return;
        typing.start(pointToCaret(e.clientX, e.clientY));
      },
    });

    // 横に並ぶ数のバー（スマホ：キーボードが出ている間だけ見える）。1〜7 個
    const applyCols = () => { if (homeCols != null) gridEl.style.setProperty('--cols', String(homeCols)); };
    // 数を変えるたびに、その場でカーソルの行を見えている画面の上に合わせる（指を離すのを待たない）
    const colsBar = makeColsBar(
      () => homeCols || colCount(),
      (n) => { homeCols = n; applyCols(); placeControls(); renderCaret(); pinCaret(false); });
    applyCols();

    const y = window.scrollY;
    main.append(
      h('h1', { class: 'visually-hidden' }, 'CHIMERABET'),
      siteHead(logoLink(mode), 'home'),
      gridEl,
      typing.input,
      typing.btn,
      colsBar.el);
    app.replaceChildren(main);
    placeControls(); // ページに置いてから、実際の列の数で置き直す
    colsBar.sync();
    onGridResize = () => { placeControls(); colsBar.sync(); }; // 画面の幅が変わって列の数が変わったときも
    window.scrollTo(0, y);

    return {
      mode,
      play() { playing = true; entries.forEach((e) => e.view && e.view.start()); },
      pause() { playing = false; entries.forEach((e) => e.view && e.view.pause()); },
      stop() { playing = false; entries.forEach((e) => e.view && e.view.stop()); },
    };
  }

  // 画面の幅が変わったら、いま表示しているホームの表示切り替えボタンを置き直す
  let onGridResize = noop;
  window.addEventListener('resize', () => onGridResize());

  // 画面上の範囲 r が、画面の下（キーボードや固定したボタン）に隠れていたら、見える所までスクロール
  function reveal(r, margin) {
    const vv = window.visualViewport;
    const bottom = (vv ? vv.height + vv.offsetTop : window.innerHeight) - margin;
    if (r.bottom > bottom) window.scrollBy({ top: r.bottom - bottom, behavior: 'smooth' });
    else if (r.top < 0) window.scrollBy({ top: r.top - 20, behavior: 'smooth' });
  }

  /* ---------- ホームの文字の編集 ----------
     スマホ：左下のキーボードボタンを押すと OS のキーボード（英語配列）が出る
     PC    ：キャラクター以外の場所をクリックすると、そこにカーソルが置かれ、手元のキーボードで打てる
     どちらも見えない入力欄で受け取る。英字はカーソルの位置に入り、削除キーでカーソルの前を消す */
  // 幅が狭い、または指で操作する端末（横向きにしたスマホ・タブレットも）。style.css のキーボードボタンの条件と合わせる
  const isPhone = () => window.matchMedia('(max-width: 600px), (pointer: coarse)').matches;
  const onlyLetters = (s) => s.toUpperCase().replace(/[^A-Z]/g, '');

  function makeTyping(hooks) {
    const input = h('input', {
      class: 'kb-input',
      type: 'text',
      inputmode: 'email', // 日本語キーボードが既定の端末でも、英語配列のキーボードが出る
      autocomplete: 'off',
      autocorrect: 'off',
      autocapitalize: 'characters',
      spellcheck: 'false',
      enterkeyhint: 'done',
      'aria-label': 'ホームに並べる文字（A〜Z）',
    });
    const btn = h('button', {
      type: 'button',
      class: 'mode-btn kb-btn',
      title: 'キーボードで文字を消したり足したりする',
      'aria-label': 'キーボードで文字を消したり足したりする',
      'aria-pressed': 'false',
      html: ICON.keyboard,
      onpointerdown: (e) => e.preventDefault(), // 押したときに入力欄からフォーカスが外れないように
      onclick: () => { if (document.activeElement === input) input.blur(); else start(); },
    });
    const page = () => input.closest('.page-grid');

    // 並びとカーソルを変えて、見えない入力欄の中身・カーソルもそろえる
    function apply(seq, caret) {
      const atEnd = caretPos === sequence.length;
      const changed = seq !== sequence;
      const grew = seq.length > sequence.length;
      sequence = seq;
      caretPos = clamp(caret, 0, seq.length);
      if (input.value !== seq) input.value = seq;
      if (document.activeElement === input) input.setSelectionRange(caretPos, caretPos);
      if (changed) hooks.edit(atEnd, grew);
      else hooks.move();
    }
    function start(caret) {
      if (caret != null) caretPos = clamp(caret, 0, sequence.length);
      input.focus({ preventScroll: true });
      btn.setAttribute('aria-pressed', 'true');
      page().classList.add('is-editing');
      apply(sequence, caretPos);
      hooks.opened();
    }
    input.addEventListener('focus', () => {
      btn.setAttribute('aria-pressed', 'true');
      page().classList.add('is-editing');
      apply(sequence, caretPos);
    });
    input.addEventListener('blur', () => {
      btn.setAttribute('aria-pressed', 'false');
      const p = page();
      if (p) p.classList.remove('is-editing');
    });

    // PC：押されたキーの位置で判断する（日本語入力がオンでも、A のキーなら A を入れる）
    let keyAt = 0;
    input.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter' || e.key === 'Escape') {
        if (!e.isComposing) { e.preventDefault(); input.blur(); }
        return;
      }
      const c = caretPos;
      const seq = sequence;
      let next = null;
      if (e.key === 'Backspace') next = c > 0 ? [seq.slice(0, c - 1) + seq.slice(c), c - 1] : [seq, c];
      else if (e.key === 'Delete') next = [seq.slice(0, c) + seq.slice(c + 1), c];
      else if (e.key === 'ArrowLeft') next = [seq, hooks.stops().filter((p) => p < c).pop() ?? c];
      else if (e.key === 'ArrowRight') next = [seq, hooks.stops().find((p) => p > c) ?? c];
      else if (e.key === 'ArrowUp') next = [seq, hooks.vertical(-1)];
      else if (e.key === 'ArrowDown') next = [seq, hooks.vertical(1)];
      else if (e.key === 'Home') next = [seq, 0];
      else if (e.key === 'End') next = [seq, seq.length];
      else {
        const m = /^Key([A-Z])$/.exec(e.code || '');
        if (m) next = [seq.slice(0, c) + m[1] + seq.slice(c), c + 1];
      }
      if (!next) return; // スマホのキーボードは、ここでは分からないことが多い → 下の input で受け取る
      e.preventDefault();
      keyAt = performance.now();
      apply(next[0], next[1]);
    });

    // スマホ：入力欄の中身とカーソル位置から、英字だけを取り出す
    const fromInput = () => {
      const v = input.value;
      const sel = input.selectionStart == null ? v.length : input.selectionStart;
      return [onlyLetters(v), onlyLetters(v.slice(0, sel)).length];
    };
    input.addEventListener('input', (e) => {
      if (performance.now() - keyAt < 80) { apply(sequence, caretPos); return; } // キーで処理した直後（日本語入力の変換などが混ざったもの）は戻す
      const [seq, caret] = fromInput();
      if (e.isComposing) { // 変換中の文字はまだ整えない（入力欄には触らない）
        if (seq !== sequence) {
          const atEnd = caretPos === sequence.length;
          const grew = seq.length > sequence.length;
          sequence = seq;
          caretPos = caret;
          hooks.edit(atEnd, grew);
        }
        return;
      }
      apply(seq, caret);
    });
    input.addEventListener('compositionend', () => { const [seq, caret] = fromInput(); apply(seq, caret); });
    // スマホのキーボードでカーソルを動かしたとき（iPhone のスペースキー長押しなど）
    onSelectionChange = () => {
      if (document.activeElement !== input) return;
      const [seq, caret] = fromInput();
      if (seq === sequence && caret !== caretPos) { caretPos = caret; hooks.move(); }
    };

    // 編集中にカーソルだけ動かす（スマホのタップ）
    function moveTo(caret) { apply(sequence, caret); }

    return { input, btn, start, moveTo };
  }
  // 入力欄のカーソル位置の変化は、いま表示しているホームの入力欄だけに伝える（何度ホームを作り直しても1つだけ）
  let onSelectionChange = noop;
  document.addEventListener('selectionchange', () => onSelectionChange());

  /* 純正のキーボードが出ているか（スマホ）
     ・出ている間は、キーボードボタンを隠し、同じ左下に横に並ぶ数のバーを出す（html に kb-shown。閉じたら戻る）
     ・閉じられたら、編集を終える（キーボードボタンの押された状態も外れる）。Android の戻るボタンやキーボードの「閉じる」などでは、
       キーボードが消えても入力欄に入ったままのことがあるため
     見えている画面の高さで判断する：キーボードがないときの高さより 120px 以上低くなったら「出ている」、
     そのあと差が 60px 未満に戻ったら「閉じた」。外付けキーボードなどで純正のキーボードが出ないときは、何もしない */
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const isTypingInput = (el) => !!(el && el.classList && el.classList.contains('kb-input'));
    const setShown = (on) => root.classList.toggle('kb-shown', on);
    let kb = { base: 0, width: 0, open: false, timer: 0 };
    function checkKeyboard() {
      const input = document.activeElement;
      if (!isTypingInput(input) || vv.scale > 1.05) return; // 指で拡大している間は判断しない
      if (Math.abs(vv.width - kb.width) > 1) { kb.width = vv.width; kb.base = Math.max(window.innerHeight, vv.height); } // 画面の向きが変わった
      kb.base = Math.max(kb.base, vv.height);
      const shrink = kb.base - vv.height;
      clearTimeout(kb.timer);
      if (shrink > 120) { kb.open = true; setShown(true); }
      else if (kb.open && shrink < 60) {
        // 一瞬だけの変化（画面の向きを変えている途中など）では終えないよう、少し待ってから確かめる
        kb.timer = setTimeout(() => {
          if (kb.base - vv.height >= 60) return;
          kb.open = false;
          setShown(false);
          if (document.activeElement === input) input.blur();
        }, 250);
      }
    }
    document.addEventListener('focusin', (e) => {
      if (!isTypingInput(e.target)) return;
      clearTimeout(kb.timer);
      kb = { base: Math.max(window.innerHeight, vv.height), width: vv.width, open: false, timer: 0 };
      checkKeyboard(); // すでにキーボードが出ていたとき
    });
    document.addEventListener('focusout', (e) => {
      if (!isTypingInput(e.target)) return;
      clearTimeout(kb.timer);
      kb.open = false;
      setShown(false); // 編集を終えたら（iPhone の「完了」など）、ボタンを戻す
    });
    vv.addEventListener('resize', checkKeyboard);
    // 見えている画面の下端（キーボードの上端）。横に並ぶ数のバーと表示切り替えボタンをキーボードのすぐ上に置くのに使う（style.css の --vv-bottom）
    const placeAboveKeyboard = () => root.style.setProperty('--vv-bottom', `${(vv.offsetTop + vv.height).toFixed(1)}px`);
    vv.addEventListener('resize', placeAboveKeyboard);
    vv.addEventListener('scroll', placeAboveKeyboard);
    placeAboveKeyboard();
  }

  /* ---------- about（別ページ） ---------- */
  // 作者（アイコン・名前・SNS）。SNS のアイコンは img/sns の SVG をそのまま使う（入手元とライセンスは img/sns/README.md）
  function authorBlock(a) {
    if (!a) return null;
    return h('section', { class: 'author', 'aria-label': '作者' },
      a.icon ? h('img', { class: 'author-icon', src: a.icon, alt: '', draggable: 'false' }) : null,
      h('div', { class: 'author-body' },
        h('div', { class: 'author-name' }, a.name || ''),
        (a.links || []).length ? h('ul', { class: 'author-links' },
          a.links.map((l) => h('li', null,
            h('a', { class: 'sns', href: l.url, target: '_blank', rel: 'noopener noreferrer', title: l.label, 'aria-label': `${a.name} の ${l.label}（新しいタブで開きます）` },
              h('img', { src: `img/sns/${l.service}.svg`, alt: '', draggable: 'false' }))))) : null));
  }

  // about の下の灰色の帯（クレジット）。中身は data.js の about.credits
  // 1行は文字か、[文字, { text, url }, …]（{ text, url } はリンク。新しいタブで開く）
  function creditsBlock(c) {
    if (!c) return null;
    const part = (p) => (typeof p === 'string' ? p
      : h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `${p.text}（新しいタブで開きます）` }, p.text));
    return h('footer', { class: 'about-credits' },
      h('p', { class: 'credits-name' }, c.name || ''),
      (c.items || []).map((lines) => h('p', { class: 'credits-item' },
        lines.map((line) => h('span', null, (Array.isArray(line) ? line : [line]).map(part))))));
  }

  // PC：左に見出しと説明文・真ん中に縦線・右に作者（大きいアイコン）/ スマホ：上から順に縦に並べる
  // いちばん下に、画面の幅いっぱいのクレジット（中身が短いときは画面の下端に置く）
  function renderAbout(mode) {
    const about = CFG.about || {};
    app.replaceChildren(h('div', { class: 'about-screen' },
      h('main', { class: 'page-about' },
        siteHead(logoLink(mode), 'about'),
        h('article', { class: 'about' },
          h('div', { class: 'about-text' },
            h('h1', { class: 'about-title' }, about.title || 'About'),
            (about.body || []).map((text) => h('p', null, text))),
          h('div', { class: 'about-rule', 'aria-hidden': 'true' }),
          authorBlock(about.author)),
        h('a', { class: 'back-link', href: `#/grid/${mode}` }, '← ホームへ戻る')),
      creditsBlock(about.credits),
      h('div', { class: 'about-top-edge', 'aria-hidden': 'true' })));
    window.scrollTo(0, 0);
    document.title = 'About | CHIMERABET';
    fitAbout();
    if (document.fonts) document.fonts.ready.then(fitAbout); // 文字の形が届いて高さが変わったら合わせ直す
  }

  // about を画面の高さに収める（スクロールさせない）
  // 入りきらないときだけ、すき間の縮め具合（--fit。1 = Figma どおり）を、ちょうど入る値まで下げる（文字・画像の大きさは変えない）
  // すき間をなくしても入らないほど低い画面だけ、スクロールさせる
  const FIT_MIN = 0;
  function fitAbout() {
    const screen = app.querySelector('.about-screen');
    if (!screen) return;
    const room = parseFloat(getComputedStyle(screen).minHeight) || window.innerHeight; // 見えている画面の高さ（100svh）
    screen.classList.add('is-measuring');
    const heightAt = (k) => { screen.style.setProperty('--fit', String(k)); return screen.getBoundingClientRect().height; };
    let k = 1;
    if (heightAt(1) > room) {
      let lo = FIT_MIN, hi = 1;
      for (let i = 0; i < 10; i++) { const mid = (lo + hi) / 2; if (heightAt(mid) > room) hi = mid; else lo = mid; }
      k = lo;
    }
    screen.style.setProperty('--fit', k.toFixed(4));
    screen.classList.remove('is-measuring');
  }
  window.addEventListener('resize', fitAbout);

  // about のページの外側（引っぱって跳ね返るときに見える所）の色：上側を引っぱっているあいだだけ白、それ以外は灰色
  // html に pull-top を付けると白になる（CSS の html:has(.about-screen)）。手を離して跳ね返り終わるころに灰色へ戻す
  let pullTimer = 0;
  function pullTop(on, backAfter) {
    clearTimeout(pullTimer);
    document.documentElement.classList.toggle('pull-top', on);
    if (on && backAfter) pullTimer = setTimeout(() => pullTop(false), backAfter);
  }
  let touchStartY = 0;
  window.addEventListener('touchstart', (e) => { touchStartY = e.touches[0].clientY; pullTop(false); }, { passive: true });
  window.addEventListener('touchmove', (e) => { pullTop(e.touches[0].clientY > touchStartY); }, { passive: true }); // 指を下へ＝上側が見える
  window.addEventListener('touchend', () => pullTop(document.documentElement.classList.contains('pull-top'), 800), { passive: true });
  window.addEventListener('wheel', (e) => { if (e.deltaY) pullTop(e.deltaY < 0, 1000); }, { passive: true }); // 上へスクロール＝上側が見える

  /* ---------- 個別ページ（ポップアップ） ---------- */
  let popup = null; // { el, panel, view }
  const homeHash = () => `#/grid/${homeMode}`; // カードを閉じたら、開く前のホームの表示に戻る

  function openPopup(c, mode) {
    if (!popup) {
      const panel = h('section', {
        class: 'popup-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'popup-title', tabindex: '-1',
      });
      const el = h('div', { class: 'popup' }, panel);
      // 外側の暗い部分をクリックしてもホームに戻る（中でドラッグして外で離した場合は戻らない）
      let downOnBackdrop = false;
      el.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === el; });
      el.addEventListener('click', (e) => { if (downOnBackdrop && e.target === el) location.hash = homeHash(); });
      document.body.append(el);
      root.classList.add('popup-open');
      app.inert = true;
      popup = { el, panel, view: null };
      panel.focus({ preventScroll: true });
    }
    if (popup.view) popup.view.stop();

    const prev = prevOf(c, mode);
    const next = nextOf(c, mode);
    const v = makeView(c, mode);
    const stage = h('div', { class: `stage stage-${mode}` }, v.el);
    // 前後の文字へは左右の矢印ボタンで移る（カードの上をスワイプしても移らない）
    if (mode === 'turntable') bindHold(stage, v.hold);

    popup.panel.style.setProperty('--c', c.color);
    popup.panel.style.setProperty('--title', readable(c.color));
    popup.panel.replaceChildren(
      h('a', { class: 'close-btn', href: homeHash(), title: '閉じる（ホームに戻る）', 'aria-label': '閉じてホームに戻る', html: ICON.close }),
      h('header', { class: 'detail-head' },
        // 文字＋今の表示（少し小さく、下をそろえる）。例：B turntable
        h('h1', { class: 'detail-title', id: 'popup-title', 'aria-label': `${c.letter} ${LABEL[mode]}` },
          h('span', { class: 'title-letter' }, c.letter),
          h('span', { class: 'title-mode' }, LABEL[mode].toLowerCase()))),
      h('a', { class: 'nav nav-prev', href: `#/${prev.letter}/${mode}`, 'aria-label': `前へ（${prev.letter}）`, html: ICON.chevL }),
      stage,
      h('a', { class: 'nav nav-next', href: `#/${next.letter}/${mode}`, 'aria-label': `次へ（${next.letter}）`, html: ICON.chevR }),
      h('footer', { class: 'detail-foot' },
        // ターンテーブルだけ：カードの下の段の左右中央に「⟷ ドラッグで回転」
        mode === 'turntable' ? h('p', { class: 'drag-hint', html: `${ICON.dragArrow}<span>ドラッグで回転</span>` }) : null,
        // アニメーションがない文字も、アニメーションのボタンは出す（薄い灰色・押せない）
        modeButtons(mode, { href: (m) => `#/${c.letter}/${m}`, iconChar: c, disabled: (m) => !hasMode(c, m) })),
      // スマホ：右上に、表示切り替えボタンと同じ丸い閉じるボタン（PC では出さない）
      h('a', { class: 'mode-btn close-round', href: homeHash(), title: '閉じる（ホームに戻る）', 'aria-label': '閉じてホームに戻る', html: ICON.close }));
    popup.view = v;
    document.title = `${c.letter} ${LABEL[mode]} | CHIMERABET`;
    if (loader.collecting) {
      // 個別ページを直接開いたとき：カードの動画もロード画面で待ち、ロード画面が消えるのと同時に最初から再生する
      const vid = v.el.querySelector('video');
      if (vid) {
        loader.image(vid.getAttribute('poster'));
        loader.video(vid);
        vid.play().then(() => { if (!loader.finished) vid.pause(); }).catch(noop); // スマホでも読み込みを始めるため
      }
      loader.done.then(() => {
        if (!popup || popup.view !== v) return;
        if (vid) { try { vid.currentTime = 0; } catch (e) { /* まだ位置を変えられない */ } }
        v.start();
      });
      return;
    }
    v.start();
  }

  function closePopup() {
    if (!popup) return;
    const { el, view } = popup;
    popup = null;
    if (view) view.stop();
    el.classList.add('is-closing');
    setTimeout(() => el.remove(), 220);
    root.classList.remove('popup-open');
    app.inert = false;
    document.title = 'CHIMERABET';
  }

  /* ---------- ルーティング ---------- */
  const DEFAULT_MODE = 'turntable'; // 最初に開いたときの表示
  // ホームの表示モード。ホームのボタンでだけ変わる（カードの中のボタンでは変わらない）。about から戻ったときもこの表示に戻す
  let homeMode = DEFAULT_MODE;
  function parseRoute() {
    const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
    if (a === 'about') return { view: 'about', mode: homeMode };
    const mode = MODES.includes(b) ? b : DEFAULT_MODE;
    const L = (a || '').toUpperCase();
    if (L.length === 1 && BY[L]) return { view: 'detail', letter: L, mode };
    return { view: 'grid', mode };
  }

  let route = null;
  let grid = null;
  function onRoute() {
    route = parseRoute();
    if (route.mode === 'animation' && (route.view === 'detail' ? !hasMode(BY[route.letter], 'animation') : !ANIM_CHARS.length)) {
      location.replace(route.view === 'detail' ? `#/${route.letter}/${DEFAULT_MODE}` : `#/grid/${DEFAULT_MODE}`);
      return;
    }
    if (route.view === 'about') {
      closePopup();
      if (grid) { grid.stop(); grid = null; }
      renderAbout(route.mode);
      return;
    }
    if (route.view === 'grid') homeMode = route.mode;
    // ホームは表示モードが変わったときだけ作り直す（カードを開いている間は、ホームはそのまま）
    if (!grid || grid.mode !== homeMode) {
      if (grid) grid.stop();
      grid = renderGrid(homeMode);
    }
    if (route.view === 'detail') {
      grid.pause(); // ポップアップの後ろでは回さない
      openPopup(BY[route.letter], route.mode);
    } else {
      closePopup();
      grid.play();
      document.title = 'CHIMERABET';
    }
  }

  window.addEventListener('keydown', (e) => {
    if (!route || route.view !== 'detail' || e.metaKey || e.ctrlKey || e.altKey) return;
    const c = BY[route.letter];
    if (e.key === 'ArrowLeft') location.hash = `#/${prevOf(c, route.mode).letter}/${route.mode}`;
    else if (e.key === 'ArrowRight') location.hash = `#/${nextOf(c, route.mode).letter}/${route.mode}`;
    else if (e.key === 'Escape') location.hash = homeHash();
  });
  window.addEventListener('hashchange', onRoute);
  // スマホを横向き ⇔ 縦向きにしたときなど、縦動画を使うかが変わったら、開いているカードを作り直す
  VERTICAL_MQ.addEventListener('change', () => { if (popup && route && route.view === 'detail') onRoute(); });

  // ファビコンは index.html で指定（img/favicon.svg・シルエットの A）
  loader.paint();
  onRoute();
  loader.seal(); // 最初の画面に必要なものを受け付け終わり

})();
