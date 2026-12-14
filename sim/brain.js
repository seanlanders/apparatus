// brain.js: what the Apparatus does once a student is open (on the real machine, the Pi's job).
//
// THE GRID. Across: P00 (the bio page) P01 P02 P03, and P04 for those who have one.
// Down: the class, in roster order. At a P04, up/down hops between the students who have one.
// CREDITS (on the INDEX screen, its bottom line; 12/14): left/right step through its pages, red back to the index.
// Everything loops round (12/14): one quick flash on the CRT. A double flash: nowhere to go at all.
//
// HOVER (where you land when a student opens: their P00)
//   LEFT / RIGHT   this student's P00 ... P03
//   UP / DOWN      the student before / after who has this project, at the same moment
//                  of the video, or the same place in the deck
//   GREEN          drill in                    RED   back to the roster
//
// DRILLED IN: the piece itself, with what goes with it above and below
//   LEFT / RIGHT   previous / next slide (or picture, or page); in a video, back / ahead 10 s
//   UP             the writing that goes with it      DOWN   the pictures that go with it
//                  (down from the writing, or up from the pictures, comes back to the piece)
//   GREEN          from the start again        RED   back out to hover
//
// After every press the CRT is told who is on, where (P01 SLIDES 3/7), the mode, what the stick
// does now, and the last press.
//
// makeBrain(D, screen, crt): D is window.APPARATUS (sim-data.js); screen is screen1.js;
// crt has opened(n, lines) (n = 'C': the credits), roster(), index(), edge(), wrap().

