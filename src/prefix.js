// أوامر بالبريفكس (مثال: -ban @user سبب) — تدعم الاختصارات اللي تحددها من الداشبورد
const db = require('./db');
const mod = require('./mod');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const REASONS = ['قذف', 'مخالفة قوانين', 'بلاك ليست'];

// يعرض أزرار الأسباب لصاحب الأمر فقط. يرجع السبب أو null
async function askReason(msg, target) {
  const row = new ActionRowBuilder().addComponents(
    ...REASONS.map((r, n) => new ButtonBuilder().setCustomId(`modr_${n}`).setLabel(r).setStyle(n === 2 ? ButtonStyle.Danger : ButtonStyle.Primary)),
    new ButtonBuilder().setCustomId('modr_x').setLabel('إلغاء').setStyle(ButtonStyle.Secondary));
  const q = await msg.reply({ content: `اختر السبب لـ <@${target.id}> (${target.username}):`, components: [row], allowedMentions: NOMENTION });
  const c = await q.awaitMessageComponent({ filter: x => x.user.id === msg.author.id, time: 60000 }).catch(() => null);
  const reason = c ? REASONS[c.customId.split('_')[1]] || null : null;
  const done = { content: reason ? `السبب: ${reason}` : 'تم الإلغاء.', components: [] };
  await (c ? c.update(done) : q.edit(done)).catch(() => {});
  return reason;
}
const { canUse, resolveCommand } = require('./commands');
const { NOMENTION } = require('./utils');
const { handleManage } = require('./manage');

const USAGE = {
  warn: 'warn @عضو السبب', timeout: 'timeout @عضو الدقائق السبب', kick: 'kick @عضو السبب',
  ban: 'ban @عضو السبب', clear: 'clear العدد',
};

async function handlePrefix(msg) {
  if (msg.author.bot || !msg.guild || !msg.member) return;
  const prefix = db.getSettings(msg.guild.id).prefix || '-';
  if (!msg.content.startsWith(prefix)) return;
  const [word, ...args] = msg.content.slice(prefix.length).trim().split(/\s+/);
  const say = t => msg.reply({ content: t, allowedMentions: NOMENTION }).catch(() => {});
  try { if (await handleManage(msg, (word || '').toLowerCase(), args, prefix, say)) return; }
  catch (e) { console.error(e); return say('❌ صار خطأ.'); }
  const name = resolveCommand(msg.guild.id, (word || '').toLowerCase());
  if (!USAGE[name]) return;
  if (!canUse(msg.member, name)) return say('❌ ما عندك صلاحية لهذا الأمر.');

  try {
    if (name === 'clear') {
      const n = parseInt(args[0]);
      if (!(n >= 1 && n <= 99)) return say(`الاستخدام: \`${prefix}${USAGE.clear}\` (1-99)`);
      await msg.channel.bulkDelete(n + 1, true);
      return msg.channel.send(`🧹 تم مسح ${n} رسالة.`).then(m => setTimeout(() => m.delete().catch(() => {}), 3000));
    }
    const id = (args[0] || '').replace(/[<@!>]/g, '');
    const target = /^\d{17,20}$/.test(id) ? await msg.client.users.fetch(id).catch(() => null) : null;
    if (!target) return say(`الاستخدام: \`${prefix}${USAGE[name]}\``);

    let minutes, rest = args.slice(1);
    if (name === 'timeout') {
      minutes = parseInt(rest[0]);
      if (!(minutes >= 1 && minutes <= 40320)) return say(`الاستخدام: \`${prefix}${USAGE.timeout}\``);
      rest = rest.slice(1);
    }
    let reason = rest.join(' ');
    const picked = !reason;
    if (picked && !(reason = await askReason(msg, target))) return;
    const a = msg.attachments.first(); // الصورة المرفقة مع الرسالة
    const proof = a ? { url: a.url, name: a.name, contentType: a.contentType } : null;
    const r = await mod[name]({ guild: msg.guild, modMember: msg.member, target, reason, proof, minutes });
    // اختيار «بلاك ليست» يضيفه للبلاك ليست بعد تنفيذ الأمر
    if (r.ok && picked && reason === 'بلاك ليست') {
      if (!canUse(msg.member, 'blacklist')) return say(`${r.msg}\n⚠️ ما انضاف للبلاك ليست، ما عندك صلاحيتها.`);
      const b = await mod.blacklistAdd({ guild: msg.guild, modMember: msg.member, target, reason, proof });
      return say(`${r.msg}\n${b.msg}`);
    }
    return say(r.msg);
  } catch (e) { console.error(e); say('❌ صار خطأ.'); }
}

module.exports = { handlePrefix };
