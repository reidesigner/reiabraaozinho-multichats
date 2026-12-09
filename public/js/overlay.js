(function() {
  const container = document.getElementById('chat-container');
  const messagesBox = document.getElementById('chat-messages');
  const statsHeader = document.getElementById('stats-header');
  const countTwitch = document.getElementById('count-twitch');
  const countKick = document.getElementById('count-kick');
  const countTikTok = document.getElementById('count-tiktok');
  const countYouTube = document.getElementById('count-youtube');
  const pillTwitch = document.getElementById('stat-pill-twitch');
  const pillKick = document.getElementById('stat-pill-kick');
  const pillTikTok = document.getElementById('stat-pill-tiktok');
  const pillYouTube = document.getElementById('stat-pill-youtube');

  // Parse URL query options
  const urlParams = new URLSearchParams(window.location.search);
  const isPreview = urlParams.has('preview') || (window.self !== window.top);

  let config = {
    theme: urlParams.get('theme') || 'tropa-rei',
    fontSize: urlParams.get('size') || 'medium',
    autoHideSeconds: urlParams.has('timeout') ? parseInt(urlParams.get('timeout'), 10) : 15,
    showBadges: urlParams.has('badges') ? urlParams.get('badges') !== 'false' : true,
    showAvatars: urlParams.has('avatars') ? urlParams.get('avatars') !== 'false' : true,
    showPlatformIcon: urlParams.has('platform') ? urlParams.get('platform') !== 'false' : true,
    showViewerCount: urlParams.has('views') ? urlParams.get('views') !== 'false' : true,
    soundAlert: isPreview ? false : (urlParams.has('sound') ? urlParams.get('sound') === 'true' : true),
    soundType: urlParams.get('soundType') || 'pop',
    soundVolume: urlParams.has('volume') ? parseInt(urlParams.get('volume'), 10) : 60,
    ttsAlert: isPreview ? false : (urlParams.has('tts') ? urlParams.get('tts') !== 'false' : true),
    showTikTokJoins: urlParams.has('joins') ? urlParams.get('joins') !== 'false' : true
  };

  // Ultra-lightweight DOM & memory capping
  const MAX_MESSAGES = 20;
  let ws = null;
  let reconnectTimer = null;
  let audioCtx = null;

  // Real-time viewer stats tracking
  const currentViewers = {
    twitch: 0,
    kick: 0,
    tiktok: 0,
    youtube: 0
  };

  const currentStats = {
    tiktok: {
      likes: 0,
      gifts: 0,
      diamonds: 0
    }
  };

  function formatNumber(num) {
    const n = parseInt(num || 0, 10);
    if (isNaN(n) || n <= 0) return '0';
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  function applyConfig() {
    if (isPreview) {
      config.soundAlert = false;
      config.ttsAlert = false;
    }
    if (container) {
      container.className = `theme-${config.theme || 'tropa-rei'} size-${config.fontSize || 'medium'}`;
    }
    if (statsHeader) {
      statsHeader.style.display = config.showViewerCount ? 'flex' : 'none';
    }
  }

  function updateViewersDisplay(data, stats) {
    if (!config.showViewerCount) {
      if (statsHeader) statsHeader.style.display = 'none';
      return;
    }
    if (statsHeader) statsHeader.style.display = 'flex';

    if (data) {
      if (typeof data.twitch !== 'undefined') currentViewers.twitch = Math.max(0, parseInt(data.twitch, 10) || 0);
      if (typeof data.kick !== 'undefined') currentViewers.kick = Math.max(0, parseInt(data.kick, 10) || 0);
      if (typeof data.tiktok !== 'undefined') currentViewers.tiktok = Math.max(0, parseInt(data.tiktok, 10) || 0);
      if (typeof data.youtube !== 'undefined') currentViewers.youtube = Math.max(0, parseInt(data.youtube, 10) || 0);
    }

    if (stats && stats.tiktok) {
      Object.assign(currentStats.tiktok, stats.tiktok);
    }

    if (countTwitch) countTwitch.textContent = formatNumber(currentViewers.twitch);
    if (countKick) countKick.textContent = formatNumber(currentViewers.kick);
    if (countYouTube) countYouTube.textContent = formatNumber(currentViewers.youtube);

    if (countTikTok) {
      let ttkText = formatNumber(currentViewers.tiktok);
      const badges = [];
      if (currentStats.tiktok.likes > 0) {
        badges.push(`❤️ ${formatNumber(currentStats.tiktok.likes)}`);
      }
      if (currentStats.tiktok.gifts > 0) {
        badges.push(`🎁 ${formatNumber(currentStats.tiktok.gifts)}`);
      }
      if (badges.length > 0) {
        ttkText += ` <span style="font-size: 10px; opacity: 0.9; font-weight: 700; margin-left: 2px;">(${badges.join(' • ')})</span>`;
      }
      countTikTok.innerHTML = ttkText;
    }

    if (pillTwitch) {
      pillTwitch.classList.toggle('is-live', currentViewers.twitch > 0);
      pillTwitch.title = `Twitch: ${currentViewers.twitch} espectadores`;
    }
    if (pillKick) {
      pillKick.classList.toggle('is-live', currentViewers.kick > 0);
      pillKick.title = `Kick: ${currentViewers.kick} espectadores`;
    }
    if (pillTikTok) {
      pillTikTok.classList.toggle('is-live', currentViewers.tiktok > 0 || currentStats.tiktok.likes > 0);
      let desc = `TikTok: ${currentViewers.tiktok} espectadores`;
      if (currentStats.tiktok.likes > 0) desc += ` • ${currentStats.tiktok.likes.toLocaleString('pt-BR')} curtidas`;
      if (currentStats.tiktok.gifts > 0) desc += ` • ${currentStats.tiktok.gifts.toLocaleString('pt-BR')} presentes`;
      pillTikTok.title = desc;
    }
    if (pillYouTube) {
      pillYouTube.classList.toggle('is-live', currentViewers.youtube > 0);
      pillYouTube.title = `YouTube: ${currentViewers.youtube} espectadores`;
    }
  }

  // Ultra-lightweight zero-dependency Web Audio API notification synthesizer
  let lastSoundPlayTime = 0;
  function playNotificationSound(type = 'pop', volume = 0.6) {
    if (isPreview) return; // Mute preview iframe inside control window completely
    const now = Date.now();
    // Debounce to prevent rapid double-clicks (under 80ms)
    if (now - lastSoundPlayTime < 80) return;
    lastSoundPlayTime = now;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audioCtx) audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') {
        audioCtx.resume();
      }

      const now = audioCtx.currentTime;
      const gainNode = audioCtx.createGain();
      gainNode.connect(audioCtx.destination);

      if (type === 'chime') {
        // Gentle harmonious two-tone chime
        const o1 = audioCtx.createOscillator();
        const o2 = audioCtx.createOscillator();
        o1.type = 'sine';
        o2.type = 'sine';
        o1.frequency.setValueAtTime(880, now);
        o2.frequency.setValueAtTime(1318.5, now);
        gainNode.gain.setValueAtTime(volume * 0.35, now);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
        o1.connect(gainNode);
        o2.connect(gainNode);
        o1.start(now);
        o2.start(now);
        o1.stop(now + 0.33);
        o2.stop(now + 0.33);
      } else if (type === 'bip') {
        // High-tech discrete game blip
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(987.77, now);
        gainNode.gain.setValueAtTime(volume * 0.3, now);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        osc.connect(gainNode);
        osc.start(now);
        osc.stop(now + 0.09);
      } else {
        // Pop Suave (Default) - subtle bubble pop
        const osc = audioCtx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(580, now);
        osc.frequency.exponentialRampToValueAtTime(280, now + 0.05);
        gainNode.gain.setValueAtTime(volume * 0.5, now);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
        osc.connect(gainNode);
        osc.start(now);
        osc.stop(now + 0.07);
      }
    } catch (e) {
      console.warn('[Audio] Erro ao sintetizar som:', e);
    }
  }

  // Text-To-Speech (TTS) Voice Synthesizer for Gifts
  function speakGiftAnnouncement(msg) {
    if (isPreview) return; // Mute preview iframe inside control window completely
    try {
      if (!('speechSynthesis' in window)) return;
      const count = parseInt(msg.repeatCount || 1, 10);
      const countStr = count > 1 ? `${count} ` : '';
      const giftName = msg.giftName || 'presente';
      const user = msg.user || msg.username || 'alguém';

      let giftText = giftName;
      if (count > 1) {
        const lower = giftText.toLowerCase();
        if (lower === 'rosa') giftText = 'Rosas';
        else if (lower === 'sorvete') giftText = 'Sorvetes';
        else if (lower === 'coração') giftText = 'Corações';
        else if (lower === 'leão') giftText = 'Leões';
        else if (lower === 'boné gamer') giftText = 'Bonés Gamer';
        else if (!giftText.endsWith('s')) giftText = giftText + 's';
      }

      const text = `Você ganhou ${countStr}${giftText} de ${user}!`;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      utterance.volume = Math.min(1.0, Math.max(0.1, (config.soundVolume ?? 60) / 100));

      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        const ptVoice = voices.find(v => v.lang === 'pt-BR' || v.lang.startsWith('pt'));
        if (ptVoice) utterance.voice = ptVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('[TTS] Erro ao sintetizar fala:', e);
    }
  }

  // Text-To-Speech (TTS) Voice Synthesizer for First Like
  function speakLikeAnnouncement(msg) {
    if (isPreview) return;
    try {
      if (!('speechSynthesis' in window)) return;
      // Do not interrupt an ongoing gift speech
      if (window.speechSynthesis.speaking) return;

      const user = msg.user || msg.username || 'alguém';
      const text = `${user} curtiu a live!`;

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.08;
      utterance.pitch = 1.0;
      utterance.volume = Math.min(1.0, Math.max(0.1, (config.soundVolume ?? 60) / 100));

      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        const ptVoice = voices.find(v => v.lang === 'pt-BR' || v.lang.startsWith('pt'));
        if (ptVoice) utterance.voice = ptVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('[TTS] Erro ao sintetizar fala de curtida:', e);
    }
  }

  // Text-To-Speech (TTS) Voice Synthesizer for New Follower
  function speakFollowAnnouncement(msg) {
    if (isPreview) return;
    try {
      if (!('speechSynthesis' in window)) return;

      const user = msg.user || msg.username || 'alguém';
      const text = `${user} começou a seguir a live!`;

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'pt-BR';
      utterance.rate = 1.06;
      utterance.pitch = 1.0;
      utterance.volume = Math.min(1.0, Math.max(0.1, (config.soundVolume ?? 60) / 100));

      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        const ptVoice = voices.find(v => v.lang === 'pt-BR' || v.lang.startsWith('pt'));
        if (ptVoice) utterance.voice = ptVoice;
      }

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      console.warn('[TTS] Erro ao sintetizar fala de novo seguidor:', e);
    }
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // SVGs for platform logos
  const PLATFORM_ICONS = {
    twitch: `<svg viewBox="0 0 24 24"><path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"/></svg>`,
    kick: `<svg viewBox="0 0 24 24"><path d="M3.2 0h6.4v7.2h2.4L16.8 0H24l-6.4 8.8L24 24h-7.2l-4.8-7.2H9.6V24H3.2V0z"/></svg>`,
    tiktok: `<svg viewBox="0 0 24 24"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.99v9.19c0 1.52-.35 3.04-1.13 4.33-1.04 1.76-2.8 3.07-4.8 3.6-1.22.34-2.5.39-3.75.18-2.02-.32-3.88-1.48-5.06-3.14-1.24-1.7-1.71-3.92-1.3-5.96.4-1.99 1.68-3.75 3.45-4.75 1.4-.78 3.05-1.13 4.67-1.01.03 1.39-.02 2.78.02 4.17-.89-.14-1.84-.04-2.64.4-.72.4-1.27 1.1-1.49 1.89-.28.98-.12 2.08.43 2.92.51.78 1.38 1.31 2.31 1.47.88.16 1.81.04 2.58-.38.78-.42 1.36-1.19 1.54-2.06.14-.65.17-1.32.17-1.99V.02Z"/></svg>`,
    youtube: `<svg viewBox="0 0 24 24"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>`
  };

  function getFallbackAvatar(name, platform) {
    const rawName = String(name || '?').trim();
    const initial = (rawName.charAt(0) || '?').toUpperCase();
    const palettes = {
      twitch: { bg1: '#3c1d74', bg2: '#9146FF', border: '#a970ff', text: '#ffffff' },
      kick:   { bg1: '#05230e', bg2: '#00e701', border: '#00ff66', text: '#00ff66' },
      tiktok: { bg1: '#1b091e', bg2: '#fe2c55', border: '#25f4ee', text: '#ffffff' },
      youtube: { bg1: '#320a0a', bg2: '#ff0000', border: '#ff3333', text: '#ffffff' }
    };
    const p = palettes[platform] || palettes.twitch;
    const gradId = `g_${platform || 'tw'}_${initial.charCodeAt(0) || 63}`;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${p.bg1}"/><stop offset="100%" stop-color="${p.bg2}"/></linearGradient></defs><rect width="64" height="64" rx="32" fill="url(#${gradId})"/><circle cx="32" cy="32" r="30" fill="none" stroke="${p.border}" stroke-width="2.5" stroke-opacity="0.45"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" fill="${p.text}" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="28">${initial}</text></svg>`;

    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  // Emote Dictionary: Top popular Twitch/Kick/BTTV/7TV emotes
  const EMOTE_MAP = new Map([
    ['KEKW', 'https://cdn.betterttv.net/emote/5e9c6c187e090362f8b0b9e8/2x'],
    ['Pog', 'https://cdn.frankerfacez.com/emote/210748/2'],
    ['PogU', 'https://cdn.betterttv.net/emote/5e4e370a2542a97914092b2d/2x'],
    ['OMEGALUL', 'https://cdn.betterttv.net/emote/583089f4737a8e61abb0186b/2x'],
    ['LUL', 'https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/2.0'],
    ['catJAM', 'https://cdn.betterttv.net/emote/5f1b0186cf6d2136b79ee3d7/2x'],
    ['PepeHands', 'https://cdn.betterttv.net/emote/59f27b3f49e4a84345ae3ae0/2x'],
    ['monkaS', 'https://cdn.betterttv.net/emote/56e9f494fff3cc5c35e5287e/2x'],
    ['monkaW', 'https://cdn.betterttv.net/emote/59e554164b324a0e22770ac7/2x'],
    ['widepeepoHappy', 'https://cdn.betterttv.net/emote/5c3d2b8349282218be8998ea/2x'],
    ['pepeJAM', 'https://cdn.betterttv.net/emote/5b77ac3af7bddc567b1d5fb2/2x'],
    ['GIGACHAD', 'https://cdn.betterttv.net/emote/609ab8b839b5010444d0c3eb/2x'],
    ['AYAYA', 'https://cdn.betterttv.net/emote/58493d9256065ab821ce5623/2x'],
    ['Sadge', 'https://cdn.betterttv.net/emote/5e0fa9d40550d42106b8a489/2x'],
    ['EZ', 'https://cdn.betterttv.net/emote/5590b223b344e2c42a9e28e3/2x'],
    ['Clap', 'https://cdn.betterttv.net/emote/55b6f480e66682f576dd94f5/2x'],
    ['PauseChamp', 'https://cdn.betterttv.net/emote/5cd68f0cb8163f350c333215/2x'],
    ['NODDERS', 'https://cdn.betterttv.net/emote/5ebf3730e5784423ecd5e91e/2x'],
    ['NOPERS', 'https://cdn.betterttv.net/emote/5ebf36efe5784423ecd5e919/2x'],
    ['HYPERCLAP', 'https://cdn.betterttv.net/emote/599e525049e4a84345ae3654/2x'],
    ['Kappa', 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0'],
    ['BibleThump', 'https://static-cdn.jtvnw.net/emoticons/v2/86/default/dark/2.0'],
    ['ResidentSleeper', 'https://static-cdn.jtvnw.net/emoticons/v2/245/default/dark/2.0'],
    ['4Head', 'https://static-cdn.jtvnw.net/emoticons/v2/354/default/dark/2.0'],
    ['HeyGuys', 'https://static-cdn.jtvnw.net/emoticons/v2/30259/default/dark/2.0'],
    ['WutFace', 'https://static-cdn.jtvnw.net/emoticons/v2/28087/default/dark/2.0'],
    ['NotLikeThis', 'https://static-cdn.jtvnw.net/emoticons/v2/58765/default/dark/2.0'],
    ['Kreygasm', 'https://static-cdn.jtvnw.net/emoticons/v2/41/default/dark/2.0'],
    ['VoHiYo', 'https://static-cdn.jtvnw.net/emoticons/v2/81274/default/dark/2.0'],
    ['CoolCat', 'https://static-cdn.jtvnw.net/emoticons/v2/58127/default/dark/2.0'],
    ['TriHard', 'https://static-cdn.jtvnw.net/emoticons/v2/120232/default/dark/2.0'],
    ['cmonBruh', 'https://static-cdn.jtvnw.net/emoticons/v2/84608/default/dark/2.0'],
    ['Jebaited', 'https://static-cdn.jtvnw.net/emoticons/v2/114836/default/dark/2.0'],
    ['DansGame', 'https://static-cdn.jtvnw.net/emoticons/v2/33/default/dark/2.0'],
    ['FeelsGoodMan', 'https://cdn.betterttv.net/emote/566c9f396109f528345055bb/2x'],
    ['FeelsBadMan', 'https://cdn.betterttv.net/emote/566c9f636109f528345055bc/2x']
  ]);

  // Asynchronously load BTTV and 7TV global emotes to enrich dictionary
  async function loadThirdPartyEmotes() {
    try {
      const bttvRes = await fetch('https://api.betterttv.net/3/cached/emotes/global', { signal: AbortSignal.timeout(4000) });
      if (bttvRes.ok) {
        const list = await bttvRes.json();
        for (const e of list) {
          if (e.code && e.id) {
            EMOTE_MAP.set(e.code, `https://cdn.betterttv.net/emote/${e.id}/2x`);
          }
        }
      }
    } catch (e) {}

    try {
      const s7Res = await fetch('https://7tv.io/v3/emote-sets/global', { signal: AbortSignal.timeout(4000) });
      if (s7Res.ok) {
        const data = await s7Res.json();
        if (Array.isArray(data.emotes)) {
          for (const e of data.emotes) {
            if (e.name && e.id) {
              EMOTE_MAP.set(e.name, `https://cdn.7tv.app/emote/${e.id}/2x.webp`);
            }
          }
        }
      }
    } catch (e) {}
  }
  loadThirdPartyEmotes();

  // Emote Parser: Formats Kick, Twitch, and 3rd party emotes into high-res animated images
  function formatMessageContent(msg) {
    let text = msg.message || '';
    if (!text) return '';

    // 1. Kick inline emotes: [emote:ID:NAME]
    text = text.replace(/\[emote:(\d+):([a-zA-Z0-9_\-]+)\]/g, (match, id, name) => {
      return `__EMOTE__KICK__${id}__${escapeHtml(name)}__`;
    });

    // 2. Twitch native emotes if provided: format "id:start-end,start-end/id2:start-end"
    if (msg.twitchEmotes && typeof msg.twitchEmotes === 'string') {
      try {
        const emoteList = [];
        const groups = msg.twitchEmotes.split('/');
        for (const group of groups) {
          const [id, rangesStr] = group.split(':');
          if (!id || !rangesStr) continue;
          const ranges = rangesStr.split(',');
          for (const range of ranges) {
            const [startStr, endStr] = range.split('-');
            const start = parseInt(startStr, 10);
            const end = parseInt(endStr, 10);
            if (!isNaN(start) && !isNaN(end)) {
              emoteList.push({ id, start, end });
            }
          }
        }
        // Replace from back to front to preserve string indices
        emoteList.sort((a, b) => b.start - a.start);
        for (const e of emoteList) {
          const before = text.substring(0, e.start);
          const after = text.substring(e.end + 1);
          text = before + `__EMOTE__TWITCH__${e.id}__` + after;
        }
      } catch (err) {}
    }

    // 3. Escape HTML of regular text
    let safeHtml = escapeHtml(text);

    // 4. Replace 3rd party & global emote words (KEKW, Pog, Sadge, etc.)
    if (EMOTE_MAP.size > 0) {
      const words = safeHtml.split(' ');
      safeHtml = words.map(w => {
        const emoteUrl = EMOTE_MAP.get(w);
        if (emoteUrl) {
          return `<img class="chat-emote" src="${emoteUrl}" alt="${w}" title="${w}" loading="lazy" onerror="this.onerror=null; this.replaceWith('${w}');" />`;
        }
        return w;
      }).join(' ');
    }

    // 5. Restore Kick & Twitch placeholder tokens into image tags
    safeHtml = safeHtml.replace(/__EMOTE__KICK__(\d+)__([a-zA-Z0-9_\-]+)__/g, (_m, id, name) => {
      return `<img class="chat-emote" src="https://files.kick.com/emotes/${id}/fullsize" alt="${name}" title="${name}" loading="lazy" onerror="this.onerror=null; this.replaceWith('${name}');" />`;
    });

    safeHtml = safeHtml.replace(/__EMOTE__TWITCH__(\d+)__/g, (_m, id) => {
      return `<img class="chat-emote" src="https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0" alt="emote" loading="lazy" />`;
    });

    return safeHtml;
  }

  // Deduplication cache to prevent duplicate messages
  const recentMsgIds = new Set();
  let lastDeliveryId = null;

  function addMessage(msg, replay = false) {
    if (!msg) return;
    if (msg.deliveryId) lastDeliveryId = msg.deliveryId;
    if (msg.isJoin && config.showTikTokJoins === false) return;

    const messageKey = msg.deliveryId || (msg.id ? `${msg.platform}:${msg.id}` : null);

    // Deduplication check by ID
    if (messageKey && recentMsgIds.has(messageKey)) {
      return; // Drop duplicate message
    }

    if (messageKey) {
      recentMsgIds.add(messageKey);
      if (recentMsgIds.size > 250) {
        const first = recentMsgIds.values().next().value;
        recentMsgIds.delete(first);
      }
    }
    // Fade out welcome card if present
    const welcomeCard = document.getElementById('welcome-card');
    if (welcomeCard) {
      welcomeCard.style.transition = 'opacity 0.35s ease, transform 0.35s ease';
      welcomeCard.style.opacity = '0';
      welcomeCard.style.transform = 'translateY(-8px)';
      setTimeout(() => {
        if (welcomeCard && welcomeCard.parentNode) welcomeCard.parentNode.removeChild(welcomeCard);
      }, 350);
    }

    // Play sound notification (evita tocar som para entradas de live para não poluir gameplay)
    if (!replay && config.soundAlert && !msg.isJoin) {
      playNotificationSound(config.soundType || 'pop', (config.soundVolume ?? 60) / 100);
    }

    // Play TTS voice announcement for gifts, followers, or first like
    if (msg.isGift && !replay && config.ttsAlert !== false) {
      speakGiftAnnouncement(msg);
    } else if (msg.isFollow && !replay && config.ttsAlert !== false) {
      speakFollowAnnouncement(msg);
    } else if (msg.isLike && !replay && config.ttsAlert !== false) {
      speakLikeAnnouncement(msg);
    }

    const item = document.createElement('div');
    item.className = `chat-msg platform-${msg.platform}`;
    if (msg.isGift) item.classList.add('gift-alert');
    if (msg.isSuperChat) item.classList.add('superchat-alert');
    if (msg.isJoin) item.classList.add('join-alert');
    if (msg.isLike) item.classList.add('like-alert');
    if (msg.isFollow) item.classList.add('follow-alert');

    // Avatar
    let avatarHtml = '';
    if (config.showAvatars) {
      const fallbackSrc = getFallbackAvatar(msg.user || msg.username, msg.platform);
      if (msg.avatar && typeof msg.avatar === 'string' && msg.avatar.trim().length > 0) {
        avatarHtml = `<img class="msg-avatar" src="${escapeHtml(msg.avatar)}" referrerpolicy="no-referrer" alt="" onerror="this.onerror=null; this.src='${fallbackSrc}';"/>`;
      } else {
        avatarHtml = `<img class="msg-avatar" src="${fallbackSrc}" alt=""/>`;
      }
    }

    // Platform Badge
    let platformHtml = '';
    if (config.showPlatformIcon) {
      const icon = PLATFORM_ICONS[msg.platform] || '';
      platformHtml = `<span class="platform-badge ${msg.platform}">${icon}${msg.platform}</span>`;
    }

    // User badges (mod, sub, etc.)
    let badgesHtml = '';
    if (config.showBadges && Array.isArray(msg.badges)) {
      for (const b of msg.badges) {
        const bLower = String(b).toLowerCase();
        let badgeClass = 'user-badge';
        let label = b;

        if (bLower.includes('mod')) {
          badgeClass += ' mod';
          label = 'MOD';
        } else if (bLower.includes('sub')) {
          badgeClass += ' sub';
          label = 'SUB';
        } else if (bLower.includes('superchat')) {
          badgeClass += ' superchat';
          label = 'SUPER CHAT 💰';
        } else if (bLower.includes('member')) {
          badgeClass += ' member';
          label = 'MEMBRO ⭐';
        } else if (bLower.includes('owner')) {
          badgeClass += ' owner';
          label = 'STREAMER 👑';
        } else if (bLower.includes('gift')) {
          badgeClass += ' gift';
          label = 'PRESENTE 🎁';
        } else if (bLower.includes('follow')) {
          badgeClass += ' follow';
          label = 'SEGUIU ➕';
        } else if (bLower.includes('like')) {
          badgeClass += ' like';
          label = 'CURTIU ❤️';
        } else if (bLower.includes('join')) {
          badgeClass += ' join';
          label = 'ENTROU 👋';
        } else {
          label = b.substring(0, 4);
        }
        badgesHtml += `<span class="${badgeClass}">${escapeHtml(label)}</span>`;
      }
    }

    const userColor = msg.color || '#ffffff';
    const userName = escapeHtml(msg.user || msg.username || 'Anônimo');
    const formattedContent = formatMessageContent(msg);

    // If message consists only of emotes, display them slightly larger
    const strippedText = formattedContent.replace(/<img[^>]*>/g, '').trim();
    if (formattedContent.includes('<img class="chat-emote"') && strippedText.length === 0) {
      item.classList.add('only-emotes');
    }

    item.innerHTML = `
      ${avatarHtml}
      <div class="msg-body">
        <div class="msg-header">
          ${platformHtml}
          ${badgesHtml}
          <span class="msg-username" style="color: ${userColor};">${userName}</span>
        </div>
        <div class="msg-content">${formattedContent}</div>
      </div>
    `;

    messagesBox.appendChild(item);

    // Auto-scroll down
    item.scrollIntoView({ behavior: 'smooth', block: 'end' });
    messagesBox.scrollTop = messagesBox.scrollHeight;

    // Auto-hide timeout
    if (config.autoHideSeconds > 0) {
      setTimeout(() => {
        item.classList.add('fading-out');
        setTimeout(() => {
          if (item.parentNode) item.parentNode.removeChild(item);
        }, 500);
      }, config.autoHideSeconds * 1000);
    }

    // Prune excessive messages
    while (messagesBox.children.length > MAX_MESSAGES) {
      messagesBox.removeChild(messagesBox.firstChild);
    }
  }

  let heartbeatTimer = null;
  let lastServerActivity = Date.now();

  function stopHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function scheduleReconnect(delay = 1500) {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectWebSocket();
    }, delay);
  }

  function connectWebSocket() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    stopHeartbeat();

    if (ws) {
      try {
        ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
        ws.close();
      } catch (e) {}
      ws = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host || 'localhost:3333';
    const wsUrl = `${protocol}//${host}/ws${lastDeliveryId ? `?after=${encodeURIComponent(lastDeliveryId)}` : ""}`;

    const socket = new WebSocket(wsUrl);
    ws = socket;
    lastServerActivity = Date.now();

    socket.onopen = () => {
      if (ws !== socket) return;
      lastServerActivity = Date.now();
      console.log('[Overlay] Conectado ao servidor de chat local.');
      stopHeartbeat();
      heartbeatTimer = setInterval(() => {
        if (ws !== socket) {
          stopHeartbeat();
          return;
        }
        if (Date.now() - lastServerActivity > 40000) {
          console.warn('[Overlay] Servidor sem resposta ao heartbeat. Reconectando...');
          stopHeartbeat();
          try { socket.close(); } catch (e) {}
          scheduleReconnect(500);
          return;
        }
        if (socket.readyState === WebSocket.OPEN) {
          try { socket.send(JSON.stringify({ type: 'ping' })); } catch (e) {}
        }
      }, 15000);
    };

    socket.onmessage = (event) => {
      if (ws !== socket) return;
      lastServerActivity = Date.now();
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'pong') return;
        if (payload.type === 'init') {
          // Merge server config if not explicitly set in URL params
          if (!urlParams.has('theme') && payload.data.config.theme) config.theme = payload.data.config.theme;
          if (!urlParams.has('size') && payload.data.config.fontSize) config.fontSize = payload.data.config.fontSize;
          if (!urlParams.has('timeout') && payload.data.config.autoHideSeconds !== undefined) config.autoHideSeconds = payload.data.config.autoHideSeconds;
          if (!isPreview && !urlParams.has('sound') && payload.data.config.soundAlert !== undefined) config.soundAlert = payload.data.config.soundAlert;
          if (payload.data.config.soundType) config.soundType = payload.data.config.soundType;
          if (payload.data.config.soundVolume !== undefined) config.soundVolume = payload.data.config.soundVolume;
          if (!urlParams.has('views') && payload.data.config.showViewerCount !== undefined) config.showViewerCount = payload.data.config.showViewerCount;
          if (!isPreview && !urlParams.has('tts') && payload.data.config.ttsAlert !== undefined) config.ttsAlert = payload.data.config.ttsAlert;
          if (!urlParams.has('joins') && payload.data.config.showTikTokJoins !== undefined) config.showTikTokJoins = payload.data.config.showTikTokJoins;
          applyConfig();
          for (const message of payload.data.chatHistory || []) addMessage(message, true);

          if (payload.data.viewers) {
            updateViewersDisplay(payload.data.viewers, payload.data.platformStats);
          }
        } else if (payload.type === 'config_update') {
          if (!urlParams.has('theme') && payload.data.theme) config.theme = payload.data.theme;
          if (!urlParams.has('size') && payload.data.fontSize) config.fontSize = payload.data.fontSize;
          if (!urlParams.has('timeout') && payload.data.autoHideSeconds !== undefined) config.autoHideSeconds = payload.data.autoHideSeconds;
          if (!isPreview && !urlParams.has('sound') && payload.data.soundAlert !== undefined) config.soundAlert = payload.data.soundAlert;
          if (payload.data.soundType) config.soundType = payload.data.soundType;
          if (payload.data.soundVolume !== undefined) config.soundVolume = payload.data.soundVolume;
          if (!urlParams.has('views') && payload.data.showViewerCount !== undefined) config.showViewerCount = payload.data.showViewerCount;
          if (!isPreview && !urlParams.has('tts') && payload.data.ttsAlert !== undefined) config.ttsAlert = payload.data.ttsAlert;
          if (!urlParams.has('joins') && payload.data.showTikTokJoins !== undefined) config.showTikTokJoins = payload.data.showTikTokJoins;
          applyConfig();
        } else if (payload.type === 'viewers_update') {
          if (payload.data.stats?.tiktok) {
            Object.assign(currentStats.tiktok, payload.data.stats.tiktok);
          }
          if (payload.data.all) {
            updateViewersDisplay(payload.data.all, payload.data.stats);
          } else if (payload.data.platform) {
            updateViewersDisplay({ [payload.data.platform]: payload.data.viewers }, payload.data.stats);
          }
        } else if (payload.type === 'stats_update') {
          if (payload.data.platform === 'tiktok') {
            if (typeof payload.data.viewers !== 'undefined') currentViewers.tiktok = payload.data.viewers;
            if (typeof payload.data.likes !== 'undefined') currentStats.tiktok.likes = payload.data.likes;
            if (typeof payload.data.gifts !== 'undefined') currentStats.tiktok.gifts = payload.data.gifts;
            if (typeof payload.data.diamonds !== 'undefined') currentStats.tiktok.diamonds = payload.data.diamonds;
            updateViewersDisplay();
          }
        } else if (payload.type === 'status_update') {
          if (payload.data.status === 'offline' || payload.data.status === 'disconnected' || payload.data.status === 'disabled') {
            if (payload.data.platform === 'tiktok') currentStats.tiktok.likes = 0;
            updateViewersDisplay({ [payload.data.platform]: 0 });
          }
        } else if (payload.type === 'test_sound') {
          playNotificationSound(payload.data?.soundType || config.soundType || 'pop', ((payload.data?.soundVolume ?? config.soundVolume ?? 60) / 100));
        } else if (payload.type === 'chat_message') {
          addMessage(payload.data);
        } else if (payload.type === 'update_available') {
          addMessage({
            id: `sys_update_${Date.now()}`,
            platform: 'twitch',
            user: '👑 ReiAbraaozinho Update',
            color: '#00ff88',
            message: `🚀 Nova versão v${payload.data.latestVersion} disponível! Clique em 'Painel' no topo para atualizar.`,
            isSystem: true,
            timestamp: Date.now()
          });
        }
      } catch (e) {
        console.error('[Overlay] Erro ao processar mensagem:', e);
      }
    };

    socket.onclose = () => {
      if (ws !== socket) return;
      stopHeartbeat();
      console.warn('[Overlay] Conexão perdida. Reconectando em 1.5s...');
      scheduleReconnect(1500);
    };

    socket.onerror = () => {
      if (ws !== socket) return;
      try { socket.close(); } catch(e) {}
    };
  }

  window.addEventListener('online', () => {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connectWebSocket();
    }
  });

  connectWebSocket();

  // Desktop Portable App Integration
  const desktopToolbar = document.getElementById('desktop-toolbar');
  const unlockHint = document.getElementById('unlock-hint');
  const btnLock = document.getElementById('btn-lock');
  const btnSettings = document.getElementById('btn-settings');
  const btnClose = document.getElementById('btn-close');

  if (window.electronAPI && desktopToolbar) {
    document.body.classList.add('desktop-mode');
    desktopToolbar.style.display = 'flex';

    if (btnLock) {
      btnLock.addEventListener('click', () => {
        window.electronAPI.toggleLock();
      });
    }

    if (btnSettings) {
      btnSettings.addEventListener('click', () => {
        window.electronAPI.openSettings();
      });
    }

    const welcomeBtn = document.getElementById('welcome-open-panel');
    if (welcomeBtn) {
      welcomeBtn.addEventListener('click', () => {
        window.electronAPI.openSettings();
      });
    }

    if (btnClose) {
      btnClose.addEventListener('click', () => {
        window.electronAPI.closeApp();
      });
    }

    window.electronAPI.onLockStateChanged((isLocked) => {
      document.body.classList.toggle('is-locked', isLocked);
      if (isLocked) {
        desktopToolbar.classList.add('hidden');
        const wc = document.getElementById('welcome-card');
        if (wc) wc.remove();
        if (unlockHint) {
          unlockHint.style.display = 'block';
          setTimeout(() => {
            unlockHint.style.display = 'none';
          }, 3500);
        }
      } else {
        desktopToolbar.classList.remove('hidden');
        if (unlockHint) {
          unlockHint.style.display = 'none';
        }
      }
    });
  }

  // Auto-hide welcome card after 4 seconds so game screen is clear
  setTimeout(() => {
    const wc = document.getElementById('welcome-card');
    if (wc) {
      wc.style.transition = 'opacity 0.4s ease';
      wc.style.opacity = '0';
      setTimeout(() => wc.remove(), 400);
    }
  }, 4000);
})();
