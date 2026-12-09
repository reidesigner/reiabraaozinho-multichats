const EventEmitter = require('events');
const { LiveChat } = require('youtube-chat-next');

function normalizeYouTubeChannel(input) {
  if (!input) return '';
  let str = String(input).trim();

  // Full URL matching
  // 1. https://www.youtube.com/watch?v=VIDEO_ID
  const watchMatch = str.match(/(?:https?:\/\/)?(?:www\.)?youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/i);
  if (watchMatch && watchMatch[1]) {
    return watchMatch[1];
  }

  // 2. https://youtu.be/VIDEO_ID
  const shortMatch = str.match(/(?:https?:\/\/)?youtu\.be\/([a-zA-Z0-9_-]{11})/i);
  if (shortMatch && shortMatch[1]) {
    return shortMatch[1];
  }

  // 3. https://www.youtube.com/channel/UCxxxxxxxx
  const channelMatch = str.match(/(?:https?:\/\/)?(?:www\.)?youtube\.com\/channel\/(UC[a-zA-Z0-9_-]+)/i);
  if (channelMatch && channelMatch[1]) {
    return channelMatch[1];
  }

  // 4. https://www.youtube.com/@handle/live or https://www.youtube.com/@handle
  const handleUrlMatch = str.match(/(?:https?:\/\/)?(?:www\.)?youtube\.com\/@?([a-zA-Z0-9_.-]+)/i);
  if (handleUrlMatch && handleUrlMatch[1]) {
    return '@' + handleUrlMatch[1].replace(/\/.*$/, '').replace(/\?.*$/, '').trim();
  }

  // If starts with UC (channel ID) or is 11-char video ID
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(str)) {
    return str;
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(str)) {
    return str;
  }

  // Clean handle
  str = str.replace(/^@/, '').split('/')[0].split('?')[0].trim();
  if (str) {
    return '@' + str;
  }
  return '';
}

function getLiveChatIdObject(identifier) {
  if (!identifier) return null;
  const clean = String(identifier).trim();
  if (/^UC[a-zA-Z0-9_-]{22}$/.test(clean)) {
    return { channelId: clean };
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return { liveId: clean };
  }
  let handle = clean;
  if (!handle.startsWith('@')) {
    handle = '@' + handle;
  }
  return { handle };
}

