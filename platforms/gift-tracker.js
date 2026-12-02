const { randomUUID } = require('crypto');

// Retain counted totals after a combo ends: TikTok may repeat the terminal
// packet or deliver it after the notification timeout.
class GiftTracker {
  constructor() {
    this.records = new Map();
    this.packets = new Set();
  }

  update(data, user, giftId, notify) {
    const count = Math.max(1, Number.parseInt(data.repeatCount ?? data.repeat_count ?? data.gift?.repeat_count ?? 1, 10) || 1);
    const ended = [data.repeatEnd, data.repeat_end, data.gift?.repeat_end]
      .some(value => value === true || Number(value) === 1);
    const type = data.giftType ?? data.gift?.gift_type ?? data.giftDetails?.giftType;
    const single = type !== undefined && Number(type) !== 1;
    const nativeId = data.msgId || data.common?.msgId;
    const packet = nativeId ? JSON.stringify([String(nativeId), count, ended]) : null;
    if (packet && this.packets.has(packet)) return 0;
    if (packet) {
      this.packets.add(packet);
      if (this.packets.size > 4000) this.packets.delete(this.packets.values().next().value);
    }
    const now = Date.now();
    for (const [key, record] of this.records) {
      if (now - record.updated > 120000 && !record.timer) this.records.delete(key);
    }
    const group = data.groupId || data.group_id;
    const groupId = group && String(group) !== '0' ? String(group) : null;
    const key = JSON.stringify([user, giftId, groupId || (single ? nativeId || data.orderId || data.logId || randomUUID() : null)]);
    let record = this.records.get(key);
    // Without a group ID, a fresh non-terminal count of 1 starts a new combo.
    if (!record || (!groupId && !single && record.ended && !ended && count === 1)) {
      record = { count: 0, notified: 0, timer: null, ended: false, updated: now };
      this.records.set(key, record);
    }
    const delta = Math.max(0, count - record.count);
    record.count = Math.max(record.count, count);
    record.updated = now;
    if (record.timer) clearTimeout(record.timer);
    record.timer = null;
    const flush = () => {
      record.timer = null;
      const unannounced = record.count - record.notified;
      if (unannounced > 0) {
        record.notified = record.count;
        notify(unannounced);
      }
    };
    if (ended || single) {
      record.ended = true;
      flush();
    } else {
      // Allow a pause in tapping; keep the counted record even after this fires.
      record.timer = setTimeout(flush, 8000);
    }
    return delta;
  }

  clear() {
    for (const record of this.records.values()) if (record.timer) clearTimeout(record.timer);
    this.records.clear();
    this.packets.clear();
  }
}

module.exports = GiftTracker;
