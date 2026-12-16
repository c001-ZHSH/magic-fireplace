// 純邏輯：數手指、判斷咒語手勢、靠近／離開的狀態。沒有畫面或鏡頭，方便測試。
const sub = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z], len = v => Math.hypot(...v);
const angle = (a, b, c) => { const u = sub(a, b), v = sub(c, b); return Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (len(u) * len(v) || 1)))) * 180 / Math.PI; };
const dist = (a, b) => len(sub(a, b));

/** lm：21 個手部 3D 關節點（公尺）。回傳 {fingers: 食指到小指伸直幾根, thumb: 拇指是否張開} */
export function readHand(lm) {
  let fingers = 0;
  for (const b of [5, 9, 13, 17]) {
    const straight = angle(lm[b], lm[b + 1], lm[b + 3]) > 126;
    const away = dist(lm[b + 3], lm[0]) > dist(lm[b + 1], lm[0]) * 1.05;
    if (straight && away) fingers++;
  }
  const spread = Math.min(dist(lm[4], lm[5]), dist(lm[4], lm[9])) / dist(lm[5], lm[17]);
  return { fingers, thumb: spread > .7 && angle(lm[2], lm[3], lm[4]) > 153 };
}
export const count = h => h.fingers + (h.thumb ? 1 : 0);

/** 一手 3、一手 4 */
export const isSpell = hands => { const n = hands.map(count); return n.includes(3) && n.includes(4); };

export class Presence {
  constructor({ threshold = .12, linger = 10, magicFor = 10 } = {}) { this.magicFor = magicFor; this.magicStart = -1e9; this.threshold = threshold; this.linger = linger; this.near = false; this.magic = false; this.lastSeen = -1e9; this.hits = 0; this.votes = []; this.lastVote = -1e9; this.armed = true; this.bursts = 0; }
  seen(t) { this.lastSeen = t; this.near = true; }
  /** area：畫面中最大的人佔畫面的比例（0 = 沒有人） */
  person(area, t) {
    if (area >= this.threshold * (this.near ? .7 : 1)) { this.hits++; if (this.near || this.hits >= 2) this.seen(t); } else this.hits = 0;
  }
  /** pace：這台機器兩次辨識結果隔幾秒 */
  hands(hands, t, pace = 0) {
    if (hands.length && this.near) this.seen(t);
    // 依機器的辨識速度調整：快的機器 3 秒內要讀對 3 次以免誤觸（允許中間閃動），中等的（隔 0.3 秒以上）2 次，慢的（隔 0.6 秒以上）讀到一次就算
    const slow = pace > .6, need = pace > .3 ? 2 : 3, span = slow ? pace * 3 : 3, ok = isSpell(hands);
    this.votes = this.votes.filter(v => t - v.t < span); this.votes.push({ t, ok });
    const good = this.votes.filter(v => v.ok), n = good.length; this.spell = ok;
    if (ok) {
      if (t - this.lastVote > Math.max(2, pace * 1.8)) this.armed = true; this.lastVote = t; // 放下手再比一次，可以再施展
      if (this.armed && !this.magic && (slow || (n >= need && t - good[0].t >= .35))) { this.cast(t); this.armed = false; }
    }
  }
  cast(t) { this.seen(t); this.magic = true; this.magicStart = t; this.bursts++; this.votes = []; }
  tick(t) {
    if (this.magic && t - this.magicStart > this.magicFor) { this.magic = false; this.votes = []; } // 時間到就收掉，放下手再比一次可以再施展
    if (this.near && t - this.lastSeen > this.linger) { this.near = this.magic = false; this.hits = 0; this.votes = []; this.armed = true; } }
}
