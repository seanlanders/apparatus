// screen1.js: screen 1 as a page (the simulator's left half; on the Pi, the whole screen).
// It shows one thing at a time: a video, a slide or picture, a page of writing, the bio page
// (P00), or a slate. It doesn't decide anything: brain.js tells it what to show.
// Laid out at 1920 x 1080; fit() scales it into whatever box it's given.

// ext (optional): an outside video player with play(src, pct), stop(), seek(dt), restart(),
// position(), duration(): on the Pi's BUILD B, VLC full screen over this page (pi-link.js).
function makeScreen1(host, D, ext = null) {
  const root = document.createElement('div');
  root.className = 's1';
  root.innerHTML =
    '<video class="s1-layer s1-video" playsinline loop></video>' +
    '<img class="s1-layer s1-img" alt="">' +
    '<div class="s1-layer s1-bio"><canvas class="s1-icon" width="28" height="21"></canvas>' +
    '<div class="s1-bio-text"><div class="s1-name"></div><div class="s1-sec"></div><div class="s1-bio-body"></div></div></div>' +
    '<div class="s1-layer s1-text"><div class="s1-title"></div><div class="s1-text-body"></div></div>' +
    '<div class="s1-layer s1-slate"></div>' +
    '<div class="s1-toast"></div>';
  host.appendChild(root);
  const $ = (c) => root.querySelector(c);
  const vid = $('.s1-video'), img = $('.s1-img'), bio = $('.s1-bio'), txt = $('.s1-text'), slate = $('.s1-slate');
  const toast = $('.s1-toast');
  const layers = [vid, img, bio, txt, slate];
  let toastTimer = null;

  let extSrc = null;
  function only(el) {
    for (const l of layers) l.style.display = l === el ? '' : 'none';
    if (el !== vid && !vid.paused) vid.pause();
    if (ext && extSrc && el !== 'ext') { ext.stop(); extSrc = null; }   // anything else: VLC gets out of the way
  }
  only(null);

  // shrink a block's text until it fits its box
  function fitText(el, start, min) {
    let size = start;
    el.style.fontSize = size + 'px';
    while (el.scrollHeight > el.clientHeight + 2 && size > min) {
      size -= 2;
      el.style.fontSize = size + 'px';
    }
  }

  return {
    root,
    fit(x, y, w) {                       // put it at (x, y), w pixels wide
      root.style.left = x + 'px';
      root.style.top = y + 'px';
      root.style.transform = `scale(${w / 1920})`;
    },
    video(src, pct = null) {             // pct: 0-1 where to start; null = carry on if it's the same video
      if (ext) {
        for (const l of layers) l.style.display = 'none';
        if (src !== extSrc) { extSrc = src; ext.play(src, pct || 0); }
        else if (pct !== null) ext.play(src, pct);
        return;
      }
      only(vid);
      vid.onerror = () => this.slate("couldn't play\n" + decodeURIComponent(src.split('/').slice(-2).join('/')));
      if (vid.getAttribute('src') !== src) {
        vid.onloadedmetadata = () => {
          if (pct > 0 && isFinite(vid.duration)) vid.currentTime = pct * vid.duration;
          vid.play().catch(() => {});
        };
        vid.src = src;
      } else {
        if (pct !== null && isFinite(vid.duration)) vid.currentTime = pct * vid.duration;
        vid.play().catch(() => {});
      }
    },
    position() {
      if (ext) return ext.position();
      return vid.duration && isFinite(vid.duration) ? (vid.currentTime / vid.duration) % 1 : 0;
    },
    seek(dt) {                           // false at either end
      if (ext) {
        const len = ext.duration(), t = ext.position() * len + dt;
        if (!len || (t < 0 && t - dt < 0.5) || t > len) return false;
        ext.seek(dt);
        return true;
      }
      if (!vid.duration || !isFinite(vid.duration)) return false;
      const t = vid.currentTime + dt;
      if (t < 0 && vid.currentTime < 0.5) return false;
      if (t > vid.duration) return false;
      vid.currentTime = Math.max(0, t);
      return true;
    },
    restart() { if (ext) { ext.restart(); return; } vid.currentTime = 0; vid.play().catch(() => {}); },
    image(src) {
      only(img);
      img.onerror = () => this.slate("couldn't show\n" + decodeURIComponent(src.split('/').slice(-2).join('/')));
      if (img.getAttribute('src') !== src) img.src = src;
    },
    bio(iconBits, name, section, text) {
      only(bio);
      const c = $('.s1-icon').getContext('2d');
      c.fillStyle = '#000'; c.fillRect(0, 0, 28, 21);
      c.fillStyle = '#fff';
      for (let y = 0; y < 21; y++) for (let x = 0; x < 28; x++) {
        const cx = x + 2, cy = y + 2;
        if (iconBits[cy * 4 + (cx >> 3)] & (0x80 >> (cx & 7))) c.fillRect(x, y, 1, 1);
      }
      $('.s1-name').textContent = name;
      $('.s1-sec').textContent = section ? section + ' section' : '';
      const body = $('.s1-bio-body');
      body.textContent = text || 'No bio yet.';
      body.classList.toggle('none', !text);
      body.style.maxHeight = '620px';
      fitText(body, 32, 18);
    },
    text(title, body) {
      only(txt);
      $('.s1-title').textContent = title;
      $('.s1-text-body').textContent = body;
      fitText($('.s1-text-body'), 40, 24);
    },
    slate(msg) { only(slate); slate.textContent = msg; },
    hint(msg) {
      toast.textContent = msg;
      toast.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove('on'), 3200);
    },
    stop() {
      if (ext && extSrc) { ext.stop(); extSrc = null; }
      vid.pause(); vid.removeAttribute('src'); vid.load();
      img.removeAttribute('src');
      only(null);
      toast.classList.remove('on');
    },
  };
}
