/**
 * Recording kit: drives the real app like a person (eased cursor, visible clicks, human typing) and films
 * each narration beat as its own clip with Chrome's screencast (lossless-quality JPEG frames + timestamps).
 * Clip timing follows the voice: a beat lasts at least as long as its line, plus a short tail.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const FILM = path.resolve(here, '..');
export const REPO = path.resolve(FILM, '..');
const requireFromFrontend = createRequire(path.join(REPO, 'frontend', 'package.json'));
export const { chromium } = requireFromFrontend('@playwright/test');

export const FRAMES = path.join(FILM, '.state', 'frames');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VOICE = path.join(FILM, 'studio', 'public', 'voice', 'manifest.json');
export const voice = () => (fs.existsSync(VOICE) ? JSON.parse(fs.readFileSync(VOICE, 'utf8')) : {});

// The cursor and click ripple live in the page, so the screencast films them like any other pixel.
export const CURSOR_SCRIPT = `(() => {
  if (window.__demoCursor) return; window.__demoCursor = true;
  const mount = () => {
    if (!document.body) return requestAnimationFrame(mount);
    const style = document.createElement('style');
    style.textContent = \`
      #demo-cursor{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;
        transform:translate(-100px,-100px);will-change:transform;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
      .demo-ripple{position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;
        border-radius:50%;background:rgba(0,102,204,.28);border:2px solid rgba(0,102,204,.55);
        animation:demo-ripple .55s cubic-bezier(.2,.8,.2,1) forwards}
      @keyframes demo-ripple{from{transform:scale(.35);opacity:1}to{transform:scale(1.6);opacity:0}}
      html.demo-hide-cursor #demo-cursor{display:none}\`;
    document.head.appendChild(style);
    const c = document.createElement('div');
    c.id = 'demo-cursor';
    c.innerHTML = '<svg viewBox="0 0 26 26" width="26" height="26"><path d="M5 2.5v18.2l4.6-4.3 3 6.6 3.1-1.4-3-6.5h6.4z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    const last = JSON.parse(sessionStorage.getItem('demo-cursor') || 'null');
    const place = (x, y) => { c.style.transform = 'translate(' + (x - 4) + 'px,' + (y - 2) + 'px)'; };
    if (last) place(last.x, last.y);
    addEventListener('mousemove', (e) => { place(e.clientX, e.clientY); sessionStorage.setItem('demo-cursor', JSON.stringify({ x: e.clientX, y: e.clientY })); }, true);
    addEventListener('mousedown', (e) => {
      const r = document.createElement('div'); r.className = 'demo-ripple';
      r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
      document.body.appendChild(r); setTimeout(() => r.remove(), 700);
    }, true);
  };
  mount();
})();`;

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** One persona = one browser context + page + camera */
export class Persona {
  constructor(name, page, { scale, mobile = false } = {}) {
    this.name = name;
    this.page = page;
    this.scale = scale;
    this.mobile = mobile;
    this.pos = { x: 720, y: 520 };
    this.recording = null;
  }

  static async create(browser, name, { viewport = { width: 1440, height: 900 }, scale = 1.5, mobile = false, baseURL = 'http://localhost:8080', dark = false } = {}) {
    const context = await browser.newContext({
      baseURL, viewport, deviceScaleFactor: scale, locale: 'en-IN', timezoneId: 'Asia/Kolkata',
      isMobile: mobile, hasTouch: mobile, colorScheme: dark ? 'dark' : 'light',
      userAgent: mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1' : undefined,
    });
    if (!mobile) await context.addInitScript(CURSOR_SCRIPT);
    // Light theme by default; the film switches to dark on purpose
    await context.addInitScript(() => { if (!localStorage.getItem('banksphere:theme')) localStorage.setItem('banksphere:theme', 'light'); });
    const page = await context.newPage();
    const p = new Persona(name, page, { scale, mobile });
    p.cdp = await context.newCDPSession(page);
    return p;
  }

