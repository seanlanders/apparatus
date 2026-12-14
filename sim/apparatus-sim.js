// apparatus-sim.js: The Apparatus, simulated, in p5.js.
//
//   Screen 1 (left)  screen1.js, driven by brain.js: the grid of P00 (bio) P01 P02 P03 x the class.
//                    On the Pi (Wed 12/16's prototype) the same two files are the real screen 1.
//   The CRT (right)  the Arduino, ported: the roster and index as in apparatus-roster.ino; once a
//                    student is open, the "third display": who, where, the mode, what the stick does.
//                    Every press blinks its border; an edge (nothing that way) flashes the whole screen.
//   The stick        arrow keys, or click the arrows.   IN (green): Enter or G.   OUT (red): Backspace or R.
//
// Everything loops round (12/14), on the roster, the index and in the grid; a loop gives one quick flash.
// The roster moves in reading order: right from a page's last icon is the next page's first; down from
// its bottom row is the next page's top row. CREDITS is the INDEX screen's bottom line (red from the roster).
// See brain.js for the rules.
// The class comes from sim/sim-data.js, written by tools/make_sim.py (make_stick.py runs it).

const D = window.APPARATUS;
if (!D) {
  document.addEventListener('DOMContentLoaded', () => {
    document.body.innerHTML = '<p style="font:18px monospace;padding:2em">No sim/sim-data.js next to this page. ' +
      'Run tools\\make_sim.py (make_stick.py runs it too).</p>';
  });
  throw new Error('sim-data.js missing');
}

// ------------------------------------------------------------------ layout (Sean's sketch, 1152 x 648)
const W = 1152, H = 648;
const SCREEN1 = { x: 30, y: 30, w: 600, h: 338 };                 // 16:9
const SET = { x: 690, y: 30, w: 430, h: 338 };                    // the CRT's case
const PIC = { x: SET.x + 35, y: SET.y + 25, s: 3 };               // its picture: 120 x 96 at 3x
const STICK = { x: 470, y: 515 };
const BTN = { G: { x: 770, y: 555, r: 42 }, S: { x: 880, y: 485, r: 42 } };
const ORANGE = '#FF7F27', BLUE = '#00A2E8', YELLOW = '#FFF200';
const GREEN = '#22B14C', RED = '#ED1C24', GREY = '#808080';

let s = 1, offX = 0, offY = 0, cnv, crtG, screen, brain;
let blinkUntil = 0, flashUntil = 0, crtLines = [];
const lit = {}, litUntil = {}, heldByMouse = new Set();

// ------------------------------------------------------------------ the CRT's picture: a TVout stand-in
const TV = {
  w: 120, h: 96, px: new Uint8Array(120 * 96), cx: 0, cy: 0, dirty: true,
  clear() { this.px.fill(0); this.cx = this.cy = 0; this.dirty = true; },
  set(x, y) { if (x >= 0 && x < 120 && y >= 0 && y < 96) this.px[y * 120 + x] = 1; },
  rect(x, y, w, h, fill) {                    // TVout's draw_rect: w and h are inclusive
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++)
      if (fill || i === 0 || j === 0 || i === w || j === h) this.set(x + i, y + j);
    this.dirty = true;
  },
  bitmap(x, y, n) {                           // a 32 x 24 icon cell, rows of 4 bytes, MSB first
    const b = D.icons[n];
    for (let r = 0; r < 24; r++) for (let c = 0; c < 32; c++)
      if (b[r * 4 + (c >> 3)] & (0x80 >> (c & 7))) this.set(x + c, y + r);
    this.dirty = true;
  },
  print(x, y, text) {                         // font6x8: 6 x 8, chars 32-127
    if (x !== null) { this.cx = x; this.cy = y; }
    for (const ch of String(text)) {
      const k = ch.charCodeAt(0) - 32;
      if (k >= 0 && k < D.font.length / 8)
        for (let r = 0; r < 8; r++) {
          const row = D.font[k * 8 + r];
          for (let c = 0; c < 6; c++) if (row & (0x80 >> c)) this.set(this.cx + c, this.cy + r);
        }
      this.cx += 6;
    }
    this.dirty = true;
  },
};

