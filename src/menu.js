// =============================================================================
// menu.js: the menu screens
// =============================================================================
// Handles the intro, main menu, garage (pick a car), track select, records,
// settings and how-to-play screens. It only deals with the HTML buttons and
// text (the screens are written in index.html).
//
// It doesn't touch the 3D world directly. Instead main.js passes in an `api`
// object with functions like api.startRace() and api.previewSkin(id), and
// the menu calls those. Keeping them separate means each file stays simpler.
// =============================================================================
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const TAGS = {
  classic: 'The original midnight runner.', sports: 'Low, loud and razor sharp.', pickle: 'Briny. Bumpy. Unstoppable.',
  tutu: 'Pirouettes through every hairpin.', tophat: 'Racing, but make it formal.', wolf: 'Hunts after dark.',
  pirate: 'Sails on asphalt. Arr.', volt: 'Plugged into the grid.',
};

export function initMenu(api) {
  const root = $('menuRoot'), intro = $('intro'), hint = $('menuHint');
  const screens = { main: $('scrMain'), garage: $('scrGarage'), track: $('scrTrack'), records: $('scrRecords'), settings: $('scrSettings'), howto: $('scrHowto') };
  const HINTS = {
    main: '<kbd>&uarr;&darr;</kbd>Select<kbd>Enter</kbd>Confirm',
    garage: '', track: '',
    records: '<kbd>Esc</kbd>Back', howto: '<kbd>Esc</kbd>Back',
    settings: '<kbd>&uarr;&darr;</kbd>Option<kbd>&larr;&rarr;</kbd>Change<kbd>Esc</kbd>Back',
  };
  let cur = null, focus = 0, started = false, gIdx = 0, tIdx = 0, busy = false;
  const a = api.audio;

  // ---------- intro: logo reveal, then "press any key"
  $('pressKey').textContent = api.isTouch ? 'TAP TO START' : 'PRESS ANY KEY';
  function begin() {
    if (started) return;
    started = true;
    intro.classList.add('skip');
    api.onStart();
    a.swooshUI?.();
    intro.classList.add('out');
    open('main');
  }
  intro.addEventListener('pointerup', begin);
  addEventListener('keydown', (e) => { if (!started && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); begin(); } });

  // ---------- navigation between screens
  function open(name) {
    root.classList.remove('hidden');
    document.body.classList.add('in-menu');
    for (const [k, el] of Object.entries(screens)) el.classList.toggle('active', k === name);
    const sheet = ['records', 'settings', 'howto'].includes(name);
    root.className = `mode-${name === 'garage' ? 'garage' : name === 'track' ? 'track' : sheet ? 'sheet' : 'main'}`;
    api.setMode(name === 'garage' ? 'garage' : name === 'track' ? 'track' : 'main');
    cur = name; focus = 0;
    hint.innerHTML = HINTS[name] || '';
    if (name === 'main') { $('mainCar').textContent = api.skins.find((s) => s.id === api.getSkin()).name; setFocus(0); }
    if (name === 'garage') { gIdx = Math.max(0, api.skins.findIndex((s) => s.id === api.getSkin())); renderGarage(); }
    if (name === 'track') { tIdx = Math.max(0, api.tracks.findIndex((t) => t.id === api.getMap())); renderTrack(); }
    if (name === 'records') renderRecords();
    if (name === 'settings') { renderSettings(); setFocus(0); }
    if (name === 'howto') renderHowto();
  }
  function close() {
    root.classList.add('hidden');
    document.body.classList.remove('in-menu');
    cur = null;
  }
  function back() {
    if (cur === 'main' || !cur) return;
    if (cur === 'garage') api.previewSkin(api.getSkin()); // drop an unconfirmed preview
    a.backUI?.();
    open('main');
  }
  root.querySelectorAll('.back').forEach((b) => b.addEventListener('click', back));
  root.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { a.click(); a.swooshUI?.(); open(b.dataset.go); }));

  // hover sounds + mouse focus on lists
  root.addEventListener('pointerover', (e) => {
    const b = e.target.closest('button, .opt');
    if (!b || b.contains(e.relatedTarget)) return;
    a.hover();
    const list = items();
    const i = list.indexOf(b.closest('.nav, .opt'));
    if (i >= 0) setFocus(i, true);
  });

  // ---------- keyboard focus for vertical lists (main nav, settings)
  function items() {
    if (cur === 'main') return [...screens.main.querySelectorAll('.nav')];
    if (cur === 'settings') return [...screens.settings.querySelectorAll('.opt')];
    return [];
  }
  function setFocus(i, quiet) {
    const list = items();
    if (!list.length) return;
    focus = (i + list.length) % list.length;
    list.forEach((el, k) => el.classList.toggle('focus', k === focus));
    if (!quiet) a.hover();
  }
  addEventListener('keydown', (e) => {
    if (!started || !cur || root.classList.contains('hidden')) return;
    const k = e.code;
    if (k === 'ArrowUp' || k === 'KeyW') { setFocus(focus - 1); e.preventDefault(); }
    else if (k === 'ArrowDown' || k === 'KeyS') { setFocus(focus + 1); e.preventDefault(); }
    else if (k === 'ArrowLeft' || k === 'KeyA' || k === 'ArrowRight' || k === 'KeyD') {
      const d = k === 'ArrowLeft' || k === 'KeyA' ? -1 : 1;
      if (cur === 'garage') stepCar(d);
      else if (cur === 'track') stepTrack(d);
      else if (cur === 'settings') items()[focus]?.cycle?.(d);
      e.preventDefault();
    } else if (k === 'Enter' || k === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      if (cur === 'main') items()[focus]?.click();
      else if (cur === 'garage') $('garSelect').click();
      else if (cur === 'track') $('trkStart').click();
      else if (cur === 'settings') items()[focus]?.cycle?.(1);
    } else if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); back(); }
  });

  // ---------- swipe left/right on garage + track select
  root.querySelectorAll('[data-swipe]').forEach((el) => {
    let x0 = null, y0 = 0;
    el.addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) { x0 = e.clientX; y0 = e.clientY; } });
    el.addEventListener('pointerup', (e) => {
      if (x0 == null) return;
      const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
      if (Math.abs(dx) > 45 && Math.abs(dy) < 90) (el === screens.garage ? stepCar : stepTrack)(dx < 0 ? 1 : -1);
    });
  });

  // ---------- garage
  const garage = screens.garage;
  garage.querySelector('.prev').addEventListener('click', () => stepCar(-1));
  garage.querySelector('.next').addEventListener('click', () => stepCar(1));
  function stepCar(d) {
    gIdx = (gIdx + d + api.skins.length) % api.skins.length;
    api.previewSkin(api.skins[gIdx].id, d);
    a.carUI?.();
    renderGarage(true);
  }
  $('garSelect').addEventListener('click', () => {
    const s = api.skins[gIdx];
    if (api.lockLabel(s.id)) { a.backUI?.(); $('garSelect').animate([{ transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'none' }], { duration: 220 }); return; }
    if (api.getSkin() !== s.id) { api.commitSkin(s.id); a.confirmUI?.(); }
    renderGarage();
  });
  function renderGarage(swap) {
    const s = api.skins[gIdx], lock = api.lockLabel(s.id), selected = api.getSkin() === s.id, st = api.carStats(s.id);
    const name = $('garName');
    name.textContent = s.name;
    if (swap) { name.classList.remove('swap'); void name.offsetWidth; name.classList.add('swap'); }
    $('garTag').textContent = TAGS[s.id] || '';
    $('garCount').textContent = `${String(gIdx + 1).padStart(2, '0')} / ${String(api.skins.length).padStart(2, '0')}`;
    $('garDots').innerHTML = api.skins.map((_, i) => `<i class="${i === gIdx ? 'on' : ''}"></i>`).join('');
    const rate = (x) => (x * 7.5).toFixed(1);
    const rows = [
      ['Top speed', `${st.top} km/h`, (st.top - 190) / 60], ['0-100 km/h', `${st.zeroTo100.toFixed(1)} s`, 1 - (st.zeroTo100 - 1.2) / 1.4],
      ['Handling', rate(st.handling), (st.handling - 0.75) / 0.55], ['Grip', rate(st.grip), (st.grip - 0.7) / 0.6], ['Nitro', `${st.nitroTop} km/h`, (st.nitroTop - 240) / 80],
    ];
    $('garStats').innerHTML = rows.map(([l, v]) => `<div class="stat"><span class="lbl">${l}</span><span class="bar"><i></i></span><b>${v}</b></div>`).join('') +
      '<div class="note">Every car handles differently. Complete quests to unlock more.</div>';
    requestAnimationFrame(() => { // animate bars in from zero
      $('garStats').querySelectorAll('.bar i').forEach((el, i) => { el.style.width = `${Math.round(Math.max(0.06, Math.min(1, rows[i][2])) * 100)}%`; });
    });
    const btn = $('garSelect');
    btn.disabled = !!lock;
    btn.classList.toggle('done', selected && !lock);
    btn.textContent = lock ? 'LOCKED' : selected ? 'SELECTED' : 'SELECT';
    $('garNote').textContent = lock ? `\u{1F512} ${lock}` : '';
  }

  // ---------- track select
  const tsel = screens.track;
  tsel.querySelector('.prev').addEventListener('click', () => stepTrack(-1));
  tsel.querySelector('.next').addEventListener('click', () => stepTrack(1));
  async function stepTrack(d) {
    if (busy) return;
    busy = true;
    tIdx = (tIdx + d + api.tracks.length) % api.tracks.length;
    a.carUI?.();
    await api.previewTrack(api.tracks[tIdx].id);
    renderTrack(true);
    busy = false;
  }
  $('trkStart').addEventListener('click', () => {
    if (busy) return;
    if (api.lockLabel(api.tracks[tIdx].id)) { a.backUI?.(); $('trkStart').animate([{ transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'none' }], { duration: 220 }); return; }
    a.confirmUI?.(); api.startRace();
  });
  function renderTrack(swap) {
    const t = api.tracks[tIdx], r = api.records().find((x) => x.id === t.id);
    const name = $('trkName');
    name.textContent = t.title;
    name.parentElement.style.setProperty('--acc', t.accent);
    if (swap) { name.classList.remove('swap'); void name.offsetWidth; name.classList.add('swap'); }
    $('trkDesc').textContent = t.desc;
    $('trkCount').textContent = `TRACK ${tIdx + 1} / ${api.tracks.length}`;
    $('trkDots').innerHTML = api.tracks.map((_, i) => `<i class="${i === tIdx ? 'on' : ''}"></i>`).join('');
    const lock = api.lockLabel(t.id);
    const st = $('trkStart'); st.disabled = !!lock; st.textContent = lock ? 'LOCKED' : 'START RACE';
    $('trkBest').innerHTML = lock ? `<span class="lbl" style="color:var(--o)">\u{1F512} ${esc(lock)}</span>` : r.best == null ? '<span class="lbl">Personal best</span><b>--:--.--</b>'
      : `<span class="lbl">Personal best</span><i class="medal ${r.medal || 'none'}"></i><b>${esc(api.fmt(r.best))}</b>`;
    $('trkTargets').innerHTML = ['gold', 'silver', 'bronze'].map((m, i) => `<span><i class="medal ${m}"></i>${esc(api.fmt(r.targets[i]))}</span>`).join('');
  }

  // ---------- records
  function renderRecords() {
    const recs = api.records(), medals = recs.filter((r) => r.medal).length, wins = recs.filter((r) => r.won).length;
    const unlocked = api.skins.filter((s) => !api.lockLabel(s.id)).length;
    $('recList').innerHTML = `<div class="summary"><div><span class="lbl">Medals</span><b>${medals} / ${recs.length}</b></div><div><span class="lbl">Wins</span><b>${wins} / ${recs.length}</b></div><div><span class="lbl">Cars</span><b>${unlocked} / ${api.skins.length}</b></div></div>` +
      recs.map((r) => `<div class="row rec"><div><h4>${esc(r.title)}</h4><p>${api.lockLabel(r.id) ? `\u{1F512} ${esc(api.lockLabel(r.id))}` : `${r.won ? 'Won' : 'Not won yet'} · Gold ${esc(api.fmt(r.targets[0]))}`}</p></div>
        <div class="time">${r.best == null ? '<small>NO TIME SET</small>--:--.--' : `<small>${r.medal ? r.medal.toUpperCase() + ' MEDAL' : 'NO MEDAL'}</small><i class="medal ${r.medal || 'none'}"></i>${esc(api.fmt(r.best))}`}</div></div>`).join('');
  }

  // ---------- settings
  const OPTS = [
    { key: 'music', label: 'Music', desc: 'Original soundtrack for each track', vals: [['on', 'ON'], ['off', 'OFF']] },
    { key: 'volume', label: 'Volume', desc: 'Overall game volume', vals: [['0', 'OFF'], ['0.4', 'LOW'], ['0.7', 'MED'], ['1', 'HIGH']] },
    { key: 'camera', label: 'Starting camera', desc: 'Toggle during a race with Q / CAM', vals: [['cockpit', 'COCKPIT'], ['chase', 'CHASE']] },
    { key: 'quality', label: 'Graphics', desc: 'Performance renders at lower resolution', vals: [['high', 'QUALITY'], ['low', 'PERFORMANCE']] },
  ];
  function renderSettings() {
    const list = $('setList');
    list.innerHTML = '';
    for (const o of OPTS) {
      const row = document.createElement('div');
      row.className = 'row opt';
      row.innerHTML = `<div><h4>${o.label}</h4><p>${o.desc}</p></div><div class="seg">${o.vals.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>`;
      const paint = () => row.querySelectorAll('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(api.settings.get(o.key))));
      row.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => { api.settings.set(o.key, b.dataset.v); a.click(); paint(); }));
      row.cycle = (d) => {
        const vs = o.vals.map((v) => v[0]), i = vs.indexOf(String(api.settings.get(o.key)));
        api.settings.set(o.key, vs[(i + d + vs.length) % vs.length]); a.click(); paint();
      };
      paint();
      list.appendChild(row);
    }
  }

  // ---------- how to play (shows the controls for this device)
  function renderHowto() {
    const li = (k, v) => `<li><b>${k}</b><span>${v}</span></li>`;
    const controls = api.isTouch
      ? [['GAS / BRAKE', 'Right-hand pedals'], ['◀ ▶', 'Steer'], ['DRIFT', 'Handbrake slide'], ['NITRO', 'Fire a boost charge'], ['CAM', 'Cockpit / chase camera'], ['REAR', 'Hold to look behind'], ['II', 'Pause']]
      : [['W / ↑', 'Accelerate'], ['S / ↓', 'Brake / reverse'], ['A D / ← →', 'Steer'], ['Space', 'Handbrake drift'], ['N', 'Fire nitro'], ['Q', 'Cockpit / chase camera'], ['Shift', 'Hold to look behind'], ['R', 'Reset onto the road'], ['P', 'Pause'], ['M', 'Music on / off']];
    const tips = [['Slipstream', 'Tuck in behind a rival for up to 5% extra speed.'], ['Nitro', 'Collect glowing canisters on the road. Hold up to three.'],
      ['Shortcuts', 'Follow the glowing arrows and markers. Jumps need speed: hit the boost pad first.'], ['Boost pads', 'Drive over the glowing chevron pads for a free burst of speed.'], ['Obstacles', 'Smash through crates and cones. It costs no speed and charges nitro.'], ['Ghost', 'Race a replay of your best run. Watch the timer split.'],
      ['Medals', 'Beat the gold, silver or bronze time on each track.'], ['Unlocks', "Win Pirate's Pass and Midnight Drifters for new cars."]];
    $('howList').innerHTML = `<div><h5>CONTROLS</h5><ul>${controls.map(([k, v]) => li(k, v)).join('')}</ul></div><div><h5>TIPS</h5><ul>${tips.map(([k, v]) => li(k, v)).join('')}</ul></div>`;
  }

  return { open, close, get current() { return cur; }, get started() { return started; } };
}
