const { WebcastPushConnection } = require('tiktok-live-connector/legacy');
const { deserializeMessage } = require('tiktok-live-connector');

function normalizeChatEvent(input = {}) {
  const data = input.data && typeof input.data === 'object' ? input.data : input;
  const user = data.user || {};
  const common = data.common || {};
  const text = [data.comment, data.content, data.message].find(value => typeof value === 'string' && value.length);
  return {
    ...data,
    comment: text || '',
    msgId: data.msgId || common.msgId,
    uniqueId: data.uniqueId || user.uniqueId || user.displayId || user.idStr || '',
    nickname: data.nickname || user.nickname || '',
    profilePictureUrl: data.profilePictureUrl || user.profilePictureUrl || user.avatarThumb?.urlList?.[0] || user.avatarLarge?.urlList?.[0] || null,
    emotes: Array.isArray(data.emotes) ? data.emotes : [],
    isModerator: data.isModerator || user.isModerator || false,
    isSubscriber: data.isSubscriber || user.isSubscriber || false
  };
}

// Isolate conversion failures per message; one unsupported event must not lose
// all the comments following it in the same WebSocket frame.
class TikTokConnection extends WebcastPushConnection {
  async processProtoMessageFetchResult(result) {
    for (const message of result.messages || []) {
      try {
        if (!message.decodedData && message.payload?.length && message.method === 'WebcastChatMessage') {
          message.decodedData = { data: deserializeMessage(message.method, Buffer.from(message.payload)) };
        }
        if (message.method === 'WebcastChatMessage' && message.decodedData) {
          const data = normalizeChatEvent(message.decodedData);
          this.emit('rawData', message.method, message.payload);
          this.emit('decodedData', message.method, data, message.payload);
          this.emit('chat', data);
          continue;
        }
        // Unknown/undecoded events cannot safely pass through the legacy converter.
        if (!message.decodedData) continue;
        const data = message.decodedData.data;
        if (data?.user && !Array.isArray(data.user.badgeList)) data.user.badgeList = [];
        await super.processProtoMessageFetchResult({ ...result, messages: [message] });
      } catch (exception) {
        this.emit('error', { info: `Falha ao converter evento TikTok ${message.method}`, exception });
      }
    }
  }
}

module.exports = TikTokConnection;
module.exports.normalizeChatEvent = normalizeChatEvent;
