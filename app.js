import { createRenderer } from './render.js?v=15';
import { Detector } from './detect.js?v=15';
import { Presence, count } from './logic.js?v=15';
import { W, H } from './layout.js?v=15';
import { Sound } from './sound.js?v=15';
const VERSION = '15'; // 改版時和 sw.js、index.html 的數字一起加 1
const $ = id => document.getElementById(id), KEY = 'magic-fireplace';
const cfg = { threshold: .12, linger: 10, magicFor: 10, camera: '', camRotate: '0', rotate: '0', volume: 70 };
try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY))); } catch { }
const now = () => performance.now() / 1000, presence = new Presence({ threshold: +cfg.threshold, linger: +cfg.linger, magicFor: +cfg.magicFor }), canvas = $('view');
const sound = new Sound(VERSION, +cfg.volume);
let R; try { R = await createRenderer(canvas); } catch (e) { $('note').textContent = '畫面無法顯示：' + e.message; throw e; }

// ---- 版面：直式螢幕填滿；橫式螢幕（電腦測試）完整置中 ----
function layout() {
  const rot = +cfg.rotate, side = rot % 180 !== 0, vw = side ? innerHeight : innerWidth, vh = side ? innerWidth : innerHeight, ar = vw / vh;
  const k = ar > .48 && ar < .72 ? Math.max(vw / W, vh / H) : Math.min(vw / W, vh / H), w = W * k, h = H * k, px = Math.min(devicePixelRatio || 1, W / w);
  canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; canvas.style.transform = `rotate(${rot}deg) translate(-50%,-50%)`; R.resize(w * px, h * px);
}
layout(); addEventListener('resize', layout);

// ---- 主迴圈；跑不動就自動降低解析度 ----
let last = now(), bursts = 0, slow = 0, fast = 0, motion = 0, prevBox = null, look = 0, acc = 0, fps = 0;
function tick() {
  // 有人靠近、還沒施法，而這台機器辨識得慢：畫面最多每秒 30 格，把運算留給辨識
  const t = now(), raw = t - last, lean = presence.near && !presence.magic && det.pace > .2; if (lean && raw < .028) return void requestAnimationFrame(tick); last = t; presence.tick(t); fps += (1 / Math.max(raw, .001) - fps) * .05;
  if (presence.bursts !== bursts) { bursts = presence.bursts; R.burst(); }
  sound.update(presence);
  motion *= Math.exp(-raw * 1.5); R.frame(Math.min(raw, .1), { near: presence.near, magic: presence.magic, motion, look, busy: presence.near && !presence.magic && det.seesHands && det.pace > .2 });
  if (raw < 2 && !(lean && raw < .04)) { acc = acc * .97 + raw * .03; if (t > 6 && acc > .034) { if ((slow += Math.max(1, raw * 30)) > 90 && R.quality > .45) { R.quality = Math.max(.45, R.quality * .82); slow = 0; layout(); } } else slow = 0; }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---- 鏡頭 ----
let camMsg = null; const det = new Detector(presence, cfg, m => { camMsg = m; note(); }, VERSION);
function note() { $('note').textContent = camMsg && !camMsg.startsWith('辨識功能載入中') ? camMsg : ''; }
det.onResult = I => {
  const b = I.people.reduce((a, c) => !a || c.w * c.h > a.w * a.h ? c : a, null); if (b && prevBox && b !== prevBox) motion = Math.min(1, motion + (Math.abs(b.x - prevBox.x) + Math.abs(b.w - prevBox.w)) / I.w * 3); prevBox = b;
  if (I.people.length) look = b ? Math.max(-1, Math.min(1, 1 - 2 * (b.x + b.w / 2) / I.w)) : look; // 鏡頭和人面對面，左右相反
};
function preview(I) {
  const c = $('cam'), g = c.getContext('2d'), v = det.video, rot = +cfg.camRotate || 0; if (!I.w) return; c.height = Math.round(640 * I.h / I.w); const k = 640 / I.w;
  g.save(); g.translate(320, c.height / 2); g.rotate(rot * Math.PI / 180); g.drawImage(v, -v.videoWidth * k / 2, -v.videoHeight * k / 2, v.videoWidth * k, v.videoHeight * k); g.restore();
  g.lineWidth = 3; g.strokeStyle = '#ffbf4d'; for (const p of I.people) g.strokeRect(p.x * k, p.y * k, p.w * k, p.h * k);
  g.font = '600 24px sans-serif'; for (const h of I.hands) { g.fillStyle = '#6dffa0'; for (const [x, y] of h.pts) g.fillRect(x * k - 3, y * k - 3, 6, 6); g.fillText(count(h) + ' 根', h.pts[0][0] * k, h.pts[0][1] * k + 26); }
}
setInterval(() => {
  if ($('panel').hidden) return; preview(det.info); const I = det.info, left = presence.linger - (now() - presence.lastSeen), ml = presence.magicFor - (now() - presence.magicStart);
  $('read').textContent = (camMsg ? camMsg + '\n' : '') + `人的大小：${(I.area * 100).toFixed(0)}（門檻 ${(presence.threshold * 100).toFixed(0)}，越近數字越大）\n手指：${I.hands.length ? I.hands.map(count).join('、') : '沒看到手'}${I.hands.length && presence.spell ? '　✓ 咒語正確' : ''}\n狀態：${presence.magic ? `魔法中（剩 ${Math.max(0, ml).toFixed(0)} 秒）` : presence.near ? '有人靠近' : '平常'}${presence.near ? `，${Math.max(0, left).toFixed(0)} 秒沒看到人就恢復` : ''}\n看手 ${I.ms.toFixed(0)} 毫秒（${I.mode || '準備中'}；測速 處理器 ${(I.cpu || 0).toFixed(0)}、顯示晶片 ${I.gpu ? I.gpu.toFixed(0) : '—'}）　·　找人 ${(I.pms || 0).toFixed(0)} 毫秒\n每秒 ${fps.toFixed(0)} 格　·　版本 ${VERSION}\n聲音：${sound.state}`;
}, 200);

// ---- 全螢幕、保持螢幕常亮 ----
let lock; const wake = async () => { try { if (document.visibilityState === 'visible') lock = await navigator.wakeLock?.request('screen'); } catch { } };
wake(); document.addEventListener('visibilitychange', wake);
const full = () => document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => { });
const begin = () => { $('start').classList.add('off'); $('start').tabIndex = -1; document.body.classList.add('run'); };
$('start').onclick = () => { full(); wake(); begin(); $('start').blur(); };
setTimeout(begin, matchMedia('(display-mode: fullscreen)').matches || new URLSearchParams(location.search).has('auto') ? 0 : 12000);

