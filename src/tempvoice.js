// رومات صوتية مؤقتة: ادخل روم "الإنشاء" ← يطلع لك روم خاص + لوحة تحكم، ويتحذف إذا فضي
const { Events, ChannelType, PermissionFlagsBits: P, ActionRowBuilder, ButtonBuilder, ButtonStyle: S, ModalBuilder, TextInputBuilder, TextInputStyle,
  UserSelectMenuBuilder, EmbedBuilder } = require('discord.js');
const db = require('./db');
const { EPH, COLORS } = require('./utils');

const row = id => db.raw.prepare('SELECT * FROM tempvoice WHERE channel_id=?').get(id);
const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 50);

function panel(ownerId) {
  const b = (id, label, style = S.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
  return {
    embeds: [new EmbedBuilder().setColor(COLORS.main).setTitle('🎛 لوحة تحكم الروم').setDescription(`المالك: <@${ownerId}>\nالأزرار للمالك فقط.`)],
    components: [
      new ActionRowBuilder().addComponents(b('tv_lock', '🔒 قفل'), b('tv_unlock', '🔓 فتح'), b('tv_hide', '🙈 إخفاء'), b('tv_show', '👁 إظهار')),
      new ActionRowBuilder().addComponents(b('tv_rename', '✏️ تسمية'), b('tv_limit', '👥 الحد'), b('tv_kick', '👢 طرد'), b('tv_transfer', '🔁 نقل الملكية'), b('tv_delete', '🗑 حذف', S.Danger)),
      new ActionRowBuilder().addComponents(b('tv_claim', '👑 استلام الروم (إذا المالك طلع)', S.Primary)),
    ],
    allowedMentions: { parse: [] },
  };
}

async function create(member, hub) {
  const g = member.guild, catId = db.getCfg(g.id, 'tv_category') || hub.parentId;
  const ch = await g.channels.create({
    name: `🔊 ${member.displayName}`.slice(0, 90), type: ChannelType.GuildVoice, parent: catId || undefined,
    permissionOverwrites: [{ id: member.id, allow: [P.Connect, P.ViewChannel, P.MoveMembers, P.Speak] }], reason: 'روم مؤقت',
  });
  db.raw.prepare('INSERT OR REPLACE INTO tempvoice(channel_id,guild_id,owner_id,created_at) VALUES(?,?,?,?)').run(ch.id, g.id, member.id, Date.now());
  await member.voice.setChannel(ch).catch(() => {});
  ch.send(panel(member.id)).catch(() => {});
}

const drop = async ch => { db.raw.prepare('DELETE FROM tempvoice WHERE channel_id=?').run(ch.id); await ch.delete('روم مؤقت فاضي').catch(() => {}); };

function register(client) {
  client.on(Events.VoiceStateUpdate, async (o, n) => {
    try {
      const g = n.guild, hub = db.getCfg(g.id, 'tv_hub');
      if (hub && n.channelId === hub && n.member && !n.member.user.bot) {
        const ch = g.channels.cache.get(hub);
        // تهدئة: لو عنده روم مؤقت أصلاً ننقله له
        const mine = db.raw.prepare('SELECT channel_id FROM tempvoice WHERE guild_id=? AND owner_id=?').get(g.id, n.id);
        const ex = mine && g.channels.cache.get(mine.channel_id);
        if (ex) return void n.member.voice.setChannel(ex).catch(() => {});
        if (ch) await create(n.member, ch);
      }
      if (o.channelId && o.channelId !== n.channelId && row(o.channelId) && o.channel?.members.size === 0) await drop(o.channel);
    } catch (e) { console.warn('tempvoice:', e.message); }
  });
  client.once(Events.ClientReady, async () => { // تنظيف الفاضي بعد إعادة التشغيل
    for (const r of db.raw.prepare('SELECT * FROM tempvoice').all()) {
      const ch = client.channels.cache.get(r.channel_id);
      if (!ch) db.raw.prepare('DELETE FROM tempvoice WHERE channel_id=?').run(r.channel_id);
      else if (!ch.members.size) await drop(ch);
    }
  });
}

const picker = (id, ph) => ({ content: 'اختر العضو:', components: [new ActionRowBuilder().addComponents(new UserSelectMenuBuilder().setCustomId(id).setPlaceholder(ph).setMaxValues(1))], ...EPH });

async function handle(i) {
  const ch = i.channel, r = ch && row(ch.id);
  if (!r) return i.reply({ content: '❌ هذا مو روم مؤقت.', ...EPH });
  const id = i.customId, owner = r.owner_id === i.user.id, g = i.guild;
  if (id === 'tv_claim') {
    if (ch.members.has(r.owner_id)) return i.reply({ content: '❌ المالك لسا في الروم.', ...EPH });
    if (!ch.members.has(i.user.id)) return i.reply({ content: '❌ لازم تكون داخل الروم.', ...EPH });
    return transfer(i, ch, i.user.id, true);
  }
  if (!owner) return i.reply({ content: '❌ هذي اللوحة لمالك الروم فقط.', ...EPH });
  const ow = (perms, msg) => ch.permissionOverwrites.edit(g.id, perms).then(() => i.reply({ content: msg, ...EPH }));
  switch (id) {
    case 'tv_lock': return ow({ Connect: false }, '🔒 تم قفل الروم.');
    case 'tv_unlock': return ow({ Connect: null }, '🔓 تم فتح الروم.');
    case 'tv_hide': return ow({ ViewChannel: false }, '🙈 تم إخفاء الروم.');
    case 'tv_show': return ow({ ViewChannel: null }, '👁 تم إظهار الروم.');
    case 'tv_delete': await i.reply({ content: '🗑 جاري الحذف...', ...EPH }); return drop(ch);
    case 'tv_rename': return i.showModal(new ModalBuilder().setCustomId('tvm_rename').setTitle('تسمية الروم').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('v').setLabel('الاسم الجديد').setStyle(TextInputStyle.Short).setMaxLength(50).setRequired(true))));
    case 'tv_limit': return i.showModal(new ModalBuilder().setCustomId('tvm_limit').setTitle('حد الأعضاء').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('v').setLabel('الرقم (0 = بدون حد، أقصى 99)').setStyle(TextInputStyle.Short).setMaxLength(2).setRequired(true))));
    case 'tv_kick': return i.reply(picker('tvsel_kick', 'اختر عضو لطرده من الروم'));
    case 'tv_transfer': return i.reply(picker('tvsel_xfer', 'اختر المالك الجديد'));
  }
}

