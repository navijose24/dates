const MONTHS = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];

const SHORT_MONTHS = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

// Cardstock palette inspired by Reference 1 & 3
const FOLDER_COLORS = [
  { bg: '#dce0e2', ink: '#222426' }, // Jan - cool mist
  { bg: '#e7e3dc', ink: '#24221e' }, // Feb - parchment
  { bg: '#a9b89c', ink: '#1d2419' }, // Mar - sage
  { bg: '#efe5d8', ink: '#26211c' }, // Apr - cream
  { bg: '#edd179', ink: '#2a2210' }, // May - butter yellow
  { bg: '#b4c7ba', ink: '#1b261f' }, // Jun - soft eucalyptus
  { bg: '#9eb6ca', ink: '#17232e' }, // Jul - dusty blue
  { bg: '#e2c5a6', ink: '#292017' }, // Aug - warm sand
  { bg: '#cb8d82', ink: '#291714' }, // Sep - terracotta rose
  { bg: '#2c3d52', ink: '#f6f2e8' }, // Oct - deep navy
  { bg: '#e8decb', ink: '#24201a' }, // Nov - warm stone
  { bg: '#6e847b', ink: '#f7f3ea' }, // Dec - slate green
];

const todayObj = new Date();
const todayIso = toIsoDate(todayObj.getFullYear(), todayObj.getMonth() + 1, todayObj.getDate());

const state = {
  year: todayObj.getFullYear(),
  month: todayObj.getMonth() + 1,
  selectedDate: todayIso,
  tool: 'select', // select | pen | eraser | cut
  penColor: '#1d1b18',
  penWidth: 3.5,
  cutStyle: 'cross',
  motionMode: 'full',
  deskTheme: 'forest',
  entries: new Map(),
  drawings: [],
  reminders: [],
  upcomingReminders: [],
  countdowns: [],
  monthSummaries: [],
  activeStroke: null,
  isErasingPointerDown: false,
  notifiedReminderIds: new Set(),
  justCutDate: null,
};

// DOM refs
const els = {
  body: document.body,
  yearReadout: document.getElementById('yearReadout'),
  sheetMonthTitle: document.getElementById('sheetMonthTitle'),
  sheetYearTitle: document.getElementById('sheetYearTitle'),
  calendarSheet: document.getElementById('calendarSheet'),
  gridStage: document.getElementById('gridStage'),
  calendarGrid: document.getElementById('calendarGrid'),
  inkCanvas: document.getElementById('inkCanvas'),
  modeHint: document.getElementById('modeHint'),
  penOptions: document.getElementById('penOptions'),
  cutOptions: document.getElementById('cutOptions'),
  folderRack: document.getElementById('folderRack'),
  boxSummaryText: document.getElementById('boxSummaryText'),
  dossierPanel: document.getElementById('dossierPanel'),
  dossierDateSlug: document.getElementById('dossierDateSlug'),
  dossierPrettyDate: document.getElementById('dossierPrettyDate'),
  dayLabelInput: document.getElementById('dayLabelInput'),
  dayNoteTextarea: document.getElementById('dayNoteTextarea'),
  saveStatus: document.getElementById('saveStatus'),
  toggleCutDayBtn: document.getElementById('toggleCutDayBtn'),
  clearDayInkBtn: document.getElementById('clearDayInkBtn'),
  stampPicker: document.getElementById('stampPicker'),
  remTabCount: document.getElementById('remTabCount'),
  cdTabCount: document.getElementById('cdTabCount'),
  remDateLabel: document.getElementById('remDateLabel'),
  dayRemindersList: document.getElementById('dayRemindersList'),
  upcomingRemindersList: document.getElementById('upcomingRemindersList'),
  countdownsList: document.getElementById('countdownsList'),
  pinnedCdTitle: document.getElementById('pinnedCdTitle'),
  pinnedCdTimer: document.getElementById('pinnedCdTimer'),
  pinnedCdDate: document.getElementById('pinnedCdDate'),
  cdDateInput: document.getElementById('cdDateInput'),
  motionLabel: document.getElementById('motionLabel'),
  toastStack: document.getElementById('toastStack'),
};

