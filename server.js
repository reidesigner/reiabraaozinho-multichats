const express = require('express');
const http = require('http');
const https = require('https');
const path = require('path');
const fs = require('fs');
const WebSocket = require('ws');
const ChatHistory = require('./chat-history');
const chatHistory = new ChatHistory();
const packageJson = require('./package.json');
const currentAppVersion = packageJson.version || '1.0.0';

const TwitchClient = require('./platforms/twitch');
const { normalizeTwitchChannel } = require('./platforms/twitch');
const KickClient = require('./platforms/kick');
const TikTokClient = require('./platforms/tiktok');
const { normalizeTikTokChannel } = require('./platforms/tiktok');
const YouTubeClient = require('./platforms/youtube');
const { normalizeYouTubeChannel } = require('./platforms/youtube');

// Anti-crash safety guards
process.on('uncaughtException', (err) => {
  console.error('[ERRO CAPTURADO] uncaughtException:', err.message);
});

process.on('unhandledRejection', (reason) => {
  console.error('[ERRO CAPTURADO] unhandledRejection:', reason);
});

// Load config
function getWritableConfigPath() {
  try {
    const electron = require('electron');
    const app = electron.app || (electron.remote && electron.remote.app);
    if (app && app.getPath) {
      const dir = app.getPath('userData');
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const target = path.join(dir, 'config.json');
      const bundled = path.join(__dirname, 'config.json');
      if (!fs.existsSync(target) && fs.existsSync(bundled)) {
        try {
          fs.copyFileSync(bundled, target);
        } catch (e) {}
      }
      return target;
    }
  } catch (e) {}
  return path.join(__dirname, 'config.json');
}

const CONFIG_PATH = getWritableConfigPath();
let config = {
  twitch: 'reiabraaozinho',
  kick: 'reiabraaozinho',
  tiktok: 'reiabraaozinhooficial',
  youtube: 'reiabraaozinho',
  port: 3333,
  theme: 'tropa-rei',
  fontSize: 'medium',
  autoHideSeconds: 15,
  showBadges: true,
  showAvatars: true,
  showPlatformIcon: true,
  showViewerCount: true,
  showTikTokJoins: true,
  soundAlert: true,
  soundType: 'pop',
  soundVolume: 60,
  backgroundUrl: 'https://streamelements.com/overlay/65768ed7e8fdc0cc658dab4b/sYeJpArjWzFBVhg5adLQSrBN8IMLQBNqv9dfgdGzvxa4i8js#selive-notify-url=http%3A%2F%2F127.0.0.1%3A64310%2F62f6e5827691dd315deacbe1%2Factivities%2Fplayback&selive-notify-token=3d30539a-f93e-4f6d-bad6-b4823f1f1719',
  showBackgroundVideo: true,
  backgroundOpacity: 85,
  githubOwner: 'reidesigner',
  githubRepo: 'reiabraaozinho-multichats',
  autoCheckUpdates: true
};

if (fs.existsSync(CONFIG_PATH)) {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, 'utf8').replace(/^\uFEFF/, '');
    config = { ...config, ...JSON.parse(raw) };
  } catch (e) {
    console.error('Erro ao ler config.json:', e.message);
  }
}

delete config.radarEnabled;

function saveConfig() {
  try {
    const temporaryPath = CONFIG_PATH + '.tmp';
    fs.writeFileSync(temporaryPath, JSON.stringify(config, null, 2), 'utf8');
    fs.renameSync(temporaryPath, CONFIG_PATH);
    return true;
  } catch (e) {
    console.error('Erro ao salvar config.json:', e.message);
    return false;
  }
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: '/ws' });

// Platform clients
let twitch = new TwitchClient(config.twitch);
let kick = new KickClient(config.kick);
let tiktok = new TikTokClient(config.tiktok, config.tiktokApiKey);
let youtube = new YouTubeClient(config.youtube);

// Status and viewer storage
const platformStatus = {
  twitch: { status: 'disconnected', message: 'Iniciando...' },
  kick: { status: 'disconnected', message: 'Iniciando...' },
  tiktok: { status: 'disconnected', message: 'Iniciando...' },
  youtube: { status: 'disconnected', message: 'Iniciando...' }
};

const platformViewers = {
  twitch: 0,
  kick: 0,
  tiktok: 0,
  youtube: 0
};

// Rich platform statistics (TikTok likes, gifts, diamonds, viewers)
const platformStats = {
  tiktok: { viewers: 0, likes: 0, gifts: 0, diamonds: 0 }
};


