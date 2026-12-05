/**
 * „תלת־ממד” לזירה המאוירת (2.5D): מפת עומק לכל רקע (scripts/ai-art/depth-maps.py)
 * ושיידר WebGL שמזיז כל פיקסל לפי העומק שלו – הקרוב זז יותר מהרחוק, כמו מצלמה אמיתית.
 *
 * מקורות התנועה: נשימה איטית של המצלמה (תמיד), עכבר מעל הזירה (מחשב), הטיית הטלפון (נייד),
 * ו„כניסה” רכה לזירה. הדמויות, החפצים והסמנים (DOM) זזים באותה מידה לפי העומק בנקודת
 * העמידה שלהם (משתני CSS ‎--dx/--dy על המצלמה ו־‎--z על כל אלמנט), כך שהכול נשאר צמוד לרקע.
 * בלי WebGL / מפה / עם „פחות תנועה” – נשארים עם התמונה הרגילה.
 */
import { useEffect, useRef, useState } from 'react';

/** מישור המיקוד: עומק שלא זז (בערך אמצע הקרקע) */
export const FOCUS = 0.42;
/** תזוזה מרבית (חלק מרוחב התמונה) ליחידת עומק */
const AMP = 0.042;

type Sampler = (x: number, y: number) => number;

/** קורא את מפת העומק פעם אחת ומחזיר פונקציה: עומק יחסי (‎-FOCUS…1-FOCUS) בנקודה (באחוזים) */
export function useDepthSampler(url: string | undefined): Sampler | null {
  const [s, setS] = useState<Sampler | null>(null);
  useEffect(() => {
    setS(null);
    if (!url) return;
    let alive = true;
    const im = new Image();
    im.onload = () => {
      if (!alive) return;
      try {
        const c = document.createElement('canvas');
        c.width = im.naturalWidth;
        c.height = im.naturalHeight;
        const g = c.getContext('2d', { willReadFrequently: true });
        if (!g) return;
        g.drawImage(im, 0, 0);
        const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
        const at: Sampler = (x, y) => {
          const px = Math.min(width - 1, Math.max(0, Math.round((x / 100) * (width - 1))));
          const py = Math.min(height - 1, Math.max(0, Math.round((y / 100) * (height - 1))));
          return data[(py * width + px) * 4] / 255 - FOCUS;
        };
        setS(() => at);
      } catch {
        /* קנבס חסום – בלי עומק */
      }
    };
    im.src = url;
    return () => {
      alive = false;
    };
  }, [url]);
  return s;
}

