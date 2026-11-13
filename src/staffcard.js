// بطاقة الإداري (صورة): الاسم + الأفاتار + لفل الإدارة + التقييمات + التفاعل + التوب
// تطلع بأمر /staffcard أو بكلمة تحددها من الداشبورد (تبويب بطاقة الإدارة).
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');
const db = require('./db');
const { svgToPng, FONT_FAMILY: F } = require('./render');
const { logo, esc, clean, fmt, toDataUri } = require('./rankcard');
const { staffLevel, fmtTime, isStaff, COLORS, NOMENTION } = require('./utils');

const CREAM = '#FBF0EA';

// كل رقم في نص مستقل عشان ترتيب العربي/الأرقام ما يتلخبط
function tile(x, w, title, value, sub) {
  const c = x + w / 2, len = String(value).length;
  return `<rect x="${x}" y="318" width="${w}" height="150" rx="24" fill="#fff" fill-opacity=".13" stroke="#fff" stroke-opacity=".28"/>
<text x="${c}" y="354" text-anchor="middle" font-family="${F}" font-size="21" font-weight="bold" fill="${CREAM}">${title}</text>
<text x="${c}" y="414" text-anchor="middle" font-family="${F}" font-size="${len > 6 ? 30 : len > 4 ? 36 : 44}" font-weight="bold" fill="#fff">${esc(value)}</text>
<text x="${c}" y="446" text-anchor="middle" font-family="${F}" font-size="17" fill="${CREAM}" fill-opacity=".85">${esc(sub)}</text>`;
}
const kv = (x, y, label, value, anchor = 'end', size = 19) => {
  const w = String(value).length * size * 0.58 + 10, lw = label.length * size * 0.55;
  return anchor === 'end'
    ? `<text x="${x}" y="${y}" text-anchor="end" font-family="${F}" font-size="${size}" fill="${CREAM}" fill-opacity=".9">${label}</text><text x="${x - lw - 10}" y="${y}" text-anchor="end" font-family="${F}" font-size="${size}" font-weight="bold" fill="#fff">${esc(value)}</text>`
    : `<text x="${x}" y="${y}" text-anchor="start" font-family="${F}" font-size="${size}" font-weight="bold" fill="#fff">${esc(value)}</text><text x="${x + w + 4}" y="${y}" text-anchor="start" font-family="${F}" font-size="${size}" fill="${CREAM}" fill-opacity=".9">${label}</text>`;
};
const hm = sec => `${Math.floor(sec / 3600)}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}`;

