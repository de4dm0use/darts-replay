const $ = (id) => document.getElementById(id);
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const colors = {
  Lime: '#c5fa49',
  White: '#ffffff',
  Red: '#ff636a',
  Orange: '#ffae49',
  Blue: '#52baff',
  Violet: '#ac89ff',
};

function draw(ctx, shape, scale) {
  const { type, points, color, size } = shape;
  const [a, b, c] = points;
  const end = points.at(-1);
  const line = size * scale;
  ctx.save();
  ctx.lineWidth = line;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.shadowBlur = scale * 2;
  ctx.shadowColor = 'rgba(0,0,0,.65)';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  if (type === 'circle') {
    ctx.beginPath();
    ctx.arc(a.x, a.y, dist(a, end), 0, Math.PI * 2);
  } else if (type === 'pen' || type === 'angle') {
    for (const p of points) ctx.lineTo(p.x, p.y);
    if (!b) ctx.lineTo(a.x + 0.1, a.y + 0.1);
  } else {
    ctx.lineTo(end.x, end.y);
    if (type === 'arrow') {
      const theta = Math.atan2(a.y - end.y, a.x - end.x);
      const len = Math.min(dist(a, end) * 0.55, line * 2.5 + scale * 9);
      for (const s of [1, -1]) {
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(
          end.x + len * Math.cos(theta + s * 0.54),
          end.y + len * Math.sin(theta + s * 0.54),
        );
      }
    }
  }
  ctx.stroke();
  if (type === 'angle') {
    for (const p of points) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, line / 2 + 2 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    if (c) {
      const first = Math.atan2(a.y - b.y, a.x - b.x);
      const delta = Math.atan2(c.y - b.y, c.x - b.x) - first;
      const theta = Math.atan2(Math.sin(delta), Math.cos(delta));
      const radius = Math.min(dist(a, b) * 0.55, dist(c, b) * 0.55, 32 * scale);
      ctx.beginPath();
      ctx.arc(b.x, b.y, radius, first, first + theta, theta < 0);
      ctx.stroke();
      const label = ((Math.abs(theta) * 180) / Math.PI).toFixed(1) + '°';
      ctx.font = '600 ' + 16 * scale + 'px Inter, sans-serif';
      const w = ctx.measureText(label).width + 12 * scale;
      const x = clamp(
        b.x + Math.cos(first + theta / 2) * (radius + 40 * scale) - w / 2,
        0,
        ctx.canvas.width - w,
      );
      const y = clamp(
        b.y + Math.sin(first + theta / 2) * (radius + 28 * scale),
        14 * scale,
        ctx.canvas.height - 14 * scale,
      );
      ctx.fillStyle = '#0d1015e8';
      ctx.fillRect(x, y - scale * 13, w, scale * 26);
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(label, x + 6 * scale, y);
    }
  }
  ctx.restore();
}