// Broadcast to all connected overlay / dashboard clients
function broadcast(type, data) {
  if (type === 'chat_message') {
    data = chatHistory.add(data);
    if (!data) return 0;
  }
  const payload = JSON.stringify({ type, data });
  let count = 0;
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(payload);
        count++;
      } catch (e) {
        try { if (typeof client.terminate === 'function') client.terminate(); } catch (_) {}
      }
    }
  }
  return count;
}

// Wire platform listeners
function attachListeners(client, name) {
  client.on('status', (info) => {
    platformStatus[name] = info;
    if (info.status === 'offline' || info.status === 'disconnected' || info.status === 'disabled') {
      if (platformViewers[name] !== 0) {
        platformViewers[name] = 0;
        broadcast('viewers_update', { platform: name, viewers: 0, all: platformViewers });
      }
    }
    console.log(`[Status] ${name.toUpperCase()}: ${info.status} - ${info.message}`);
    broadcast('status_update', { platform: name, ...info });
  });

  client.on('viewers', (count) => {
    const num = Math.max(0, parseInt(count, 10) || 0);
    platformViewers[name] = num;
    broadcast('viewers_update', { platform: name, viewers: num, all: platformViewers, stats: platformStats });
  });

  client.on('message', (msg) => {
    if (msg.isJoin && config.showTikTokJoins === false) {
      return; // Notificações visuais de quem entrou no TikTok pausadas pelo streamer
    }
    const sentCount = broadcast('chat_message', msg);
    console.log(`[Chat] [${msg.platform.toUpperCase()}] ${msg.user}: ${msg.message} (Entregue para ${sentCount} tela(s))`);
  });

  // TikTok rich stats (likes, gifts, viewers)
  if (name === 'tiktok') {
    client.on('stats', (data) => {
      platformStats.tiktok = { ...platformStats.tiktok, ...data };
      broadcast('stats_update', { platform: 'tiktok', ...platformStats.tiktok });
    });
  }

}

attachListeners(twitch, 'twitch');
attachListeners(kick, 'kick');
attachListeners(tiktok, 'tiktok');
attachListeners(youtube, 'youtube');

// Connect platforms
function startPlatforms() {
  console.log('\n===========================================');
  console.log('  👑 INICIANDO REIABRAAOZINHO MULTICHATS');
  console.log(`  💜 Twitch:  ${config.twitch ? '#' + config.twitch : '(desativado)'}`);
  console.log(`  💚 Kick:    ${config.kick ? config.kick : '(desativado)'}`);
  console.log(`  🖤 TikTok:  ${config.tiktok ? '@' + config.tiktok : '(desativado)'}`);
  console.log(`  🔴 YouTube: ${config.youtube ? config.youtube : '(desativado)'}`);
  console.log('  ⚡ Ultra-Leve • 100% Automático • Sem Login!');
  console.log('===========================================\n');

  if (config.twitch && config.twitch.trim()) twitch.connect();
  if (config.kick && config.kick.trim()) kick.connect();
  if (config.tiktok && config.tiktok.trim()) tiktok.connect();
  if (config.youtube && config.youtube.trim()) youtube.connect();
}

// WebSocket connection for Overlay & Dashboard
wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  console.log(`[WebSocket] Novo cliente conectado (${ip}). Total conectados: ${wss.clients.size}`);

  // Send current state on connect
  try {
    ws.send(JSON.stringify({
      type: 'init',
      data: {
        chatHistory: chatHistory.since(new URL(req.url, 'http://localhost').searchParams.get('after')),
        config,
        statuses: platformStatus,
        viewers: platformViewers,
        platformStats,
        version: currentAppVersion
      }
    }));
  } catch (e) {}

  ws.on('message', (raw) => {
    ws.isAlive = true;
    try {
      const msg = JSON.parse(raw);
      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          try { ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() })); } catch (e) {}
        }
        return;
      }
      if (msg.type === 'test_message') {
        const sentCount = broadcast('chat_message', { ...msg.data, isTest: true });
        console.log(`[Chat Teste] [${msg.data.platform.toUpperCase()}] ${msg.data.user}: ${msg.data.message} (${sentCount} tela(s))`);
      } else if (msg.type === 'test_sound') {
        broadcast('test_sound', msg.data || {});
      } else if (['test_twitch_live', 'test_tiktok_live', 'test_youtube_live'].includes(msg.type)) {
        const platform = msg.type.slice(5, -5);
        broadcast('chat_message', {
          id: 'test_' + platform + '_' + Date.now(), platform,
          user: 'Simulador', username: 'simulador', color: '#25f4ee',
          message: 'Simulacao de mensagem do ' + platform + '. Este teste verifica apenas a exibicao no overlay.',
          badges: [], isTest: true, timestamp: Date.now()
        });
      } else if (msg.type === 'sync_channels') {
        console.log('[WebSocket] Pedido de sincronização forçada de canais recebido.');
        reconnectAllPlatforms();
        broadcast('sync_complete', { success: true, timestamp: Date.now() });
      }
    } catch (e) {}
  });

  ws.on('close', () => {
    console.log(`[WebSocket] Cliente desconectado. Restantes: ${wss.clients.size}`);
  });
});

