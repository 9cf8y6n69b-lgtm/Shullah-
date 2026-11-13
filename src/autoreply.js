// الرد التلقائي: على كل السيرفر أو داخل التذاكر فقط
const db = require('./db');
const cache = new Map(); // guild -> {at, rows}
const cool = new Map();
const rowsOf = g => {
  const c = cache.get(g);
  if (c && Date.now() - c.at < 15000) return c.rows;
  const rows = db.raw.prepare('SELECT * FROM autoreplies WHERE guild_id=?').all(g);
  cache.set(g, { at: Date.now(), rows });
  return rows;
};
const bust = g => cache.delete(g);
const norm = s => String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').trim();

async function handle(m) {
  if (!m.guild || m.author.bot || !m.content) return;
  const rows = rowsOf(m.guild.id);
  if (!rows.length) return;
  const text = norm(m.content);
  const isTicket = db.getTicketByChannel(m.channelId)?.status === 'open';
  for (const r of rows) {
    if (r.scope === 'ticket' && !isTicket) continue;
    const t = norm(r.trigger);
    if (!t || !(r.mode === 'exact' ? text === t : text.includes(t))) continue;
    const key = `${m.channelId}:${r.id}`;
    if (Date.now() - (cool.get(key) || 0) < 10000) return;
    cool.set(key, Date.now());
    const out = String(r.reply).replace(/\{user\}/g, `<@${m.author.id}>`).replace(/\{server\}/g, m.guild.name);
    return m.reply({ content: out.slice(0, 1900), allowedMentions: { users: [m.author.id], repliedUser: false } }).catch(() => {});
  }
}
module.exports = { handle, bust };
