const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, StringSelectMenuBuilder,
  ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, AttachmentBuilder, PermissionFlagsBits: P,
} = require('discord.js');
const db = require('./db');
const { EPH, COLORS, NOMENTION, isStaff, isSenior, pad } = require('./utils');
const { E } = require('./emojis');
const rewards = require('./rewards');
const { collect, pack, toText, toHtml } = require('./transcript');
const logs = require('./logs');

const STYLES = { blue: ButtonStyle.Primary, gray: ButtonStyle.Secondary, green: ButtonStyle.Success, red: ButtonStyle.Danger };
const chLink = (g, c) => `https://discord.com/channels/${g}/${c}`;
const cooldown = new Map();

function btn(id, label, style, emo, disabled = false) {
  const b = new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(disabled);
  if (emo && E(emo)) b.setEmoji(E(emo));
  return b;
}

/* ───── الأزرار المخصصة (تضيفها من الداشبورد) ───── */
function customRows(g, place) {
  const list = db.getButtons(g, place).slice(0, 10), rows = [];
  for (let i = 0; i < list.length; i += 5) {
    const row = new ActionRowBuilder();
    for (const b of list.slice(i, i + 5)) {
      const x = new ButtonBuilder().setLabel(b.label.slice(0, 80));
      if (b.emoji) x.setEmoji(b.emoji);
      if (b.kind === 'link') x.setStyle(ButtonStyle.Link).setURL(b.value);
      else x.setStyle(STYLES[b.style] || ButtonStyle.Secondary).setCustomId(`cb_${b.id}`);
      row.addComponents(x);
    }
    rows.push(row);
  }
  return rows;
}
async function customButton(i) {
  const b = db.getButton(Number(i.customId.split('_')[1]));
  if (!b || b.guild_id !== i.guildId) return i.reply({ content: '❌ هذا الزر انحذف.', ...EPH });
  return i.reply({ content: b.value.slice(0, 2000), ...EPH, allowedMentions: NOMENTION });
}

/* ───── اللوحة ───── */
const menu = g => new ActionRowBuilder().addComponents(
  new StringSelectMenuBuilder().setCustomId('ticket_open').setPlaceholder('اختر نوع التذكرة')
    .addOptions(db.getCats(g).slice(0, 25).map(c => ({ label: c.label.slice(0, 100), value: String(c.id), emoji: c.emoji || undefined })))
);
// أزرار الأقسام: زر لكل قسم (5 بكل صف). ما يتعدى 5 صفوف مع الأزرار المخصصة.
const catButtons = (g, maxRows) => {
  const cats = db.getCats(g).slice(0, Math.max(0, maxRows) * 5), rows = [];
  for (let i = 0; i < cats.length; i += 5) {
    const row = new ActionRowBuilder();
    for (const c of cats.slice(i, i + 5)) {
      const b = new ButtonBuilder().setCustomId(`tbtn_${c.id}`).setLabel(c.label.slice(0, 80)).setStyle(ButtonStyle.Primary);
      if (c.emoji) { try { b.setEmoji(c.emoji); } catch {} }
      row.addComponents(b);
    }
    rows.push(row);
  }
  return rows;
};
// panel_style: menu (قائمة منسدلة) | buttons (أزرار)
const panelRows = g => {
  const custom = customRows(g, 'panel');
  return db.getSettings(g).panel_style === 'buttons' ? [...catButtons(g, 5 - custom.length), ...custom] : [menu(g), ...custom];
};

async function sendPanelTo(guild, channel) {
  const s = db.getSettings(guild.id);
  const e = new EmbedBuilder().setColor(COLORS.main).setTitle(s.panel_title || '🎫 مركز الدعم')
    .setDescription(s.panel_desc || 'اختر القسم المناسب من القائمة، واكتب مشكلتك، وبنرسل طلبك للإدارة.')
    .setFooter({ text: guild.name });
  if (s.panel_image) e.setImage(s.panel_image);
  return channel.send({ embeds: [e], components: panelRows(guild.id) });
}
async function sendPanel(i) {
  await sendPanelTo(i.guild, i.channel);
  await i.reply({ content: '✅ تم إرسال لوحة التذاكر.', ...EPH });
}

/* ───── 1) العضو يختار القسم ← يكتب مشكلته ───── */
const active = (g, u) => db.raw.prepare("SELECT * FROM tickets WHERE guild_id=? AND user_id=? AND status IN ('open','pending') ORDER BY id DESC").get(g, u);

