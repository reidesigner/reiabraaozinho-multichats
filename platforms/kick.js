const WebSocket = require('ws');
const EventEmitter = require('events');
const crypto = require('crypto');

const KICK_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

class KickClient extends EventEmitter {
  constructor(channel) {
    super();
    let ch = (channel || '').trim();
    ch = ch.replace(/^(https?:\/\/)?(www\.)?kick\.com\//i, '').replace(/^@/, '').split('/')[0].split('?')[0].trim();
    this.channel = ch.toLowerCase();
    this.chatroomId = null;
    this.channelId = null;
    this.ws = null;
    this.reconnectTimer = null;
    this.pingInterval = null;
    this.viewerTimer = null;
    this.status = 'disconnected';
    this.statusMessage = '';
    this.msgIdCounter = 1;
    this.viewers = 0;
    this.isManualDisconnect = false;
  }

  setStatus(status, message = '') {
    if (this.isManualDisconnect) return;
    this.status = status;
    this.statusMessage = message;
    this.emit('status', { status, message });
  }

  async resolveChannel() {
    if (!this.channel) return false;

    // Fast-path known ID for reiabraaozinho
    if (this.channel === 'reiabraaozinho') {
      this.chatroomId = 18421483;
      this.channelId = 18681553;
      // Also fetch live viewers in background
      this.fetchViewers().catch(() => {});
      return true;
    }

    // Attempt 1: api/v1/channels/{channel}
    try {
      const res = await fetch(`https://kick.com/api/v1/channels/${this.channel}`, {
        signal: AbortSignal.timeout(6000),
        headers: {
          'User-Agent': KICK_USER_AGENT,
          'Accept': 'application/json'
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.chatroom?.id) {
          this.chatroomId = data.chatroom.id;
          this.channelId = data.id || data.user_id || data.chatroom.channel_id;

          const count = data.livestream ? (data.livestream.viewer_count || 0) : 0;
          this.viewers = count;
          this.emit('viewers', count);
          console.log(`[Kick] Canal "${this.channel}" resolvido via v1: Sala ${this.chatroomId}, Canal ${this.channelId}`);
          return true;
        }
      }
    } catch (e) {
      console.warn('[Kick] Tentativa 1 (v1) falhou:', e.message);
    }

    // Attempt 2: api/v2/channels/{channel}/chatroom
    try {
      const resChat = await fetch(`https://kick.com/api/v2/channels/${this.channel}/chatroom`, {
        signal: AbortSignal.timeout(6000),
        headers: {
          'User-Agent': KICK_USER_AGENT,
          'Accept': 'application/json'
        }
      });
      if (resChat.ok) {
        const dataChat = await resChat.json();
        if (dataChat.id) {
          this.chatroomId = dataChat.id;
          this.channelId = dataChat.channel_id || dataChat.id;
          console.log(`[Kick] Canal "${this.channel}" resolvido via v2/chatroom: Sala ${this.chatroomId}`);
          return true;
        }
      }
    } catch (e) {
      console.warn('[Kick] Tentativa 2 (v2/chatroom) falhou:', e.message);
    }

    // Attempt 3: api/v2/channels/{channel}
    try {
      const resV2 = await fetch(`https://kick.com/api/v2/channels/${this.channel}`, {
        signal: AbortSignal.timeout(6000),
        headers: {
          'User-Agent': KICK_USER_AGENT,
          'Accept': 'application/json'
        }
      });
      if (resV2.ok) {
        const dataV2 = await resV2.json();
        if (dataV2.chatroom?.id) {
          this.chatroomId = dataV2.chatroom.id;
          this.channelId = dataV2.id || dataV2.user_id;
          const count = dataV2.livestream ? (dataV2.livestream.viewer_count || 0) : 0;
          this.viewers = count;
          this.emit('viewers', count);
          console.log(`[Kick] Canal "${this.channel}" resolvido via v2: Sala ${this.chatroomId}, Canal ${this.channelId}`);
          return true;
        }
      }
    } catch (e) {
      console.warn('[Kick] Tentativa 3 (v2) falhou:', e.message);
    }

    // Attempt 4: Mobile User-Agent fallback
    try {
      const resMobile = await fetch(`https://kick.com/api/v1/channels/${this.channel}`, {
        signal: AbortSignal.timeout(6000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15',
          'Accept': 'application/json'
        }
      });
      if (resMobile.ok) {
        const dataMob = await resMobile.json();
        if (dataMob.chatroom?.id) {
          this.chatroomId = dataMob.chatroom.id;
          this.channelId = dataMob.id || dataMob.user_id;
          const count = dataMob.livestream ? (dataMob.livestream.viewer_count || 0) : 0;
          this.viewers = count;
          this.emit('viewers', count);
          console.log(`[Kick] Canal "${this.channel}" resolvido via Mobile: Sala ${this.chatroomId}, Canal ${this.channelId}`);
          return true;
        }
      }
    } catch (e) {
      console.warn('[Kick] Tentativa 4 (Mobile) falhou:', e.message);
    }

    return false;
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

    // Direct livestream endpoint (Fastest & most accurate)
    try {
      const res = await fetch(`https://kick.com/api/v2/channels/${this.channel}/livestream`, {
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': KICK_USER_AGENT,
          'Accept': 'application/json'
        }
      });
      if (res.ok) {
        const json = await res.json();
        // json.data is null if offline
        const count = json.data ? (json.data.viewers || 0) : 0;
        this.viewers = count;
        if (!this.isManualDisconnect) {
          this.emit('viewers', count);
        }
        return;
      }
    } catch (e) {}

    // Fallback: api/v1/channels/{channel}
    try {
      const res = await fetch(`https://kick.com/api/v1/channels/${this.channel}`, {
        signal: AbortSignal.timeout(5000),
        headers: {
          'User-Agent': KICK_USER_AGENT
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.chatroom?.id && !this.chatroomId) this.chatroomId = data.chatroom.id;
        if (data.id && !this.channelId) this.channelId = data.id;

        const count = data.livestream ? (data.livestream.viewer_count || data.livestream.viewers || 0) : 0;
        this.viewers = count;
        if (!this.isManualDisconnect) {
          this.emit('viewers', count);
        }
      }
    } catch (e) {}
  }

  async getGuestToken() {
    const clientId = crypto.randomUUID();
    const res = await fetch('https://web.kick.com/api/v1/realtime/auth/connection', {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
      headers: {
        'x-app-platform': 'web',
        'User-Agent': KICK_USER_AGENT,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Referer': 'https://kick.com/'
      },
      body: JSON.stringify({ client_id: clientId })
    });

    if (!res.ok) {
      throw new Error(`Auth endpoint retornou HTTP ${res.status}`);
    }

    const json = await res.json();
    if (!json.data?.token) {
      throw new Error('Nenhum token retornado na autenticação');
    }
    return json.data.token;
  }

  async connect() {
    this.isManualDisconnect = false;
    if (!this.channel) {
      this.setStatus('disabled', 'Canal Kick não configurado');
      return;
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.setStatus('connecting', `Conectando ao canal Kick ${this.channel}...`);
    this.startViewerPolling();

    try {
      if (!this.chatroomId) {
        const resolved = await this.resolveChannel();
        if (!resolved) {
          throw new Error(`Canal "${this.channel}" não encontrado na Kick`);
        }
      }

      if (this.isManualDisconnect) return;
      const token = await this.getGuestToken();
      if (this.isManualDisconnect) return;

      const wsUrl = 'wss://realtime.us-west-2.platform.kick.com/connection/websocket';
      this.ws = new WebSocket(wsUrl, {
        handshakeTimeout: 15000,
        headers: {
          'User-Agent': KICK_USER_AGENT
        }
      });

      this.ws.on('open', () => {
        if (this.isManualDisconnect) return;
        // Step 1: Handshake
        this.msgIdCounter = 1;
        this.ws.send(JSON.stringify({
          connect: {
            token: token,
            name: 'js'
          },
          id: this.msgIdCounter++
        }));
      });

      this.ws.on('message', (data) => {
        if (this.isManualDisconnect) return;
        const rawStr = data.toString();
        const lines = rawStr.split('\n');

        for (const str of lines) {
          const trimmed = str.trim();
          if (!trimmed) continue;

          // Centrifugo application-level heartbeat ping -> reply with pong ({})
          if (trimmed === '{}') {
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
              this.ws.send('{}');
            }
            continue;
          }

          try {
            const msg = JSON.parse(trimmed);

            // Handle connect response: Subscribe to chatroom and channel
            if (msg.id === 1 && msg.connect) {
              const channelsToSubscribe = [
                `chatrooms.${this.chatroomId}.v2`
              ];
              if (this.channelId) {
                channelsToSubscribe.push(`channel_${this.channelId}`);
              }

              for (const ch of channelsToSubscribe) {
                this.ws.send(JSON.stringify({
                  subscribe: { channel: ch },
                  id: this.msgIdCounter++
                }));
              }
            }

            // Handle subscription confirmation
            if (msg.subscribe) {
              this.setStatus('connected', `Conectado ao Kick (${this.channel})`);
            }

            // Handle incoming Centrifugo push or direct publication
            const pub = msg.push ? msg.push.pub : msg.pub;
            const channel = msg.push ? msg.push.channel : null;
            if (pub) {
              this.handlePublication(pub, channel);
            }

          } catch (e) {
            // Non-JSON frame
          }
        }
      });

      this.ws.on('close', (code, reason) => {
        if (this.isManualDisconnect) return;
        if (this.pingInterval) clearInterval(this.pingInterval);
        this.setStatus('disconnected', `Desconectado do Kick (código ${code})`);
        this.scheduleReconnect();
      });

      this.ws.on('error', (err) => {
        if (this.isManualDisconnect) return;
        this.setStatus('error', err.message || 'Erro de conexão Kick');
      });

    } catch (err) {
      if (this.isManualDisconnect) return;
      this.setStatus('error', err.message);
      this.scheduleReconnect();
    }
  }

  handlePublication(pub, channel) {
    try {
      let rawData = pub.data;
      if (!rawData) return;
      if (typeof rawData === 'string') {
        try { rawData = JSON.parse(rawData); } catch(e) {}
      }

      let data = rawData;
      let eventName = rawData.event || '';

      if (rawData.data) {
        if (typeof rawData.data === 'string') {
          try { data = JSON.parse(rawData.data); } catch(e) { data = rawData.data; }
        } else {
          data = rawData.data;
        }
      }

      // Viewer updates from Centrifugo (only when numeric)
      if (data && typeof data.viewers === 'number') {
        this.viewers = data.viewers;
        if (!this.isManualDisconnect) this.emit('viewers', data.viewers);
      } else if (data && typeof data.viewer_count === 'number') {
        this.viewers = data.viewer_count;
        if (!this.isManualDisconnect) this.emit('viewers', data.viewer_count);
      }

      // Check if this is a chat message
      if (
        eventName.includes('ChatMessageEvent') ||
        (data && (data.content !== undefined || data.message !== undefined))
      ) {
        const sender = data.sender || {};
        const username = sender.username || sender.slug || data.user || 'KickUser';
        const color = sender.identity?.color || '#53fc18';
        const content = data.content || data.message || '';
        const badges = [];

        if (Array.isArray(sender.identity?.badges)) {
          for (const b of sender.identity.badges) {
            badges.push(b.type || b.text || 'badge');
          }
        }

        console.log(`[Kick] Mensagem de ${username}: ${content}`);

        this.emit('message', {
          id: data.id || `kick_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          platform: 'kick',
          user: username,
          username: username,
          color: color,
          message: content,
          badges: badges,
          avatar: sender.profile_thumb || sender.profile_picture || sender.profile_image || sender.profile_pic || sender.identity?.avatar || null,
          timestamp: Date.now()
        });
      }
    } catch (e) {
      console.error('[Kick] Error parsing publication:', e.message);
    }
  }

  scheduleReconnect() {
    if (this.isManualDisconnect) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (!this.isManualDisconnect) {
        this.connect();
      }
    }, 6000);
  }

  disconnect() {
    this.isManualDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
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
    this.chatroomId = null;
    this.channelId = null;
    this.viewers = 0;
    this.removeAllListeners();
    this.status = 'disconnected';
    this.statusMessage = 'Desconectado manualmente';
  }
}

module.exports = KickClient;