class YouTubeClient extends EventEmitter {
  constructor(channel) {
    super();
    this.rawChannel = (channel || '').trim();
    this.channel = normalizeYouTubeChannel(channel);
    this.liveChat = null;
    this.liveId = null;
    this.watcherTimer = null;
    this.viewerTimer = null;
    this.status = 'disconnected';
    this.statusMessage = '';
    this.isConnecting = false;
    this.isManualDisconnect = false;
    this.viewers = 0;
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
    if (this.isManualDisconnect || !this.liveId) return;

    try {
      const url = `https://www.youtube.com/watch?v=${this.liveId}`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cookie': 'SOCS=CAI'
        },
        signal: AbortSignal.timeout(5000)
      });

      if (res.ok) {
        const html = await res.text();
        const m = html.match(/"originalViewCount":"(\d+)"/) ||
                  html.match(/"viewCount":\{"videoViewCountRenderer":\{"viewCount":\{"runs":\[\{"text":"([^"]+)"\}/);

        if (m && m[1]) {
          const rawNum = m[1].replace(/[^0-9]/g, '');
          const count = parseInt(rawNum, 10);
          if (!isNaN(count) && count >= 0) {
            this.viewers = count;
            if (!this.isManualDisconnect) {
              this.emit('viewers', count);
            }
          }
        }
      }
    } catch (e) {}
  }

  startLiveWatcher(delay = 12000) {
    if (this.isManualDisconnect || !this.channel) return;
    this.stopLiveWatcher();

    this.watcherTimer = setTimeout(() => {
      if (this.isManualDisconnect || this.isConnecting) return;
      this.connect();
    }, delay);
  }

  stopLiveWatcher() {
    if (this.watcherTimer) {
      clearTimeout(this.watcherTimer);
      this.watcherTimer = null;
    }
  }

  async connect() {
    this.isManualDisconnect = false;
    if (!this.channel) {
      this.setStatus('disabled', 'Canal YouTube não configurado');
      return;
    }

    if (this.isConnecting) return;
    this.isConnecting = true;
    this.stopLiveWatcher();

    this.setStatus('connecting', `Conectando ao YouTube (${this.channel})...`);

    try {
      if (this.liveChat) {
        try { this.liveChat.removeAllListeners(); } catch (e) {}
        try { this.liveChat.stop(); } catch (e) {}
        this.liveChat = null;
      }

      const idObj = getLiveChatIdObject(this.channel);
      if (!idObj) {
        this.isConnecting = false;
        this.setStatus('error', 'Identificador do canal YouTube inválido');
        return;
      }

      // Create LiveChat instance with floor interval 1000ms and mode "live" (all messages, unfiltered)
      const liveChat = new LiveChat(idObj, 1000, 'live');
      this.liveChat = liveChat;

      liveChat.on('start', (liveId) => {
        if (this.isManualDisconnect || this.liveChat !== liveChat) return;
        this.isConnecting = false;
        this.liveId = liveId;
        console.log(`[YouTube] 🚀 Conectado ao chat ao vivo! (Live ID: ${liveId})`);
        this.setStatus('connected', `Ao vivo no YouTube! (Vídeo: ${liveId})`);
        this.startViewerPolling();
      });

      liveChat.on('chat', (chatItem) => {
        if (this.isManualDisconnect || this.liveChat !== liveChat) return;
        try {
          if (!chatItem) return;
          const author = chatItem.author || {};
          const displayName = author.name || 'YouTubeUser';
          const avatar = author.thumbnail?.url || null;
          const rawMsg = (chatItem.message || []).map(m => ('text' in m ? m.text : (m.emojiText || ''))).join('');

          const isSuperChat = !!chatItem.superchat;
          const superChatAmount = chatItem.superchat?.amount || '';
          const superChatColor = chatItem.superchat?.color || '#ffd700';

          const badges = [];
          if (chatItem.isOwner) badges.push('owner');
          if (chatItem.isModerator) badges.push('moderator');
          if (chatItem.isMembership) badges.push('member');
          if (chatItem.isVerified) badges.push('verified');
          if (isSuperChat) badges.push('superchat');

          let displayMessage = rawMsg;
          if (isSuperChat) {
            displayMessage = `💰 Super Chat (${superChatAmount}): ${rawMsg}`;
          }

          console.log(`[YouTube] Mensagem de ${displayName}: ${displayMessage}`);

          this.emit('message', {
            id: chatItem.id || `yt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            platform: 'youtube',
            user: displayName,
            username: author.channelId || displayName,
            color: isSuperChat ? superChatColor : '#ff0000',
            message: displayMessage,
            badges: badges,
            avatar: avatar,
            isSuperChat: isSuperChat,
            superChatAmount: superChatAmount,
            timestamp: chatItem.timestamp ? new Date(chatItem.timestamp).getTime() : Date.now()
          });
        } catch (e) {
          console.error('[YouTube] Erro ao processar mensagem:', e.message);
        }
      });

      liveChat.on('end', (reason) => {
        if (this.isManualDisconnect || this.liveChat !== liveChat) return;
        console.log(`[YouTube] Transmissão ao vivo encerrada: ${reason || 'Fim da live'}`);
        this.isConnecting = false;
        this.liveChat = null;
        this.liveId = null;
        this.setStatus('offline', 'Live no YouTube encerrada. Aguardando próxima...');
        this.stopViewerPolling();
        this.viewers = 0;
        this.emit('viewers', 0);
        this.startLiveWatcher(12000);
      });

      liveChat.on('error', (err) => {
        if (this.isManualDisconnect || this.liveChat !== liveChat) return;
        const msg = String(err?.message || err || '');
        const isNotLive = msg.includes('No live stream') || msg.includes('not found') || msg.includes('NotLiveError') || msg.includes('404');
        const isRateLimit = msg.includes('Rate limit') || msg.includes('RateLimitError') || msg.includes('429');

        if (isNotLive) {
          this.isConnecting = false;
          try { liveChat.removeAllListeners(); liveChat.stop(); } catch (e) {}
          this.liveChat = null;
          this.liveId = null;
          this.setStatus('waiting', `Aguardando live iniciar no YouTube (${this.channel})...`);
          this.stopViewerPolling();
          this.viewers = 0;
          this.emit('viewers', 0);
          this.startLiveWatcher(12000);
        } else if (this.isConnecting) {
          // Initial start() failed; start() will return false and schedule retry
          if (isRateLimit) {
            this.setStatus('error', 'YouTube: Limite temporário da API. Retentando em instantes...');
          } else {
            this.setStatus('waiting', `Aguardando live iniciar no YouTube (${this.channel})...`);
          }
        } else {
          // Transient polling error while liveChat is already active:
          // youtube-chat-next retries up to 5 times with exponential backoff and emits 'end' if exhausted.
          console.warn(`[YouTube] Aviso temporário durante polling (${this.channel}): ${msg.substring(0, 120)}`);
        }
      });

      const started = await liveChat.start();
      if (this.liveChat !== liveChat) return;
      this.isConnecting = false;

      if (!started) {
        this.liveChat = null;
        const delay = this.status === 'error' ? 30000 : 12000;
        if (this.status !== 'error') {
          this.setStatus('waiting', `Aguardando live iniciar no YouTube (${this.channel})...`);
        }
        this.startLiveWatcher(delay);
      }
    } catch (err) {
      this.isConnecting = false;
      const msg = String(err?.message || err || '');
      const isNotLive = msg.includes('No live stream') || msg.includes('not found') || msg.includes('NotLiveError') || msg.includes('404');
      if (isNotLive) {
        this.setStatus('waiting', `Aguardando live iniciar no YouTube (${this.channel})...`);
      } else {
        this.setStatus('offline', `Aguardando live iniciar no YouTube (${this.channel})...`);
      }
      this.startLiveWatcher(12000);
    }
  }

  disconnect() {
    this.isManualDisconnect = true;
    this.stopLiveWatcher();
    this.stopViewerPolling();
    if (this.liveChat) {
      try {
        this.liveChat.removeAllListeners();
        this.liveChat.stop('Desconectado manualmente');
      } catch (e) {}
      this.liveChat = null;
    }
    this.isConnecting = false;
    this.liveId = null;
    this.viewers = 0;
    this.removeAllListeners();
    this.status = 'disconnected';
    this.statusMessage = 'Desconectado manualmente';
  }
}

module.exports = YouTubeClient;
module.exports.normalizeYouTubeChannel = normalizeYouTubeChannel;