const openTicket = i => startRequest(i, i.values[0], true);      // من القائمة المنسدلة
const openTicketBtn = i => startRequest(i, i.customId.split('_')[1], false); // من زر القسم

async function startRequest(i, catId, fromMenu) {
  const s = db.getSettings(i.guildId);
  if (!s.staff_role || !s.request_channel)
    return i.reply({ content: '⚠️ النظام غير مفعّل. اطلب من الإدارة تحديد رتبة الإدارة وروم الطلبات من الداشبورد.', ...EPH });
  if (fromMenu) i.message.edit({ components: panelRows(i.guildId) }).catch(() => {}); // يرجّع القائمة بدون اختيار
  if (!db.raw.prepare('SELECT 1 FROM ticket_cats WHERE id=? AND guild_id=?').get(catId, i.guildId)) return i.reply({ content: '❌ هذا القسم انحذف.', ...EPH });

  const act = active(i.guildId, i.user.id);
  if (act?.status === 'pending') return i.reply({ content: '⏳ عندك طلب تذكرة بانتظار قرار الإدارة.', ...EPH });
  if (act && i.guild.channels.cache.has(act.channel_id)) return i.reply({ content: `❌ عندك تذكرة مفتوحة: <#${act.channel_id}>`, ...EPH });
  if (act) db.raw.prepare("UPDATE tickets SET status='closed' WHERE id=?").run(act.id);

  await i.showModal(new ModalBuilder().setCustomId(`tmodal_${catId}`).setTitle('اكتب مشكلتك').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('problem').setLabel('وش مشكلتك؟')
      .setStyle(TextInputStyle.Paragraph).setRequired(true).setMinLength(5).setMaxLength(1000))));
}

