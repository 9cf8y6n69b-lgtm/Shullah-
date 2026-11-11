const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, AttachmentBuilder, PermissionFlagsBits: P,
} = require('discord.js');
const db = require('./db');
const { EPH, COLORS, NOMENTION, isStaff, pad } = require('./utils');

const menu = g => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder().setCustomId('ticket_open').setPlaceholder('اختر نوع التذكرة')
    .addOptions(db.getCats(g).slice(0, 25).map(c => ({ label: c.label.slice(0, 100), value: String(c.id), emoji: c.emoji || undefined })))
);
const buttons = claimed => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('claim_ticket').setStyle(claimed ? ButtonStyle.Secondary : ButtonStyle.Success)
    .setLabel(claimed ? 'تم الاستلام' : 'استلام التذكرة').setEmoji(claimed ? '✅' : '✋').setDisabled(claimed),
  new ButtonBuilder().setCustomId('close_ticket').setStyle(ButtonStyle.Danger).setLabel('إغلاق التذكرة').setEmoji('🔒')
);
const ticketEmbed = t => new EmbedBuilder()
  .setColor(t.claimed_by ? COLORS.green : COLORS.gold)
  .setTitle(`🎫 تذكرة #${pad(t.id)} — ${t.category}`)
  .setDescription('اكتب مشكلتك بالتفصيل وانتظر رد الإدارة.')
  .addFields(
    { name: 'صاحب التذكرة', value: `<@${t.user_id}>`, inline: true },
    { name: 'الحالة', value: t.claimed_by ? `✅ استلمها <@${t.claimed_by}>` : '🟡 بانتظار الاستلام', inline: true })
  .setTimestamp(t.created_at);

/* ───── اللوحة ───── */
async function sendPanelTo(guild, channel) {
  const s = db.getSettings(guild.id);
  const e = new EmbedBuilder().setColor(COLORS.main).setTitle(s.panel_title || '🎫 مركز الدعم')
    .setDescription(s.panel_desc || 'اختر القسم المناسب من القائمة وبنفتح لك تذكرة خاصة.\nفريق الإدارة بيستلم تذكرتك بأقرب وقت.')
    .setFooter({ text: guild.name });
  return channel.send({ embeds: [e], components: [menu(guild.id)] });
}
async function sendPanel(i) {
  await sendPanelTo(i.guild, i.channel);
  await i.reply({ content: '✅ تم إرسال لوحة التذاكر.', ...EPH });
}

/* ───── فتح ───── */
async function openTicket(i) {
  const s = db.getSettings(i.guildId);
  if (!s.staff_role) return i.reply({ content: '⚠️ النظام غير مفعّل. اطلب من الإدارة ضبط رتبة الإدارة من الداشبورد.', ...EPH });
  i.message.edit({ components: [menu(i.guildId)] }).catch(() => {});

  const open = db.raw.prepare("SELECT * FROM tickets WHERE guild_id=? AND user_id=? AND status='open'").get(i.guildId, i.user.id);
  if (open && i.guild.channels.cache.has(open.channel_id))
    return i.reply({ content: `❌ عندك تذكرة مفتوحة: <#${open.channel_id}>`, ...EPH });
  if (open) db.raw.prepare("UPDATE tickets SET status='closed' WHERE id=?").run(open.id);

  const cat = db.raw.prepare('SELECT * FROM ticket_cats WHERE id=? AND guild_id=?').get(i.values[0], i.guildId);
  if (!cat) return i.reply({ content: '❌ هذا القسم انحذف.', ...EPH });
  await i.deferReply(EPH);
  const id = db.raw.prepare('INSERT INTO tickets(guild_id,user_id,category,created_at) VALUES(?,?,?,?)')
    .run(i.guildId, i.user.id, `${cat.emoji || ''} ${cat.label}`.trim(), Date.now()).lastInsertRowid;

  const allow = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles];
  const overwrites = [
    { id: i.guildId, deny: [P.ViewChannel] }, { id: i.user.id, allow }, { id: s.staff_role, allow },
    { id: i.client.user.id, allow: [...allow, P.ManageChannels] },
  ];
  if (s.senior_role) overwrites.push({ id: s.senior_role, allow });
  const parent = s.ticket_category && i.guild.channels.cache.has(s.ticket_category) ? s.ticket_category : null;
  const ch = await i.guild.channels.create({
    name: `ticket-${pad(id)}`, type: ChannelType.GuildText, parent, topic: `ticket:${id} | owner:${i.user.id}`, permissionOverwrites: overwrites,
  });
  const t = db.getTicket(id);
  const m = await ch.send({ content: `<@&${s.staff_role}> <@${i.user.id}>`, embeds: [ticketEmbed(t)], components: [buttons(false)] });
  db.raw.prepare('UPDATE tickets SET channel_id=?, msg_id=? WHERE id=?').run(ch.id, m.id, id);
  await i.editReply({ content: `✅ تم فتح تذكرتك: ${ch}` });
}

