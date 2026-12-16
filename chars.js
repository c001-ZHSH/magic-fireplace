// 貓頭鷹和魔法帽的行為：決定每一刻要播哪一格。影格在 assets/chars.webp，位置在 layout.js。
import { EYES } from './layout.js?v=8';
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

// 虎斑貓。第 0 張圖：0 睡覺、1–5 醒來抬頭、6–13 趴著看人（左到右）、14 眨眼、15–21 起身、22–29／30–37 站著看（低／高）、38 睡覺時抖耳朵
// 第 1 張圖：0–5 蹲低再坐直、6–13 舉著前腳左右看、14–20／21–27 兩隻前腳輪流揮（像在玩逗貓棒）
export function createCat() {
  // lv 是動作進度：0 睡著，6 抬頭看人，14 站好，21 坐直身體；中間是過程
  const REST = [0, 6, 14, 21];
  let lv = 0, yaw = 4, goal = 4, high = 1, hold = 0, attend = 0, again = 0, wasNear = false, blink = 0, nextBlink = 2, twitch = 0, nextTwitch = 5, T = 0, br = 1;
  let play = false, left = 0, bat = -1, paw = 0, nextBat = 0; // play 想不想坐起來玩；bat 揮前腳的進度
  return {
    debug: () => ({ lv: +lv.toFixed(1), yaw: Math.round(yaw), high, attend: +attend.toFixed(1), bat: +bat.toFixed(1) }),
    /** eye：魔法目前在畫面上的位置，貓會追著看 */
    step(dt, st, eye) {
      T += dt; hold -= dt;
      if (st.near && !wasNear) { attend = rr(5, 7); again = rr(18, 28); } wasNear = st.near;
      if (st.near && !st.magic) { if (attend > 0) attend -= dt; else if ((again -= dt) < 0) { attend = rr(3.5, 5); again = rr(18, 28); } }
      if (st.magic) { attend = 0; again = rr(15, 22); } // 魔法結束後直接回去睡
      // 站著看一會兒，忍不住坐起來撈，再站回去看
      if (!st.magic) { play = false; left = rr(1, 1.5); } else if ((lv === 14 && !play) || (lv === 21 && play)) { if ((left -= dt) < 0 && bat < 0) { play = !play; left = play ? rr(4.2, 5) : rr(1.6, 2.4); nextBat = rr(.3, .6); } }
      const to = st.magic ? (play ? 21 : 14) : st.near && attend > 0 ? 6 : 0, top = lv === 21, home = top ? 3 : 4;
      // 轉頭：站著、坐著追魔法，趴著看人
      if ((lv === 14 || top) && lv === to && bat < 0) { if (hold < 0) { const g = cl((top ? 3.2 : 3.6) + (eye[0] - 540) / 85, 0, 7), h = eye[1] < (high ? 1250 : 1100) ? 1 : 0; if (Math.abs(g - goal) > .7) { goal = Math.round(g); hold = rr(.12, .3); } if (h !== high) { high = h; hold = .2; } } }
      else if (lv === 6 && to === 6) { const g = cl((st.look * 45 + 60) / 15, 0, 7); if (Math.abs(g - goal) > .7) goal = Math.round(g); }
      else goal = home;
      const centred = () => Math.abs(yaw - home) < .5;
      // 揮前腳：頭先轉回中間再揮
      if (top && to === 21 && bat < 0 && (nextBat -= dt) < 0) { goal = home; if (centred()) { bat = 0; paw = Math.random() < .75 ? 1 - paw : paw; } }
      if (bat >= 0) { goal = home; if ((bat += dt * 15) >= 7) { bat = -1; nextBat = Math.random() < .5 ? .05 : rr(.4, .9); } }
      const d = goal - yaw; yaw += Math.sign(d) * Math.min(Math.abs(d), dt * 11);
      // 換姿勢：先把頭轉正、前腳收回來；每次只走到下一個姿勢
      if (lv !== to && bat < 0 && !(REST.includes(lv) && lv > 0 && !centred())) {
        const up = to > lv, stop = up ? REST.find(r => r > lv) : REST.filter(r => r < lv).pop(), v = up ? (lv < 6 ? 8 : lv < 14 ? 12 : 14) : (lv > 14 ? 12 : lv > 6 ? 10 : 5), n = lv + (up ? 1 : -1) * dt * v;
        lv = up ? Math.min(stop, n) : Math.max(stop, n); if (lv === 21) yaw = goal = 3; else if (REST.includes(lv)) yaw = goal = 4;
      }
      if ((nextBlink -= dt) < 0) { blink = .15; nextBlink = rr(1.8, 4.5); } blink -= dt;
      if ((nextTwitch -= dt) < 0) { twitch = .42; nextTwitch = rr(6, 15); } twitch -= dt;
      br += ((lv === 0 ? 1 : 0) - br) * Math.min(1, dt * 6);
      const y = cl(Math.round(yaw), 0, 7), k = Math.round(lv), breath = br * .016 * (.5 - .5 * Math.cos(T * 1.9));
      if (k > 14) return { set: 1, frame: bat >= 0 ? 14 + paw * 7 + Math.min(6, bat | 0) : k === 21 ? 6 + y : Math.min(5, k - 15), breath: 0 };
      const frame = lv === 14 ? (high ? 30 : 22) + y : k === 0 ? (twitch > 0 && (twitch * 7 | 0) % 2 === 0 ? 38 : 0) : k < 6 ? k : k === 6 ? (blink > 0 && y === 4 ? 14 : 6 + y) : Math.min(21, 8 + k);
      return { set: 0, frame, breath };
    }
  };
}
