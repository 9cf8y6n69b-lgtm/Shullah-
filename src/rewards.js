// رتب المستويات: kind = chat | voice | staff (لفل الإدارة يعتمد على النقاط)
const db = require('./db');

async function syncRoles(guild, userId, kind, value) {
  try {
    const rows = db.getRewards(guild.id, kind);
    if (!rows.length) return;
    const member = guild.members.cache.get(userId) || await guild.members.fetch(userId).catch(() => null);
    if (!member) return;
    const best = rows.filter(r => r.level <= value).sort((a, b) => b.level - a.level)[0];
    const all = [...new Set(rows.map(r => r.role_id))];
    const remove = all.filter(id => id !== best?.role_id && member.roles.cache.has(id));
    if (remove.length) await member.roles.remove(remove, 'مكافآت المستوى');
    if (best && !member.roles.cache.has(best.role_id)) await member.roles.add(best.role_id, 'مكافآت المستوى');
  } catch (e) { console.warn('rewards:', e.message); }
}

const tier = (g, kind, value) => db.getRewards(g, kind).filter(r => r.level <= value).sort((a, b) => b.level - a.level)[0] || null;

module.exports = { syncRoles, tier };
