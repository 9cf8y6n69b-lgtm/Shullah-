// لوقات السيرفر: كل نوع له روم (يتحدد من الداشبورد). إذا ما حددت روم النوع، ما ينسجل.
const { Events, EmbedBuilder, AuditLogEvent, ChannelType } = require('discord.js');
const db = require('./db');
const { COLORS, NOMENTION, addNames } = require('./utils');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const clip = (s, n = 1000) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const ts = ms => `<t:${Math.floor(ms / 1000)}:R>`;

async function send(guild, key, embed, files = []) {
  const id = db.getSettings(guild.id)[key];
  const ch = id && guild.channels.cache.get(id);
  if (!ch?.isTextBased()) return null;
  await addNames(guild.client, embed);
  return ch.send({ embeds: [embed], files, allowedMentions: NOMENTION }).catch(() => null);
}
// لوق التذاكر: روم مخصص، وإذا ما حددته يرجع لـ «روم لوق التذاكر» القديم
function tlog(guild, embed, files = []) {
  const s = db.getSettings(guild.id), key = s.ticket_log_channel ? 'ticket_log_channel' : 'log_channel';
  return send(guild, key, embed, files);
}

// مين نفّذ العملية؟ (يحتاج صلاحية View Audit Log، وإذا ما توفرت يرجع null)
async function who(guild, type, targetId) {
  try {
    await sleep(1200);
    const logs = await guild.fetchAuditLogs({ type, limit: 6 });
    return logs.entries.find(e => e.target?.id === targetId && Date.now() - e.createdTimestamp < 10000) || null;
  } catch { return null; }
}
const by = e => (e?.executor ? `<@${e.executor.id}> (\`${e.executor.id}\`)` : '—');
const mention = (id) => `<@${id}> (\`${id}\`)`;