export function annotations({ pause, toggle, onchange }) {
  const canvas = $('drawing'),
    ctx = canvas.getContext('2d'),
    stage = $('stage'),
    surface = $('surface');
  const frames = new Map();
  let frame = 0,
    tool = 'pointer',
    color = colors.Lime,
    draft = null,
    gesture = null,
    playing = false;
  let zoom = 1,
    panX = 0,
    panY = 0,
    scale = 1;
  const position = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / rect.width, 0, 1) * canvas.width,
      y: clamp((e.clientY - rect.top) / rect.height, 0, 1) * canvas.height,
    };
  };
  function layout() {
    const cw = stage.clientWidth,
      ch = stage.clientHeight;
    const fit = Math.min(cw / canvas.width, ch / canvas.height) * zoom;
    const w = canvas.width * fit,
      h = canvas.height * fit;
    const dx = Math.max(0, (w - cw) / 2),
      dy = Math.max(0, (h - ch) / 2);
    panX = clamp(panX, -dx, dx);
    panY = clamp(panY, -dy, dy);
    Object.assign(surface.style, {
      width: w + 'px',
      height: h + 'px',
      transform: 'translate(-50%,-50%) translate(' + panX + 'px,' + panY + 'px)',
    });
    $('factor').textContent = zoom + '×';
    $('minus').disabled = zoom <= 1;
    $('plus').disabled = zoom >= 4;
    stage.classList.toggle('zoomed', zoom > 1);
  }
  new ResizeObserver(layout).observe(stage);
  function magnify(n) {
    panX *= n / zoom;
    panY *= n / zoom;
    zoom = n;
    layout();
  }
  $('minus').onclick = () => magnify(zoom - 0.5);
  $('plus').onclick = () => magnify(zoom + 0.5);
  $('factor').onclick = () => magnify(1);
  function repaint() {
    const list = frames.get(frame);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!playing) {
      for (const item of list || []) draw(ctx, item, scale);
      if (draft) draw(ctx, draft, scale);
    }
    $('undo').disabled = $('clear').disabled = playing || (!list?.length && !draft);
    $('hint').hidden = tool !== 'angle' || playing;
    $('hint').textContent =
      ['Tap the first point', 'Tap the vertex', 'Tap the last point'][draft?.points.length || 0] ||
      '';
  }
  function finish() {
    const list = frames.get(frame) || [];
    list.push(draft);
    frames.set(frame, list);
    draft = null;
    onchange();
  }
  function cancel() {
    draft = null;
    gesture = null;
    stage.classList.remove('busy');
  }
  function choose(t) {
    cancel();
    tool = t;
    for (const b of $('tools').children) b.setAttribute('aria-pressed', b.dataset.tool === t);
    stage.classList.toggle('active', tool !== 'pointer');
    if (tool !== 'pointer') pause();
    repaint();
  }
  for (const b of $('tools').children) b.onclick = () => choose(b.dataset.tool);
  for (const [name, value] of Object.entries(colors)) {
    const b = document.createElement('button');
    b.title = name;
    b.setAttribute('aria-label', name);
    b.style.setProperty('--color', value);
    b.setAttribute('aria-pressed', value === color);
    b.onclick = () => {
      color = value;
      for (const other of $('colors').children) other.setAttribute('aria-pressed', other === b);
    };
    $('colors').append(b);
  }
  $('size').oninput = () => {
    $('weight').textContent = $('size').value + ' px';
    $('size').style.setProperty('--portion', (($('size').value - 1) / 9) * 100 + '%');
  };
  $('undo').onclick = () => {
    if (draft) cancel();
    else {
      frames.get(frame)?.pop();
      if (!frames.get(frame)?.length) frames.delete(frame);
    }
    onchange();
    repaint();
  };
  $('clear').onclick = () => {
    cancel();
    frames.delete(frame);
    onchange();
    repaint();
  };
  canvas.onpointerdown = (e) => {
    if (gesture || !e.isPrimary || e.button !== 0) return;
    if (tool !== 'pointer') pause();
    canvas.setPointerCapture(e.pointerId);
    gesture = { id: e.pointerId, x: e.clientX, y: e.clientY, px: panX, py: panY };
    if (tool === 'pointer') return;
    stage.classList.add('busy');
    if (!draft) draft = { type: tool, color, points: [], size: Number($('size').value) };
    draft.points.push(position(e));
    repaint();
  };
  canvas.onpointermove = (e) => {
    if (gesture?.id !== e.pointerId) return;
    if (tool === 'pointer') {
      if (zoom > 1) {
        panX = gesture.px + e.clientX - gesture.x;
        panY = gesture.py + e.clientY - gesture.y;
        layout();
      }
      return;
    }
    const p = position(e);
    if (tool === 'angle') draft.points[draft.points.length - 1] = p;
    else if (tool === 'pen') draft.points.push(p);
    else draft.points[1] = p;
    repaint();
  };
  canvas.onpointerup = (e) => {
    if (gesture?.id !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y);
    canvas.onpointermove(e);
    gesture = null;
    stage.classList.remove('busy');
    if (tool === 'pointer') {
      if (moved < 6) toggle();
      return;
    }
    if (tool === 'angle') {
      if (draft.points.length === 3) finish();
    } else if (tool === 'pen' || moved > 2) finish();
    else draft = null;
    repaint();
  };
  canvas.onpointercancel = () => {
    cancel();
    repaint();
  };
  return {
    frames,
    choose,
    reset(width, height) {
      frames.clear();
      canvas.width = width;
      canvas.height = height;
      scale = Math.max(width, height) / 840;
      panX = panY = 0;
      magnify(1);
      choose('pointer');
    },
    show(index, active) {
      if (index === frame && playing === active) return;
      const paint = playing !== active || draft || frames.has(index) || frames.has(frame);
      frame = index;
      playing = active;
      cancel();
      if (paint) repaint();
    },
  };
}
