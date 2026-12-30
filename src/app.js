import {
  createElement,
  Keyboard,
  Upload,
  Minus,
  Plus,
  Maximize,
  Minimize,
  Play,
  Pause,
  StepBack,
  StepForward,
  SkipBack,
  SkipForward,
  VolumeX,
  Volume2,
  ChevronDown,
  Repeat,
  Camera,
  Undo2,
  Trash2,
  MousePointer2,
  Pencil,
  Slash,
  MoveUpRight,
  Circle,
  DraftingCompass,
  X,
  LockKeyhole,
  RotateCcw,
  Ellipsis,
} from 'lucide';
import { constantTimes, frameAt, seekTime, timecode } from './timing.js';
import { annotations } from './drawing.js';

const $ = (id) => document.getElementById(id);
const icons = {
  Keyboard,
  Upload,
  Minus,
  Plus,
  Maximize,
  Play,
  StepBack,
  StepForward,
  SkipBack,
  SkipForward,
  VolumeX,
  ChevronDown,
  Repeat,
  Camera,
  Undo2,
  Trash2,
  MousePointer2,
  Pencil,
  Slash,
  MoveUpRight,
  Circle,
  DraftingCompass,
  X,
  LockKeyhole,
  RotateCcw,
  LoopPoint: [['path', { d: 'M5 4v16M5 12h15M15 7l5 5-5 5' }]],
};
const icon = (node) => createElement(node, { 'aria-hidden': 'true' });
for (const el of document.querySelectorAll('[data-icon]')) {
  el.replaceWith(icon(icons[el.dataset.icon]));
}
const video = $('video'),
  player = $('player'),
  timeline = $('timeline');
const film = document.createElement('canvas');
film.width = 2304;
film.height = 108;
const ctx = film.getContext('2d');
function renderFilm() {
  const strip = $('strip');
  const columns = strip.clientWidth < 530 ? 6 : 12;
  if (strip.width !== columns * 192) strip.width = columns * 192;
  const out = strip.getContext('2d');
  out.clearRect(0, 0, strip.width, strip.height);
  for (let i = 0; i < columns; i++) {
    const source = Math.floor((i * 12) / columns);
    out.drawImage(film, source * 192, 0, 192, 108, i * 192, 0, 192, 108);
  }
}
new ResizeObserver(renderFilm).observe($('strip'));
const modal = $('modal');
const hues = ['#61c3ff', '#c5fa49', '#ff9365', '#bd96ff', '#ff6695'];
const demoTimes = constantTimes(6, 60);
let pts = demoTimes,
  index = 163,
  duration = 6,
  markers = [],
  active = null,
  ready = false,
  playing = false;
let file = null,
  url = '',
  generation = 0,
  worker = null,
  sampler = null,
  noticeTimer;
let start = null,
  end = null,
  loop = false,
  rate = 0.5,
  raf = 0,
  manualClock = false,
  clockAt = 0,
  clockTime = 0;
let precision = 'exact',
  dirty = false;
const last = () => pts.length - 1;
const position = (t) => (t / duration) * 100 + '%';
const frameRatio = (i) => position(pts[i]);
const clampFrame = (i) => Math.max(0, Math.min(last(), i));
const drawing = annotations({
  pause,
  toggle,
  onchange() {
    dirty = true;
    paintPins();
  },
});
function notify(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => ($('toast').hidden = true), 3400);
}
function dialog(title, content) {
  pause();
  $('modalTitle').textContent = title;
  $('body').replaceChildren(content);
  if (!modal.open) modal.showModal();
}
function message(title, text) {
  const p = document.createElement('p');
  p.textContent = text;
  dialog(title, p);
}
$('close').onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target !== modal) return;
  const r = modal.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    modal.close();
};
$('shortcuts').onclick = () => dialog('Keyboard shortcuts', $('keys').content.cloneNode(true));
function setButton(id, svg, label, key = '') {
  const button = $(id);
  button.replaceChildren(icon(svg));
  button.setAttribute('aria-label', label);
  button.title = label + key;
}