// ------------------------------------------------------------------ the Arduino: apparatus-roster.ino, ported
const COLS = 3, ROWS = 3, PER = 9, CELL_X = [4, 44, 84], CELL_Y = [0, 25, 50];
const NAME_Y = 77, PAGE_Y = 88, CHARS = 20;
const N = D.names.length;
let mode = 'SPLASH', sel = 0, indexSel = 0, splashUntil = 0, creditsOpen = false;

const pageCount = () => Math.max(1, Math.ceil(N / PER));
const pageOf = (i) => Math.floor(i / PER);
const lastOnPage = (p) => Math.min(p * PER + PER - 1, N - 1);
const nameOf = (i) => (D.names[i] || '').slice(0, CHARS);
const surnameOf = (i, n) => { const w = nameOf(i).split(' '); return w[w.length - 1].slice(0, n); };
const printCentered = (y, t) => TV.print(t.length >= CHARS ? 0 : (CHARS - t.length) * 3, y, t);

function drawSplash() {
  TV.clear();
  TV.print(21, 28, 'THE APPARATUS');
  TV.print(18, 48, N + ' ICONS LOADED');
}

function drawRoster() {
  TV.clear();
  if (!N) return;
  const page = pageOf(sel);
  for (let k = 0; k < PER; k++) {
    const i = page * PER + k;
    if (i >= N) break;
    TV.bitmap(CELL_X[k % COLS], CELL_Y[Math.floor(k / COLS)], i);
  }
  const k = sel % PER;
  TV.rect(CELL_X[k % COLS], CELL_Y[Math.floor(k / COLS)], 31, 24);
  TV.print(0, NAME_Y, nameOf(sel));
  TV.print(0, PAGE_Y, page + 1);
  TV.print(null, null, '/');
  TV.print(null, null, pageCount());
  TV.print(66, PAGE_Y, 'RED:INDEX');
}

function drawIndex() {               // the pages by name range; CREDITS on the bottom line (12/14)
  TV.clear();
  TV.print(0, 0, 'INDEX');
  TV.print(66, 0, 'GRN:GO');
  const pages = pageCount(), first = indexSel > 7 && indexSel < pages ? indexSel - 7 : 0;
  for (let k = 0; k < 8 && first + k < pages; k++) {
    const p = first + k;
    TV.print(0, 12 + k * 8, (p === indexSel ? '>' : ' ') + (p + 1) + ' ' +
      surnameOf(p * PER, 8) + '-' + surnameOf(lastOnPage(p), 8));
  }
  TV.rect(0, 83, 119, 0);
  TV.print(0, 88, (indexSel === pages ? '>' : ' ') + 'CREDITS');
}

function wrap(text, width) {
  const lines = [];
  let cur = '';
  for (const w of text.split(' ')) {
    if (!cur) cur = w.slice(0, width);
    else if ((cur + ' ' + w).length <= width) cur += ' ' + w;
    else { lines.push(cur); cur = w.slice(0, width); }
  }
  if (cur) lines.push(cur);
  return lines;
}

// A student open: the CRT as the map. The icon at 2x and the name up top; then, from the Pi:
// where (P01 SLIDES 3/7), the mode, what the stick does, what the buttons do, the last press.
function drawOpened() {
  TV.clear();
  if (creditsOpen) {
    TV.print(39, 14, 'CREDITS');
    TV.rect(0, 44, 119, 0);
    [48, 58, 68, 78, 88].forEach((y, k) => { if (crtLines[k]) TV.print(0, y, crtLines[k].slice(0, CHARS)); });
    return;
  }
  const b = D.icons[sel];
  for (let y = 0; y < 21; y++) for (let x = 0; x < 28; x++) {
    const cx = x + 2, cy = y + 2;
    if (b[cy * 4 + (cx >> 3)] & (0x80 >> (cx & 7))) TV.rect(x * 2, y * 2, 1, 1, true);
  }
  wrap(nameOf(sel), 10).slice(0, 3).forEach((t, k) => TV.print(60, k * 9, t));
  const sec = (D.students[sel] || {}).section;
  if (sec) TV.print(60, 31, sec);
  TV.rect(0, 44, 119, 0);                                  // a rule under the header
  [48, 58, 68, 78, 88].forEach((y, k) => { if (crtLines[k]) TV.print(0, y, crtLines[k].slice(0, CHARS)); });
}

