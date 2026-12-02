const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const EventEmitter = require('events');

function fixture() {
  const timers = new Map();
  const connections = [];
  class Connection extends EventEmitter {
    constructor() { super(); connections.push(this); }
    connect() {
      return new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
    }
    disconnect() {}
  }
  const context = {
    require(name) {
      if (name === './tiktok-connection') return Object.assign(Connection, { normalizeChatEvent: value => value });
      if (name === 'tiktok-live-connector') return {};
      if (name === './gift-tracker') return require('./platforms/gift-tracker');
      return require(name);
    },
    module: { exports: {} }, process: { env: {} }, console,
    setTimeout(fn, delay) { const timer = { fn, delay }; timers.set(timer, timer); return timer; },
    clearTimeout(timer) { timers.delete(timer); },
    setInterval(fn, delay) { const timer = { fn, delay }; timers.set(timer, timer); return timer; },
    clearInterval(timer) { timers.delete(timer); }
  };
  vm.runInNewContext(fs.readFileSync('platforms/tiktok.js', 'utf8'), context);
  return { client: new context.module.exports('teste'), timers, connections };
}

test('connection failure retries without depending on live detection', async () => {
  const { client, timers, connections } = fixture();
  client.connect();
  connections[0].reject(new Error('network unavailable'));
  await new Promise(setImmediate);
  assert.equal(client.status, 'error');
  const retry = [...timers.values()].find(timer => timer.delay === 12000);
  assert.ok(retry);
  retry.fn();
  assert.equal(connections.length, 2);
  client.disconnect();
});

test('late connection success after timeout cannot mark TikTok connected', async () => {
  const { client, timers, connections } = fixture();
  client.connect();
  [...timers.values()].find(timer => timer.delay === 15000).fn();
  connections[0].resolve({ roomId: 'stale' });
  await new Promise(setImmediate);
  assert.equal(client.status, 'error');
  assert.equal(client.tiktok, null);
  assert.ok(client.reconnectTimer);
  client.disconnect();
});

test('manual disconnect cancels retry and ignores late rejection', async () => {
  const { client, timers, connections } = fixture();
  client.connect();
  client.disconnect();
  connections[0].reject(new Error('cancelled'));
  await new Promise(setImmediate);
  assert.equal(timers.size, 0);
  assert.equal(client.status, 'disconnected');
});

test('a stalled transport reconnects even when the socket still reports connected', async () => {
  const { client, timers, connections } = fixture();
  client.connect();
  client.viewers = 1;
  connections[0].resolve({ roomId: 'active' });
  await new Promise(setImmediate);
  const monitor = [...timers.values()].find(timer => timer.delay === 15000);
  assert.ok(monitor);
  client.lastPacketAt = Date.now() - 91000;
  monitor.fn();
  assert.equal(client.tiktok, null);
  assert.equal(client.status, 'error');
  assert.ok(client.reconnectTimer);
  client.disconnect();
});