function toIsoDate(y, m, d) {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function formatPrettyDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function showToast(title, body = '') {
  const node = document.createElement('div');
  node.className = 'toast';
  node.innerHTML = `<strong>${escapeHtml(title)}</strong>${body ? `<div>${escapeHtml(body)}</div>` : ''}`;
  els.toastStack.appendChild(node);
  setTimeout(() => node.remove(), 5000);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// --- Data Loading ---

async function loadMonth(year, month, animateSheet = false) {
  if (animateSheet && state.motionMode !== 'off') {
    els.calendarSheet.classList.add('is-turning');
  }
  const data = await api(`/api/month?year=${year}&month=${month}`);
  state.year = data.year;
  state.month = data.month;
  state.entries = new Map(data.entries.map((e) => [e.date, e]));
  state.drawings = data.drawings;
  state.reminders = data.reminders;
  state.upcomingReminders = data.upcomingReminders;
  state.countdowns = data.countdowns;
  state.monthSummaries = data.monthSummaries;

  if (data.preferences?.motion_mode) {
    applyMotionMode(data.preferences.motion_mode, false);
  }
  if (data.preferences?.desk_theme) {
    applyTheme(data.preferences.desk_theme, false);
  }

  // Ensure selectedDate stays in current month if month changed
  const selPrefix = `${String(state.year).padStart(4, '0')}-${String(state.month).padStart(2, '0')}-`;
  if (!state.selectedDate.startsWith(selPrefix)) {
    state.selectedDate = todayIso.startsWith(selPrefix) ? todayIso : `${selPrefix}01`;
  }

  renderAll();
  if (animateSheet) {
    requestAnimationFrame(() => els.calendarSheet.classList.remove('is-turning'));
  }
}

// --- Rendering ---

function renderAll() {
  els.yearReadout.textContent = String(state.year);
  els.sheetMonthTitle.textContent = MONTHS[state.month - 1];
  els.sheetYearTitle.textContent = String(state.year);
  renderCalendarGrid();
  renderFolderRack();
  renderDossier();
  renderPinnedCountdown();
  requestAnimationFrame(() => redrawCanvas());
}

function renderCalendarGrid() {
  const firstDay = new Date(state.year, state.month - 1, 1);
  const startWeekday = firstDay.getDay(); // 0..6
  const daysInMonth = new Date(state.year, state.month, 0).getDate();
  const prevMonthDays = new Date(state.year, state.month - 1, 0).getDate();

  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;
  const fragment = document.createDocumentFragment();

  for (let i = 0; i < totalCells; i++) {
    const cell = document.createElement('div');
    cell.className = 'day-cell';

    let dayNum;
    let cellDate = '';
    let isOutside = false;

    if (i < startWeekday) {
      dayNum = prevMonthDays - startWeekday + i + 1;
      isOutside = true;
    } else if (i >= startWeekday + daysInMonth) {
      dayNum = i - (startWeekday + daysInMonth) + 1;
      isOutside = true;
    } else {
      dayNum = i - startWeekday + 1;
      cellDate = toIsoDate(state.year, state.month, dayNum);
    }

    if (isOutside) {
      cell.classList.add('is-outside');
      cell.innerHTML = `<div class="day-top-row"><span class="day-num">${dayNum}</span></div>`;
      fragment.appendChild(cell);
      continue;
    }

    cell.dataset.date = cellDate;
    if (cellDate === todayIso) cell.classList.add('is-today');
    if (cellDate === state.selectedDate) cell.classList.add('is-selected');

    const entry = state.entries.get(cellDate);
    const dayRems = state.reminders.filter((r) => r.date === cellDate);
    const dayCds = state.countdowns.filter((c) => c.target_date === cellDate);

    if (entry?.is_cut) {
      cell.classList.add('is-cut');
      if (state.justCutDate === cellDate && state.motionMode !== 'off') {
        cell.classList.add('cut-animate');
      }
    }

    const topRow = document.createElement('div');
    topRow.className = 'day-top-row';
    const numSpan = document.createElement('span');
    numSpan.className = 'day-num';
    numSpan.textContent = String(dayNum);
    topRow.appendChild(numSpan);

    if (entry?.stamp) {
      const stampSpan = document.createElement('span');
      stampSpan.className = 'day-stamp';
      stampSpan.textContent = entry.stamp;
      topRow.appendChild(stampSpan);
    }
    cell.appendChild(topRow);

    const badges = document.createElement('div');
    badges.className = 'day-badges';

    if (entry?.label) {
      const lbl = document.createElement('div');
      lbl.className = 'day-label-pill';
      lbl.textContent = entry.label;
      badges.appendChild(lbl);
    }

    for (const cd of dayCds.slice(0, 2)) {
      const tag = document.createElement('div');
      tag.className = 'day-cd-tag';
      tag.style.background = cd.color || '#c24136';
      tag.textContent = `⏳ ${cd.title}`;
      badges.appendChild(tag);
    }

    for (const rem of dayRems.slice(0, 2)) {
      const pill = document.createElement('div');
      pill.className = `day-rem-chip${rem.done ? ' is-done' : ''}`;
      pill.textContent = `${rem.time ? `${rem.time} ` : '• '}${rem.title}`;
      badges.appendChild(pill);
    }
    if (dayRems.length > 2) {
      const more = document.createElement('div');
      more.className = 'day-note-preview';
      more.textContent = `+${dayRems.length - 2} more`;
      badges.appendChild(more);
    } else if (entry?.note) {
      const prev = document.createElement('div');
      prev.className = 'day-note-preview';
      prev.textContent = entry.note;
      badges.appendChild(prev);
    }

    cell.appendChild(badges);

    if (entry?.is_cut) {
      const cutOverlay = document.createElement('div');
      cutOverlay.className = `cut-overlay style-${entry.cut_style || 'cross'}`;
      cell.appendChild(cutOverlay);
    }

    cell.addEventListener('click', () => handleDayCellClick(cellDate));
    fragment.appendChild(cell);
  }

  state.justCutDate = null;
  els.calendarGrid.innerHTML = '';
  els.calendarGrid.appendChild(fragment);
}

function renderFolderRack() {
  const frag = document.createDocumentFragment();
  let totalItems = 0;

  for (let m = 1; m <= 12; m++) {
    const palette = FOLDER_COLORS[m - 1];
    const summary = state.monthSummaries[m - 1] || { notes: 0, reminders: 0, drawings: 0, countdowns: 0, cuts: 0 };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `month-folder${m === state.month ? ' is-active' : ''}`;
    btn.style.setProperty('--tab-bg', palette.bg);
    btn.style.setProperty('--tab-ink', palette.ink);
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', m === state.month ? 'true' : 'false');
    btn.title = `${MONTHS[m - 1]} ${state.year}`;
    btn.textContent = SHORT_MONTHS[m - 1];

    const slips = [];
    if (summary.notes > 0) slips.push('<span class="peek-slip" title="Has notes"></span>');
    if (summary.reminders > 0) slips.push('<span class="peek-slip is-rem" title="Has reminders"></span>');
    if (summary.countdowns > 0) slips.push('<span class="peek-slip is-cd" title="Has countdown"></span>');
    if (summary.drawings > 0) slips.push('<span class="peek-slip is-ink" title="Has pen drawings"></span>');

    totalItems += summary.notes + summary.reminders + summary.countdowns + summary.drawings;

    if (slips.length) {
      const peek = document.createElement('span');
      peek.className = 'folder-peek';
      peek.innerHTML = slips.join('');
      btn.appendChild(peek);
    }

    btn.addEventListener('click', () => {
      if (m !== state.month) {
        flushPendingDaySave();
        loadMonth(state.year, m, true);
      }
    });
    frag.appendChild(btn);
  }

  els.folderRack.innerHTML = '';
  els.folderRack.appendChild(frag);
  els.boxSummaryText.textContent = `${state.year} • ${totalItems} tucked item${totalItems === 1 ? '' : 's'}`;
}

function renderDossier() {
  const date = state.selectedDate;
  const entry = state.entries.get(date) || { date, note: '', label: '', is_cut: 0, cut_style: state.cutStyle, stamp: '' };

  els.dossierDateSlug.textContent = date;
  els.dossierPrettyDate.textContent = formatPrettyDate(date);
  els.dayLabelInput.value = entry.label || '';
  els.dayNoteTextarea.value = entry.note || '';
  els.remDateLabel.textContent = formatPrettyDate(date);
  if (!els.cdDateInput.value) els.cdDateInput.value = date;

  els.toggleCutDayBtn.classList.toggle('is-cut-active', Boolean(entry.is_cut));
  els.toggleCutDayBtn.textContent = entry.is_cut ? '✂ Uncut Date' : '✂ Cut Date';

  for (const btn of els.stampPicker.querySelectorAll('.stamp-btn')) {
    btn.classList.toggle('is-active', btn.dataset.stamp === (entry.stamp || ''));
  }

  // Day reminders
  const dayRems = state.reminders.filter((r) => r.date === date);
  els.remTabCount.textContent = String(dayRems.filter((r) => !r.done).length);
  els.cdTabCount.textContent = String(state.countdowns.length);

  els.dayRemindersList.innerHTML = '';
  if (!dayRems.length) {
    els.dayRemindersList.innerHTML = '<li class="paper-item"><span class="paper-item-meta">No reminders for this day.</span></li>';
  } else {
    for (const rem of dayRems) {
      els.dayRemindersList.appendChild(buildReminderItem(rem, false));
    }
  }

  els.upcomingRemindersList.innerHTML = '';
  if (!state.upcomingReminders.length) {
    els.upcomingRemindersList.innerHTML = '<li class="paper-item"><span class="paper-item-meta">All caught up!</span></li>';
  } else {
    for (const rem of state.upcomingReminders.slice(0, 8)) {
      els.upcomingRemindersList.appendChild(buildReminderItem(rem, true));
    }
  }

  renderCountdownsList();
}

function buildReminderItem(rem, showDate) {
  const li = document.createElement('li');
  li.className = `paper-item${rem.done ? ' is-done' : ''}`;

  const main = document.createElement('div');
  main.className = 'paper-item-main';

  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = Boolean(rem.done);
  cb.addEventListener('change', async () => {
    await api(`/api/reminders/${rem.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ done: cb.checked }),
    });
    await loadMonth(state.year, state.month, false);
  });

  const textWrap = document.createElement('div');
  const metaParts = [];
  if (showDate) metaParts.push(rem.date);
  if (rem.time) metaParts.push(rem.time);
  if (rem.details) metaParts.push(rem.details);

  textWrap.innerHTML = `
    <div class="paper-item-title">${escapeHtml(rem.title)}</div>
    ${metaParts.length ? `<div class="paper-item-meta">${escapeHtml(metaParts.join(' • '))}</div>` : ''}
  `;

  main.appendChild(cb);
  main.appendChild(textWrap);

  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'item-del-btn';
  del.title = 'Delete reminder';
  del.textContent = '✕';
  del.addEventListener('click', async () => {
    await api(`/api/reminders/${rem.id}`, { method: 'DELETE' });
    await loadMonth(state.year, state.month, false);
  });

  li.appendChild(main);
  li.appendChild(del);
  return li;
}

function formatCountdownDiff(targetDate, targetTime) {
  const target = new Date(`${targetDate}T${targetTime || '00:00'}:00`);
  const diffMs = target.getTime() - Date.now();
  if (Number.isNaN(diffMs)) return 'Invalid date';
  const abs = Math.abs(diffMs);
  const days = Math.floor(abs / 86400000);
  const hours = Math.floor((abs % 86400000) / 3600000);
  const mins = Math.floor((abs % 3600000) / 60000);
  const secs = Math.floor((abs % 60000) / 1000);
  const str = `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
  return diffMs >= 0 ? str : `${str} ago`;
}

function renderCountdownsList() {
  els.countdownsList.innerHTML = '';
  if (!state.countdowns.length) {
    els.countdownsList.innerHTML = '<li class="paper-item"><span class="paper-item-meta">No countdowns pinned yet.</span></li>';
    return;
  }
  for (const cd of state.countdowns) {
    const li = document.createElement('li');
    li.className = 'paper-item';
    li.innerHTML = `
      <div class="paper-item-main">
        <span style="width:10px;height:10px;border-radius:50%;background:${escapeHtml(cd.color)};margin-top:4px;flex-shrink:0;"></span>
        <div>
          <div class="paper-item-title">${escapeHtml(cd.title)}</div>
          <div class="paper-item-meta" data-cd-id="${cd.id}">${escapeHtml(cd.target_date)} • ${formatCountdownDiff(cd.target_date, cd.target_time)}</div>
        </div>
      </div>
    `;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'item-del-btn';
    del.textContent = '✕';
    del.addEventListener('click', async () => {
      await api(`/api/countdowns/${cd.id}`, { method: 'DELETE' });
      await loadMonth(state.year, state.month, false);
    });
    li.appendChild(del);
    els.countdownsList.appendChild(li);
  }
}

function renderPinnedCountdown() {
  const now = Date.now();
  const sorted = [...state.countdowns].sort((a, b) => {
    const ta = new Date(`${a.target_date}T${a.target_time || '00:00'}:00`).getTime();
    const tb = new Date(`${b.target_date}T${b.target_time || '00:00'}:00`).getTime();
    const aFuture = ta >= now;
    const bFuture = tb >= now;
    if (aFuture !== bFuture) return aFuture ? -1 : 1;
    return ta - tb;
  });

  const next = sorted[0];
  if (!next) {
    els.pinnedCdTitle.textContent = 'No countdown yet';
    els.pinnedCdTimer.textContent = '--d --h --m';
    els.pinnedCdDate.textContent = 'Open Countdowns tab';
    return;
  }
  els.pinnedCdTitle.textContent = next.title;
  els.pinnedCdTimer.textContent = formatCountdownDiff(next.target_date, next.target_time);
  els.pinnedCdTimer.style.color = next.color || '#c24136';
  els.pinnedCdDate.textContent = `${next.target_date} ${next.target_time || ''}`.trim();
}

// Live 1s ticker for countdowns
setInterval(() => {
  renderPinnedCountdown();
  for (const cd of state.countdowns) {
    const el = els.countdownsList.querySelector(`[data-cd-id="${cd.id}"]`);
    if (el) {
      el.textContent = `${cd.target_date} • ${formatCountdownDiff(cd.target_date, cd.target_time)}`;
    }
  }
}, 1000);

// Reminder checker every 15s
setInterval(() => {
  const now = new Date();
  const iso = toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  for (const rem of state.upcomingReminders) {
    if (!rem.done && rem.date === iso && rem.time === hhmm && !state.notifiedReminderIds.has(rem.id)) {
      state.notifiedReminderIds.add(rem.id);
      showToast(`⏰ Reminder: ${rem.title}`, rem.details || `Scheduled for ${rem.time}`);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`PaperDesk Reminder: ${rem.title}`, { body: rem.details || rem.time });
      }
    }
  }
}, 15000);

// --- Day Actions & Auto-save ---

async function handleDayCellClick(date) {
  if (state.tool === 'cut') {
    const existing = state.entries.get(date);
    const nextCut = !(existing?.is_cut);
    state.justCutDate = nextCut ? date : null;
    await saveDayFields(date, { is_cut: nextCut, cut_style: state.cutStyle });
    return;
  }

  if (state.tool === 'select') {
    if (state.selectedDate !== date) {
      await flushPendingDaySave();
      state.selectedDate = date;
      els.cdDateInput.value = date;
      renderCalendarGrid();
      renderDossier();
      redrawCanvas();
    }
    if (window.innerWidth <= 1060) {
      els.dossierPanel.classList.add('is-open');
    }
  }
}

let saveTimer = null;
let pendingSaveDate = null;

function scheduleDaySave() {
  pendingSaveDate = state.selectedDate;
  els.saveStatus.textContent = 'Saving...';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => flushPendingDaySave(), 350);
}

async function flushPendingDaySave() {
  if (!pendingSaveDate) return;
  const targetDate = pendingSaveDate;
  pendingSaveDate = null;
  clearTimeout(saveTimer);
  await saveDayFields(targetDate, {
    note: els.dayNoteTextarea.value,
    label: els.dayLabelInput.value,
  });
}

async function saveDayFields(date, patch) {
  const res = await api(`/api/day/${encodeURIComponent(date)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  state.entries.set(date, res.entry);
  els.saveStatus.textContent = 'Saved to SQLite';
  await refreshMonthSummariesOnly();
  renderCalendarGrid();
  renderFolderRack();
  if (date === state.selectedDate) renderDossier();
  redrawCanvas();
}

async function refreshMonthSummariesOnly() {
  const data = await api(`/api/month?year=${state.year}&month=${state.month}`);
  state.monthSummaries = data.monthSummaries;
}

// --- Canvas Pen & Eraser Engine (Normalized per Date Cell!) ---

function getCellRectMap() {
  const stageRect = els.gridStage.getBoundingClientRect();
  const map = new Map();
  for (const cell of els.calendarGrid.querySelectorAll('.day-cell[data-date]')) {
    const r = cell.getBoundingClientRect();
    map.set(cell.dataset.date, {
      left: r.left - stageRect.left,
      top: r.top - stageRect.top,
      width: r.width,
      height: r.height,
    });
  }
  return map;
}

function redrawCanvas() {
  const canvas = els.inkCanvas;
  const rect = els.gridStage.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const dpr = window.devicePixelRatio || 1;
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  const cellMap = getCellRectMap();
  const allStrokes = state.activeStroke ? [...state.drawings, state.activeStroke] : state.drawings;

  for (const stroke of allStrokes) {
    const cellRect = cellMap.get(stroke.date);
    if (!cellRect || !stroke.points?.length) continue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.globalAlpha = stroke.width >= 6 ? 0.42 : 0.92;

    const pts = stroke.points.map(([nx, ny]) => [
      cellRect.left + nx * cellRect.width,
      cellRect.top + ny * cellRect.height,
    ]);

    ctx.beginPath();
    if (pts.length === 1) {
      ctx.arc(pts[0][0], pts[0][1], stroke.width / 2, 0, Math.PI * 2);
      ctx.fillStyle = stroke.color;
      ctx.fill();
    } else {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i][0] + pts[i + 1][0]) / 2;
        const my = (pts[i][1] + pts[i + 1][1]) / 2;
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], last[1]);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function findCellAtClientPoint(clientX, clientY) {
  for (const cell of els.calendarGrid.querySelectorAll('.day-cell[data-date]')) {
    const r = cell.getBoundingClientRect();
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      return cell;
    }
  }
  return null;
}

function toNormalizedCellPoint(clientX, clientY, cell) {
  const r = cell.getBoundingClientRect();
  return [
    Number(((clientX - r.left) / Math.max(1, r.width)).toFixed(4)),
    Number(((clientY - r.top) / Math.max(1, r.height)).toFixed(4)),
  ];
}

async function eraseStrokesNear(clientX, clientY) {
  const stageRect = els.gridStage.getBoundingClientRect();
  const px = clientX - stageRect.left;
  const py = clientY - stageRect.top;
  const cellMap = getCellRectMap();
  const hitIds = [];

  for (const stroke of state.drawings) {
    const cellRect = cellMap.get(stroke.date);
    if (!cellRect) continue;
    for (const [nx, ny] of stroke.points) {
      const sx = cellRect.left + nx * cellRect.width;
      const sy = cellRect.top + ny * cellRect.height;
      if (Math.hypot(px - sx, py - sy) <= Math.max(12, stroke.width * 2)) {
        hitIds.push(stroke.id);
        break;
      }
    }
  }

  if (!hitIds.length) return;
  state.drawings = state.drawings.filter((s) => !hitIds.includes(s.id));
  redrawCanvas();
  for (const id of hitIds) {
    await api(`/api/drawings/${id}`, { method: 'DELETE' });
  }
  await refreshMonthSummariesOnly();
  renderFolderRack();
}

els.inkCanvas.addEventListener('pointerdown', async (e) => {
  if (state.tool === 'eraser') {
    state.isErasingPointerDown = true;
    els.inkCanvas.setPointerCapture(e.pointerId);
    await eraseStrokesNear(e.clientX, e.clientY);
    return;
  }

  if (state.tool !== 'pen') return;
  const cell = findCellAtClientPoint(e.clientX, e.clientY);
  if (!cell) return;

  els.inkCanvas.setPointerCapture(e.pointerId);
  const pt = toNormalizedCellPoint(e.clientX, e.clientY, cell);
  state.activeStroke = {
    date: cell.dataset.date,
    cellEl: cell,
    color: state.penColor,
    width: state.penWidth,
    tool: 'pen',
    points: [pt],
  };
  redrawCanvas();
});

els.inkCanvas.addEventListener('pointermove', async (e) => {
  if (state.tool === 'eraser' && state.isErasingPointerDown) {
    await eraseStrokesNear(e.clientX, e.clientY);
    return;
  }

  if (!state.activeStroke) return;
  const pt = toNormalizedCellPoint(e.clientX, e.clientY, state.activeStroke.cellEl);
  const pts = state.activeStroke.points;
  const prev = pts[pts.length - 1];
  if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) >= 0.008) {
    pts.push(pt);
    redrawCanvas();
  }
});

async function finishActiveStroke() {
  if (state.tool === 'eraser') {
    state.isErasingPointerDown = false;
    return;
  }
  if (!state.activeStroke) return;
  const stroke = state.activeStroke;
  state.activeStroke = null;

  const res = await api('/api/drawings', {
    method: 'POST',
    body: JSON.stringify({
      date: stroke.date,
      color: stroke.color,
      width: stroke.width,
      tool: stroke.tool,
      points: stroke.points,
    }),
  });
  state.drawings.push(res.drawing);
  redrawCanvas();
  await refreshMonthSummariesOnly();
  renderFolderRack();
}

els.inkCanvas.addEventListener('pointerup', finishActiveStroke);
els.inkCanvas.addEventListener('pointercancel', finishActiveStroke);

new ResizeObserver(() => redrawCanvas()).observe(els.gridStage);

// --- Tool, Theme, and Motion Controls ---

function setTool(tool) {
  state.tool = tool;
  for (const btn of document.querySelectorAll('.tool-btn')) {
    btn.classList.toggle('is-active', btn.dataset.tool === tool);
  }
  els.penOptions.hidden = tool !== 'pen';
  els.cutOptions.hidden = tool !== 'cut';
  els.gridStage.classList.toggle('is-drawing', tool === 'pen');
  els.gridStage.classList.toggle('is-erasing', tool === 'eraser');
  els.gridStage.classList.toggle('is-cutting', tool === 'cut');

  const hints = {
    select: 'Click any day to open its card',
    pen: 'Draw directly over any date — auto-saved',
    eraser: 'Drag over any ink stroke to erase it',
    cut: 'Click a date to cut / cross it off',
  };
  els.modeHint.textContent = hints[tool];
}

function applyMotionMode(mode, persist = true) {
  state.motionMode = mode;
  els.body.dataset.motion = mode;
  const labels = { full: 'Motion: Full', subtle: 'Motion: Subtle', off: 'Motion: Off' };
  els.motionLabel.textContent = labels[mode] || 'Motion: Full';
  if (persist) {
    api('/api/preferences', { method: 'PUT', body: JSON.stringify({ motion_mode: mode }) }).catch(() => {});
  }
}

function applyTheme(theme, persist = true) {
  state.deskTheme = theme;
  els.body.dataset.theme = theme;
  for (const chip of document.querySelectorAll('.theme-chip')) {
    chip.classList.toggle('is-active', chip.dataset.theme === theme);
  }
  if (persist) {
    api('/api/preferences', { method: 'PUT', body: JSON.stringify({ desk_theme: theme }) }).catch(() => {});
  }
}

// --- Event Listeners ---

document.querySelectorAll('.tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => setTool(btn.dataset.tool));
});

document.querySelectorAll('.ink-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.penColor = btn.dataset.color;
    document.querySelectorAll('.ink-swatch').forEach((s) => s.classList.toggle('is-active', s === btn));
  });
});

document.querySelectorAll('.size-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.penWidth = Number(btn.dataset.width);
    document.querySelectorAll('.size-btn').forEach((s) => s.classList.toggle('is-active', s === btn));
  });
});

document.querySelectorAll('.cut-style-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.cutStyle = btn.dataset.cutStyle;
    document.querySelectorAll('.cut-style-btn').forEach((s) => s.classList.toggle('is-active', s === btn));
  });
});

document.querySelectorAll('.theme-chip').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.theme, true));
});

document.getElementById('motionControlBtn').addEventListener('click', () => {
  const order = ['full', 'subtle', 'off'];
  const next = order[(order.indexOf(state.motionMode) + 1) % order.length];
  applyMotionMode(next, true);
});

async function undoLastStroke() {
  const last = state.drawings[state.drawings.length - 1];
  if (!last) return;
  state.drawings.pop();
  redrawCanvas();
  await api(`/api/drawings/${last.id}`, { method: 'DELETE' });
  await refreshMonthSummariesOnly();
  renderFolderRack();
}

document.getElementById('undoStrokeBtn').addEventListener('click', undoLastStroke);

document.getElementById('prevMonthBtn').addEventListener('click', () => {
  flushPendingDaySave();
  const m = state.month === 1 ? 12 : state.month - 1;
  const y = state.month === 1 ? state.year - 1 : state.year;
  loadMonth(y, m, true);
});

document.getElementById('nextMonthBtn').addEventListener('click', () => {
  flushPendingDaySave();
  const m = state.month === 12 ? 1 : state.month + 1;
  const y = state.month === 12 ? state.year + 1 : state.year;
  loadMonth(y, m, true);
});

document.getElementById('prevYearBtn').addEventListener('click', () => {
  flushPendingDaySave();
  loadMonth(state.year - 1, state.month, true);
});

document.getElementById('nextYearBtn').addEventListener('click', () => {
  flushPendingDaySave();
  loadMonth(state.year + 1, state.month, true);
});

document.getElementById('todayBtn').addEventListener('click', () => {
  flushPendingDaySave();
  state.selectedDate = todayIso;
  loadMonth(todayObj.getFullYear(), todayObj.getMonth() + 1, true);
});

els.dayNoteTextarea.addEventListener('input', scheduleDaySave);
els.dayLabelInput.addEventListener('input', scheduleDaySave);

els.toggleCutDayBtn.addEventListener('click', async () => {
  const existing = state.entries.get(state.selectedDate);
  const nextCut = !(existing?.is_cut);
  state.justCutDate = nextCut ? state.selectedDate : null;
  await saveDayFields(state.selectedDate, { is_cut: nextCut, cut_style: state.cutStyle });
});

els.clearDayInkBtn.addEventListener('click', async () => {
  await api(`/api/drawings/day/${encodeURIComponent(state.selectedDate)}`, { method: 'DELETE' });
  state.drawings = state.drawings.filter((d) => d.date !== state.selectedDate);
  redrawCanvas();
  await refreshMonthSummariesOnly();
  renderFolderRack();
});

els.stampPicker.querySelectorAll('.stamp-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    saveDayFields(state.selectedDate, { stamp: btn.dataset.stamp });
  });
});

document.querySelectorAll('.dtab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const name = tab.dataset.dtab;
    document.querySelectorAll('.dtab').forEach((t) => t.classList.toggle('is-active', t === tab));
    document.querySelectorAll('.dtab-panel').forEach((p) => p.classList.toggle('is-active', p.id === `panel-${name}`));
  });
});

document.getElementById('reminderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titleEl = document.getElementById('remTitleInput');
  const timeEl = document.getElementById('remTimeInput');
  const detailsEl = document.getElementById('remDetailsInput');
  const title = titleEl.value.trim();
  if (!title) return;

  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }

  await api('/api/reminders', {
    method: 'POST',
    body: JSON.stringify({
      date: state.selectedDate,
      time: timeEl.value,
      title,
      details: detailsEl.value.trim(),
    }),
  });
  titleEl.value = '';
  detailsEl.value = '';
  await loadMonth(state.year, state.month, false);
});

document.getElementById('countdownForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const titleEl = document.getElementById('cdTitleInput');
  const dateEl = document.getElementById('cdDateInput');
  const timeEl = document.getElementById('cdTimeInput');
  const colorEl = document.getElementById('cdColorInput');
  if (!titleEl.value.trim() || !dateEl.value) return;

  await api('/api/countdowns', {
    method: 'POST',
    body: JSON.stringify({
      title: titleEl.value.trim(),
      target_date: dateEl.value,
      target_time: timeEl.value || '09:00',
      color: colorEl.value,
    }),
  });
  titleEl.value = '';
  await loadMonth(state.year, state.month, false);
});

document.getElementById('toggleDossierBtn').addEventListener('click', () => {
  els.dossierPanel.classList.toggle('is-open');
});
document.getElementById('closeDossierBtn').addEventListener('click', () => {
  els.dossierPanel.classList.remove('is-open');
});

window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undoLastStroke();
  } else if (e.key.toLowerCase() === 'v') setTool('select');
  else if (e.key.toLowerCase() === 'p') setTool('pen');
  else if (e.key.toLowerCase() === 'e') setTool('eraser');
  else if (e.key.toLowerCase() === 'c') setTool('cut');
});

// Init
setTool('select');
loadMonth(state.year, state.month, false);
