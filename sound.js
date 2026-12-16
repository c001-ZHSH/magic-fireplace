// 音效：爐火（平常、旺盛兩層）、火變大的「呼」一聲、魔法音樂。音檔由 dev/sound/make.py 合成。
const PAD = .25, LOOP = { calm: 19, roar: 13 }, FILES = ['calm', 'roar', 'whoosh', 'magic']; // LOOP：循環一圈的秒數，要和 make.py 相同
export class Sound {
  constructor(version, volume) {
    this.volume = volume; this.near = this.magic = false; this.bursts = 0; this.played = {}; this.buf = {};
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    try { this.ac = new A({ latencyHint: 'playback' }); } catch { return; }
    const ac = this.ac, gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.out = gain(0, ac.destination); this.fire = gain(1, this.out); this.calm = gain(0, this.fire); this.roar = gain(0, this.fire);
    // 瀏覽器規定要先碰一下螢幕才能出聲；從主畫面圖示開啟時通常不用
    this.wake = () => { if (!document.hidden && ac.state !== 'running') ac.resume().catch(() => { }); };
    for (const e of ['pointerup', 'click', 'touchend', 'keydown']) addEventListener(e, this.wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => document.hidden ? ac.suspend().catch(() => { }) : this.wake());
    this.wake(); this.setVolume(volume);
    this.loaded = Promise.all(FILES.map(async n => { // 少一個檔案也不影響其他聲音和畫面
      try { const r = await fetch(`assets/snd-${n}.m4a?v=${version}`); if (!r.ok) throw 0; this.buf[n] = await ac.decodeAudioData(await r.arrayBuffer()); } catch { return; }
      if (LOOP[n]) { const s = this.source(n, this[n]); s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + LOOP[n]; s.start(0, PAD + Math.random() * 5); this.mix(1.5); }
    }));
  }
  source(n, to) { const s = this.ac.createBufferSource(); s.buffer = this.buf[n]; s.connect(to); return s; }
  ramp(g, v, sec) { const t = this.ac.currentTime; g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v, t, sec / 3); }
  setVolume(v) { this.volume = v; if (this.ac) this.ramp(this.out, (v / 100) ** 2 * .75, .15); }
  mix(sec) { this.ramp(this.calm, this.near ? .4 : 1, sec); this.ramp(this.roar, this.near ? .7 : 0, sec); this.ramp(this.fire, this.magic ? .5 : 1, sec); }
  once(n, v) {
    this.played[n] = (this.played[n] || 0) + 1; if (!this.buf[n] || this.ac.state !== 'running') return null; // 還不能出聲時略過，免得之後一次爆出來
    const g = this.ac.createGain(); g.gain.value = v; g.connect(this.out); const s = this.source(n, g); s.onended = () => g.disconnect(); s.start(); return { s, g };
  }
  /** 每格呼叫；只有狀態改變時才做事 */
  update(p) {
    if (!this.ac) return;
    if (p.near !== this.near) { this.near = p.near; if (p.near) this.once('whoosh', .8); this.mix(p.near ? 1.2 : 4); }
    if (p.bursts !== this.bursts) { this.bursts = p.bursts; this.stop(.3); this.song = this.once('magic', .9); }
    if (p.magic !== this.magic) { this.magic = p.magic; this.mix(1.5); if (!p.magic) this.stop(1.8); }
  }
  stop(sec) { if (!this.song) return; const { s, g } = this.song; this.song = null; this.ramp(g, 0, sec); try { s.stop(this.ac.currentTime + sec * 2); } catch { } }
  get state() { return !this.ac ? '這個瀏覽器不支援' : this.volume <= 0 ? '已關閉' : this.ac.state === 'running' ? '播放中' : '請點一下螢幕，聲音才會開始'; }
}