async function transfer(i, ch, uid, claimed) {
  const r = row(ch.id);
  await ch.permissionOverwrites.delete(r.owner_id).catch(() => {});
  await ch.permissionOverwrites.edit(uid, { Connect: true, ViewChannel: true, MoveMembers: true, Speak: true });
  db.raw.prepare('UPDATE tempvoice SET owner_id=? WHERE channel_id=?').run(uid, ch.id);
  const msg = claimed ? `👑 <@${uid}> استلم الروم.` : `🔁 تم نقل الملكية إلى <@${uid}>.`;
  return i.reply({ content: msg, allowedMentions: { parse: [] } });
}

async function handleSelect(i) {
  const ch = i.channel, r = ch && row(ch.id);
  if (!r || r.owner_id !== i.user.id) return i.update({ content: '❌ ما تقدر.', components: [] });
  const uid = i.values[0];
  if (i.customId === 'tvsel_kick') {
    const m = ch.members.get(uid);
    if (!m || uid === i.user.id) return i.update({ content: '❌ العضو مو في الروم.', components: [] });
    await m.voice.disconnect('طرد من روم مؤقت').catch(() => {});
    await ch.permissionOverwrites.edit(uid, { Connect: false }).catch(() => {});
    return i.update({ content: `👢 تم طرد <@${uid}> ومنعه من الدخول.`, components: [], allowedMentions: { parse: [] } });
  }
  if (i.customId === 'tvsel_xfer') {
    if (!ch.members.has(uid) || uid === i.user.id) return i.update({ content: '❌ لازم يكون داخل الروم.', components: [] });
    await i.update({ content: '✅', components: [] });
    return transfer({ reply: m => ch.send(m) }, ch, uid, false);
  }
}

async function handleModal(i) {
  const ch = i.channel, r = ch && row(ch.id);
  if (!r || r.owner_id !== i.user.id) return i.reply({ content: '❌ ما تقدر.', ...EPH });
  const v = i.fields.getTextInputValue('v');
  if (i.customId === 'tvm_rename') { const n = clean(v); if (!n) return i.reply({ content: '❌ اسم غير صحيح.', ...EPH }); await ch.setName(n); return i.reply({ content: `✏️ تم تغيير الاسم إلى **${n}**`, ...EPH }); }
  const n = Math.max(0, Math.min(99, parseInt(v, 10) || 0));
  await ch.setUserLimit(n);
  return i.reply({ content: n ? `👥 الحد الأقصى: ${n}` : '👥 تم إلغاء الحد.', ...EPH });
}

module.exports = { register, handle, handleSelect, handleModal };