/* ───── 2) الطلب يوصل لروم الطلبات: قبول / رفض ───── */
function requestEmbed(t, user, state = 'pending', by = null, note = '') {
  const status = { pending: '🟡 بانتظار القرار', accepted: `✅ قبلها <@${by}>`, rejected: `❌ رفضها <@${by}>${note ? `\nالسبب: ${note}` : ''}` }[state];
  const e = new EmbedBuilder()
    .setColor({ pending: COLORS.gold, accepted: COLORS.green, rejected: COLORS.red }[state])
    .setTitle(`📨 طلب تذكرة #${pad(t.id)}`)
    .addFields(
      { name: 'العضو', value: `<@${t.user_id}>\nالايدي: \`${t.user_id}\``, inline: true },
      { name: 'القسم', value: t.category, inline: true },
      { name: 'المشكلة', value: (t.problem || '—').slice(0, 1000) },
      { name: 'الحالة', value: status + (state === 'accepted' && t.channel_id ? `\n<#${t.channel_id}>` : '') })
    .setTimestamp(t.created_at);
  if (user) {
    e.setThumbnail(user.displayAvatarURL());
    e.addFields({ name: 'الحساب', value: `أُنشئ <t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true });
  }
  return e;
}
const reqButtons = (id, off = false) => new ActionRowBuilder().addComponents(
  btn(`req_accept_${id}`, 'قبول', ButtonStyle.Success, 'accept', off), btn(`req_reject_${id}`, 'رفض', ButtonStyle.Danger, 'reject', off));

async function submitRequest(i) {
  await i.deferReply(EPH);
  const s = db.getSettings(i.guildId);
  const cat = db.raw.prepare('SELECT * FROM ticket_cats WHERE id=? AND guild_id=?').get(i.customId.split('_')[1], i.guildId);
  const reqCh = i.guild.channels.cache.get(s.request_channel);
  if (!cat || !reqCh?.isTextBased()) return i.editReply('❌ إعدادات النظام ناقصة، بلّغ الإدارة.');
  if (active(i.guildId, i.user.id)?.status === 'pending') return i.editReply('⏳ عندك طلب بانتظار قرار الإدارة.');

  const id = db.raw.prepare("INSERT INTO tickets(guild_id,user_id,category,problem,status,created_at,req_channel) VALUES(?,?,?,?,'pending',?,?)")
    .run(i.guildId, i.user.id, `${cat.emoji || ''} ${cat.label}`.trim(), i.fields.getTextInputValue('problem'), Date.now(), reqCh.id).lastInsertRowid;
  const t = db.getTicket(id);
  const m = await reqCh.send({ content: `<@&${s.staff_role}>`, embeds: [requestEmbed(t, i.user)], components: [reqButtons(id)], allowedMentions: { roles: [s.staff_role] } });
  db.raw.prepare('UPDATE tickets SET req_msg_id=? WHERE id=?').run(m.id, id);
  logs.tlog(i.guild, new EmbedBuilder().setColor(COLORS.gold).setTitle(`📨 طلب تذكرة جديد #${pad(id)}`).setThumbnail(i.user.displayAvatarURL()).addFields(
    { name: 'العضو', value: `<@${i.user.id}>\n\`${i.user.id}\``, inline: true }, { name: 'القسم', value: t.category, inline: true },
    { name: 'المشكلة', value: (t.problem || '—').slice(0, 1000) }, { name: 'رسالة الطلب', value: `[اضغط هنا](https://discord.com/channels/${i.guildId}/${reqCh.id}/${m.id})` }).setTimestamp());
  await i.editReply('✅ تم إرسال طلبك للإدارة. بيوصلك إشعار أول ما ينقبل أو ينرفض.');
}

async function updateRequestMsg(client, t, state, by, note) {
  try {
    const ch = client.channels.cache.get(t.req_channel);
    const user = await client.users.fetch(t.user_id).catch(() => null);
    const m = await ch.messages.fetch(t.req_msg_id);
    await m.edit({ content: '', embeds: [requestEmbed(t, user, state, by, note)], components: [reqButtons(t.id, true)] });
  } catch (e) { console.warn('request msg:', e.message); }
}
const dm = (client, id, payload) => client.users.fetch(id).then(u => u.send(payload)).catch(() => {});

/* ───── 3) قبول: القناة تظهر للعضو والإداري اللي قبل فقط ───── */
function acceptEmbed(t, s) {
  const fill = x => String(x || '').replaceAll('{user}', `<@${t.user_id}>`).replaceAll('{staff}', `<@${t.claimed_by}>`).replaceAll('{ticket}', `#${pad(t.id)}`);
  const e = new EmbedBuilder().setColor(COLORS.green)
    .setTitle(fill(s.accept_title) || 'تم قبول تذكرتك')
    .setDescription(fill(s.accept_desc) || `أهلاً <@${t.user_id}>، تم قبول تذكرتك من قبل <@${t.claimed_by}>.\nتقدر تكمل شرح مشكلتك هنا وبيتابع معك.`)
    .setTimestamp();
  if (s.accept_image) e.setImage(s.accept_image);
  return e;
}
const controls = (g) => [new ActionRowBuilder().addComponents(
  btn('t_close', 'إغلاق', ButtonStyle.Danger, 'close'),
  btn('t_summon', 'استدعاء العضو', ButtonStyle.Secondary, 'summon'),
  btn('t_transfer', 'تحويل التذكرة', ButtonStyle.Primary, 'transfer')), ...customRows(g, 'ticket')].slice(0, 5);

async function acceptCore(client, ticketId, staffId) {
  const t = db.getTicket(ticketId);
  if (!t || t.status !== 'pending') return { ok: false, msg: '❌ الطلب مو بانتظار القرار.' };
  if (t.user_id === staffId) return { ok: false, msg: '❌ ما تقدر تقبل طلبك أنت.' };
  const guild = client.guilds.cache.get(t.guild_id), s = db.getSettings(t.guild_id);
  const res = db.raw.prepare("UPDATE tickets SET status='open', claimed_by=?, accepted_at=? WHERE id=? AND status='pending'").run(staffId, Date.now(), t.id);
  if (!res.changes) return { ok: false, msg: '❌ سبقك أحد على القرار.' };

  let ch;
  try {
    const allow = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
    const overwrites = [
      { id: guild.id, deny: [P.ViewChannel] },
      { id: t.user_id, allow },
      { id: client.user.id, allow: [...allow, P.ManageChannels, P.ManageMessages] },
    ];
    for (const r of new Set([s.staff_role, s.senior_role].filter(Boolean))) overwrites.push({ id: r, deny: [P.ViewChannel] }); // تختفي عن باقي الإدارة
    overwrites.push({ id: staffId, allow: [...allow, P.ManageMessages] }); // الإداري اللي قبل (يتفوق على منع الرتبة)
    const parent = s.ticket_category && guild.channels.cache.has(s.ticket_category) ? s.ticket_category : null;
    ch = await guild.channels.create({ name: `ticket-${pad(t.id)}`, type: ChannelType.GuildText, parent, topic: `ticket:${t.id} | owner:${t.user_id}`, permissionOverwrites: overwrites });
  } catch (e) {
    db.raw.prepare("UPDATE tickets SET status='pending', claimed_by=NULL WHERE id=?").run(t.id);
    return { ok: false, msg: `❌ تعذر إنشاء القناة: ${e.message}` };
  }
  db.raw.prepare('UPDATE tickets SET channel_id=? WHERE id=?').run(ch.id, t.id);
  const t2 = db.getTicket(t.id);
  const st = db.addClaim(t.guild_id, staffId); // +1 نقطة
  rewards.syncRoles(guild, staffId, 'staff', st.points);

  const info = new EmbedBuilder().setColor(COLORS.gold).setTitle(`تذكرة #${pad(t.id)} — ${t.category}`)
    .addFields({ name: 'المشكلة', value: (t.problem || '—').slice(0, 1000) }, { name: 'المسؤول', value: `<@${staffId}>`, inline: true }, { name: 'العضو', value: `<@${t.user_id}>`, inline: true });
  await ch.send({ content: `<@${t.user_id}> ✅ تم قبول تذكرتك من قبل <@${staffId}>`, embeds: [acceptEmbed(t2, s), info], components: controls(t.guild_id), allowedMentions: { users: [t.user_id, staffId] } });
  updateRequestMsg(client, t2, 'accepted', staffId);
  logs.tlog(guild, new EmbedBuilder().setColor(COLORS.green).setTitle(`✅ قبول تذكرة #${pad(t.id)}`).addFields(
    { name: 'العضو', value: `<@${t.user_id}>`, inline: true }, { name: 'قبلها', value: `<@${staffId}>`, inline: true }, { name: 'الروم', value: `<#${ch.id}>`, inline: true },
    { name: 'القسم', value: t.category, inline: true }, { name: 'زمن الاستجابة', value: dur(Date.now() - t.created_at), inline: true }).setTimestamp(), []);

  dm(client, t.user_id, { embeds: [new EmbedBuilder().setColor(COLORS.green).setTitle('✅ تم قبول تذكرتك')
    .setDescription(`قبلها <@${staffId}> في **${guild.name}**.\n${chLink(guild.id, ch.id)}`)] });
  dm(client, staffId, { embeds: [new EmbedBuilder().setColor(COLORS.gold).setTitle('⭐ حصلت على نقطة!')
    .setDescription(`قبلت التذكرة **#${pad(t.id)}** في **${guild.name}**.\nرصيدك: **${st.points}** نقطة • تذاكر مستلمة: **${st.claims}**`).setTimestamp()] });
  return { ok: true, msg: `✅ تم قبول الطلب #${pad(t.id)}.`, channelId: ch.id };
}

async function rejectCore(client, ticketId, staffId, reason) {
  const t = db.getTicket(ticketId);
  if (!t || t.status !== 'pending') return { ok: false, msg: '❌ الطلب مو بانتظار القرار.' };
  const res = db.raw.prepare("UPDATE tickets SET status='rejected', claimed_by=?, close_reason=?, closed_at=? WHERE id=? AND status='pending'").run(staffId, reason || null, Date.now(), t.id);
  if (!res.changes) return { ok: false, msg: '❌ سبقك أحد على القرار.' };
  updateRequestMsg(client, db.getTicket(t.id), 'rejected', staffId, reason);
  const g = client.guilds.cache.get(t.guild_id);
  if (g) logs.tlog(g, new EmbedBuilder().setColor(COLORS.red).setTitle(`❌ رفض طلب تذكرة #${pad(t.id)}`).addFields(
    { name: 'العضو', value: `<@${t.user_id}>`, inline: true }, { name: 'رفضها', value: `<@${staffId}>`, inline: true }, { name: 'القسم', value: t.category, inline: true },
    { name: 'المشكلة', value: (t.problem || '—').slice(0, 800) }, { name: 'سبب الرفض', value: reason || '—' }).setTimestamp());
  dm(client, t.user_id, { embeds: [new EmbedBuilder().setColor(COLORS.red).setTitle('❌ تم رفض طلب تذكرتك')
    .setDescription(`في **${g?.name}**${reason ? `\nالسبب: ${reason}` : ''}`)] });
  return { ok: true, msg: `✅ تم رفض الطلب #${pad(t.id)}.` };
}

async function reqAccept(i) {
  if (!isStaff(i.member, db.getSettings(i.guildId))) return i.reply({ content: '❌ للإدارة فقط.', ...EPH });
  await i.deferReply(EPH);
  const r = await acceptCore(i.client, Number(i.customId.split('_')[2]), i.user.id);
  await i.editReply(r.ok ? `${r.msg} <#${r.channelId}>` : r.msg);
}
async function reqRejectModal(i) {
  if (!isStaff(i.member, db.getSettings(i.guildId))) return i.reply({ content: '❌ للإدارة فقط.', ...EPH });
  await i.showModal(new ModalBuilder().setCustomId(`rejmodal_${i.customId.split('_')[2]}`).setTitle('رفض الطلب').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('سبب الرفض (اختياري)')
      .setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(300))));
}
async function reqRejectSubmit(i) {
  await i.deferReply(EPH);
  const r = await rejectCore(i.client, Number(i.customId.split('_')[1]), i.user.id, i.fields.getTextInputValue('reason'));
  await i.editReply(r.msg);
}