function register(client) {
  const bot = () => client.user.id;
  const E = (c, title) => new EmbedBuilder().setColor(c).setTitle(title).setTimestamp();

  /* ───── الأعضاء ───── */
  client.on(Events.GuildMemberAdd, m => {
    const age = Date.now() - m.user.createdTimestamp;
    send(m.guild, 'log_members', E(COLORS.green, '📥 انضم عضو').setThumbnail(m.displayAvatarURL()).addFields(
      { name: 'العضو', value: mention(m.id), inline: true },
      { name: 'الحساب', value: `أُنشئ ${ts(m.user.createdTimestamp)}${age < 7 * 864e5 ? '\n⚠️ حساب جديد (أقل من 7 أيام)' : ''}`, inline: true },
      { name: 'عدد الأعضاء', value: String(m.guild.memberCount), inline: true }));
  });
  client.on(Events.GuildMemberRemove, async m => {
    const e = E(COLORS.red, '📤 غادر عضو').setThumbnail(m.displayAvatarURL?.() || null).addFields(
      { name: 'العضو', value: mention(m.id), inline: true },
      { name: 'انضم', value: m.joinedTimestamp ? ts(m.joinedTimestamp) : '—', inline: true },
      { name: 'الرتب', value: clip([...(m.roles?.cache?.values() || [])].filter(r => r.id !== m.guild.id).map(r => `<@&${r.id}>`).join(' ') || '—', 900) });
    const k = await who(m.guild, AuditLogEvent.MemberKick, m.id);
    if (k) { e.setTitle('👢 تم طرد عضو').addFields({ name: 'بواسطة', value: by(k), inline: true }, { name: 'السبب', value: k.reason || '—', inline: true }); }
    send(m.guild, 'log_members', e);
  });
  client.on(Events.GuildMemberUpdate, async (o, n) => {
    if (n.user.bot) return;
    if (!o.partial) {
      const add = n.roles.cache.filter(r => !o.roles.cache.has(r.id)), rem = o.roles.cache.filter(r => !n.roles.cache.has(r.id));
      if (add.size || rem.size) {
        const a = await who(n.guild, AuditLogEvent.MemberRoleUpdate, n.id);
        const e = E(COLORS.main, '🎭 تغيير رتب عضو').setThumbnail(n.displayAvatarURL()).addFields({ name: 'العضو', value: mention(n.id), inline: true }, { name: 'بواسطة', value: by(a), inline: true });
        if (add.size) e.addFields({ name: '➕ أُضيفت', value: add.map(r => `<@&${r.id}>`).join(' ') });
        if (rem.size) e.addFields({ name: '➖ أُزيلت', value: rem.map(r => `<@&${r.id}>`).join(' ') });
        send(n.guild, 'log_roles', e);
      }
      if (o.nickname !== n.nickname) {
        send(n.guild, 'log_roles', E(COLORS.main, '✏️ تغيير اسم عضو').setThumbnail(n.displayAvatarURL()).addFields(
          { name: 'العضو', value: mention(n.id) }, { name: 'قبل', value: o.nickname || '—', inline: true }, { name: 'بعد', value: n.nickname || '—', inline: true }));
      }
    }
  });
  const banLog = async (ban, add) => {
    const a = await who(ban.guild, add ? AuditLogEvent.MemberBanAdd : AuditLogEvent.MemberBanRemove, ban.user.id);
    if (a?.executor?.id === bot()) return; // أوامر البوت تنسجل في لوق الإشراف لحالها
    send(ban.guild, 'mod_log_channel', E(add ? COLORS.red : COLORS.green, add ? '🔨 تم حظر عضو (يدوياً)' : '✅ تم فك حظر عضو (يدوياً)').setThumbnail(ban.user.displayAvatarURL()).addFields(
      { name: '👤 العضو', value: `<@${ban.user.id}>\nالايدي: \`${ban.user.id}\`` }, { name: '🛡 الإداري', value: by(a) }, { name: '📝 السبب', value: ban.reason || a?.reason || '—' }));
  };
  client.on(Events.GuildBanAdd, b => banLog(b, true));
  client.on(Events.GuildBanRemove, b => banLog(b, false));

  /* ───── الرسائل ───── */
  client.on(Events.MessageDelete, m => {
    if (!m.guild || m.author?.bot) return;
    const e = E(COLORS.red, '🗑 حذف رسالة').addFields(
      { name: 'الكاتب', value: m.author ? mention(m.author.id) : 'غير معروف (الرسالة قديمة)', inline: true }, { name: 'الروم', value: `<#${m.channelId}>`, inline: true },
      { name: 'المحتوى', value: m.content ? clip(m.content) : '—' });
    if (m.attachments?.size) e.addFields({ name: '📎 مرفقات', value: clip([...m.attachments.values()].map(a => a.url).join('\n')) });
    e.setFooter({ text: `ID: ${m.id}` });
    send(m.guild, 'log_messages', e);
  });
  client.on(Events.MessageUpdate, (o, n) => {
    if (!n.guild || n.author?.bot || o.content === n.content || n.content == null) return;
    send(n.guild, 'log_messages', E(COLORS.gold, '✏️ تعديل رسالة').addFields(
      { name: 'الكاتب', value: n.author ? mention(n.author.id) : '—', inline: true }, { name: 'الروم', value: `<#${n.channelId}> • [الرسالة](${n.url})`, inline: true },
      { name: 'قبل', value: o.content ? clip(o.content, 900) : '(غير محفوظة)' }, { name: 'بعد', value: clip(n.content, 900) || '—' }));
  });
  client.on(Events.MessageBulkDelete, (msgs, ch) => {
    send(ch.guild, 'log_messages', E(COLORS.red, '🧹 حذف جماعي للرسائل').addFields({ name: 'العدد', value: String(msgs.size), inline: true }, { name: 'الروم', value: `<#${ch.id}>`, inline: true }));
  });

  /* ───── الفويس ───── */
  client.on(Events.VoiceStateUpdate, (o, n) => {
    const m = n.member || o.member; if (!m || m.user.bot) return;
    const g = n.guild || o.guild, u = { name: 'العضو', value: mention(m.id), inline: true };
    if (o.channelId !== n.channelId) {
      if (!o.channelId) send(g, 'log_voice', E(COLORS.green, '🎙 دخول فويس').setThumbnail(m.displayAvatarURL()).addFields(u, { name: 'الروم', value: `<#${n.channelId}>`, inline: true }));
      else if (!n.channelId) send(g, 'log_voice', E(COLORS.red, '🔇 خروج من الفويس').setThumbnail(m.displayAvatarURL()).addFields(u, { name: 'الروم', value: `<#${o.channelId}>`, inline: true }));
      else send(g, 'log_voice', E(COLORS.gold, '🔁 انتقال بين رومات الفويس').setThumbnail(m.displayAvatarURL()).addFields(u, { name: 'من', value: `<#${o.channelId}>`, inline: true }, { name: 'إلى', value: `<#${n.channelId}>`, inline: true }));
    } else if (n.channelId && (o.serverMute !== n.serverMute || o.serverDeaf !== n.serverDeaf)) {
      send(g, 'log_voice', E(COLORS.gold, '🛑 إجراء إداري بالفويس').addFields(u, { name: 'الروم', value: `<#${n.channelId}>`, inline: true },
        { name: 'الحالة', value: `ميوت من الإدارة: ${n.serverMute ? 'نعم' : 'لا'} • ديفن من الإدارة: ${n.serverDeaf ? 'نعم' : 'لا'}` }));
    }
  });

  /* ───── السيرفر: رومات ورتب ───── */
  const TYPE = { [ChannelType.GuildText]: 'نصي', [ChannelType.GuildVoice]: 'صوتي', [ChannelType.GuildCategory]: 'كاتيجوري', [ChannelType.GuildAnnouncement]: 'إعلانات', [ChannelType.GuildForum]: 'منتدى' };
  client.on(Events.ChannelCreate, async c => {
    if (!c.guild) return; const a = await who(c.guild, AuditLogEvent.ChannelCreate, c.id);
    send(c.guild, 'log_server', E(COLORS.green, '➕ إنشاء روم').addFields({ name: 'الروم', value: `<#${c.id}> (${c.name})`, inline: true }, { name: 'النوع', value: TYPE[c.type] || String(c.type), inline: true }, { name: 'بواسطة', value: by(a), inline: true }));
  });
  client.on(Events.ChannelDelete, async c => {
    if (!c.guild) return; const a = await who(c.guild, AuditLogEvent.ChannelDelete, c.id);
    send(c.guild, 'log_server', E(COLORS.red, '➖ حذف روم').addFields({ name: 'الاسم', value: c.name, inline: true }, { name: 'النوع', value: TYPE[c.type] || String(c.type), inline: true }, { name: 'بواسطة', value: by(a), inline: true }));
  });
  client.on(Events.ChannelUpdate, async (o, n) => {
    if (!n.guild) return; const ch = [];
    if (o.name !== n.name) ch.push({ name: 'الاسم', value: `${o.name} ← ${n.name}` });
    if (o.topic !== n.topic) ch.push({ name: 'الوصف', value: `${clip(o.topic || '—', 400)} ← ${clip(n.topic || '—', 400)}` });
    if (o.rateLimitPerUser !== n.rateLimitPerUser) ch.push({ name: 'الوضع البطيء', value: `${o.rateLimitPerUser}ث ← ${n.rateLimitPerUser}ث` });
    if (!ch.length) return; const a = await who(n.guild, AuditLogEvent.ChannelUpdate, n.id);
    send(n.guild, 'log_server', E(COLORS.gold, '🛠 تعديل روم').addFields({ name: 'الروم', value: `<#${n.id}>`, inline: true }, { name: 'بواسطة', value: by(a), inline: true }, ...ch));
  });
  client.on(Events.GuildRoleCreate, async r => {
    const a = await who(r.guild, AuditLogEvent.RoleCreate, r.id);
    send(r.guild, 'log_server', E(COLORS.green, '➕ إنشاء رتبة').addFields({ name: 'الرتبة', value: `<@&${r.id}> (${r.name})`, inline: true }, { name: 'بواسطة', value: by(a), inline: true }));
  });
  client.on(Events.GuildRoleDelete, async r => {
    const a = await who(r.guild, AuditLogEvent.RoleDelete, r.id);
    send(r.guild, 'log_server', E(COLORS.red, '➖ حذف رتبة').addFields({ name: 'الاسم', value: r.name, inline: true }, { name: 'بواسطة', value: by(a), inline: true }));
  });
  client.on(Events.GuildRoleUpdate, async (o, n) => {
    const ch = [];
    if (o.name !== n.name) ch.push({ name: 'الاسم', value: `${o.name} ← ${n.name}` });
    if (o.hexColor !== n.hexColor) ch.push({ name: 'اللون', value: `${o.hexColor} ← ${n.hexColor}` });
    if (!o.permissions.equals(n.permissions)) ch.push({ name: 'الصلاحيات', value: 'تم تغيير صلاحيات الرتبة' });
    if (!ch.length) return; const a = await who(n.guild, AuditLogEvent.RoleUpdate, n.id);
    send(n.guild, 'log_server', E(COLORS.gold, '🛠 تعديل رتبة').addFields({ name: 'الرتبة', value: `<@&${n.id}>`, inline: true }, { name: 'بواسطة', value: by(a), inline: true }, ...ch));
  });
}

module.exports = { register, send, tlog };