// Server-side heartbeat to reap dead/half-open overlay & dashboard sockets
if (typeof setInterval === 'function') {
  const wsHeartbeatTimer = setInterval(() => {
    for (const client of wss.clients) {
      if (client.isAlive === false) {
        try { if (typeof client.terminate === 'function') client.terminate(); } catch (e) {}
        continue;
      }
      client.isAlive = false;
      try { if (typeof client.ping === 'function') client.ping(); } catch (e) {}
    }
  }, 25000);
  if (wsHeartbeatTimer.unref) wsHeartbeatTimer.unref();
}

// Messages remain available after disappearing from the overlay.
app.get('/api/chat/history', (req, res) => {
  res.json({ messages: chatHistory.since(req.query.after) });
});

// API Routes
app.get('/api/status', (req, res) => {
  res.json({
    platforms: platformStatus,
    viewers: platformViewers,
    platformStats,
    config,
    connectedClients: wss.clients.size
  });
});

app.get('/api/viewers', (req, res) => {
  res.json({ viewers: platformViewers, stats: platformStats });
});

function compareVersions(left, right) {
  const a = String(left).replace(/^v/i, '').split('.').map(value => parseInt(value, 10) || 0);
  const b = String(right).replace(/^v/i, '').split('.').map(value => parseInt(value, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
  }
  return 0;
}

function checkRemoteUpdate(owner = config.githubOwner || 'reidesigner', repo = config.githubRepo || 'reiabraaozinho-multichats') {
  return new Promise((resolve) => {
    const options = {
      hostname: 'api.github.com',
      path: `/repos/${owner}/${repo}/releases/latest`,
      headers: {
        'User-Agent': 'ReiAbraaozinho-MultiChats-App',
        'Accept': 'application/vnd.github.v3+json'
      },
      timeout: 6000
    };

    const req = https.get(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        try {
          if (res.statusCode === 200) {
            const data = JSON.parse(body);
            const latestTag = (data.tag_name || '').replace(/^v/i, '');
            const hasUpdate = compareVersions(latestTag, currentAppVersion) > 0;
            const assets = (data.assets || []).map(a => ({
              name: a.name,
              size: a.size,
              downloadUrl: a.browser_download_url
            }));

            resolve({
              success: true,
              currentVersion: currentAppVersion,
              latestVersion: latestTag || currentAppVersion,
              updateAvailable: hasUpdate,
              releaseName: data.name || `Versão ${latestTag}`,
              releaseNotes: data.body || '',
              releaseUrl: data.html_url,
              publishedAt: data.published_at,
              assets
            });
          } else {
            resolve({
              success: false,
              currentVersion: currentAppVersion,
              latestVersion: currentAppVersion,
              updateAvailable: false,
              error: `GitHub respondeu HTTP ${res.statusCode}. Uma nova verificacao sera feita automaticamente.`
            });
          }
        } catch (e) {
          resolve({
            success: false,
            currentVersion: currentAppVersion,
            latestVersion: currentAppVersion,
            updateAvailable: false,
            error: e.message
          });
        }
      });
    });

    req.on('error', (err) => {
      resolve({
        success: false,
        currentVersion: currentAppVersion,
        latestVersion: currentAppVersion,
        updateAvailable: false,
        error: err.message
      });
    });

    req.on('timeout', () => {
      req.destroy();
      resolve({
        success: false,
        currentVersion: currentAppVersion,
        latestVersion: currentAppVersion,
        updateAvailable: false,
        error: 'Tempo limite ao verificar atualização.'
      });
    });
  });
}

app.get('/api/updates/check', async (req, res) => {
  const result = await checkRemoteUpdate();
  res.json(result);
});