/* ───── استلام (يُستخدم من الزر ومن الداشبورد) ───── */
async function claimCore(client, ticketId, userId) {
  const t = db.getTicket(ticketId);
  if (!t || t.status !== 'open') return { ok: false, msg: '❌ التذكرة مو مفتوحة.' };
  if (t.user_id === userId) return { ok: false, msg: '❌ ما تقدر تستلم تذكرتك أنت.' };
  if (t.claimed_by) return { ok: false, msg: `❌ التذكرة مستلمة من <@${t.claimed_by}>.` };
  const res = db.raw.prepare('UPDATE tickets SET claimed_by=? WHERE id=? AND claimed_by IS NULL').run(userId, t.id);
  if (!res.changes) return { ok: false, msg: '❌ سبقك أحد على الاستلام.' };

  const st = db.addClaim(t.guild_id, userId); // +1 نقطة
  const t2 = db.getTicket(t.id);
  const guild = client.guilds.cache.get(t.guild_id);
  const ch = guild?.channels.cache.get(t.channel_id);
  if (ch) {
    ch.messages.fetch(t.msg_id).then(m => m.edit({ embeds: [ticketEmbed(t2)], components: [buttons(true)] })).catch(() => {});
    ch.send({ content: `✋ <@${userId}> استلم التذكرة.`, allowedMentions: NOMENTION }).catch(() => {});
  }
  const u = await client.users.fetch(userId).catch(() => null);
  u?.send({ embeds: [new EmbedBuilder().setColor(COLORS.gold).setTitle('⭐ حصلت على نقطة!')
    .setDescription(`استلمت التذكرة **#${pad(t.id)}** في **${guild?.name}**.\nرصيدك الحالي: **${st.points}** نقطة • تذاكر مستلمة: **${st.claims}**`).setTimestamp()] }).catch(() => {});
  return { ok: true, msg: `✅ تم استلام التذكرة #${pad(t.id)} (+1 نقطة).` };
}
async function claim(i) {
  const s = db.getSettings(i.guildId);
  if (!isStaff(i.member, s)) return i.reply({ content: '❌ الاستلام للإدارة فقط.', ...EPH });
  const t = db.getTicketByChannel(i.channelId);
  if (!t) return i.reply({ content: '❌ هذي مو تذكرة.', ...EPH });
  await i.deferUpdate();
  const r = await claimCore(i.client, t.id, i.user.id);
  if (!r.ok) i.followUp({ content: r.msg, ...EPH, allowedMentions: NOMENTION });
}

