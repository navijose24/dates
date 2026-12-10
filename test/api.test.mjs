import assert from 'node:assert/strict';
import { createAppServer } from '../server.mjs';

const server = createAppServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

async function req(path, opts = {}) {
  const res = await fetch(`${base}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json();
  return { status: res.status, data };
}

const testDate = '2099-05-15';
let drawingId = null;
let reminderId = null;
let countdownId = null;

try {
  // 1. Health check
  const health = await req('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);

  // 2. Day entry + cut date
  const putDay = await req(`/api/day/${testDate}`, {
    method: 'PUT',
    body: JSON.stringify({ note: 'Test note', label: 'Focus', is_cut: true, cut_style: 'slash', stamp: '★' }),
  });
  assert.equal(putDay.status, 200);
  assert.equal(putDay.data.entry.is_cut, 1);
  assert.equal(putDay.data.entry.cut_style, 'slash');

  // 3. Pen drawing stroke
  const postDraw = await req('/api/drawings', {
    method: 'POST',
    body: JSON.stringify({
      date: testDate,
      color: '#c24136',
      width: 3.5,
      tool: 'pen',
      points: [[0.1, 0.2], [0.5, 0.6], [0.8, 0.3]],
    }),
  });
  assert.equal(postDraw.status, 201);
  drawingId = postDraw.data.drawing.id;

  // 4. Reminder create + toggle
  const postRem = await req('/api/reminders', {
    method: 'POST',
    body: JSON.stringify({ date: testDate, time: '14:30', title: 'Test reminder', details: 'Check DB' }),
  });
  assert.equal(postRem.status, 201);
  reminderId = postRem.data.reminder.id;

  const patchRem = await req(`/api/reminders/${reminderId}`, {
    method: 'PATCH',
    body: JSON.stringify({ done: true }),
  });
  assert.equal(patchRem.status, 200);
  assert.equal(patchRem.data.reminder.done, 1);

  // 5. Countdown create
  const postCd = await req('/api/countdowns', {
    method: 'POST',
    body: JSON.stringify({ target_date: testDate, target_time: '09:00', title: 'Launch', color: '#2c5f8a' }),
  });
  assert.equal(postCd.status, 201);
  countdownId = postCd.data.countdown.id;

  // 6. Verify month read returns all persisted artifacts
  const monthRes = await req('/api/month?year=2099&month=5');
  assert.equal(monthRes.status, 200);
  assert.ok(monthRes.data.entries.some((e) => e.date === testDate && e.is_cut === 1));
  assert.ok(monthRes.data.drawings.some((d) => d.id === drawingId && d.points.length === 3));
  assert.ok(monthRes.data.reminders.some((r) => r.id === reminderId && r.done === 1));
  assert.ok(monthRes.data.countdowns.some((c) => c.id === countdownId));
  assert.equal(monthRes.data.monthSummaries[4].drawings, 1);

  // 7. Preferences round-trip
  const prefRes = await req('/api/preferences', {
    method: 'PUT',
    body: JSON.stringify({ motion_mode: 'subtle', desk_theme: 'forest' }),
  });
  assert.equal(prefRes.status, 200);
  assert.equal(prefRes.data.preferences.motion_mode, 'subtle');
  await req('/api/preferences', {
    method: 'PUT',
    body: JSON.stringify({ motion_mode: 'full', desk_theme: 'forest' }),
  });

  console.log('All PaperDesk API & SQLite persistence assertions passed.');
} finally {
  // Clean up test fixtures from DB
  if (drawingId) await req(`/api/drawings/${drawingId}`, { method: 'DELETE' });
  if (reminderId) await req(`/api/reminders/${reminderId}`, { method: 'DELETE' });
  if (countdownId) await req(`/api/countdowns/${countdownId}`, { method: 'DELETE' });
  await req(`/api/day/${testDate}`, {
    method: 'PUT',
    body: JSON.stringify({ note: '', label: '', is_cut: false, stamp: '' }),
  });
  server.close();
}
