const { randomUUID } = require('crypto');
const EventEmitter = require('events');
const GiftTracker = require('./gift-tracker');
const WebcastPushConnection = require('./tiktok-connection');
const { normalizeChatEvent } = require('./tiktok-connection');
const { fetchRoomInfoFromApiLiveRoute } = require('tiktok-live-connector');

function normalizeTikTokChannel(input) {
  if (!input) return '';
  let str = String(input).trim();
  // Match username from URLs like:
  // https://www.tiktok.com/@zumansfivem/live
  // tiktok.com/@zumansfivem/live
  // https://tiktok.com/@zumansfivem
  // www.tiktok.com/@zumansfivem
  const match = str.match(/(?:https?:\/\/)?(?:www\.|m\.)?tiktok\.com\/@?([a-zA-Z0-9_.-]+)/i);
  if (match && match[1]) {
    return match[1].replace(/\/.*$/, '').replace(/\?.*$/, '').trim();
  }
  // Strip leading @
  str = str.replace(/^@/, '');
  // Strip any trailing /live or query params
  str = str.split('/')[0].split('?')[0].trim();
  return str;
}

// Popular and standard TikTok LIVE gifts mapping (ID -> Name, Diamonds)
const KNOWN_TIKTOK_GIFTS = {
  5655: { name: 'Rosa', diamonds: 1 },
  5953: { name: 'Rosa', diamonds: 1 },
  5269: { name: 'TikTok', diamonds: 1 },
  5211: { name: 'TikTok', diamonds: 1 },
  6059: { name: 'Sorvete', diamonds: 1 },
  5831: { name: 'Flor da Sorte', diamonds: 1 },
  6064: { name: 'Mini Rosa', diamonds: 1 },
  6047: { name: 'Panda', diamonds: 5 },
  5827: { name: 'Panda', diamonds: 5 },
  5253: { name: 'Panda', diamonds: 5 },
  5487: { name: 'Dedo de Coração', diamonds: 5 },
  5650: { name: 'Microfone', diamonds: 5 },
  5419: { name: 'Café', diamonds: 10 },
  5760: { name: 'Palmas', diamonds: 9 },
  6074: { name: 'Coração', diamonds: 10 },
  6046: { name: 'Pirulito', diamonds: 10 },
  5824: { name: 'Varinha Mágica', diamonds: 10 },
  6089: { name: 'Perfume', diamonds: 20 },
  6090: { name: 'Rosquinha', diamonds: 30 },
  5353: { name: 'Boné Gamer', diamonds: 99 },
  6088: { name: 'Boné Gamer', diamonds: 99 },
  5828: { name: 'Coroa', diamonds: 99 },
  5660: { name: 'Confete', diamonds: 100 },
  5878: { name: 'Coração de Diamante', diamonds: 100 },
  6091: { name: 'Borboleta', diamonds: 169 },
  6093: { name: 'Óculos de Sol', diamonds: 199 },
  5509: { name: 'Corgi', diamonds: 299 },
  5687: { name: 'Love Bang', diamonds: 300 },
  6063: { name: 'Dinheiro', diamonds: 500 },
  5830: { name: 'Lobo', diamonds: 500 },
  5497: { name: 'Dragão Flamejante', diamonds: 999 },
  6104: { name: 'Galáxia', diamonds: 1000 },
  5357: { name: 'Rosa de Ouro', diamonds: 1000 },
  6092: { name: 'Fogos de Artifício', diamonds: 1088 },
  5879: { name: 'Baleia', diamonds: 2150 },
  6056: { name: 'Leão', diamonds: 2999 },
  6084: { name: 'Gatinho Leon', diamonds: 4888 },
  5845: { name: 'Jato Particular', diamonds: 4888 },
  5842: { name: 'Helicóptero', diamonds: 5000 },
  5843: { name: 'Submarino', diamonds: 5199 },
  5658: { name: 'Carro Esportivo', diamonds: 7000 },
  5844: { name: 'Iate de Luxo', diamonds: 9888 },
  5841: { name: 'Águia Dourada', diamonds: 10000 },
  5832: { name: 'Falcão', diamonds: 10999 },
  5838: { name: 'Nave Espacial', diamonds: 13999 },
  5837: { name: 'Planeta', diamonds: 15000 },
  5880: { name: 'Foguete', diamonds: 20000 },
  5882: { name: 'Castelo de Fantasia', diamonds: 20000 },
  5846: { name: 'Mansão', diamonds: 19999 },
  5836: { name: 'Fênix', diamonds: 25999 },
  5835: { name: 'Dragão', diamonds: 26999 },
  5849: { name: 'Pegasus', diamonds: 27999 },
  5840: { name: 'Trem Interestelar', diamonds: 28888 },
  6044: { name: 'Leão', diamonds: 29999 },
  5848: { name: 'Leão e Leoa', diamonds: 34000 },
  5850: { name: 'Zeus', diamonds: 34000 },
  5873: { name: 'Universo TikTok', diamonds: 34999 },
  6094: { name: 'Universo TikTok', diamonds: 34999 },
  5847: { name: 'Ilha dos Sonhos', diamonds: 39999 }
};