/* ───── 4) أزرار داخل التذكرة ───── */
function ctx(i) {
  const t = db.getTicketByChannel(i.channelId);
  if (!t || t.status !== 'open') return null;
  const s = db.getSettings(i.guildId);
  const handler = t.claimed_by === i.user.id || isSenior(i.member, s) || !!(t.transfer_role && i.member.roles.cache.has(t.transfer_role));
  return { t, s, owner: t.user_id === i.user.id, handler };
}

async function closeModal(i) {
  const c = ctx(i);
  if (!c) return i.reply({ content: '❌ هذي مو تذكرة مفتوحة.', ...EPH });
  if (!c.owner && !c.handler) return i.reply({ content: '❌ ما عندك صلاحية.', ...EPH });
  await i.showModal(new ModalBuilder().setCustomId('close_modal').setTitle('إغلاق التذكرة').addComponents(
    new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel('سبب الإغلاق')
      .setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(500))));
}
async function closeTicket(i) {
  const c = ctx(i);
  if (!c) return i.reply({ content: '❌ هذي مو تذكرة مفتوحة.', ...EPH });
  if (!c.owner && !c.handler) return i.reply({ content: '❌ ما عندك صلاحية.', ...EPH });
  await i.deferReply();
  const r = await closeCore(i.client, c.t.id, i.user, i.fields.getTextInputValue('reason'), c.handler);
  await i.editReply(r.ok ? '🔒 تم إغلاق التذكرة، بتنحذف القناة بعد ثواني.' : r.msg);
}

