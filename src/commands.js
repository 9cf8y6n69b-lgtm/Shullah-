const { SlashCommandBuilder: B, EmbedBuilder, ChannelType, AttachmentBuilder, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const T = require('./tickets');
const mod = require('./mod');
const rewards = require('./rewards');
const { renderRankCard, toDataUri } = require('./rankcard');
const staffcard = require('./staffcard');
const games = require('./games');
const { E, NAMES, ensureEmojis } = require('./emojis');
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
  { name: '👑 الإدارة', value: '`/topstaff` `/staffstats` `/staffcard` `/points`' },
  { name: '🛡 الإشراف', value: '`/warn` `/warnings` `/timeout` `/kick` `/ban` `/jail` `/unjail` `/blacklist` `/clear`' },
  { name: '🧰 إدارة', value: '`/role` `/hide` `/show` `/lock` `/unlock` `/lockdown` `/vkickall` `/vmoveall` `/pull` `/prefix` `/say` `/announce`' },
  { name: '⚙️ الإعدادات', value: '`/setup`' },
  { name: '🎮 ألعاب', value: '`/game rps` `/game xo` `/game trivia` `/game slots` `/game 8ball` `/game dice` `/game coin`' },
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
cmd(new B().setName('rank').setDescription('كرت مستواك في الشات والفويس').addUserOption(o => user(o, 'العضو', false)), async i => {
  await i.deferReply();
  const u = i.options.getUser('user') || i.user, s = db.getSettings(i.guildId);
  const r = db.getUser(i.guildId, u.id);
  const c = levelFromXp(r.chat_xp), v = levelFromXp(r.voice_xp);
  const pos = col => db.raw.prepare(`SELECT COUNT(*)+1 AS n FROM users WHERE guild_id=? AND ${col}>?`).get(i.guildId, r[col]).n;
  const member = await i.guild.members.fetch(u.id).catch(() => null);
  try {
    const png = renderRankCard({
      name: member?.displayName || u.globalName || u.username, username: u.username,
      avatar: await toDataUri(u.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true })),
      bg: s.rank_bg ? await toDataUri(s.rank_bg) : null,
      staff: !!member && isStaff(member, s),
      chat: { ...c, rank: pos('chat_xp') }, voice: { ...v, rank: pos('voice_xp') },
    });
    return i.editReply({ files: [new AttachmentBuilder(png, { name: 'rank.png' })] });
  } catch (e) {
    console.error('rank card:', e.message);
    return i.editReply({ allowedMentions: NOMENTION, embeds: [new EmbedBuilder().setColor(COLORS.main).setAuthor({ name: u.username, iconURL: u.displayAvatarURL() }).addFields(
      { name: '💬 لفل الشات', value: `المستوى **${c.level}** • ترتيب **#${pos('chat_xp')}**\n${bar(c.current, c.needed)} ${c.current}/${c.needed} XP` },
      { name: '🎙 لفل الفويس', value: `المستوى **${v.level}** • ترتيب **#${pos('voice_xp')}**\n${bar(v.current, v.needed)} ${v.current}/${v.needed} XP` })] });
  }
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
  .addChannelOption(o => o.setName('mod_log_channel').setDescription('روم لوق الإشراف').addChannelTypes(ChannelType.GuildText))
  .addChannelOption(o => o.setName('request_channel').setDescription('روم طلبات التذاكر (قبول/رفض)').addChannelTypes(ChannelType.GuildText)),
async i => {
  for (const k of ['ticket_category', 'staff_role', 'senior_role', 'log_channel', 'levelup_channel', 'mod_log_channel', 'request_channel']) { const v = i.options.get(k)?.value; if (v) db.setSetting(i.guildId, k, v); }
  const s = db.getSettings(i.guildId);
  return i.reply({ ...EPH, embeds: [new EmbedBuilder().setColor(COLORS.green).setTitle('⚙️ الإعدادات الحالية').addFields(
    { name: 'كاتيجوري التذاكر', value: show(s.ticket_category), inline: true },
    { name: 'رتبة الإدارة', value: show(s.staff_role, 'r'), inline: true },
    { name: 'الإدارة العليا', value: show(s.senior_role, 'r'), inline: true },
    { name: 'روم السجلات', value: show(s.log_channel), inline: true },
    { name: 'روم اللفل', value: show(s.levelup_channel), inline: true },
    { name: 'لوق الإشراف', value: show(s.mod_log_channel), inline: true },
    { name: 'روم الطلبات', value: show(s.request_channel), inline: true },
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
cmd(new B().setName('staffcard').setDescription('بطاقة إداري (لفل + تقييمات + تفاعل + توب)').addUserOption(o => user(o, 'الإداري', false)), async i => {
  const t = i.options.getUser('user') || i.user, m = await i.guild.members.fetch(t.id).catch(() => null);
  if (!m || !isStaff(m, db.getSettings(i.guildId))) return i.reply({ content: '❌ هذا العضو مو من الإدارة.', ...EPH });
  await i.deferReply();
  return i.editReply({ files: [new AttachmentBuilder(await staffcard.staffCardPng(i.guild, t), { name: 'staff.png' })] });
});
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
    { name: '🏅 لفل الإدارة', value: (() => { const tr = rewards.tier(i.guildId, 'staff', st.points); return tr ? `<@&${tr.role_id}>` : '—'; })(), inline: true },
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
  rewards.syncRoles(i.guild, u.id, 'staff', st.points);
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

/* ───────── أوامر إدارية إضافية ───────── */
const common = i => ({ guild: i.guild, modMember: i.member, reason: i.options.getString('reason') || 'بدون سبب', proof: i.options.getAttachment('proof') });
const chOpt = o => o.setName('channel').setDescription('الروم (الافتراضي الحالي)').addChannelTypes(ChannelType.GuildText);

cmd(base('unban', 'فك حظر عضو').addStringOption(o => o.setName('user_id').setDescription('آيدي العضو').setRequired(true)).addStringOption(reasonOpt).addAttachmentOption(proofOpt),
  run(i => mod.unban({ ...common(i), userId: i.options.getString('user_id').trim() })));
cmd(base('untimeout', 'فك التايم أوت عن عضو').addUserOption(o => user(o)).addStringOption(reasonOpt).addAttachmentOption(proofOpt), run(i => mod.untimeout(target(i))));
cmd(base('clearwarns', 'مسح تحذيرات عضو').addUserOption(o => user(o)), i => {
  const u = i.options.getUser('user');
  const n = db.raw.prepare('DELETE FROM warnings WHERE guild_id=? AND user_id=?').run(i.guildId, u.id).changes;
  return i.reply({ content: `🧹 تم مسح ${n} تحذير عن <@${u.id}>.`, allowedMentions: NOMENTION });
});
cmd(base('lock', 'قفل روم الكتابة').addChannelOption(chOpt), async i => {
  const ch = i.options.getChannel('channel') || i.channel;
  await ch.permissionOverwrites.edit(i.guild.id, { SendMessages: false });
  return i.reply(`🔒 تم قفل ${ch}`);
});
cmd(base('unlock', 'فتح روم الكتابة').addChannelOption(chOpt), async i => {
  const ch = i.options.getChannel('channel') || i.channel;
  await ch.permissionOverwrites.edit(i.guild.id, { SendMessages: null });
  return i.reply(`🔓 تم فتح ${ch}`);
});
cmd(base('slowmode', 'وضع البطيء للروم').addIntegerOption(o => o.setName('seconds').setDescription('الثواني (0 للإلغاء)').setMinValue(0).setMaxValue(21600).setRequired(true)).addChannelOption(chOpt), async i => {
  const ch = i.options.getChannel('channel') || i.channel, n = i.options.getInteger('seconds');
  await ch.setRateLimitPerUser(n);
  return i.reply(n ? `🐢 وضع البطيء في ${ch}: ${n} ثانية` : `⚡ تم إلغاء وضع البطيء في ${ch}`);
});
cmd(base('nick', 'تغيير اسم عضو').addUserOption(o => user(o)).addStringOption(o => o.setName('name').setDescription('الاسم الجديد (فاضي = إعادة)')), async i => {
  const m = await i.guild.members.fetch(i.options.getUser('user').id).catch(() => null);
  if (!m?.manageable) return deny(i, '❌ ما أقدر أغيّر اسمه.');
  await m.setNickname(i.options.getString('name') || null);
  return i.reply({ content: `✅ تم تغيير اسم <@${m.id}>.`, allowedMentions: NOMENTION });
});
cmd(base('role', 'إعطاء أو سحب رتبة')
  .addSubcommand(s => s.setName('add').setDescription('إعطاء رتبة').addUserOption(o => user(o)).addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true)))
  .addSubcommand(s => s.setName('remove').setDescription('سحب رتبة').addUserOption(o => user(o)).addRoleOption(o => o.setName('role').setDescription('الرتبة').setRequired(true))),
async i => {
  const m = await i.guild.members.fetch(i.options.getUser('user').id).catch(() => null), role = i.options.getRole('role');
  if (!m) return deny(i, '❌ العضو مو في السيرفر.');
  if (role.managed || !role.editable) return deny(i, '❌ ما أقدر أتحكم بهذي الرتبة (رتبتي أقل أو رتبة بوت).');
  if (i.guild.ownerId !== i.user.id && role.position >= i.member.roles.highest.position) return deny(i, '❌ الرتبة أعلى منك أو تساوي رتبتك.');
  const add = i.options.getSubcommand() === 'add';
  await (add ? m.roles.add(role) : m.roles.remove(role));
  return i.reply({ content: `✅ ${add ? 'تم إعطاء' : 'تم سحب'} ${role} ${add ? 'لـ' : 'من'} <@${m.id}>.`, allowedMentions: NOMENTION });
});
cmd(base('say', 'البوت يرسل رسالة').addStringOption(o => o.setName('text').setDescription('النص').setRequired(true)).addChannelOption(chOpt), async i => {
  const ch = i.options.getChannel('channel') || i.channel;
  await ch.send({ content: i.options.getString('text').replace(/\\n/g, '\n'), allowedMentions: NOMENTION });
  return i.reply({ content: '✅ تم.', ...EPH });
});
cmd(base('announce', 'إرسال إعلان (إيمبد)').addStringOption(o => o.setName('title').setDescription('العنوان').setRequired(true))
  .addStringOption(o => o.setName('text').setDescription('النص (استخدم \\n لسطر جديد)').setRequired(true)).addChannelOption(chOpt)
  .addAttachmentOption(o => o.setName('image').setDescription('صورة (اختياري)')), async i => {
  await i.deferReply(EPH);
  const ch = i.options.getChannel('channel') || i.channel, att = i.options.getAttachment('image'), files = [];
  const e = new EmbedBuilder().setColor(COLORS.main).setTitle(i.options.getString('title')).setDescription(i.options.getString('text').replace(/\\n/g, '\n')).setTimestamp();
  if (att) {
    try { files.push(new AttachmentBuilder(Buffer.from(await (await fetch(att.url)).arrayBuffer()), { name: att.name })); e.setImage(`attachment://${att.name}`); }
    catch { e.setImage(att.url); }
  }
  await ch.send({ embeds: [e], files });
  return i.editReply('✅ تم إرسال الإعلان.');
});
cmd(base('vkick', 'فصل عضو من الفويس').addUserOption(o => user(o)), async i => {
  const m = await i.guild.members.fetch(i.options.getUser('user').id).catch(() => null);
  if (!m?.voice.channel) return deny(i, '❌ العضو مو في روم صوتي.');
  await m.voice.disconnect();
  return i.reply({ content: `🔇 تم فصل <@${m.id}> من الفويس.`, allowedMentions: NOMENTION });
});
/* ───────── سجن / بلاك ليست / تحكم بالرومات والفويس ───────── */
cmd(base('jail', 'سجن عضو (تُسحب رتبه وترجع بعد الإفراج)').addUserOption(o => user(o))
  .addIntegerOption(o => o.setName('minutes').setDescription('المدة بالدقائق (فاضي = مفتوح)').setMinValue(1).setMaxValue(525600))
  .addStringOption(reasonOpt).addAttachmentOption(proofOpt), run(i => mod.jail({ ...target(i), minutes: i.options.getInteger('minutes') })));
cmd(base('unjail', 'إخراج عضو من السجن وإرجاع رتبه').addUserOption(o => user(o)).addStringOption(reasonOpt).addAttachmentOption(proofOpt), run(i => mod.unjail(target(i))));
cmd(base('blacklist', 'البلاك ليست (ما يقدر يفتح تذاكر + إجراء عند الدخول)')
  .addSubcommand(s => s.setName('add').setDescription('إضافة عضو').addUserOption(o => user(o)).addStringOption(reasonOpt).addAttachmentOption(proofOpt))
  .addSubcommand(s => s.setName('remove').setDescription('إزالة عضو').addUserOption(o => user(o)).addStringOption(reasonOpt))
  .addSubcommand(s => s.setName('list').setDescription('عرض القائمة')), async i => {
  const sub = i.options.getSubcommand();
  if (sub === 'list') {
    const rows = db.raw.prepare('SELECT * FROM blacklist WHERE guild_id=? ORDER BY created_at DESC LIMIT 25').all(i.guildId);
    return i.reply({ embeds: [new EmbedBuilder().setColor(COLORS.red).setTitle('⬛ البلاك ليست').setDescription(rows.map(r => `<@${r.user_id}> (\`${r.user_id}\`) — ${r.reason || '—'}`).join('\n') || 'فاضية ✅')], allowedMentions: NOMENTION });
  }
  await i.deferReply();
  const r = await (sub === 'add' ? mod.blacklistAdd : mod.blacklistRemove)(target(i));
  return i.editReply({ content: r.msg, allowedMentions: NOMENTION });
});
cmd(base('hide', 'منع عضو من مشاهدة روم').addUserOption(o => user(o)).addChannelOption(o => o.setName('channel').setDescription('الروم (الافتراضي الحالي)')), async i => {
  const ch = i.options.getChannel('channel') || i.channel, m = await i.guild.members.fetch(i.options.getUser('user').id).catch(() => null);
  if (!m || !ch.permissionOverwrites) return deny(i, '❌ العضو أو الروم غير صحيح.');
  if (i.guild.ownerId !== i.user.id && m.roles.highest.position >= i.member.roles.highest.position) return deny(i, '❌ رتبته أعلى منك أو تساوي رتبتك.');
  await ch.permissionOverwrites.edit(m.id, { ViewChannel: false });
  m.voice?.channelId === ch.id && m.voice.disconnect().catch(() => {});
  return i.reply({ content: `🙈 تم منع <@${m.id}> من مشاهدة ${ch}`, allowedMentions: NOMENTION });
});
cmd(base('show', 'فك منع مشاهدة الروم عن عضو').addUserOption(o => user(o)).addChannelOption(o => o.setName('channel').setDescription('الروم (الافتراضي الحالي)')), async i => {
  const ch = i.options.getChannel('channel') || i.channel, id = i.options.getUser('user').id;
  if (!ch.permissionOverwrites?.cache.has(id)) return deny(i, '❌ ما عليه أي منع في هذا الروم.');
  await ch.permissionOverwrites.edit(id, { ViewChannel: null });
  const ow = ch.permissionOverwrites.cache.get(id); if (ow && !ow.allow.bitfield && !ow.deny.bitfield) await ow.delete().catch(() => {});
  return i.reply({ content: `👁 تم فك المنع عن <@${id}> في ${ch}`, allowedMentions: NOMENTION });
});
cmd(base('vkickall', 'فصل كل اللي في روم صوتي').addChannelOption(o => o.setName('channel').setDescription('الروم الصوتي (الافتراضي رومك)').addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)), async i => {
  const ch = i.options.getChannel('channel') || i.member.voice.channel;
  if (!ch?.members) return deny(i, '❌ حدد روم صوتي أو ادخل واحد.');
  const list = [...ch.members.values()].filter(m => m.id !== i.user.id);
  await Promise.all(list.map(m => m.voice.disconnect().catch(() => {})));
  return i.reply(`🔇 تم فصل ${list.length} عضو من ${ch}`);
});
cmd(base('vmoveall', 'نقل كل اللي في روم صوتي لروم ثاني')
  .addChannelOption(o => o.setName('from').setDescription('من').setRequired(true).addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice))
  .addChannelOption(o => o.setName('to').setDescription('إلى').setRequired(true).addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)), async i => {
  const from = i.options.getChannel('from'), to = i.options.getChannel('to');
  const list = [...from.members.values()];
  await Promise.all(list.map(m => m.voice.setChannel(to).catch(() => {})));
  return i.reply(`🔀 تم نقل ${list.length} عضو من ${from} إلى ${to}`);
});
cmd(base('pull', 'سحب عضو لروم الفويس حقك').addUserOption(o => user(o)), async i => {
  const my = i.member.voice.channel, m = await i.guild.members.fetch(i.options.getUser('user').id).catch(() => null);
  if (!my) return deny(i, '❌ لازم تكون داخل روم صوتي.');
  if (!m?.voice.channel) return deny(i, '❌ العضو مو في روم صوتي.');
  await m.voice.setChannel(my);
  return i.reply({ content: `🧲 تم سحب <@${m.id}> إلى ${my}`, allowedMentions: NOMENTION });
});
cmd(base('lockdown', 'قفل أو فتح كل الرومات النصية (للطوارئ)').addStringOption(o => o.setName('mode').setDescription('الوضع').setRequired(true)
  .addChoices({ name: 'قفل الكل', value: 'on' }, { name: 'فتح الكل', value: 'off' })), async i => {
  await i.deferReply();
  const on = i.options.getString('mode') === 'on'; let n = 0;
  for (const ch of i.guild.channels.cache.filter(c => c.type === ChannelType.GuildText).values()) {
    try { await ch.permissionOverwrites.edit(i.guild.id, { SendMessages: on ? false : null }); n++; } catch {}
  }
  return i.editReply(on ? `🔒 تم قفل ${n} روم. (/lockdown فتح الكل للإلغاء)` : `🔓 تم فتح ${n} روم.`);
});
cmd(base('prefix', 'تغيير بادئة أوامر البريفكس (مثال: !)').addStringOption(o => o.setName('value').setDescription('البادئة الجديدة (1-3 رموز)').setMinLength(1).setMaxLength(3).setRequired(true)), i => {
  const v = i.options.getString('value').trim();
  if (!v || /\s/.test(v)) return deny(i, '❌ البادئة لازم تكون بدون مسافات.');
  db.setSetting(i.guildId, 'prefix', v);
  return i.reply(`✅ البادئة الجديدة: \`${v}\` (مثال: \`${v}ban @عضو\`)`);
});
/* ───────── ألعاب ───────── */
cmd(new B().setName('game').setDescription('ألعاب وتسلية')
  .addSubcommand(s => s.setName('rps').setDescription('حجرة ورقة مقص ضد البوت'))
  .addSubcommand(s => s.setName('xo').setDescription('إكس أو ضد عضو').addUserOption(o => o.setName('opponent').setDescription('الخصم').setRequired(true)))
  .addSubcommand(s => s.setName('trivia').setDescription('سؤال، أول من يجاوب صح يفوز'))
  .addSubcommand(s => s.setName('slots').setDescription('ماكينة الحظ'))
  .addSubcommand(s => s.setName('8ball').setDescription('كرة الحظ').addStringOption(o => o.setName('question').setDescription('سؤالك').setRequired(true).setMaxLength(200)))
  .addSubcommand(s => s.setName('dice').setDescription('نرد').addIntegerOption(o => o.setName('sides').setDescription('عدد الأوجه (6)').setMinValue(2).setMaxValue(1000)))
  .addSubcommand(s => s.setName('coin').setDescription('وجه أو كتابة')), i => games.run(i));
cmd(base('emojis', 'رفع وعرض إيموجيات البوت المخصصة'), async i => {
  await i.deferReply(EPH);
  const r = await ensureEmojis(i.client);
  return i.editReply(`${r.error ? `⚠️ ${r.error}\n` : ''}جاهزة ${r.ok}/${r.total}\n${NAMES.map(n => `${E(n)} \`${n}\``).join('  ')}`.slice(0, 2000));
});

/* ───────── الصلاحيات والاختصارات (تُضبط من الداشبورد) ───────── */
const DEFAULT_REQ = { setup: 'admin', panel: 'admin', topstaff: 'senior', points: 'senior', staffstats: 'staff', staffcard: 'staff', ticket: 'staff',
  warn: P.ModerateMembers, warnings: P.ModerateMembers, timeout: P.ModerateMembers, kick: P.KickMembers, ban: P.BanMembers, clear: P.ManageMessages,
  unban: P.BanMembers, untimeout: P.ModerateMembers, clearwarns: P.ModerateMembers, lock: P.ManageChannels, unlock: P.ManageChannels, slowmode: P.ManageChannels,
  nick: P.ManageNicknames, role: P.ManageRoles, say: P.ManageMessages, announce: P.ManageMessages, vkick: P.MoveMembers, emojis: 'admin',
  jail: P.ModerateMembers, unjail: P.ModerateMembers, blacklist: P.BanMembers, hide: P.ManageChannels, show: P.ManageChannels,
  vkickall: P.MoveMembers, vmoveall: P.MoveMembers, pull: P.MoveMembers, lockdown: 'admin', prefix: 'admin' };
const DEFAULT_LABEL = { admin: 'أدمن', senior: 'الإدارة العليا', staff: 'الإدارة', [P.ModerateMembers]: 'Moderate Members', [P.KickMembers]: 'Kick Members', [P.BanMembers]: 'Ban Members', [P.ManageMessages]: 'Manage Messages', [P.ManageChannels]: 'Manage Channels', [P.ManageNicknames]: 'Manage Nicknames', [P.ManageRoles]: 'Manage Roles', [P.MoveMembers]: 'Move Members' };

// الرتبة المحددة للأمر تتفوق على الافتراضي. الأدمن دائماً مسموح.
function canUse(member, name) {
  if (member.permissions.has(P.Administrator)) return true;
  // صلاحيات الرتب (أمر !صلاحية) تضاف فوق الافتراضي
  if (db.getRolePerms(member.guild.id).some(r => r.command === name && member.roles.cache.has(r.role_id))) return true;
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
const BUILTIN = { 'تحذير': 'warn', 'باند': 'ban', 'حظر': 'ban', 'طرد': 'kick', 'تايم': 'timeout', 'مسح': 'clear' };
function resolveCommand(g, word) {
  if (H[word]) return word;
  for (const r of db.allCmds(g)) if (parseAliases(r.aliases).includes(word)) return r.command;
  return BUILTIN[word] || null;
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
