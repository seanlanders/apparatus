// pi-link.js: screen 1 on the Pi (screen1.html, opened full screen by apparatus_server.py).
// The same brain as the simulator (brain.js); here the presses come from the real Arduino and
// what the CRT should say goes back to it. ?video=vlc (BUILD B): videos play in VLC over the page.
(function () {
  const D = window.APPARATUS;
  const params = new URLSearchParams(location.search);
  const post = (path, body) => fetch(path, { method: 'POST', body }).catch(() => {});

  // BUILD B: VLC, run by the server; we keep its position fresh for the same-moment trick
  let vlcState = { playing: false, pos: 0, len: 0 };
  const vlc = params.get('video') === 'vlc' ? {
    play: (src, pct) => post('/vlc', JSON.stringify({ cmd: 'play', src, pct })),
    stop: () => post('/vlc', JSON.stringify({ cmd: 'stop' })),
    seek: (dt) => post('/vlc', JSON.stringify({ cmd: 'seek', dt })),
    restart: () => post('/vlc', JSON.stringify({ cmd: 'restart' })),
    position: () => vlcState.pos,
    duration: () => vlcState.len,
  } : null;
  if (vlc) setInterval(() => fetch('/vlc').then((r) => r.json()).then((s) => { vlcState = s; }).catch(() => {}), 300);

  const screen = makeScreen1(document.body, D, vlc);
  const fit = () => {
    const w = Math.min(innerWidth, innerHeight * 16 / 9);
    screen.fit((innerWidth - w) / 2, (innerHeight - w * 9 / 16) / 2, w);
  };
  addEventListener('resize', fit);
  fit();

  // The CRT: send only what changed (every character takes 5 ms to reach it)
  let shownN = null, shown = [];
  const crt = {
    opened(n, lines) {
      const out = [];
      if (n !== shownN) {
        out.push('N' + n);                             // N<n>: student n; NC: the credits
        const sec = n === 'C' ? '' : (D.students[n] || {}).section;
        if (sec) out.push('T5:' + sec);
        shown = [];
        shownN = n;
      }
      lines.forEach((t, k) => { if (shown[k] !== t) out.push(`T${k}:${t}`); });
      shown = lines.slice();
      if (out.length) post('/crt', out.join('\n'));
    },
    roster() { shownN = null; shown = []; post('/crt', 'R'); },
    index() { shownN = null; shown = []; post('/crt', 'I'); },
    edge() { post('/crt', 'E'); },
    wrap() { post('/crt', 'W'); },
  };
  const brain = makeBrain(D, screen, crt);

  // Presses from the Arduino
  const es = new EventSource('/events');
  es.onmessage = (e) => {
    const m = e.data.trim().toUpperCase();
    if (/^O\d+$/.test(m)) brain.open(Number(m.slice(1)));
    else if (m === 'OC') brain.openCredits();          // CREDITS, from the index
    else if (m.length === 1 && 'UDLRGS'.includes(m)) brain.letter(m);
    else if (m === 'LOST') screen.slate('lost the Arduino\nreplug it and restart apparatus_server.py');
  };

  // A keyboard on the Pi: act as the Arduino's controls (it echoes them back as presses)
  const KEYS = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R',
    Enter: 'G', g: 'G', G: 'G', Backspace: 'S', r: 'S', R: 'S' };
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;      // the browser's (Ctrl+Shift+R reloads)
    const b = KEYS[e.key];
    if (b && !e.repeat) { post('/crt', 'K' + b); e.preventDefault(); }
  });

  post('/crt', 'R');                       // start on the roster
})();
