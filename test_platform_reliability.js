const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const vm = require('vm');
const EventEmitter = require('events');

function createTimerHarness() {
  const timeouts = new Map();
  const intervals = new Map();
  return {
    timeouts,
    intervals,
    setTimeout(fn, delay) {
      const t = { fn, delay };
      timeouts.set(t, t);
      return t;
    },
    clearTimeout(t) { timeouts.delete(t); },
    setInterval(fn, delay) {
      const t = { fn, delay };
      intervals.set(t, t);
      return t;
    },
    clearInterval(t) { intervals.delete(t); }
  };
}

test('Twitch: detects silent stall via PING/PONG timeout and reconnects', () => {
  const h = createTimerHarness();
  const sockets = [];
  class FakeWS extends EventEmitter {
    constructor() {
      super();
      this.readyState = 1;
      this.sent = [];
      this.terminated = false;
      sockets.push(this);
    }
    send(data) { this.sent.push(data); }
    ping() { this.pinged = true; }
    terminate() { this.terminated = true; this.readyState = 3; }
    close() { this.readyState = 3; }
  }
  FakeWS.OPEN = 1;
  FakeWS.CONNECTING = 0;

  const ctx = {
    require(name) {
      if (name === 'ws') return FakeWS;
      if (name === 'https') return { get() { return { on() {} }; } };
      return require(name);
    },
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    fetch: async () => ({ ok: false }),
    AbortSignal: { timeout: () => undefined },
    Date,
    setTimeout: h.setTimeout,
    clearTimeout: h.clearTimeout,
    setInterval: h.setInterval,
    clearInterval: h.clearInterval
  };
  vm.runInNewContext(fs.readFileSync('platforms/twitch.js', 'utf8'), ctx);
  const client = new ctx.module.exports('canalteste');
  client.connect();

  assert.equal(sockets.length, 1);
  sockets[0].emit('open');
  sockets[0].emit('message', Buffer.from(':tmi.twitch.tv 366 justinfan1 #canalteste :End of /NAMES list\r\n'));
  assert.equal(client.status, 'connected');

  // Fire heartbeat interval -> sends PING and arms 15s PONG timeout
  const hb = [...h.intervals.values()].find(t => t.delay === 45000);
  assert.ok(hb);
  hb.fn();
  assert.ok(sockets[0].sent.includes('PING :keepalive\r\n'));

  // Fire 15s PONG timeout without any response -> must terminate & schedule reconnect
  const pongTimeout = [...h.timeouts.values()].find(t => t.delay === 15000);
  assert.ok(pongTimeout);
  pongTimeout.fn();
  assert.equal(sockets[0].terminated, true);
  assert.equal(client.status, 'disconnected');

  // Fire reconnect timer -> opens fresh socket
  const reconnect = [...h.timeouts.values()].find(t => t.delay === 2000);
  assert.ok(reconnect);
  reconnect.fn();
  assert.equal(sockets.length, 2);

  client.disconnect();
});

test('Twitch: fetchViewers does not mark status connected when chat socket is down', async () => {
  const h = createTimerHarness();
  class FakeWS extends EventEmitter {
    constructor() { super(); this.readyState = 3; }
    terminate() {}
    close() {}
  }
  FakeWS.OPEN = 1;
  FakeWS.CONNECTING = 0;

  const ctx = {
    require(name) {
      if (name === 'ws') return FakeWS;
      if (name === 'https') return { get() { return { on() {} }; } };
      return require(name);
    },
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    fetch: async () => ({
      ok: true,
      json: async () => ({ data: { user: { stream: { viewersCount: 42, title: 'Live' } } } })
    }),
    AbortSignal: { timeout: () => undefined },
    Date,
    setTimeout: h.setTimeout,
    clearTimeout: h.clearTimeout,
    setInterval: h.setInterval,
    clearInterval: h.clearInterval
  };
  vm.runInNewContext(fs.readFileSync('platforms/twitch.js', 'utf8'), ctx);
  const client = new ctx.module.exports('canalteste');
  client.status = 'disconnected';
  await client.fetchViewers();
  assert.equal(client.viewers, 42);
  assert.equal(client.status, 'disconnected');
  client.disconnect();
});

