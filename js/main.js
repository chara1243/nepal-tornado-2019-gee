(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Scroll progress bar ---------- */
  const bar = document.getElementById('progress');
  const onScroll = () => {
    const h = document.documentElement;
    const max = h.scrollHeight - h.clientHeight;
    bar.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Reveal on scroll + counters ---------- */
  function animateCount(el) {
    const target = parseFloat(el.dataset.count);
    const dec = parseInt(el.dataset.decimals || '0', 10);
    const dur = reduceMotion ? 0 : 1600;
    const t0 = performance.now();
    const fmt = (v) => v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    (function step(t) {
      const p = dur ? Math.min((t - t0) / dur, 1) : 1;
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(target * eased);
      if (p < 1) requestAnimationFrame(step);
    })(t0);
  }

  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      const num = e.target.querySelector('[data-count]');
      if (num) animateCount(num);
      io.unobserve(e.target);
    });
  }, { threshold: 0.15 });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  /* ---------- Hero vortex canvas ---------- */
  const canvas = document.getElementById('vortex');
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, particles = [];

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = W < 700 ? 140 : 260;
    particles = Array.from({ length: count }, () => ({
      a: Math.random() * Math.PI * 2,
      t: Math.random(),                 // 0 = ground, 1 = top of funnel
      s: 0.6 + Math.random() * 1.4,
      r: 0.6 + Math.random() * 1.8
    }));
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, base = H * 0.88, height = H * 0.74;
    const minR = 6, maxR = Math.min(W * 0.28, 260);
    for (const p of particles) {
      const radius = minR + Math.pow(p.t, 1.6) * maxR;
      const x = cx + Math.cos(p.a) * radius + Math.sin(p.t * 6 + p.a) * 3;
      const y = base - p.t * height + Math.sin(p.a) * radius * 0.22;
      const alpha = 0.15 + (1 - p.t) * 0.55;
      ctx.beginPath();
      ctx.fillStyle = `rgba(${200 + p.t * 55 | 0}, ${210 - p.t * 60 | 0}, 255, ${alpha})`;
      ctx.arc(x, y, p.r, 0, Math.PI * 2);
      ctx.fill();
      if (!reduceMotion) {
        p.a += (0.012 * p.s) / (0.25 + p.t);
        p.t += 0.0006 * p.s;
        if (p.t > 1) { p.t = 0; p.a = Math.random() * Math.PI * 2; }
      }
    }
    if (!reduceMotion) requestAnimationFrame(draw);
  }
  window.addEventListener('resize', () => { resize(); if (reduceMotion) draw(); });
  resize(); draw();

  /* ---------- Track data (from the report table used in the GEE script) ---------- */
  const names = ['Sokhuwa-Parsauni', 'Patani', 'Bahuari', 'Dokala', 'Jagannathpur', 'Sukhchaina',
                 'Chainpur', 'Katti', 'Bhaluhi', 'Bharauliya', 'Purainiya', 'Balirampur',
                 'Rampurwa', 'Telgai', 'Bairiya'];
  const coords = [
    [84.7897, 27.1511], [84.8201, 27.1154], [84.8346, 27.1084], [84.8486, 27.0914],
    [84.8773, 27.0751], [84.9059, 27.0602], [84.9257, 27.0537], [84.9379, 27.0402],
    [84.9421, 27.0273], [84.9495, 27.0121], [84.9626, 27.0004], [84.9972, 26.9790],
    [85.0096, 26.9667], [85.0317, 26.9451], [85.0933, 26.8782]
  ];
  const sections = [
    { len: 4.9, b: 'S40°E' }, { len: 1.6, b: 'S64°E' }, { len: 2.3, b: 'S39°E' },
    { len: 3.4, b: 'S60°E' }, { len: 3.3, b: 'S63°E' }, { len: 2.1, b: 'S72°E' },
    { len: 2.0, b: 'S41°E' }, { len: 1.5, b: 'S18°E' }, { len: 1.8, b: 'S26°E' },
    { len: 1.8, b: 'S48°E' }, { len: 4.2, b: 'S59°E' }, { len: 2.1, b: 'S39°E' },
    { len: 3.0, b: 'S50°E' }, { len: 9.6, b: 'S42°E' }
  ];
  const villages = [
    { i: 4,  name: 'Jagannathpur',    district: 'Parsa', note: 'Start of major damage',  time: '7:20 PM', deaths: 0 },
    { i: 6,  name: 'Chainpur',        district: 'Bara',  note: 'CCTV confirmed',          time: '7:30 PM', deaths: 0 },
    { i: 9,  name: 'Bharauliya',      district: 'Bara',  note: 'Cyclonic pattern',        time: '7:35 PM', deaths: 0 },
    { i: 10, name: 'Purainiya/Pheta', district: 'Bara',  note: 'Deadliest area (EF3)',    time: '7:40 PM', deaths: 26 },
    { i: 12, name: 'Rampurwa',        district: 'Bara',  note: 'Severe damage',           time: '7:50 PM', deaths: 0 },
    { i: 13, name: 'Telgai',          district: 'Bara',  note: 'Near end of track',       time: '8:00 PM', deaths: 0 },
    { i: 14, name: 'Bairiya',         district: 'Bara',  note: 'End of track',            time: '8:15 PM', deaths: 0 }
  ];

  /* ---------- Section table ---------- */
  const tbody = document.getElementById('sectionRows');
  sections.forEach((s, k) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>S${k + 1}</td><td>${names[k]} → ${names[k + 1]}</td><td>${s.len.toFixed(1)}</td><td>${s.b}</td>`;
    tbody.appendChild(tr);
  });

  /* ---------- Animated SVG track ---------- */
  const svg = document.getElementById('trackSvg');
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (tag, attrs = {}) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    return el;
  };

  const lons = coords.map((c) => c[0]), lats = coords.map((c) => c[1]);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const cosLat = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
  const pad = 70, VW = 760, VH = 700;
  const k = Math.min((VW - 2 * pad) / ((maxLon - minLon) * cosLat), (VH - 2 * pad) / (maxLat - minLat));
  const proj = ([lon, lat]) => [
    pad + (lon - minLon) * cosLat * k,
    pad + (maxLat - lat) * k
  ];
  const pts = coords.map(proj);

  // background grid
  const grid = mk('g', { class: 'grid' });
  for (let x = pad; x <= VW - pad; x += 80) grid.appendChild(mk('line', { x1: x, y1: pad / 2, x2: x, y2: VH - pad / 2 }));
  for (let y = pad; y <= VH - pad; y += 80) grid.appendChild(mk('line', { x1: pad / 2, y1: y, x2: VW - pad / 2, y2: y }));
  svg.appendChild(grid);

  const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  svg.appendChild(mk('path', { class: 'halo', d }));
  const path = mk('path', { class: 'path', d });
  svg.appendChild(path);

  pts.forEach((p, i) => svg.appendChild(mk('circle', { class: 'node', cx: p[0], cy: p[1], r: 4 })));

  const info = document.getElementById('villageInfo');
  const showInfo = (v) => {
    info.innerHTML = `
      <h3>${v.name}</h3>
      <p><span class="tag">${v.district}</span> &nbsp; ${v.time} NPT</p>
      <p>${v.note}</p>
      <p>${v.deaths ? '<strong>' + v.deaths + ' deaths</strong> recorded here' : 'No deaths attributed to this point in the script data'}</p>`;
  };

  const villageEls = [];
  villages.forEach((v) => {
    const [x, y] = pts[v.i];
    const pulse = mk('circle', { class: 'pulse', cx: x, cy: y, r: 9 });
    const c = mk('circle', { class: 'village', cx: x, cy: y, r: 9, tabindex: 0, role: 'button', 'aria-label': v.name });
    const t = mk('text', { x: x + 14, y: y + 4, class: 'label-strong' });
    t.textContent = v.name;
    const title = mk('title'); title.textContent = `${v.name} (${v.district})`;
    c.appendChild(title);
    ['mouseenter', 'focus', 'click'].forEach((ev) => c.addEventListener(ev, () => showInfo(v)));
    svg.append(pulse, c, t);
    villageEls.push([c, pulse]);
  });

  // compass / scale hint
  const north = mk('text', { x: VW - 50, y: 40 }); north.textContent = 'N ↑';
  svg.appendChild(north);

  const len = path.getTotalLength();
  path.style.strokeDasharray = len;
  path.style.strokeDashoffset = len;

  function playTrack() {
    villageEls.forEach(([c, p]) => { c.classList.remove('show'); p.classList.remove('show'); });
    path.style.transition = 'none';
    path.style.strokeDashoffset = len;
    void path.getBoundingClientRect();            // force reflow
    path.style.transition = reduceMotion ? 'none' : '';
    path.style.strokeDashoffset = 0;
    const total = reduceMotion ? 0 : 4000;
    villages.forEach((v, idx) => {
      let before = 0;
      for (let j = 0; j < v.i; j++) before += Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]);
      const delay = reduceMotion ? 0 : (before / len) * total;
      setTimeout(() => { villageEls[idx][0].classList.add('show'); villageEls[idx][1].classList.add('show'); }, delay);
    });
  }

  const trackObs = new IntersectionObserver((es) => {
    if (es[0].isIntersecting) { playTrack(); trackObs.disconnect(); }
  }, { threshold: 0.3 });
  trackObs.observe(svg);
  document.getElementById('replay').addEventListener('click', playTrack);

  /* ---------- Copy button ---------- */
  const copyBtn = document.getElementById('copyBtn');
  copyBtn.addEventListener('click', async () => {
    const text = document.getElementById('codeBlock').innerText;
    try {
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = 'Copied ✓';
    } catch (_) {
      copyBtn.textContent = 'Press Ctrl+C';
    }
    setTimeout(() => (copyBtn.textContent = 'Copy'), 1800);
  });
})();