const redraw = () => (mode === 'ROSTER' ? drawRoster() : mode === 'INDEX' ? drawIndex() : drawOpened());

// Returns false at an edge (nothing that way): no wraparound, on the roster either.
function moveRoster(b) {          // as in apparatus-roster.ino (Sean, 12/14): reading order, page to page
  const page = pageOf(sel), k = sel % PER, row = Math.floor(k / COLS), col = k % COLS, pages = pageCount();
  const last = lastOnPage(page), was = sel;
  const next = () => { if (page + 1 >= pages) { wrappedLast = true; return 0; } return page + 1; };
  const prev = () => { if (page === 0) { wrappedLast = true; return pages - 1; } return page - 1; };
  wrappedLast = false;
  if (b === 'R') {                               // the next icon; after a page's last, the next page's first
    if (sel < last) sel++;
    else sel = next() * PER;
  } else if (b === 'L') {                        // the icon before; before a page's first, the page before's last
    if (sel > page * PER) sel--;
    else sel = lastOnPage(prev());
  } else if (b === 'D') {                        // down a row; off the bottom, the next page's top row, same column
    const t = sel + COLS;
    if (row < ROWS - 1 && t <= last) sel = t;
    else if (row < ROWS - 1 && Math.floor((last % PER) / COLS) > row) sel = last;   // a short last row
    else { const np = next(); sel = Math.min(np * PER + col, lastOnPage(np)); }
  } else if (b === 'U') {                        // up a row; off the top, the page before's bottom row, same column
    if (row > 0) sel -= COLS;
    else {
      const pp = prev(), pl = lastOnPage(pp), lastRow = Math.floor((pl % PER) / COLS);
      let t = pp * PER + lastRow * COLS + col;
      if (t > pl) t = lastRow > 0 ? t - COLS : pl;
      sel = t;
    }
  }
  return sel !== was;
}
let wrappedLast = false;

const edge = () => { flashUntil = millis() + 260; };
const wrapCue = () => { flashUntil = millis() + 90; };      // looped round: one quick flash

// One press of a control (letters as the Arduino sends them: U D L R G, S = red)
function press(b) {
  if (mode === 'SPLASH' || !N) return;          // the Arduino is still showing its splash
  blinkUntil = millis() + 160;                   // every press: the CRT's border blinks
  if (mode === 'OPENED') { brain.letter(b); return; }    // a student open: the Pi decides
  if (mode === 'ROSTER') {
    if (b === 'G') { mode = 'OPENED'; brain.open(sel); return; }
    if (b === 'S') { mode = 'INDEX'; indexSel = pageOf(sel); }
    else if (!moveRoster(b)) edge();
    else if (wrappedLast) wrapCue();
  } else if (mode === 'INDEX') {
    const pages = pageCount();                   // lines 0 .. pages-1: the pages; line `pages`: CREDITS
    if (b === 'U' || b === 'D') {
      const i = indexSel + (b === 'D' ? 1 : -1);
      indexSel = (i + pages + 1) % (pages + 1);
      if (i < 0 || i > pages) wrapCue();
    }
    else if (b === 'G' && indexSel === pages) { mode = 'OPENED'; creditsOpen = true; crtLines = []; brain.openCredits(); return; }
    else if (b === 'G') { sel = indexSel * PER; mode = 'ROSTER'; }
    else if (b === 'S') mode = 'ROSTER';
    else edge();
  }
  redraw();
}

