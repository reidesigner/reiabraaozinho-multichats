const { randomUUID } = require('crypto');

// Keep messages while a browser is disconnected. Only native IDs identify duplicates;
// equal text can be a legitimate second message.
class ChatHistory {
  constructor(limit = 1000) {
    this.limit = limit;
    this.messages = [];
    this.ids = new Set();
  }

  add(message) {
    const key = message.id ? `${message.platform}:${message.id}` : null;
    if (key && this.ids.has(key)) return null;
    const entry = { ...message, deliveryId: randomUUID() };
    this.messages.push(entry);
    if (key) this.ids.add(key);
    while (this.messages.length > this.limit) {
      const old = this.messages.shift();
      if (old.id) this.ids.delete(`${old.platform}:${old.id}`);
    }
    return entry;
  }

  since(cursor) {
    const index = this.messages.findIndex(msg => msg.deliveryId === cursor);
    return this.messages.slice(index < 0 ? 0 : index + 1);
  }
}

module.exports = ChatHistory;