// Portuguese translations for common TikTok gifts
const GIFT_NAME_TRANSLATIONS = {
  'rose': 'Rosa',
  'roses': 'Rosa',
  'rosa': 'Rosa',
  'tiktok': 'TikTok',
  'ice cream cone': 'Sorvete',
  'ice cream': 'Sorvete',
  'sorvete': 'Sorvete',
  'heart': 'Coração',
  'heart me': 'Coração',
  'coração': 'Coração',
  'finger heart': 'Dedo de Coração',
  'dedo de coração': 'Dedo de Coração',
  'panda': 'Panda',
  'cap': 'Boné Gamer',
  'game cap': 'Boné Gamer',
  'boné gamer': 'Boné Gamer',
  'sunglasses': 'Óculos de Sol',
  'óculos de sol': 'Óculos de Sol',
  'galaxy': 'Galáxia',
  'galáxia': 'Galáxia',
  'lion': 'Leão',
  'leão': 'Leão',
  'universe': 'Universo TikTok',
  'tiktok universe': 'Universo TikTok',
  'universo tiktok': 'Universo TikTok',
  'universo': 'Universo TikTok',
  'whale diving': 'Baleia',
  'whale': 'Baleia',
  'baleia': 'Baleia',
  'paper crane': 'Origami',
  'origami': 'Origami',
  'fireworks': 'Fogos de Artifício',
  'fogos de artifício': 'Fogos de Artifício',
  'doughnut': 'Rosquinha',
  'donut': 'Rosquinha',
  'rosquinha': 'Rosquinha',
  'corgi': 'Corgi',
  'money': 'Dinheiro',
  'money gun': 'Chuva de Dinheiro',
  'dinheiro': 'Dinheiro',
  'perfume': 'Perfume',
  'crown': 'Coroa',
  'coroa': 'Coroa',
  'magic wand': 'Varinha Mágica',
  'varinha mágica': 'Varinha Mágica',
  'confetti': 'Confete',
  'confete': 'Confete',
  'butterfly': 'Borboleta',
  'borboleta': 'Borboleta',
  'leon the kitten': 'Gatinho Leon',
  'gatinho leon': 'Gatinho Leon',
  'sports car': 'Carro Esportivo',
  'carro esportivo': 'Carro Esportivo',
  'supercar': 'Supercarro',
  'rocket': 'Foguete',
  'foguete': 'Foguete',
  'castle': 'Castelo',
  'castelo': 'Castelo',
  'coffee': 'Café',
  'café': 'Café',
  'dragon': 'Dragão',
  'dragão': 'Dragão',
  'dragon flame': 'Dragão Flamejante'
};

// Fast and lightweight live status check (<250ms) using TikTok's official web endpoint
// This does NOT touch EulerStream and NEVER consumes any connection quota!
async function checkTikTokLiveStatus(channel) {
  if (!channel) return { success: false, isLive: false, roomId: null };
  const clean = normalizeTikTokChannel(channel);
  if (!clean) return { success: false, isLive: false, roomId: null };

  try {
    const conn = new WebcastPushConnection(clean, {});
    const res = await fetchRoomInfoFromApiLiveRoute({ webClient: conn.webClient, uniqueId: clean });
    const user = res?.data?.user;
    const liveRoom = res?.data?.liveRoom;
    const status = liveRoom?.status ?? user?.status;
    const roomId = user?.roomId || liveRoom?.roomId;
    const initialViewers = parseInt(liveRoom?.liveRoomStats?.userCount || 0, 10);
    // TikTok live status: 2 = LIVE, 3 = CONNECTING/STUDIO, 4 = OFFLINE.
    // If status is undefined, the response was incomplete/blocked — do NOT falsely report offline.
    if (status !== undefined) {
      const isLive = status !== 4 && status !== 0;
      return {
        success: true,
        isLive: isLive,
        status: status,
        roomId: roomId ? String(roomId) : null,
        nickname: user?.nickname || clean,
        viewers: initialViewers
      };
    }
  } catch (e) {
    // Fallback if needed without EulerStream
    try {
      const conn = new WebcastPushConnection(clean, {});
      const isLive = await conn.fetchIsLive();
      return {
        success: true,
        isLive: !!isLive,
        roomId: null
      };
    } catch (err) {}
  }

  return { success: false, isLive: false, roomId: null };
}

class TikTokClient extends EventEmitter {
  constructor(channel, apiKey = '') {
    super();
    this.channel = normalizeTikTokChannel(channel);
    this.apiKey = apiKey || process.env.SIGN_API_KEY || '';
    this.tiktok = null;
    this.reconnectTimer = null;
    this.watcherTimer = null;
    this.safetyTimer = null;
    this.healthTimer = null;
    this.lastPacketAt = 0;
    this.lastChatAt = 0;
    this.receivedComments = 0;
    this.consecutiveChecks = 0;
    this.status = 'disconnected';
    this.statusMessage = '';
    this.isConnecting = false;
    this.viewers = 0;
    this.totalLikes = 0;
    this.totalGifts = 0;
    this.totalDiamonds = 0;
    this.isManualDisconnect = false;
    this.giftTracker = new GiftTracker();
    this.recentJoinedUsers = new Map();
    this.recentLikedUsers = new Map();
    this.recentFollowedUsers = new Map();
    this.giftCatalog = new Map();
  }

