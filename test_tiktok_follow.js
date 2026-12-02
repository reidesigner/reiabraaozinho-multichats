const assert = require('node:assert/strict');
const { WebcastPushConnection } = require('tiktok-live-connector/legacy');
const TikTokClient = require('./platforms/tiktok');

async function main() {
  const client = new TikTokClient('teste');
  client.tiktok = new WebcastPushConnection('teste', {});
  client.setupEvents();
  const messages = [];
  client.on('message', message => messages.push(message));

  // Passe pelo conversor real da biblioteca, sem conexão com uma live.
  await client.tiktok.processProtoMessageFetchResult({ messages: [{
    method: 'WebcastSocialMessage',
    decodedData: { data: {
      common: { msgId: '123', displayText: { key: 'pm_main_follow_message_viewer_2' } },
      user: { idStr: '42', displayId: 'seguidor', nickname: 'Seguidor', badgeList: [] }
    } }
  }] });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].isFollow, true);
  assert.equal(messages[0].username, 'seguidor');

  client.tiktok.emit('follow', { uniqueId: 'seguidor', nickname: 'Seguidor' });
  assert.equal(messages.length, 1, 'Não duplicar o mesmo follow');

  for (const data of [
    { displayType: 'live_follow', uniqueId: 'antigo' },
    { common: { displayText: { key: 'live_follow' } }, uniqueId: 'aninhado' },
    { action: '1', uniqueId: 'acao' },
    { label: 'unrelated', key: 'LIVE_FOLLOW', uniqueId: 'maiusculo' }
  ]) client.tiktok.emit('social', data);
  assert.equal(messages.filter(message => message.isFollow).length, 5);

  client.tiktok.emit('social', { key: 'live_share', uniqueId: 'compartilhou' });
  client.tiktok.emit('social', { key: 'unrelated', uniqueId: 'outro' });
  assert.equal(messages.length, 6);
  assert.equal(messages[5].isFollow, undefined);
  console.log('OK: conversor real, formatos antigos e novos, deduplicação e compartilhamento.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