// o: { name, username, avatar, bg, lvl:{level,current,needed}, rating:{avg,count}, messages, voice(seconds), rank, total, claims, closed }
function buildStaffSvg(o) {
  const W = 1100, H = 510, name = clean(o.name), initial = esc([...name][0] || '?');
  const pct = o.lvl.needed ? Math.max(0, Math.min(1, o.lvl.current / o.lvl.needed)) : 0, BW = 612, fw = pct > 0 ? Math.max(24, BW * pct) : 0;
  const avatar = o.avatar
    ? `<image href="${o.avatar}" x="932" y="24" width="116" height="116" preserveAspectRatio="xMidYMid slice" clip-path="url(#av)"/>`
    : `<circle cx="990" cy="82" r="58" fill="${CREAM}"/><text x="990" y="98" text-anchor="middle" font-family="${F}" font-size="52" font-weight="bold" fill="#977B63">${initial}</text>`;
  const stars = o.rating.count ? `${o.rating.avg.toFixed(1)}` : '—';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="38"/></clipPath><clipPath id="av"><circle cx="990" cy="82" r="58"/></clipPath>
<radialGradient id="bgr" cx=".18" cy=".3" r=".95"><stop offset="0" stop-color="#A88C74"/><stop offset="1" stop-color="#85694F"/></radialGradient>
<linearGradient id="t1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D6C9C0"/><stop offset="1" stop-color="#BFAEA4"/></linearGradient>
<linearGradient id="t2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0E6E0"/><stop offset="1" stop-color="#DDD0C8"/></linearGradient>
<linearGradient id="t3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF8F3"/><stop offset="1" stop-color="#F1E4DC"/></linearGradient>
<linearGradient id="lvbar" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#FFF8F3"/><stop offset="1" stop-color="#E3C79F"/></linearGradient>
<filter id="sh" x="-30%" y="-30%" width="170%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="11" result="b"/><feOffset in="b" dx="4" dy="16" result="o"/><feFlood flood-color="#3b2a1c" flood-opacity=".42"/><feComposite in2="o" operator="in" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="url(#bgr)"/>
${o.bg ? `<image href="${o.bg}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/><rect width="${W}" height="${H}" fill="#6f5441" fill-opacity=".45"/>` : ''}
${logo(205, 300, 0.5)}
<rect x="400" y="46" width="124" height="38" rx="19" fill="${CREAM}"/><text x="462" y="72" text-anchor="middle" font-family="${F}" font-size="20" font-weight="bold" fill="#85694F">الإدارة</text>
<text x="900" y="82" text-anchor="end" font-family="${F}" font-size="42" font-weight="bold" fill="#fff">${esc(name)}</text>
<text x="900" y="122" text-anchor="end" font-family="${F}" font-size="22" fill="${CREAM}" fill-opacity=".85">@${esc(String(o.username || '').replace(/[^\w.]/g, '').slice(0, 24))}</text>
<circle cx="990" cy="82" r="64" fill="none" stroke="${CREAM}" stroke-width="6"/>
${avatar}
<rect x="400" y="165" width="660" height="130" rx="26" fill="#fff" fill-opacity=".13" stroke="#fff" stroke-opacity=".28"/>
<text x="1036" y="206" text-anchor="end" font-family="${F}" font-size="27" font-weight="bold" fill="${CREAM}">لفل الإدارة</text>
<text x="1036" y="262" text-anchor="end" font-family="${F}" font-size="48" font-weight="bold" fill="#fff">${esc(o.lvl.level)}</text>
${kv(424, 258, `من ${fmt(o.lvl.needed)} نقطة`, fmt(o.lvl.current), 'start', 22)}
<rect x="424" y="270" width="${BW}" height="14" rx="7" fill="#000" fill-opacity=".22"/>
${fw ? `<rect x="${1036 - fw}" y="270" width="${fw}" height="14" rx="7" fill="url(#lvbar)"/>` : ''}
${tile(906, 154, 'التقييمات', stars, o.rating.count ? 'من 5' : 'لا يوجد')}
${tile(738, 154, 'الرسائل', fmt(o.messages), 'رسالة')}
${tile(570, 154, 'الفويس', hm(o.voice), 'ساعة')}
${tile(400, 154, 'التوب', `#${fmt(o.rank)}`, 'الترتيب')}
${kv(1060, 494, 'تذاكر مقبولة', fmt(o.claims))}${kv(740, 494, 'تذاكر مغلقة', fmt(o.closed))}${o.rating.count ? kv(430, 494, 'تقييم', fmt(o.rating.count), 'start') : ''}
</g></svg>`;
}

function dataFor(guildId, userId) {
  const st = db.getStaff(guildId, userId), us = db.getUser(guildId, userId);
  const rank = db.raw.prepare('SELECT COUNT(*)+1 AS n FROM staff WHERE guild_id=? AND points>?').get(guildId, st.points).n;
  const total = Math.max(rank, db.raw.prepare('SELECT COUNT(*) AS n FROM staff WHERE guild_id=? AND points>0').get(guildId).n);
  return { lvl: staffLevel(st.points), rating: { avg: st.rating_count ? st.rating_sum / st.rating_count : 0, count: st.rating_count },
    messages: us.messages, voice: us.voice_seconds, rank, total, claims: st.claims, closed: st.closed };
}

async function staffCardPng(guild, user) {
  const s = db.getSettings(guild.id), member = guild.members.cache.get(user.id) || await guild.members.fetch(user.id).catch(() => null);
  return svgToPng(buildStaffSvg({
    name: member?.displayName || user.username, username: user.username, ...dataFor(guild.id, user.id),
    avatar: await toDataUri(user.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true })),
    bg: s.rank_bg ? await toDataUri(s.rank_bg) : null,
  }), 1100);
}

// كلمة التفعيل: «<الكلمة>» أو «<الكلمة> @إداري». للإدارة فقط.
async function handle(msg) {
  if (msg.author.bot || !msg.guild || !msg.member) return;
  const s = db.getSettings(msg.guild.id), trig = (s.staff_card_trigger || '').trim();
  if (!trig) return;
  const text = msg.content.trim();
  if (text !== trig && !text.startsWith(trig + ' ')) return;
  if (s.staff_card_channel && s.staff_card_channel !== msg.channelId) return;
  if (!isStaff(msg.member, s)) return;
  const target = msg.mentions.users.first() || msg.author;
  const tm = target.id === msg.author.id ? msg.member : await msg.guild.members.fetch(target.id).catch(() => null);
  if (!tm || !isStaff(tm, s)) return msg.reply({ content: '❌ هذا العضو مو من الإدارة.', allowedMentions: NOMENTION }).catch(() => {});
  try { await msg.reply({ files: [new AttachmentBuilder(await staffCardPng(msg.guild, target), { name: 'staff.png' })], allowedMentions: NOMENTION }); }
  catch (e) { console.warn('staff card:', e.message); }
}

// إعلان ارتقاء لفل الإدارة (يُستدعى بعد إضافة نقاط)
function announceLevelUp(guild, userId, oldPts, newPts) {
  const a = staffLevel(oldPts).level, b = staffLevel(newPts).level;
  if (b <= a) return;
  const s = db.getSettings(guild.id), ch = s.levelup_channel && guild.channels.cache.get(s.levelup_channel);
  ch?.send({ content: `🛡 مبروك <@${userId}> ارتقيت إلى **لفل إدارة ${b}**! 👑`, allowedMentions: { users: [userId] } }).catch(() => {});
}

module.exports = { buildStaffSvg, staffCardPng, handle, announceLevelUp, dataFor };