  startConnectionMonitor(connection) {
    if (this.healthTimer) clearInterval(this.healthTimer);
    this.lastPacketAt = Date.now();
    this.healthTimer = setInterval(() => {
      if (this.isManualDisconnect || this.tiktok !== connection) return;
      if (Date.now() - this.lastPacketAt <= 60000) return;
      clearInterval(this.healthTimer);
      this.healthTimer = null;
      connection.removeAllListeners();
      try { connection.disconnect(); } catch (e) {}
      this.tiktok = null;
      this.isConnecting = false;
      this.setStatus('error', 'TikTok parou de enviar dados. Reconectando automaticamente...');
      this.scheduleRetry(12000);
    }, 15000);
  }

  setStatus(status, message = '') {
    if (this.isManualDisconnect) return;
    this.status = status;
    this.statusMessage = message;
    this.emit('status', { status, message });
  }

  loadAvailableGifts() {
    // Carrega o catálogo interno completo primeiro
    for (const [id, gift] of Object.entries(KNOWN_TIKTOK_GIFTS)) {
      this.giftCatalog.set(String(id), gift);
    }
    // Apenas consulta a API externa se houver chave configurada (evita erro de Business Plan do EulerStream)
    if (!this.tiktok || !this.apiKey) return;
    try {
      if (typeof this.tiktok.fetchAvailableGifts === 'function') {
        this.tiktok.fetchAvailableGifts()
          .then((gifts) => {
            if (Array.isArray(gifts)) {
              this.tiktok.availableGifts = gifts;
              for (const g of gifts) {
                if (g && (g.id || g.gift_id)) {
                  const idStr = String(g.id || g.gift_id);
                  const name = g.name || g.describe || '';
                  const diamonds = parseInt(g.diamond_count || g.diamondCount || 0, 10);
                  this.giftCatalog.set(idStr, {
                    name,
                    diamonds,
                    image: g.image?.url_list?.[0] || g.icon?.url_list?.[0] || ''
                  });
                }
              }
              console.log(`[TikTok] ✅ Catálogo da sala carregado: ${gifts.length} presentes mapeados.`);
            }
          })
          .catch(() => {});
      }
    } catch (e) {}
  }

  resolveGiftInfo(data) {
    const rawGiftId = data.giftId || data.gift?.gift_id || (data.extendedGiftInfo && data.extendedGiftInfo.id) || (data.monitorExtra && data.monitorExtra.gift_id) || '0';
    const giftId = String(rawGiftId);

    // 1. Look up in catalog (either fetched from room or predefined database)
    const catalogEntry = this.giftCatalog.get(giftId) || KNOWN_TIKTOK_GIFTS[giftId] || null;

    // 2. Candidate names from all possible fields in TikTok event
    const candidateNames = [
      data.extendedGiftInfo?.name,
      data.giftDetails?.giftName,
      data.giftDetails?.describe,
      data.giftDetails?.name,
      data.giftName,
      data.describe,
      data.name,
      data.gift?.gift_name,
      data.gift?.name,
      data.gift?.describe,
      data.monitorExtra?.gift_name,
      catalogEntry?.name
    ];

    let foundName = '';
    for (const name of candidateNames) {
      if (typeof name === 'string' && name.trim().length > 0) {
        // Strip common prefixes like "Enviou ", "Sent ", "Send "
        const cleanCandidate = name.trim().replace(/^(enviou\s+(uma?\s+)?|sent\s+(an?\s+)?|send\s+(an?\s+)?)/i, '').trim();
        const lower = cleanCandidate.toLowerCase();
        if (lower !== 'presente' && lower !== 'gift' && cleanCandidate.length > 0) {
          foundName = cleanCandidate;
          break;
        }
      }
    }

    // Also check pieces in displayText if still empty
    const checkPieces = (pieces) => {
      if (!Array.isArray(pieces)) return '';
      // First pass: look specifically for giftValue
      for (const piece of pieces) {
        if (piece && piece.giftValue) {
          const gv = piece.giftValue;
          const candidate = gv.nameKey || gv.describe || gv.giftName || '';
          if (candidate && typeof candidate === 'string') return candidate;
        }
      }
      // Second pass: stringValue that isn't the user's name or verb
      const currentUsername = String(data.uniqueId || data.nickname || '').toLowerCase();
      for (const piece of pieces) {
        if (piece && typeof piece.stringValue === 'string') {
          const clean = piece.stringValue.trim();
          const lower = clean.toLowerCase();
          if (clean.length > 0 && lower !== currentUsername && !lower.includes('enviou') && !lower.includes('sent') && lower !== 'presente' && lower !== 'gift') {
            return clean;
          }
        }
      }
      return '';
    };

    if (!foundName) {
      foundName = checkPieces(data.pieces) || checkPieces(data.piecesList);
    }

    // 3. Translation to Portuguese
    let cleanName = foundName;
    if (cleanName) {
      const lower = cleanName.toLowerCase();
      if (GIFT_NAME_TRANSLATIONS[lower]) {
        cleanName = GIFT_NAME_TRANSLATIONS[lower];
      }
    }

    if (!cleanName && catalogEntry && catalogEntry.name) {
      cleanName = catalogEntry.name;
    }

    // If still no name, check known classic single-diamond gifts
    if (!cleanName) {
      if (giftId === '5655' || giftId === '5953') {
        cleanName = 'Rosa';
      } else if (giftId === '6059') {
        cleanName = 'Sorvete';
      } else if (giftId === '5269' || giftId === '5211') {
        cleanName = 'TikTok';
      } else {
        cleanName = 'Presente';
      }
    }

    // 4. Diamond value per unit
    let diamondUnit = 0;
    if (typeof data.diamondCount === 'number' && data.diamondCount > 0) {
      diamondUnit = data.diamondCount;
    } else if (typeof data.extendedGiftInfo?.diamond_count === 'number' && data.extendedGiftInfo.diamond_count > 0) {
      diamondUnit = data.extendedGiftInfo.diamond_count;
    } else if (catalogEntry && catalogEntry.diamonds > 0) {
      diamondUnit = catalogEntry.diamonds;
    } else if (KNOWN_TIKTOK_GIFTS[giftId]?.diamonds > 0) {
      diamondUnit = KNOWN_TIKTOK_GIFTS[giftId].diamonds;
    } else if (cleanName === 'Rosa' || giftId === '5655' || giftId === '5953') {
      diamondUnit = 1;
    } else if (cleanName === 'Sorvete' || giftId === '6059') {
      diamondUnit = 1;
    } else if (cleanName === 'TikTok' || giftId === '5269' || giftId === '5211') {
      diamondUnit = 1;
    } else {
      // Every standard gift on TikTok costs at least 1 diamond
      diamondUnit = 1;
    }

    return {
      giftId,
      giftName: cleanName,
      diamondUnit
    };
  }