function display(i, force = false) {
  i = clampFrame(i);
  if (i === index && !force) return;
  index = i;
  $('frame').textContent = i + 1;
  $('current').textContent = timecode(pts[i]);
  $('head').style.left = i === last() ? '100%' : frameRatio(i);
  timeline.setAttribute('aria-valuenow', i + 1);
  timeline.setAttribute('aria-valuetext', 'Frame ' + (i + 1) + ' of ' + pts.length);
  drawing.show(index, playing);
  const selected = markers.find((m) => m.frame === index);
  if (active !== selected) {
    active?.el.classList.remove('selected');
    active = selected;
    active?.el.classList.add('selected');
  }
}
function seek(i) {
  const t = seekTime(pts, clampFrame(i), duration);
  if (Math.abs(video.currentTime - t) > 0.000001) video.currentTime = t;
  display(i);
}
function pause() {
  if (!playing) return;
  const wasManual = manualClock;
  playing = false;
  manualClock = false;
  cancelAnimationFrame(raf);
  if (!wasManual) display(frameAt(pts, video.currentTime));
  video.pause();
  drawing.show(index, false);
  setButton('play', Play, 'Play', ' (Space)');
}
function jump(i) {
  if (!ready) return;
  pause();
  seek(clampFrame(i));
}
function advance() {
  if (!playing) return;
  let t = manualClock
    ? clockTime + ((performance.now() - clockAt) * rate) / 1000
    : video.currentTime;
  const stop = loop ? (pts[(end ?? last()) + 1] ?? duration) : duration;
  if (t >= stop || (!manualClock && video.ended)) {
    if (!loop) {
      pause();
      seek(last());
      return;
    }
    seek(start ?? 0);
    clockTime = t = video.currentTime;
    clockAt = performance.now();
    if (!manualClock && video.paused) video.play().catch(pause);
  }
  const frame = frameAt(pts, t);
  if (manualClock && frame !== index) seek(frame);
  else display(frame);
  raf = requestAnimationFrame(advance);
}
function toggle() {
  if (!ready) return;
  if (playing) {
    pause();
    return;
  }
  if (loop && (index < (start ?? 0) || index > (end ?? last()))) seek(start ?? 0);
  else if (index === last()) seek(loop ? (start ?? 0) : 0);
  drawing.choose('pointer');
  playing = true;
  drawing.show(index, true);
  setButton('play', Pause, 'Pause', ' (Space)');
  manualClock = rate < 0.25;
  if (manualClock) {
    clockTime = video.currentTime;
    clockAt = performance.now();
  } else {
    video.playbackRate = rate;
    const g = generation;
    video.play().catch(() => {
      if (g === generation && playing) {
        pause();
        notify('Playback paused. Tap play to try again.');
      }
    });
  }
  raf = requestAnimationFrame(advance);
}
video.addEventListener('pause', () => {
  if (playing && !manualClock && video.paused && !video.ended) pause();
});
$('play').onclick = toggle;
$('start').onclick = () => jump(0);
$('end').onclick = () => jump(last());
$('next').onclick = () => jump(index + 1);
$('prev').onclick = () => jump(index - 1);
$('speed').onchange = () => {
  const resume = playing;
  pause();
  rate = +$('speed').value;
  $('rate').textContent = rate + '×';
  if (resume) toggle();
};
$('audio').onclick = () => {
  video.muted = !video.muted;
  setButton('audio', video.muted ? VolumeX : Volume2, video.muted ? 'Unmute' : 'Mute');
};