// What the Pi (brain.js) tells the CRT
const crt = {
  opened(n, lines) {
    creditsOpen = n === 'C';
    if (!creditsOpen) sel = n;
    mode = 'OPENED'; crtLines = lines; redraw();
  },
  roster() { mode = 'ROSTER'; creditsOpen = false; redraw(); },
  index() { mode = 'INDEX'; indexSel = pageCount(); creditsOpen = false; redraw(); },
  edge,
  wrap: wrapCue,
};

// ------------------------------------------------------------------ the controls
// Each arrow drawn pointing right, then turned: shaft from the centre outwards, head at the end.
const ARROWS = { R: 0, D: Math.PI / 2, L: Math.PI, U: -Math.PI / 2 };
const GAP = 24, LEN = 118, SHAFT = 17, HEAD = 40, HEADLEN = 46;
const ARROW_PTS = [[GAP, -SHAFT], [LEN - HEADLEN, -SHAFT], [LEN - HEADLEN, -HEAD], [LEN, 0],
  [LEN - HEADLEN, HEAD], [LEN - HEADLEN, SHAFT], [GAP, SHAFT]];

function isLit(b) { return lit[b] || millis() < (litUntil[b] || 0); }

function drawArrow(b) {
  push();
  translate(STICK.x, STICK.y);
  rotate(ARROWS[b]);
  stroke(BLUE); strokeWeight(5); strokeJoin(MITER);
  fill(isLit(b) ? YELLOW : ORANGE);
  beginShape(); for (const [x, y] of ARROW_PTS) vertex(x, y); endShape(CLOSE);
  pop();
}

function drawButton(b, colour) {
  const c = BTN[b], on = isLit(b);
  push();
  if (on) { noStroke(); fill(255, 242, 0, 90); circle(c.x, c.y, c.r * 2 + 34); }
  stroke(on ? YELLOW : 'rgba(0,0,0,0.25)'); strokeWeight(on ? 7 : 3);
  fill(on ? lerpColor(color(colour), color(255), 0.35) : colour);
  circle(c.x, c.y, c.r * 2);
  noStroke(); fill(255); textFont('monospace'); textStyle(BOLD); textSize(26); textAlign(CENTER, CENTER);
  text(b === 'G' ? 'IN' : 'OUT', c.x, c.y + 1);
  pop();
}

function hit(mx, my) {
  for (const b of ['G', 'S']) if (dist(mx, my, BTN[b].x, BTN[b].y) <= BTN[b].r + 6) return b;
  for (const [b, a] of Object.entries(ARROWS)) {
    const dx = mx - STICK.x, dy = my - STICK.y;
    const along = dx * Math.cos(a) + dy * Math.sin(a), across = -dx * Math.sin(a) + dy * Math.cos(a);
    if (along >= GAP - 6 && along <= LEN + 6 && Math.abs(across) <= HEAD + 4) return b;
  }
  return null;
}

function down(b) { if (lit[b]) return; lit[b] = true; litUntil[b] = millis() + 140; press(b); }
function up(b) { lit[b] = false; }

// IN (green): Enter or G.  OUT (red): Backspace or R.  (Jesse and Lia, 12/14: keys people already know.)
const KEYS = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R',
  Enter: 'G', g: 'G', G: 'G', Backspace: 'S', r: 'S', R: 'S' };
// With Ctrl, Alt or Cmd held, a key is the browser's (Ctrl+Shift+R reloads; Ctrl+R isn't the red button).
const browsers = (e) => !!e && (e.ctrlKey || e.altKey || e.metaKey);
function keyPressed(e) { if (browsers(e)) return true; const b = KEYS[key]; if (b) { down(b); return false; } }
function keyReleased(e) { if (browsers(e)) return true; const b = KEYS[key]; if (b) { up(b); return false; } }
function mousePressed() { const b = hit(mouseX / s, mouseY / s); if (b) { heldByMouse.add(b); down(b); } }
function mouseReleased() { for (const b of heldByMouse) up(b); heldByMouse.clear(); }