/* ───── إغلاق (يُستخدم من المودال ومن الداشبورد) ───── */
async function buildTranscript(channel) {
  const all = []; let before;
  while (all.length < 2000) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    if (!batch.size) break;
    all.push(...batch.values()); before = batch.last().id;
  }
  return all.reverse().map(m =>
    `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content || ''}${m.attachments.size ? ' ' + m.attachments.map(a => a.url).join(' ') : ''}`
  ).join('\n') || '(لا توجد رسائل)';
}
async function closeCore(client, ticketId, closer, reason, countStaff) {
  const t = db.getTicket(ticketId);
  if (!t || t.status !== 'open') return { ok: false, msg: '❌ التذكرة مو مفتوحة.' };
  const guild = client.guilds.cache.get(t.guild_id);
  const s = db.getSettings(t.guild_id);
  const ch = guild?.channels.cache.get(t.channel_id);
  reason = reason || 'بدون سبب';
  db.raw.prepare("UPDATE tickets SET status='closed', closed_at=?, close_reason=? WHERE id=?").run(Date.now(), reason, t.id);
  if (countStaff) db.addClosed(t.guild_id, closer.id);

  const text = ch ? await buildTranscript(ch).catch(() => '(تعذر جلب الرسائل)') : '(القناة محذوفة)';
  const name = `ticket-${pad(t.id)}.txt`, file = () => new AttachmentBuilder(Buffer.from(text, 'utf8'), { name });
  const info = new EmbedBuilder().setColor(COLORS.red).setTitle(`🔒 تذكرة #${pad(t.id)} أُغلقت`).addFields(
    { name: 'صاحبها', value: `<@${t.user_id}>`, inline: true },
    { name: 'المستلم', value: t.claimed_by ? `<@${t.claimed_by}>` : '—', inline: true },
    { name: 'أغلقها', value: `<@${closer.id}>`, inline: true },
    { name: 'السبب', value: reason }).setTimestamp();
  const log = s.log_channel && guild?.channels.cache.get(s.log_channel);
  log?.send({ embeds: [info], files: [file()], allowedMentions: NOMENTION }).catch(() => {});

  const owner = await client.users.fetch(t.user_id).catch(() => null);
  owner?.send({
    embeds: [new EmbedBuilder().setColor(COLORS.main).setTitle('شكراً لتواصلك معنا')
      .setDescription(`تم إغلاق تذكرتك **#${pad(t.id)}** في **${guild?.name}**.\nقيّم الخدمة من الأزرار تحت:`)],
    files: [file()],
    components: [new ActionRowBuilder().addComponents([1, 2, 3, 4, 5].map(n =>
      new ButtonBuilder().setCustomId(`rate_${t.id}_${n}`).setStyle(ButtonStyle.Secondary).setLabel(`${n} ⭐`)))],
  }).catch(() => {});
  if (ch) setTimeout(() => ch.delete().catch(() => {}), 4000);
  return { ok: true, msg: `🔒 تم إغلاق التذكرة #${pad(t.id)}.` };
}
async function closeModal(i) {
  const s = db.getSettings(i.guildId), t = db.getTicketByChannel(i.channelId);
  if (!t || t.status !== 'open') return i.reply({ content: '❌ هذي مو تذكرة مفتوحة.', ...EPH });
  if (!isStaff(i.member, s) && t.user_id !== i.user.id) return i.reply({ content: '❌ ما عندك صلاحية.', ...EPH });
  await i.showModal(new ModalBuilder().setCustomId('close_modal').setTitle('إغلاق التذكرة').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('سبب الإغلاق')
      .setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500))));
}
async function closeTicket(i) {
  const s = db.getSettings(i.guildId), t = db.getTicketByChannel(i.channelId);
  if (!t || t.status !== 'open') return i.reply({ content: '❌ هذي مو تذكرة مفتوحة.', ...EPH });
  if (!isStaff(i.member, s) && t.user_id !== i.user.id) return i.reply({ content: '❌ ما عندك صلاحية.', ...EPH });
  await i.deferReply();
  const r = await closeCore(i.client, t.id, i.user, i.fields.getTextInputValue('reason'), isStaff(i.member, s));
  await i.editReply(r.ok ? '🔒 تم إغلاق التذكرة، بتنحذف القناة بعد ثواني.' : r.msg);
}

async function rate(i) {
  const [, id, n] = i.customId.split('_');
  const t = db.getTicket(Number(id));
  if (!t || t.user_id !== i.user.id) return i.reply({ content: '❌ غير متاح.', ...EPH });
  if (t.rating) return i.update({ content: 'سبق وقيّمت هذي التذكرة. شكراً!', components: [] });
  db.raw.prepare('UPDATE tickets SET rating=? WHERE id=?').run(Number(n), t.id);
  if (t.claimed_by) {
    db.getStaff(t.guild_id, t.claimed_by);
    db.raw.prepare('UPDATE staff SET rating_sum=rating_sum+?, rating_count=rating_count+1 WHERE guild_id=? AND user_id=?').run(Number(n), t.guild_id, t.claimed_by);
  }
  await i.update({ content: `✅ شكراً على تقييمك (${n}/5)!`, components: [] });
}

module.exports = { sendPanel, sendPanelTo, openTicket, claim, claimCore, closeModal, closeTicket, closeCore, rate };