  startLiveWatcher(delay = 12000) {
    if (this.isManualDisconnect || !this.channel) return;
    this.stopLiveWatcher();

    this.watcherTimer = setTimeout(async () => {
      if (this.isManualDisconnect || this.isConnecting || (this.tiktok && this.tiktok.isConnected)) {
        return;
      }

      this.consecutiveChecks++;
      const check = await checkTikTokLiveStatus(this.channel);

      if (this.isManualDisconnect) return;

      if (check.isLive || !check.success) {
        console.log(`[TikTok] 🚀 Live de @${this.channel} detectada ao vivo! Conectando chat...`);
        this.consecutiveChecks = 0;
        this.connect(check.roomId);
        return;
      }

      // Live está offline: continua monitorando de forma leve sem consumir EulerStream
      this.startLiveWatcher(12000);
    }, delay);
  }

  stopLiveWatcher() {
    if (this.watcherTimer) {
      clearTimeout(this.watcherTimer);
      this.watcherTimer = null;
    }
  }

  connect(roomId = null) {
    if (!this.channel) {
      this.setStatus('disabled', 'Canal TikTok não configurado');
      return;
    }

    if (this.isConnecting) return;
    this.isManualDisconnect = false;
    this.isConnecting = true;
    this.stopLiveWatcher();

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.setStatus('connecting', `Conectando ao TikTok de @${this.channel}...`);

    // Safety watchdog: evita que isConnecting fique travado em caso de erro silencioso
    if (this.safetyTimer) clearTimeout(this.safetyTimer);
    let connection;
    this.safetyTimer = setTimeout(() => {
      if (this.isConnecting) {
        console.warn(`[TikTok] Tempo limite de conexão com @${this.channel}. Retornando ao monitoramento de live.`);
        if (connection) {
          connection.removeAllListeners();
          try { connection.disconnect(); } catch (e) {}
          if (this.tiktok === connection) this.tiktok = null;
        }
        this.isConnecting = false;
        this.setStatus('error', 'TikTok demorou para responder. Tentando novamente automaticamente...');
        this.scheduleRetry(12000);
      }
    }, 15000);

    try {
      if (this.healthTimer) { clearInterval(this.healthTimer); this.healthTimer = null; }
      if (this.tiktok) {
        try { this.tiktok.removeAllListeners(); } catch (e) {}
        try { this.tiktok.disconnect(); } catch (e) {}
        this.tiktok = null;
      }

      const connOptions = {
        processInitialData: true,
        enableExtendedGiftInfo: false,
        fetchRoomInfoOnConnect: false
      };
      if (this.apiKey) {
        connOptions.signApiKey = this.apiKey;
      }

      connection = this.tiktok = new WebcastPushConnection(this.channel, connOptions);

      // Attach event listeners BEFORE connect so no initial likes/messages are missed
      this.setupEvents(connection);

      this.tiktok.connect(roomId)
        .then((state) => {
          if (this.isManualDisconnect || this.tiktok !== connection) return;
          if (this.safetyTimer) clearTimeout(this.safetyTimer);
          this.isConnecting = false;
          this.stopLiveWatcher();
          this.consecutiveChecks = 0;
          this.startConnectionMonitor(connection);

          this.setStatus('connected', this.receivedComments
            ? `Recebendo comentarios de @${this.channel} (${this.receivedComments})`
            : `TikTok conectado. Aguardando comentarios de @${this.channel}...`);

          // Fetch the room gift list so custom gifts are mapped
          this.loadAvailableGifts();

          // Extração precisa das estatísticas iniciais da sala (espectadores e curtidas)
          const roomData = state?.roomInfo?.data || state?.roomInfo || {};
          const roomStats = roomData?.stats || roomData?.liveRoomStats || {};

          const initialViewers = parseInt(
            roomData?.user_count ??
            roomData?.viewer_count ??
            roomData?.total_user ??
            roomStats?.userCount ??
            state?.user_count ?? 0,
            10
          );
          if (!isNaN(initialViewers) && initialViewers > 0) {
            this.viewers = initialViewers;
            this.emit('viewers', initialViewers);
          } else {
            checkTikTokLiveStatus(this.channel).then((chk) => {
              if (chk && chk.viewers > 0 && this.viewers === 0) {
                this.viewers = chk.viewers;
                this.emit('viewers', this.viewers);
                this.emit('stats', {
                  viewers: this.viewers,
                  likes: this.totalLikes,
                  gifts: this.totalGifts,
                  diamonds: this.totalDiamonds
                });
              }
            }).catch(() => {});
          }

          const initialLikes = parseInt(
            roomData?.like_count ??
            roomData?.total_like_count ??
            roomStats?.likeCount ??
            roomStats?.total_like_count ??
            state?.like_count ?? 0,
            10
          );
          if (!isNaN(initialLikes) && initialLikes > 0) {
            this.totalLikes = Math.max(this.totalLikes, initialLikes);
            console.log(`[TikTok] ❤️ Total de curtidas inicial da sala: ${this.totalLikes}`);
          }

          this.emit('stats', {
            viewers: this.viewers,
            likes: this.totalLikes,
            gifts: this.totalGifts,
            diamonds: this.totalDiamonds
          });
        })
        .catch((err) => {
          if (this.isManualDisconnect || this.tiktok !== connection) return;
          if (this.safetyTimer) clearTimeout(this.safetyTimer);
          this.isConnecting = false;
          const ex = err?.exception || err;
          const msg = (ex && ex.message) ? ex.message : String(ex || '');

          const isRateLimit = msg.includes('Rate Limit') || msg.includes('rate_limit') || msg.includes('Too many connections') || msg.includes('Failed to sign') || msg.includes('EulerRoute') || msg.includes('Empty Payload');
          const isOffline = msg.includes("isn't online") || msg.includes('offline') || msg.includes('UserOffline') || msg.includes('404');

          if (isRateLimit) {
            this.setStatus('error', `TikTok: Limite da API atingido. Aguarde o reset em instantes ou cole sua chave gratuita do EulerStream.`);
            console.warn(`[TikTok] ⚠️ Limite da API EulerStream atingido. Aguardando 60s antes de nova tentativa.`);
            this.scheduleRetry(60000);
          } else if (isOffline) {
            this.setStatus('offline', `Aguardando live iniciar no TikTok (@${this.channel})...`);
            this.viewers = 0;
            this.emit('viewers', 0);
            this.startLiveWatcher(12000);
          } else {
            this.setStatus('error', `Falha ao conectar TikTok: ${msg.substring(0, 160)}. Nova tentativa automatica.`);
            console.warn(`[TikTok] Status de conexão: ${msg.substring(0, 80)}`);
            this.scheduleRetry(12000);
          }
        });

    } catch (err) {
      if (this.safetyTimer) clearTimeout(this.safetyTimer);
      this.isConnecting = false;
      this.setStatus('offline', `Aguardando live iniciar no TikTok (@${this.channel})...`);
      this.startLiveWatcher(12000);
    }
  }