test('Kick: reconnects automatically on Centrifugo unsubscribe and silent stall', async () => {
  const h = createTimerHarness();
  const sockets = [];
  class FakeWS extends EventEmitter {
    constructor() {
      super();
      this.readyState = 1;
      this.sent = [];
      this.terminated = false;
      sockets.push(this);
    }
    send(data) { this.sent.push(data); }
    ping() {}
    terminate() { this.terminated = true; this.readyState = 3; }
    close() { this.readyState = 3; }
  }
  FakeWS.OPEN = 1;
  FakeWS.CONNECTING = 0;

  const ctx = {
    require(name) {
      if (name === 'ws') return FakeWS;
      return require(name);
    },
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    fetch: async (url) => {
      if (url.includes('realtime/auth/connection')) {
        return { ok: true, json: async () => ({ data: { token: 'tok_123' } }) };
      }
      return { ok: false };
    },
    AbortSignal: { timeout: () => undefined },
    Date,
    setTimeout: h.setTimeout,
    clearTimeout: h.clearTimeout,
    setInterval: h.setInterval,
    clearInterval: h.clearInterval
  };
  vm.runInNewContext(fs.readFileSync('platforms/kick.js', 'utf8'), ctx);
  const client = new ctx.module.exports('reiabraaozinho');
  await client.connect();

  assert.equal(sockets.length, 1);
  sockets[0].emit('open');
  sockets[0].emit('message', Buffer.from(JSON.stringify({ id: 1, connect: { ttl: 600 } })));
  sockets[0].emit('message', Buffer.from(JSON.stringify({ id: 2, subscribe: {} })));
  assert.equal(client.status, 'connected');

  // Centrifugo unsubscribes the chatroom -> must force reconnect
  sockets[0].emit('message', Buffer.from(JSON.stringify({ push: { channel: 'chatrooms.18421483.v2', unsubscribe: {} } })));
  assert.equal(sockets[0].terminated, true);
  assert.equal(client.status, 'disconnected');

  const reconnect = [...h.timeouts.values()].find(t => t.delay === 2000);
  assert.ok(reconnect);
  reconnect.fn();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sockets.length, 2);

  // Silent stall (>65s without data) on second socket -> must force reconnect
  sockets[1].emit('open');
  client.lastActivityAt = Date.now() - 70000;
  const hb = [...h.intervals.values()].find(t => t.delay === 20000);
  assert.ok(hb);
  hb.fn();
  assert.equal(sockets[1].terminated, true);

  client.disconnect();
});

test('TikTok: mid-stream disconnect retries directly and stale disconnect cannot kill new connection', async () => {
  const h = createTimerHarness();
  const connections = [];
  class Connection extends EventEmitter {
    constructor() { super(); connections.push(this); }
    connect() {
      return new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
    }
    disconnect() {}
  }
  const ctx = {
    require(name) {
      if (name === './tiktok-connection') return Object.assign(Connection, { normalizeChatEvent: v => v });
      if (name === 'tiktok-live-connector') return {};
      if (name === './gift-tracker') return require('./platforms/gift-tracker');
      return require(name);
    },
    module: { exports: {} },
    process: { env: {} },
    console: { log() {}, warn() {}, error() {} },
    Date,
    setTimeout: h.setTimeout,
    clearTimeout: h.clearTimeout,
    setInterval: h.setInterval,
    clearInterval: h.clearInterval
  };
  vm.runInNewContext(fs.readFileSync('platforms/tiktok.js', 'utf8'), ctx);
  const client = new ctx.module.exports('streamer');
  client.connect();
  connections[0].resolve({ roomId: '1', user_count: 1 });
  await new Promise(setImmediate);
  assert.equal(client.status, 'connected');

  // Mid-stream disconnect should schedule direct retry (5s), not get stuck offline
  connections[0].emit('disconnected');
  assert.equal(client.status, 'error');
  const retry = [...h.timeouts.values()].find(t => t.delay === 5000);
  assert.ok(retry);
  retry.fn();
  assert.equal(connections.length, 2);
  connections[1].resolve({ roomId: '2', user_count: 1 });
  await new Promise(setImmediate);
  assert.equal(client.status, 'connected');

  // Late disconnect from stale first connection must NOT kill active second connection
  connections[0].emit('disconnected');
  assert.equal(client.status, 'connected');
  assert.equal(client.tiktok, connections[1]);

  client.disconnect();
});