async function tSummon(i) {
  const c = ctx(i);
  if (!c) return i.reply({ content: '❌ هذي مو تذكرة مفتوحة.', ...EPH });
  if (!c.handler) return i.reply({ content: '❌ للمسؤول عن التذكرة فقط.', ...EPH });
  if (Date.now() - (cooldown.get(c.t.id) || 0) < 60000) return i.reply({ content: '⏳ انتظر دقيقة قبل الاستدعاء مرة ثانية.', ...EPH });
  cooldown.set(c.t.id, Date.now());
  await i.reply({ content: `🔔 <@${c.t.user_id}> الإداري <@${i.user.id}> يستدعيك في تذكرتك.`, allowedMentions: { users: [c.t.user_id] } });
  logs.tlog(i.guild, new EmbedBuilder().setColor(COLORS.gold).setTitle(`🔔 استدعاء عضو — تذكرة #${pad(c.t.id)}`).addFields(
    { name: 'العضو', value: `<@${c.t.user_id}>`, inline: true }, { name: 'بواسطة', value: `<@${i.user.id}>`, inline: true }, { name: 'الروم', value: `<#${i.channelId}>`, inline: true }).setTimestamp());
  dm(i.client, c.t.user_id, { embeds: [new EmbedBuilder().setColor(COLORS.gold).setTitle('🔔 تم استدعاؤك')
    .setDescription(`الإداري <@${i.user.id}> يستدعيك في تذكرتك بـ **${i.guild.name}**.\n${chLink(i.guildId, i.channelId)}`)] });
}

