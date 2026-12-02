const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('events');
const TikTokClient = require('./platforms/tiktok');
const { WebcastPushConnection } = require('tiktok-live-connector/legacy');

function fixture(t) {
  const client = new TikTokClient('teste');
  client.tiktok = new EventEmitter();
  client.setupEvents();
  const messages = [];
  client.on('message', message => messages.push(message));
  t.after(() => client.disconnect());
  const gift = patch => client.tiktok.emit('gift', {
    uniqueId: 'viewer', giftId: '5655', giftName: 'Rosa',
    diamondCount: 1, giftType: 1, groupId: 'combo1', ...patch
  });
  return { client, messages, gift };
}

test('combo 1,2,3 plus duplicate terminal counts three gifts once', t => {
  const { client, messages, gift } = fixture(t);
  gift({ msgId: '1', repeatCount: 1 });
  gift({ msgId: '2', repeatCount: 2 });
  gift({ msgId: '3', repeatCount: 3 });
  gift({ msgId: '4', repeatCount: 3, repeatEnd: true });
  gift({ msgId: '4', repeatCount: 3, repeatEnd: true });
  gift({ msgId: '5', repeatCount: 3, repeatEnd: true });
  assert.equal(client.totalGifts, 3);
  assert.equal(client.totalDiamonds, 3);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].repeatCount, 3);
});

test('late terminal after fallback notification does not count or notify twice', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { client, messages, gift } = fixture(t);
  gift({ msgId: '1', repeatCount: 5 });
  t.mock.timers.tick(8000);
  assert.equal(messages.length, 1);
  gift({ msgId: '2', repeatCount: 5, repeatEnd: '1' });
  assert.equal(client.totalGifts, 5);
  assert.equal(messages.length, 1);
});

test('distinct combos and independent gifts from one user are preserved', t => {
  const { client, messages, gift } = fixture(t);
  gift({ msgId: '1', repeatCount: 1, repeatEnd: true });
  gift({ msgId: '2', groupId: 'combo2', repeatCount: 1, repeatEnd: true });
  gift({ msgId: '3', groupId: '0', giftType: 0, repeatCount: 1 });
  gift({ msgId: '4', groupId: '0', giftType: 0, repeatCount: 1 });
  gift({ msgId: '4', groupId: '0', giftType: 0, repeatCount: 1 });
  assert.equal(client.totalGifts, 4);
  assert.equal(messages.length, 4);
});

test('out-of-order combo updates cannot lower the counted total', t => {
  const { client, messages, gift } = fixture(t);
  gift({ msgId: '1', repeatCount: 4 });
  gift({ msgId: '2', repeatCount: 2 });
  gift({ msgId: '3', repeatCount: 4, repeatEnd: true });
  assert.equal(client.totalGifts, 4);
  assert.equal(messages[0].repeatCount, 4);
});

test('count-only and nested display-text follower events notify once', t => {
  const { client, messages } = fixture(t);
  client.tiktok.emit('social', { followCount: '1', userId: '42', nickname: 'Ana' });
  client.tiktok.emit('follow', { userId: '42', nickname: 'Ana' });
  client.tiktok.emit('social', {
    displayText: { key: 'live_follow' }, user: { idStr: '43', nickname: 'Bia' }
  });
  client.tiktok.emit('social', { displayType: 'unfollow', uniqueId: 'outro' });
  client.tiktok.emit('social', { action: '3', followCount: '1', uniqueId: 'share' });
  assert.equal(messages.filter(message => message.isFollow).length, 2);
  assert.equal(messages[0].username, '42');
});

test('real connector conversion preserves gift groups and count-only followers', async t => {
  const client = new TikTokClient('teste');
  client.tiktok = new WebcastPushConnection('teste', {});
  client.setupEvents();
  t.after(() => client.disconnect());
  const messages = [];
  client.on('message', message => messages.push(message));
  const processPacket = (method, data) => client.tiktok.processProtoMessageFetchResult({
    messages: [{ method, decodedData: { data } }]
  });
  for (const msgId of ['1', '2']) {
    await processPacket('WebcastGiftMessage', {
      common: { msgId }, user: { idStr: '42', displayId: 'viewer', nickname: 'Viewer', badgeList: [] },
      giftId: '5655', groupId: 'group1', repeatCount: 3, repeatEnd: 1,
      giftDetails: { giftType: 1, giftName: 'Rose', diamondCount: 1 }
    });
  }
  await processPacket('WebcastSocialMessage', {
    common: { msgId: '3' }, user: { idStr: '43', displayId: '', nickname: 'Seguidor', badgeList: [] },
    action: '0', followCount: '1'
  });
  assert.equal(client.totalGifts, 3);
  assert.equal(messages.filter(message => message.isGift).length, 1);
  assert.equal(messages.filter(message => message.isFollow).length, 1);
});
