const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const EventEmitter = require('events');
const ChatHistory = require('./chat-history');

test('preserves repeated text and missing IDs; drops only matching platform IDs', () => {
  const history = new ChatHistory();
  const msg = { platform: 'twitch', user: 'viewer', message: 'oi' };
  assert.ok(history.add({ ...msg, id: '1' }));
  assert.ok(history.add({ ...msg, id: '2' }));
  assert.equal(history.add({ ...msg, id: '1' }), null);
  assert.ok(history.add({ ...msg, platform: 'kick', id: '1' }));
  assert.ok(history.add(msg));
  assert.ok(history.add(msg));
  assert.equal(history.since().length, 5);
});

test('returns only missed messages and bounds retained history', () => {
  const history = new ChatHistory(2);
  const first = history.add({ id: '1', platform: 'twitch' });
  const second = history.add({ id: '2', platform: 'twitch' });
  assert.deepEqual(history.since(first.deliveryId), [second]);
  const third = history.add({ id: '3', platform: 'twitch' });
  assert.deepEqual(history.since(second.deliveryId), [third]);
  assert.deepEqual(history.since('expired'), [second, third]);
});

test('overlay accepts equal text with distinct IDs and advances past hidden joins', () => {
  const source = fs.readFileSync('public/js/overlay.js', 'utf8');
  const start = source.indexOf('  const recentMsgIds = new Set();');
  const end = source.indexOf('    // Fade out welcome', start);
  const context = vm.createContext({ config: { showTikTokJoins: false } });
  vm.runInContext(source.slice(start, end) + '\nreturn true; }\n' +
    'globalThis.add = addMessage; globalThis.cursor = () => lastDeliveryId;', context);
  const msg = { platform: 'twitch', user: 'viewer', message: 'oi' };
  assert.equal(context.add({ ...msg, id: '1', deliveryId: 'a' }), true);
  assert.equal(context.add({ ...msg, id: '2', deliveryId: 'b' }), true);
  assert.equal(context.add({ ...msg, id: '2', deliveryId: 'b' }), undefined);
  assert.equal(context.add({ ...msg, isJoin: true, deliveryId: 'c' }), undefined);
  assert.equal(context.cursor(), 'c');
});

test('server replays messages missed by a disconnected overlay', () => {
  const platforms = [];
  class Platform extends EventEmitter {
    constructor() { super(); platforms.push(this); }
    connect() {}
    setRadarEnabled() {}
  }
  Platform.normalizeTwitchChannel = Platform.normalizeTikTokChannel =
    Platform.normalizeYouTubeChannel = value => value;
  const routes = new Map();
  const app = { use() {}, get: (path, handler) => routes.set(path, handler), post() {}, delete() {} };
  const express = Object.assign(() => app, { json() {}, static() {} });
  let wss;
  class SocketServer extends EventEmitter {
    constructor() { super(); this.clients = new Set(); wss = this; }
  }
  const server = new EventEmitter();
  server.listen = () => {};
  vm.runInNewContext(fs.readFileSync('server.js', 'utf8'), {
    require(name) {
      if (name.startsWith('./platforms/')) return Platform;
      if (name === 'express') return express;
      if (name === 'http') return { createServer: () => server };
      if (name === 'ws') return { Server: SocketServer, OPEN: 1 };
      if (name === 'fs') return { existsSync: () => false };
      return require(name);
    },
    __dirname: __dirname,
    process: { on() {}, env: {} },
    console: { log() {}, error() {} },
    URL, setTimeout
  });
  const emit = id => platforms[0].emit('message', { id, platform: 'twitch', user: 'viewer', message: 'oi' });
  const connect = after => {
    const ws = new EventEmitter();
    ws.send = raw => { ws.init = JSON.parse(raw); };
    wss.emit('connection', ws, { url: `/ws${after ? '?after=' + after : ''}`, socket: {} });
    return ws.init.data.chatHistory;
  };
  emit('1');
  const initial = connect();
  assert.equal(initial.length, 1);
  emit('2');
  emit('2');
  const replay = connect(initial[0].deliveryId);
  assert.equal(replay.length, 1);
  assert.equal(replay[0].id, '2');
  let response;
  routes.get('/api/chat/history')({ query: {} }, { json: data => { response = data; } });
  assert.equal(response.messages.length, 2);
});
