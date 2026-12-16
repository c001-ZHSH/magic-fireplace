// WebGL 繪圖：場景光影＋火焰（一個 shader），以及粒子／蠟燭／信件（一批小圖）
import { createOwl, createHat } from './chars.js?v=15';
import { createCat } from './cat.js?v=15';
import { W, H, WREATH, BULBS, CANDLES, EYES, CHARS, SCALE } from './layout.js?v=15';
const TAU = Math.PI * 2, rr = (a, b) => a + Math.random() * (b - a), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const VS = `attribute vec2 q;varying vec2 p;void main(){p=vec2(q.x*.5+.5,.5-q.y*.5)*vec2(${W}.,${H}.);gl_Position=vec4(q,0.,1.);}`;
const FN = 128, FC = 12, FR = 11; // 火焰影格：張數、欄、列
// 場景與角色共用的打光：b/f/l 是燭光、爐火、燈串三張光照圖
const LIGHT = `uniform float uMagic,uCandle,uFlash;uniform vec2 uLR;uniform vec3 uB0,uB1,uB2;vec3 sq(vec3 c){return c*c;}
vec3 lit(vec3 b,vec3 f,vec3 l,vec3 w){vec3 fc=mix(vec3(1.,.42,.13),vec3(.04,.85,.2),uMagic);
 vec3 col=sq(b)*${SCALE.base}*uCandle+sq(f)*${SCALE.fire}*fc*(mix(uLR.y,uLR.x,w.b)+uFlash*1.2);
 vec3 bl=sq(l)*${SCALE.bulbs}*(uB0*w.r+uB1*w.g+uB2*max(0.,1.-w.r-w.g));return col+bl/(1.+.45*max(bl.r,max(bl.g,bl.b)));} // 亮部壓縮但保留顏色
vec3 tone(vec3 c){c*=.9;c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);return pow(c,vec3(.4545));}`;
const FS = `precision highp float;varying vec2 p;uniform sampler2D uBase,uFireT,uBulbT,uW,uMask,uFl;uniform float uT,uFire;${LIGHT}
// 火焰是事先算好的 3D 流體模擬連續影格（灰階），顏色在這裡上
float cell(vec2 q,float k){k=mod(k,${FN}.);vec2 c=vec2(mod(k,${FC}.),floor(k/${FC}.+.001));return texture2D(uFl,(c+clamp(q,.012,.988))/vec2(${FC}.,${FR}.)).r;}
float fr(vec2 q,float t){if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)return 0.;float k=floor(t);return mix(cell(q,k),cell(q,k+1.),t-k);}
vec3 flame(){vec2 S=mix(vec2(600.,430.),vec2(800.,690.),uFire);S.y*=1.+.08*uMagic;vec2 q=vec2((p.x-540.)/S.x+.5,(p.y-1640.)/S.y+.955);
 float a=fr(q,uT*27.),b=fr(vec2(1.-q.x*1.06+.03,(q.y-.955)*mix(1.5,1.2,uFire)+.955),uT*23.04+47.);float t=(a+b*.55)*mix(.95,1.2,uFire);t=t*t*(1.6-.5*t);
 float c=pow(t,.85),h=smoothstep(.3,1.15,t);return mix(vec3(2.3,.56,.06)*c+vec3(.9,1.15,.32)*h,vec3(.02,1.25,.17)*c+vec3(.75,.95,.6)*h,uMagic)*1.25;}
void main(){vec2 uv=p/vec2(${W}.,${H}.);
 vec3 col=lit(texture2D(uBase,uv).rgb,texture2D(uFireT,uv).rgb,texture2D(uBulbT,uv).rgb,texture2D(uW,uv).rgb);
 float m=texture2D(uMask,uv).r;if(m>.01)col+=flame()*m*(.06+.94*smoothstep(1668.,1622.,p.y));
 gl_FragColor=vec4(tone(col),1.);}`;
