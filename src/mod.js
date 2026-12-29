const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const db = require('./db');
const { COLORS, addNames } = require('./utils');

const KINDS = {
  warn: ['⚠️ تم تحذير عضو', COLORS.gold],
  timeout: ['🔇 تم إعطاء عضو تايم أوت', COLORS.gold],
  ban: ['🔨 تم حظر عضو', COLORS.red],
  kick: ['👢 تم طرد عضو', COLORS.red],
  unban: ['✅ تم فك حظر عضو', COLORS.green],
  untimeout: ['🔊 تم فك التايم أوت عن عضو', COLORS.green],
  jail: ['⛓ تم سجن عضو', COLORS.red],
  unjail: ['🔓 تم إخراج عضو من السجن', COLORS.green],
  blacklist: ['⬛ تمت إضافة عضو للبلاك ليست', COLORS.red],
  unblacklist: ['⬜ تمت إزالة عضو من البلاك ليست', COLORS.green],
};
// كل عقوبة لها روم لوق مستقل (من الداشبورد). إذا ما انحدد يرجع لروم لوق الإشراف العام.
const GROUP = { warn: 'warn', timeout: 'timeout', untimeout: 'timeout', ban: 'ban', unban: 'ban', kick: 'kick', jail: 'jail', unjail: 'jail', blacklist: 'blacklist', unblacklist: 'blacklist' };