  setupEvents(connection = this.tiktok) {
    if (!connection) return;

    connection.on('websocketData', () => {
      if (this.tiktok === connection) this.lastPacketAt = Date.now();
    });
    connection.on('rawData', () => {
      if (this.tiktok === connection) this.lastPacketAt = Date.now();
    });

    // Chat messages
    this.tiktok.on('chat', (data) => {
      try {
        data = normalizeChatEvent(data);
        const username = data.uniqueId || (data.user && (data.user.uniqueId || data.user.displayId)) || 'tiktok_user';
        const displayName = data.nickname || (data.user && data.user.nickname) || username;
        const avatar = data.profilePictureUrl || (data.user && data.user.profilePictureUrl) || (data.userDetails && data.userDetails.profilePictureUrls && data.userDetails.profilePictureUrls[0]) || null;
        const comment = data.comment || data.content || data.message || '';

        if (!comment && (!data.emotes || data.emotes.length === 0)) return;

        const badges = [];
        if (data.isModerator || data.user?.badgeList?.some(b => String(b.name || '').includes('Moderator'))) badges.push('moderator');
        if (data.isSubscriber || data.user?.isSubscriber) badges.push('subscriber');

        this.lastChatAt = Date.now();
        this.receivedComments++;
        this.setStatus('connected', `Recebendo comentarios de @${this.channel} (${this.receivedComments})`);
        console.log(`[TikTok] Mensagem de ${displayName}: ${comment}`);

        // Preserve native IDs; missing IDs must not merge distinct messages.
        const msgId = data.msgId ? String(data.msgId) : randomUUID();

        this.emit('message', {
          id: `ttk_${msgId}`,
          platform: 'tiktok',
          user: displayName,
          username: username,
          color: '#25f4ee', // TikTok neon cyan
          message: comment || '✨ Emote',
          badges: badges,
          avatar: avatar,
          timestamp: Date.now()
        });
      } catch (err) {
        console.error('[TikTok] Erro ao processar mensagem de chat:', err.message);
      }
    });

    // Emotes
    this.tiktok.on('emote', (data) => {
      try {
        const username = data.uniqueId || (data.user && data.user.uniqueId) || 'tiktok_user';
        const displayName = data.nickname || (data.user && data.user.nickname) || username;
        const avatar = data.profilePictureUrl || (data.user && data.user.profilePictureUrl) || null;

        const emoteId = data.msgId ? String(data.msgId) : randomUUID();

        this.emit('message', {
          id: `ttk_emote_${emoteId}`,
          platform: 'tiktok',
          user: displayName,
          username: username,
          color: '#25f4ee',
          message: '✨ [Emote]',
          badges: [],
          avatar: avatar,
          timestamp: Date.now()
        });
      } catch (err) {
        console.error('[TikTok] Erro ao processar emote:', err.message);
      }
    });

    // Likes counter & First-Like Alert (contagem de curtidas da live e anúncio da 1ª curtida de cada pessoa)
    this.tiktok.on('like', (data) => {
      try {
        const count = parseInt(data.likeCount || data.count || 1, 10);
        const total = parseInt(data.totalLikeCount || data.total || 0, 10);
        if (!isNaN(total) && total > 0) {
          this.totalLikes = Math.max(this.totalLikes, total);
        } else {
          this.totalLikes += (count > 0 ? count : 1);
        }
        console.log(`[TikTok] ❤️ Total de curtidas: ${this.totalLikes} (+${count})`);
        this.emit('stats', {
          viewers: this.viewers,
          likes: this.totalLikes,
          gifts: this.totalGifts,
          diamonds: this.totalDiamonds
        });

        // Anunciar na primeira curtida de cada espectador quem curtiu a live
        const username = data.uniqueId || data.user?.uniqueId || data.user?.displayId || data.userId || data.user?.idStr || data.user?.id || '';
        const displayName = data.nickname || (data.user && data.user.nickname) || username || 'Espectador';
        const avatar = data.profilePictureUrl || (data.user && data.user.profilePictureUrl) || (data.userDetails && data.userDetails.profilePictureUrls && data.userDetails.profilePictureUrls[0]) || null;

        const userKey = (username || displayName).toLowerCase().trim();
        const now = Date.now();
        const lastLiked = userKey ? this.recentLikedUsers.get(userKey) : null;

        // Só avisa na primeira curtida da pessoa na live (evita flood se ela continuar clicando na tela)
        if (userKey && (!lastLiked || (now - lastLiked > 30 * 60 * 1000))) {
          this.recentLikedUsers.set(userKey, now);
          if (this.recentLikedUsers.size > 1000) {
            const oldestKey = this.recentLikedUsers.keys().next().value;
            this.recentLikedUsers.delete(oldestKey);
          }

          console.log(`[TikTok] ❤️ Primeira curtida de: ${displayName} (@${username || displayName})`);

          this.emit('message', {
            id: `ttk_like_${userKey}_${now}`,
            platform: 'tiktok',
            user: displayName,
            username: username || displayName,
            color: '#fe2c55', // TikTok pink/red heart
            message: '❤️ Curtiu a live!',
            badges: ['like'],
            avatar: avatar,
            isLike: true,
            timestamp: now
          });
        }
      } catch (err) {
        console.error('[TikTok] Erro ao processar like:', err.message);
      }
    });

    // Gift alerts and gift counter (presentes e diamantes)
    this.tiktok.on('gift', (data) => {
      try {
        const giftInfo = this.resolveGiftInfo(data);
        const username = data.nickname || data.uniqueId || (data.user && (data.user.nickname || data.user.uniqueId)) || 'Alguém';
        const uniqueId = data.uniqueId || (data.user && data.user.uniqueId) || username;
        const avatar = data.profilePictureUrl || (data.user && data.user.profilePictureUrl) || null;

        const emitGiftNotification = (finalCount) => {
          const totalDiamondsGained = giftInfo.diamondUnit * finalCount;
          const countPrefix = finalCount > 1 ? `${finalCount}x ` : '';
          const diamondTag = totalDiamondsGained > 0 ? ` (${totalDiamondsGained} 💎)` : '';

          let displayGiftName = giftInfo.giftName;
          if (finalCount > 1) {
            const lower = displayGiftName.toLowerCase();
            if (lower === 'rosa') displayGiftName = 'Rosas';
            else if (lower === 'sorvete') displayGiftName = 'Sorvetes';
            else if (lower === 'coração') displayGiftName = 'Corações';
            else if (lower === 'leão') displayGiftName = 'Leões';
            else if (lower === 'boné gamer') displayGiftName = 'Bonés Gamer';
            else if (!displayGiftName.endsWith('s')) displayGiftName += 's';
          }

          console.log(`[TikTok] 🎁 Presente recebido: ${countPrefix}${displayGiftName} de ${username} (${totalDiamondsGained} 💎)`);

          this.emit('message', {
            id: `ttk_gift_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            platform: 'tiktok',
            user: username,
            username: uniqueId,
            color: '#fe2c55', // TikTok pink/red
            message: `🎁 Enviou ${countPrefix}${displayGiftName}!${diamondTag}`,
            badges: ['gift'],
            avatar: avatar,
            isGift: true,
            giftName: giftInfo.giftName,
            repeatCount: finalCount,
            diamonds: totalDiamondsGained,
            timestamp: Date.now()
          });
        };

        const delta = this.giftTracker.update(data, uniqueId, giftInfo.giftId, emitGiftNotification);
        if (delta > 0) {
          this.totalGifts += delta;
          this.totalDiamonds += delta * giftInfo.diamondUnit;
          this.emit('stats', {
            viewers: this.viewers, likes: this.totalLikes,
            gifts: this.totalGifts, diamonds: this.totalDiamonds
          });
        }

      } catch (err) {
        console.error('[TikTok] Erro ao processar presente:', err.message);
      }
    });

    const emitFollowAlert = (data) => {
      try {
        const username = String(data.uniqueId || data.user?.uniqueId || data.user?.displayId || data.userId || data.user?.idStr || data.user?.id || '');
        const displayName = data.nickname || (data.user && data.user.nickname) || username || 'Novo Seguidor';
        const avatar = data.profilePictureUrl || (data.user && data.user.profilePictureUrl) || (data.userDetails && data.userDetails.profilePictureUrls && data.userDetails.profilePictureUrls[0]) || null;

        const userKey = (username || displayName).toLowerCase().trim();
        const now = Date.now();
        const lastFollowed = userKey ? this.recentFollowedUsers.get(userKey) : null;

        // Deduplica caso o TikTok dispare tanto 'follow' quanto 'social' para o mesmo seguidor
        if (userKey && lastFollowed && (now - lastFollowed < 60000)) {
          return;
        }
        if (userKey) {
          this.recentFollowedUsers.set(userKey, now);
          if (this.recentFollowedUsers.size > 1000) {
            const oldestKey = this.recentFollowedUsers.keys().next().value;
            this.recentFollowedUsers.delete(oldestKey);
          }
        }

        console.log(`[TikTok] ➕ Novo seguidor na live: ${displayName} (@${username || displayName})`);

        this.emit('message', {
          id: `ttk_follow_${userKey || 'anon'}_${now}`,
          platform: 'tiktok',
          user: displayName,
          username: username || displayName,
          color: '#00ff88',
          message: '➕ Começou a seguir a live!',
          badges: ['follow'],
          avatar: avatar,
          isFollow: true,
          timestamp: now
        });
      } catch (err) {
        console.error('[TikTok] Erro ao processar follow:', err.message);
      }
    };

    // Direct follow event from tiktok-live-connector
    this.tiktok.on('follow', (data) => {
      emitFollowAlert(data);
    });

    // Social events (shares / links e novos seguidores)
    this.tiktok.on('social', (data) => {
      try {
        const username = String(data.uniqueId || data.user?.uniqueId || data.user?.displayId || data.userId || data.user?.idStr || data.user?.id || '');
        const displayName = data.nickname || (data.user && data.user.nickname) || username || 'Alguém';
        const avatar = data.profilePictureUrl || (data.user && data.user.profilePictureUrl) || (data.userDetails && data.userDetails.profilePictureUrls && data.userDetails.profilePictureUrls[0]) || null;
        // O conversor legacy mantém displayText.key como `key`, enquanto
        // versões antigas usavam displayType. Inspecione ambos os formatos.
        const eventTypes = [
          data.key, data.displayType, data.label,
          data.common?.displayText?.key, data.common?.displayText?.displayType,
          data.displayText?.key, data.displayText?.displayType
        ].filter(value => typeof value === 'string').map(value => value.toLowerCase());
        const isShare = eventTypes.some(value => value.includes('share')) || Number(data.action) === 3;
        const isFollow = !isShare && (eventTypes.some(value => value.includes('follow') && !value.includes('unfollow')) ||
          Number(data.action) === 1 || Number(data.followCount) > 0);

        if (isFollow) {
          emitFollowAlert(data);
        } else if (isShare) {
          const socId = data.msgId ? String(data.msgId) : `${displayName}_share_${Math.floor(Date.now() / 4000)}`;
          this.emit('message', {
            id: `ttk_share_${socId}`,
            platform: 'tiktok',
            user: displayName,
            username: username || displayName,
            color: '#25f4ee',
            message: '🔄 Compartilhou a live!',
            badges: [],
            avatar: avatar,
            timestamp: Date.now()
          });
        }
      } catch (err) {}
    });

    // Member joins (quem acabou de entrar na live do TikTok)
    this.tiktok.on('member', (data) => {
      try {
        const username = data.uniqueId || (data.user && (data.user.uniqueId || data.user.displayId)) || 'tiktok_user';
        const displayName = data.nickname || (data.user && data.user.nickname) || username;
        const avatar = data.profilePictureUrl || (data.user && data.user.profilePictureUrl) || (data.userDetails && data.userDetails.profilePictureUrls && data.userDetails.profilePictureUrls[0]) || null;

        // Anti-spam / deduplicação: não repetir o mesmo usuário se reconectar em menos de 60 segundos
        const lowerUser = username.toLowerCase();
        const now = Date.now();
        const lastJoined = this.recentJoinedUsers.get(lowerUser);
        if (lastJoined && (now - lastJoined < 60000)) {
          return;
        }
        this.recentJoinedUsers.set(lowerUser, now);
        if (this.recentJoinedUsers.size > 500) {
          const oldestKey = this.recentJoinedUsers.keys().next().value;
          this.recentJoinedUsers.delete(oldestKey);
        }

        console.log(`[TikTok] 👋 Entrou na live: ${displayName} (@${username})`);

        const joinId = data.msgId ? String(data.msgId) : `${username}_join_${Math.floor(now / 10000)}`;

        // Mensagem visual no chat overlay
        this.emit('message', {
          id: `ttk_join_${joinId}`,
          platform: 'tiktok',
          user: displayName,
          username: username,
          color: '#25f4ee', // TikTok cyan neon
          message: '👋 Entrou na live!',
          badges: ['join'],
          avatar: avatar,
          isJoin: true,
          timestamp: now
        });


        // In member joins, do not overwrite viewers count from roomUser unless this.viewers is still 0
        const memberCount = parseInt(data.memberCount || data.user_count || 0, 10);
        if (!isNaN(memberCount) && memberCount > 0 && this.viewers === 0) {
          this.viewers = memberCount;
          this.emit('viewers', this.viewers);
          this.emit('stats', {
            viewers: this.viewers,
            likes: this.totalLikes,
            gifts: this.totalGifts,
            diamonds: this.totalDiamonds
          });
        }
      } catch (err) {
        console.error('[TikTok] Erro ao processar member join:', err.message);
      }
    });

    // Viewer count updates (Real-time active viewers)
    this.tiktok.on('roomUser', (data) => {
      try {
        let viewers = 0;
        // In TikTok protobuf, data.total or data.viewerCount represents CURRENT viewers
        if (typeof data.total === 'number' || (typeof data.total === 'string' && data.total !== '')) {
          viewers = parseInt(data.total, 10);
        } else if (typeof data.viewerCount === 'number' || (typeof data.viewerCount === 'string' && data.viewerCount !== '')) {
          viewers = parseInt(data.viewerCount, 10);
        } else if (typeof data.userCount === 'number' || (typeof data.userCount === 'string' && data.userCount !== '')) {
          viewers = parseInt(data.userCount, 10);
        }

        if (!isNaN(viewers) && viewers > 0) {
          this.viewers = viewers;
          this.emit('viewers', viewers);
        }

        // Popularity in RoomUserSeq represents stream heat / likes in TikTok protobuf
        const pop = parseInt(data.popularity || data.popStr || 0, 10);
        if (!isNaN(pop) && pop > this.totalLikes) {
          this.totalLikes = pop;
          console.log(`[TikTok] ❤️ Total de curtidas atualizado via roomUser: ${this.totalLikes}`);
        }

        this.emit('stats', {
          viewers: this.viewers,
          likes: this.totalLikes,
          gifts: this.totalGifts,
          diamonds: this.totalDiamonds
        });
      } catch (err) {
        console.error('[TikTok] Erro ao processar roomUser:', err.message);
      }
    });

    // Stream ended
    connection.on('streamEnd', () => {
      if (this.isManualDisconnect || this.tiktok !== connection) return;
      if (this.healthTimer) { clearInterval(this.healthTimer); this.healthTimer = null; }
      this.isConnecting = false;
      this.setStatus('offline', 'Live no TikTok finalizada. Aguardando próxima...');
      this.viewers = 0;
      this.emit('viewers', 0);
      this.emit('stats', {
        viewers: 0,
        likes: this.totalLikes,
        gifts: this.totalGifts,
        diamonds: this.totalDiamonds
      });
      try { connection.removeAllListeners(); } catch (e) {}
      try { connection.disconnect(); } catch (e) {}
      this.tiktok = null;
      this.startLiveWatcher(12000);
    });

    connection.on('disconnected', () => {
      if (this.isManualDisconnect || this.tiktok !== connection) return;
      if (this.healthTimer) { clearInterval(this.healthTimer); this.healthTimer = null; }
      this.isConnecting = false;
      try { connection.removeAllListeners(); } catch (e) {}
      try { connection.disconnect(); } catch (e) {}
      this.tiktok = null;
      this.setStatus('error', 'Conexão TikTok caiu. Reconectando automaticamente...');
      this.scheduleRetry(5000);
    });

    connection.on('error', (err) => {
      if (this.isManualDisconnect || this.tiktok !== connection) return;
      const ex = err?.exception || err;
      const msg = String(ex?.message || err?.info || ex || '');
      console.warn('[TikTok] Event notice:', msg.substring(0, 80));

      // Se for sinal explícito de que a live acabou ou usuário está offline, faz teardown
      if (
        msg.includes("isn't online") ||
        msg.includes('offline') ||
        msg.includes('LIVE has ended') ||
        msg.includes('UserOffline')
      ) {
        if (this.healthTimer) { clearInterval(this.healthTimer); this.healthTimer = null; }
        this.isConnecting = false;
        this.setStatus('offline', `Aguardando live iniciar no TikTok (@${this.channel})...`);
        this.viewers = 0;
        this.emit('viewers', 0);
        this.emit('stats', {
          viewers: 0,
          likes: this.totalLikes,
          gifts: this.totalGifts,
          diamonds: this.totalDiamonds
        });
        try { connection.removeAllListeners(); } catch (e) {}
        try { connection.disconnect(); } catch (e) {}
        this.tiktok = null;
        this.startLiveWatcher(12000);
      }
    });
  }

  scheduleRetry(delay = 12000) {
    if (this.isManualDisconnect) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.isManualDisconnect) this.connect();
    }, delay);
  }

  disconnect() {
    this.isManualDisconnect = true;
    if (this.healthTimer) { clearInterval(this.healthTimer); this.healthTimer = null; }
    this.stopLiveWatcher();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.safetyTimer) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    if (this.tiktok) {
      try { this.tiktok.removeAllListeners(); } catch (e) {}
      try { this.tiktok.disconnect(); } catch (e) {}
      this.tiktok = null;
    }
    this.isConnecting = false;
    this.viewers = 0;
    this.totalLikes = 0;
    this.totalGifts = 0;
    this.totalDiamonds = 0;
    this.giftTracker.clear();
    if (this.recentJoinedUsers) {
      this.recentJoinedUsers.clear();
    }
    this.removeAllListeners();
    this.status = 'disconnected';
    this.statusMessage = 'Desconectado manualmente';
  }
}

module.exports = TikTokClient;
module.exports.normalizeTikTokChannel = normalizeTikTokChannel;