// ------------------------------------------------------------------ p5
function layout() {
  s = Math.min(windowWidth / W, windowHeight / H);
  offX = (windowWidth - W * s) / 2; offY = (windowHeight - H * s) / 2;
  resizeCanvas(W * s, H * s);
  cnv.position(offX, offY);
  screen.fit(offX + SCREEN1.x * s, offY + SCREEN1.y * s, SCREEN1.w * s);
}

function setup() {
  cnv = createCanvas(W, H);
  crtG = createGraphics(360, 288);
  crtG.pixelDensity(1); crtG.noSmooth();
  screen = makeScreen1(document.body, D);
  brain = makeBrain(D, screen, crt);
  layout();
  drawSplash();
  splashUntil = millis() + 2000;
}

function windowResized() { layout(); }

function renderCRT(invert, border) {
  crtG.background(invert ? 236 : 6);
  crtG.noStroke(); crtG.fill(invert ? 6 : 236);
  for (let y = 0; y < 96; y++) for (let x = 0; x < 120; x++) if (TV.px[y * 120 + x]) crtG.rect(x * 3, y * 3, 3, 3);
  if (border) { crtG.noFill(); crtG.stroke(invert ? 6 : 236); crtG.strokeWeight(3); crtG.rect(1.5, 1.5, 357, 285); crtG.noStroke(); }
  crtG.fill(0, 0, 0, 70);
  for (let y = 2; y < 288; y += 3) crtG.rect(0, y, 360, 1);     // scanlines
  TV.dirty = false;
}

let lastFx = '';
function draw() {
  if (mode === 'SPLASH' && millis() > splashUntil) { mode = 'ROSTER'; redraw(); }
  const now = millis(), inv = now < flashUntil && Math.floor((flashUntil - now) / 65) % 2 === 1, bord = now < blinkUntil;
  const fx = inv + '|' + bord;
  if (TV.dirty || fx !== lastFx) { renderCRT(inv, bord); lastFx = fx; }
  push();
  scale(s);
  background(GREY);

  // screen 1 is a page (screen1.js) laid over this black box
  noStroke(); fill(0); rect(SCREEN1.x, SCREEN1.y, SCREEN1.w, SCREEN1.h);

  // the CRT
  stroke(GREEN); strokeWeight(5); fill(255);
  rect(SET.x, SET.y, SET.w, SET.h, 42);
  noStroke(); fill(0); rect(PIC.x - 6, PIC.y - 6, 360 + 12, 288 + 12, 14);
  image(crtG, PIC.x, PIC.y);

  // the stick and the buttons
  for (const b of ['U', 'D', 'L', 'R']) drawArrow(b);
  drawButton('G', GREEN);
  drawButton('S', RED);

  // what's what
  noStroke(); fill(40); textFont('monospace'); textAlign(LEFT, BASELINE);
  textSize(20); textStyle(BOLD); text('THE APPARATUS', SCREEN1.x, 430); textStyle(NORMAL);
  textSize(14);
  const withWork = D.students.filter((st) => Object.keys(st.cols).length > 1).length;
  const lines = ['arrow keys       the stick', 'Enter (or G)     IN', 'Backspace (or R) OUT', '',
    'hover:  \u2190\u2192 P00-P04  \u2191\u2193 class', 'inside: \u2190\u2192 step \u2191 text \u2193 pics', '',
    N + ' on the roster, ' + withWork + ' with work', 'as of ' + D.made];
  lines.forEach((t, i) => text(t, SCREEN1.x, 460 + i * 20));
  textAlign(CENTER, TOP); text('Enter', BTN.G.x, BTN.G.y + BTN.G.r + 14); text('Backspace', BTN.S.x, BTN.S.y + BTN.S.r + 14);
  pop();
}