// 角色（貓頭鷹、魔法帽）：每格都是整塊算好的小圖，邊緣淡出接回場景。uA、uA2 是前後兩格，uK 是混合比例
const CV = `attribute vec2 q;varying vec2 v;uniform vec4 uR;void main(){v=q*uR.zw;vec2 s=uR.xy+v;gl_Position=vec4(s.x/${W / 2}.-1.,1.-s.y/${H / 2}.,0.,1.);}`;
const CF = `precision highp float;varying vec2 v;uniform sampler2D uAt,uW;uniform vec4 uR;uniform vec2 uA,uA2;uniform float uK;${LIGHT}
vec3 at(vec2 a,float l){return texture2D(uAt,(a+clamp(v,vec2(1.),uR.zw-1.)+vec2(0.,660.*l))/vec2(4096.,2048.)).rgb;}
vec3 two(float l){vec3 c=at(uA,l);return uK>.01?mix(c,at(uA2,l),uK):c;}
void main(){vec2 e=min(v,uR.zw-v);float a=smoothstep(0.,8.,min(e.x,e.y));gl_FragColor=vec4(tone(lit(two(0.),two(1.),two(2.),texture2D(uW,(uR.xy+v)/vec2(${W}.,${H}.)).rgb))*a,a);}`;
// 貓：uA 是現在這段影片，uA2 是上一段，uK 是淡入比例。影片本來是棚燈，這裡改成壁爐的光
const CAT = [350, 1590, 568, 319.5], CATZ = 1.34; // 畫的範圍留大一點，站起來放大時才不會被切掉
const KF = `precision highp float;varying vec2 v;uniform sampler2D uA,uA2;uniform vec4 uR;uniform float uK;uniform vec2 uZ;${LIGHT}
// q 是影片裡的位置（0–1）；依放大倍率以腳邊為中心縮放。o、s 是三塊（貓、透明度、影子）在影片裡的位置
vec3 one(sampler2D t,vec2 q,float z,vec2 o,vec2 s){q=vec2(.55,.90)+(q-vec2(.55,.90))/z;vec2 e=step(vec2(.003),q)*step(q,vec2(.997));return texture2D(t,o+q*s).rgb*e.x*e.y;}
vec3 px(vec2 q,vec2 o,vec2 s){vec3 a=one(uA,q,uZ.x,o,s);return uK<.999?mix(one(uA2,q,uZ.y,o,s),a,uK):a;}
float al(vec2 q){return smoothstep(.03,.97,px(q,vec2(0.,.4),vec2(1.,.4)).r);}
void main(){vec2 q=vec2(.55,.90)+(v/uR.zw-vec2(.55,.90))*${CATZ};float a=smoothstep(.06,1.,al(q)),s=smoothstep(.03,1.,px(q,vec2(0.,.8),vec2(.5,.2)).r)*.95;
 vec3 c=px(q,vec2(0.),vec2(1.,.4));float m=a+(1.-a)*s;if(m<.004)discard;
 c=min(c/max(a,.04),1.);vec3 n=c*c*(.75+.25*c);
 vec3 fc=mix(vec3(1.,.42,.13),vec3(.04,.85,.2),uMagic);float I=mix(uLR.x,uLR.y,q.x)+uFlash*.8;
 float rim=a*(1.-al(q+vec2(0.,-.030)))+.6*a*(1.-al(q+vec2(0.,-.014))); // 火在貓後面：背部邊緣比較亮
 vec3 L=vec3(1.,.70,.44)*uCandle*.50+fc*I*(.40+.45*smoothstep(.80,.25,q.y)+3.0*rim)+(uB0+uB1+uB2)*.10;
 float g=smoothstep(.80,.97,min(c.r,c.g))*smoothstep(0.02,.12,c.g-c.b); // 影片裡的魔法光點自己會發光
 vec3 o=tone(mix(n*L,vec3(1.6,1.25,.55)*c*c*1.4,g));gl_FragColor=vec4(o*a+fc*I*vec3(.07,.032,.012)*(1.-a)*s,m);}`;
const SV = `attribute vec2 a;attribute vec2 u;attribute vec4 c;varying vec2 v;varying vec4 k;void main(){v=u;k=c;gl_Position=vec4(a.x/${W / 2}.-1.,1.-a.y/${H / 2}.,0.,1.);}`;
const SF = `precision mediump float;varying vec2 v;varying vec4 k;uniform sampler2D t;void main(){vec4 x=texture2D(t,v);gl_FragColor=vec4(x.rgb*k.rgb,x.a*k.a);}`;
const MAXQ = 3600;

