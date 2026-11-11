const { SlashCommandBuilder: B, EmbedBuilder, ChannelType, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const T = require('./tickets');
const mod = require('./mod');
const { EPH, COLORS, NOMENTION, levelFromXp, bar, fmtTime, medal, isStaff, isSenior } = require('./utils');

const defs = [], H = {};
const cmd = (builder, fn) => { defs.push(builder); H[builder.name] = fn; };
const user = (o, desc = 'العضو', req = true) => o.setName('user').setDescription(desc).setRequired(req);
const deny = (i, t = '❌ ما عندك صلاحية لهذا الأمر.') => i.reply({ content: t, ...EPH });
const reply = (i, e) => i.reply({ embeds: [e], allowedMentions: NOMENTION });

/* ───────── عام ───────── */
cmd(new B().setName('help').setDescription('قائمة أوامر البوت'), i => reply(i, new EmbedBuilder().setColor(COLORS.main).setTitle('📖 أوامر البوت').addFields(
  { name: '🎫 التذاكر', value: '`/panel` `/ticket add` `/ticket remove` `/ticket rename`' },
  { name: '⭐ المستويات', value: '`/rank` `/top`' },
  { name: '👑 الإدارة', value: '`/topstaff` `/staffstats` `/points`' },
  { name: '🛡 الإشراف', value: '`/warn` `/warnings` `/timeout` `/kick` `/ban` `/clear`' },
  { name: '⚙️ الإعدادات', value: '`/setup`' },
  { name: '🔧 عام', value: '`/ping` `/avatar` `/userinfo` `/serverinfo`' },
)));
cmd(new B().setName('ping').setDescription('سرعة البوت'), i => i.reply(`🏓 ${i.client.ws.ping}ms`));
cmd(new B().setName('avatar').setDescription('صورة العضو').addUserOption(o => user(o, 'العضو', false)), i => {
  const u = i.options.getUser('user') || i.user;
  return reply(i, new EmbedBuilder().setColor(COLORS.main).setTitle(u.username).setImage(u.displayAvatarURL({ size: 1024 })));
});
cmd(new B().setName('userinfo').setDescription('معلومات عضو').addUserOption(o => user(o, 'العضو', false)), async i => {
  const m = await i.guild.members.fetch(i.options.getUser('user')?.id || i.user.id);
  return reply(i, new EmbedBuilder().setColor(COLORS.main).setTitle(m.user.username).setThumbnail(m.displayAvatarURL()).addFields(
    { name: 'الآيدي', value: m.id, inline: true },
    { name: 'انضم للسيرفر', value: `<t:${Math.floor(m.joinedTimestamp / 1000)}:R>`, inline: true },
    { name: 'أنشأ الحساب', value: `<t:${Math.floor(m.user.createdTimestamp / 1000)}:R>`, inline: true },
  ));
});
cmd(new B().setName('serverinfo').setDescription('معلومات السيرفر'), i => reply(i, new EmbedBuilder().setColor(COLORS.main)
  .setTitle(i.guild.name).setThumbnail(i.guild.iconURL()).addFields(
    { name: 'الأعضاء', value: String(i.guild.memberCount), inline: true },
    { name: 'الرومات', value: String(i.guild.channels.cache.size), inline: true },
    { name: 'الرتب', value: String(i.guild.roles.cache.size), inline: true },
    { name: 'تاريخ الإنشاء', value: `<t:${Math.floor(i.guild.createdTimestamp / 1000)}:D>`, inline: true },
  )));

/* ───────── لفل ───────── */
cmd(new B().setName('rank').setDescription('مستواك في الشات والفويس').addUserOption(o => user(o, 'العضو', false)), i => {
  const u = i.options.getUser('user') || i.user;
  const r = db.getUser(i.guildId, u.id);
  const c = levelFromXp(r.chat_xp), v = levelFromXp(r.voice_xp);
  const pos = col => db.raw.prepare(`SELECT COUNT(*)+1 AS n FROM users WHERE guild_id=? AND ${col}>?`).get(i.guildId, r[col]).n;
  return reply(i, new EmbedBuilder().setColor(COLORS.main).setAuthor({ name: u.username, iconURL: u.displayAvatarURL() }).addFields(
    { name: '💬 لفل الشات', value: `المستوى **${c.level}** • ترتيب **#${pos('chat_xp')}**\n${bar(c.current, c.needed)} ${c.current}/${c.needed} XP\n${r.messages} رسالة` },
    { name: '🎙 لفل الفويس', value: `المستوى **${v.level}** • ترتيب **#${pos('voice_xp')}**\n${bar(v.current, v.needed)} ${v.current}/${v.needed} XP\n${fmtTime(r.voice_seconds)} في الفويس` },
  ));
});
cmd(new B().setName('top').setDescription('لوحة المتصدرين').addStringOption(o => o.setName('type').setDescription('النوع').setRequired(true)
  .addChoices({ name: 'الشات', value: 'chat_xp' }, { name: 'الفويس', value: 'voice_xp' })), i => {
  const col = i.options.getString('type');
  const rows = db.raw.prepare(`SELECT * FROM users WHERE guild_id=? AND ${col}>0 ORDER BY ${col} DESC LIMIT 10`).all(i.guildId);
  const chat = col === 'chat_xp';
  const lines = rows.map((r, n) => `${medal(n)} <@${r.user_id}> — فل **${levelFromXp(r[col]).level}** • ${chat ? `${r.messages} رسالة` : fmtTime(r.voice_seconds)}`);
  return reply(i, new EmbedBuilder().setColor(chat ? COLORS.main : COLORS.green)
    .setTitle(chat ? '💬 أعلى تفاعل شات' : '🎙 أعلى تفاعل فويس').setDescription(lines.join('\n') || 'ما فيه بيانات بعد.'));
});

/* ───────── إعدادات + تذاكر ───────── */
const show = (v, t) => (v ? (t === 'r' ? `<@&${v}>` : `<#${v}>`) : 'غير محدد');
cmd(new B().setName('setup').setDescription('إعداد البوت')
  .addChannelOption(o => o.setName('ticket_category').setDescription('كاتيجوري التذاكر').addChannelTypes(ChannelType.GuildCategory))
  .addRoleOption(o => o.setName('staff_role').setDescription('رتبة الإدارة (تستلم التذاكر)'))
  .addRoleOption(o => o.setName('senior_role').setDescription('رتبة الإدارة العليا'))
  .addChannelOption(o => o.setName('log_channel').setDescription('روم السجلات').addChannelTypes(ChannelType.GuildText))
  .addChannelOption(o => o.setName('levelup_channel').setDescription('روم إعلانات اللفل').addChannelTypes(ChannelType.GuildText))
  .addChannelOption(o => o.setName('mod_log_channel').setDescription('روم لوق الإشراف').addChannelTypes(ChannelType.GuildText)),
async i => {
  for (const k of ['ticket_category', 'staff_role', 'senior_role', 'log_channel', 'levelup_channel', 'mod_log_channel']) { const v = i.options.get(k)?.value; if (v) db.setSetting(i.guildId, k, v); }
  const s = db.getSettings(i.guildId);
  return i.reply({ ...EPH, embeds: [new EmbedBuilder().setColor(COLORS.green).setTitle('⚙️ الإعدادات الحالية').addFields(
    { name: 'كاتيجوري التذاكر', value: show(s.ticket_category), inline: true },
    { name: 'رتبة الإدارة', value: show(s.staff_role, 'r'), inline: true },
    { name: 'الإدارة العليا', value: show(s.senior_role, 'r'), inline: true },
    { name: 'روم السجلات', value: show(s.log_channel), inline: true },
    { name: 'روم اللفل', value: show(s.levelup_channel), inline: true },
    { name: 'لوق الإشراف', value: show(s.mod_log_channel), inline: true },
  )] });
});
cmd(new B().setName('panel').setDescription('إرسال لوحة التذاكر هنا'), i => T.sendPanel(i));

cmd(new B().setName('ticket').setDescription('إدارة التذكرة الحالية')
  .addSubcommand(s => s.setName('add').setDescription('إضافة عضو للتذكرة').addUserOption(o => user(o)))
  .addSubcommand(s => s.setName('remove').setDescription('إزالة عضو من التذكرة').addUserOption(o => user(o)))
  .addSubcommand(s => s.setName('rename').setDescription('تغيير اسم التذكرة').addStringOption(o => o.setName('name').setDescription('الاسم الجديد').setRequired(true))),
async i => {
  const s = db.getSettings(i.guildId), t = db.getTicketByChannel(i.channelId);
  if (!t || t.status !== 'open') return deny(i, '❌ استخدمه داخل تذكرة مفتوحة.');
  const sub = i.options.getSubcommand();
  if (sub === 'rename') { await i.channel.setName(i.options.getString('name').slice(0, 90)); return i.reply({ content: '✅ تم.', ...EPH }); }
  const u = i.options.getUser('user');
  if (sub === 'add') {
    await i.channel.permissionOverwrites.edit(u.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
    return i.reply({ content: `✅ تمت إضافة <@${u.id}>.`, allowedMentions: NOMENTION });
  }
  if (u.id === t.user_id) return deny(i, '❌ ما تقدر تشيل صاحب التذكرة.');
  await i.channel.permissionOverwrites.delete(u.id);
  return i.reply({ content: `✅ تمت إزالة <@${u.id}>.`, allowedMentions: NOMENTION });
});

/* ───────── الإدارة: نقاط وتوب ───────── */
const medalLine = (n, id, txt) => `${medal(n)} <@${id}> — ${txt}`;
cmd(new B().setName('topstaff').setDescription('أعلى الإداريين (للإدارة العليا)'), async i => {
  const s = db.getSettings(i.guildId);
  await i.deferReply();
  await i.guild.members.fetch().catch(() => {});
  const ids = new Set(db.raw.prepare('SELECT user_id FROM staff WHERE guild_id=?').all(i.guildId).map(r => r.user_id));
  i.guild.roles.cache.get(s.staff_role)?.members.forEach(m => ids.add(m.id));
  const rows = [...ids].map(id => ({ id, st: db.getStaff(i.guildId, id), u: db.getUser(i.guildId, id) }));
  const top = (arr, f, n = 5) => arr.filter(f).slice(0, n);
  const byPoints = top([...rows].sort((a, b) => b.st.points - a.st.points), r => r.st.points > 0)
    .map((r, n) => medalLine(n, r.id, `**${r.st.points}** نقطة`));
  const byClaims = top([...rows].sort((a, b) => b.st.claims - a.st.claims), r => r.st.claims > 0)
    .map((r, n) => medalLine(n, r.id, `**${r.st.claims}** تذكرة (أغلق ${r.st.closed})`));
  const act = r => r.u.messages + r.u.voice_seconds / 60;
  const byAct = top([...rows].sort((a, b) => act(b) - act(a)), r => act(r) > 0)
    .map((r, n) => medalLine(n, r.id, `💬 ${r.u.messages} • 🎙 ${fmtTime(r.u.voice_seconds)}`));
  return i.editReply({ allowedMentions: NOMENTION, embeds: [new EmbedBuilder().setColor(COLORS.gold).setTitle('👑 توب الإدارة').addFields(
    { name: '⭐ الأكثر نقاط', value: byPoints.join('\n') || '—' },
    { name: '✋ الأكثر استلام تكتات', value: byClaims.join('\n') || '—' },
    { name: '🔥 الأكثر تفاعل', value: byAct.join('\n') || '—' },
  )] });
});
cmd(new B().setName('staffstats').setDescription('إحصائيات إداري').addUserOption(o => user(o, 'الإداري', false)), i => {
  const s = db.getSettings(i.guildId), t = i.options.getUser('user') || i.user;
  const st = db.getStaff(i.guildId, t.id), u = db.getUser(i.guildId, t.id);
  const avg = st.rating_count ? `${(st.rating_sum / st.rating_count).toFixed(1)} / 5 (${st.rating_count})` : '—';
  return reply(i, new EmbedBuilder().setColor(COLORS.gold).setAuthor({ name: t.username, iconURL: t.displayAvatarURL() }).addFields(
    { name: '⭐ النقاط', value: String(st.points), inline: true },
    { name: '✋ المستلمة', value: String(st.claims), inline: true },
    { name: '🔒 المغلقة', value: String(st.closed), inline: true },
    { name: '📊 التقييم', value: avg, inline: true },
    { name: '💬 الرسائل', value: String(u.messages), inline: true },
    { name: '🎙 الفويس', value: fmtTime(u.voice_seconds), inline: true },
  ));
});
cmd(new B().setName('points').setDescription('تعديل نقاط إداري (للإدارة العليا)')
  .addSubcommand(s => s.setName('add').setDescription('إضافة نقاط').addUserOption(o => user(o, 'الإداري'))
    .addIntegerOption(o => o.setName('amount').setDescription('العدد').setMinValue(1).setRequired(true)))
  .addSubcommand(s => s.setName('remove').setDescription('خصم نقاط').addUserOption(o => user(o, 'الإداري'))
    .addIntegerOption(o => o.setName('amount').setDescription('العدد').setMinValue(1).setRequired(true))),
i => {
  const u = i.options.getUser('user'), n = i.options.getInteger('amount');
  const st = db.addPoints(i.guildId, u.id, i.options.getSubcommand() === 'add' ? n : -n);
  return i.reply({ content: `✅ رصيد <@${u.id}> الآن **${st.points}** نقطة.`, allowedMentions: NOMENTION });
});

/* ───────── إشراف (مع لوق وصورة مرفقة) ───────── */
const base = (n, d) => new B().setName(n).setDescription(d);
const proofOpt = o => o.setName('proof').setDescription('صورة مرفقة كإثبات');
const reasonOpt = o => o.setName('reason').setDescription('السبب');
const target = i => ({ guild: i.guild, modMember: i.member, target: i.options.getUser('user'), reason: i.options.getString('reason') || 'بدون سبب', proof: i.options.getAttachment('proof') });
const run = fn => async i => { await i.deferReply(); const r = await fn(i); return i.editReply({ content: r.msg, allowedMentions: NOMENTION }); };

cmd(base('warn', 'تحذير عضو').addUserOption(o => user(o)).addStringOption(o => reasonOpt(o).setRequired(true)).addAttachmentOption(proofOpt), run(i => mod.warn(target(i))));
cmd(base('timeout', 'تايم أوت لعضو').addUserOption(o => user(o))
  .addIntegerOption(o => o.setName('minutes').setDescription('المدة بالدقائق').setMinValue(1).setMaxValue(40320).setRequired(true))
  .addStringOption(reasonOpt).addAttachmentOption(proofOpt), run(i => mod.timeout({ ...target(i), minutes: i.options.getInteger('minutes') })));
cmd(base('kick', 'طرد عضو').addUserOption(o => user(o)).addStringOption(reasonOpt).addAttachmentOption(proofOpt), run(i => mod.kick(target(i))));
cmd(base('ban', 'حظر عضو').addUserOption(o => user(o)).addStringOption(reasonOpt).addAttachmentOption(proofOpt), run(i => mod.ban(target(i))));
cmd(base('warnings', 'تحذيرات عضو').addUserOption(o => user(o)), i => {
  const u = i.options.getUser('user');
  const rows = db.raw.prepare('SELECT * FROM warnings WHERE guild_id=? AND user_id=? ORDER BY id DESC LIMIT 10').all(i.guildId, u.id);
  return reply(i, new EmbedBuilder().setColor(COLORS.gold).setTitle(`تحذيرات ${u.username}`)
    .setDescription(rows.map(w => `**#${w.id}** <t:${Math.floor(w.created_at / 1000)}:d> — ${w.reason}`).join('\n') || 'نظيف ✅'));
});
cmd(base('clear', 'مسح رسائل').addIntegerOption(o => o.setName('amount').setDescription('العدد (1-100)').setMinValue(1).setMaxValue(100).setRequired(true)), async i => {
  const d = await i.channel.bulkDelete(i.options.getInteger('amount'), true);
  return i.reply({ content: `🧹 تم مسح ${d.size} رسالة.`, ...EPH });
});

/* ───────── الصلاحيات والاختصارات (تُضبط من الداشبورد) ───────── */
const DEFAULT_REQ = { setup: 'admin', panel: 'admin', topstaff: 'senior', points: 'senior', staffstats: 'staff', ticket: 'staff',
  warn: P.ModerateMembers, warnings: P.ModerateMembers, timeout: P.ModerateMembers, kick: P.KickMembers, ban: P.BanMembers, clear: P.ManageMessages };
const DEFAULT_LABEL = { admin: 'أدمن', senior: 'الإدارة العليا', staff: 'الإدارة', [P.ModerateMembers]: 'Moderate Members', [P.KickMembers]: 'Kick Members', [P.BanMembers]: 'Ban Members', [P.ManageMessages]: 'Manage Messages' };

// الرتبة المحددة للأمر تتفوق على الافتراضي. الأدمن دائماً مسموح.
function canUse(member, name) {
  if (member.permissions.has(P.Administrator)) return true;
  const cfg = db.getCmd(member.guild.id, name);
  if (cfg?.role_id) return member.roles.cache.has(cfg.role_id);
  const req = DEFAULT_REQ[name], s = db.getSettings(member.guild.id);
  if (!req) return true;
  if (req === 'admin') return false;
  if (req === 'senior') return isSenior(member, s);
  if (req === 'staff') return isStaff(member, s);
  return member.permissions.has(req);
}
const parseAliases = str => [...new Set(String(str || '').split(/[,،\s]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
function resolveCommand(g, word) {
  if (H[word]) return word;
  for (const r of db.allCmds(g)) if (parseAliases(r.aliases).includes(word)) return r.command;
  return null;
}
// أوامر السلاش + نسخ بأسماء الاختصارات
function buildCommands(g) {
  const baseJson = defs.map(d => d.toJSON()), used = new Set(baseJson.map(c => c.name)), out = [...baseJson];
  for (const row of db.allCmds(g)) {
    const src = baseJson.find(c => c.name === row.command); if (!src) continue;
    for (const a of parseAliases(row.aliases)) {
      if (used.has(a) || !/^[\p{L}\p{N}_-]{1,32}$/u.test(a)) continue;
      used.add(a); out.push({ ...src, name: a });
    }
  }
  return out;
}
const commandInfo = defs.map(d => ({ name: d.name, desc: d.description, req: DEFAULT_LABEL[DEFAULT_REQ[d.name]] || 'الكل' }));

module.exports = { handlers: H, canUse, resolveCommand, buildCommands, parseAliases, commandInfo };
