// 背景執行的影像辨識。影像只在這裡用一下就丟掉，不儲存、不上傳。
const S = 768; // 看手用的影像大小，太小會把遠處的 3 看成 4
let person, hand, canvas, g;
const url = p => new URL(p, self.location.href).href;
onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') {
      const { FilesetResolver, ObjectDetector, HandLandmarker } = await import('./vendor/vision_bundle.mjs');
      const fs = await FilesetResolver.forVisionTasks(url('vendor/wasm'));
      person = await ObjectDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: url('models/efficientdet_lite0.tflite'), delegate: 'CPU' }, runningMode: 'IMAGE', categoryAllowlist: ['person'], scoreThreshold: .4, maxResults: 5 });
      hand = await HandLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: url('models/hand_landmarker.task'), delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .45, minHandPresenceConfidence: .45, minTrackingConfidence: .45 });
      canvas = new OffscreenCanvas(S, S); g = canvas.getContext('2d', { willReadFrequently: true });
      postMessage({ type: 'ready' }); return;
    }
    const { bmp, crop, t } = data, out = { type: 'result', t, w: bmp.width, h: bmp.height }, t0 = performance.now();
    if (data.person) out.people = person.detect(bmp).detections.map(d => ({ x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height, s: d.categories[0].score }));
    if (crop) {
      // 裁切範圍可能超出鏡頭畫面；用整張縮放位移來畫，Safari 才不會得到全黑的圖
      const k = S / crop.s; g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
      g.drawImage(bmp, -crop.x * k, -crop.y * k, bmp.width * k, bmp.height * k);
      const r = hand.detectForVideo(canvas, t);
      out.hands = r.landmarks.map((l, i) => ({ pts: l.map(p => [crop.x + p.x * crop.s, crop.y + p.y * crop.s]), world: r.worldLandmarks[i] }));
    }
    bmp.close(); out.ms = performance.now() - t0; postMessage(out);
  } catch (e) { postMessage({ type: 'error', message: String(e && e.message || e) }); }
};
