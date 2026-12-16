// 鏡頭管理與辨識排程
import { readHand } from './logic.js?v=14';
export class Detector {
  constructor(presence, cfg, onStatus, version) { Object.assign(this, { presence, cfg, onStatus, version }); this.video = document.createElement('video'); this.video.muted = true; this.video.playsInline = true; this.video.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none'; document.body.append(this.video); this.n = 0; this.info = { area: 0, people: [], hands: [], ms: 0, w: 0, h: 0 }; this.crop = null; this.W = {}; this.checks = this.wrong = this.empty = 0; this.start('person'); this.start('hand'); this.openCamera(); setInterval(() => this.watch(), 3000); this.loop(); }
  get ready() { return !!(this.W.person?.ready && this.W.hand?.ready); }
  // 顯示晶片連續 3 次沒準備好（當掉）、或看錯手，就記下來，這一版之後都用處理器
  get fails() { try { const [v, n] = (localStorage.getItem('mf-gpu') || '').split(':'); return v === this.version ? +n : 0; } catch { return 0; } }
  set fails(n) { try { localStorage.setItem('mf-gpu', this.version + ':' + n); } catch { } }
  get gpu() { return this.fails < 3 && (new URLSearchParams(location.search).has('gpu') ? 'always' : true); }
  start(role) {
    this.W[role]?.w.terminate(); const o = this.W[role] = { ready: false, busy: false, sent: performance.now(), err: null, w: new Worker('detect-worker.js?v=' + this.version) };
    o.w.onmessage = e => this.receive(e.data, role); o.w.onerror = e => this.receive({ type: 'error', message: e.message }, role); o.w.postMessage({ type: 'init', role, gpu: this.gpu });
  }
  send(role, msg, bmp) { const o = this.W[role]; o.busy = true; o.sent = performance.now(); o.w.postMessage({ ...msg, bmp, t: o.sent }, [bmp]); }
  async openCamera() {
    if (this.opening) return; this.opening = true;
    try {
      if (!navigator.mediaDevices) throw new Error('需要用 https 網址開啟，鏡頭才能使用');
      this.stream?.getTracks().forEach(t => t.stop());
      const v = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 15 } };
      const get = video => navigator.mediaDevices.getUserMedia({ video, audio: false });
      try { this.stream = await get(this.cfg.camera ? { ...v, deviceId: { exact: this.cfg.camera } } : v); } catch (e) { if (!this.cfg.camera || e.name === 'NotAllowedError') throw e; this.stream = await get(v); }
      this.video.srcObject = this.stream; await this.video.play(); this.lastTime = -1; this.stuck = 0; this.camError = null;
    } catch (e) { this.stream = null; this.camError = e.name === 'NotAllowedError' ? '沒有鏡頭權限，請在瀏覽器允許使用攝影機' : e.name === 'NotFoundError' ? '找不到鏡頭，請檢查 webcam 是否接好' : '鏡頭無法使用：' + e.message; }
    this.opening = false; this.status();
  }
  status() { this.onStatus(this.camError || this.W.person?.err || this.W.hand?.err || (this.ready ? null : '辨識功能載入中…')); }
  watch() { // 鏡頭被拔掉、畫面停住、辨識卡住時自動恢復
    const live = this.stream?.getVideoTracks()[0]?.readyState === 'live'; this.stuck = live && this.video.currentTime === this.lastTime ? (this.stuck || 0) + 1 : 0; this.lastTime = this.video.currentTime;
    if (!live || this.stuck >= 3) { this.stuck = 0; this.openCamera(); }
    for (const r of ['person', 'hand']) {
      const o = this.W[r], age = performance.now() - o.sent, stuck = o.busy && age > 20000, slowStart = !o.ready && !o.err && age > 120000;
      if ((o.err && age > 10000) || stuck || slowStart) { if (r === 'hand' && (this.info.mode === '顯示晶片' || o.trying)) this.fails = 3; this.info.mode = ''; this.start(r); }
    }
  }
  receive(d, role) {
    const o = this.W[role], now = performance.now() / 1000, I = this.info;
    if (d.type === 'trying') { o.trying = true; this.fails++; return; } // 先記一次；順利完成就歸零
    if (d.type === 'ready') { if (o.trying) this.fails = 0; o.trying = false; o.ready = true; o.err = null; if (role === 'hand') { I.mode = d.mode; I.cpu = d.cpu; I.gpu = d.gpu; } return this.status(); }
    o.busy = false;
    if (d.type === 'error') { o.err = '辨識功能發生問題：' + d.message; o.ready = false; o.sent = performance.now(); return this.status(); }
    if (d.type === 'check') return this.compare(d);
    I.w = d.w; I.h = d.h;
    if (d.people) { I.pms = d.ms; I.people = d.people; const p = d.people.reduce((a, b) => !a || b.w * b.h > a.w * a.h ? b : a, null); I.area = p ? p.w * p.h / (d.w * d.h) : 0; this.presence.person(I.area, now); this.aim(p, d.w, d.h); if (!this.presence.near) I.hands = []; }
    if (d.hands) {
      I.ms = d.ms; I.hands = d.hands.map(h => ({ pts: h.pts, ...readHand(h.world) }));
      const gap = now - (this.lastHands || -9), one = Math.min(gap, d.ms / 500 + .15); this.lastHands = now; /* 兩次結果實際隔多久 */ this.pace = this.pace ? this.pace * .7 + one * .3 : one;
      if (I.hands.length) this.sawHands = now; this.presence.hands(I.hands, now, this.pace); if (d.mode === '顯示晶片') this.verify(d);
    }
    this.onResult?.(I);
  }
  // 顯示晶片的結果用處理器抽查幾次；看錯兩次就改回處理器
  verify(d) { this.empty = d.hands.length ? 0 : this.empty + 1; if (this.checks < 4 && this.kept && !this.W.person.busy && this.W.person.ready && (d.hands.length || this.empty > 15)) { const k = this.kept; this.kept = null; this.empty = 0; this.send('person', { type: 'check', crop: k.crop, other: d.hands }, k.bmp); } this.kept?.bmp.close(); this.kept = null; }
  compare(d) {
    if (!d.hands.length) return; this.checks++; // 處理器也沒看到手，就沒得比
    const far = h => Math.min(...d.other.map(x => x.pts.reduce((a, p, i) => a + Math.hypot(p[0] - h.pts[i][0], p[1] - h.pts[i][1]), 0) / 21 / (Math.hypot(h.pts[0][0] - h.pts[9][0], h.pts[0][1] - h.pts[9][1]) || 1)), 9);
    if (d.hands.every(h => far(h) > .5) && ++this.wrong >= 2) { this.fails = 3; this.info.mode = ''; this.start('hand'); }
  }
  // 只放大主角附近的畫面來看手，距離遠一點也認得出手指。人沒有明顯移動就不換位置，追蹤才穩。
  aim(p, w, h) {
    if (!p) return; const s = Math.min(Math.max(p.w * 1.7, h * .6), Math.max(w, h)), cx = p.x + p.w / 2, cy = Math.min(p.y + s * .42, h / 2 + Math.max(0, h - s) / 2), c = this.crop;
    if (c && Math.abs(c.s - s) < c.s * .25 && Math.abs(c.x + c.s / 2 - cx) < c.s * .12 && Math.abs(c.y + c.s / 2 - cy) < c.s * .15) return;
    this.crop = { x: cx - s / 2, y: cy - s / 2, s };
  }
  get seesHands() { return performance.now() / 1000 - (this.sawHands ?? -9) < 1.5; }
  loop() { setInterval(() => this.step(), 40); }
  async step() {
    if (this.grab || !this.stream || this.video.readyState < 2) return;
    const now = performance.now(), near = this.presence.near, P = this.W.person, H = this.W.hand, gap = !near || !this.crop ? 220 : this.seesHands ? 4000 : Math.min(4000, Math.max(600, (I => I.pms || 0)(this.info) * 3)); // 看得到手、或機器慢的時候，把力氣留給看手
    const p = P.ready && !P.busy && now - P.sent >= gap, h = H.ready && !H.busy && near && this.crop && now - H.sent >= 90; if (!p && !h) return;
    this.grab = true;
    try {
      const v = this.video, rot = +this.cfg.camRotate || 0; let src = v;
      if (rot) { const c = this.rc ||= document.createElement('canvas'), sw = rot % 180 ? v.videoHeight : v.videoWidth, sh = rot % 180 ? v.videoWidth : v.videoHeight; if (c.width !== sw || c.height !== sh) { c.width = sw; c.height = sh; } const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, sw / 2, sh / 2); g.rotate(rot * Math.PI / 180); g.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2); src = c; }
      const bmp = await createImageBitmap(src);
      if (h) { const crop = { ...this.crop }; if (this.info.mode === '顯示晶片' && this.checks < 4) { this.kept?.bmp.close(); this.kept = { bmp: await createImageBitmap(bmp), crop }; } if (p) this.send('person', { type: 'person' }, await createImageBitmap(bmp)); this.send('hand', { type: 'hand', crop }, bmp); }
      else this.send('person', { type: 'person' }, bmp);
    } catch { } finally { this.grab = false; }
  }
}