async function tTransfer(i) {
  const c = ctx(i);
  if (!c) return i.reply({ content: '❌ هذي مو تذكرة مفتوحة.', ...EPH });
  if (!c.handler) return i.reply({ content: '❌ للمسؤول عن التذكرة فقط.', ...EPH });
  const roles = db.getTransferRoles(i.guildId).map(id => i.guild.roles.cache.get(id)).filter(Boolean).slice(0, 25);
  if (!roles.length) return i.reply({ content: '⚠️ ما فيه رتب تحويل. حددها من الداشبورد (تبويب التذاكر).', ...EPH });
  await i.reply({ ...EPH, content: 'اختر الرتبة اللي تبي تحوّل لها التذكرة:', components: [new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('t_transfer_sel').setPlaceholder('اختر رتبة')
      .addOptions(roles.map(r => ({ label: r.name.slice(0, 100), value: r.id }))))] });
}
async function tTransferSel(i) {
  const c = ctx(i);
  if (!c || !c.handler) return i.update({ content: '❌ غير متاح.', components: [] });
  const roleId = i.values[0];
  if (!db.getTransferRoles(i.guildId).includes(roleId)) return i.update({ content: '❌ هذي الرتبة مو ضمن رتب التحويل.', components: [] });
  await i.channel.permissionOverwrites.edit(roleId, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
  db.raw.prepare('UPDATE tickets SET transfer_role=? WHERE id=?').run(roleId, c.t.id);
  await i.update({ content: `✅ تم التحويل إلى <@&${roleId}>`, components: [], allowedMentions: NOMENTION });
  i.channel.send({ content: `🔁 تم تحويل التذكرة إلى <@&${roleId}> بواسطة <@${i.user.id}>`, allowedMentions: { roles: [roleId] } }).catch(() => {});
  logs.tlog(i.guild, new EmbedBuilder().setColor(COLORS.main).setTitle(`🔁 تحويل تذكرة #${pad(c.t.id)}`).addFields(
    { name: 'بواسطة', value: `<@${i.user.id}>`, inline: true }, { name: 'إلى', value: `<@&${roleId}>`, inline: true }, { name: 'الروم', value: `<#${i.channelId}>`, inline: true }).setTimestamp());
}

/* ───── إغلاق (من المودال ومن الداشبورد) ───── */
const dur = ms => { const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d}ي ${h}س` : h ? `${h}س ${m % 60}د` : `${m}د`; };
const when = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';

async function closeCore(client, ticketId, closer, reason, countStaff) {
  const t = db.getTicket(ticketId);
  if (!t || t.status !== 'open') return { ok: false, msg: '❌ التذكرة مو مفتوحة.' };
  const guild = client.guilds.cache.get(t.guild_id), s = db.getSettings(t.guild_id);
  const ch = guild?.channels.cache.get(t.channel_id);
  reason = reason || 'بدون سبب';
  const closedAt = Date.now();
  db.raw.prepare("UPDATE tickets SET status='closed', closed_at=?, close_reason=? WHERE id=?").run(closedAt, reason, t.id);
  if (countStaff) db.addClosed(t.guild_id, closer.id);

  // أرشفة: كل الرسائل تنحفظ في القاعدة (تنعرض من تبويب الأرشيف) + ملفات HTML/TXT
  const msgs = ch ? await collect(ch).catch(() => []) : [];
  db.raw.prepare('INSERT OR REPLACE INTO ticket_archive(ticket_id,guild_id,messages,data,created_at) VALUES(?,?,?,?,?)').run(t.id, t.guild_id, msgs.length, pack(msgs), closedAt);
  const nameOf = async id => id ? (await client.users.fetch(id).catch(() => null))?.username || id : null;
  const meta = { id: pad(t.id), guild: guild?.name || '', category: t.category, owner: await nameOf(t.user_id), handler: await nameOf(t.claimed_by),
    closer: closer.username || (await nameOf(closer.id)), reason, problem: t.problem, opened: when(t.created_at), closed: when(closedAt) };
  const text = toText(msgs), html = toHtml(meta, msgs);
  const files = () => [new AttachmentBuilder(Buffer.from(html, 'utf8'), { name: `ticket-${pad(t.id)}.html` }), new AttachmentBuilder(Buffer.from(text, 'utf8'), { name: `ticket-${pad(t.id)}.txt` })];

  const info = new EmbedBuilder().setColor(COLORS.red).setTitle(`🔒 تذكرة #${pad(t.id)} أُغلقت — ${t.category}`).addFields(
    { name: 'صاحبها', value: `<@${t.user_id}>\n\`${t.user_id}\``, inline: true },
    { name: 'المسؤول', value: t.claimed_by ? `<@${t.claimed_by}>` : '—', inline: true },
    { name: 'أغلقها', value: `<@${closer.id}>`, inline: true },
    { name: '🕐 فُتحت', value: `<t:${Math.floor(t.created_at / 1000)}:f>`, inline: true },
    { name: '🔒 أُغلقت', value: `<t:${Math.floor(closedAt / 1000)}:f>`, inline: true },
    { name: '⏱ المدة', value: dur(closedAt - t.created_at), inline: true },
    { name: '💬 الرسائل', value: String(msgs.length), inline: true },
    { name: '🔁 حُوّلت إلى', value: t.transfer_role ? `<@&${t.transfer_role}>` : '—', inline: true },
    { name: '⭐ التقييم', value: 'لم يُقيّم بعد', inline: true },
    { name: 'المشكلة', value: (t.problem || '—').slice(0, 1000) },
    { name: 'سبب الإغلاق', value: reason.slice(0, 1000) }).setTimestamp();

  // روم الأرشيف: الإيمبيد + ملف HTML والنص. إذا ما انحدد روم أرشيف، الملفات تنرسل مع لوق التذاكر.
  const arch = guild && await logs.send(guild, 'archive_channel', new EmbedBuilder(info.toJSON()).setTitle(`📁 أرشيف تذكرة #${pad(t.id)} — ${t.category}`), files());
  if (arch) db.raw.prepare('UPDATE ticket_archive SET archive_channel=?, archive_msg=? WHERE ticket_id=?').run(arch.channelId, arch.id, t.id);
  if (guild) logs.tlog(guild, info, arch ? [] : files());

  dm(client, t.user_id, {
    embeds: [new EmbedBuilder().setColor(COLORS.main).setTitle('شكراً لتواصلك معنا')
      .setDescription(`تم إغلاق تذكرتك **#${pad(t.id)}** في **${guild?.name}**.\nقيّم الخدمة من الأزرار تحت:`)],
    files: files(),
    components: [new ActionRowBuilder().addComponents([1, 2, 3, 4, 5].map(n =>
      new ButtonBuilder().setCustomId(`rate_${t.id}_${n}`).setStyle(ButtonStyle.Secondary).setLabel(`${n} ⭐`)))],
  });
  if (ch) setTimeout(() => ch.delete().catch(() => {}), 4000);
  return { ok: true, msg: `🔒 تم إغلاق التذكرة #${pad(t.id)}.` };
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

  const guild = i.client.guilds.cache.get(t.guild_id);
  if (!guild) return;
  const stars = '⭐'.repeat(Number(n)) + '☆'.repeat(5 - Number(n));
  logs.tlog(guild, new EmbedBuilder().setColor(Number(n) >= 4 ? COLORS.green : Number(n) === 3 ? COLORS.gold : COLORS.red).setTitle(`⭐ تقييم تذكرة #${pad(t.id)}`).addFields(
    { name: 'العضو', value: `<@${t.user_id}>`, inline: true }, { name: 'المسؤول', value: t.claimed_by ? `<@${t.claimed_by}>` : '—', inline: true }, { name: 'التقييم', value: `${stars} (${n}/5)`, inline: true }).setTimestamp());
  const a = db.getArchive(t.id);   // نحدّث إيمبيد الأرشيف بالتقييم
  try {
    const ach = a?.archive_channel && await i.client.channels.fetch(a.archive_channel);
    const am = ach && await ach.messages.fetch(a.archive_msg);
    if (am?.embeds[0]) {
      const e = EmbedBuilder.from(am.embeds[0]), idx = e.data.fields?.findIndex(f => f.name === '⭐ التقييم');
      if (idx >= 0) e.spliceFields(idx, 1, { name: '⭐ التقييم', value: `${stars} (${n}/5)`, inline: true });
      await am.edit({ embeds: [e] });
    }
  } catch (err) { console.warn('archive rating:', err.message); }
}

module.exports = {
  sendPanel, sendPanelTo, openTicket, openTicketBtn, submitRequest, reqAccept, reqRejectModal, reqRejectSubmit, acceptCore, rejectCore,
  closeModal, closeTicket, closeCore, tSummon, tTransfer, tTransferSel, customButton, rate,
};