// لوق الإشراف: العضو (اسم + ايدي) / الإداري (اسم + ايدي) / السبب / الصورة المرفقة
async function log(guild, kind, target, mod, reason, proof, extra) {
  const s = db.getSettings(guild.id);
  const ch = guild.channels.cache.get(db.getCfg(guild.id, `modlog_${GROUP[kind]}`) || s.mod_log_channel);
  if (!ch?.isTextBased()) return;
  const [title, color] = KINDS[kind];
  const e = new EmbedBuilder().setColor(color).setTitle(title).setThumbnail(target.displayAvatarURL()).addFields(
    { name: '👤 العضو', value: `<@${target.id}>\nالايدي: \`${target.id}\`` },
    { name: '🛡 الإداري', value: `<@${mod.id}>\nالايدي: \`${mod.id}\`` },
    { name: '🕐 الوقت', value: `<t:${Math.floor(Date.now() / 1000)}:F>` },
    { name: '📝 السبب', value: String(reason || 'بدون سبب').slice(0, 1000) },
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
  await addNames(guild.client, e);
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

/* ───── السجن: يسحب كل الرتب ويعطي رتبة السجن، وبعد الإفراج ترجع الرتب ───── */
const jailRow = (g, u) => db.raw.prepare('SELECT * FROM jail WHERE guild_id=? AND user_id=?').get(g, u);
async function jail({ guild, modMember, target, reason, proof, minutes }) {
  const roleId = db.getCfg(guild.id, 'jail_role'), role = roleId && guild.roles.cache.get(roleId);
  if (!role) return { ok: false, msg: '❌ حدد رتبة السجن من الداشبورد (تبويب الإشراف).' };
  const tm = await fetchMember(guild, target.id);
  if (!tm) return { ok: false, msg: '❌ العضو مو في السيرفر.' };
  if (jailRow(guild.id, target.id)) return { ok: false, msg: '❌ العضو مسجون أصلاً.' };
  if (!rank(guild, modMember, tm) || !tm.manageable) return { ok: false, msg: '❌ ما أقدر أسجنه (رتبته أعلى مني أو منك).' };
  const keep = tm.roles.cache.filter(r => r.id !== guild.id && !r.managed).map(r => r.id);
  const until = minutes ? Date.now() + minutes * 60000 : null;
  db.raw.prepare('INSERT INTO jail(guild_id,user_id,roles,reason,mod_id,until,created_at) VALUES(?,?,?,?,?,?,?)').run(guild.id, target.id, JSON.stringify(keep), reason, modMember.id, until, Date.now());
  await tm.roles.set([...tm.roles.cache.filter(r => r.managed).keys(), role.id], `سجن: ${reason}`);
  tm.voice?.channel && tm.voice.disconnect('سجن').catch(() => {});
  target.send(`⛓ تم سجنك في **${guild.name}**${minutes ? ` لمدة ${minutes} دقيقة` : ''}\nالسبب: ${reason}`).catch(() => {});
  await log(guild, 'jail', target, modMember.user, reason, proof, minutes ? `${minutes} دقيقة` : 'مفتوح');
  return { ok: true, msg: `⛓ تم سجن <@${target.id}>${minutes ? ` لمدة ${minutes} دقيقة` : ''}.` };
}
async function releaseJail(guild, userId, byUser, reason, proof) {
  const row = jailRow(guild.id, userId);
  if (!row) return { ok: false, msg: '❌ العضو مو مسجون.' };
  db.raw.prepare('DELETE FROM jail WHERE guild_id=? AND user_id=?').run(guild.id, userId);
  const tm = await fetchMember(guild, userId), me = guild.members.me;
  if (tm) {
    const back = JSON.parse(row.roles || '[]').filter(id => { const r = guild.roles.cache.get(id); return r && me && r.position < me.roles.highest.position; });
    await tm.roles.set([...tm.roles.cache.filter(r => r.managed).keys(), ...back], `فك سجن: ${reason}`).catch(e => console.warn('unjail roles:', e.message));
    tm.send(`🔓 تم إخراجك من السجن في **${guild.name}**.`).catch(() => {});
  }
  const u = tm?.user || await guild.client.users.fetch(userId).catch(() => null) || { id: userId, username: 'غير معروف', displayAvatarURL: () => null };
  await log(guild, 'unjail', u, byUser, reason, proof);
  return { ok: true, msg: `🔓 تم إخراج <@${userId}> من السجن${tm ? ' وإرجاع رتبه.' : ' (العضو خارج السيرفر، رتبه ترجع لو دخل).'}` };
}
const unjail = ({ guild, modMember, target, reason, proof }) => releaseJail(guild, target.id, modMember.user, reason, proof);

/* ───── البلاك ليست: يمنع فتح التذاكر + (اختياري) طرد/حظر عند الدخول ───── */
const isBlacklisted = (g, u) => !!db.raw.prepare('SELECT 1 FROM blacklist WHERE guild_id=? AND user_id=?').get(g, u);
async function blacklistAdd({ guild, modMember, target, reason, proof }) {
  if (isBlacklisted(guild.id, target.id)) return { ok: false, msg: '❌ العضو في البلاك ليست أصلاً.' };
  const tm = await fetchMember(guild, target.id);
  if (tm && !rank(guild, modMember, tm)) return { ok: false, msg: '❌ رتبته أعلى منك أو تساوي رتبتك.' };
  db.raw.prepare('INSERT INTO blacklist(guild_id,user_id,reason,mod_id,created_at) VALUES(?,?,?,?,?)').run(guild.id, target.id, reason, modMember.id, Date.now());
  await log(guild, 'blacklist', target, modMember.user, reason, proof);
  const act = db.getCfg(guild.id, 'blacklist_action', 'tickets');
  if (tm && act !== 'tickets') { // نطبق الإجراء مباشرة على العضو الموجود
    if (act === 'ban' && tm.bannable) await tm.ban({ reason: `بلاك ليست: ${reason}` }).catch(() => {});
    else if (act === 'kick' && tm.kickable) await tm.kick(`بلاك ليست: ${reason}`).catch(() => {});
  }
  return { ok: true, msg: `⬛ تمت إضافة <@${target.id}> للبلاك ليست (ما يقدر يفتح تذاكر${act === 'ban' ? '، ويتحظر لو دخل' : act === 'kick' ? '، ويتطرد لو دخل' : ''}).` };
}
async function blacklistRemove({ guild, modMember, target, reason, proof }) {
  if (!db.raw.prepare('DELETE FROM blacklist WHERE guild_id=? AND user_id=?').run(guild.id, target.id).changes) return { ok: false, msg: '❌ العضو مو في البلاك ليست.' };
  await log(guild, 'unblacklist', target, modMember.user, reason, proof);
  return { ok: true, msg: `⬜ تمت إزالة <@${target.id}> من البلاك ليست.` };
}

module.exports = { warn, timeout, kick, ban, unban, untimeout, jail, unjail, releaseJail, jailRow, isBlacklisted, blacklistAdd, blacklistRemove, log };
