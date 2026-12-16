// 背景執行的影像辨識，開兩份：一份找人、一份看手，互不等待。影像只在這裡用一下就丟掉，不儲存、不上傳。
const S = 768; // 看手用的影像大小，太小會把遠處的 3 看成 4
const SLOW = 90; // 處理器光找手掌就要超過這個毫秒數，才改用顯示晶片
let V, fs, role, person, hand, check, canvas, g, mode = '處理器';
const url = p => new URL(p, self.location.href).href;
const makeHand = (delegate, runningMode) => V.HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: url('models/hand_landmarker.task'), delegate }, runningMode, numHands: 2, minHandDetectionConfidence: .45, minHandPresenceConfidence: .45, minTrackingConfidence: .45, ...(delegate === 'GPU' ? { canvas: new OffscreenCanvas(1, 1) } : {}) });
const sheet = () => { canvas = new OffscreenCanvas(S, S); g = canvas.getContext('2d', { willReadFrequently: true }); g.fillRect(0, 0, S, S); };
const time = (h, n) => { let best = 1e9; for (let i = 0; i < n; i++) { const t = performance.now(); h.detectForVideo(canvas, t); best = Math.min(best, performance.now() - t); } return best; };
// 裁切範圍可能超出鏡頭畫面；用整張縮放位移來畫，Safari 才不會得到全黑的圖
const cut = (bmp, c) => { const k = S / c.s; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.drawImage(bmp, -c.x * k, -c.y * k, bmp.width * k, bmp.height * k); };
const read = (r, c) => r.landmarks.map((l, i) => ({ pts: l.map(p => [c.x + p.x * c.s, c.y + p.y * c.s]), world: r.worldLandmarks[i] }));
onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      role = data.role; V = await import('./vendor/vision_bundle.mjs'); fs = await V.FilesetResolver.forVisionTasks(url('vendor/wasm'));
      if (role === 'person') person = await V.ObjectDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: url('models/efficientdet_lite0.tflite'), delegate: 'CPU' }, runningMode: 'IMAGE', categoryAllowlist: ['person'], scoreThreshold: .4, maxResults: 5 });
      else {
        sheet(); hand = await makeHand('CPU', 'VIDEO'); const cpu = time(hand, 3); let gpu = 0;
        if (data.gpu === 'always' || (data.gpu && cpu > SLOW)) {
          postMessage({ type: 'trying' });
          try { const h = await makeHand('GPU', 'VIDEO'); time(h, 2); gpu = time(h, 3); if (gpu < cpu || data.gpu === 'always') { hand.close(); hand = h; mode = '顯示晶片'; } else h.close(); } catch { }
        }
        return postMessage({ type: 'ready', mode, cpu, gpu });
      }
      return postMessage({ type: 'ready' });
    }
    const { bmp, crop, t, k = 1 } = data, out = { type: data.type, t, w: bmp.width * k, h: bmp.height * k }, t0 = performance.now();
    if (data.type === 'person') out.people = person.detect(bmp).detections.map(d => ({ x: d.boundingBox.originX * k, y: d.boundingBox.originY * k, w: d.boundingBox.width * k, h: d.boundingBox.height * k, s: d.categories[0].score }));
    else if (data.type === 'check') { if (!canvas) sheet(); check ||= await makeHand('CPU', 'IMAGE'); cut(bmp, crop); out.hands = read(check.detect(canvas), crop); out.other = data.other; out.s = crop.s; } // 用處理器再看一次同一張，核對顯示晶片有沒有看錯
    else { cut(bmp, crop); out.hands = read(hand.detectForVideo(canvas, t), crop); out.mode = mode; }
    bmp.close(); out.ms = performance.now() - t0; postMessage(out);
  } catch (e) { postMessage({ type: 'error', message: String(e && e.message || e) }); }
};
