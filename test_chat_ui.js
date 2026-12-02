// Run using Electron. Uses a separate local server and never connects to live channels.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const http = require('http');
const path = require('path');
const fs = require('fs');
const express = require('express');
const WebSocket = require('ws');
const ChatHistory = require('./chat-history');
const Client = require('./platforms/tiktok');
const Connection = require('./platforms/tiktok-connection');

app.commandLine.appendSwitch('disable-gpu');
app.setPath('userData', path.join(__dirname, 'dist', 'ui-test-profile'));
app.whenReady().then(async () => {
  const errors = [];
  const web = express();
  const server = http.createServer(web);
  const sockets = new WebSocket.Server({ server, path: '/ws' });
  const history = new ChatHistory();
  const config = { twitch: '', kick: '', youtube: '', tiktok: 'teste', soundAlert: false,
    theme: 'tropa-rei', fontSize: 'medium', autoHideSeconds: 0, showAvatars: true,
    showBadges: true, showViewerCount: true, showBackgroundVideo: false };
  web.use(express.json());
  web.use(express.static(path.join(__dirname, 'public')));
  web.get('/api/config', (_req, res) => res.json(config));
  web.get('/api/updates/check', (_req, res) => res.json({ currentVersion: '1.0.16', updateAvailable: false }));
  const initial = () => ({ type: 'init', data: {
    config, chatHistory: history.since(), version: '1.0.16', viewers: {},
    statuses: Object.fromEntries(['twitch', 'kick', 'tiktok', 'youtube'].map(p => [p, { status: 'connected' }]))
  } });
  sockets.on('connection', socket => socket.send(JSON.stringify(initial())));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const windows = [];
  const makeWindow = async url => {
    const window = new BrowserWindow({ show: false, width: 1200, height: 900, webPreferences: { offscreen: true, backgroundThrottling: false } });
    windows.push(window);
    window.webContents.on('console-message', event => {
      if ((event.level === 'error' || event.level === 3) && !event.message.includes('ERR_INTERNET_DISCONNECTED')) errors.push(event.message);
    });
    await window.loadURL(base + url);
    return window;
  };
  const waitFor = async (window, expression) => {
    for (let i = 0; i < 80; i++) {
      if (await window.webContents.executeJavaScript(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out: ${expression}`);
  };
  let client;
  try {
    const dashboard = await makeWindow('/');
    const overlay = await makeWindow('/overlay.html?timeout=0&sound=false&tts=false');
    await waitFor(dashboard, "document.getElementById('input-tiktok-handle').value === 'teste'");
    await waitFor(overlay, "document.getElementById('chat-container') !== null");
    client = new Client('teste');
    client.tiktok = new Connection('teste', {});
    client.setupEvents();
    client.on('message', message => {
      const entry = history.add(message);
      if (!entry) return;
      for (const socket of sockets.clients) socket.send(JSON.stringify({ type: 'chat_message', data: entry }));
    });
    await client.tiktok.processProtoMessageFetchResult({ messages: [
      { method: 'WebcastEmoteChatMessage', decodedData: { data: {} } },
      { method: 'WebcastChatMessage', decodedData: { data: {
        content: 'Comentario TikTok chegou ao overlay', common: { msgId: 'qa-1', createTime: '1' },
        user: { displayId: 'teste', nickname: 'Teste TikTok' }
      } } }
    ] });
    await waitFor(overlay, "document.body.innerText.includes('Comentario TikTok chegou ao overlay')");
    assert.equal(await overlay.webContents.executeJavaScript("document.querySelectorAll('.chat-msg').length"), 1);
    await overlay.reload();
    await waitFor(overlay, "document.body.innerText.includes('Comentario TikTok chegou ao overlay')");
    assert.equal(await overlay.webContents.executeJavaScript("document.querySelectorAll('.chat-msg').length"), 1);
    assert.equal(await dashboard.webContents.executeJavaScript("/anti.metagaming|radar/i.test(document.body.innerText)"), false);
    await dashboard.webContents.executeJavaScript("document.querySelectorAll('[onclick]').forEach(el => { const name = el.getAttribute('onclick').match(/^([\\w$]+)\\(/)?.[1]; if (name && typeof window[name] !== 'function') throw new Error('Missing handler '+name); });");
    overlay.webContents.invalidate();
    await new Promise(resolve => setTimeout(resolve, 700));
    await waitFor(overlay, "document.querySelector('.chat-msg').getBoundingClientRect().height > 0 && Number(getComputedStyle(document.querySelector('.chat-msg')).opacity) > 0.99");
    fs.writeFileSync(path.join(__dirname, 'dist', 'qa-dashboard.png'), (await dashboard.webContents.capturePage()).toPNG());
    fs.writeFileSync(path.join(__dirname, 'dist', 'qa-tiktok-overlay.png'), (await overlay.webContents.capturePage()).toPNG());
    assert.equal(errors.length, 0, errors.join('\n'));
    console.log('PASS: TikTok conversion -> server -> WebSocket -> actual overlay DOM; replay; dashboard handlers; radar removed.');
    process.exitCode = 0;
  } catch (error) {
    console.error(error.stack);
    process.exitCode = 1;
  } finally {
    if (client) client.disconnect();
    for (const window of windows) window.destroy();
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.close();
    app.exit(process.exitCode || 0);
  }
}).catch(error => { console.error(error.stack); app.exit(1); });