// ---- 設定面板：長按右上角 1.5 秒，或鍵盤 S ----
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { } };
async function toggle(open = $('panel').hidden) {
  $('panel').hidden = !open; document.body.classList.toggle('panel', open); if (!open) return; begin();
  for (const k of ['threshold', 'linger', 'magicFor', 'camRotate', 'rotate', 'volume']) $(k).value = cfg[k];
  let list = []; try { list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch { }
  $('camera').replaceChildren(new Option('自動選擇', ''), ...list.map((d, i) => new Option(d.label || `鏡頭 ${i + 1}`, d.deviceId))); $('camera').value = cfg.camera; if ($('camera').selectedIndex < 0) $('camera').value = '';
}
let hold; $('corner').onpointerdown = () => hold = setTimeout(() => toggle(true), 1500); for (const e of ['pointerup', 'pointerleave', 'pointercancel']) $('corner').addEventListener(e, () => clearTimeout(hold)); addEventListener('contextmenu', e => e.preventDefault());
for (const k of ['threshold', 'linger', 'magicFor']) $(k).oninput = e => { cfg[k] = presence[k] = +e.target.value; save(); };
$('volume').oninput = e => { cfg.volume = +e.target.value; sound.setVolume(cfg.volume); save(); };
$('camRotate').onchange = e => { cfg.camRotate = e.target.value; det.crop = null; save(); }; $('rotate').onchange = e => { cfg.rotate = e.target.value; save(); layout(); }; $('camera').onchange = e => { cfg.camera = e.target.value; save(); det.openCamera(); };
const near = () => presence.seen(now()), cast = () => presence.cast(now());
$('tNear').onclick = () => { near(); toggle(false); }; $('tMagic').onclick = () => { cast(); toggle(false); }; $('full').onclick = full; $('close').onclick = () => toggle(false);
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey) return; // 用按鍵位置判斷，注音等輸入法開著也有效
  const k = e.code.replace(/^(Key|Digit|Numpad)/, '').toLowerCase() || e.key.toLowerCase(); if (k === 's') toggle(); else if (k === '1') near(); else if (k === '2') cast(); else if (k === 'f') full(); else if (k === 'escape') toggle(false); });

// 有新版時自動重新載入一次，不會停在舊版
if ('serviceWorker' in navigator) {
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => { });
}
window.__mf = { presence, det, R, cfg, sound };