const VS = `attribute vec2 p; varying vec2 uv; void main(){ uv = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;
const FS = `precision mediump float; varying vec2 uv; uniform sampler2D img; uniform sampler2D dep; uniform vec2 off; uniform float focus;
void main(){
  // מיפוי הפוך: איזה פיקסל במקור מגיע לנקודה הזו במסך (כמה איטרציות – פחות „מריחה” בשוליים)
  vec2 q = uv;
  for (int i = 0; i < 5; i++) { float d = texture2D(dep, q).r; q = uv - off * (d - focus); }
  gl_FragColor = texture2D(img, clamp(q, .001, .999));
}`;

let tiltAsked = false;
/** iOS: הרשאת חיישן תנועה – רק אחרי מגע של המשתמש */
export function askTilt() {
  if (tiltAsked) return;
  tiltAsked = true;
  const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent;
  if (D?.requestPermission) void D.requestPermission().catch(() => undefined);
}

interface Props {
  img: string;
  depth: string;
  video: React.RefObject<HTMLVideoElement>;
  videoOn: boolean;
  camRef: React.RefObject<HTMLDivElement>;
  onActive: (on: boolean) => void;
}

export function DepthCanvas({ img, depth, video, videoOn, camRef, onActive }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const vOn = useRef(videoOn);
  vOn.current = videoOn;

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const gl = cv.getContext('webgl', { premultipliedAlpha: false, antialias: false });
    if (!gl) return;
    let dead = false;
    let raf = 0;
    const camEl = camRef.current;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uOff = gl.getUniformLocation(prog, 'off');
    gl.uniform1f(gl.getUniformLocation(prog, 'focus'), FOCUS);
    gl.uniform1i(gl.getUniformLocation(prog, 'img'), 0);
    gl.uniform1i(gl.getUniformLocation(prog, 'dep'), 1);

    const tex = (unit: number) => {
      const t = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    const tImg = tex(0);
    const tDep = tex(1);
    const load = (src: string) =>
      new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = src;
      });

    // מקורות תנועה
    const target = { x: 0, y: 0 };
    const cur = { x: 0, y: 0 };
    let tilt: { b0: number; g0: number } | null = null;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const r = cv.getBoundingClientRect();
      target.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
      target.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    };
    const onLeave = () => {
      target.x = 0;
      target.y = 0;
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      if (!tilt) tilt = { b0: e.beta, g0: e.gamma };
      // בסיס מתעדכן לאט – כך שאחיזה חדשה של הטלפון חוזרת למרכז
      tilt.b0 += (e.beta - tilt.b0) * 0.004;
      tilt.g0 += (e.gamma - tilt.g0) * 0.004;
      const landscape = Math.abs((screen.orientation?.angle ?? 0) % 180) === 90;
      const dx = landscape ? e.beta - tilt.b0 : e.gamma - tilt.g0;
      const dy = landscape ? e.gamma - tilt.g0 : e.beta - tilt.b0;
      target.x = Math.max(-1, Math.min(1, dx / 18));
      target.y = Math.max(-1, Math.min(1, dy / 22));
    };
    const scene = cv.closest('.scene') ?? cv;
    scene.addEventListener('pointermove', onMove as EventListener);
    scene.addEventListener('pointerleave', onLeave);
    window.addEventListener('deviceorientation', onTilt);

    void Promise.all([load(img), load(depth)])
      .then(([a, b]) => {
        if (dead) return;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tImg);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, tDep);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b);
        const t0 = performance.now();
        let shown = false;
        let lastVideo = -1;
        let lastT = 0;
        const frame = () => {
          if (dead) return;
          const t = (performance.now() - t0) / 1000;
          // גודל הקנבס לפי התצוגה
          const w = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio || 1));
          const h = Math.round(cv.clientHeight * Math.min(2, devicePixelRatio || 1));
          if (w && h && (cv.width !== w || cv.height !== h)) {
            cv.width = w;
            cv.height = h;
            gl.viewport(0, 0, w, h);
          }
          // וידאו הזירה החיה כמרקם (רק כשיש פריים חדש)
          const v = video.current;
          if (vOn.current && v && v.readyState >= 2 && v.currentTime !== lastVideo) {
            lastVideo = v.currentTime;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, tImg);
            try {
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
            } catch {
              vOn.current = false;
            }
          }
          // כניסה לזירה: תנועת מצלמה רכה מהצד אל המרכז בשתי השניות הראשונות
          const intro = Math.max(0, 1 - t / 2.4);
          const ease = intro * intro * (3 - 2 * intro);
          // נשימה של המצלמה + עכבר/הטיה
          const drift = { x: Math.sin(t * 0.21) * 0.32 + Math.sin(t * 0.07) * 0.18, y: Math.sin(t * 0.17 + 1.3) * 0.22 };
          // החלקה לפי זמן (לא תלויה בקצב הפריימים)
          const k = 1 - Math.exp(-Math.min(0.25, t - lastT) * 4);
          lastT = t;
          cur.x += (target.x - cur.x) * k;
          cur.y += (target.y - cur.y) * k;
          const ox = (cur.x * 0.75 + drift.x * 0.5 + ease * 1.3) * AMP;
          const oy = (cur.y * 0.45 + drift.y * 0.5 - ease * 0.25) * AMP * 0.6;
          gl.uniform2f(uOff, ox, oy);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          const cam = camRef.current;
          if (cam) {
            cam.style.setProperty('--dx', `${(ox * cv.clientWidth).toFixed(2)}px`);
            cam.style.setProperty('--dy', `${(oy * cv.clientHeight).toFixed(2)}px`);
          }
          if (!shown) {
            shown = true;
            onActive(true);
          }
          raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
      })
      .catch(() => onActive(false));

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      scene.removeEventListener('pointermove', onMove as EventListener);
      scene.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('deviceorientation', onTilt);
      camEl?.style.removeProperty('--dx');
      camEl?.style.removeProperty('--dy');
      onActive(false);
      // לא מכבים את ההקשר: אותו קנבס משמש שוב (רינדור כפול במצב פיתוח / החלפת רקע)
      gl.deleteProgram(prog);
      gl.deleteTexture(tImg);
      gl.deleteTexture(tDep);
      gl.deleteBuffer(buf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, depth]);

  return <canvas ref={ref} className="bg bg-depth" aria-hidden="true" />;
}
