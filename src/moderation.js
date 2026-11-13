// أحداث الإشراف: استرجاع الرتب عند الرجوع، سجن مستمر، بلاك ليست عند الدخول، وانتهاء مدة السجن
const { Events, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const mod = require('./mod');

function register(client) {
  // عضو طلع: نحفظ رتبه (إلا لو مسجون، رتبه محفوظة في جدول السجن)
  client.on(Events.GuildMemberRemove, m => {
    try {
      if (!db.cfgOn(m.guild.id, 'restore_roles') || mod.jailRow(m.guild.id, m.id) || m.partial) return;
      const ids = m.roles.cache.filter(r => r.id !== m.guild.id && !r.managed).map(r => r.id);
      if (ids.length) db.raw.prepare('INSERT OR REPLACE INTO saved_roles(guild_id,user_id,roles,saved_at) VALUES(?,?,?,?)').run(m.guild.id, m.id, JSON.stringify(ids), Date.now());
    } catch (e) { console.warn('save roles:', e.message); }
  });

  client.on(Events.GuildMemberAdd, async m => {
    try {
      const g = m.guild, me = g.members.me;
      // 1) بلاك ليست
      if (mod.isBlacklisted(g.id, m.id)) {
        const act = db.getCfg(g.id, 'blacklist_action', 'tickets'), why = 'بلاك ليست';
        if (act === 'ban' && m.bannable) return void (await m.ban({ reason: why }));
        if (act === 'kick' && m.kickable) return void (await m.kick(why));
      }
      // 2) سجن مستمر (طلع وهو مسجون ثم رجع)
      const jr = mod.jailRow(g.id, m.id), jailRole = db.getCfg(g.id, 'jail_role');
      if (jr && jailRole && g.roles.cache.has(jailRole)) return void (await m.roles.set([jailRole], 'رجع وهو مسجون'));
      // 3) استرجاع الرتب السابقة
      if (!db.cfgOn(g.id, 'restore_roles')) return;
      const row = db.raw.prepare('SELECT * FROM saved_roles WHERE guild_id=? AND user_id=?').get(g.id, m.id);
      if (!row) return;
      db.raw.prepare('DELETE FROM saved_roles WHERE guild_id=? AND user_id=?').run(g.id, m.id);
      const ok = JSON.parse(row.roles).filter(id => {
        const r = g.roles.cache.get(id);
        return r && id !== jailRole && !r.managed && me && r.position < me.roles.highest.position && !r.permissions.has(P.Administrator); // رتب الأدمن ما تنرجع تلقائياً
      });
      if (ok.length) await m.roles.add(ok, 'استرجاع الرتب السابقة');
    } catch (e) { console.warn('member add (mod):', e.message); }
  });
}

// انتهاء مدة السجن تلقائياً
function startLoops(client) {
  setInterval(async () => {
    try {
      const due = db.raw.prepare('SELECT * FROM jail WHERE until IS NOT NULL AND until<?').all(Date.now());
      for (const j of due) {
        const g = client.guilds.cache.get(j.guild_id); if (!g) continue;
        await mod.releaseJail(g, j.user_id, client.user, 'انتهت مدة السجن');
      }
    } catch (e) { console.warn('jail loop:', e.message); }
  }, 30000);
}

module.exports = { register, startLoops };
