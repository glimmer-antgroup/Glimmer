(() => {
  'use strict';

  const section = document.querySelector('#imagination .imagination');
  const cover = document.getElementById('cover');
  const glow = cover.querySelector('.pointer-glow');
  const title = document.getElementById('imagination-question');
  const name = section.querySelector('.glimmer-name');
  const canvas = section.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = matchMedia('(forced-colors: active)');
  const pointer = { x: .5, y: .65, strength: 0, active: false };
  const input = { x: 0, y: 0, pending: false };
  const trail = Array.from({ length: 32 }, () => ({ x: 0, y: 0, t: 0 }));
  const halo = [[58, .016], [34, .023], [17, .035], [8, .055], [3, .13], [1, .52]];
  let width, height, ink, columns, step, frame, last, bounds, origin;
  let visible = false, running = false;
  let time = 0, headIndex = 0, length = 0;
  const intervals = new Float32Array(96);
  let quality = 0, samples = 0, stable = 0;

  // Stable positions keep the dust intact across resizes and reduced-motion changes.
  let seed = 284;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const particles = Array.from({ length: 1400 }, (_, i) => ({
    x: random(), y: random(), drift: .002 + .012 * random(),
    phase: random() * 2 * Math.PI, size: .4 + 1.5 * random() ** 4,
    spread: (random() + random() + random() - 1.5) * .23, dust: i % 3 !== 0
  }));

  // The lens glow is rasterized once, then tinted by its local ribbon.
  function star(rgb) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 96;
    const g = tile.getContext('2d');
    g.translate(48, 48);
    const halo = g.createRadialGradient(0, 0, 0, 0, 0, 48);
    halo.addColorStop(0, '#fff');
    halo.addColorStop(.04, 'rgba(' + rgb + ',.94)');
    halo.addColorStop(.19, 'rgba(' + rgb + ',.22)');
    halo.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = halo;
    g.fillRect(-48, -48, 96, 96);
    g.fillStyle = '#faffff';
    g.beginPath();
    g.moveTo(-46, 0);
    g.bezierCurveTo(-3, -.7, -.9, -1, 0, -34);
    g.bezierCurveTo(.9, -1, 3, -.7, 46, 0);
    g.bezierCurveTo(3, .7, .9, 1, 0, 34);
    g.bezierCurveTo(-.9, 1, -3, .7, -46, 0);
    g.fill();
    return tile;
  }
  const stars = [star('70,255,192'), star('124,227,255'), star('189,142,255')];
  const spark = (x, y, size, light) => {
    ctx.globalAlpha = light;
    ctx.drawImage(stars[Math.floor(x * 3)], x * width - size / 2, y - size / 2, size, size);
  };

  // Samples across two sheets of light. Signed widths make the edges trade
  // places at a fold. Reuse the geometry for the filaments, glow and dust.
  function surface(t, dt) {
    const range = Math.min(9, width / 110);
    const ease = 1 - Math.exp(-dt / .045);
    const fold = .72 * Math.sin(t * .33) - 1.02;
    const fan = .6 * Math.cos(t * .41);
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i];
      const { x, side, edge } = c;
      const sway = .072 * Math.sin(17 * x - t * .46) + .041 * Math.sin(22 * x + t * .31);
      const resting = .817 - .191 * side - .135 * edge + (.18 + .82 * side) * sway;
      // Ease each strand's displacement in time. The tip itself never lags behind.
      const distance = (x - pointer.x) * range;
      const pull = pointer.strength * Math.exp(-distance * distance);
      const lift = pull * (.12 + .88 * side) * Math.max(-.155, Math.min(.115, .53 * (pointer.y - resting) - .04));
      c.lift += (lift - c.lift) * ease;
      c.base = height * (resting + c.lift);
      c.fold = height * (.036 + .14 * side) * Math.sin(14 * x + fold);
      c.twist = height * (.035 + .075 * side) * Math.cos(10 * x - t * .37);
      c.back = height * (.82 - .18 * side - .19 * edge + side * (.118 * Math.cos(13 * x + t * .33) + .58 * c.lift));
      c.fan = height * (.066 + .12 * side) * Math.sin(9 * x - fan);
    }
  }
  function spine(x) {
    const pos = x * (columns.length - 1);
    const i = Math.min(Math.floor(pos), columns.length - 2);
    return columns[i].base + (columns[i + 1].base - columns[i].base) * (pos - i);
  }
  function trace(f, back, weight, alpha) {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = weight;
    ctx.beginPath();
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i];
      const y = back ? c.back + c.fan * f : c.base + c.fold * f + c.twist * f * f;
      ctx.lineTo(i * step, y);
    }
    ctx.stroke();
  }

  // One sample per displayed frame. A time window keeps the same decay at 60 or 144 Hz.
  function remember(x, y) {
    const prev = trail[headIndex];
    if (length && time - prev.t > .08) length = 0;
    if (length && prev.x === x && prev.y === y) {
      prev.t = time;
      return;
    }
    headIndex = (headIndex + 1) % trail.length;
    const point = trail[headIndex];
    point.x = x;
    point.y = y;
    point.t = time;
    length = Math.min(trail.length, length + 1);
  }

  function drawPointer(scale) {
    const { x, y, strength } = pointer;
    if (strength < .005) return;
    const sy = spine(x);
    spark(x, sy, 67 * scale, .94 * strength);
    for (let k = -6; k <= 6; k++) {
      const px = x + k * 8 / width;
      if (px < 0 || px >= 1) continue;
      spark(px, spine(px), 36 * scale, .29 * strength * (1 - Math.abs(k) / 7));
    }

    // Join consecutive midpoints with a tangent-continuous, tapered stroke.
    let a = trail[headIndex];
    let sx = a.x, sy0 = a.y;
    for (let i = 1; i < length; i++) {
      const b = trail[(headIndex + trail.length - i) % trail.length];
      const fade = 1 - (time - b.t) / .135;
      if (fade <= 0) { length = i; break; }
      const light = fade * fade * strength;
      const ex = (a.x + b.x) * .5, ey = (a.y + b.y) * .5;
      ctx.globalAlpha = light * .83;
      ctx.lineWidth = 1.75 * fade;
      ctx.beginPath();
      ctx.moveTo(sx, sy0);
      ctx.quadraticCurveTo(a.x, a.y, ex, ey);
      ctx.stroke();
      if (i % 3 === 1) spark(b.x / width, b.y, 12 * scale, light * .8);
      a = b;
      sx = ex;
      sy0 = ey;
    }
    spark(x, y * height, 31 * scale, strength);
  }

  function draw(dt = 0) {
    if (!ctx || !width || !height) return;
    const t = time;
    const scale = Math.min(1.3, height / 260);
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = ctx.fillStyle = ink;
    surface(t, dt);
    // Thin peripheral details first when frames are missed. Keep the luminous core intact.
    const strands = 48 - 12 * quality;
    const boost = 74 / strands;
    for (let i = 0; i < strands / 2; i++) trace(4 * i / strands - 1, true, .72, .085 * boost);
    for (let i = 0; i < strands; i++) {
      const u = 2 * i / strands - 1;
      trace(u * Math.abs(u), false, .76, boost * (.059 + .032 * Math.cos(i * 1.71 + t * .6)));
    }
    for (const [lineWidth, opacity] of halo) trace(0, false, lineWidth * scale, opacity);
    trace(.89, false, .6, .26);
    trace(.32, true, .65, .22);

    const count = Math.round(Math.min(1120, width * .9) * (1 - quality * .25));
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const x = (p.x + t * p.drift * (p.dust ? 1 : .25)) % 1;
      const c = columns[Math.round(x * (columns.length - 1))];
      const y = p.dust ? spine(x) + height * p.spread + c.fold * .62 * Math.sin(p.phase + t * .18)
        : height * (p.y + .026 * Math.sin(t * .4 + p.phase));
      if (Math.abs(y / height - .23) < .126 && x > .035 && x < .965) continue;
      if (Math.abs(y / height - .56) < .184 && Math.abs(x - .5) < (width < 701 ? .29 : .17)) continue;
      const pulse = .58 + .37 * Math.sin(t * (1 + p.size * .37) + p.phase);
      const radius = p.size * Math.max(.78, scale);
      ctx.globalAlpha = pulse * (p.dust ? .78 : .58);
      ctx.fillRect(x * width, y, radius, radius);
      if (i % 37 === 0) spark(x, y, radius * 15, pulse);
    }
    // A comet travels under the lettering, carrying a short trail of light.
    const head = (t * .075 + .59) % 1.18;
    for (let i = 0; i < 32; i++) {
      const x = head - i * .0027;
      if (x < 0 || x >= 1) continue;
      const y = spine(x);
      const dim = Math.max(.08, Math.min(1, (y / height - .38) * 8));
      spark(x, y, (i ? 21 - i * .49 : 61) * scale, dim * (i ? .34 - i * .01 : 1));
    }
    spark(.185, height * (.48 + .04 * Math.cos(.4 * t)), 31 * scale, .62 + .25 * Math.sin(t));
    spark(.825, height * (.47 + .05 * Math.sin(.3 * t)), 36 * scale, .68 + .2 * Math.cos(t * 1.2));
    drawPointer(scale);
  }

  function resize() {
    clearPointer();
    width = section.clientWidth;
    height = section.clientHeight;
    title.style.removeProperty('font-size');
    const limit = width * (width < 701 ? .925 : .835);
    const actual = title.getBoundingClientRect().width;
    if (actual > limit) title.style.fontSize = parseFloat(getComputedStyle(title).fontSize) * limit / actual + 'px';
    if (!ctx || !width || !height) return;
    const density = Math.min(window.devicePixelRatio || 1, 2, 2240 / width, Math.sqrt(1100000 / (width * height)));
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ink = ctx.createLinearGradient(0, 0, width, 0);
    for (const [x, color] of [[0, '#38f7a5'], [.25, '#5aecc4'], [.49, '#56dff8'], [.71, '#7396ff'], [.91, '#b883ff'], [1, '#dfabff']]) {
      ink.addColorStop(x, color);
    }
    const n = Math.max(72, Math.min(216, Math.ceil(width / 11)));
    columns = Array.from({ length: n + 1 }, (_, i) => {
      const x = i / n;
      const side = 1 - Math.exp(-((x - .5) ** 4) * (width < 701 ? 105 : 470));
      return { x, side, edge: (2 * x - 1) ** 6, lift: 0 };
    });
    step = width / n;
    quality = samples = stable = 0;
    draw();
  }

  function applyInput(dt) {
    if (input.pending) {
      input.pending = false;
      if (!bounds) {
        bounds = section.getBoundingClientRect();
        origin = cover.getBoundingClientRect();
      }
      pointer.x = Math.min(.99999, Math.max(0, (input.x - bounds.left) / bounds.width));
      pointer.y = (input.y - bounds.top) / bounds.height;
      glow.style.transform = 'translate3d(' + (input.x - origin.left) + 'px,' +
        (input.y - origin.top) + 'px,0) translate(-50%,-50%)';
      if (!pointer.active) {
        pointer.active = true;
        length = 0;
        cover.classList.add('has-pointer');
      }
    }
    // Outside the artwork only the soft, full-cover light should follow the mouse.
    const y = pointer.y;
    const proximity = pointer.active ? Math.max(0, Math.min(1, y * 8, (1 - y) * 8)) : 0;
    pointer.strength += (proximity - pointer.strength) * (1 - Math.exp(-dt / (proximity ? .018 : .05)));
    if (proximity) remember(pointer.x * width, y * height);
    else length = 0;
  }

  // Use a window of frame times so one short refresh can't lower visual quality.
  function adapt(interval) {
    if (interval <= 0 || interval >= 100) return;
    intervals[samples++] = interval;
    if (samples < intervals.length) return;
    intervals.sort();
    samples = 0;
    const period = Math.min(1000 / 60, intervals[19]);
    if (intervals[79] > period * 1.6) {
      quality = Math.min(2, quality + 1);
      stable = 0;
    } else if (quality && intervals[92] < period * 1.4) {
      if (++stable === 8) {
        quality--;
        stable = 0;
      }
    } else stable = 0;
  }

  function tick(now) {
    const interval = now - last;
    last = now;
    const dt = Math.max(0, Math.min(.05, interval / 1000));
    time += dt;
    applyInput(dt);
    draw(dt);
    adapt(interval);
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    running = !!ctx && visible && !document.hidden && !reduced.matches && !contrast.matches;
    section.classList.toggle('is-moving', running);
    if (running) {
      samples = stable = 0;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else {
      clearPointer();
      if (columns) for (const c of columns) c.lift = 0;
      if (visible && !document.hidden) draw();
    }
  }
  function leave() {
    input.pending = pointer.active = false;
    cover.classList.remove('has-pointer');
  }
  function clearPointer() {
    leave();
    bounds = null;
    pointer.strength = 0;
    length = 0;
  }
  function track(e) {
    if (!running || e.pointerType === 'touch') return;
    input.x = e.clientX;
    input.y = e.clientY;
    input.pending = true;
  }
  cover.addEventListener('pointerenter', track, { passive: true });
  cover.addEventListener('pointermove', track, { passive: true });
  cover.addEventListener('pointerleave', leave);
  cover.addEventListener('pointercancel', clearPointer);
  window.addEventListener('blur', clearPointer);
  window.addEventListener('scroll', clearPointer, { passive: true });
  new ResizeObserver(() => { bounds = null; }).observe(cover);
  resize();
  // If the font is unavailable, keep the system font's original dot.
  document.fonts.load('610 64px "DM Sans"', 'Glimmer').then(faces => {
    if (faces.length) name.classList.add('has-type');
  }).catch(() => {});
  document.fonts.ready.then(resize);
  new ResizeObserver(resize).observe(section);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(section);
  reduced.addEventListener('change', sync);
  contrast.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
})();
