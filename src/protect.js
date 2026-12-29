// حماية ومراقبة السيرفر تلقائياً: سبام، روابط، دعوات، منشن جماعي، كلمات ممنوعة، ضد الريد، ضد التخريب
const { Events, EmbedBuilder, AuditLogEvent, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const { COLORS, addNames } = require('./utils');

const KEYS = [['p_spam', 'منع السبام (5 رسائل خلال 5 ثواني)'], ['p_links', 'منع الروابط'], ['p_invites', 'منع روابط دعوات ديسكورد'], ['p_mentions', 'منع المنشن الجماعي (5 منشن فأكثر)'],
  ['p_words', 'فلتر الكلمات الممنوعة'], ['p_raid', 'ضد الريد (دخول جماعي سريع ← طرد الداخلين)'], ['p_nuke', 'ضد التخريب (حذف رومات/رتب أو حظر جماعي ← سحب رتب المخرب)']];
const on = (g, k) => db.getCfg(g, k, '0') === '1';
const list = (g, k) => String(db.getCfg(g, k, '') || '').split(/[\s,،\n]+/).map(x => x.trim()).filter(Boolean);

async function plog(guild, title, desc, color = COLORS.red) {
  const ch = guild.channels.cache.get(db.getCfg(guild.id, 'protect_log'));
  if (ch?.isTextBased()) ch.send({ embeds: [await addNames(guild.client, new EmbedBuilder().setColor(color).setTitle(title).setDescription(desc.slice(0, 3500)).setTimestamp())], allowedMentions: { parse: [] } }).catch(() => {});
}
const exempt = m => !m || m.permissions.has(P.Administrator) || m.permissions.has(P.ManageMessages) || m.permissions.has(P.ManageGuild)
  || list(m.guild.id, 'p_white').some(id => id === m.id || m.roles.cache.has(id));

const hist = new Map(), joins = new Map(), nuke = new Map();
const RE_INV = /(discord\.gg|discord(?:app)?\.com\/invite|dsc\.gg)\/\S+/i, RE_LINK = /(https?:\/\/|www\.)\S+/i;

async function punish(m, why, { del = true, msg, mute = 5 } = {}) {
  if (del) msg?.delete().catch(() => {});
  if (m.moderatable && mute) m.timeout(mute * 60000, `حماية: ${why}`).catch(() => {});
  m.send(`⚠️ تم تنبيهك في **${m.guild.name}**: ${why}`).catch(() => {});
  plog(m.guild, '🛡 حماية تلقائية', `**العضو:** <@${m.id}> (\`${m.id}\`)\n**السبب:** ${why}${mute ? `\n**الإجراء:** تايم أوت ${mute} دقائق` : ''}`);
}

async function onMessage(msg) {
  if (!msg.guild || msg.author.bot || !msg.member || exempt(msg.member)) return;
  const g = msg.guild.id, c = msg.content || '';
  if (on(g, 'p_invites') && RE_INV.test(c)) return punish(msg.member, 'ممنوع نشر روابط الدعوات', { msg });
  if (on(g, 'p_links') && RE_LINK.test(c) && !RE_INV.test(c)) { msg.delete().catch(() => {}); return plog(msg.guild, '🔗 رابط محذوف', `<@${msg.author.id}> في <#${msg.channelId}>`, COLORS.gold); }
  if (on(g, 'p_mentions') && msg.mentions.users.size + msg.mentions.roles.size >= 5) return punish(msg.member, 'منشن جماعي', { msg, mute: 10 });
  if (on(g, 'p_words')) {
    const bad = list(g, 'bad_words'), low = c.toLowerCase();
    if (bad.some(w => low.includes(w.toLowerCase()))) { msg.delete().catch(() => {}); return plog(msg.guild, '🤬 كلمة ممنوعة', `<@${msg.author.id}> في <#${msg.channelId}>`, COLORS.gold); }
  }
  if (on(g, 'p_spam')) {
    const k = `${g}:${msg.author.id}`, now = Date.now(), a = (hist.get(k) || []).filter(t => now - t < 5000);
    a.push(now); hist.set(k, a);
    if (a.length >= 5) { hist.delete(k); punish(msg.member, 'سبام', { del: false }); msg.channel.bulkDelete(5, true).catch(() => {}); }
  }
}

function register(client) {
  client.on(Events.MessageCreate, m => onMessage(m).catch(() => {}));

  client.on(Events.GuildMemberAdd, async m => {
    if (!on(m.guild.id, 'p_raid') || m.user.bot) return;
    const now = Date.now(), a = (joins.get(m.guild.id) || []).filter(x => now - x.t < 10000);
    a.push({ t: now, id: m.id }); joins.set(m.guild.id, a);
    if (a.length >= 8) {
      for (const x of a.splice(0)) { const mm = m.guild.members.cache.get(x.id); mm?.kickable && mm.kick('حماية: ريد').catch(() => {}); }
      plog(m.guild, '🚨 ريد مكتشف', 'دخول جماعي سريع — تم طرد الداخلين الأخيرين. استخدم /lockdown إذا استمر.');
    }
  });

  // ضد التخريب: نفس الشخص ينفذ 3 عمليات حذف/حظر خلال 30 ثانية
  client.on(Events.GuildAuditLogEntryCreate, async (e, guild) => {
    if (!on(guild.id, 'p_nuke')) return;
    const T = AuditLogEvent;
    if (![T.ChannelDelete, T.RoleDelete, T.MemberBanAdd, T.MemberKick].includes(e.action)) return;
    const uid = e.executorId;
    if (!uid || uid === client.user.id || uid === guild.ownerId || list(guild.id, 'p_white').includes(uid)) return;
    const k = `${guild.id}:${uid}`, now = Date.now(), a = (nuke.get(k) || []).filter(t => now - t < 30000);
    a.push(now); nuke.set(k, a);
    if (a.length < 3) return;
    nuke.delete(k);
    const m = await guild.members.fetch(uid).catch(() => null);
    let done = 'تعذر سحب رتبه';
    if (m?.manageable) { await m.roles.set(m.roles.cache.filter(r => r.managed).map(r => r.id), 'حماية: تخريب').then(() => { done = 'تم سحب كل رتبه'; }).catch(() => {}); }
    plog(guild, '🚨 تخريب مكتشف', `**المنفذ:** <@${uid}>\n**الإجراء:** ${done}\nراجع سجل التدقيق.`);
  });
}
module.exports = { register, KEYS };
