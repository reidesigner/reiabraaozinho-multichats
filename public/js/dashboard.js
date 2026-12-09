(function() {
  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProtocol}//${window.location.host}/ws`;
  let ws = null;

  // Elements
  const twitchStatusBadge = document.getElementById('twitch-status-badge');
  const kickStatusBadge = document.getElementById('kick-status-badge');
  const tiktokStatusBadge = document.getElementById('tiktok-status-badge');
  const youtubeStatusBadge = document.getElementById('youtube-status-badge');

  const twitchHandleText = document.getElementById('twitch-handle-text');
  const kickHandleText = document.getElementById('kick-handle-text');
  const tiktokHandleText = document.getElementById('tiktok-handle-text');
  const youtubeHandleText = document.getElementById('youtube-handle-text');

  const twitchViewsText = document.getElementById('twitch-views-text');
  const kickViewsText = document.getElementById('kick-views-text');
  const tiktokViewsText = document.getElementById('tiktok-views-text');
  const youtubeViewsText = document.getElementById('youtube-views-text');

  const twitchHandleInput = document.getElementById('input-twitch-handle');
  const kickHandleInput = document.getElementById('input-kick-handle');
  const tiktokHandleInput = document.getElementById('input-tiktok-handle');
  const youtubeHandleInput = document.getElementById('input-youtube-handle');

  const themeSelect = document.getElementById('select-theme');
  const fontSizeSelect = document.getElementById('select-font-size');
  const timeoutSelect = document.getElementById('select-timeout');
  const toggleViewers = document.getElementById('toggle-viewers');
  const toggleBadges = document.getElementById('toggle-badges');
  const toggleAvatars = document.getElementById('toggle-avatars');
  const toggleSound = document.getElementById('toggle-sound');
  const toggleTts = document.getElementById('toggle-tts');
  const toggleTikTokJoins = document.getElementById('toggle-tiktok-joins');
  const soundTypeSelect = document.getElementById('select-sound-type');
  const soundVolumeSlider = document.getElementById('range-sound-volume');
  const volumeLabel = document.getElementById('volume-label');

  const obsUrlText = document.getElementById('obs-url-text');
  const copyObsBtn = document.getElementById('copy-obs-btn');
  const openOverlayBtn = document.getElementById('open-overlay-btn');
  const previewFrame = document.getElementById('preview-frame');
  const toast = document.getElementById('toast');

  // StreamElements Background Video Elements
  const liveBgContainer = document.getElementById('live-bg-container');
  const liveBgFrame = document.getElementById('live-bg-frame');
  const toggleBgBtn = document.getElementById('toggle-bg-btn');
  const toggleBgVideo = document.getElementById('toggle-bg-video');
  const inputBgUrl = document.getElementById('input-bg-url');
  const rangeBgOpacity = document.getElementById('range-bg-opacity');
  const bgOpacityLabel = document.getElementById('bg-opacity-label');

  // Auto-Update Elements
  const inputGithubOwner = document.getElementById('input-github-owner');
  const inputGithubRepo = document.getElementById('input-github-repo');
  const toggleAutoCheckUpdates = document.getElementById('toggle-auto-check-updates');
  const appVersionBadge = document.getElementById('app-version-badge');
  const updateStatusTitle = document.getElementById('update-status-title');
  const updateStatusDesc = document.getElementById('update-status-desc');
  const btnCheckUpdates = document.getElementById('btn-check-updates');
  const updateActionContainer = document.getElementById('update-action-container');
  const updateChangelog = document.getElementById('update-changelog');
  const btnApplyUpdate = document.getElementById('btn-apply-update');
  const btnViewGithubRelease = document.getElementById('btn-view-github-release');

  let currentAppVersion = '1.0.0';
  let latestUpdateData = null;

  const DEFAULT_BG_URL = "https://streamelements.com/overlay/65768ed7e8fdc0cc658dab4b/sYeJpArjWzFBVhg5adLQSrBN8IMLQBNqv9dfgdGzvxa4i8js#selive-notify-url=http%3A%2F%2F127.0.0.1%3A64310%2F62f6e5827691dd315deacbe1%2Factivities%2Fplayback&selive-notify-token=3d30539a-f93e-4f6d-bad6-b4823f1f1719";

  let currentConfig = {};

  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 3000);
  }

  function getObsUrl() {
    const port = window.location.port ? `:${window.location.port}` : '';
    const base = `${window.location.protocol}//${window.location.hostname}${port}/overlay.html`;
    return base;
  }

  function updateObsUrlDisplay() {
    const chatUrl = getObsUrl();
    if (obsUrlText) obsUrlText.textContent = chatUrl;
  }

  function updateStatusBadge(el, status, message) {
    if (!el) return;
    el.className = 'badge-status';
    if (el === tiktokStatusBadge) {
      const detail = document.getElementById('tiktok-connection-detail');
      if (detail) detail.textContent = message || '';
    }

    let label = 'Desconectado';
    let dotClass = 'disconnected';

    if (status === 'connected') {
      label = 'Conectado';
      dotClass = 'connected';
    } else if (status === 'connecting') {
      label = 'Conectando...';
      dotClass = 'connecting';
    } else if (status === 'offline' || status === 'waiting') {
      label = 'Aguardando Live';
      dotClass = 'waiting';
    } else if (status === 'error') {
      label = 'Erro';
      dotClass = 'error';
    }

    el.classList.add(dotClass);
    el.innerHTML = `<span class="dot"></span> ${label}`;
    el.title = message || label;
  }

  const currentStats = {
    tiktok: { likes: 0, gifts: 0, diamonds: 0 }
  };
  const currentPlatformViews = {
    twitch: 0,
    kick: 0,
    tiktok: 0,
    youtube: 0
  };

  function updateViewsCount(platform, count) {
    const el = platform === 'twitch' ? twitchViewsText : (platform === 'kick' ? kickViewsText : (platform === 'tiktok' ? tiktokViewsText : youtubeViewsText));
    if (!el) return;
    const num = Math.max(0, parseInt(count, 10) || 0);
    currentPlatformViews[platform] = num;

    if (platform === 'tiktok') {
      let text = `👁️ ${num.toLocaleString('pt-BR')} ${num === 1 ? 'espectador' : 'espectadores'}`;
      if (currentStats.tiktok.likes > 0) {
        text += ` • ❤️ ${currentStats.tiktok.likes.toLocaleString('pt-BR')} curtidas`;
      }
      el.textContent = text;
      el.classList.toggle('offline', num === 0 && currentStats.tiktok.likes === 0);
    } else {
      if (num > 0) {
        el.textContent = `👁️ ${num.toLocaleString('pt-BR')} ${num === 1 ? 'espectador' : 'espectadores'}`;
        el.classList.remove('offline');
      } else {
        el.textContent = `👁️ 0 espectadores`;
        el.classList.add('offline');
      }
    }
  }

  let wsReconnectTimer = null;
  let wsHeartbeatTimer = null;
  let lastWsActivity = Date.now();

  function stopWsHeartbeat() {
    if (wsHeartbeatTimer) {
      clearInterval(wsHeartbeatTimer);
      wsHeartbeatTimer = null;
    }
  }

  function connectWs() {
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    stopWsHeartbeat();

    if (ws) {
      try {
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        ws.close();
      } catch (e) {}
      ws = null;
    }

    const socket = new WebSocket(wsUrl);
    ws = socket;
    lastWsActivity = Date.now();

    socket.onopen = () => {
      if (ws !== socket) return;
      lastWsActivity = Date.now();
      console.log('[Dashboard] WebSocket conectado.');
      stopWsHeartbeat();
      wsHeartbeatTimer = setInterval(() => {
        if (ws !== socket) {
          stopWsHeartbeat();
          return;
        }
        if (Date.now() - lastWsActivity > 40000) {
          stopWsHeartbeat();
          try { socket.close(); } catch (e) {}
          wsReconnectTimer = setTimeout(connectWs, 1000);
          return;
        }
        if (socket.readyState === WebSocket.OPEN) {
          try { socket.send(JSON.stringify({ type: 'ping' })); } catch (e) {}
        }
      }, 15000);
    };

    socket.onmessage = (event) => {
      if (ws !== socket) return;
      lastWsActivity = Date.now();
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'pong') return;

        if (payload.type === 'init') {
          currentConfig = payload.data.config;
          if (payload.data.version) {
            currentAppVersion = payload.data.version;
            if (appVersionBadge) appVersionBadge.textContent = `v${currentAppVersion}`;
            if (updateStatusDesc) updateStatusDesc.textContent = `Versão atual instalada: v${currentAppVersion}`;
          }
          applyConfigToForm(currentConfig);

          if (payload.data.platformStats?.tiktok) {
            Object.assign(currentStats.tiktok, payload.data.platformStats.tiktok);
          }

          const st = payload.data.statuses;
          if (st.twitch) updateStatusBadge(twitchStatusBadge, st.twitch.status, st.twitch.message);
          if (st.kick) updateStatusBadge(kickStatusBadge, st.kick.status, st.kick.message);
          if (st.tiktok) updateStatusBadge(tiktokStatusBadge, st.tiktok.status, st.tiktok.message);
          if (st.youtube) updateStatusBadge(youtubeStatusBadge, st.youtube.status, st.youtube.message);

          if (payload.data.viewers) {
            updateViewsCount('twitch', payload.data.viewers.twitch);
            updateViewsCount('kick', payload.data.viewers.kick);
            updateViewsCount('tiktok', payload.data.viewers.tiktok);
            updateViewsCount('youtube', payload.data.viewers.youtube);
          }

        } else if (payload.type === 'status_update') {
          const { platform, status, message } = payload.data;
          if (platform === 'twitch') updateStatusBadge(twitchStatusBadge, status, message);
          if (platform === 'kick') updateStatusBadge(kickStatusBadge, status, message);
          if (platform === 'tiktok') updateStatusBadge(tiktokStatusBadge, status, message);
          if (platform === 'youtube') updateStatusBadge(youtubeStatusBadge, status, message);

          if (status === 'offline' || status === 'disconnected' || status === 'disabled') {
            if (platform === 'tiktok') currentStats.tiktok.likes = 0;
            updateViewsCount(platform, 0);
          }
        } else if (payload.type === 'stats_update') {
          if (payload.data.platform === 'tiktok') {
            if (typeof payload.data.likes !== 'undefined') currentStats.tiktok.likes = payload.data.likes;
            if (typeof payload.data.gifts !== 'undefined') currentStats.tiktok.gifts = payload.data.gifts;
            if (typeof payload.data.diamonds !== 'undefined') currentStats.tiktok.diamonds = payload.data.diamonds;
            const views = typeof payload.data.viewers !== 'undefined' ? payload.data.viewers : currentPlatformViews.tiktok;
            updateViewsCount('tiktok', views);
          }
        } else if (payload.type === 'viewers_update') {
          if (payload.data.stats?.tiktok) {
            Object.assign(currentStats.tiktok, payload.data.stats.tiktok);
          }
          if (payload.data.all) {
            updateViewsCount('twitch', payload.data.all.twitch);
            updateViewsCount('kick', payload.data.all.kick);
            updateViewsCount('tiktok', payload.data.all.tiktok);
            updateViewsCount('youtube', payload.data.all.youtube);
          } else if (payload.data.platform) {
            updateViewsCount(payload.data.platform, payload.data.viewers);
          }
        } else if (payload.type === 'config_update') {
          currentConfig = payload.data;
          applyConfigToForm(currentConfig);
        } else if (payload.type === 'update_available') {
          handleUpdateFound(payload.data);
        }
      } catch (e) {
        console.error(e);
      }
    };

    socket.onclose = () => {
      if (ws !== socket) return;
      stopWsHeartbeat();
      if (wsReconnectTimer) clearTimeout(wsReconnectTimer);
      wsReconnectTimer = setTimeout(connectWs, 2000);
    };

    socket.onerror = () => {
      if (ws !== socket) return;
      try { socket.close(); } catch (e) {}
    };
  }

  window.addEventListener('online', () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connectWs();
    }
  });

  function applyConfigToForm(cfg) {
    if (twitchHandleText) twitchHandleText.textContent = `#${cfg.twitch || 'não configurado'}`;
    if (kickHandleText) kickHandleText.textContent = `${cfg.kick || 'não configurado'}`;
    if (tiktokHandleText) tiktokHandleText.textContent = `@${cfg.tiktok || 'não configurado'}`;
    if (youtubeHandleText) youtubeHandleText.textContent = `${cfg.youtube || 'não configurado'}`;

    if (twitchHandleInput) twitchHandleInput.value = cfg.twitch || '';
    if (kickHandleInput) kickHandleInput.value = cfg.kick || '';
    if (tiktokHandleInput) tiktokHandleInput.value = cfg.tiktok || '';
    if (youtubeHandleInput) youtubeHandleInput.value = cfg.youtube || '';

    if (themeSelect) themeSelect.value = cfg.theme || 'tropa-rei';
    if (fontSizeSelect) fontSizeSelect.value = cfg.fontSize || 'medium';
    if (timeoutSelect) timeoutSelect.value = cfg.autoHideSeconds !== undefined ? cfg.autoHideSeconds : 15;
    if (toggleViewers) toggleViewers.checked = cfg.showViewerCount !== false;
    if (toggleBadges) toggleBadges.checked = cfg.showBadges !== false;
    if (toggleAvatars) toggleAvatars.checked = cfg.showAvatars !== false;
    if (toggleSound) toggleSound.checked = cfg.soundAlert !== false;
    if (toggleTts) toggleTts.checked = cfg.ttsAlert !== false;
    if (toggleTikTokJoins) toggleTikTokJoins.checked = cfg.showTikTokJoins !== false;
    if (soundTypeSelect) soundTypeSelect.value = cfg.soundType || 'pop';
    if (soundVolumeSlider) {
      soundVolumeSlider.value = cfg.soundVolume !== undefined ? cfg.soundVolume : 60;
      if (volumeLabel) volumeLabel.textContent = `${soundVolumeSlider.value}%`;
    }

    // Apply Live Background Video State
    const bgUrl = cfg.backgroundUrl || DEFAULT_BG_URL;
    const showBg = cfg.showBackgroundVideo !== false;
    const bgOpacity = cfg.backgroundOpacity !== undefined ? cfg.backgroundOpacity : 85;

    if (toggleBgVideo) toggleBgVideo.checked = showBg;
    if (inputBgUrl) inputBgUrl.value = bgUrl;
    if (rangeBgOpacity) rangeBgOpacity.value = bgOpacity;
    if (bgOpacityLabel) bgOpacityLabel.textContent = `${bgOpacity}%`;

    if (liveBgContainer) {
      if (showBg && bgUrl) {
        liveBgContainer.classList.remove('disabled');
        if (liveBgFrame && liveBgFrame.getAttribute('src') !== bgUrl) {
          liveBgFrame.src = bgUrl;
        }
        if (liveBgFrame) {
          liveBgFrame.style.opacity = (bgOpacity / 100);
        }
      } else {
        liveBgContainer.classList.add('disabled');
        if (liveBgFrame && liveBgFrame.getAttribute('src') !== 'about:blank') liveBgFrame.src = 'about:blank';
      }
    }

    if (toggleBgBtn) {
      toggleBgBtn.innerHTML = showBg ? '🎬 Fundo: ON' : '🎬 Fundo: OFF';
      toggleBgBtn.style.color = showBg ? '#00ff66' : '#9ca3af';
    }

    if (inputGithubOwner) inputGithubOwner.value = cfg.githubOwner || 'reidesigner';
    if (inputGithubRepo) inputGithubRepo.value = cfg.githubRepo || 'reiabraaozinho-multichats';
    if (toggleAutoCheckUpdates) toggleAutoCheckUpdates.checked = true;

    updateObsUrlDisplay();
  }

  // Save Settings & Auto-Sync
  window.saveSettings = async function(isChannelSave = false, isAutoSync = false) {
    const updated = {
      twitch: twitchHandleInput ? twitchHandleInput.value.trim() : (currentConfig.twitch || ''),
      kick: kickHandleInput ? kickHandleInput.value.trim() : (currentConfig.kick || ''),
      tiktok: tiktokHandleInput ? tiktokHandleInput.value.trim() : (currentConfig.tiktok || ''),
      youtube: youtubeHandleInput ? youtubeHandleInput.value.trim() : (currentConfig.youtube || ''),
      forceReconnect: !!isChannelSave,
      autoSync: !!isAutoSync,
      theme: themeSelect.value,
      fontSize: fontSizeSelect.value,
      autoHideSeconds: parseInt(timeoutSelect.value, 10),
      showViewerCount: toggleViewers ? toggleViewers.checked : true,
      showBadges: toggleBadges.checked,
      showAvatars: toggleAvatars.checked,
      soundAlert: toggleSound.checked,
      ttsAlert: toggleTts ? toggleTts.checked : true,
      showTikTokJoins: toggleTikTokJoins ? toggleTikTokJoins.checked : true,
      soundType: soundTypeSelect ? soundTypeSelect.value : 'pop',
      soundVolume: soundVolumeSlider ? parseInt(soundVolumeSlider.value, 10) : 60,
      backgroundUrl: inputBgUrl ? inputBgUrl.value.trim() : (currentConfig.backgroundUrl || DEFAULT_BG_URL),
      showBackgroundVideo: toggleBgVideo ? toggleBgVideo.checked : (currentConfig.showBackgroundVideo !== undefined ? currentConfig.showBackgroundVideo : true),
      backgroundOpacity: rangeBgOpacity ? parseInt(rangeBgOpacity.value, 10) : (currentConfig.backgroundOpacity !== undefined ? currentConfig.backgroundOpacity : 85),
      githubOwner: inputGithubOwner ? inputGithubOwner.value.trim() : (currentConfig.githubOwner || 'reidesigner'),
      githubRepo: inputGithubRepo ? inputGithubRepo.value.trim() : (currentConfig.githubRepo || 'reiabraaozinho-multichats'),
      autoCheckUpdates: toggleAutoCheckUpdates ? toggleAutoCheckUpdates.checked : true
    };

    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated)
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || 'Erro ao salvar configura??es');
      }
      if (res.ok) {
        if (isAutoSync) {
          showToast('⚡ Canais sincronizados automaticamente ao abrir o app!');
        } else {
          showToast('Configurações salvas e chat sincronizado com sucesso!');
        }
        if (previewFrame) previewFrame.src = previewFrame.src;
      }
    } catch (e) {
      if (!isAutoSync) showToast('Erro ao salvar configurações');
    }
  };

  // Forçar sincronização imediata manual
  window.forceSyncChannels = function() {
    showToast('🔄 Sincronizando canais ao vivo...');
    window.saveSettings(true, false);
  };

  window.testYouTubeLive = function() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'test_youtube_live' }));
      showToast('Simulando live e Super Chat do YouTube...');
    }
  };

  // Test notification sound
  window.testSoundNow = function() {
    const type = soundTypeSelect ? soundTypeSelect.value : 'pop';
    const vol = soundVolumeSlider ? parseInt(soundVolumeSlider.value, 10) : 60;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'test_sound',
        data: { soundType: type, soundVolume: vol }
      }));
    }
    showToast(`Testando som: ${type.toUpperCase()}`);
  };

  // Test Message Sender
  window.sendTestMessage = async function(platform, customMessage = '') {
    try {
      const body = { platform };
      if (customMessage) body.message = customMessage;

      const res = await fetch('/api/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (res.ok) {
        showToast(`Mensagem teste da ${platform.toUpperCase()} enviada!`);
      }
    } catch (e) {
      showToast('Erro ao enviar mensagem de teste');
    }
  };

  window.sendCustomTest = function() {
    const input = document.getElementById('custom-msg-input');
    const select = document.getElementById('custom-platform-select');
    const msg = input.value.trim();
    if (!msg) return;

    window.sendTestMessage(select.value, msg);
    input.value = '';
  };

  window.sendGiftTest = async function() {
    try {
      const gifts = [
        { name: 'Rosa', count: 7, diamonds: 7 },
        { name: 'Rosa', count: 1, diamonds: 1 },
        { name: 'Galáxia', count: 1, diamonds: 1000 },
        { name: 'Boné Gamer', count: 5, diamonds: 50 },
        { name: 'Coração', count: 10, diamonds: 10 }
      ];
      const g = gifts[Math.floor(Math.random() * gifts.length)];
      const users = ['AnaSilva', 'PedroGamer', 'Lucas_Live', 'Gabi_TTK'];
      const user = users[Math.floor(Math.random() * users.length)];

      const countPrefix = g.count > 1 ? `${g.count}x ` : '';
      const diamondTag = g.diamonds > 0 ? ` (${g.diamonds} 💎)` : '';

      const payload = {
        id: `ttk_gift_test_${Date.now()}`,
        platform: 'tiktok',
        user: user,
        username: user.toLowerCase(),
        color: '#fe2c55',
        message: `🎁 Enviou ${countPrefix}${g.name}!${diamondTag}`,
        badges: ['gift'],
        avatar: '/assets/icon.png',
        isGift: true,
        giftName: g.name,
        repeatCount: g.count,
        diamonds: g.diamonds,
        timestamp: Date.now()
      };

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'test_message', data: payload }));
        showToast(`Alerta de presente enviado: ${countPrefix}${g.name}!`);
      }
    } catch (e) {
      showToast('Erro ao enviar presente teste');
    }
  };

  window.sendTikTokJoinTest = function() {
    try {
      const sampleNames = ['Gabriel_RP', 'Mariana_Live', 'LucasCastro', 'Felipe_GTA', 'BeatrizSouza', 'Rodrigo_021'];
      const user = sampleNames[Math.floor(Math.random() * sampleNames.length)];
      const username = user.toLowerCase();

      const payload = {
        id: `ttk_join_test_${Date.now()}`,
        platform: 'tiktok',
        user: user,
        username: username,
        color: '#25f4ee',
        message: '👋 Entrou na live!',
        badges: ['join'],
        avatar: '/assets/icon.png',
        isJoin: true,
        timestamp: Date.now()
      };

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'test_message', data: payload }));
        showToast(`Simulação: ${user} entrou na live do TikTok!`);
      }
    } catch (e) {
      showToast('Erro ao simular entrada no TikTok');
    }
  };

  function copyTextToClipboard(text, successMessage) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => {
        showToast(successMessage);
      }).catch(() => fallbackCopy(text, successMessage));
    } else {
      fallbackCopy(text, successMessage);
    }
  }

  function fallbackCopy(text, successMessage) {
    const input = document.createElement('input');
    input.value = text;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    document.body.removeChild(input);
    showToast(successMessage);
  }

  window.copyObsChatUrl = function() {
    copyTextToClipboard(getObsUrl(), 'Link do Chat para o OBS copiado!');
  };

  // Copy OBS URL (Header button)
  if (copyObsBtn) {
    copyObsBtn.addEventListener('click', () => {
      window.copyObsChatUrl();
    });
  }

  if (openOverlayBtn) {
    openOverlayBtn.addEventListener('click', () => {
      if (window.electronAPI && window.electronAPI.toggleOverlay) {
        window.electronAPI.toggleOverlay();
        showToast('Chat flutuante alternado na tela (Atalho: F9)');
      } else {
        window.open('/overlay.html', '_blank', 'width=450,height=700');
      }
    });
  }

  // Listen for overlay state changed if in Electron
  if (window.electronAPI && window.electronAPI.onOverlayStateChanged) {
    window.electronAPI.onOverlayStateChanged((isVisible) => {
      if (openOverlayBtn) {
        if (isVisible) {
          openOverlayBtn.classList.remove('btn-secondary');
          openOverlayBtn.classList.add('btn-primary');
          openOverlayBtn.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>
            🟢 Chat na Tela Ativo (F9)
          `;
        } else {
          openOverlayBtn.classList.remove('btn-primary');
          openOverlayBtn.classList.add('btn-secondary');
          openOverlayBtn.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect><line x1="8" y1="21" x2="16" y2="21"></line><line x1="12" y1="17" x2="12" y2="21"></line></svg>
            🎮 Ativar Chat na Tela (F9)
          `;
        }
      }
    });
  }

  // Real-time select change listener
  [themeSelect, fontSizeSelect, timeoutSelect, toggleBadges, toggleAvatars, toggleSound, toggleTts, toggleTikTokJoins, soundTypeSelect].forEach(el => {
    if (el) {
      el.addEventListener('change', () => {
        window.saveSettings();
      });
    }
  });

  if (soundVolumeSlider) {
    soundVolumeSlider.addEventListener('input', () => {
      if (volumeLabel) volumeLabel.textContent = `${soundVolumeSlider.value}%`;
    });
    soundVolumeSlider.addEventListener('change', () => {
      window.saveSettings();
    });
  }

  // Enter on custom msg
  const customInput = document.getElementById('custom-msg-input');
  if (customInput) {
    customInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        window.sendCustomTest();
      }
    });
  }

  // Background Video Events
  window.resetDefaultBgUrl = function() {
    if (inputBgUrl) inputBgUrl.value = DEFAULT_BG_URL;
    window.saveSettings();
    showToast('Link do StreamElements restaurado!');
  };

  if (toggleBgBtn) {
    toggleBgBtn.addEventListener('click', () => {
      if (toggleBgVideo) {
        toggleBgVideo.checked = !toggleBgVideo.checked;
        window.saveSettings();
        showToast(toggleBgVideo.checked ? '🎬 Fundo animado ativado!' : '🎬 Fundo animado desligado!');
      }
    });
  }

  if (toggleBgVideo) {
    toggleBgVideo.addEventListener('change', () => {
      window.saveSettings();
    });
  }

  if (inputBgUrl) {
    inputBgUrl.addEventListener('change', () => {
      window.saveSettings();
    });
  }

  if (rangeBgOpacity) {
    rangeBgOpacity.addEventListener('input', () => {
      if (bgOpacityLabel) bgOpacityLabel.textContent = `${rangeBgOpacity.value}%`;
      if (liveBgFrame) liveBgFrame.style.opacity = (parseInt(rangeBgOpacity.value, 10) / 100);
    });
    rangeBgOpacity.addEventListener('change', () => {
      window.saveSettings();
    });
  }

  // Auto-Update Events & Handlers
  function handleUpdateFound(data) {
    latestUpdateData = { ...latestUpdateData, ...data };
    if (updateStatusTitle) {
      updateStatusTitle.innerHTML = `🚀 <span style="color: #00ff88;">Nova Versão Disponível: v${data.latestVersion || data.version}!</span>`;
    }
    if (updateStatusDesc) {
      updateStatusDesc.textContent = `Lançada recentemente no GitHub. Sua versão: v${data.currentVersion || currentAppVersion}`;
    }
    if (updateActionContainer) {
      updateActionContainer.style.display = 'block';
    }
    if (updateChangelog) {
      updateChangelog.textContent = data.releaseNotes || 'Melhorias de desempenho, correções e novidades para Twitch, Kick e TikTok!';
    }
    if (btnViewGithubRelease && data.releaseUrl) {
      btnViewGithubRelease.href = data.releaseUrl;
    }
    if (appVersionBadge) {
      appVersionBadge.textContent = `v${currentAppVersion} (Atualização Disponível)`;
      appVersionBadge.style.color = '#ffaa00';
      appVersionBadge.style.borderColor = 'rgba(255, 170, 0, 0.4)';
    }
  }

  window.checkForUpdatesNow = async function() {
    if (btnCheckUpdates) {
      btnCheckUpdates.disabled = true;
      btnCheckUpdates.textContent = '⏳ Verificando...';
    }

    if (window.electronAPI && window.electronAPI.checkForUpdates) {
      window.electronAPI.checkForUpdates();
    }

    try {
      const res = await fetch('/api/updates/check');
      if (res.ok) {
        const data = await res.json();
        if (data.success === false) throw new Error(data.error || 'Erro ao verificar atualizacoes');
        if (data.updateAvailable) {
          handleUpdateFound(data);
          showToast(`🚀 Nova versão v${data.latestVersion} encontrada!`);
        } else {
          if (updateStatusTitle) updateStatusTitle.innerHTML = `🟢 Seu aplicativo está atualizado`;
          if (updateStatusDesc) updateStatusDesc.textContent = `Versão atual instalada: v${data.currentVersion || currentAppVersion} (Mais recente)`;
          if (updateActionContainer) updateActionContainer.style.display = 'none';
          showToast('Você já está na versão mais recente!');
        }
      }
    } catch (e) {
      showToast('Erro ao verificar atualizações.');
    } finally {
      if (btnCheckUpdates) {
        btnCheckUpdates.disabled = false;
        btnCheckUpdates.textContent = '🔄 Verificar Agora';
      }
    }
  };

  window.applyUpdateNow = function() {
    if (latestUpdateData) {
      if (window.electronAPI && window.electronAPI.installUpdate && latestUpdateData.isDownloaded) {
        window.electronAPI.installUpdate();
        return;
      }
      const asset = (latestUpdateData.assets || []).find(a => a.name.endsWith('.exe'));
      if (asset && asset.downloadUrl) {
        window.open(asset.downloadUrl, '_blank');
        showToast('Baixando nova versão...');
        return;
      }
      if (latestUpdateData.releaseUrl) {
        window.open(latestUpdateData.releaseUrl, '_blank');
        return;
      }
    }
    showToast('Redirecionando para download...');
  };

  if (window.electronAPI && window.electronAPI.onUpdateStatus) {
    window.electronAPI.onUpdateStatus((statusData) => {
      const banner = document.getElementById('automatic-update-banner');
      const message = document.getElementById('automatic-update-message');
      const install = document.getElementById('automatic-update-install');
      if (['available', 'downloading', 'downloaded'].includes(statusData.status)) {
        if (banner) banner.hidden = false;
        if (message) message.textContent = statusData.status === 'downloaded'
          ? 'Atualizacao v' + statusData.version + ' baixada. Sera instalada automaticamente ao fechar o programa.'
          : 'Baixando atualizacao automaticamente' + (statusData.percent !== undefined ? ': ' + statusData.percent + '%' : '...');
        if (install) install.hidden = statusData.status !== 'downloaded';
      }
      if (statusData.status === 'downloading') {
        if (updateStatusTitle) updateStatusTitle.innerHTML = `⏳ <span style="color: #25f4ee;">Baixando atualização: ${statusData.percent}%</span>`;
      } else if (statusData.status === 'downloaded') {
        latestUpdateData = { ...latestUpdateData, version: statusData.version, isDownloaded: true };
        if (updateStatusTitle) updateStatusTitle.innerHTML = `✅ <span style="color: #00ff88;">Versão v${statusData.version} pronta!</span>`;
        if (btnApplyUpdate) btnApplyUpdate.textContent = '🔄 Reiniciar e Atualizar Agora';
        showToast(`Atualização v${statusData.version} pronta! Clique em reiniciar.`);
      }
    });
  }

  if (inputGithubOwner) {
    inputGithubOwner.addEventListener('change', () => window.saveSettings());
  }
  if (inputGithubRepo) {
    inputGithubRepo.addEventListener('change', () => window.saveSettings());
  }
  if (toggleAutoCheckUpdates) {
    toggleAutoCheckUpdates.addEventListener('change', () => window.saveSettings());
  }

  window.testTwitchLive = function() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'test_twitch_live' }));
      showToast('🟣 Teste da Twitch enviado! Veja o chat, insígnias e o contador no overlay.');
    } else {
      showToast('Aguarde a conexão do WebSocket para testar.');
    }
  };

  window.testTikTokLive = function() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'test_tiktok_live' }));
      showToast('Simulacao enviada ao overlay. Confira a conexao real no painel.');
    } else {
      showToast('Aguarde a conexão do WebSocket para testar.');
    }
  };

  window.testTikTokFollow = function() {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const user = 'NovoSeguidor_Teste';
      ws.send(JSON.stringify({
        type: 'test_message',
        data: {
          id: `ttk_follow_test_${Date.now()}`,
          platform: 'tiktok',
          user,
          username: user.toLowerCase(),
          color: '#00ff88',
          message: '➕ Começou a seguir a live!',
          badges: ['follow'],
          isFollow: true,
          timestamp: Date.now()
        }
      }));
      showToast('➕ Alerta de novo seguidor do TikTok enviado!');
    } else {
      showToast('Aguarde a conexão do WebSocket para testar.');
    }
  };

  updateObsUrlDisplay();
  connectWs();
})();
