const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const db = require('./db');
const { COLORS } = require('./utils');

const KINDS = {
  warn: ['⚠️ تم تحذير عضو', COLORS.gold],
  timeout: ['🔇 تم إعطاء عضو تايم أوت', COLORS.gold],
  ban: ['🔨 تم حظر عضو', COLORS.red],
  kick: ['👢 تم طرد عضو', COLORS.red],
  unban: ['✅ تم فك حظر عضو', COLORS.green],
  untimeout: ['🔊 تم فك التايم أوت عن عضو', COLORS.green],
};

// لوق الإشراف: العضو (اسم + ايدي) / الإداري (اسم + ايدي) / السبب / الصورة المرفقة
async function log(guild, kind, target, mod, reason, proof, extra) {
  const s = db.getSettings(guild.id);
  const ch = s.mod_log_channel && guild.channels.cache.get(s.mod_log_channel);
  if (!ch) return;
  const [title, color] = KINDS[kind];
  const e = new EmbedBuilder().setColor(color).setTitle(title).setThumbnail(target.displayAvatarURL()).addFields(
    { name: '👤 العضو', value: `**${target.username}**\nالايدي: \`${target.id}\`` },
    { name: '🛡 الإداري', value: `**${mod.username}**\nالايدي: \`${mod.id}\`` },
    { name: '📝 السبب', value: reason },
  ).setTimestamp();
  if (extra) e.addFields({ name: '⏱ المدة', value: extra });

  const files = [];
  if (proof?.url) {
    try { // نعيد رفع الصورة عشان رابط ديسكورد ينتهي بعد فترة
      const buf = Buffer.from(await (await fetch(proof.url)).arrayBuffer());
      const name = (proof.name || 'proof.png').replace(/[^\w.-]/g, '_');
      files.push(new AttachmentBuilder(buf, { name }));
      if (proof.contentType?.startsWith('image/')) e.setImage(`attachment://${name}`);
      else e.addFields({ name: '📎 مرفق', value: name });
    } catch { if (proof.contentType?.startsWith('image/')) e.setImage(proof.url); }
  }
  ch.send({ embeds: [e], files }).catch(() => {});
}

const rank = (guild, modMember, targetMember) =>
  !targetMember || guild.ownerId === modMember.id || modMember.roles.highest.position > targetMember.roles.highest.position;
const fetchMember = (guild, id) => guild.members.fetch(id).catch(() => null);

async function warn({ guild, modMember, target, reason, proof }) {
  const tm = await fetchMember(guild, target.id);
  if (!rank(guild, modMember, tm)) return { ok: false, msg: '❌ رتبته أعلى منك أو تساوي رتبتك.' };
  db.raw.prepare('INSERT INTO warnings(guild_id,user_id,mod_id,reason,created_at) VALUES(?,?,?,?,?)').run(guild.id, target.id, modMember.id, reason, Date.now());
  target.send(`⚠️ تم تحذيرك في **${guild.name}**\nالسبب: ${reason}`).catch(() => {});
  await log(guild, 'warn', target, modMember.user, reason, proof);
  return { ok: true, msg: `⚠️ تم تحذير <@${target.id}> — ${reason}` };
}
async function timeout({ guild, modMember, target, minutes, reason, proof }) {
  const tm = await fetchMember(guild, target.id);
  if (!tm) return { ok: false, msg: '❌ العضو مو في السيرفر.' };
  if (!rank(guild, modMember, tm) || !tm.moderatable) return { ok: false, msg: '❌ ما أقدر أعطيه تايم أوت.' };
  await tm.timeout(minutes * 60000, reason);
  await log(guild, 'timeout', target, modMember.user, reason, proof, `${minutes} دقيقة`);
  return { ok: true, msg: `🔇 تم إعطاء <@${target.id}> تايم أوت ${minutes} دقيقة.` };
}
async function kick({ guild, modMember, target, reason, proof }) {
  const tm = await fetchMember(guild, target.id);
  if (!tm) return { ok: false, msg: '❌ العضو مو في السيرفر.' };
  if (!rank(guild, modMember, tm) || !tm.kickable) return { ok: false, msg: '❌ ما أقدر أطرده.' };
  await tm.kick(reason);
  await log(guild, 'kick', target, modMember.user, reason, proof);
  return { ok: true, msg: `👢 تم طرد **${target.username}**.` };
}
async function ban({ guild, modMember, target, reason, proof }) {
  const tm = await fetchMember(guild, target.id);
  if (tm && (!rank(guild, modMember, tm) || !tm.bannable)) return { ok: false, msg: '❌ ما أقدر أحظره.' };
  await guild.members.ban(target.id, { reason });
  await log(guild, 'ban', target, modMember.user, reason, proof);
  return { ok: true, msg: `🔨 تم حظر **${target.username}**.` };
}

async function unban({ guild, modMember, userId, reason, proof }) {
  if (!/^\d{17,20}$/.test(userId)) return { ok: false, msg: '❌ الايدي غير صحيح.' };
  try { await guild.members.unban(userId, reason); } catch { return { ok: false, msg: '❌ هذا العضو مو محظور (أو ما أقدر أفك الحظر).' }; }
  const u = await guild.client.users.fetch(userId).catch(() => null) || { id: userId, username: 'غير معروف', displayAvatarURL: () => null };
  await log(guild, 'unban', u, modMember.user, reason, proof);
  return { ok: true, msg: `✅ تم فك الحظر عن **${u.username}**.` };
}
async function untimeout({ guild, modMember, target, reason, proof }) {
  const tm = await fetchMember(guild, target.id);
  if (!tm || !tm.isCommunicationDisabled()) return { ok: false, msg: '❌ العضو مو عليه تايم أوت.' };
  await tm.timeout(null, reason);
  await log(guild, 'untimeout', target, modMember.user, reason, proof);
  return { ok: true, msg: `🔊 تم فك التايم أوت عن <@${target.id}>.` };
}

module.exports = { warn, timeout, kick, ban, unban, untimeout };