function ruler() {
  const count = timeline.clientWidth < 475 ? 3 : 6;
  const pieces = document.createDocumentFragment();
  for (let i = 0; i <= count * 10; i++) {
    const x = i / (count * 10),
      tick = document.createElement('b');
    tick.style.left = x * 100 + '%';
    if (i % 10 === 0) {
      const label = document.createElement('span');
      label.textContent = timecode(x * duration, duration < count ? 2 : 0);
      label.style.left = tick.style.left;
      label.style.transform = 'translateX(' + (x === 0 ? 0 : x === 1 ? -100 : -50) + '%)';
      pieces.append(label);
      tick.className = 'major';
    }
    pieces.append(tick);
  }
  $('ruler').replaceChildren(pieces);
}
new ResizeObserver(ruler).observe(timeline);
function paintPins() {
  const pieces = document.createDocumentFragment();
  for (const m of markers) {
    const pin = document.createElement('span');
    pin.style.color = m.color;
    pin.style.left = frameRatio(m.frame);
    pieces.append(pin);
  }
  for (const i of drawing.frames.keys()) {
    const dot = document.createElement('b');
    dot.style.left = frameRatio(i);
    pieces.append(dot);
  }
  $('pins').replaceChildren(pieces);
}
function range() {
  $('loop').setAttribute('aria-pressed', loop);
  $('in').lastElementChild.textContent = start === null ? 'Set in' : timecode(pts[start], 2);
  $('out').lastElementChild.textContent = end === null ? 'Set out' : timecode(pts[end], 2);
  $('reset').hidden = start === null && end === null;
  $('reset').parentNode.classList.toggle('points', !$('reset').hidden);
  $('maskLeft').style.width = frameRatio(start ?? 0);
  $('maskRight').style.width = position(duration - (pts[(end ?? last()) + 1] ?? duration));
}
$('loop').onclick = () => {
  loop = !loop;
  range();
  if (loop && playing && index < (start ?? 0)) jump(start);
};
$('in').onclick = () => {
  pause();
  if (end !== null && index >= end) {
    notify('Set the start before the end.');
    return;
  }
  if (index === last()) {
    notify('Choose an earlier start frame.');
    return;
  }
  start = index;
  loop = true;
  range();
};
$('out').onclick = () => {
  pause();
  if (index <= (start ?? 0)) {
    notify('Set the end after the start.');
    return;
  }
  end = index;
  loop = true;
  range();
};
$('reset').onclick = () => {
  start = end = null;
  loop = false;
  range();
};
function scrub(e, snap = false) {
  const r = timeline.getBoundingClientRect();
  const t = ((e.clientX - r.left) / r.width) * duration;
  let i = frameAt(pts, t);
  if (snap) {
    let nearest = 7;
    for (const j of [...drawing.frames.keys(), ...markers.map((m) => m.frame)]) {
      const distance = (Math.abs(t - pts[j]) * r.width) / duration;
      if (distance < nearest) {
        i = j;
        nearest = distance;
      }
    }
  }
  jump(i);
}
let drag = null;
timeline.onpointerdown = (e) => {
  if (e.button !== 0 || !e.isPrimary) return;
  timeline.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX };
  scrub(e, true);
};
timeline.onpointermove = (e) => {
  if (drag?.id === e.pointerId && Math.abs(e.clientX - drag.x) > 1) scrub(e);
};
timeline.onpointerup = (e) => {
  if (drag?.id === e.pointerId) {
    scrub(e, Math.abs(e.clientX - drag.x) < 4);
    drag = null;
  }
};
timeline.onpointercancel = () => (drag = null);