app.get('/api/tiktok/diagnostics', (_req, res) => {
  res.json({ channel: tiktok.channel, status: tiktok.status, message: tiktok.statusMessage,
    receivedComments: tiktok.receivedComments, lastCommentAt: tiktok.lastChatAt || null,
    lastPacketAt: tiktok.lastPacketAt || null });
});

app.get('/api/config', (req, res) => {
  res.json(config);
});

function reconnectAllPlatforms(names = ['twitch', 'kick', 'tiktok', 'youtube']) {
  const current = { twitch, kick, tiktok, youtube };
  const constructors = { twitch: TwitchClient, kick: KickClient, tiktok: TikTokClient, youtube: YouTubeClient };
  for (const name of names) {
    current[name].disconnect();
    platformViewers[name] = 0;
    platformStatus[name] = { status: config[name] ? 'connecting' : 'disabled', message: config[name] ? 'Conectando...' : 'Canal nao configurado' };
    const client = new constructors[name](config[name], name === 'tiktok' ? config.tiktokApiKey : undefined);
    if (name === 'twitch') twitch = client;
    if (name === 'kick') kick = client;
    if (name === 'tiktok') {
      tiktok = client;
      platformStats.tiktok = { viewers: 0, likes: 0, gifts: 0, diamonds: 0 };
      broadcast('stats_update', { platform: name, ...platformStats.tiktok });
    }
    if (name === 'youtube') youtube = client;
    attachListeners(client, name);
    broadcast('status_update', { platform: name, ...platformStatus[name] });
    if (config[name]) client.connect();
  }
  broadcast('viewers_update', { all: platformViewers, stats: platformStats });
}

app.post('/api/sync', (req, res) => {
  reconnectAllPlatforms();
  res.json({ success: true, message: 'Todas as plataformas foram sincronizadas com sucesso!', config });
});

