const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('events');
const start = require('./automatic-updates');

function fixture() {
  const updater = new EventEmitter();
  const tasks = new Map();
  let calls = 0;
  updater.checkForUpdates = async () => { calls++; };
  const schedule = (fn, delay) => { const task = { fn, delay }; tasks.set(task, task); return task; };
  const service = start(updater, {
    setTimeout: schedule, setInterval: schedule,
    clearTimeout: id => tasks.delete(id), clearInterval: id => tasks.delete(id)
  });
  return { updater, tasks, service, calls: () => calls };
}

test('checks on startup and every 15 minutes with automatic download and install on quit', async () => {
  const f = fixture();
  assert.equal(f.updater.autoDownload, true);
  assert.equal(f.updater.autoInstallOnAppQuit, true);
  await [...f.tasks.values()].find(t => t.delay === 7000).fn();
  await [...f.tasks.values()].find(t => t.delay === 900000).fn();
  assert.equal(f.calls(), 2);
  f.service.stop();
  assert.equal(f.tasks.size, 0);
  await f.service.check();
  assert.equal(f.calls(), 2);
});

test('does not interrupt an active download or a ready update and retries errors', async () => {
  const f = fixture();
  f.updater.emit('update-available');
  await f.service.check();
  assert.equal(f.calls(), 0);
  f.updater.emit('error', new Error('offline'));
  await f.service.check();
  assert.equal(f.calls(), 1);
  f.updater.emit('update-downloaded');
  await f.service.check();
  assert.equal(f.calls(), 1);
});

test('serializes simultaneous manual and automatic checks', async () => {
  const f = fixture();
  let done;
  let calls = 0;
  f.updater.checkForUpdates = () => { calls++; return new Promise(resolve => { done = resolve; }); };
  const pending = f.service.check();
  await f.service.check();
  assert.equal(calls, 1);
  done();
  await pending;
});
