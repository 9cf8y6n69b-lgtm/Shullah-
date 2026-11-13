// ترحيب بالأعضاء الجدد — كل شي يتحكم فيه من الداشبورد (تبويب الترحيب):
// روم، نص الرسالة، منشن أو لا، كرت الصورة (اسم / رقم / عنوان / خلفية) أو صورتك الخاصة، ورتبة تلقائية.
const { Events, AttachmentBuilder, EmbedBuilder } = require('discord.js');
const db = require('./db');
const { toDataUri } = require('./rankcard');
const { renderWelcomeCard } = require('./welcomecard');
const { COLORS } = require('./utils');

const DEFAULT_MSG = 'أهلاً بك {user} في **{server}** 🎉\nأنت العضو رقم **{count}**';
const on = v => v !== '0'; // الخيارات تشتغل افتراضياً إلا إذا انطفت

function fill(t, m, mention) {
  return String(t || DEFAULT_MSG)
    .replaceAll('{user}', mention ? `<@${m.id}>` : `**${m.displayName}**`)
    .replaceAll('{name}', m.displayName).replaceAll('{server}', m.guild.name).replaceAll('{count}', String(m.guild.memberCount));
}

async function cardFor(member, s) {
  return renderWelcomeCard({
    name: member.displayName, count: member.guild.memberCount, server: member.guild.name,
    title: s.welcome_title, showName: on(s.welcome_name), showCount: on(s.welcome_count),
    avatar: await toDataUri(member.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true })),
    bg: s.welcome_bg ? await toDataUri(s.welcome_bg) : null,
  });
}

async function sendWelcome(member) {
  const s = db.getSettings(member.guild.id);
  const ch = s.welcome_channel && member.guild.channels.cache.get(s.welcome_channel);
  if (!ch?.isTextBased()) return { ok: false, msg: '❌ حدد روم الترحيب أول.' };
  const mention = on(s.welcome_mention), mode = s.welcome_image_mode || 'card';
  const payload = { content: fill(s.welcome_msg, member, mention), allowedMentions: { users: mention ? [member.id] : [] } };

  if (mode === 'card') {
    try { payload.files = [new AttachmentBuilder(await cardFor(member, s), { name: 'welcome.png' })]; }
    catch (e) { console.warn('welcome card:', e.message); }
  } else if (mode === 'custom' && s.welcome_bg) {
    payload.embeds = [new EmbedBuilder().setColor(COLORS.main).setImage(s.welcome_bg)]; // صورتك أنت تنرسل كما هي
  }
  await ch.send(payload);
  return { ok: true, msg: `✅ تم إرسال الترحيب في #${ch.name}` };
}

function register(client) {
  client.on(Events.GuildMemberAdd, async m => {
    if (m.user.bot) return;
    const s = db.getSettings(m.guild.id);
    if (s.welcome_role && m.guild.roles.cache.has(s.welcome_role)) m.roles.add(s.welcome_role, 'رتبة الترحيب التلقائية').catch(e => console.warn('autorole:', e.message));
    if (s.welcome_channel) sendWelcome(m).catch(e => console.warn('welcome:', e.message));
  });
}

module.exports = { register, sendWelcome, cardFor, DEFAULT_MSG, on };
