const { PermissionFlagsBits: P, MessageFlags } = require('discord.js');

const EPH = { flags: MessageFlags.Ephemeral };
const COLORS = { main: 0x5aa9ff, gold: 0xf5b942, green: 0x3ecf9b, red: 0xe5484d };
const NOMENTION = { parse: [] };

// XP المطلوب للانتقال من لفل إلى اللي بعده
const xpNeeded = l => 5 * l * l + 50 * l + 100;
function levelFromXp(xp) {
  let l = 0;
  while (xp >= xpNeeded(l)) { xp -= xpNeeded(l); l++; }
  return { level: l, current: xp, needed: xpNeeded(l) };
}
const bar = (c, n, len = 12) => { const f = Math.max(0, Math.min(len, Math.round((c / n) * len))); return '▰'.repeat(f) + '▱'.repeat(len - f); };
const fmtTime = s => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? `${h}س ${m}د` : `${m}د`; };
const medal = i => ['🥇', '🥈', '🥉'][i] || `**${i + 1}.**`;

const isSenior = (m, s) => m.permissions.has(P.Administrator) || !!(s.senior_role && m.roles.cache.has(s.senior_role));
const isStaff = (m, s) => isSenior(m, s) || !!(s.staff_role && m.roles.cache.has(s.staff_role));
// لفل الإدارة من النقاط: كل لفل يحتاج نقاط أكثر (5 × رقم اللفل التالي). لفل1 = 5 نقاط، لفل2 = 15، لفل3 = 30 ...
const staffNeeded = l => 5 * (l + 1);
function staffLevel(points) {
  let l = 0, p = Math.max(0, points | 0);
  while (p >= staffNeeded(l)) { p -= staffNeeded(l); l++; }
  return { level: l, current: p, needed: staffNeeded(l) };
}
const pad = n => String(n).padStart(4, '0');

module.exports = { staffLevel, staffNeeded, EPH, COLORS, NOMENTION, xpNeeded, levelFromXp, bar, fmtTime, medal, isSenior, isStaff, pad };
