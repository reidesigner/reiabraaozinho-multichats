const WebSocket = require('ws');
const EventEmitter = require('events');
const https = require('https');

// Global avatar cache: login -> avatarUrl (persists across reconnects)
const twitchAvatarCache = new Map();

function fetchTwitchAvatar(username) {
  if (!username) return;
  const login = username.toLowerCase().trim();
  if (twitchAvatarCache.has(login)) return;

  // Mark as pending to avoid redundant calls
  twitchAvatarCache.set(login, null);

  const req = https.get(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(login)}`, {
    headers: { 'User-Agent': 'ReiAbraaozinhoMultiChats/1.0' },
    timeout: 3000
  }, (res) => {
    let raw = '';
    res.on('data', chunk => raw += chunk);
    res.on('end', () => {
      try {
        if (res.statusCode === 200) {
          const data = JSON.parse(raw);
          if (Array.isArray(data) && data[0] && data[0].logo) {
            twitchAvatarCache.set(login, data[0].logo);
          }
        }
      } catch (e) {}
    });
  });
  req.on('error', () => {});
  req.on('timeout', () => req.destroy());
}

function normalizeTwitchChannel(input) {
  if (!input) return '';
  let str = String(input).trim();
  const match = str.match(/(?:https?:\/\/)?(?:www\.)?twitch\.tv\/(?:popout\/)?([a-zA-Z0-9_]+)/i);
  if (match && match[1]) {
    return match[1].toLowerCase();
  }
  str = str.replace(/^#/, '').replace(/^@/, '');
  str = str.split('/')[0].split('?')[0].trim();
  return str.toLowerCase();
}

class TwitchClient extends EventEmitter {
  constructor(channel) {
    super();
    this.channel = normalizeTwitchChannel(channel);
    this.ws = null;
    this.reconnectTimer = null;
    this.viewerTimer = null;
    this.heartbeatTimer = null;
    this.pongTimer = null;
    this.lastActivityAt = 0;
    this.isJoined = false;
    this.status = 'disconnected';
    this.statusMessage = '';
    this.viewers = 0;
    this.isManualDisconnect = false;

  }

  isChatSocketReady() {
    return !!(this.isJoined && this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  stopHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pongTimer) {
      clearTimeout(this.pongTimer);
      this.pongTimer = null;
    }
  }

  startHeartbeat(socket) {
    this.stopHeartbeat();
    this.lastActivityAt = Date.now();
    this.heartbeatTimer = setInterval(() => {
      if (this.isManualDisconnect || this.ws !== socket) {
        this.stopHeartbeat();
        return;
      }
      if (socket.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastActivityAt > 75000) {
        console.warn(`[Twitch] Conexão com #${this.channel} sem resposta. Reconectando...`);
        this.forceReconnect(socket, 'Conexão Twitch sem resposta. Reconectando...');
        return;
      }
      try {
        socket.send('PING :keepalive\r\n');
        if (typeof socket.ping === 'function') socket.ping();
      } catch (e) {
        this.forceReconnect(socket, 'Falha ao enviar heartbeat Twitch. Reconectando...');
        return;
      }
      if (this.pongTimer) clearTimeout(this.pongTimer);
      this.pongTimer = setTimeout(() => {
        if (this.isManualDisconnect || this.ws !== socket) return;
        console.warn(`[Twitch] Timeout de PONG em #${this.channel}. Reconectando...`);
        this.forceReconnect(socket, 'Twitch parou de responder. Reconectando...');
      }, 15000);
    }, 45000);
  }

  forceReconnect(socket, reason = 'Reconectando ao chat da Twitch...', delay = 2000) {
    if (this.isManualDisconnect) return;
    if (socket && this.ws !== socket) return;
    this.stopHeartbeat();
    this.isJoined = false;
    const current = this.ws;
    this.ws = null;
    if (current) {
      try { current.removeAllListeners(); } catch (e) {}
      try { current.terminate(); } catch (e) { try { current.close(); } catch (_) {} }
    }
    this.setStatus('disconnected', reason);
    this.scheduleReconnect(delay);
  }

  setStatus(status, message = '') {
    if (this.isManualDisconnect) return;
    if (this.status === status && this.statusMessage === message) return;
    this.status = status;
    this.statusMessage = message;
    this.emit('status', { status, message });
  }

  startViewerPolling() {
    this.stopViewerPolling();
    this.fetchViewers();
    this.viewerTimer = setInterval(() => {
      if (!this.isManualDisconnect) {
        this.fetchViewers();
      }
    }, 15000);
  }

  stopViewerPolling() {
    if (this.viewerTimer) {
      clearInterval(this.viewerTimer);
      this.viewerTimer = null;
    }
  }

  async fetchViewers() {
    if (!this.channel || this.isManualDisconnect) return;

    // 1. Twitch Official GQL API (<30ms, direto dos servidores da Twitch, sem limite)
    try {
      const res = await fetch('https://gql.twitch.tv/gql', {
        method: 'POST',
        headers: {
          'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          query: `query { user(login: "${this.channel}") { id displayName stream { id viewersCount createdAt title } } }`
        }),
        signal: AbortSignal.timeout(4000)
      });
      if (res.ok) {
        const data = await res.json();
        const user = data?.data?.user;
        if (user) {
          const stream = user.stream;
          const isLive = stream !== null && stream !== undefined;
          const count = isLive ? Math.max(0, parseInt(stream.viewersCount, 10) || 0) : 0;
          this.viewers = count;
          if (!this.isManualDisconnect) {
            this.emit('viewers', count);
            if (this.isChatSocketReady()) {
              if (isLive) {
                const streamTitle = stream.title ? ` • ${stream.title.slice(0, 32)}` : '';
                this.setStatus('connected', `Ao vivo (${count} ${count === 1 ? 'espectador' : 'espectadores'})${streamTitle}`);
              } else {
                this.setStatus('waiting', `Conectado a #${this.channel} (Aguardando live entrar ao vivo)`);
              }
            }
          }
          return;
        }
      }
    } catch (e) {}

    // 2. Fallback: ivr.fi
    try {
      const res = await fetch(`https://api.ivr.fi/v2/twitch/user?login=${encodeURIComponent(this.channel)}`, {
        headers: { 'User-Agent': 'ReiAbraaozinhoMultiChats/1.0' },
        signal: AbortSignal.timeout(4000)
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data[0]) {
          const stream = data[0].stream;
          const isLive = stream !== null && stream !== undefined;
          const count = isLive ? Math.max(0, parseInt(stream.viewersCount || stream.viewers, 10) || 0) : 0;
          this.viewers = count;
          if (!this.isManualDisconnect) {
            this.emit('viewers', count);
            if (this.isChatSocketReady()) {
              if (isLive) {
                this.setStatus('connected', `Ao vivo (${count} espectadores)`);
              } else {
                this.setStatus('waiting', `Conectado a #${this.channel} (Aguardando live entrar ao vivo)`);
              }
            }
          }
          return;
        }
      }
    } catch (e) {}

    // 3. Fallback: DecAPI
    try {
      const res2 = await fetch(`https://decapi.me/twitch/viewercount/${encodeURIComponent(this.channel)}`, {
        signal: AbortSignal.timeout(4000)
      });
      if (res2.ok) {
        const text = (await res2.text()).trim();
        const count = /^\d+$/.test(text) ? parseInt(text, 10) : 0;
        this.viewers = count;
        if (!this.isManualDisconnect) {
          this.emit('viewers', count);
          if (count > 0 && this.isChatSocketReady()) {
            this.setStatus('connected', `Ao vivo (${count} espectadores)`);
          }
        }
      }
    } catch (e) {}
  }

  connect() {
    this.isManualDisconnect = false;
    if (!this.channel) {
      this.setStatus('disabled', 'Canal Twitch não configurado');
      return;
    }

    // Prefetch channel avatar and viewers immediately
    fetchTwitchAvatar(this.channel);
    this.startViewerPolling();

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setStatus('connecting', `Conectando ao canal #${this.channel}...`);

    try {
      const socket = new WebSocket('wss://irc-ws.chat.twitch.tv:443', { handshakeTimeout: 15000 });
      this.ws = socket;
      this.isJoined = false;

      socket.on('open', () => {
        if (this.isManualDisconnect || this.ws !== socket) return;
        this.lastActivityAt = Date.now();
        const nick = 'justinfan' + Math.floor(10000 + Math.random() * 89999);
        socket.send('CAP REQ :twitch.tv/tags twitch.tv/commands\r\n');
        socket.send('PASS oauth:SCHMOOPIE\r\n');
        socket.send(`NICK ${nick}\r\n`);
        socket.send(`JOIN #${this.channel}\r\n`);
        this.startHeartbeat(socket);
      });

      socket.on('pong', () => {
        if (this.isManualDisconnect || this.ws !== socket) return;
        this.lastActivityAt = Date.now();
        if (this.pongTimer) {
          clearTimeout(this.pongTimer);
          this.pongTimer = null;
        }
      });

      socket.on('message', (data) => {
        if (this.isManualDisconnect || this.ws !== socket) return;
        this.lastActivityAt = Date.now();
        if (this.pongTimer) {
          clearTimeout(this.pongTimer);
          this.pongTimer = null;
        }
        const text = data.toString();
        const lines = text.split('\r\n');
        for (const line of lines) {
          if (!line.trim()) continue;
          this.parseIrcLine(line);
        }
      });

      socket.on('close', (code) => {
        if (this.isManualDisconnect || this.ws !== socket) return;
        this.stopHeartbeat();
        this.isJoined = false;
        this.ws = null;
        this.setStatus('disconnected', `Desconectado (código ${code})`);
        this.scheduleReconnect();
      });

      socket.on('error', (err) => {
        if (this.isManualDisconnect || this.ws !== socket) return;
        this.forceReconnect(socket, err.message || 'Erro de conexão Twitch', 5000);
      });

    } catch (e) {
      if (this.isManualDisconnect) return;
      this.setStatus('error', e.message);
      this.scheduleReconnect();
    }
  }

  scheduleReconnect(delay = 5000) {
    if (this.isManualDisconnect) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.isManualDisconnect) {
        this.connect();
      }
    }, delay);
  }

  parseIrcLine(line) {
    // Twitch can request a reconnect without closing the transport first.
    if (/^(?::\S+\s+)?RECONNECT(?:\s|$)/.test(line)) {
      this.forceReconnect(this.ws, 'Twitch solicitou reconexão. Reconectando...', 1000);
      return;
    }
    // Respond to PING immediately
    if (line.startsWith('PING')) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send('PONG :tmi.twitch.tv\r\n');
      }
      return;
    }
    if (/^(?::\S+\s+)?PONG(?:\s|$)/.test(line)) {
      return;
    }

    // Connected successfully to room (ROOMSTATE or 366 End of /NAMES list)
    if (line.includes(' 366 ') || line.includes(' ROOMSTATE ')) {
      this.isJoined = true;
      this.setStatus('connected', `Conectado a #${this.channel}`);
      return;
    }

    // PRIVMSG format with tags:
    if (line.includes('PRIVMSG')) {
      try {
        const rawTags = {};
        let rest = line;

        if (line.startsWith('@')) {
          const spaceIdx = line.indexOf(' ');
          if (spaceIdx !== -1) {
            const tagSection = line.substring(1, spaceIdx);
            rest = line.substring(spaceIdx + 1);

            const tagParts = tagSection.split(';');
            for (const part of tagParts) {
              const eqIdx = part.indexOf('=');
              if (eqIdx !== -1) {
                const k = part.substring(0, eqIdx);
                const v = part.substring(eqIdx + 1);
                rawTags[k] = v;
              }
            }
          }
        }

        const colonIdx = rest.indexOf(' :');
        if (colonIdx !== -1) {
          const prefixAndCmd = rest.substring(0, colonIdx);
          const messageText = rest.substring(colonIdx + 2);

          const userMatch = prefixAndCmd.match(/^:([^!]+)!/);
          const username = (userMatch ? userMatch[1] : 'TwitchUser').toLowerCase();
          const displayName = rawTags['display-name'] || username;
          const color = rawTags['color'] || '#a970ff';
          const badges = [];

          if (rawTags['badges']) {
            const badgeItems = rawTags['badges'].split(',');
            for (const b of badgeItems) {
              const [name] = b.split('/');
              if (name) badges.push(name);
            }
          }

          console.log(`[Twitch] Mensagem de ${displayName}: ${messageText}`);

          const userAvatar = twitchAvatarCache.get(username) || null;
          if (!twitchAvatarCache.has(username)) {
            fetchTwitchAvatar(username);
          }

          this.emit('message', {
            id: rawTags['id'] || `tw_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            platform: 'twitch',
            user: displayName,
            username: username,
            color: color,
            message: messageText,
            twitchEmotes: rawTags['emotes'] || null,
            badges: badges,
            avatar: userAvatar,
            timestamp: Date.now()
          });
        }
      } catch (err) {
        console.error('[Twitch] Error parsing line:', err.message);
      }
      return;
    }

  }

  disconnect() {
    this.isManualDisconnect = true;
    this.isJoined = false;
    this.stopHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.stopViewerPolling();
    if (this.ws) {
      try {
        this.ws.removeAllListeners();
        this.ws.terminate();
      } catch (e) {
        try { this.ws.close(); } catch (err) {}
      }
      this.ws = null;
    }
    this.viewers = 0;
    this.removeAllListeners();
    this.status = 'disconnected';
    this.statusMessage = 'Desconectado manualmente';
  }
}

module.exports = TwitchClient;
module.exports.normalizeTwitchChannel = normalizeTwitchChannel;