function makeBrain(D, screen, crt) {
  const S = D.students || [], N = S.length;
  const PRESS = { U: '^ UP', D: 'v DOWN', L: '< LEFT', R: '> RIGHT', G: 'GREEN', S: 'RED' };
  const LAYER_NAME = { writing: 'WRITING', pictures: 'PICTURES' };
  let isOpen = false, n = 0, col = 0, level = 'HOVER', layer = 'main', lastPress = '';
  let pos = { main: 0, writing: 0, pictures: 0 };
  let shownKey = '', inCredits = false;

  const cell = (i, c) => (S[i] && S[i].cols && S[i].cols[String(c)]) || null;
  const lastCol = i => (cell(i, 4) && cell(i, 4).kind) ? 4 : 3;

  // the CREDITS pages, made from what make_sim gathered (and make_web trimmed for the website)
  let creditCache = null;
  function creditPages() {
    if (creditCache) return creditCache;
    const x = D.credits || {}, out = [];
    const chunk = (title, lines, per) => {
      for (let k = 0; k < lines.length; k += per) {
        const part = lines.slice(k, k + per), pages = Math.ceil(lines.length / per);
        out.push({ title: title + (pages > 1 ? `  (${k / per + 1}/${pages})` : ''), body: part.join('\n') });
      }
    };
    out.push({ title: (x.header || ['THE APPARATUS'])[0], body: (x.header || []).slice(1).join('\n') });
    if ((x.people || []).length) chunk('On the Apparatus', x.people, 14);
    const sounds = [];
    for (const sd of x.sounds || []) {
      sounds.push(`"${sd.title}" by ${sd.author}  (in ${sd.student}'s work)`);
      sounds.push(`    ${sd.url}   ${sd.license ? sd.license : 'license: see the link'}`);
    }
    if (sounds.length) chunk('Sounds from Freesound.org', sounds, 12);
    const others = [];
    let who = null;
    for (const o of x.others || []) {
      if (o.student !== who) { others.push(`${o.student}:`); who = o.student; }
      others.push(`  ${o.url}`);
    }
    if (others.length) chunk('Other sources', others, 15);
    if ((x.tools || []).length) chunk('Made with', x.tools, 14);
    creditCache = out;
    return out;
  }
  const filled = (i, c) => c === 0 || !!(cell(i, c) && cell(i, c).kind);   // everyone has a P00

  // writing, cut into screen-sized pages
  const pageCache = new Map();
  function writingPages(i, c) {
    const key = i + ':' + c;
    if (pageCache.has(key)) return pageCache.get(key);
    const out = [];
    for (const w of (cell(i, c) || {}).writing || []) {
      const chunks = [];
      let cur = '';
      for (const para of w.text.split(/\n\s*\n/)) {
        if ((cur + '\n\n' + para).length > 700 && cur) { chunks.push(cur); cur = para; }
        else cur = cur ? cur + '\n\n' + para : para;
        while (cur.length > 900) {                    // one long paragraph: cut at a sentence
          let cut = cur.lastIndexOf('. ', 800);
          if (cut < 300) cut = 800;
          chunks.push(cur.slice(0, cut + 1)); cur = cur.slice(cut + 1).trim();
        }
      }
      if (cur) chunks.push(cur);
      chunks.forEach((body, k) => out.push({ title: w.title + (chunks.length > 1 ? `  (${k + 1}/${chunks.length})` : ''), body }));
    }
    pageCache.set(key, out);
    return out;
  }

  function items(i, c, L) {
    const x = cell(i, c);
    if (!x) return [];
    if (x.kind === 'credits') return L === 'main' ? creditPages() : [];
    if (L === 'writing') return x.kind === 'text' ? [] : writingPages(i, c);
    if (L === 'pictures') return x.pictures || [];
    if (x.kind === 'deck') return x.slides;
    if (x.kind === 'video') return [x.video];
    if (x.kind === 'text') return writingPages(i, c);
    if (x.kind === 'bio') return ['bio'];
    return [];
  }
  const canDrill = () => { const x = cell(n, col); return !inCredits && !!x && ['deck', 'video', 'text'].includes(x.kind); };

  // ---------------------------------------------------------------- what the CRT says
  function where() {
    const x = cell(n, col), p = 'P0' + col;
    if (inCredits) return `CREDITS ${pos.main + 1}/${creditPages().length}`;
    if (col === 0) return p + ' BIO';
    if (!x) return p + ' NOTHING YET';
    const L = level === 'INSIDE' ? layer : 'main';
    const list = items(n, col, L), at = `${pos[L] + 1}/${list.length}`;
    if (L !== 'main') return `${p} ${LAYER_NAME[L]} ${at}`;
    if (x.kind === 'deck') return `${p} SLIDES ${at}`;
    if (x.kind === 'text') return `${p} WRITING ${at}`;
    return p + ' VIDEO';
  }
  function stickHint() {
    if (inCredits) return '<>PAGES';
    if (level === 'HOVER') return '<>PROJECTS ^vCLASS';
    const x = cell(n, col);
    if (layer === 'writing') return '<>PAGES  v BACK';
    if (layer === 'pictures') return '<>PICTURES ^ BACK';
    let h = x.kind === 'video' ? '<>10 SEC' : x.kind === 'text' ? '<>PAGES' : '<>SLIDES';
    if (items(n, col, 'writing').length) h += ' ^TEXT';
    if (items(n, col, 'pictures').length) h += ' vPICS';
    return h;
  }
  function buttonHint() {
    if (inCredits) return 'RED:INDEX';
    if (level === 'INSIDE') return 'GRN:AGAIN RED:OUT';
    return canDrill() ? 'GRN:IN  RED:ROSTER' : 'RED:ROSTER';
  }
  const tellCRT = () => crt.opened(inCredits ? 'C' : n, [where(), inCredits ? 'READING' : level === 'HOVER' ? 'HOVER' : 'DRILLED IN',
                                        stickHint(), buttonHint(), lastPress]);

  // ---------------------------------------------------------------- what screen 1 shows
  function show(pct = null) {           // pct: where to start a video; null = carry on
    const L = level === 'INSIDE' ? layer : 'main';
    const key = [n, col, L, pos[L]].join('|');
    if (key === shownKey && pct === null) return;    // same thing: don't restart a video
    shownKey = key;
    const st = S[n] || {}, x = cell(n, col);
    if (inCredits) { const pg = creditPages()[pos.main]; screen.text(pg.title, pg.body); return; }
    if (col === 0) { screen.bio(D.icons[n], st.name || D.names[n], st.section, (x && x.bio) || ''); return; }
    if (!x) { screen.slate(`${st.name || D.names[n]}\nP0${col}: nothing here yet`); return; }
    const list = items(n, col, L), item = list[pos[L]];
    if (L === 'writing' || x.kind === 'text') screen.text(item.title, item.body);
    else if (L === 'pictures' || x.kind === 'deck') screen.image(item);
    else screen.video(item, pct);
  }

  function drillHint() {
    const x = cell(n, col), parts = [];
    parts.push(x.kind === 'video' ? '← → 10 seconds' : x.kind === 'text' ? '← → pages' : '← → slides');
    if (items(n, col, 'writing').length) parts.push('↑ writing');
    if (items(n, col, 'pictures').length) parts.push('↓ pictures');
    parts.push('red: back out');
    screen.hint(parts.join('    '));
  }

  // ---------------------------------------------------------------- presses
  function letter(b) {
    if (!isOpen) return;
    let ok = true, pct = null, wrapped = false;
    // Everything loops (Sean, 12/14): past the last page, project or student, round to the first, and back.
    const loop = (p, len) => {                 // p one step past the list? round to the other end
      if (p >= len) { wrapped = true; return 0; }
      if (p < 0) { wrapped = true; return len - 1; }
      return p;
    };
    if (inCredits) {
      if (b === 'L' || b === 'R') {
        const len = creditPages().length;
        if (len < 2) ok = false;
        else pos.main = loop(pos.main + (b === 'R' ? 1 : -1), len);
      } else if (b === 'G') pos.main = 0;
      else if (b === 'S') { closeCredits(); return; }
      else ok = false;
    } else if (level === 'HOVER') {
      if (b === 'L' || b === 'R') {
        col = loop(col + (b === 'R' ? 1 : -1), lastCol(n) + 1);
        pos = { main: 0, writing: 0, pictures: 0 };
      } else if (b === 'U' || b === 'D') {
        const step = b === 'D' ? 1 : -1;
        let i = n, k = 0;
        do {                                   // the next student with this project, round the class if need be
          i += step;
          if (i >= N) { i = 0; wrapped = true; }
          if (i < 0) { i = N - 1; wrapped = true; }
        } while (++k <= N && i !== n && (!filled(i, col)));
        if (i === n || k > N) { ok = false; wrapped = false; }
        else {
          const was = cell(n, col), now = cell(i, col);
          if (was && was.kind === 'video') pct = screen.position();
          let frac = 0;
          if (was && was.kind === 'deck' && was.slides.length > 1) frac = pos.main / (was.slides.length - 1);
          n = i;
          pos = { main: 0, writing: 0, pictures: 0 };
          if (now && now.kind === 'deck') pos.main = Math.round(frac * (now.slides.length - 1));
          if (now && now.kind === 'video' && pct === null) pct = 0;
        }
      } else if (b === 'G') {
        if (canDrill()) { level = 'INSIDE'; layer = 'main'; drillHint(); }
        else ok = false;
      } else if (b === 'S') { close(); return; }
    } else {                                           // DRILLED IN
      const x = cell(n, col);
      if (b === 'S') { level = 'HOVER'; layer = 'main'; }
      else if (b === 'G') {
        if (layer === 'main' && x.kind === 'video') screen.restart();
        else pos[layer] = 0;
      } else if (b === 'L' || b === 'R') {
        if (layer === 'main' && x.kind === 'video') ok = screen.seek(b === 'R' ? 10 : -10);
        else {
          const len = items(n, col, layer).length;
          if (len < 2) ok = false;
          else pos[layer] = loop(pos[layer] + (b === 'R' ? 1 : -1), len);
        }
      } else if (b === 'U') {
        if (layer === 'pictures') layer = 'main';
        else if (layer === 'main' && items(n, col, 'writing').length) { layer = 'writing'; pos.writing = 0; }
        else ok = false;
      } else if (b === 'D') {
        if (layer === 'writing') layer = 'main';
        else if (layer === 'main' && items(n, col, 'pictures').length) { layer = 'pictures'; pos.pictures = 0; }
        else ok = false;
      }
    }
    lastPress = !ok ? 'EDGE ' + PRESS[b] : wrapped ? 'LOOP ' + PRESS[b] : PRESS[b];
    if (!ok) crt.edge();
    else if (wrapped && crt.wrap) crt.wrap();
    show(pct);
    tellCRT();
  }

  function openCredits() {                       // from the INDEX screen's CREDITS line
    isOpen = true; inCredits = true; level = 'HOVER'; layer = 'main';
    pos = { main: 0, writing: 0, pictures: 0 };
    lastPress = 'GREEN'; shownKey = '';
    show(); tellCRT();
  }
  function closeCredits() {
    isOpen = false; inCredits = false; shownKey = '';
    screen.stop();
    crt.index();
  }
  function open(i) {
    isOpen = true; inCredits = false; n = i; col = 0; level = 'HOVER'; layer = 'main';
    pos = { main: 0, writing: 0, pictures: 0 };
    lastPress = 'GREEN'; shownKey = '';
    show(); tellCRT();
  }
  function close() {
    isOpen = false; shownKey = '';
    screen.stop();
    crt.roster();
  }

  return { open, openCredits, close, letter, get isOpen() { return isOpen; } };
}