app.post('/api/config', (req, res) => {
  const newConfig = req.body || {};

  const oldTwitch = (config.twitch || '').trim().toLowerCase();
  const oldKick = (config.kick || '').trim().toLowerCase();
  const oldTiktok = (config.tiktok || '').trim().toLowerCase();
  const oldYoutube = (config.youtube || '').trim();

  const newTwitch = typeof newConfig.twitch === 'string'
    ? normalizeTwitchChannel(newConfig.twitch)
    : oldTwitch;
  const newKick = typeof newConfig.kick === 'string'
    ? newConfig.kick.replace(/^(https?:\/\/)?(www\.)?kick\.com\//i, '').replace(/^@/, '').split('/')[0].split('?')[0].trim().toLowerCase()
    : oldKick;
  const newTiktok = typeof newConfig.tiktok === 'string'
    ? normalizeTikTokChannel(newConfig.tiktok).toLowerCase()
    : oldTiktok;
  const newYoutube = typeof newConfig.youtube === 'string'
    ? normalizeYouTubeChannel(newConfig.youtube)
    : oldYoutube;

  const handlesChanged =
    newTwitch !== oldTwitch ||
    newKick !== oldKick ||
    newTiktok !== oldTiktok ||
    newYoutube !== oldYoutube ||
    (newConfig.tiktokApiKey !== undefined && newConfig.tiktokApiKey !== config.tiktokApiKey) ||
    newConfig.forceReconnect === true ||
    newConfig.autoSync === true;

  const newShowTikTokJoins = typeof newConfig.showTikTokJoins === 'boolean'
    ? newConfig.showTikTokJoins
    : (config.showTikTokJoins !== false);

  const previousConfig = config;
  const { forceReconnect, autoSync, ...settings } = newConfig;
  config = {
    ...config,
    ...settings,
    twitch: newTwitch,
    kick: newKick,
    tiktok: newTiktok,
    youtube: newYoutube,
    showTikTokJoins: newShowTikTokJoins
  };
  delete config.radarEnabled;
  delete config.forceReconnect;
  delete config.autoSync;
  if (!saveConfig()) {
    config = previousConfig;
    return res.status(500).json({ success: false, message: 'Nao foi possivel salvar as configuracoes no disco.' });
  }

  broadcast('config_update', config);

  if (handlesChanged) {
    console.log(`Configurações de canais sincronizadas (${oldTwitch}/${oldKick}/${oldTiktok}/${oldYoutube} -> ${newTwitch}/${newKick}/${newTiktok}/${newYoutube})`);
    const changed = [];
    if (newTwitch !== oldTwitch) changed.push('twitch');
    if (newKick !== oldKick) changed.push('kick');
    if (newTiktok !== oldTiktok || (newConfig.tiktokApiKey !== undefined && newConfig.tiktokApiKey !== previousConfig.tiktokApiKey)) changed.push('tiktok');
    if (newYoutube !== oldYoutube) changed.push('youtube');
    reconnectAllPlatforms(newConfig.forceReconnect || newConfig.autoSync ? undefined : changed);
  }

  res.json({ success: true, config });
});

// Test message generator endpoint
app.post('/api/test', (req, res) => {
  if (req.body.type === 'viewers' || req.body.viewers !== undefined) {
    const platform = req.body.platform || 'twitch';
    const viewers = parseInt(req.body.viewers ?? 50, 10);
    platformViewers[platform] = viewers;
    broadcast('viewers_update', { platform, viewers, all: platformViewers });
    return res.json({ success: true, viewers: platformViewers });
  }

  const { platform = 'twitch', user, message } = req.body;

  const testColors = {
    twitch: '#9146ff',
    kick: '#53fc18',
    tiktok: '#25f4ee',
    youtube: '#ff0000'
  };

  const sampleUsers = {
    twitch: ['GamerPro99', 'TwitchViewer', 'ModMaster'],
    kick: ['KickLegend', 'StreamFan_BR', 'KickSub'],
    tiktok: ['tiktok_fã', 'CriaDaLive', 'ReiDoTikTok'],
    youtube: ['Inscrito_Top', 'SuperFan_YT', 'MembroCanal']
  };

  const sampleMessages = {
    twitch: ['E aí streamer, live tá top demais! 🔥', 'Boa noite chat! GG', 'Salve reiabraaozinho! Mandou bem'],
    kick: ['A live na Kick tá rodando lisinha a 60fps! 🚀', 'Salveee mano!', 'Tmj rei!'],
    tiktok: ['Compartilhei a live! Bora bater a meta! ❤️', 'Cheguei pelo For You!', 'Manda salve pro RJ!!'],
    youtube: ['Deixei o like na transmissão do YouTube! 🔴', 'Salve streamer! Acompanhando pelo YouTube', 'Super live no YouTube!']
  };

  const chosenUser = user || (sampleUsers[platform] ? sampleUsers[platform][Math.floor(Math.random() * sampleUsers[platform].length)] : 'StreamViewer');
  const chosenMsg = message || (sampleMessages[platform] ? sampleMessages[platform][Math.floor(Math.random() * sampleMessages[platform].length)] : 'Mensagem ao vivo!');

  const sampleAvatars = {
    twitch: 'https://static-cdn.jtvnw.net/jtv_user_pictures/97d50145-5a13-43b6-97c4-5a9eeac5df6e-profile_image-600x600.png',
    kick: 'https://files.kick.com/images/user/19648575/profile_image/conversion/9e184abe-4585-438c-b6f9-8deb754ccd5c-fullsize.webp',
    tiktok: '/assets/icon.png',
    youtube: 'https://www.youtube.com/s/desktop/f7129524/img/favicon_96x96.png'
  };

  const testPayload = {
    id: `test_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    platform: platform,
    user: chosenUser,
    username: chosenUser.toLowerCase(),
    color: testColors[platform] || '#ffffff',
    message: chosenMsg,
    badges: ['moderator'],
    avatar: sampleAvatars[platform] || null,
    isTest: true,
    timestamp: Date.now()
  };

  const sentCount = broadcast('chat_message', testPayload);
  console.log(`[Chat Teste API] [${platform.toUpperCase()}] ${chosenUser}: ${chosenMsg} (${sentCount} tela(s))`);
  res.json({ success: true, message: testPayload, sentCount });
});

const PORT = process.env.PORT || config.port || 3333;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`[Servidor] Porta ${PORT} já ativa. Conectado ao serviço em execução.`);
  } else {
    console.error('[Servidor Erro]:', err.message);
  }
});

server.listen(PORT, () => {
  startPlatforms();
  console.log(`\n🎉 Servidor rodando com sucesso!`);
  console.log(`👉 Painel de Controle: http://localhost:${PORT}`);
  console.log(`🎥 URL do Overlay para OBS: http://localhost:${PORT}/overlay.html`);

  if (config.autoCheckUpdates !== false) {
    setTimeout(async () => {
      try {
        const updateInfo = await checkRemoteUpdate();
        if (updateInfo && updateInfo.updateAvailable) {
          console.log(`\n🚀 [Atualização] Nova versão encontrada: v${updateInfo.latestVersion} (Atual: v${updateInfo.currentVersion})!`);
          broadcast('update_available', updateInfo);
        }
      } catch (e) {}
    }, 5000);
  }
});
