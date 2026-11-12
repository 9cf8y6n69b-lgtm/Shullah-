// أوامر بالبريفكس (مثال: !ban @user سبب) — تدعم الاختصارات اللي تحددها من الداشبورد
const db = require('./db');
const mod = require('./mod');
const { canUse, resolveCommand } = require('./commands');
const { NOMENTION } = require('./utils');

const USAGE = {
  warn: 'warn @عضو السبب', timeout: 'timeout @عضو الدقائق السبب', kick: 'kick @عضو السبب',
  ban: 'ban @عضو السبب', clear: 'clear العدد',
};

async function handlePrefix(msg) {
  if (msg.author.bot || !msg.guild || !msg.member) return;
  const prefix = db.getSettings(msg.guild.id).prefix || '!';
  if (!msg.content.startsWith(prefix)) return;
  const [word, ...args] = msg.content.slice(prefix.length).trim().split(/\s+/);
  const name = resolveCommand(msg.guild.id, (word || '').toLowerCase());
  if (!USAGE[name]) return;
  const say = t => msg.reply({ content: t, allowedMentions: NOMENTION }).catch(() => {});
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
    const reason = rest.join(' ');
    if (name === 'warn' && !reason) return say(`لازم تكتب السبب: \`${prefix}${USAGE.warn}\``);
    const a = msg.attachments.first(); // الصورة المرفقة مع الرسالة
    const proof = a ? { url: a.url, name: a.name, contentType: a.contentType } : null;
    const r = await mod[name]({ guild: msg.guild, modMember: msg.member, target, reason: reason || 'بدون سبب', proof, minutes });
    return say(r.msg);
  } catch (e) { console.error(e); say('❌ صار خطأ.'); }
}

module.exports = { handlePrefix };
