// 虎斑貓：三段去背影片（睡覺、看人、看魔法）。每格影片上面是貓，中間是透明度，下面是地上的影子。
// 影片的開頭和結尾都是同一個睡姿，換段時淡入淡出接起來。
const rr = (a, b) => a + Math.random() * (b - a);
const FADE = .4;
// 看魔法那段，AI 把站著的貓畫小了：[秒, 放大倍率]
const ZOOM = [[0.0, 1], [1.05, 1], [1.33, 1.02], [1.52, 1.03], [1.71, 1.045], [1.9, 1.08], [2.1, 1.13], [2.29, 1.18], [2.57, 1.225], [3.05, 1.245], [8.86, 1.245], [9.05, 1.23], [9.24, 1.195], [9.43, 1.145], [9.62, 1.105], [9.81, 1.075], [10.0, 1.045], [10.19, 1.02], [10.48, 1], [12.57, 1]];
// 正抬頭看人時施法：[看人那段的秒, 接到看魔法那段的秒]，挑姿勢最像的一格
const MATCH = [[0, .1], [.25, .24], [.5, .52], [.75, .81], [1, 1.1], [5, 1.05], [5.5, .9], [6, .57], [6.5, .4], [7, .1], [9, .1]];
const at = (T, t) => { for (let i = 1; i < T.length; i++) if (t <= T[i][0]) { const [a, x] = T[i - 1], [b, y] = T[i]; return x + (y - x) * Math.max(0, (t - a) / (b - a)); } return T[T.length - 1][1]; };

export async function createCat(gl, ver) {
  const clip = async (name, loop) => {
    // 整個檔案先抓下來再播，斷網和 Safari 都能用
    const r = await fetch(`assets/cat-${name}.mp4?v=${ver}`); if (!r.ok) throw new Error('貓的影片載入失敗');
    const v = document.createElement('video'); v.muted = v.playsInline = true; v.loop = loop; v.preload = 'auto'; v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1'; v.src = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' })); document.body.append(v);
    await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('貓的影片無法播放')); v.load(); });
    const tex = gl.createTexture(), c = { name, v, tex, last: -1, seen: false, starting: false };
    gl.activeTexture(gl.TEXTURE7); const keep = gl.getParameter(gl.TEXTURE_BINDING_2D); gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, x); gl.bindTexture(gl.TEXTURE_2D, keep);
    return c;
  };
  const [sleep, look, magic] = await Promise.all([clip('sleep', true), clip('look', false), clip('magic', false)]);
  const play = c => { const p = c.v.play(); if (p) p.catch(() => {}); };
  let cur = sleep, old = null, next = null, k = 1, attend = false, again = 0, wasNear = false, wasMagic = false, kick = 0;
  const go = (c, at = 0) => { if (next === c) return; next = c; c.starting = true; c.v.pause(); const ready = () => { c.starting = false; play(c); }; if (Math.abs(c.v.currentTime - at) < .02 && !c.v.ended) ready(); else { c.v.onseeked = () => { c.v.onseeked = null; ready(); }; c.v.currentTime = at; } };
  const up = c => { if (c.v.readyState < 2 || c.v.seeking || c.v.currentTime === c.last) return; c.last = c.v.currentTime; c.seen = true; gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, c.tex); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c.v); };
  play(sleep);
  return {
    debug: () => ({ clip: cur.name, t: +cur.v.currentTime.toFixed(2), k: +k.toFixed(2), next: next && next.name }),
    step(dt, st) {
      // 有人來：抬頭看一次；一直沒走的話，隔一陣子再看一次
      if (st.near && !wasNear) { attend = true; } wasNear = st.near;
      if (st.magic) { attend = false; again = rr(15, 22); } else if (st.near && cur === sleep && !next && !attend && (again -= dt) < 0) attend = true;
      if (st.magic && !wasMagic) { if (next && next !== magic) next = null; go(magic, cur === look ? at(MATCH, cur.v.currentTime) : 0); } wasMagic = st.magic;
      if (!next) {
        if (attend && cur === sleep && k >= 1 && !st.busy) { attend = false; again = rr(18, 28); go(look); }
        else if (cur !== sleep && (cur.v.ended || cur.v.currentTime > cur.v.duration - FADE - .05)) go(sleep);
      }
      // 換段：新影片的第一格準備好才開始淡入
      if (next && !next.starting && next.v.readyState >= 2) { if (next !== cur) { old = cur; k = 0; } cur = next; next = null; cur.last = -1; }
      if (k < 1) { k = Math.min(1, k + dt / FADE); if (k >= 1 && old) { if (old !== cur) old.v.pause(); old = null; } }
      if ((kick -= dt) < 0) { kick = 1; if (cur.v.paused && !cur.v.ended && !next) play(cur); } // 瀏覽器暫停了就再播
      // 有人正在比手勢：貓先定住不播，把運算留給辨識
      if (st.busy && cur === sleep && !next && k >= 1) { if (!cur.v.paused) cur.v.pause(); kick = .3; }
      up(cur); if (old && old !== cur) up(old);
      const zm = c => c === magic ? at(ZOOM, Math.max(0, c.last)) : 1;
      return cur.seen ? { za: zm(cur), zb: zm(old && old.seen ? old : cur), a: cur.tex, b: (old && old.seen ? old : cur).tex, k: old ? k * k * (3 - 2 * k) : 1 } : null;
    }
  };
}
