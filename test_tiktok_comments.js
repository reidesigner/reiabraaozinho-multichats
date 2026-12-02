const test = require('node:test');
const assert = require('node:assert/strict');
const Connection = require('./platforms/tiktok-connection');
const Client = require('./platforms/tiktok');

function fixture(t) {
  const client = new Client('teste');
  client.tiktok = new Connection('teste', {});
  client.setupEvents();
  const messages = [];
  client.on('message', message => messages.push(message));
  t.after(() => client.disconnect());
  return { client, messages };
}

test('nested TikTok comments without emotes retain text, author and native ID', async t => {
  const { client, messages } = fixture(t);
  await client.tiktok.processProtoMessageFetchResult({ messages: [{
    method: 'WebcastChatMessage', decodedData: { data: {
      common: { msgId: '123', createTime: '1' },
      user: { displayId: 'ana', nickname: 'Ana', avatarThumb: { urlList: ['https://example.com/avatar.png'] } },
      content: 'Meu comentario chegou'
    } }
  }] });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].message, 'Meu comentario chegou');
  assert.equal(messages[0].username, 'ana');
  assert.equal(messages[0].id, 'ttk_123');
});

test('a malformed event does not discard the following comment in the frame', async t => {
  const { client, messages } = fixture(t);
  const malformed = { method: 'WebcastEmoteChatMessage', decodedData: { data: {} } };
  await client.tiktok.processProtoMessageFetchResult({ messages: [malformed, {
    method: 'WebcastChatMessage', decodedData: { data: { content: 'Ainda estou aqui' } }
  }] });
  assert.equal(messages.length, 1);
  assert.equal(messages[0].message, 'Ainda estou aqui');
});

test('flat, nested and delayed comments reach the app without clock filtering', t => {
  const { client, messages } = fixture(t);
  client.tiktok.emit('chat', { uniqueId: 'viewer', comment: 'oi', createTime: '1', msgId: '1' });
  client.tiktok.emit('chat', { user: { displayId: 'viewer' }, content: 'oi', common: { msgId: '2' } });
  client.tiktok.emit('chat', { data: { user: { uniqueId: 'viewer' }, message: 'teste', common: { msgId: '3' } } });
  assert.equal(messages.length, 3);
  assert.deepEqual(messages.map(message => message.message), ['oi', 'oi', 'teste']);
  assert.equal(new Set(messages.map(message => message.id)).size, 3);
});

test('undecoded unrelated events do not produce fake chat messages', async t => {
  const { client, messages } = fixture(t);
  await client.tiktok.processProtoMessageFetchResult({ messages: [
    { method: 'WebcastChatMessage' }, { method: 'UnknownNewEvent' }
  ] });
  assert.equal(messages.length, 0);
});
