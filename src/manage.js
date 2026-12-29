// أوامر البريفكس للإدارة: البادئة / الاختصارات / صلاحيات الرتب / النسخ الاحتياطي
const { PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');
const { handlers, canUse, resolveCommand, parseAliases } = require('./commands');
const { sendBackup, BACKUP_TO } = require('./backup');

const WORDS = {
  'بريفكس': 'prefix', 'اختصار': 'alias', alias: 'alias', 'حذف_اختصار': 'unalias', unalias: 'unalias', 'الاختصارات': 'aliases', aliases: 'aliases',
  'صلاحية': 'perm', perm: 'perm', 'سحب_صلاحية': 'unperm', unperm: 'unperm', 'الصلاحيات': 'perms', perms: 'perms', 'نسخة': 'backup', backup: 'backup',
};

async function handleManage(msg, word, args, prefix, say) {
  const g = msg.guild.id;
  const name = WORDS[word] || (resolveCommand(g, word) === 'prefix' ? 'prefix' : null);
  if (!name) return false;
  const admin = msg.member.permissions.has(P.Administrator);

  if (name === 'prefix') {
    if (!canUse(msg.member, 'prefix')) return say('❌ ما عندك صلاحية لهذا الأمر.'), true;
    const v = args[0];
    if (!v || v.length > 3) say(`البادئة الحالية: \`${prefix}\`\nللتغيير: \`${prefix}بريفكس ?\` (1-3 رموز)`);
    else { db.setSetting(g, 'prefix', v); say(`✅ البادئة الجديدة: \`${v}\``); }
    return true;
  }
  if (name === 'backup') {
    if (!admin && msg.author.id !== BACKUP_TO) return say('❌ للأدمن فقط.'), true;
    say((await sendBackup(msg.client)).msg);
    return true;
  }
  if (!admin) return say('❌ للأدمن فقط.'), true;

  if (name === 'aliases') {
    const lines = db.allCmds(g).filter(r => parseAliases(r.aliases).length).map(r => `**${r.command}** ← ${parseAliases(r.aliases).join('، ')}`);
    say(lines.join('\n').slice(0, 2000) || 'ما فيه اختصارات.');
  } else if (name === 'alias') {
    const cmd = resolveCommand(g, (args[0] || '').toLowerCase()), list = parseAliases(args.slice(1).join(' '));
    if (!cmd || !list.length) return say(`الاستخدام: \`${prefix}اختصار ban حظر\``), true;
    const bad = list.filter(a => !/^[\p{L}\p{N}_-]{1,32}$/u.test(a) || WORDS[a] || (resolveCommand(g, a) && resolveCommand(g, a) !== cmd));
    if (bad.length) return say(`❌ اختصار مستخدم أو غير صالح: ${bad.join('، ')}`), true;
    const old = db.getCmd(g, cmd);
    db.setCmd(g, cmd, parseAliases(`${old?.aliases || ''} ${list.join(' ')}`).join(','), old?.role_id);
    await msg.client.registerGuild(msg.guild);
    say(`✅ تمت إضافة اختصار لأمر **${cmd}**: ${list.join('، ')}`);
  } else if (name === 'unalias') {
    const a = (args[0] || '').toLowerCase();
    const row = db.allCmds(g).find(r => parseAliases(r.aliases).includes(a));
    if (!row) return say('❌ ما فيه اختصار بهذا الاسم.'), true;
    db.setCmd(g, row.command, parseAliases(row.aliases).filter(x => x !== a).join(','), row.role_id);
    await msg.client.registerGuild(msg.guild);
    say(`🗑 تم حذف الاختصار: ${a}`);
  } else if (name === 'perms') {
    const only = (args[0] || '').replace(/[<@&>]/g, '');
    const map = {};
    for (const r of db.getRolePerms(g)) if (!only || r.role_id === only) (map[r.role_id] ||= []).push(r.command);
    for (const r of db.allCmds(g)) if (r.role_id && (!only || r.role_id === only)) (map[r.role_id] ||= []).push(`${r.command} (حصري)`);
    say(Object.entries(map).map(([id, c]) => `<@&${id}>: ${c.join('، ')}`).join('\n').slice(0, 2000) || 'ما فيه صلاحيات محددة.');
  } else {
    const roleId = (args[0] || '').replace(/[<@&>]/g, '');
    const all = name === 'unperm' && args[1] === 'الكل';
    const words = args.slice(1).join(' ').split(/[,،\s]+/).filter(Boolean).map(w => w.toLowerCase());
    if (roleId === g || !msg.guild.roles.cache.has(roleId) || !words.length) {
      return say(`الاستخدام: \`${prefix}${name === 'perm' ? 'صلاحية' : 'سحب_صلاحية'} @رتبة ban kick\``), true;
    }
    if (all) return db.clearRolePerms(g, roleId), say(`🗑 تم سحب كل صلاحيات <@&${roleId}>`), true;
    const cmds = words.map(w => resolveCommand(g, w)), unknown = words.filter((w, i) => !cmds[i] || !handlers[cmds[i]]);
    if (unknown.length) return say(`❌ أوامر غير معروفة: ${unknown.join('، ')}`), true;
    cmds.forEach(c => (name === 'perm' ? db.addRolePerm : db.removeRolePerm)(g, roleId, c));
    say(`✅ ${name === 'perm' ? 'تمت إضافة' : 'تم سحب'}: ${cmds.join('، ')} — <@&${roleId}>`);
  }
  return true;
}

module.exports = { handleManage };
