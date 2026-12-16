// 貓頭鷹和魔法帽的行為：決定每一刻要播哪一格。影格在 assets/chars.webp，位置在 layout.js。
import { EYES } from './layout.js?v=12';
const rr = (a, b) => a + Math.random() * (b - a), cl = (x, a, b) => Math.max(a, Math.min(b, x));
// 影格：A／B 站在原位／左邊（0–8 頭由左轉到右，9–13 閉眼）；W 0–6 跳到左邊，7–14 原地拍翅一圈
const HOP = [0, 1, 2, 3, 4, 5, 6], CYCLE = [7, 8, 9, 10, 11, 12, 13, 14];

export function createOwl() {
  let perch = 0, yaw = 4, goal = 4, seq = null, k = 0, fps = 14, then = 0, blink = 0, nextBlink = 2, nextLook = 2, nextMove = 5, wasNear = false, wasMagic = false, greet = 0;
  const play = (f, s, to) => { seq = f; k = 0; fps = s; then = to; }, hop = () => perch ? play([...HOP].reverse(), 13, 0) : play(HOP, 13, 1), flap = n => play([0, ...Array(n).fill(CYCLE).flat(), 0], 19, 0);
  return {
    debug: () => ({ perch, yaw: Math.round(yaw), goal, seq: !!seq }),
    /** st：{near, magic, look}，look 是人在螢幕前的左右位置（-1 左、1 右）；bt：魔法開始後幾秒 */
    step(dt, st, bt) {
      if (st.near && !wasNear) { greet = .55; nextMove = rr(7, 11); } wasNear = st.near;
      if (st.magic && !wasMagic) nextLook = 0; wasMagic = st.magic;
      // 看哪裡：有人就看人，施法時東張西望，平常偶爾轉頭
      nextLook -= dt;
      if (st.magic) { if (nextLook < 0) { goal = Math.round(rr(0, 8)); nextLook = rr(.5, 1.1); } }
      else if (st.near) { const g = cl((st.look * 55 - 10 * (1 - Math.abs(st.look)) + 52) / 13, 0, 8); if (Math.abs(g - goal) > .7) goal = Math.round(g); nextLook = rr(2, 4); }
      else if (nextLook < 0) { goal = Math.random() < .4 ? 4 : Math.round(rr(1, 7)); nextLook = rr(3, 8); }
      const d = goal - yaw; yaw += Math.sign(d) * Math.min(Math.abs(d), dt * (st.near ? 20 : 12));
      if ((nextBlink -= dt) < 0) { blink = .14; nextBlink = Math.random() < .2 ? .35 : rr(2, 5.5); } blink -= dt;
      // 動作：剛有人來先打招呼，之後偶爾換位置；施法時飛起來拍翅膀
      if (seq) { k += dt * fps; if (k >= seq.length) { seq = null; perch = then; } }
      if (!seq) {
        if (st.magic) { if (bt < 4 || (bt > 6 && bt < 9)) perch ? hop() : flap(2); }
        else if (st.near) { if (greet > 0) { if ((greet -= dt) <= 0) perch ? hop() : flap(2); } else if ((nextMove -= dt) < 0) { Math.random() < .7 || perch ? hop() : flap(1); nextMove = rr(6, 12); } }
        else if (perch && (nextMove -= dt) < 0) { hop(); nextMove = 8; }
      }
      if (seq) { const f = seq[Math.min(seq.length - 1, Math.floor(k))], e = EYES.W[f]; return { cell: ['W', f, f, 0], eyes: e, x: (e[0][0] + e[1][0]) / 2, closed: false, flap: true }; }
      let f = cl(Math.round(yaw), 0, 8); const p = perch ? 'B' : 'A', closed = blink > 0 && f % 2 === 0; if (closed) f = 9 + f / 2;
      return { cell: [p, f, f, 0], eyes: EYES[p][f], x: perch ? 870 : 922, closed, flap: false };
    }
  };
}

// 影格 0 平常的帽子；1–4 醒過來、長出臉；5–12 一邊搖一邊說話
export function createHat() {
  let up = 0, talk = 0;
  return {
    debug: () => ({ up, talk }),
    step(dt, st) {
      if (st.magic) { if (up < 4) up = Math.min(4, up + dt * 8); else talk += dt * 7.5; }
      else if (talk % 8 > .01) { talk += dt * 12; if (talk % 8 < dt * 12) talk = 0; } else { talk = 0; up = Math.max(0, up - dt * 7); }
      const a = talk > 0 ? talk % 8 : 0, on = up > .02;
      if (talk > 0) { const i = Math.floor(a); return { on, cell: ['H', 5 + i, 5 + (i + 1) % 8, a - i] }; }
      const i = Math.min(3, Math.floor(up)); return { on, cell: ['H', i, i + 1, up - i] };
    }
  };
}