function atlas(spr) { // 4×2 格，每格 256（座標以 128 為單位）
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.scale(2, 2); const pic = i => g.drawImage(spr, i * 256, 0, 256, 256, -64, -64, 128, 128); const cell = (i, fn) => { g.save(); g.beginPath(); g.rect((i % 4) * 128, (i >> 2) * 128, 128, 128); g.clip(); g.translate((i % 4) * 128 + 64, (i >> 2) * 128 + 64); fn(); g.restore(); };
  const rad = (r, st) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); st.forEach(([o, a]) => q.addColorStop(o, `rgba(255,255,255,${a})`)); g.fillStyle = q; g.fillRect(-64, -64, 128, 128); };
  cell(0, () => rad(62, [[0, .9], [.12, .5], [.35, .16], [.65, .04], [1, 0]]));
  cell(1, () => { rad(22, [[0, 1], [.3, .55], [1, 0]]); for (const [r, w] of [[60, 2.6], [34, 2]]) { g.rotate(w === 2 ? Math.PI / 4 : 0); for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); const q = g.createLinearGradient(0, 0, r, 0); q.addColorStop(0, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -w); g.lineTo(r, 0); g.lineTo(0, w); g.fill(); } } });
  cell(2, () => pic(0));
  cell(3, () => { g.filter = 'blur(1.5px)'; const q = g.createRadialGradient(0, 22, 2, 0, 10, 52); q.addColorStop(0, '#fff'); q.addColorStop(.35, '#ffe9a0'); q.addColorStop(.75, '#ff9a2c'); q.addColorStop(1, 'rgba(255,90,10,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -56); g.bezierCurveTo(9, -24, 24, 0, 19, 24); g.bezierCurveTo(15, 46, -15, 46, -19, 24); g.bezierCurveTo(-24, 0, -9, -24, 0, -56); g.fill(); });
  cell(4, () => pic(1));
  cell(5, () => { g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round'; for (let i = 0; i < 6; i++) { g.rotate(TAU / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -52); for (const k of [22, 36]) { g.moveTo(0, -k); g.lineTo(10, -k - 10); g.moveTo(0, -k); g.lineTo(-10, -k - 10); } g.stroke(); } });
  cell(6, () => rad(60, [[0, 1], [.25, .95], [.5, .45], [1, 0]]));
  cell(7, () => pic(2));
  return c;
}
const PAL = [[1, .07, .04], [1, .5, .05], [.07, 1, .14], [.08, .28, 1], [.85, .1, 1], [.06, .8, 1]];

export async function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('這個瀏覽器不支援 WebGL');
  const load = async u => { const i = new Image(); i.src = u; await i.decode(); return i; };
  const imgs = await Promise.all(['sprites', 'base', 'fire', 'bulbs', 'weights', 'mask', 'flame', 'chars'].map(n => load(`assets/${n}.webp`))), spr_ = imgs[0], maps = imgs.slice(1, 7), chars_ = imgs[7];
  const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); const o = { p }; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const k = gl.getActiveUniform(p, i).name; o[k] = gl.getUniformLocation(p, k); } return o; };
  const P = prog(VS, FS), S = prog(SV, SF), C = prog(CV, CF), K = prog(CV, KF);
  const tx = (unit, up, wrap = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); up(); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); // 最後兩張（遮罩、火焰）只有灰階，省記憶體
  maps.forEach((m, i) => tx(i, () => { const f = i > 3 ? gl.LUMINANCE : gl.RGB; gl.texImage2D(gl.TEXTURE_2D, 0, f, f, gl.UNSIGNED_BYTE, m); }));
  const sprT = tx(6, () => { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas(spr_)); });
  const charT = tx(7, () => { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); let m = chars_; if (gl.getParameter(gl.MAX_TEXTURE_SIZE) < 4096) { m = document.createElement('canvas'); m.width = 2048; m.height = 1024; m.getContext('2d').drawImage(chars_, 0, 0, 2048, 1024); } gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, m); });
  const cb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const vb = gl.createBuffer(), ib = gl.createBuffer(), V = new Float32Array(MAXQ * 32), ix = new Uint16Array(MAXQ * 6); for (let i = 0; i < MAXQ; i++) ix.set([0, 1, 2, 2, 1, 3].map(k => i * 4 + k), i * 6);
  gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, V.byteLength, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW);
  let nq = 0;
  // a=0 → 發光疊加；a=1 → 一般不透明貼圖
  function spr(cell, x, y, sx, sy, rot, r, g, b, a) {
    if (nq >= MAXQ) return; const c = Math.cos(rot), s = Math.sin(rot), u = (cell % 4) / 4 + .002, v = (cell >> 2) / 2 + .004; let o = nq++ * 32;
    for (let i = 0; i < 4; i++) { const qx = (i & 1 ? 1 : -1) * sx, qy = (i & 2 ? 1 : -1) * sy; V[o++] = x + qx * c - qy * s; V[o++] = y + qx * s + qy * c; V[o++] = u + (i & 1 ? .246 : 0); V[o++] = v + (i & 2 ? .492 : 0); V[o++] = r; V[o++] = g; V[o++] = b; V[o++] = a; }
  }

  // 花圈中央的數字（校慶週年）。要換數字改這裡。
  const NUMBER = '34';
  const num = (() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.font = 'bold 190px Georgia,"Noto Serif",serif'; const b = g.measureText(NUMBER), bw = b.actualBoundingBoxLeft + b.actualBoundingBoxRight, bh = b.actualBoundingBoxAscent + b.actualBoundingBoxDescent, k = Math.min(206 / bw, 150 / bh); g.translate(150, 100); g.scale(k, k); g.fillText(NUMBER, (b.actualBoundingBoxLeft - b.actualBoundingBoxRight) / 2, (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2); const d = g.getImageData(0, 0, 300, 200).data, o = []; for (let y = 0; y < 200; y += 4.6) for (let x = 0; x < 300; x += 4.6) if (d[((y | 0) * 300 + (x | 0)) * 4 + 3] > 120) o.push([WREATH.x - 150 + x + rr(-1, 1), WREATH.y - 100 + y + rr(-1, 1)]); return o; })();

  const floaters = [[96, 350, 1], [226, 96, .78], [44, 600, .7], [984, 330, 1], [862, 90, .78], [1036, 590, .7], [330, 700, .55], [760, 716, .6]].map(([x, y, s], i) => ({ x, y, s, ph: i * 1.7 }));
  const embers = Array.from({ length: 34 }, () => ({ x: rr(350, 735), y: rr(1612, 1672), s: rr(8, 20), ph: rr(0, 9) }));
  let lrx = 1, lry = 1, lr0 = 1, lr1 = 1, parts = [], digits = [], letters = [], fire = .0, magic = 0, flash = 0, T = 0, burstT = -99, emit = 0, letterT = 0;
  const owl = createOwl(), hat = createHat(); let cat = null; createCat(gl, 15).then(c => cat = c, e => console.warn(e.message)); // 影片載不到就沒有貓，其他照常
  const R = { quality: 1, debug: () => ({ owl: owl.debug(), hat: hat.debug(), cat: cat && cat.debug(), fire, magic, parts: parts.length, digits: digits.length, letters: letters.length, quality: R.quality, w: canvas.width, h: canvas.height }) };
  const add = o => { if (parts.length < 1300 * R.quality) parts.push(o); };
  R.burst = () => { burstT = T; flash = 1; letterT = .5; digits = num.map(([tx, ty]) => ({ tx, ty, x: 540 + rr(-90, 90), y: 1500 + rr(-60, 60), d: rr(1.5, 2.9), vx: rr(-300, 300), vy: rr(-1100, -500), ph: rr(0, 9), on: false })); for (let i = 0; i < 160 * R.quality; i++) { const t = rr(-Math.PI, 0), v = rr(200, 900); add({ k: 6, x: 540 + rr(-120, 120), y: 1560, vx: Math.cos(t) * v, vy: Math.sin(t) * v, g: 260, dr: 1.2, life: rr(.9, 2.4), t: 0, s: rr(3, 8), c: Math.random() < .6 ? [.35, 1, .5] : [1, .85, .4] }); } };
  R.resize = (w, h) => { canvas.width = Math.round(w * R.quality); canvas.height = Math.round(h * R.quality); };

  R.frame = (dt, st) => {
    T += dt; const bt = T - burstT;
    const goal = st.magic ? 1.06 : st.near ? 1 : 0; fire += (goal - fire) * (1 - Math.exp(-dt * (goal > fire ? 2.2 : 1.1))); magic += ((st.magic ? 1 : 0) - magic) * (1 - Math.exp(-dt * (st.magic ? 3.2 : 1.3))); flash *= Math.exp(-dt * 2.2);
    if (!st.magic && digits.length && !digits.drop) { digits.drop = true; digits.forEach(d => { d.vx = rr(-70, 70); d.vy = rr(-130, 40); d.life = rr(.8, 2.2); }); }
    const tw = T % (128 * 75 / 27), fl = .9 + .07 * Math.sin(T * 9.1) * Math.sin(T * 5.3) + .05 * Math.sin(T * 17.7 + Math.sin(T * 3.1));
    if (Math.random() < dt * 9) { lr0 = rr(.72, 1.18); lr1 = rr(.72, 1.18); } lrx += (lr0 - lrx) * Math.min(1, dt * 11); lry += (lr1 - lry) * Math.min(1, dt * 11);
    // 燈泡顏色：平常是暖白微光；魔法時彩色輪閃
    const fast = cl(1 - (bt - 5) / 3) , bv = BULBS.map((b, i) => {
      const idle = .40 + .10 * Math.sin(T * 1.3 + b.ph * TAU) + .2 * fire; const w = [1, .74, .38];
      const sp = mix(1.1, 2.6, fast), ch = Math.max(0, Math.sin((T * sp + b.g / 3 + (i % 2) * .5 * fast) * TAU)), tk = Math.pow(Math.max(0, Math.sin(T * 5 + b.ph * 40)), 6), m = .3 + 1.9 * Math.pow(ch, 1.5) + tk * .7, c = PAL[(i + Math.floor(T * .8)) % 6];
      return [0, 1, 2].map(k => mix(w[k] * idle, c[k] * m, magic)); });
    const grp = [0, 1, 2].map(gi => { const o = [0, 0, 0]; let n = 0; bv.forEach((c, i) => { if (BULBS[i].g === gi) { n++; for (let k = 0; k < 3; k++) o[k] += c[k]; } }); return o.map(v => v / n * mix(.5, 1.5, magic)); });
    nq = 0; const Q = R.quality, fc = [mix(1, .25, magic), mix(.45, 1, magic), mix(.12, .45, magic)];
    // 餘燼畫在貓的後面，其他光效畫在前面
    for (const e of embers) { const b = (.35 + .35 * Math.sin(T * 2.1 + e.ph) * Math.sin(T * 1.3 + e.ph * 2) + .3 * fire); spr(0, e.x, e.y, e.s * 1.5, e.s * .8, 0, b * mix(1, .3, magic), b * mix(.32, .9, magic), b * mix(.05, .4, magic), 0); }
    const back = nq;
    spr(0, 540, 1560, mix(430, 800, cl(fire)), mix(380, 760, cl(fire)), 0, ...fc.map(v => v * fl * mix(.2, .42, cl(fire)) * (1 + flash * 1.5)), 0);
    BULBS.forEach((b, i) => { const c = bv[i], z = b.r * mix(30, 52, magic), l = Math.max(...c); spr(0, b.x, b.y, z, z, 0, c[0], c[1], c[2], 0); spr(6, b.x, b.y, 9 * b.r, 9 * b.r, 0, ...c.map(v => v * .55 + l * mix(.3, .1, magic)), 0); if (l > .95) { const q = (l - .8) * 44 * b.r; spr(1, b.x, b.y, q, q, .3 + b.ph, c[0] * .8, c[1] * .8, c[2] * .8, 0); } });
    const cf = (x, y, s, ph) => { const f = 1 + .08 * Math.sin(T * 11 + ph) + .05 * Math.sin(T * 23 + ph * 3), sw = Math.sin(T * 2.3 + ph) * .07; spr(0, x, y, 74 * s * f, 74 * s * f, 0, .75, .4, .13, 0); spr(3, x + sw * 18, y, 17 * s, 25 * s * f, sw, 1, 1, 1, .25); };
    for (const f of floaters) { const y = f.y + Math.sin(T * .7 + f.ph) * mix(9, 24, magic), x = f.x + Math.sin(T * .43 + f.ph * 2) * 5; spr(2, x, y, 62 * f.s, 62 * f.s, Math.sin(T * .5 + f.ph) * .025, 1, 1, 1, 1); cf(x, y - 74 * f.s, f.s * .95, f.ph); }
    CANDLES.forEach(([x, y], i) => cf(x, y, .95, i * 2.3));
    // 貓頭鷹與魔法帽
    const ow = owl.step(dt, st, bt), ht = hat.step(dt, st);
    if (magic > .02 && !ow.closed) for (const [x, y] of ow.eyes) spr(0, x, y, 40, 40, 0, magic * .8, magic * .46, .03, 0);
    if (ow.flap && Math.random() < dt * 40 * Q) add({ k: Math.random() < .3 ? 1 : 6, x: ow.x + rr(-125, 125), y: rr(660, 790), vx: rr(-50, 50), vy: rr(-30, 70), g: 60, dr: 1, life: rr(.5, 1.3), t: 0, s: rr(2, 7), c: st.magic ? [1, .85, .45] : [.8, .75, .65], ph: rr(0, 9) });
    if (ht.on && Math.random() < dt * 26 * Q) add({ k: Math.random() < .5 ? 1 : 6, x: 262 + rr(-70, 75), y: rr(585, 720), vx: rr(-40, 40), vy: rr(-110, -20), g: 30, dr: .8, life: rr(.6, 1.5), t: 0, s: rr(3, 11), c: Math.random() < .5 ? [.75, .5, 1] : [1, .85, .45], ph: rr(0, 9) });
    // 火星
    emit += dt * mix(5, 46, cl(fire)) * Q * (1 + st.motion * 2); while (emit > 1) { emit--; add({ k: 6, x: 540 + rr(-150, 150) * mix(.6, 1, fire), y: rr(1500, 1640), vx: rr(-30, 30), vy: rr(-330, -120) * mix(.6, 1.25, fire), g: -40, dr: .35, wob: rr(20, 90), life: rr(.9, 2.6) * mix(.6, 1.2, fire), t: 0, s: rr(1.8, 4.6), c: magic > .5 ? (Math.random() < .5 ? [.4, 1, .55] : [1, .9, .5]) : [1, rr(.4, .7), .14], ph: rr(0, 9) }); }
    if (st.magic) {
      if (bt < 2.4) { const u = bt / 2.1; for (const s of [-1, 1]) for (let i = 0; i < 5 * Math.ceil(dt * 60); i++) { const q = cl(u - i * .006), y = mix(1560, WREATH.y, q * q * (3 - 2 * q)), th = q * 17 + (s > 0 ? 0 : Math.PI), a = mix(60, 330, Math.sin(q * Math.PI)) + WREATH.r * q * q; const x = 540 + Math.cos(th) * a, yy = y + Math.sin(th) * 50 * q; if (!i) { spr(0, x, yy, 120, 120, 0, 1, .9, .55, 0); spr(1, x, yy, 80, 80, T * 2, 1, 1, .8, 0); } add({ k: i % 3 ? 6 : 1, x: x + rr(-8, 8), y: yy + rr(-8, 8), vx: rr(-60, 60), vy: rr(-40, 80), g: 70, dr: 1, life: rr(.7, 1.9), t: 0, s: i % 3 ? rr(2.5, 6) : rr(9, 20), c: s > 0 ? [1, .84, .4] : [.5, 1, .72], ph: rr(0, 9) }); } }
      else { const n = dt * 60 * Q; if (Math.random() < n) { const th = T * 2.6 + (Math.random() < .5 ? 0 : Math.PI) + rr(-.1, .1), r = WREATH.r + rr(-60, 75); add({ k: Math.random() < .35 ? 1 : 6, x: WREATH.x + Math.cos(th) * r, y: WREATH.y + Math.sin(th) * r, vx: -Math.sin(th) * 120, vy: Math.cos(th) * 120, g: 30, dr: .8, life: rr(.6, 1.6), t: 0, s: rr(4, 13), c: Math.random() < .5 ? [1, .85, .45] : PAL[Math.random() * 6 | 0], ph: rr(0, 9) }); } }
      if (Math.random() < dt * 24 * Q) add({ k: 5, snow: 1, x: rr(0, W), y: -20, vx: rr(-20, 20), vy: rr(55, 130), g: 0, dr: 0, wob: rr(10, 30), life: 17, t: 0, s: rr(4, 11), c: [.8, .9, 1], ph: rr(0, 9), r: rr(-1, 1) });
      letterT -= dt; if (letterT < 0 && letters.length < 12) { letterT = bt < 9 ? rr(.28, .6) : rr(1.6, 3); letters.push({ x: 540 + rr(-60, 60), y: 1500, a: rr(-2.35, -.8), v: rr(520, 820), w: rr(-1.4, 1.4), t: 0, rot: rr(-.6, .6), vr: rr(-2.5, 2.5), fl: rr(3, 6), big: rr(.75, 1.35) }); }
    }
    for (const p of parts) { p.t += dt; const e = Math.exp(-p.dr * dt); p.vx *= e; p.vy = p.vy * e + p.g * dt; p.x += (p.vx + (p.wob ? Math.sin(p.t * 2.6 + p.ph) * p.wob : 0)) * dt; p.y += p.vy * dt; const u = p.t / p.life, f = p.snow ? cl(p.t) * magic * .8 : Math.pow(1 - cl(u), .8) * (p.k === 1 ? .55 + .45 * Math.sin(T * 14 + p.ph) : 1); spr(p.k, p.x, p.y, p.s, p.s, p.r ? p.r * T : 0, p.c[0] * f, p.c[1] * f, p.c[2] * f, 0); if (p.k === 6 && p.s > 3) spr(0, p.x, p.y, p.s * 4.5, p.s * 4.5, 0, p.c[0] * f * .35, p.c[1] * f * .35, p.c[2] * f * .35, 0); }
    parts = parts.filter(p => p.t < p.life && p.y < H + 30 && p.y > -60);
    // 數字
    if (digits.length) { const b = digits.drop ? 0 : cl((bt - 2.4) / 1.2); if (b) spr(0, WREATH.x, WREATH.y, 270, 210, 0, .30 * b, .20 * b, .05 * b, 0); }
    for (const d of digits) { if (digits.drop) { d.life -= dt; d.vy += 300 * dt; d.x += d.vx * dt; d.y += d.vy * dt; } else if (bt < d.d - 1.4) continue; else { const k = bt < d.d ? 7 : 16, dm = bt < d.d ? 3 : 8; d.vx += ((d.tx - d.x) * k * 2 - d.vx * dm) * dt; d.vy += ((d.ty - d.y) * k * 2 - d.vy * dm) * dt; d.x += d.vx * dt; d.y += d.vy * dt; } const f = (digits.drop ? cl(d.life) : 1) * (.72 + .28 * Math.sin(T * 5 + d.ph)); spr(6, d.x, d.y, 4.6, 4.6, 0, f, f * .8, f * .36, 0); spr(0, d.x, d.y, 13, 13, 0, f * .4, f * .26, f * .06, 0); if (Math.sin(T * 1.7 + d.ph * 9) > .985) spr(1, d.x, d.y, 24, 24, 0, f, f, f * .7, 0); }
    if (digits.drop && digits.every(d => d.life <= 0)) digits = [];
    // 信件
    for (const l of letters) { l.t += dt; l.a += (Math.sin(l.t * 1.9 + l.w) * .9 + l.w * .2) * dt; l.x += Math.cos(l.a) * l.v * dt * .75; l.y += Math.sin(l.a) * l.v * dt; l.rot += l.vr * dt; const ox = l.x - WREATH.x, near = cl(1 - Math.hypot(ox, (l.y - WREATH.y) * .8) / 400); l.x += (ox < 0 ? -1 : 1) * near * 1500 * dt; /* 避開花圈中的數字 */ const z = mix(18, 78, cl(l.t / 1.3)) * l.big, fp = Math.cos(l.t * l.fl), lt = .62 + .38 * Math.abs(fp); spr(0, l.x, l.y, z * 2, z * 2, 0, .22, .17, .06, 0); spr(fp > 0 ? 4 : 7, l.x, l.y, z, z * Math.max(.06, Math.abs(fp)), l.rot, lt, lt * .97, lt * .88, 1); if (Math.random() < dt * 22 * Q) add({ k: 6, x: l.x, y: l.y, vx: rr(-30, 30), vy: rr(0, 60), g: 60, dr: 1, life: rr(.4, 1.1), t: 0, s: rr(2, 5), c: [1, .8, .35] }); }
    letters = letters.filter(l => l.t < 7 && l.y > -150 && l.x > -160 && l.x < W + 160);

    gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.BLEND); const lights = (P, I) => { gl.uniform1f(P.uMagic, magic); gl.uniform1f(P.uCandle, .82 + .03 * Math.sin(T * 7)); gl.uniform1f(P.uFlash, flash); gl.uniform2f(P.uLR, lrx * I, lry * I); gl.uniform3f(P.uB0, ...grp[0]); gl.uniform3f(P.uB1, ...grp[1]); gl.uniform3f(P.uB2, ...grp[2]); };
    gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); for (let i = 0; i < 3; i++) i ? gl.disableVertexAttribArray(i) : gl.enableVertexAttribArray(0); gl.vertexAttribPointer(gl.getAttribLocation(P.p, 'q'), 2, gl.FLOAT, false, 0, 0);
    ['uBase', 'uFireT', 'uBulbT', 'uW', 'uMask', 'uFl'].forEach((k, i) => gl.uniform1i(P[k], i)); const I = mix(.13, 1.35, cl(fire, 0, 1.1)) * fl; gl.uniform1f(P.uT, tw); gl.uniform1f(P.uFire, cl(fire)); lights(P, I); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, V.subarray(0, nq * 32));
    const sprites = (from, to) => { gl.useProgram(S.p); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); for (const [k, n, o] of [['a', 2, 0], ['u', 2, 8], ['c', 4, 16]]) { const l = gl.getAttribLocation(S.p, k); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); } gl.uniform1i(S.t, 6); gl.drawElements(gl.TRIANGLES, (to - from) * 6, gl.UNSIGNED_SHORT, from * 12); };
    const figure = P => { gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, cb); const q = gl.getAttribLocation(P.p, 'q'); for (let i = 0; i < 3; i++) if (i !== q) gl.disableVertexAttribArray(i); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.FLOAT, false, 0, 0); lights(P, I); };
    const bind = (u, t) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t); };
    const ct = cat && cat.step(dt, st); bind(7, charT); sprites(0, back);
    if (ct) { figure(K); bind(7, ct.a); bind(6, ct.b); gl.uniform1i(K.uA, 7); gl.uniform1i(K.uA2, 6); gl.uniform1f(K.uK, ct.k); gl.uniform2f(K.uZ, ct.za, ct.zb); gl.uniform4f(K.uR, CAT[0] - CAT[2] * .55 * (CATZ - 1), CAT[1] - CAT[3] * .9 * (CATZ - 1), CAT[2] * CATZ, CAT[3] * CATZ); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); bind(7, charT); bind(6, sprT); }
    figure(C); gl.uniform1i(C.uAt, 7); gl.uniform1i(C.uW, 3);
    for (const [k, i, j, f] of [ow.cell, ht.cell]) { const c = CHARS[k]; gl.uniform4f(C.uR, c.xs ? c.xs[i] : c.x, c.y, c.w, c.h); gl.uniform2f(C.uA, c.ax + i * c.w, c.ay); gl.uniform2f(C.uA2, c.ax + j * c.w, c.ay); gl.uniform1f(C.uK, f); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    sprites(back, nq);
  };
  return R;
}