function imageAtFrame() {
  const canvas = document.createElement('canvas');
  canvas.width = 176;
  canvas.height = 108;
  const c = canvas.getContext('2d');
  const s = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
  const w = video.videoWidth * s,
    h = video.videoHeight * s;
  c.drawImage(video, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas.toDataURL('image/jpeg', 0.85);
}
function renderMarkers() {
  $('count').textContent = markers.length;
  $('markers').replaceChildren();
  markers.sort((a, b) => a.frame - b.frame);
  if (!markers.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Pause on a key moment and tap Add marker to find it again.';
    $('markers').append(empty);
  }
  for (const m of markers) {
    const row = (m.el = document.createElement('div'));
    row.className = 'entry';
    row.style.setProperty('--color', m.color);
    const jumpButton = document.createElement('button');
    jumpButton.className = 'jump';
    const thumb = new Image();
    thumb.src = m.img;
    thumb.alt = '';
    thumb.className = 'thumb';
    const label = document.createElement('span');
    label.className = 'label';
    const title = document.createElement('span');
    title.textContent = m.name;
    const stamp = document.createElement('small');
    stamp.textContent = timecode(pts[m.frame]);
    label.append(title, stamp);
    jumpButton.append(thumb, label);
    jumpButton.title = m.notes || 'Jump to frame ' + (m.frame + 1);
    jumpButton.onclick = () => {
      jump(m.frame);
      if ($('stage').getBoundingClientRect().top < 0) player.scrollIntoView({ block: 'start' });
    };
    const edit = document.createElement('button');
    edit.className = 'edit';
    edit.append(icon(Ellipsis));
    edit.title = 'Edit ' + m.name;
    edit.setAttribute('aria-label', edit.title);
    edit.onclick = () => editMarker(m);
    row.append(jumpButton, edit);
    $('markers').append(row);
  }
  active = null;
  display(index, true);
  paintPins();
}
function editMarker(m) {
  if (!ready) return;
  pause();
  const frame = m?.frame ?? index;
  dialog(m ? 'Edit marker' : 'Add marker', $('markerForm').content.cloneNode(true));
  const form = $('body').querySelector('form'),
    name = form.elements.name,
    notes = form.elements.notes;
  $('stamp').textContent = 'Frame ' + (frame + 1) + ' · ' + timecode(pts[frame]);
  name.value = m?.name ?? 'Marker ' + (markers.length + 1);
  name.focus();
  name.select();
  notes.value = m?.notes || '';
  $('delete').hidden = !m;
  $('delete').onclick = () => {
    markers = markers.filter((v) => v !== m);
    dirty = true;
    renderMarkers();
    modal.close();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!name.value.trim()) {
      name.focus();
      return;
    }
    if (!m) {
      const g = generation;
      if (video.seeking) await settled();
      if (g !== generation || !modal.open) return;
      m = { frame, color: hues[markers.length % hues.length], img: imageAtFrame() };
      markers.push(m);
    }
    m.name = name.value.trim();
    m.notes = notes.value.trim();
    dirty = true;
    renderMarkers();
    modal.close();
    $('markers').scrollTop =
      m.el.getBoundingClientRect().top -
      $('markers').getBoundingClientRect().top +
      $('markers').scrollTop;
  };
}
$('add').onclick = () => editMarker();
function settled() {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener('seeked', done);
      resolve();
    };
    const timer = setTimeout(done, 2500);
    video.addEventListener('seeked', done);
  });
}
$('snapshot').onclick = async () => {
  if (!ready) return;
  pause();
  const g = generation;
  if (video.seeking) await settled();
  if (g !== generation || video.seeking || playing) {
    notify('Wait for the frame to load, then try again.');
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const c = canvas.getContext('2d');
  c.drawImage(video, 0, 0);
  c.drawImage($('drawing'), 0, 0);
  const name = 'DartReplay-frame-' + (index + 1) + '.png';
  canvas.toBlob((blob) => {
    if (!blob) {
      notify('Could not save this frame.');
      return;
    }
    const a = document.createElement('a');
    a.download = name;
    a.href = URL.createObjectURL(blob);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
};

function showTiming() {
  $('total').textContent = pts.length;
  timeline.setAttribute('aria-valuemax', pts.length);
  $('duration').textContent = timecode(duration);
  const fps = Number((pts.length / duration).toFixed(2));
  $('fps').textContent =
    precision === 'indexing' ? 'Indexing…' : (precision === 'exact' ? '' : '≈ ') + fps + ' fps';
  $('fps').dataset.timing = precision;
  ruler();
  range();
}
function replaceTimes(times, mode) {
  const remap = (i) => (i === null ? null : frameAt(times, pts[i]));
  start = remap(start);
  end = remap(end);
  if (start !== null && end !== null && start >= end) start = end = null;
  for (const m of markers) m.frame = remap(m.frame);
  const old = [...drawing.frames.entries()];
  drawing.frames.clear();
  for (const [i, shapes] of old) {
    const j = remap(i);
    drawing.frames.set(j, [...(drawing.frames.get(j) || []), ...shapes]);
  }
  precision = mode;
  pts = times;
  display(frameAt(times, video.currentTime), true);
  showTiming();
  renderMarkers();
}
$('fps').onclick = () => {
  if (precision === 'indexing') {
    notify('Reading frame timestamps on this device…');
    return;
  }
  if (precision === 'exact') {
    message(
      'Frame timing',
      pts.length +
        ' frames · ' +
        timecode(duration) +
        ' · ' +
        (pts.length / duration).toFixed(2) +
        ' fps on average. Stepping follows the video’s frame timestamps.',
    );
    return;
  }
  const form = document.createElement('form');
  form.innerHTML =
    '<p>Frame timestamps were unavailable. Set the recording rate to estimate each step.</p><label>Frames per second<input type="number" required min="1" max="480" step="any"></label><div class="actions row"><button class="primary">Apply</button></div>';
  const field = form.querySelector('input');
  field.value = Number((pts.length / duration).toFixed(2));
  form.onsubmit = (e) => {
    e.preventDefault();
    if (field.value * duration > 2000000) {
      notify('Use a shorter video for this rate.');
      return;
    }
    replaceTimes(constantTimes(duration, +field.value), 'estimate');
    modal.close();
  };
  dialog('Estimated timing', form);
};
function indexFile(input, g) {
  const done = (times) => {
    if (g !== generation) return;
    worker?.terminate();
    worker = null;
    if (times?.length) replaceTimes(times, 'exact');
    else {
      precision = 'estimate';
      showTiming();
      notify('Frame rate estimated. Tap the fps number to adjust it.');
    }
  };
  try {
    worker = new Worker(new URL('./indexer.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => done(e.data);
    worker.onerror = () => done(null);
    worker.postMessage({ file: input, duration });
  } catch {
    done(null);
  }
}
function thumbnails(g) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  renderFilm();
  if (!file) {
    const image = new Image();
    image.onload = () => {
      if (g === generation) {
        ctx.drawImage(image, 0, 0);
        renderFilm();
      }
    };
    image.src = 'assets/timeline.jpg';
    return;
  }
  let n = 0;
  const v = (sampler = document.createElement('video'));
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  const next = () => (v.currentTime = (duration * (n + 0.5)) / 12);
  v.onloadedmetadata = next;
  // WebKit needs an attached video and a paint before canvas capture.
  v.onseeked = () =>
    requestAnimationFrame(() => {
      if (g !== generation || v !== sampler || !v.videoWidth) return;
      const w = v.videoWidth,
        h = v.videoHeight,
        s = Math.max(192 / w, 108 / h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(n * 192, 0, 192, 108);
      ctx.clip();
      ctx.drawImage(v, n * 192 + (192 - w * s) / 2, (108 - h * s) / 2, w * s, h * s);
      ctx.restore();
      renderFilm();
      if (++n < 12) next();
      else stopSampler();
    });
  v.setAttribute('aria-hidden', 'true');
  v.style.cssText =
    'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.001;pointer-events:none';
  document.body.append(v);
  v.onerror = () => {
    if (v === sampler) stopSampler();
  };
  v.src = URL.createObjectURL(file);
}
function stopSampler() {
  if (!sampler) return;
  sampler.onloadedmetadata = sampler.onseeked = null;
  URL.revokeObjectURL(sampler.src);
  sampler.removeAttribute('src');
  sampler.load();
  sampler.remove();
  sampler = null;
}
function openVideo(input) {
  if (dirty && !confirm('Opening another video clears the current drawings and markers. Continue?'))
    return;
  const g = ++generation;
  pause();
  ready = false;
  dirty = false;
  worker?.terminate();
  worker = null;
  stopSampler();
  $('loading').textContent = 'Opening video…';
  if (file) URL.revokeObjectURL(url);
  file = input;
  url = input ? URL.createObjectURL(input) : 'assets/treble-20.mp4';
  $('demo').hidden = !file;
  $('clip').classList.toggle('demo', !input);
  $('clip').querySelector('span').textContent = file?.name || 'Demo video';
  if (file) video.removeAttribute('poster');
  else video.poster = 'assets/poster.jpg';
  $('loading').hidden = false;
  $('audio').hidden = !file;
  video.muted = true;
  setButton('audio', VolumeX, 'Unmute');
  $('speed').value = file ? '1' : '.5';
  rate = Number($('speed').value);
  $('rate').textContent = rate + '×';
  start = end = null;
  loop = false;
  markers = file
    ? []
    : [60, 163, 265].map((frame, i) => ({
        frame,
        img: 'assets/impact-' + frame + '.jpg',
        color: hues[i],
        name: ['First dart', 'Second dart', 'Third dart'][i],
      }));
  video.onerror = () => {
    if (g !== generation) return;
    $('loading').hidden = true;
    if (file) {
      openVideo(null);
      message(
        'Couldn’t open this recording',
        'Choose a video your browser can play. An MP4 with H.264 video works on most phones and computers.',
      );
    } else {
      $('loading').hidden = false;
      $('loading').textContent = 'Demo unavailable. Open a video to begin.';
    }
  };
  video.onloadedmetadata = () => {
    if (g !== generation) return;
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0) {
      video.onerror();
      return;
    }
    duration = file ? video.duration : 6;
    precision = file ? 'indexing' : 'exact';
    pts = file ? constantTimes(duration, Math.min(30, 1500000 / duration)) : demoTimes;
    $('stage').classList.toggle('portrait', video.videoHeight > video.videoWidth);
    drawing.reset(video.videoWidth, video.videoHeight);
    showTiming();
    ready = true;
    index = file ? 0 : 163;
    renderMarkers();
    if (!file) seek(index);
    if (file) {
      indexFile(file, g);
      video.addEventListener(
        'loadeddata',
        () => {
          if (g === generation) thumbnails(g);
        },
        { once: true },
      );
    } else thumbnails(g);
    $('loading').hidden = true;
  };
  video.src = url;
  video.load();
}
$('open').onclick = () => {
  pause();
  $('file').click();
};
$('file').onchange = (e) => {
  const input = e.target.files[0];
  if (input) openVideo(input);
  e.target.value = '';
};
$('demo').onclick = () => openVideo(null);
let over = 0;
window.ondragenter = (e) => {
  if (e.dataTransfer.types.includes('Files')) {
    over++;
    $('drop').hidden = false;
  }
};
window.ondragleave = () => {
  if (--over <= 0) {
    over = 0;
    $('drop').hidden = true;
  }
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = (e) => {
  e.preventDefault();
  over = 0;
  $('drop').hidden = true;
  if (e.dataTransfer.files[0] && !modal.open) openVideo(e.dataTransfer.files[0]);
};

function widen(enabled) {
  player.classList.toggle('wide', enabled);
  document.body.classList.toggle('wide', enabled);
  setButton(
    'expand',
    enabled ? Minimize : Maximize,
    enabled ? 'Exit fullscreen' : 'Fullscreen',
    ' (F)',
  );
}
$('expand').onclick = async () => {
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return;
  }
  const expand = !player.classList.contains('wide');
  widen(expand);
  if (expand && document.fullscreenEnabled)
    try {
      await player.requestFullscreen();
    } catch {
      /* The fixed player still fills the viewport. */
    }
};
document.onfullscreenchange = () => widen(Boolean(document.fullscreenElement));
window.addEventListener('keydown', (e) => {
  if (modal.open || e.altKey) return;
  const key = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) {
    if (key === 'z') {
      e.preventDefault();
      $('undo').click();
    }
    return;
  }
  if (key === 'escape') {
    if (player.classList.contains('wide')) widen(false);
    else drawing.choose('pointer');
    return;
  }
  if (
    e.target.matches('input,select') &&
    ['arrowleft', 'arrowright', 'arrowdown', 'arrowup', 'home', 'end', ' '].includes(key)
  )
    return;
  if (key === 'arrowleft' || key === 'arrowright') {
    e.preventDefault();
    jump(index + (key === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 10 : 1));
    return;
  }
  const id = {
    ' ': 'play',
    m: 'add',
    s: 'snapshot',
    f: 'expand',
    i: 'in',
    o: 'out',
    l: 'loop',
    home: 'start',
    end: 'end',
    '?': 'shortcuts',
  }[key];
  if (id) {
    e.preventDefault();
    if (!e.repeat) $(id).click();
  }
});
openVideo(null);
