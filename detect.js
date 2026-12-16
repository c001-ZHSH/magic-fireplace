// 鏡頭管理與辨識排程
import { readHand } from './logic.js?v=13';
export class Detector {
  constructor(presence, cfg, onStatus, version) { Object.assign(this, { presence, cfg, onStatus, version }); this.video = document.createElement('video'); this.video.muted = true; this.video.playsInline = true; this.video.style.cssText = 'position:fixed;width:2px;height:2px;opacity:0;pointer-events:none'; document.body.append(this.video); this.n = 0; this.info = { area: 0, people: [], hands: [], ms: 0, w: 0, h: 0 }; this.crop = null; this.lastPerson = -1e9; this.startWorker(); this.openCamera(); setInterval(() => this.watch(), 3000); this.loop(); }
  startWorker() {
    this.worker?.terminate(); this.ready = this.busy = false; this.sent = performance.now(); this.worker = new Worker('detect-worker.js?v=' + this.version);
    this.worker.onmessage = e => this.receive(e.data); this.worker.onerror = e => this.receive({ type: 'error', message: e.message }); this.worker.postMessage({ type: 'init' });
  }
  async openCamera() {
    if (this.opening) return; this.opening = true;
    try {
      if (!navigator.mediaDevices) throw new Error('需要用 https 網址開啟，鏡頭才能使用');
      this.stream?.getTracks().forEach(t => t.stop());
      const v = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24 } };
      const get = video => navigator.mediaDevices.getUserMedia({ video, audio: false });
      try { this.stream = await get(this.cfg.camera ? { ...v, deviceId: { exact: this.cfg.camera } } : v); } catch (e) { if (!this.cfg.camera || e.name === 'NotAllowedError') throw e; this.stream = await get(v); }
      this.video.srcObject = this.stream; await this.video.play(); this.lastTime = -1; this.stuck = 0; this.camError = null;
    } catch (e) { this.stream = null; this.camError = e.name === 'NotAllowedError' ? '沒有鏡頭權限，請在瀏覽器允許使用攝影機' : e.name === 'NotFoundError' ? '找不到鏡頭，請檢查 webcam 是否接好' : '鏡頭無法使用：' + e.message; }
    this.opening = false; this.status();
  }
  status() { this.onStatus(this.camError || this.workError || (this.ready ? null : '辨識功能載入中…')); }
  watch() { // 鏡頭被拔掉、畫面停住、辨識卡住時自動恢復
    const live = this.stream?.getVideoTracks()[0]?.readyState === 'live'; this.stuck = live && this.video.currentTime === this.lastTime ? (this.stuck || 0) + 1 : 0; this.lastTime = this.video.currentTime;
    if (!live || this.stuck >= 3) { this.stuck = 0; this.openCamera(); }
    if ((this.workError && performance.now() - this.sent > 10000) || (this.busy && performance.now() - this.sent > 20000)) { this.workError = null; this.startWorker(); }
  }
  receive(d) {
    if (d.type === 'ready') { this.ready = true; this.workError = null; return this.status(); }
    this.busy = false;
    if (d.type === 'error') { this.workError = '辨識功能發生問題：' + d.message; this.ready = false; this.sent = performance.now(); return this.status(); }
    const now = performance.now() / 1000, I = this.info; I.ms = d.ms; I.w = d.w; I.h = d.h;
    if (d.people) { I.people = d.people; const p = d.people.reduce((a, b) => !a || b.w * b.h > a.w * a.h ? b : a, null); I.area = p ? p.w * p.h / (d.w * d.h) : 0; this.presence.person(I.area, now); this.aim(p, d.w, d.h); }
    if (d.hands) { I.hands = d.hands.map(h => ({ pts: h.pts, ...readHand(h.world) })); const gap = now - (this.lastHands || -9), one = Math.min(gap, d.ms / 500 + .15); this.lastHands = now; /* 兩次結果實際隔多久 */ this.pace = this.pace ? this.pace * .7 + one * .3 : one; if (I.hands.length) this.sawHands = now; this.presence.hands(I.hands, now, this.pace); } else if (!this.presence.near) I.hands = [];
    this.onResult?.(I);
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
    const now = performance.now(), near = this.presence.near;
    if (!this.ready || this.busy || !this.stream || this.video.readyState < 2 || now - this.sent < (near ? 90 : 220)) return;
    this.busy = true; this.sent = now;
    try {
      const v = this.video, rot = +this.cfg.camRotate || 0; let src = v;
      if (rot) { const c = this.rc ||= document.createElement('canvas'), sw = rot % 180 ? v.videoHeight : v.videoWidth, sh = rot % 180 ? v.videoWidth : v.videoHeight; if (c.width !== sw || c.height !== sh) { c.width = sw; c.height = sh; } const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, sw / 2, sh / 2); g.rotate(rot * Math.PI / 180); g.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2); src = c; }
      const bmp = await createImageBitmap(src), person = !near || !this.crop || now - this.lastPerson > (this.seesHands ? 4000 : Math.min(4000, Math.max(600, (this.pace || 0) * 4000))); /* 看得到手、或機器慢的時候，把力氣留給看手 */ if (person) this.lastPerson = now;
      this.worker.postMessage({ type: 'frame', bmp, person, crop: near ? this.crop : null, t: now }, [bmp]);
    } catch { this.busy = false; }
  }
}
