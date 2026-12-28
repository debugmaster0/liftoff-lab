import { store } from '../store.js';

// All sound is synthesized. Speech uses whatever voice the computer has.
export class Sound {
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      const ctx = new Ctx();
      const buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let brown = 0;
      for (let i = 0; i < d.length; i++) {
        brown = (brown + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = brown * 3.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      this.filter = ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 300;
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      src.connect(this.filter).connect(this.gain).connect(ctx.destination);
      src.start();
      this.ctx = ctx;
    } catch {
      this.ctx = null;
    }
  }

  rumble(level, crackle = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.gain.gain.setTargetAtTime(store.sound ? level : 0, t, 0.15);
    this.filter.frequency.setTargetAtTime(140 + crackle * 900, t, 0.3);
  }

  tone(freq, length = 0.12, volume = 0.06, delay = 0) {
    if (!this.ctx || !store.sound) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.01);
    g.gain.setValueAtTime(volume, t + length);
    g.gain.linearRampToValueAtTime(0, t + length + 0.02);
    o.connect(g).connect(this.ctx.destination);
    o.start(t);
    o.stop(t + length + 0.05);
  }

  say(text, urgent = false) {
    if (!store.sound || !store.voice || !window.speechSynthesis) return;
    const speech = window.speechSynthesis;
    if (urgent) speech.cancel();
    else if (speech.pending) return; // never fall behind the mission
    const u = new SpeechSynthesisUtterance(text.replace(/T-/g, 'T minus ').replace(/(\d),(\d)/g, '$1$2'));
    u.rate = 1.12;
    u.pitch = 0.9;
    u.lang = 'en-US';
    speech.speak(u);
  }

  stop() {
    this.rumble(0);
    window.speechSynthesis?.cancel();
  }
}
