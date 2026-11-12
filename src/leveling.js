const db = require('./db');
const { levelFromXp, NOMENTION } = require('./utils');
const rewards = require('./rewards');

const cooldown = new Map();
const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;

async function announce(guild, userId, kind, level, fallbackChannel) {
  const s = db.getSettings(guild.id);
  const ch = (s.levelup_channel && guild.channels.cache.get(s.levelup_channel)) || fallbackChannel;
  if (!ch) return;
  const txt = kind === 'chat'
    ? `🎉 مبروك <@${userId}> وصلت **لفل شات ${level}**!`
    : `🎙 مبروك <@${userId}> وصلت **لفل فويس ${level}**!`;
  ch.send({ content: txt, allowedMentions: NOMENTION }).catch(() => {});
}

function handleMessage(msg) {
  if (msg.author.bot || !msg.guild) return;
  const g = msg.guild.id, u = msg.author.id;
  const row = db.getUser(g, u);
  db.raw.prepare('UPDATE users SET messages=messages+1 WHERE guild_id=? AND user_id=?').run(g, u);

  const key = g + u, now = Date.now();
  if (now - (cooldown.get(key) || 0) < 60000) return; // XP مرة كل دقيقة
  cooldown.set(key, now);

  const gain = rand(15, 25);
  db.raw.prepare('UPDATE users SET chat_xp=chat_xp+? WHERE guild_id=? AND user_id=?').run(gain, g, u);
  const before = levelFromXp(row.chat_xp).level, after = levelFromXp(row.chat_xp + gain).level;
  if (after > before) { announce(msg.guild, u, 'chat', after, msg.channel); rewards.syncRoles(msg.guild, u, 'chat', after); }
}

function startVoiceLoop(client) {
  setInterval(() => {
    for (const guild of client.guilds.cache.values()) {
      for (const ch of guild.channels.cache.values()) {
        if (!ch.isVoiceBased() || ch.id === guild.afkChannelId) continue;
        const humans = ch.members.filter(m => !m.user.bot);
        if (humans.size < 2) continue; // لازم يكون فيه أكثر من شخص (منع التزريع)
        for (const m of humans.values()) {
          if (m.voice.selfDeaf || m.voice.serverDeaf) continue;
          const row = db.getUser(guild.id, m.id);
          db.raw.prepare('UPDATE users SET voice_xp=voice_xp+10, voice_seconds=voice_seconds+60 WHERE guild_id=? AND user_id=?').run(guild.id, m.id);
          const before = levelFromXp(row.voice_xp).level, after = levelFromXp(row.voice_xp + 10).level;
          if (after > before) { announce(guild, m.id, 'voice', after, null); rewards.syncRoles(guild, m.id, 'voice', after); }
        }
      }
    }
  }, 60000);
}

module.exports = { handleMessage, startVoiceLoop };