test('YouTube: transient polling error does not kill active LiveChat session', async () => {
  const h = createTimerHarness();
  const instances = [];
  class FakeLiveChat extends EventEmitter {
    constructor() { super(); this.stopped = false; instances.push(this); }
    async start() {
      this.emit('start', 'live123');
      return true;
    }
    stop() { this.stopped = true; }
  }

  const ctx = {
    require(name) {
      if (name === 'youtube-chat-next') return { LiveChat: FakeLiveChat };
      return require(name);
    },
    module: { exports: {} },
    console: { log() {}, warn() {}, error() {} },
    fetch: async () => ({ ok: false }),
    AbortSignal: { timeout: () => undefined },
    Date,
    setTimeout: h.setTimeout,
    clearTimeout: h.clearTimeout,
    setInterval: h.setInterval,
    clearInterval: h.clearInterval
  };
  vm.runInNewContext(fs.readFileSync('platforms/youtube.js', 'utf8'), ctx);
  const client = new ctx.module.exports('@canalteste');
  await client.connect();
  assert.equal(client.status, 'connected');

  // Transient error while connected should NOT schedule teardown or flip status to waiting
  instances[0].emit('error', new Error('ETIMEDOUT'));
  assert.equal(client.status, 'connected');
  assert.equal(instances[0].stopped, false);
  assert.equal(client.watcherTimer, null);

  // When youtube-chat-next actually ends, client reconnects cleanly
  instances[0].emit('end', 'Stopped after 5 consecutive errors');
  assert.equal(client.status, 'offline');
  assert.ok(client.watcherTimer);

  client.disconnect();
});

test('Server: broken client socket in broadcast does not block delivery to healthy clients and responds to ping', () => {
  const platforms = [];
  class Platform extends EventEmitter {
    constructor() { super(); platforms.push(this); }
    connect() {}
    disconnect() {}
  }
  Platform.normalizeTwitchChannel = Platform.normalizeTikTokChannel =
    Platform.normalizeYouTubeChannel = v => v;
  const app = { use() {}, get() {}, post() {}, delete() {} };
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
    __dirname,
    process: { on() {}, env: {} },
    console: { log() {}, error() {} },
    URL,
    setTimeout() {}
  });

  const broken = new EventEmitter();
  broken.readyState = 1;
  broken.send = () => { throw new Error('EPIPE'); };
  broken.terminate = () => { broken.terminated = true; };

  const healthy = new EventEmitter();
  healthy.readyState = 1;
  healthy.sent = [];
  healthy.send = raw => healthy.sent.push(JSON.parse(raw));

  wss.clients.add(broken);
  wss.clients.add(healthy);
  wss.emit('connection', healthy, { url: '/ws', socket: { remoteAddress: '127.0.0.1' } });

  // Healthy client must receive chat message even when broken client throws
  platforms[0].emit('message', { id: 'm1', platform: 'twitch', user: 'u', message: 'ola' });
  assert.equal(broken.terminated, true);
  assert.ok(healthy.sent.some(m => m.type === 'chat_message' && m.data.message === 'ola'));

  // Ping -> Pong
  healthy.emit('message', JSON.stringify({ type: 'ping' }));
  assert.ok(healthy.sent.some(m => m.type === 'pong'));
});