  // ------------------------------------------------------------------ camera
  async start(beatId) {
    const dir = path.join(FRAMES, beatId);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const rec = { beatId, dir, frames: [], marks: [], t0: Date.now() / 1000, writes: [] };
    this.recording = rec;
    const vp = this.page.viewportSize();
    this.onFrame = async (f) => {
      if (this.recording !== rec) return;
      const file = `${String(rec.frames.length).padStart(5, '0')}.jpg`;
      rec.frames.push({ file, t: f.metadata.timestamp - rec.t0 });
      rec.writes.push(fs.promises.writeFile(path.join(dir, file), Buffer.from(f.data, 'base64')));
      try { await this.cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch { /* page navigating */ }
    };
    this.cdp.on('Page.screencastFrame', this.onFrame);
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 93, maxWidth: Math.round(vp.width * this.scale), maxHeight: Math.round(vp.height * this.scale), everyNthFrame: 1 });
    // Nudge a repaint so the first frame arrives at once even on a static page
    await this.page.evaluate(() => { document.documentElement.style.outline = '0px solid transparent'; requestAnimationFrame(() => { document.documentElement.style.outline = ''; }); }).catch(() => {});
  }

  async stop() {
    const rec = this.recording;
    await sleep(120);
    await this.cdp.send('Page.stopScreencast').catch(() => {});
    this.cdp.off('Page.screencastFrame', this.onFrame);
    this.recording = null;
    await Promise.all(rec.writes);
    const vp = this.page.viewportSize();
    const meta = { beatId: rec.beatId, persona: this.name, mobile: this.mobile, viewport: vp, scale: this.scale, duration: Date.now() / 1000 - rec.t0, frames: rec.frames, marks: rec.marks };
    fs.writeFileSync(path.join(rec.dir, 'meta.json'), JSON.stringify(meta));
    return meta;
  }

  mark(kind, box, extra = {}) {
    if (!this.recording || !box) return;
    this.recording.marks.push({ t: Date.now() / 1000 - this.recording.t0, kind, x: box.x, y: box.y, w: box.width, h: box.height, ...extra });
  }

  // ------------------------------------------------------------------ human input
  async moveTo(x, y, ms = 650) {
    if (this.mobile) { this.pos = { x, y }; return; }
    const from = { ...this.pos };
    const dist = Math.hypot(x - from.x, y - from.y);
    const steps = Math.max(8, Math.min(48, Math.round((ms / 16) * Math.min(1, dist / 500 + 0.35))));
    // A slight arc, like a wrist
    const bend = Math.min(60, dist * 0.08) * (from.x < x ? -1 : 1);
    for (let i = 1; i <= steps; i++) {
      const t = ease(i / steps);
      const arc = Math.sin(Math.PI * t) * bend;
      await this.page.mouse.move(from.x + (x - from.x) * t, from.y + (y - from.y) * t + arc);
      await sleep(ms / steps);
    }
    this.pos = { x, y };
  }

  async box(locator) {
    await locator.waitFor({ state: 'visible', timeout: 30_000 });
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await sleep(80);
    return locator.boundingBox();
  }

  async hover(locator, { ms = 650, mark = 'focus' } = {}) {
    const b = await this.box(locator);
    // Rest just below-right of what is being pointed at, so the cursor never covers the text
    await this.moveTo(b.x + Math.min(b.width * 0.82, b.width - 6), b.y + b.height + 8, ms);
    this.mark(mark, b);
    return b;
  }

  async click(locator, { ms = 650, pause = 140, mark = 'click' } = {}) {
    const b = await this.box(locator);
    const x = b.x + b.width * (0.42 + Math.random() * 0.16);
    const y = b.y + b.height * (0.45 + Math.random() * 0.12);
    if (this.mobile) {
      this.mark(mark, b);
      await this.page.touchscreen.tap(x, y);
      await sleep(pause);
      return b;
    }
    await this.moveTo(x, y, ms);
    await sleep(pause);
    this.mark(mark, b);
    await this.page.mouse.down();
    await sleep(70);
    await this.page.mouse.up();
    return b;
  }

  async type(locator, text, { delay = 55, clear = true } = {}) {
    const b = await this.click(locator, { mark: 'type' });
    if (clear) {
      await this.page.keyboard.press('Control+A');
      await this.page.keyboard.press('Backspace');
    }
    for (const ch of text) {
      await this.page.keyboard.type(ch);
      await sleep(delay * (0.6 + Math.random() * 0.8) + (ch === ' ' ? 30 : 0));
    }
    this.mark('type', b);
    return b;
  }

  async select(locator, value) {
    await this.click(locator);
    await locator.selectOption(value);
    await sleep(250);
  }

  async scroll(dy, ms = 900) {
    const steps = Math.round(ms / 16);
    let done = 0;
    for (let i = 1; i <= steps; i++) {
      const target = Math.round(dy * ease(i / steps));
      await this.page.mouse.wheel(0, target - done);
      done = target;
      await sleep(16);
    }
  }

  /** A visible click that does not press anything (for links whose one-time token must not be spent) */
  async fakeClick(box) {
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await this.moveTo(x, y, 500);
    this.mark('click', box);
    await this.page.evaluate(([cx, cy]) => {
      const r = document.createElement('div');
      r.className = 'demo-ripple';
      r.style.left = cx + 'px';
      r.style.top = cy + 'px';
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 700);
    }, [x, y]);
    await sleep(380);
  }

  async hideCursor(hidden = true) {
    await this.page.evaluate((h) => document.documentElement.classList.toggle('demo-hide-cursor', h), hidden).catch(() => {});
  }
}

/**
 * Films one beat: starts the camera, runs the action, then holds until the narration line (plus a tail)
 * has had time to finish. Returns the clip metadata.
 */
export async function beat(persona, id, action, { tail = 0.65, lead = 0.25 } = {}) {
  const line = voice()[id];
  if (!line) console.warn(`  (no voice yet for ${id}: timing by action only)`);
  await persona.start(id);
  const t0 = Date.now();
  await sleep(lead * 1000);
  try {
    await action(persona);
  } catch (err) {
    await persona.stop();
    throw new Error(`beat ${id}: ${err.message}`);
  }
  const minMs = ((line?.seconds ?? 0) + lead + tail) * 1000;
  const left = minMs - (Date.now() - t0);
  if (left > 0) await sleep(left);
  else await sleep(300);
  const meta = await persona.stop();
  console.log(`  ✔ ${id} (${meta.duration.toFixed(1)}s clip, ${line ? line.seconds.toFixed(1) : '?'}s voice, ${meta.frames.length} frames)`);
  return meta;
}
