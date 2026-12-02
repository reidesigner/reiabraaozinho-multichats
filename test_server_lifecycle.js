const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture({ failSave = false } = {}) {
  const platforms = [];
  class Platform extends EventEmitter {
    constructor(channel) { super(); this.channel = channel; this.connects = 0; this.disconnects = 0; platforms.push(this); }
    connect() { this.connects++; }
    disconnect() { this.disconnects++; }
  }
  Platform.normalizeTwitchChannel = Platform.normalizeTikTokChannel = Platform.normalizeYouTubeChannel = value => value;
  const routes = new Map();
  const web = { use() {}, get: (p, fn) => routes.set('GET ' + p, fn), post: (p, fn) => routes.set('POST ' + p, fn), delete: (p, fn) => routes.set('DELETE ' + p, fn) };
  const express = Object.assign(() => web, { json() {}, static() {} });
  let sockets;
  class SocketServer extends EventEmitter { constructor() { super(); this.clients = new Set(); sockets = this; } }
  const server = new EventEmitter();
  server.listen = (_port, fn) => { server.start = fn; };
  let saved;
  const fakeFs = { existsSync: () => false, writeFileSync(_file, data) { if (failSave) throw Error('disk full'); saved = JSON.parse(data); }, renameSync() {} };
  vm.runInNewContext(fs.readFileSync('server.js', 'utf8'), {
    require(name) {
      if (name.startsWith('./platforms/')) return Platform;
      if (name === 'express') return express;
      if (name === 'http') return { createServer: () => server };
      if (name === 'ws') return { Server: SocketServer, OPEN: 1 };
      if (name === 'fs') return fakeFs;
      return require(name);
    }, __dirname, process: { on() {}, env: {} }, console: { log() {}, error() {} },
    URL, setTimeout() {}
  });
  const call = (route, body = {}) => {
    let result, status = 200;
    routes.get(route)({ body, query: {} }, { status(code) { status = code; return this; }, json(data) { result = data; } });
    return { status, result };
  };
  const connect = () => {
    const socket = new EventEmitter();
    socket.readyState = 1;
    socket.messages = [];
    socket.send = raw => socket.messages.push(JSON.parse(raw));
    sockets.clients.add(socket);
    sockets.emit('connection', socket, { url: '/ws', socket: { remoteAddress: 'test' } });
    return socket;
  };
  return { platforms, routes, server, call, connect, saved: () => saved };
}

test('platforms start only after the HTTP port is acquired; radar endpoints are removed', () => {
  const f = fixture();
  assert.ok(f.platforms.every(p => p.connects === 0));
  f.server.start();
  assert.ok(f.platforms.every(p => p.connects === 1));
  assert.ok([...f.routes.keys()].every(route => !route.includes('radar')));
});

test('changing TikTok channel reconnects only TikTok and removes old radar settings', () => {
  const f = fixture();
  f.server.start();
  const { result } = f.call('POST /api/config', { tiktok: 'canal_novo', radarEnabled: true });
  assert.equal(result.success, true);
  assert.equal(f.platforms.length, 5);
  assert.deepEqual(f.platforms.slice(0, 4).map(p => p.disconnects), [0, 0, 1, 0]);
  assert.equal(f.platforms[4].channel, 'canal_novo');
  assert.equal(f.platforms[4].connects, 1);
  assert.equal('radarEnabled' in f.saved(), false);
});

test('failed persistence keeps current channels and connections intact', () => {
  const f = fixture({ failSave: true });
  const before = f.call('GET /api/config').result.tiktok;
  assert.equal(f.call('POST /api/config', { tiktok: 'novo' }).status, 500);
  assert.equal(f.call('GET /api/config').result.tiktok, before);
  assert.ok(f.platforms.every(p => p.disconnects === 0));
});

test('simulated messages are marked and cannot overwrite real connection status or stats', () => {
  const f = fixture();
  const socket = f.connect();
  const before = JSON.stringify(f.call('GET /api/status').result);
  for (const type of ['test_twitch_live', 'test_tiktok_live', 'test_youtube_live', 'test_viewers']) {
    socket.emit('message', JSON.stringify({ type, data: { platform: 'tiktok', viewers: 999 } }));
  }
  socket.emit('message', JSON.stringify({ type: 'test_message', data: { platform: 'tiktok', user: 'test', message: 'oi' } }));
  assert.equal(JSON.stringify(f.call('GET /api/status').result), before);
  const messages = socket.messages.filter(message => message.type === 'chat_message');
  assert.equal(messages.length, 4);
  assert.ok(messages.every(message => message.data.isTest === true));
});
