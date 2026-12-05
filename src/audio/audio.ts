import type { Settings } from '../storage/settings';
import LOUDNESS from '../config/loudness.json';

/**
 * מנוע שמע עם ארבעה ערוצים: דיבור, קשר, סביבה ואפקטים.
 * – מופעל רק אחרי פעולת משתמש (unlock).
 * – בזמן דיבור עוצמת הסביבה יורדת אוטומטית וחוזרת בהדרגה.
 * – כשל בטעינת קובץ אינו עוצר את המשחק; התמליל תמיד מוצג.
 */
export type Channel = 'speech' | 'radio' | 'ambience' | 'sfx';
export type AudioStatus = 'idle' | 'running' | 'blocked' | 'unsupported';

type Listener = () => void;

/** עוצמת הרקע בזמן דיבור/קשר: ירידה מורגשת (כ־10 דציבל) בלי „לכבות” את הזירה */
const DUCK = 0.3;
/** כיול קבוע לערוץ הסביבה (אחרי איזון כל קובץ לעוצמת יעד) */
const AMB_TRIM = 0.8;
/** עוצמת יעד לכל קובץ רקע/אפקט (LUFS). הקולות מוקלטים סביב ‎-18 */
const TARGET_LUFS = -16;
/** טבלת העוצמות נוצרת ע״י scripts/audio/measure-loudness.sh */
export function trimFor(name: string): number {
  const i = (LOUDNESS as Record<string, number>)[name];
  if (typeof i !== 'number') return 1;
  return Math.min(2.5, Math.pow(10, (TARGET_LUFS - i) / 20));
}
/** מיקום דובר בזירה (באחוזים) → כיוון ומרחק: שמאל/ימין, ורחוק = מעט שקט יותר */
export function spatialFor(pos: { x: number; y: number } | undefined): { pan: number; gain: number } {
  if (!pos) return { pan: 0, gain: 1 };
  const pan = Math.max(-0.6, Math.min(0.6, ((pos.x - 50) / 50) * 0.6));
  const gain = 0.78 + 0.22 * Math.max(0, Math.min(1, pos.y / 100));
  return { pan: Math.round(pan * 100) / 100, gain: Math.round(gain * 100) / 100 };
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buses: Partial<Record<Channel, GainNode>> = {};
  private duckGain: GainNode | null = null;
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
  private wantedAmbience: string[] = [];
  private settings: Settings | null = null;
  private speaking = 0;
  /** מד עוצמה לערוץ הדיבור (הנפשת „מי מדבר עכשיו”) וציר הזמן של הדוברים בזירה */
  private analyser: AnalyserNode | null = null;
  private levelBuf: Float32Array | null = null;
  private timeline: { who: string; start: number; end: number }[] = [];
  private listeners = new Set<Listener>();
  /** מיקומי הדמויות בזירה הנוכחית (לקול מכיוון הדמות) */
  private stage = new Map<string, { x: number; y: number }>();
  private loopIdx = 0;
  status: AudioStatus = 'idle';
  failed = new Set<string>();
  hebrewVoice: SpeechSynthesisVoice | null = null;

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((l) => l());
  }

  url(name: string) {
    return `${import.meta.env.BASE_URL}audio/${name}.mp3`;
  }

  /** קריאה מתוך handler של לחיצה/מקש בלבד */
  unlock() {
    if (this.status === 'unsupported') return;
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) {
          this.status = 'unsupported';
          this.emit();
          return;
        }
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        // מגביל בסוף השרשרת: מונע עיוות כשכמה צלילים חזקים חופפים (שיא מתחת ל־‎-1 דציבל)
        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -3;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.25;
        this.master.connect(limiter).connect(this.ctx.destination);
        this.duckGain = this.ctx.createGain();
        this.duckGain.connect(this.master);
        for (const ch of ['speech', 'radio', 'sfx'] as Channel[]) {
          const g = this.ctx.createGain();
          g.connect(this.master);
          this.buses[ch] = g;
        }
        // הדיבור עובר גם דרך מד עוצמה (לא משנה את הצליל)
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 512;
        this.analyser.smoothingTimeConstant = 0.5;
        this.buses.speech!.connect(this.analyser);
        this.levelBuf = new Float32Array(this.analyser.fftSize);
        const amb = this.ctx.createGain();
        amb.connect(this.duckGain);
        this.buses.ambience = amb;
        // iOS: צליל שקט קצר "פותח" את ערוץ השמע
        const b = this.ctx.createBuffer(1, 1, 22050);
        const s = this.ctx.createBufferSource();
        s.buffer = b;
        s.connect(this.ctx.destination);
        s.start(0);
        this.applySettings(this.settings);
        this.initVoices();
      }
      const p = this.ctx.resume();
      p.then(() => {
        this.status = this.ctx?.state === 'running' ? 'running' : 'blocked';
        this.emit();
        if (this.status === 'running') this.setAmbience(this.wantedAmbience);
      }).catch(() => {
        this.status = 'blocked';
        this.emit();
      });
      if (this.ctx.state !== 'running') {
        this.status = 'blocked';
        this.emit();
      }
    } catch {
      this.status = 'unsupported';
      this.emit();
    }
  }

  private initVoices() {
    try {
      const pick = () => {
        const vs = window.speechSynthesis?.getVoices() ?? [];
        this.hebrewVoice = vs.find((v) => /^(he|iw)(-|_|$)/i.test(v.lang)) ?? null;
        this.emit();
      };
      pick();
      window.speechSynthesis?.addEventListener?.('voiceschanged', pick);
    } catch {
      this.hebrewVoice = null;
    }
  }

  applySettings(s: Settings | null) {
    this.settings = s;
    if (!s || !this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const silent = s.muted || s.textOnly;
    this.master.gain.setTargetAtTime(silent ? 0 : s.master, now, 0.05);
    this.buses.speech?.gain.setTargetAtTime(s.speech, now, 0.05);
    this.buses.radio?.gain.setTargetAtTime(s.radio, now, 0.05);
    this.buses.ambience?.gain.setTargetAtTime(s.ambience * AMB_TRIM, now, 0.05);
    this.buses.sfx?.gain.setTargetAtTime(s.sfx, now, 0.05);
    if (silent) window.speechSynthesis?.cancel();
  }

  private load(name: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return Promise.resolve(null);
    let p = this.buffers.get(name);
    if (!p) {
      const ctx = this.ctx;
      p = fetch(this.url(name))
        .then((r) => {
          if (!r.ok) throw new Error(String(r.status));
          return r.arrayBuffer();
        })
        .then(
          (ab) =>
            new Promise<AudioBuffer>((resolve, reject) => {
              // תאימות ל-Safari ישן: decodeAudioData עם callbacks
              const ret = ctx.decodeAudioData(ab, resolve, reject);
              if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
            }),
        )
        .catch(() => {
          this.failed.add(name);
          this.buffers.delete(name);
          this.emit();
          return null;
        });
      this.buffers.set(name, p);
    }
    return p;
  }

  /** מיקומי הדוברים בזירה (מזהה דמות → x,y באחוזים). דמות שאינה ברשימה נשמעת מהמרכז */
  setStage(pos: Record<string, { x: number; y: number }>) {
    this.stage = new Map(Object.entries(pos));
  }

  /** חיבור מקור לערוץ דרך כיוון (אם הדפדפן תומך) */
  private route(src: AudioNode, bus: AudioNode, pan: number, gain: number) {
    if (!this.ctx) return;
    let node: AudioNode = src;
    if (gain !== 1) {
      const g = this.ctx.createGain();
      g.gain.value = gain;
      node = node.connect(g);
    }
    if (pan && typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(bus);
  }

  /** טעינה מוקדמת של צלילי תרחיש (בפתיחתו בלבד) */
  preload(names: string[]) {
    names.forEach((n) => void this.load(n));
  }

  /** לכל היותר שתי שכבות סביבה בכל רגע */
  setAmbience(names: string[]) {
    this.wantedAmbience = names.slice(0, 2);
    if (!this.ctx || this.status !== 'running') return;
    const ctx = this.ctx;
    for (const [n, l] of this.loops) {
      if (!this.wantedAmbience.includes(n)) {
        l.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
        const src = l.src;
        setTimeout(() => {
          try {
            src.stop();
          } catch {
            /* כבר נעצר */
          }
        }, 1500);
        this.loops.delete(n);
      }
    }
    for (const n of this.wantedAmbience) {
      if (this.loops.has(n)) continue;
      const placeholder = { src: ctx.createBufferSource(), gain: ctx.createGain() };
      this.loops.set(n, placeholder);
      void this.load(n).then((buf) => {
        if (!buf || this.loops.get(n) !== placeholder || !this.buses.ambience) {
          if (this.loops.get(n) === placeholder) this.loops.delete(n);
          return;
        }
        const { src, gain } = placeholder;
        src.buffer = buf;
        src.loop = true;
        // מדלגים על ריפוד המקודד של MP3 כדי שהלולאה תהיה רציפה
        src.loopStart = Math.min(0.06, buf.duration / 4);
        src.loopEnd = Math.max(src.loopStart + 0.1, buf.duration - 0.06);
        gain.gain.value = 0;
        // שתי שכבות רקע נפרסות לצדדים, עם „נדידה” איטית – תחושת מרחב במקום צליל שטוח באמצע
        const side = this.loopIdx++ % 2 ? 1 : -1;
        let out: AudioNode = src.connect(gain);
        if (typeof ctx.createStereoPanner === 'function') {
          const p = ctx.createStereoPanner();
          p.pan.value = 0.25 * side;
          const lfo = ctx.createOscillator();
          const depth = ctx.createGain();
          lfo.frequency.value = 0.03 + Math.random() * 0.03;
          depth.gain.value = 0.15;
          lfo.connect(depth).connect(p.pan);
          lfo.start();
          src.addEventListener('ended', () => {
            try {
              lfo.stop();
            } catch {
              /* כבר נעצר */
            }
          });
          out = out.connect(p);
        }
        out.connect(this.buses.ambience);
        src.start(0, src.loopStart);
        gain.gain.setTargetAtTime(trimFor(n), ctx.currentTime, 0.6);
      });
    }
  }

  stopAll() {
    this.cutLines();
    this.setAmbience([]);
    window.speechSynthesis?.cancel();
    this.speaking = 0;
    this.unduck();
  }

  async play(name: string, channel: Channel = 'sfx'): Promise<void> {
    if (!(await this.ready()) || !this.ctx) return;
    const ctx = this.ctx;
    return this.load(name).then(
      (buf) =>
        new Promise<void>((resolve) => {
          const bus = this.buses[channel];
          if (!buf || !bus) return resolve();
          const src = ctx.createBufferSource();
          src.buffer = buf;
          // אפקטים חוזרים (לחיצה, דפיקה): גיוון קטן בגובה ובעוצמה כדי שלא יישמעו מכניים
          const vary = channel === 'sfx' && name !== 'sample';
          if (vary) src.playbackRate.value = 0.96 + Math.random() * 0.08;
          this.route(src, bus, 0, trimFor(name) * (vary ? 0.88 + Math.random() * 0.12 : 1));
          src.onended = () => resolve();
          src.start();
        }),
    );
  }

  private duck() {
    if (!this.ctx || !this.duckGain) return;
    this.duckGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.duckGain.gain.setTargetAtTime(DUCK, this.ctx.currentTime, 0.06);
  }
  private unduck() {
    if (!this.ctx || !this.duckGain) return;
    this.duckGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.5);
  }

  private lineToken = 0;

  /** אם השמע עדיין „מתעורר” (לחיצה ראשונה) – מחכים לו רגע במקום לדלג על השידור */
  private async ready(): Promise<boolean> {
    if (this.status === 'running') return true;
    if (!this.ctx || this.status === 'unsupported') return false;
    try {
      await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 1500))]);
    } catch {
      /* נשאר חסום */
    }
    if (this.ctx.state === 'running' && (this.status as AudioStatus) !== 'running') {
      this.status = 'running';
      this.emit();
      this.setAmbience(this.wantedAmbience);
    }
    return this.status === 'running';
  }
  private active = new Set<AudioBufferSourceNode>();
  private hiss: AudioBuffer | null = null;

  /** רחש רקע עדין של מכשיר קשר (נוצר פעם אחת בזיכרון, בלי קובץ) */
  private hissBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (!this.hiss) {
      const n = Math.round(this.ctx.sampleRate * 1.5);
      const b = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = b.getChannelData(0);
      let y = 0;
      for (let i = 0; i < n; i++) {
        y += 0.35 * (Math.random() * 2 - 1 - y);
        d[i] = y;
      }
      this.hiss = b;
    }
    return this.hiss;
  }

  /** קטיעת השידור/הדיבור הנוכחי (פעולה חדשה של השחקן) */
  cutLines() {
    this.lineToken++;
    this.timeline = [];
    for (const src of this.active) {
      try {
        src.stop();
      } catch {
        /* כבר נעצר */
      }
    }
    this.active.clear();
  }

  /** שחרור קטעי קול של תרחיש מהזיכרון (בטלפונים הזיכרון מוגבל) */
  releaseVoice() {
    for (const k of [...this.buffers.keys()]) if (k.startsWith('voice/') || k.startsWith('radio/')) this.buffers.delete(k);
  }

  /**
   * השמעת שורות בקולות מוקלטים, אחת אחרי השנייה. שורות קשר (radio) עטופות בצפצוף פתיחה וסגירה.
   * פעולה חדשה של השחקן מפסיקה את הרצף הקודם בין קטעים.
   */
  async playLines(items: { file: string; radio: boolean; who?: string }[]) {
    const s = this.settings;
    if (!s || s.muted || s.textOnly || !items.length) return;
    this.cutLines();
    const token = this.lineToken;
    if (!(await this.ready()) || !this.ctx || token !== this.lineToken) return;
    const ctx = this.ctx;
    this.speaking++;
    this.duck();
    try {
      // טעינה מקבילה של כל הקטעים, ואז תזמון רציף על ציר הזמן של השמע – בלי פערים בין קטעים
      const names = items.map((it) => it.file.replace(/^audio\//, '').replace(/\.mp3$/, ''));
      const [chirp, end, ...bufs] = await Promise.all([this.load('radio-chirp'), this.load('radio-end'), ...names.map((n) => this.load(n))]);
      if (token !== this.lineToken) return;
      let t = ctx.currentTime + 0.05;
      let last: AudioBufferSourceNode | null = null;
      this.timeline = [];
      const at = (buf: AudioBuffer | null, ch: Channel, when: number, gain = 1, who?: string) => {
        const bus = this.buses[ch];
        if (!buf || !bus) return when;
        if (who && ch === 'speech') this.timeline.push({ who, start: when, end: when + buf.duration });
        const src = ctx.createBufferSource();
        src.buffer = buf;
        // דיבור בזירה נשמע מכיוון הדמות; קשר, השוטר עצמו והמצלמה – מהמרכז
        const sp = ch === 'speech' && who ? spatialFor(this.stage.get(who)) : { pan: 0, gain: 1 };
        this.route(src, bus, sp.pan, gain * sp.gain);
        src.start(when);
        this.active.add(src);
        src.onended = () => this.active.delete(src);
        last = src;
        return when + buf.duration;
      };
      let txStart = t;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const startRadio = it.radio && (i === 0 || !items[i - 1].radio || items[i - 1].who !== it.who);
        const endRadio = it.radio && (i === items.length - 1 || !items[i + 1].radio || items[i + 1].who !== it.who);
        if (startRadio) {
          txStart = t;
          t = at(chirp, 'radio', t) + 0.04;
        }
        t = at(bufs[i], it.radio ? 'radio' : 'speech', t, 1, it.who);
        if (endRadio) {
          // רחש קשר עדין מתחת לשידור כולו, ואז צליל סגירה
          const hiss = this.hissBuffer();
          const bus = this.buses.radio;
          if (hiss && bus) {
            const src = ctx.createBufferSource();
            src.buffer = hiss;
            src.loop = true;
            const g = ctx.createGain();
            g.gain.value = 0.035;
            src.connect(g).connect(bus);
            src.start(txStart);
            src.stop(t + 0.05);
            this.active.add(src);
            src.onended = () => this.active.delete(src);
          }
          t = at(end, 'radio', t + 0.02);
          // החלפת דובר בקשר: הפסקה קצרה כמו בשטח
          t += 0.35;
        } else t += it.radio ? 0.06 : 0.25;
      }
      const tail = last as AudioBufferSourceNode | null;
      if (tail) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          tail.addEventListener('ended', done);
          // גיבוי אם האירוע לא מגיע (רקע/השהיה)
          setTimeout(done, Math.max(0, (t - ctx.currentTime) * 1000) + 1500);
        });
      }
    } finally {
      this.speaking = Math.max(0, this.speaking - 1);
      if (this.speaking === 0) this.unduck();
    }
  }

  /** מי מדבר עכשיו בזירה (לפי ציר הזמן של ההשמעה), או null */
  currentSpeaker(): string | null {
    if (!this.ctx) return null;
    const now = this.ctx.currentTime;
    return this.timeline.find((x) => now >= x.start && now < x.end)?.who ?? null;
  }

  /** עוצמת הדיבור הרגעית, 0–1 */
  level(): number {
    if (!this.analyser || !this.levelBuf) return 0;
    this.analyser.getFloatTimeDomainData(this.levelBuf);
    let sum = 0;
    for (let i = 0; i < this.levelBuf.length; i++) sum += this.levelBuf[i] * this.levelBuf[i];
    return Math.min(1, Math.sqrt(sum / this.levelBuf.length) * 5);
  }

  /** שידור רקע (ניידות אחרות): רק אם אין דיבור או שידור באוויר, ושקט יותר משידור אליך */
  async background(items: { file: string; radio: boolean; who?: string }[]) {
    if (this.speaking > 0 || this.active.size > 0) return;
    const bus = this.buses.radio;
    if (!this.ctx || !bus) return;
    const prev = bus.gain.value;
    bus.gain.setTargetAtTime(prev * 0.55, this.ctx.currentTime, 0.02);
    try {
      await this.playLines(items);
    } finally {
      if (this.ctx && this.settings) bus.gain.setTargetAtTime(this.settings.radio, this.ctx.currentTime, 0.1);
    }
  }

  /** צליל קשר קצר ואז הקראה (הקלטה מקומית אם יש, אחרת הקראת דפדפן אם הופעלה) */
  async radioMessage(text: string, voiceFile?: string) {
    await this.play('radio-chirp', 'radio');
    await this.say(text, voiceFile, 'radio');
    void this.play('radio-end', 'radio');
  }

  async say(text: string, voiceFile?: string, channel: Channel = 'speech') {
    const s = this.settings;
    if (!s || s.muted || s.textOnly || !(await this.ready())) return;
    this.speaking++;
    this.duck();
    try {
      if (voiceFile) {
        const name = voiceFile.replace(/^audio\//, '').replace(/\.mp3$/, '');
        await this.play(name, channel);
      } else if (s.tts && this.hebrewVoice && 'speechSynthesis' in window) {
        await new Promise<void>((resolve) => {
          const u = new SpeechSynthesisUtterance(text);
          u.lang = this.hebrewVoice!.lang;
          u.voice = this.hebrewVoice;
          u.rate = 1.05;
          u.volume = Math.min(1, s.master * (channel === 'radio' ? s.radio : s.speech));
          u.onend = () => resolve();
          u.onerror = () => resolve();
          window.speechSynthesis.speak(u);
          setTimeout(resolve, 20000);
        });
      }
    } finally {
      this.speaking = Math.max(0, this.speaking - 1);
      if (this.speaking === 0) this.unduck();
    }
  }

  /** מעבר לרקע: השהיית שמע. חזרה: המשך */
  suspend() {
    window.speechSynthesis?.cancel();
    void this.ctx?.suspend().catch(() => undefined);
  }
  resume() {
    if (!this.ctx) return;
    this.ctx
      .resume()
      .then(() => {
        this.status = this.ctx?.state === 'running' ? 'running' : 'blocked';
        this.emit();
      })
      .catch(() => {
        this.status = 'blocked';
        this.emit();
      });
  }
}

export const audio = new AudioEngine();
// לבדיקות בפיתוח בלבד
if (import.meta.env.DEV) (window as unknown as { __audio: AudioEngine }).__audio = audio;
