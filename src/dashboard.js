const express = require('express');
const session = require('express-session');
const crypto = require('crypto');
const { ChannelType } = require('discord.js');
const db = require('./db');
const mod = require('./mod');
const protect = require('./protect');
const autoreply = require('./autoreply');
const T = require('./tickets');
const { commandInfo, parseAliases } = require('./commands');
const { fmtTime, pad, levelFromXp } = require('./utils');
const rewards = require('./rewards');
const { buildRankSvg, toDataUri } = require('./rankcard');
const { svgToPng } = require('./render');
const { unpack, toHtml, toText } = require('./transcript');
const { buildWelcomeSvg } = require('./welcomecard');
const welcome = require('./welcome');
const { lineSvg } = require('./line');
const staffcard = require('./staffcard');
const { staffLevel } = require('./utils');
const { NAMES, renderPng, IDS } = require('./emojis');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cleanUrl = v => { v = String(v || '').trim(); return /^https:\/\/\S{4,500}$/.test(v) ? v : ''; };
const cleanEmoji = v => { v = String(v || '').trim(); return /^<a?:\w{2,32}:\d{5,25}>$/.test(v) || (v.length <= 10 && /^\p{Extended_Pictographic}/u.test(v)) ? v : ''; };

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap');
:root{--bg:#0e1726;--panel:#15223a;--line:#25365a;--text:#e9eefb;--muted:#8ea0c4;--amber:#f5b942;--sky:#5aa9ff;--mint:#3ecf9b;--red:#e5484d}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.7 'IBM Plex Sans Arabic',system-ui,sans-serif}
a{color:var(--sky);text-decoration:none}
header{display:flex;justify-content:space-between;align-items:center;padding:14px 5vw;border-bottom:1px solid var(--line)}
header b{font-size:18px}main{padding:24px 5vw;max-width:1200px;margin:auto}
nav{display:flex;gap:6px;margin-bottom:22px;flex-wrap:wrap}
nav a{padding:7px 16px;border-radius:8px;color:var(--muted);border:1px solid transparent}
nav a.on{color:var(--text);border-color:var(--line);background:var(--panel)}
h2{font-size:17px;margin:0 0 12px}
.pulse{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));border:1px solid var(--line);border-radius:10px;overflow:hidden;margin-bottom:24px}
.pulse div{padding:16px;border-inline-start:1px solid var(--line)}.pulse div:first-child{border-inline-start:0}
.pulse strong{display:block;font-size:28px;line-height:1.2}.pulse span{color:var(--muted);font-size:13px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:20px;margin-bottom:24px}
section{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px;overflow-x:auto;margin-bottom:24px}
.grid section{margin-bottom:0}
table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:8px 6px;border-bottom:1px solid var(--line);white-space:nowrap;vertical-align:middle}
th{color:var(--muted);font-weight:400;font-size:13px}tr:last-child td{border-bottom:0}
small{color:var(--muted);white-space:normal}
.meter{display:inline-block;height:8px;border-radius:4px;background:var(--amber);vertical-align:middle;margin-inline-start:8px}
.tag{padding:2px 8px;border-radius:99px;font-size:12px;border:1px solid var(--line)}.open{color:var(--amber)}.closed{color:var(--muted)}.pending{color:var(--sky)}.rejected{color:var(--red)}
label{display:block;margin:10px 0 4px;color:var(--muted);font-size:13px}
select,input,textarea,button,.btn{width:100%;padding:9px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--text);font:inherit}
textarea{min-height:90px}
button,.btn{background:var(--sky);color:#06101f;font-weight:700;cursor:pointer;margin-top:16px;display:inline-block;text-align:center;width:auto;padding:9px 22px}
button.sm{margin:0;padding:3px 12px;font-size:13px}button.alt{background:transparent;color:var(--text)}button.del{background:var(--red);color:#fff}
form.row{display:inline-flex;gap:6px;align-items:center}form.row input{width:130px;padding:3px 8px;font-size:13px}
.two{display:grid;grid-template-columns:1fr 3fr;gap:10px}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
.prev{max-width:100%;border-radius:14px;border:1px solid var(--line)}.emo{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:12px}.emo div{text-align:center;font-size:12px;color:var(--muted)}.emo img{width:72px;height:72px;display:block;margin:0 auto 4px}
.empty{color:var(--muted);text-align:center;padding:40px 0}.ok{color:var(--mint)}.err{color:var(--red)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.cards a{display:block;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px;color:var(--text)}
@media(max-width:600px){.pulse div{border-inline-start:0;border-top:1px solid var(--line)}}`;

const TABS = [['', 'نظرة عامة'], ['/tickets', 'التذاكر'], ['/archive', 'الأرشيف'], ['/logs', 'السجلات'], ['/welcome', 'الترحيب'], ['/line', 'الخط'], ['/staff', 'بطاقة الإدارة'], ['/mod', 'الإشراف'], ['/protect', 'الحماية'], ['/auto', 'الرد التلقائي'], ['/voice', 'الرومات المؤقتة'], ['/levels', 'المستويات'], ['/commands', 'الأوامر والصلاحيات'], ['/settings', 'الإعدادات'], ['/emojis', 'الإيموجيات']];
const page = (title, body, user, gid, active = '') => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header><b>لوحة التحكم</b><span>${user ? `${esc(user.name)} • <a href="/logout">خروج</a>` : ''}</span></header><main>
${gid ? `<nav>${TABS.map(([p, n]) => `<a class="${p === active ? 'on' : ''}" href="/dashboard/${gid}${p}">${n}</a>`).join('')}</nav>` : ''}${body}</main></body></html>`;

module.exports = function startDashboard(client) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.urlencoded({ extended: true }));
  app.use(session({ secret: process.env.SESSION_SECRET || 'change-me', resave: false, saveUninitialized: false, cookie: { maxAge: 7 * 864e5, sameSite: 'lax' } }));

  const auth = (q, r, n) => (q.session.ok ? n() : r.redirect('/'));
  const access = (q, r, n) => {
    const guild = client.guilds.cache.get(q.params.id);
    if (!guild) return r.status(404).send(page('غير موجود', '<p class="empty">البوت مو موجود في هذا السيرفر.</p>', q.session.user));
    q.guild = guild; n();
  };
  const flash = q => (q.query.msg ? `<p class="${q.query.msg.includes('❌') ? 'err' : 'ok'}">${esc(q.query.msg)}</p>` : '');
  const back = (r, url, msg) => r.redirect(`${url}?msg=${encodeURIComponent(String(msg).replace(/<@!?(\d+)>/g, '$1'))}`);
  const nameOf = async (guild, ids) => {
    const list = [...new Set(ids.filter(Boolean))];
    if (list.length) await guild.members.fetch({ user: list }).catch(() => {});
    return id => esc(guild.members.cache.get(id)?.displayName || id || '—');
  };
  const opts = (items, cur) => `<option value="">— غير محدد —</option>${items.map(x => `<option value="${x.id}" ${x.id === cur ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}`;
  const lists = guild => ({
    cats: [...guild.channels.cache.filter(c => c.type === ChannelType.GuildCategory).values()],
    texts: [...guild.channels.cache.filter(c => c.type === ChannelType.GuildText).values()],
    roles: [...guild.roles.cache.filter(x => x.id !== guild.id).values()],
  });

  /* ───── دخول بكلمة سر فقط ───── */
  const tries = new Map();
  const loginPage = (err = '') => page('تسجيل الدخول', `<form method="post" action="/login" style="max-width:340px;margin:60px auto">
<h2>لوحة التحكم</h2>${err ? `<p class="err">${esc(err)}</p>` : ''}
<label>كلمة السر</label><input type="password" name="password" autocomplete="current-password" autofocus required>
<button>دخول</button></form>`);
  app.get('/', (q, r) => (q.session.ok ? r.redirect('/dashboard') : r.send(loginPage())));
  app.post('/login', (q, r) => {
    const pw = process.env.DASHBOARD_PASSWORD;
    if (!pw) return r.send(loginPage('❌ أضف DASHBOARD_PASSWORD في Environment أول.'));
    const t = tries.get(q.ip) || { n: 0, at: Date.now() };
    if (Date.now() - t.at > 600000) { t.n = 0; t.at = Date.now(); }
    if (t.n >= 5) return r.status(429).send(loginPage('❌ محاولات كثيرة، انتظر 10 دقائق.'));
    const hash = x => crypto.createHash('sha256').update(String(x || '')).digest();
    if (!crypto.timingSafeEqual(hash(q.body.password), hash(pw))) { t.n++; tries.set(q.ip, t); return r.send(loginPage('❌ كلمة السر غلط.')); }
    tries.delete(q.ip);
    q.session.regenerate(() => {
      q.session.ok = true;
      q.session.user = { id: process.env.DASHBOARD_USER_ID || null, name: 'المدير' };
      r.redirect('/dashboard');
    });
  });
  app.get('/logout', (q, r) => q.session.destroy(() => r.redirect('/')));
  app.get('/dashboard', auth, (q, r) => {
    const list = [...client.guilds.cache.values()];
    if (list.length === 1) return r.redirect(`/dashboard/${list[0].id}`);
    r.send(page('سيرفراتك', `<h2>اختر السيرفر</h2>${list.length ? `<div class="cards">${list.map(g => `<a href="/dashboard/${g.id}">${esc(g.name)}</a>`).join('')}</div>` : '<p class="empty">البوت مو في أي سيرفر بعد (أو لسا ما اتصل).</p>'}`, q.session.user));
  });

  /* ───── نظرة عامة ───── */
  app.get('/dashboard/:id', auth, access, async (q, r) => {
    const guild = q.guild, gid = guild.id, R = db.raw;
    const tk = Object.fromEntries(R.prepare('SELECT status, COUNT(*) n FROM tickets WHERE guild_id=? GROUP BY status').all(gid).map(x => [x.status, x.n]));
    const tot = R.prepare('SELECT COALESCE(SUM(messages),0) msgs, COALESCE(SUM(voice_seconds),0) vs FROM users WHERE guild_id=?').get(gid);
    const avg = R.prepare('SELECT AVG(rating) a FROM tickets WHERE guild_id=? AND rating IS NOT NULL').get(gid).a;
    const topChat = R.prepare('SELECT * FROM users WHERE guild_id=? AND messages>0 ORDER BY chat_xp DESC LIMIT 10').all(gid);
    const topVoice = R.prepare('SELECT * FROM users WHERE guild_id=? AND voice_seconds>0 ORDER BY voice_xp DESC LIMIT 10').all(gid);
    const staff = R.prepare(`SELECT s.*, COALESCE(u.messages,0) messages, COALESCE(u.voice_seconds,0) vs FROM staff s
      LEFT JOIN users u ON u.guild_id=s.guild_id AND u.user_id=s.user_id WHERE s.guild_id=? ORDER BY points DESC LIMIT 15`).all(gid);
    const nm = await nameOf(guild, [...topChat, ...topVoice, ...staff].map(x => x.user_id));
    const maxP = Math.max(1, ...staff.map(x => x.points));
    const rank = (rows, xp, last) => rows.length
      ? `<table><tr><th>#</th><th>العضو</th><th>اللفل</th><th>${last[0]}</th></tr>${rows.map((x, n) => `<tr><td>${n + 1}</td><td>${nm(x.user_id)}</td><td>${levelFromXp(x[xp]).level}</td><td>${last[1](x)}</td></tr>`).join('')}</table>`
      : '<p class="empty">ما فيه بيانات بعد.</p>';
    r.send(page(guild.name, `<h2>${esc(guild.name)}</h2>
<div class="pulse">
 <div><strong>${tk.open || 0}</strong><span>تذاكر مفتوحة</span></div><div><strong>${tk.closed || 0}</strong><span>تذاكر مغلقة</span></div>
 <div><strong>${avg ? avg.toFixed(1) : '—'}</strong><span>متوسط التقييم</span></div><div><strong>${tot.msgs}</strong><span>رسائل مسجلة</span></div>
 <div><strong>${fmtTime(tot.vs)}</strong><span>وقت الفويس</span></div></div>
<section><h2>👑 توب الإدارة</h2>${staff.length ? `<table><tr><th>#</th><th>الإداري</th><th>النقاط</th><th>مستلمة</th><th>مغلقة</th><th>تقييم</th><th>رسائل</th><th>فويس</th></tr>
${staff.map((x, n) => `<tr><td>${n + 1}</td><td>${nm(x.user_id)}</td><td>${x.points}<span class="meter" style="width:${Math.round(x.points / maxP * 90)}px"></span></td><td>${x.claims}</td><td>${x.closed}</td><td>${x.rating_count ? (x.rating_sum / x.rating_count).toFixed(1) : '—'}</td><td>${x.messages}</td><td>${fmtTime(x.vs)}</td></tr>`).join('')}</table>` : '<p class="empty">النقاط تبدأ تتسجل مع أول استلام تذكرة.</p>'}</section>
<div class="grid"><section><h2>💬 أعلى تفاعل شات</h2>${rank(topChat, 'chat_xp', ['الرسائل', x => x.messages])}</section>
<section><h2>🎙 أعلى تفاعل فويس</h2>${rank(topVoice, 'voice_xp', ['الوقت', x => fmtTime(x.voice_seconds)])}</section></div>`, q.session.user, gid, ''));
  });

  /* ───── التذاكر ───── */
  const STATUS = { pending: 'بانتظار القرار', open: 'مفتوحة', rejected: 'مرفوضة', closed: 'مغلقة' };
  app.get('/dashboard/:id/tickets', auth, access, async (q, r) => {
    const guild = q.guild, gid = guild.id, s = db.getSettings(gid), base = `/dashboard/${gid}/tickets`;
    const cats = db.getCats(gid), L = lists(guild), tr = db.getTransferRoles(gid), btns = [...db.getButtons(gid, 'panel'), ...db.getButtons(gid, 'ticket')];
    const tickets = db.raw.prepare("SELECT * FROM tickets WHERE guild_id=? ORDER BY (status='pending') DESC, (status='open') DESC, id DESC LIMIT 40").all(gid);
    const nm = await nameOf(guild, tickets.flatMap(t => [t.user_id, t.claimed_by]));
    const roleName = id => esc(guild.roles.cache.get(id)?.name || id);
    const warn = !s.request_channel || !s.staff_role ? `<p class="err">⚠️ لازم تحدد <b>روم الطلبات</b> و<b>رتبة الإدارة</b> من تبويب <a href="/dashboard/${gid}/settings">الإعدادات</a> عشان التذاكر تشتغل.</p>` : '';
    const rows = tickets.map(t => `<tr><td>${pad(t.id)}</td><td>${nm(t.user_id)}</td><td>${esc(t.category)}<br><small>${esc((t.problem || '').slice(0, 70))}</small></td><td>${nm(t.claimed_by)}</td>
<td><span class="tag ${t.status}">${STATUS[t.status] || t.status}</span></td><td>${t.rating ? t.rating + '/5' : '—'}</td><td>${
      t.status === 'pending' ? `<form class="row" method="post" action="${base}/${t.id}/accept"><button class="sm">قبول</button></form>
 <form class="row" method="post" action="${base}/${t.id}/reject"><input name="reason" placeholder="سبب الرفض"><button class="sm del">رفض</button></form>`
      : t.status === 'open' ? `<form class="row" method="post" action="${base}/${t.id}/close"><input name="reason" placeholder="سبب الإغلاق"><button class="sm del">إغلاق</button></form>
 ${t.channel_id ? `<a href="https://discord.com/channels/${gid}/${t.channel_id}" target="_blank" rel="noopener">فتح الروم</a>` : ''}` : ''}</td></tr>`).join('');
    r.send(page('التذاكر', `<h2>🎫 إدارة التذاكر</h2>${flash(q)}${warn}
<div class="grid">
<section><h2>لوحة التذاكر</h2><form method="post" action="${base}/panel">
 <label>الروم اللي تنرسل فيه اللوحة</label><select name="panel_channel">${opts(L.texts, s.panel_channel)}</select>
 <label>عنوان اللوحة</label><input name="panel_title" maxlength="100" value="${esc(s.panel_title || '')}" placeholder="🎫 مركز الدعم">
 <label>الوصف</label><textarea name="panel_desc" maxlength="1500">${esc(s.panel_desc || '')}</textarea>
 <label>صورة اللوحة (رابط https اختياري)</label><input name="panel_image" value="${esc(s.panel_image || '')}" placeholder="https://...">
 <label>طريقة فتح التذكرة</label><select name="panel_style"><option value="menu" ${s.panel_style !== 'buttons' ? 'selected' : ''}>قائمة منسدلة (اختيار القسم)</option><option value="buttons" ${s.panel_style === 'buttons' ? 'selected' : ''}>أزرار (زر لكل قسم)</option></select>
 <button name="action" value="save" class="alt">حفظ</button> <button name="action" value="send">حفظ وإرسال اللوحة</button></form></section>
<section><h2>أقسام التذاكر</h2><table>${cats.map(c => `<tr><td>${esc(c.emoji)} ${esc(c.label)}</td><td><form class="row" method="post" action="${base}/cats/${c.id}/delete"><button class="sm del">حذف</button></form></td></tr>`).join('')}</table>
 <form method="post" action="${base}/cats"><div class="two"><div><label>إيموجي</label><input name="emoji" maxlength="40" placeholder="🛠"></div><div><label>اسم القسم</label><input name="label" maxlength="80" required></div></div>
 <button>إضافة قسم</button></form><small>بعد أي تعديل اضغط «حفظ وإرسال اللوحة» لتحديث القائمة في ديسكورد.</small></section></div>
<div class="grid">
<section><h2>رسالة القبول داخل التذكرة</h2><form method="post" action="${base}/accept-msg">
 <label>العنوان</label><input name="accept_title" maxlength="200" value="${esc(s.accept_title || '')}" placeholder="تم قبول تذكرتك">
 <label>النص</label><textarea name="accept_desc" maxlength="1500" placeholder="أهلاً {user}، تم قبول تذكرتك من قبل {staff}">${esc(s.accept_desc || '')}</textarea>
 <label>الصورة (رابط https، فاضي = بدون صورة)</label><input name="accept_image" value="${esc(s.accept_image || '')}" placeholder="https://...">
 <small>المتغيرات: <b>{user}</b> العضو • <b>{staff}</b> الإداري • <b>{ticket}</b> رقم التذكرة</small><br><button>حفظ</button></form></section>
<section><h2>رتب التحويل</h2><small>الرتب اللي يقدر الإداري يحوّل لها التذكرة من زر «تحويل التذكرة».</small>
 <table>${tr.map(id => `<tr><td>${roleName(id)}</td><td><form class="row" method="post" action="${base}/transfer/${id}/delete"><button class="sm del">حذف</button></form></td></tr>`).join('') || '<tr><td><small>ما أضفت رتب بعد.</small></td></tr>'}</table>
 <form method="post" action="${base}/transfer"><label>إضافة رتبة</label><select name="role">${opts(L.roles, '')}</select><button>إضافة</button></form></section></div>
<section><h2>🔘 أزرار مخصصة</h2><small>تظهر تحت اللوحة (مكان: اللوحة) أو داخل التذكرة بعد القبول (مكان: التذكرة). حد أقصى 10 لكل مكان. بعد التعديل أعد إرسال اللوحة.</small>
 ${btns.length ? `<table><tr><th>المكان</th><th>الزر</th><th>النوع</th><th>المحتوى</th><th></th></tr>${btns.map(b => `<tr><td>${b.place === 'panel' ? 'اللوحة' : 'التذكرة'}</td><td>${esc(b.emoji)} ${esc(b.label)}</td><td>${b.kind === 'link' ? 'رابط' : 'رد'}</td><td><small>${esc(b.value.slice(0, 60))}</small></td>
 <td><form class="row" method="post" action="${base}/buttons/${b.id}/delete"><button class="sm del">حذف</button></form></td></tr>`).join('')}</table>` : ''}
 <form method="post" action="${base}/buttons"><div class="grid" style="margin:0">
 <div><label>المكان</label><select name="place"><option value="panel">تحت لوحة التذاكر</option><option value="ticket">داخل التذكرة</option></select>
 <label>النص</label><input name="label" maxlength="80" required><label>إيموجي (اختياري)</label><input name="emoji" maxlength="40"></div>
 <div><label>اللون</label><select name="style"><option value="blue">أزرق</option><option value="gray">رمادي</option><option value="green">أخضر</option><option value="red">أحمر</option></select>
 <label>النوع</label><select name="kind"><option value="reply">رد خاص عند الضغط</option><option value="link">رابط</option></select>
 <label>الرابط أو نص الرد</label><textarea name="value" maxlength="1500" required></textarea></div></div><button>إضافة زر</button></form></section>
<section><h2>التذاكر</h2>${tickets.length ? `<table><tr><th>#</th><th>العضو</th><th>القسم والمشكلة</th><th>المسؤول</th><th>الحالة</th><th>تقييم</th><th>إجراءات</th></tr>${rows}</table>` : '<p class="empty">ما فيه تذاكر بعد.</p>'}
<small>القبول/الرفض من الداشبورد ينحسب باسم حسابك (يحتاج DASHBOARD_USER_ID).</small></section>`, q.session.user, gid, '/tickets'));
  });

  const tb = q => `/dashboard/${q.guild.id}/tickets`;
  app.post('/dashboard/:id/tickets/panel', auth, access, async (q, r) => {
    const g = q.guild, chId = String(q.body.panel_channel || ''), ch = g.channels.cache.get(chId), okCh = ch?.type === ChannelType.GuildText;
    db.setSetting(g.id, 'panel_channel', okCh ? chId : null);
    db.setSetting(g.id, 'panel_title', String(q.body.panel_title || '').slice(0, 100));
    db.setSetting(g.id, 'panel_desc', String(q.body.panel_desc || '').slice(0, 1500));
    db.setSetting(g.id, 'panel_image', cleanUrl(q.body.panel_image));
    db.setSetting(g.id, 'panel_style', q.body.panel_style === 'buttons' ? 'buttons' : 'menu');
    let msg = '✅ تم حفظ إعدادات اللوحة.';
    if (q.body.action === 'send') {
      if (!okCh) msg = '❌ اختر روم نصي أولاً.';
      else try { await T.sendPanelTo(g, ch); msg = `✅ تم إرسال اللوحة إلى #${ch.name}`; } catch (e) { msg = `❌ تعذر الإرسال: ${e.message}`; }
    }
    back(r, tb(q), msg);
  });
  app.post('/dashboard/:id/tickets/cats', auth, access, (q, r) => {
    const gid = q.guild.id, label = String(q.body.label || '').trim().slice(0, 80), emoji = cleanEmoji(q.body.emoji);
    if (!label) return back(r, tb(q), '❌ اكتب اسم القسم.');
    if (db.getCats(gid).length >= 25) return back(r, tb(q), '❌ الحد الأقصى 25 قسم.');
    db.raw.prepare('INSERT INTO ticket_cats(guild_id,emoji,label) VALUES(?,?,?)').run(gid, emoji, label);
    back(r, tb(q), '✅ تمت إضافة القسم.');
  });
  app.post('/dashboard/:id/tickets/cats/:cid/delete', auth, access, (q, r) => {
    if (db.getCats(q.guild.id).length <= 1) return back(r, tb(q), '❌ لازم يبقى قسم واحد على الأقل.');
    db.raw.prepare('DELETE FROM ticket_cats WHERE id=? AND guild_id=?').run(q.params.cid, q.guild.id);
    back(r, tb(q), '✅ تم حذف القسم.');
  });
  app.post('/dashboard/:id/tickets/accept-msg', auth, access, (q, r) => {
    const g = q.guild.id;
    db.setSetting(g, 'accept_title', String(q.body.accept_title || '').slice(0, 200));
    db.setSetting(g, 'accept_desc', String(q.body.accept_desc || '').slice(0, 1500));
    db.setSetting(g, 'accept_image', cleanUrl(q.body.accept_image));
    back(r, tb(q), '✅ تم حفظ رسالة القبول.');
  });
  app.post('/dashboard/:id/tickets/transfer', auth, access, (q, r) => {
    const role = String(q.body.role || '');
    if (!q.guild.roles.cache.has(role)) return back(r, tb(q), '❌ اختر رتبة.');
    db.raw.prepare('INSERT OR IGNORE INTO transfer_roles(guild_id,role_id) VALUES(?,?)').run(q.guild.id, role);
    back(r, tb(q), '✅ تمت إضافة رتبة التحويل.');
  });
  app.post('/dashboard/:id/tickets/transfer/:rid/delete', auth, access, (q, r) => {
    db.raw.prepare('DELETE FROM transfer_roles WHERE guild_id=? AND role_id=?').run(q.guild.id, q.params.rid);
    back(r, tb(q), '✅ تم حذف رتبة التحويل.');
  });
  app.post('/dashboard/:id/tickets/buttons', auth, access, (q, r) => {
    const gid = q.guild.id, place = q.body.place === 'ticket' ? 'ticket' : 'panel', kind = q.body.kind === 'link' ? 'link' : 'reply';
    const label = String(q.body.label || '').trim().slice(0, 80), style = ['blue', 'gray', 'green', 'red'].includes(q.body.style) ? q.body.style : 'gray';
    const value = kind === 'link' ? cleanUrl(q.body.value) : String(q.body.value || '').trim().slice(0, 1500);
    if (!label || !value) return back(r, tb(q), kind === 'link' ? '❌ الرابط لازم يبدأ بـ https://' : '❌ اكتب النص.');
    if (db.getButtons(gid, place).length >= 10) return back(r, tb(q), '❌ الحد الأقصى 10 أزرار لكل مكان.');
    db.raw.prepare('INSERT INTO custom_buttons(guild_id,place,label,emoji,style,kind,value) VALUES(?,?,?,?,?,?,?)').run(gid, place, label, cleanEmoji(q.body.emoji), style, kind, value);
    back(r, tb(q), '✅ تمت إضافة الزر. أعد إرسال اللوحة عشان يظهر.');
  });
  app.post('/dashboard/:id/tickets/buttons/:bid/delete', auth, access, (q, r) => {
    db.raw.prepare('DELETE FROM custom_buttons WHERE id=? AND guild_id=?').run(q.params.bid, q.guild.id);
    back(r, tb(q), '✅ تم حذف الزر. أعد إرسال اللوحة.');
  });
  const ownTicket = q => { const t = db.getTicket(Number(q.params.tid)); return t && t.guild_id === q.guild.id ? t : null; };
  const needUser = (q, r) => { if (q.session.user.id) return false; back(r, tb(q), '❌ أضف DASHBOARD_USER_ID (آيدي حسابك في ديسكورد) في Environment.'); return true; };
  app.post('/dashboard/:id/tickets/:tid/accept', auth, access, async (q, r) => {
    const t = ownTicket(q); if (!t) return back(r, tb(q), '❌ التذكرة غير موجودة.'); if (needUser(q, r)) return;
    back(r, tb(q), (await T.acceptCore(client, t.id, q.session.user.id)).msg);
  });
  app.post('/dashboard/:id/tickets/:tid/reject', auth, access, async (q, r) => {
    const t = ownTicket(q); if (!t) return back(r, tb(q), '❌ التذكرة غير موجودة.'); if (needUser(q, r)) return;
    back(r, tb(q), (await T.rejectCore(client, t.id, q.session.user.id, String(q.body.reason || '').slice(0, 300))).msg);
  });
  app.post('/dashboard/:id/tickets/:tid/close', auth, access, async (q, r) => {
    const t = ownTicket(q); if (!t) return back(r, tb(q), '❌ التذكرة غير موجودة.');
    back(r, tb(q), (await T.closeCore(client, t.id, { id: q.session.user.id || client.user.id }, String(q.body.reason || '').slice(0, 500) || 'أُغلقت من الداشبورد', !!q.session.user.id)).msg);
  });

  /* ───── المستويات ───── */
  const KINDS = { chat: '💬 لفل الشات (للأعضاء)', voice: '🎙 لفل الفويس (للأعضاء)', staff: '🛡 لفل الإدارة (حسب النقاط)' };
  app.get('/dashboard/:id/levels', auth, access, (q, r) => {
    const guild = q.guild, gid = guild.id, s = db.getSettings(gid), L = lists(guild), all = db.getRewards(gid), base = `/dashboard/${gid}/levels`;
    const roleName = id => esc(guild.roles.cache.get(id)?.name || id);
    const sec = kind => { const rows = all.filter(x => x.kind === kind); return `<section><h2>${KINDS[kind]}</h2>${rows.length
      ? `<table><tr><th>${kind === 'staff' ? 'النقاط المطلوبة' : 'اللفل المطلوب'}</th><th>الرتبة</th><th></th></tr>${rows.map(x => `<tr><td>${x.level}</td><td>${roleName(x.role_id)}</td><td><form class="row" method="post" action="${base}/reward/${x.id}/delete"><button class="sm del">حذف</button></form></td></tr>`).join('')}</table>`
      : '<p class="empty" style="padding:14px 0">ما فيه رتب بعد.</p>'}
 <form method="post" action="${base}/reward"><input type="hidden" name="kind" value="${kind}"><div class="two"><div><label>${kind === 'staff' ? 'النقاط' : 'اللفل'}</label><input name="level" type="number" min="1" max="100000" required></div>
 <div><label>الرتبة</label><select name="role">${opts(L.roles, '')}</select></div></div><button>إضافة</button></form></section>`; };
    r.send(page('المستويات', `<h2>⭐ المستويات والرتب</h2>${flash(q)}
<section><h2>كرت اللفل (أمر /rank)</h2><img class="prev" src="${base}/preview.png?${Date.now()}" alt="معاينة الكرت">
 <form method="post" action="${base}/bg"><label>صورة خلفية للكرت (رابط https، فاضي = الخلفية الافتراضية)</label><input name="rank_bg" value="${esc(s.rank_bg || '')}" placeholder="https://..."><button>حفظ</button></form></section>
<div class="grid">${sec('chat')}${sec('voice')}</div>${sec('staff')}
<section><small>العضو ياخذ أعلى رتبة وصلها، وتنشال الرتب الأقل من نفس النوع. لازم رتبة البوت تكون أعلى من رتب المكافآت. لفل الإدارة يُحسب من نقاط استلام التذاكر.</small>
 <form method="post" action="${base}/sync"><button class="alt">تطبيق الرتب على الجميع الحين</button></form></section>`, q.session.user, gid, '/levels'));
  });
  app.get('/dashboard/:id/levels/preview.png', auth, access, async (q, r) => {
    try {
      const s = db.getSettings(q.guild.id);
      const png = svgToPng(buildRankSvg({ name: 'اسم العضو', username: 'member', staff: false, avatar: null, bg: s.rank_bg ? await toDataUri(s.rank_bg) : null,
        chat: { level: 12, current: 740, needed: 1220, rank: 3 }, voice: { level: 5, current: 120, needed: 475, rank: 14 } }), 1100);
      r.type('png').send(png);
    } catch (e) { console.error(e); r.status(500).send('تعذر إنشاء المعاينة'); }
  });
  app.post('/dashboard/:id/levels/bg', auth, access, (q, r) => {
    db.setSetting(q.guild.id, 'rank_bg', cleanUrl(q.body.rank_bg));
    back(r, `/dashboard/${q.guild.id}/levels`, '✅ تم حفظ الخلفية.');
  });
  app.post('/dashboard/:id/levels/reward', auth, access, (q, r) => {
    const g = q.guild, kind = ['chat', 'voice', 'staff'].includes(q.body.kind) ? q.body.kind : null, level = parseInt(q.body.level), role = String(q.body.role || '');
    if (!kind || !(level >= 1) || !g.roles.cache.has(role)) return back(r, `/dashboard/${g.id}/levels`, '❌ تأكد من الرقم والرتبة.');
    db.raw.prepare('INSERT INTO level_rewards(guild_id,kind,level,role_id) VALUES(?,?,?,?)').run(g.id, kind, level, role);
    back(r, `/dashboard/${g.id}/levels`, '✅ تمت إضافة الرتبة.');
  });
  app.post('/dashboard/:id/levels/reward/:rid/delete', auth, access, (q, r) => {
    db.raw.prepare('DELETE FROM level_rewards WHERE id=? AND guild_id=?').run(q.params.rid, q.guild.id);
    back(r, `/dashboard/${q.guild.id}/levels`, '✅ تم الحذف.');
  });
  app.post('/dashboard/:id/levels/sync', auth, access, (q, r) => {
    const g = q.guild, users = db.raw.prepare('SELECT * FROM users WHERE guild_id=?').all(g.id), staff = db.raw.prepare('SELECT * FROM staff WHERE guild_id=?').all(g.id);
    (async () => {
      for (const u of users) { await rewards.syncRoles(g, u.user_id, 'chat', levelFromXp(u.chat_xp).level); await rewards.syncRoles(g, u.user_id, 'voice', levelFromXp(u.voice_xp).level); await sleep(300); }
      for (const x of staff) { await rewards.syncRoles(g, x.user_id, 'staff', x.points); await sleep(300); }
      console.log(`✅ انتهى تطبيق الرتب في ${g.name}`);
    })();
    back(r, `/dashboard/${g.id}/levels`, '✅ بدأ تطبيق الرتب على الجميع في الخلفية.');
  });

  /* ───── الإيموجيات ───── */
  app.get('/dashboard/:id/emojis', auth, access, (q, r) => {
    const gid = q.guild.id;
    r.send(page('الإيموجيات', `<h2>🎨 الإيموجيات المخصصة</h2>${flash(q)}
<section><p>${Object.keys(IDS).length} من ${NAMES.length} مرفوعة للبوت. البوت يستخدمها تلقائياً في الأزرار والرسائل (وتقدر تستخدم نفس الأسماء بالأمر <b>/emojis</b>).</p>
<div class="emo">${NAMES.map(n => `<div><img src="/dashboard/${gid}/emoji/${n}.png" alt="${n}">sh_${n}</div>`).join('')}</div>
<form method="post" action="/dashboard/${gid}/emojis/install"><button>رفع / تحديث الإيموجيات للبوت</button></form>
<small>تقدر تحفظ أي صورة (اضغط عليها مطولاً) وترفعها كإيموجي في سيرفرك من إعدادات السيرفر.</small></section>`, q.session.user, gid, '/emojis'));
  });
  app.get('/dashboard/:id/emoji/:file', auth, access, (q, r) => {
    const n = String(q.params.file).replace(/\.png$/, '');
    if (!NAMES.includes(n)) return r.sendStatus(404);
    r.set('Cache-Control', 'public, max-age=86400').type('png').send(renderPng(n));
  });
  app.post('/dashboard/:id/emojis/install', auth, access, async (q, r) => {
    const res = await require('./emojis').ensureEmojis(client);
    back(r, `/dashboard/${q.guild.id}/emojis`, res.error ? `❌ ${res.error}` : `✅ جاهزة ${res.ok}/${res.total}`);
  });

  /* ───── الأوامر: اختصارات + رتبة لكل أمر ───── */
  app.get('/dashboard/:id/commands', auth, access, (q, r) => {
    const guild = q.guild, gid = guild.id, s = db.getSettings(gid), L = lists(guild);
    const rows = commandInfo.map(c => { const cfg = db.getCmd(gid, c.name) || {}; return `<tr>
<td><b>/${c.name}</b><br><small>${esc(c.desc)}</small></td><td>${esc(c.req)}</td>
<td><input name="alias_${c.name}" value="${esc(cfg.aliases || '')}" placeholder="مثال: b, حظر"></td>
<td><select name="role_${c.name}">${opts(L.roles, cfg.role_id)}</select></td></tr>`; }).join('');
    r.send(page('الأوامر', `<h2>⌨️ الأوامر والصلاحيات</h2>${flash(q)}
<form method="post" action="/dashboard/${gid}/commands"><section>
<div class="two"><div><label>بريفكس الأوامر</label><input name="prefix" maxlength="3" value="${esc(s.prefix || '!')}"></div>
<div><small>الاختصار يشتغل كسلاش (مثال <b>/b</b>) وكبريفكس (مثال <b>!b @عضو السبب</b>). أوامر البريفكس: warn / timeout / kick / ban / clear. افصل الاختصارات بفاصلة. الأدمن يقدر يستخدم كل الأوامر دائماً.</small></div></div></section>
<section><table><tr><th>الأمر</th><th>الافتراضي</th><th>الاختصارات</th><th>الرتبة المسموحة</th></tr>${rows}</table>
<small>إذا حددت رتبة للأمر، فقط أصحاب هذي الرتبة (والأدمن) يقدرون يستخدمونه. وإذا تركتها «غير محدد» يرجع للصلاحية الافتراضية.</small><br>
<button>حفظ وتحديث الأوامر</button></section></form>`, q.session.user, gid, '/commands'));
  });
  app.post('/dashboard/:id/commands', auth, access, async (q, r) => {
    const g = q.guild, seen = new Set(commandInfo.map(c => c.name)), rejected = [];
    for (const c of commandInfo) {
      const ok = [];
      for (const a of parseAliases(q.body[`alias_${c.name}`])) {
        if (seen.has(a) || !/^[\p{L}\p{N}_-]{1,32}$/u.test(a)) { rejected.push(a); continue; }
        seen.add(a); ok.push(a);
      }
      const role = String(q.body[`role_${c.name}`] || '');
      db.setCmd(g.id, c.name, ok.join(','), g.roles.cache.has(role) ? role : null);
    }
    db.setSetting(g.id, 'prefix', String(q.body.prefix || '').trim().slice(0, 3) || '!');
    await client.registerGuild(g);
    back(r, `/dashboard/${g.id}/commands`, rejected.length ? `✅ تم الحفظ. اختصارات مرفوضة (مكررة أو غير صالحة): ${rejected.join('، ')}` : '✅ تم الحفظ وتحديث أوامر السلاش.');
  });

  /* ───── الإعدادات ───── */
  const FIELDS = [
    ['request_channel', 'روم طلبات التذاكر (قبول / رفض)', 'texts'], ['ticket_category', 'كاتيجوري التذاكر', 'cats'], ['staff_role', 'رتبة الإدارة (تستلم التذاكر)', 'roles'], ['senior_role', 'رتبة الإدارة العليا', 'roles'],
    ['log_channel', 'روم لوق التذاكر', 'texts'], ['mod_log_channel', 'روم لوق الإشراف (تحذير / باند / تايم أوت)', 'texts'], ['levelup_channel', 'روم إعلانات اللفل', 'texts'],
  ];
  app.get('/dashboard/:id/settings', auth, access, (q, r) => {
    const gid = q.guild.id, s = db.getSettings(gid), L = lists(q.guild);
    r.send(page('الإعدادات', `<h2>⚙️ الإعدادات</h2>${flash(q)}<section><form method="post" action="/dashboard/${gid}/settings">
${FIELDS.map(([k, n, t]) => `<label>${n}</label><select name="${k}">${opts(L[t], s[k])}</select>`).join('')}<button>حفظ الإعدادات</button></form></section>`, q.session.user, gid, '/settings'));
  });
  app.post('/dashboard/:id/settings', auth, access, (q, r) => {
    const g = q.guild, ch = id => g.channels.cache.get(id)?.type;
    const valid = { cats: v => ch(v) === ChannelType.GuildCategory, texts: v => ch(v) === ChannelType.GuildText, roles: v => g.roles.cache.has(v) };
    for (const [k, , t] of FIELDS) { const v = String(q.body[k] || ''); db.setSetting(g.id, k, v && valid[t](v) ? v : null); }
    back(r, `/dashboard/${g.id}/settings`, '✅ تم حفظ الإعدادات.');
  });


  /* ───── أرشيف التذاكر ───── */
  const ab = q => `/dashboard/${q.guild.id}/archive`;
  app.get('/dashboard/:id/archive', auth, access, async (q, r) => {
    const guild = q.guild, gid = guild.id, term = String(q.query.q || '').trim().slice(0, 30);
    const rows = db.raw.prepare(`SELECT t.*, a.messages AS msgs FROM tickets t LEFT JOIN ticket_archive a ON a.ticket_id=t.id
      WHERE t.guild_id=? AND t.status IN ('closed','rejected') ${term ? 'AND (t.id=? OR t.user_id=? OR t.claimed_by=?)' : ''} ORDER BY t.id DESC LIMIT 100`)
      .all(...(term ? [gid, Number(term) || -1, term, term] : [gid]));
    const nm = await nameOf(guild, rows.flatMap(t => [t.user_id, t.claimed_by]));
    const d = ms => (ms ? new Date(ms).toISOString().replace('T', ' ').slice(0, 16) : '—');
    r.send(page('الأرشيف', `<h2>📁 أرشيف التذاكر</h2>${flash(q)}
<section><form method="get" action="${ab(q)}" style="display:flex;gap:8px;align-items:end"><div style="flex:1"><label>بحث (رقم التذكرة أو آيدي العضو أو الإداري)</label><input name="q" value="${esc(term)}"></div><button style="margin:0">بحث</button></form></section>
<section>${rows.length ? `<table><tr><th>#</th><th>العضو</th><th>القسم</th><th>المسؤول</th><th>الحالة</th><th>الرسائل</th><th>أُغلقت</th><th>تقييم</th><th></th></tr>${rows.map(t => `<tr><td>${pad(t.id)}</td><td>${nm(t.user_id)}</td><td>${esc(t.category)}</td><td>${nm(t.claimed_by)}</td>
<td><span class="tag ${t.status}">${STATUS[t.status] || t.status}</span></td><td>${t.msgs ?? '—'}</td><td>${d(t.closed_at)}</td><td>${t.rating ? t.rating + '/5' : '—'}</td>
<td>${t.msgs != null ? `<a href="${ab(q)}/${t.id}" target="_blank" rel="noopener">عرض</a> • <a href="${ab(q)}/${t.id}/download">HTML</a> • <a href="${ab(q)}/${t.id}/download?type=txt">TXT</a>` : `<small>${t.status === 'rejected' ? esc(t.close_reason || 'مرفوض') : 'بدون محادثة'}</small>`}</td></tr>`).join('')}</table>` : '<p class="empty">ما فيه تذاكر مؤرشفة.</p>'}
<small>أي تذكرة تنغلق تنحفظ محادثتها كاملة هنا تلقائياً (حتى بعد حذف الروم). آخر 100 تذكرة.</small></section>`, q.session.user, gid, '/archive'));
  });
  const archiveFor = async q => {
    const t = db.getTicket(Number(q.params.tid)), a = t && t.guild_id === q.guild.id ? db.getArchive(t.id) : null;
    if (!a) return null;
    const msgs = unpack(a.data), un = async id => (id ? (await client.users.fetch(id).catch(() => null))?.username || id : null);
    const d = ms => (ms ? new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '—');
    return { t, msgs, meta: { id: pad(t.id), guild: q.guild.name, category: t.category, owner: await un(t.user_id), handler: await un(t.claimed_by), closer: null,
      reason: t.close_reason, problem: t.problem, opened: d(t.created_at), closed: d(t.closed_at) } };
  };
  app.get('/dashboard/:id/archive/:tid', auth, access, async (q, r) => {
    const x = await archiveFor(q); if (!x) return r.status(404).send('الأرشيف غير موجود');
    r.set('Content-Security-Policy', "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'").type('html').send(toHtml(x.meta, x.msgs));
  });
  app.get('/dashboard/:id/archive/:tid/download', auth, access, async (q, r) => {
    const x = await archiveFor(q); if (!x) return r.status(404).send('الأرشيف غير موجود');
    const txt = q.query.type === 'txt';
    r.set('Content-Disposition', `attachment; filename="ticket-${pad(x.t.id)}.${txt ? 'txt' : 'html'}"`).type(txt ? 'text/plain; charset=utf-8' : 'html').send(txt ? toText(x.msgs) : toHtml(x.meta, x.msgs));
  });

  /* ───── السجلات ───── */
  const LOG_FIELDS = [
    ['ticket_log_channel', '🎫 لوق التذاكر (طلب / قبول / رفض / استدعاء / تحويل / إغلاق / تقييم)'], ['archive_channel', '📁 روم أرشيف التذاكر (ملف المحادثة كاملة HTML + TXT)'],
    ['log_members', '👥 لوق الأعضاء (دخول / خروج / طرد)'], ['log_messages', '💬 لوق الرسائل (حذف / تعديل / حذف جماعي)'], ['log_voice', '🎙 لوق الفويس (دخول / خروج / انتقال)'],
    ['log_roles', '🎭 لوق الرتب والأسماء (إضافة وإزالة رتب / تغيير اسم)'], ['log_server', '🛠 لوق السيرفر (إنشاء وحذف وتعديل الرومات والرتب)'], ['mod_log_channel', '🔨 لوق الإشراف (تحذير / باند / تايم أوت + الحظر اليدوي)'],
  ];
  app.get('/dashboard/:id/logs', auth, access, (q, r) => {
    const gid = q.guild.id, s = db.getSettings(gid), L = lists(q.guild);
    r.send(page('السجلات', `<h2>📜 السجلات</h2>${flash(q)}
<section><form method="post" action="/dashboard/${gid}/logs">${LOG_FIELDS.map(([k, n]) => `<label>${n}</label><select name="${k}">${opts(L.texts, s[k])}</select>`).join('')}<button>حفظ</button></form>
<small>كل نوع له روم مستقل، وإذا تركته «غير محدد» ما ينسجل. لوق التذاكر لو تركته فاضي يرجع لـ«روم لوق التذاكر» القديم في الإعدادات. لمعرفة «بواسطة مين» في السجلات لازم للبوت صلاحية View Audit Log (أو Administrator).</small></section>`, q.session.user, gid, '/logs'));
  });
  app.post('/dashboard/:id/logs', auth, access, (q, r) => {
    const g = q.guild;
    for (const [k] of LOG_FIELDS) { const v = String(q.body[k] || ''); db.setSetting(g.id, k, v && g.channels.cache.get(v)?.type === ChannelType.GuildText ? v : null); }
    back(r, `/dashboard/${g.id}/logs`, '✅ تم حفظ السجلات.');
  });

  /* ───── الترحيب ───── */
  const ck = (v, name, label) => `<label style="display:flex;gap:8px;align-items:center;margin:8px 0;color:var(--text)"><input type="checkbox" name="${name}" value="1" style="width:auto" ${welcome.on(v) ? 'checked' : ''}> ${label}</label>`;
  app.get('/dashboard/:id/welcome', auth, access, (q, r) => {
    const gid = q.guild.id, s = db.getSettings(gid), L = lists(q.guild), base = `/dashboard/${gid}/welcome`, mode = s.welcome_image_mode || 'card';
    r.send(page('الترحيب', `<h2>👋 الترحيب بالأعضاء</h2>${flash(q)}
<section><h2>معاينة الكرت</h2>${mode === 'card' ? `<img class="prev" src="${base}/preview.png?${Date.now()}" alt="معاينة">` : mode === 'custom' && s.welcome_bg ? `<img class="prev" src="${esc(s.welcome_bg)}" alt="صورتك" style="max-height:320px">` : '<p class="empty" style="padding:14px 0">الترحيب بدون صورة.</p>'}</section>
<section><form method="post" action="${base}">
 <label>روم الترحيب (فاضي = بدون ترحيب)</label><select name="welcome_channel">${opts(L.texts, s.welcome_channel)}</select>
 <label>رسالة الترحيب (اكتب اللي تبيه)</label><textarea name="welcome_msg" maxlength="1500" placeholder="${esc(welcome.DEFAULT_MSG)}">${esc(s.welcome_msg || '')}</textarea>
 <small>المتغيرات: <b>{user}</b> العضو • <b>{name}</b> اسمه بدون منشن • <b>{server}</b> اسم السيرفر • <b>{count}</b> رقمه</small>
 ${ck(s.welcome_mention, 'welcome_mention', 'منشن العضو (يوصله إشعار). إذا طفيته يظهر اسمه بدون منشن')}
 <label>الصورة</label><select name="welcome_image_mode">
  <option value="card" ${mode === 'card' ? 'selected' : ''}>كرت الشعار (أفاتار + اسم + رقم)</option>
  <option value="custom" ${mode === 'custom' ? 'selected' : ''}>صورتي الخاصة (الرابط تحت)</option>
  <option value="none" ${mode === 'none' ? 'selected' : ''}>بدون صورة</option></select>
 <label>رابط الصورة (https) — خلفية للكرت، أو هي الصورة نفسها إذا اخترت «صورتي الخاصة»</label><input name="welcome_bg" value="${esc(s.welcome_bg || '')}" placeholder="https://...">
 <div class="two"><div><label>عنوان الكرت</label><input name="welcome_title" maxlength="24" value="${esc(s.welcome_title || '')}" placeholder="أهلاً بك"></div><div><small>تحدد اللي يظهر على الكرت:</small>
 ${ck(s.welcome_name, 'welcome_name', 'اسم العضو على الكرت')}${ck(s.welcome_count, 'welcome_count', 'رقم العضو على الكرت')}</div></div>
 <label>رتبة تلقائية للعضو الجديد (اختياري)</label><select name="welcome_role">${opts(L.roles, s.welcome_role)}</select>
 <button>حفظ</button></form>
 <form method="post" action="${base}/test"><button class="alt">إرسال ترحيب تجريبي (باسم البوت)</button></form></section>`, q.session.user, gid, '/welcome'));
  });
  app.get('/dashboard/:id/welcome/preview.png', auth, access, async (q, r) => {
    try {
      const s = db.getSettings(q.guild.id);
      r.type('png').send(svgToPng(buildWelcomeSvg({ name: 'اسم العضو', count: q.guild.memberCount, server: q.guild.name, title: s.welcome_title, showName: welcome.on(s.welcome_name), showCount: welcome.on(s.welcome_count),
        avatar: null, bg: s.welcome_bg ? await toDataUri(s.welcome_bg) : null }), 1100));
    } catch (e) { console.error(e); r.status(500).send('تعذر إنشاء المعاينة'); }
  });
  app.post('/dashboard/:id/welcome', auth, access, (q, r) => {
    const g = q.guild, ch = String(q.body.welcome_channel || ''), role = String(q.body.welcome_role || ''), flag = k => (q.body[k] === '1' ? '1' : '0');
    db.setSetting(g.id, 'welcome_channel', g.channels.cache.get(ch)?.type === ChannelType.GuildText ? ch : null);
    db.setSetting(g.id, 'welcome_msg', String(q.body.welcome_msg || '').slice(0, 1500));
    db.setSetting(g.id, 'welcome_bg', cleanUrl(q.body.welcome_bg));
    db.setSetting(g.id, 'welcome_role', g.roles.cache.has(role) ? role : null);
    db.setSetting(g.id, 'welcome_title', String(q.body.welcome_title || '').trim().slice(0, 24));
    db.setSetting(g.id, 'welcome_image_mode', ['card', 'custom', 'none'].includes(q.body.welcome_image_mode) ? q.body.welcome_image_mode : 'card');
    for (const k of ['welcome_mention', 'welcome_name', 'welcome_count']) db.setSetting(g.id, k, flag(k));
    back(r, `/dashboard/${g.id}/welcome`, '✅ تم حفظ إعدادات الترحيب.');
  });
  app.post('/dashboard/:id/welcome/test', auth, access, async (q, r) => {
    try { back(r, `/dashboard/${q.guild.id}/welcome`, (await welcome.sendWelcome(q.guild.members.me || await q.guild.members.fetchMe())).msg); }
    catch (e) { back(r, `/dashboard/${q.guild.id}/welcome`, `❌ ${e.message}`); }
  });


  /* ───── نظام الخط ───── */
  app.get('/dashboard/:id/line', auth, access, (q, r) => {
    const gid = q.guild.id, s = db.getSettings(gid), L = lists(q.guild), base = `/dashboard/${gid}/line`, chans = db.getLineChannels(gid);
    r.send(page('الخط', `<h2>➖ نظام الخط</h2>${flash(q)}
<section><h2>معاينة الخط</h2><div style="background:#313338;border-radius:12px;padding:18px"><img class="prev" style="border:0;background:none" src="${s.line_image ? esc(s.line_image) : `${base}/preview.png`}" alt="الخط"></div>
<small>في الرومات المحددة، أي رسالة (نص / صورة / ملف) من الأعضاء يرد البوت بعدها بالخط. رسائل البوتات ما تنعد.</small></section>
<section><h2>الرومات</h2>${chans.length ? `<table>${chans.map(c => `<tr><td>#${esc(q.guild.channels.cache.get(c)?.name || c)}</td><td><form class="row" method="post" action="${base}/remove"><input type="hidden" name="channel" value="${c}"><button class="sm del">حذف</button></form></td></tr>`).join('')}</table>` : '<p class="empty" style="padding:14px 0">ما فيه رومات.</p>'}
<form method="post" action="${base}/add"><label>إضافة روم</label><select name="channel" required>${opts(L.texts, '')}</select><button>إضافة</button></form></section>
<section><h2>خط مخصص (اختياري)</h2><form method="post" action="${base}/image"><label>رابط صورة الخط (https، png/jpg/gif/webp) — فاضي = التصميم الافتراضي</label><input name="line_image" value="${esc(s.line_image || '')}" placeholder="https://..."><button>حفظ</button></form></section>`, q.session.user, gid, '/line'));
  });
  app.get('/dashboard/:id/line/preview.png', auth, access, (q, r) => { try { r.type('png').send(svgToPng(lineSvg(), 1200)); } catch (e) { r.status(500).send('تعذر الرسم'); } });
  app.post('/dashboard/:id/line/add', auth, access, (q, r) => {
    const ch = q.guild.channels.cache.get(String(q.body.channel || ''));
    if (ch?.type === ChannelType.GuildText) db.raw.prepare('INSERT OR IGNORE INTO line_channels(guild_id,channel_id) VALUES(?,?)').run(q.guild.id, ch.id);
    back(r, `/dashboard/${q.guild.id}/line`, ch ? '✅ تمت إضافة الروم.' : '❌ روم غير صحيح.');
  });
  app.post('/dashboard/:id/line/remove', auth, access, (q, r) => {
    db.raw.prepare('DELETE FROM line_channels WHERE guild_id=? AND channel_id=?').run(q.guild.id, String(q.body.channel || ''));
    back(r, `/dashboard/${q.guild.id}/line`, '✅ تم الحذف.');
  });
  app.post('/dashboard/:id/line/image', auth, access, (q, r) => { db.setSetting(q.guild.id, 'line_image', cleanUrl(q.body.line_image)); back(r, `/dashboard/${q.guild.id}/line`, '✅ تم الحفظ.'); });

  /* ───── بطاقة الإدارة ولفل الإدارة ───── */
  app.get('/dashboard/:id/staff', auth, access, (q, r) => {
    const gid = q.guild.id, s = db.getSettings(gid), L = lists(q.guild), base = `/dashboard/${gid}/staff`;
    r.send(page('بطاقة الإدارة', `<h2>🛡 بطاقة الإدارة ولفل الإدارة</h2>${flash(q)}
<section><h2>معاينة (بيانات تجريبية)</h2><img class="prev" src="${base}/preview.png" alt="بطاقة"></section>
<section><form method="post" action="${base}">
 <label>الكلمة اللي تطلع بطاقتك (مثال: ادارتي) — فاضي = تعطيل الكلمة، ويبقى الأمر /staffcard</label><input name="staff_card_trigger" maxlength="30" value="${esc(s.staff_card_trigger || '')}" placeholder="ادارتي">
 <label>الروم (اختياري، فاضي = أي روم)</label><select name="staff_card_channel">${opts(L.texts, s.staff_card_channel)}</select>
 <button>حفظ</button></form>
 <small>الإداري يكتب الكلمة فقط ← تطلع بطاقته. وإذا كتب الكلمة مع منشن إداري ثاني ← تطلع بطاقة ذاك. تظهر: الاسم والصورة، لفل الإدارة، التقييمات، التفاعل (رسائل وفويس)، والتوب.</small></section>
<section><h2>كيف يحسب لفل الإدارة؟</h2><small>كل تذكرة يقبلها الإداري = نقطة. لفل 1 عند 5 نقاط، لفل 2 عند 15، لفل 3 عند 30، لفل 4 عند 50... (كل لفل يحتاج 5 × رقمه نقاط). رتب لفل الإدارة تحددها من تبويب «المستويات». ويتعلن الارتقاء في روم الاحتفال بالمستويات.</small></section>`, q.session.user, gid, '/staff'));
  });
  app.get('/dashboard/:id/staff/preview.png', auth, access, async (q, r) => {
    try {
      const s = db.getSettings(q.guild.id);
      r.type('png').send(svgToPng(staffcard.buildStaffSvg({ name: 'اسم الإداري', username: 'staff', avatar: null, bg: s.rank_bg ? await toDataUri(s.rank_bg) : null,
        lvl: staffLevel(37), rating: { avg: 4.6, count: 18 }, messages: 2540, voice: 21600, rank: 2, total: 8, claims: 37, closed: 31 }), 1100));
    } catch (e) { console.error(e); r.status(500).send('تعذر الرسم'); }
  });
  app.post('/dashboard/:id/staff', auth, access, (q, r) => {
    const g = q.guild, ch = String(q.body.staff_card_channel || '');
    db.setSetting(g.id, 'staff_card_trigger', String(q.body.staff_card_trigger || '').trim().slice(0, 30));
    db.setSetting(g.id, 'staff_card_channel', g.channels.cache.get(ch)?.type === ChannelType.GuildText ? ch : null);
    back(r, `/dashboard/${g.id}/staff`, '✅ تم الحفظ.');
  });

  /* ───── الإشراف: سجن + بلاك ليست + لوق لكل عقوبة ───── */
  const MODLOGS = [['warn', '⚠️ التحذيرات'], ['timeout', '⏳ التايم أوت'], ['ban', '🔨 الباند / فك الباند'], ['kick', '👢 الطرد'], ['jail', '⛓ السجن'], ['blacklist', '⬛ البلاك ليست']];
  app.get('/dashboard/:id/mod', auth, access, async (q, r) => {
    const g = q.guild, gid = g.id, L = lists(g), base = `/dashboard/${gid}/mod`, s = db.getSettings(gid);
    const jailed = db.raw.prepare('SELECT * FROM jail WHERE guild_id=? ORDER BY created_at DESC LIMIT 50').all(gid);
    const bl = db.raw.prepare('SELECT * FROM blacklist WHERE guild_id=? ORDER BY created_at DESC LIMIT 50').all(gid);
    const nm = await nameOf(g, [...jailed.map(x => x.user_id), ...bl.map(x => x.user_id)]);
    const act = db.getCfg(gid, 'blacklist_action', 'tickets'), jr = db.getCfg(gid, 'jail_role');
    r.send(page('الإشراف', `<h2>🛡 الإشراف</h2>${flash(q)}
<section><h2>لوق كل عقوبة</h2><form method="post" action="${base}/logs">
${MODLOGS.map(([k, n]) => `<label>${n}</label><select name="modlog_${k}">${opts(L.texts, db.getCfg(gid, `modlog_${k}`))}</select>`).join('')}
<small>يظهر في اللوق: الاسم، الايدي، الوقت، الإداري وايديه، السبب، وصورة الدليل. إذا تركت روم فاضي يرجع للوق الإشراف العام (من الإعدادات).</small>
<button>حفظ</button></form></section>
<section><h2>⛓ السجن</h2><form method="post" action="${base}/jail">
<label>رتبة السجن</label><select name="jail_role">${opts(L.roles, jr)}</select>
<label class="chk"><input type="checkbox" name="restore_roles" value="1" ${db.cfgOn(gid, 'restore_roles') ? 'checked' : ''}> استرجاع الرتب السابقة لما العضو يطلع ويرجع</label>
<button>حفظ</button></form>
<form method="post" action="${base}/jail/create"><button class="alt">إنشاء رتبة وروم سجن تلقائياً</button></form>
<small>المسجون تنسحب منه كل رتبه وتنعطى رتبة السجن، وترجع له بعد الإفراج أو انتهاء المدة. رتب الأدمن ما ترجع تلقائياً للأمان.</small>
${jailed.length ? `<table><tr><th>العضو</th><th>السبب</th><th>ينتهي</th><th></th></tr>${jailed.map(x => `<tr><td>${nm(x.user_id)}</td><td>${esc(x.reason || '—')}</td><td>${x.until ? new Date(x.until).toLocaleString('ar') : 'مفتوح'}</td><td><form method="post" action="${base}/jail/release"><input type="hidden" name="user" value="${x.user_id}"><button class="sm">إفراج</button></form></td></tr>`).join('')}</table>` : '<p class="empty" style="padding:14px 0">ما فيه مسجونين.</p>'}</section>
<section><h2>⬛ البلاك ليست</h2><form method="post" action="${base}/bl/action">
<label>إجراء عند دخول عضو في البلاك ليست</label><select name="blacklist_action">${[['tickets', 'منع فتح التذاكر فقط'], ['kick', 'طرد'], ['ban', 'حظر']].map(([v, n]) => `<option value="${v}" ${act === v ? 'selected' : ''}>${n}</option>`).join('')}</select><button>حفظ</button></form>
<form method="post" action="${base}/bl/add"><label>إضافة بالايدي</label><input name="user" required pattern="\\d{15,22}" placeholder="ايدي العضو"><input name="reason" placeholder="السبب"><button>إضافة</button></form>
${bl.length ? `<table>${bl.map(x => `<tr><td>${nm(x.user_id)} <small>${x.user_id}</small></td><td>${esc(x.reason || '—')}</td><td><form method="post" action="${base}/bl/remove"><input type="hidden" name="user" value="${x.user_id}"><button class="sm del">إزالة</button></form></td></tr>`).join('')}</table>` : '<p class="empty" style="padding:14px 0">القائمة فاضية.</p>'}</section>`, q.session.user, gid, '/mod'));
  });
  const botUser = () => client.user;
  app.post('/dashboard/:id/mod/logs', auth, access, (q, r) => {
    const g = q.guild;
    for (const [k] of MODLOGS) { const ch = String(q.body[`modlog_${k}`] || ''); db.setCfg(g.id, `modlog_${k}`, g.channels.cache.get(ch)?.type === ChannelType.GuildText ? ch : ''); }
    back(r, `/dashboard/${g.id}/mod`, '✅ تم حفظ رومات اللوق.');
  });
  app.post('/dashboard/:id/mod/jail', auth, access, (q, r) => {
    const g = q.guild, role = String(q.body.jail_role || '');
    db.setCfg(g.id, 'jail_role', g.roles.cache.has(role) ? role : '');
    db.setCfg(g.id, 'restore_roles', q.body.restore_roles === '1' ? '1' : '0');
    back(r, `/dashboard/${g.id}/mod`, '✅ تم الحفظ.');
  });
  app.post('/dashboard/:id/mod/jail/create', auth, access, async (q, r) => {
    const g = q.guild;
    try {
      const role = await g.roles.create({ name: '⛓ مسجون', color: 0x555555, permissions: [], reason: 'رتبة السجن' });
      let n = 0;
      for (const ch of g.channels.cache.filter(c => c.permissionOverwrites && c.type !== ChannelType.GuildCategory).values()) {
        if (ch.parentId && g.channels.cache.get(ch.parentId)?.permissionOverwrites?.cache.get(role.id)) continue;
        await ch.permissionOverwrites.edit(role, { ViewChannel: false, SendMessages: false, Connect: false }).catch(() => {}); n++;
      }
      const jc = await g.channels.create({ name: '⛓│السجن', type: ChannelType.GuildText, permissionOverwrites: [
        { id: g.id, deny: ['ViewChannel'] }, { id: role.id, allow: ['ViewChannel', 'SendMessages'] }] });
      db.setCfg(g.id, 'jail_role', role.id);
      back(r, `/dashboard/${g.id}/mod`, `✅ تم إنشاء الرتبة وقفل ${n} روم عنها، وروم ${jc.name} للمسجونين.`);
    } catch (e) { back(r, `/dashboard/${g.id}/mod`, `❌ ${e.message} (تأكد من صلاحية إدارة الرتب والرومات)`); }
  });
  app.post('/dashboard/:id/mod/jail/release', auth, access, async (q, r) => {
    const res = await mod.releaseJail(q.guild, String(q.body.user || ''), botUser(), 'من الداشبورد').catch(e => ({ msg: `❌ ${e.message}` }));
    back(r, `/dashboard/${q.guild.id}/mod`, res.msg);
  });
  app.post('/dashboard/:id/mod/bl/action', auth, access, (q, r) => {
    db.setCfg(q.guild.id, 'blacklist_action', ['tickets', 'kick', 'ban'].includes(q.body.blacklist_action) ? q.body.blacklist_action : 'tickets');
    back(r, `/dashboard/${q.guild.id}/mod`, '✅ تم الحفظ.');
  });
  app.post('/dashboard/:id/mod/bl/add', auth, access, async (q, r) => {
    const id = String(q.body.user || '').trim();
    if (!/^\d{15,22}$/.test(id)) return back(r, `/dashboard/${q.guild.id}/mod`, '❌ ايدي غير صحيح.');
    const u = await client.users.fetch(id).catch(() => null);
    if (!u) return back(r, `/dashboard/${q.guild.id}/mod`, '❌ ما لقيت المستخدم.');
    const res = await mod.blacklistAdd({ guild: q.guild, modMember: q.guild.members.me, target: u, reason: String(q.body.reason || 'من الداشبورد').slice(0, 300) }).catch(e => ({ msg: `❌ ${e.message}` }));
    back(r, `/dashboard/${q.guild.id}/mod`, res.msg);
  });
  app.post('/dashboard/:id/mod/bl/remove', auth, access, async (q, r) => {
    const u = await client.users.fetch(String(q.body.user || '')).catch(() => null);
    const res = u ? await mod.blacklistRemove({ guild: q.guild, modMember: q.guild.members.me, target: u, reason: 'من الداشبورد' }).catch(e => ({ msg: `❌ ${e.message}` })) : { msg: '❌ مستخدم غير موجود.' };
    back(r, `/dashboard/${q.guild.id}/mod`, res.msg);
  });

  /* ───── الحماية ───── */
  app.get('/dashboard/:id/protect', auth, access, (q, r) => {
    const g = q.guild, gid = g.id, L = lists(g), base = `/dashboard/${gid}/protect`;
    r.send(page('الحماية', `<h2>🛡 حماية ومراقبة السيرفر</h2>${flash(q)}<section><form method="post" action="${base}">
${protect.KEYS.map(([k, n]) => `<label class="chk"><input type="checkbox" name="${k}" value="1" ${db.getCfg(gid, k, '0') === '1' ? 'checked' : ''}> ${n}</label>`).join('')}
<label>روم لوق الحماية</label><select name="protect_log">${opts(L.texts, db.getCfg(gid, 'protect_log'))}</select>
<label>الكلمات الممنوعة (افصل بينها بفاصلة أو سطر)</label><textarea name="bad_words" rows="3">${esc(db.getCfg(gid, 'bad_words', ''))}</textarea>
<label>مستثنون من الحماية: ايديات أعضاء أو رتب (بفاصلة)</label><textarea name="p_white" rows="2">${esc(db.getCfg(gid, 'p_white', ''))}</textarea>
<small>أصحاب صلاحية الأدمن / إدارة الرسائل / إدارة السيرفر مستثنون تلقائياً. ضد التخريب يحتاج أن تكون رتبة البوت أعلى من المخرب.</small>
<button>حفظ</button></form></section>`, q.session.user, gid, '/protect'));
  });
  app.post('/dashboard/:id/protect', auth, access, (q, r) => {
    const g = q.guild, ch = String(q.body.protect_log || '');
    for (const [k] of protect.KEYS) db.setCfg(g.id, k, q.body[k] === '1' ? '1' : '0');
    db.setCfg(g.id, 'protect_log', g.channels.cache.get(ch)?.type === ChannelType.GuildText ? ch : '');
    db.setCfg(g.id, 'bad_words', String(q.body.bad_words || '').slice(0, 2000));
    db.setCfg(g.id, 'p_white', String(q.body.p_white || '').slice(0, 1000));
    back(r, `/dashboard/${g.id}/protect`, '✅ تم حفظ إعدادات الحماية.');
  });

  /* ───── الرد التلقائي ───── */
  app.get('/dashboard/:id/auto', auth, access, (q, r) => {
    const gid = q.guild.id, base = `/dashboard/${gid}/auto`, rows = db.raw.prepare('SELECT * FROM autoreplies WHERE guild_id=? ORDER BY id DESC').all(gid);
    r.send(page('الرد التلقائي', `<h2>💬 الرد التلقائي</h2>${flash(q)}
<section><h2>إضافة رد</h2><form method="post" action="${base}/add">
<label>الكلمة / الجملة</label><input name="trigger" required maxlength="100">
<label>الرد (تقدر تستخدم {user} و {server})</label><textarea name="reply" required rows="3" maxlength="1500"></textarea>
<label>النطاق</label><select name="scope"><option value="all">كل السيرفر</option><option value="ticket">داخل التذاكر فقط</option></select>
<label>المطابقة</label><select name="mode"><option value="contains">الرسالة تحتوي الكلمة</option><option value="exact">الرسالة نفس الكلمة بالضبط</option></select>
<button>إضافة</button></form></section>
<section><h2>الردود (${rows.length})</h2>${rows.length ? `<table><tr><th>الكلمة</th><th>الرد</th><th>النطاق</th><th></th></tr>${rows.map(x => `<tr><td>${esc(x.trigger)}</td><td>${esc(x.reply.slice(0, 80))}</td><td>${x.scope === 'ticket' ? 'التذاكر' : 'الكل'}</td><td><form method="post" action="${base}/del"><input type="hidden" name="id" value="${x.id}"><button class="sm del">حذف</button></form></td></tr>`).join('')}</table>` : '<p class="empty" style="padding:14px 0">ما فيه ردود.</p>'}</section>`, q.session.user, gid, '/auto'));
  });
  app.post('/dashboard/:id/auto/add', auth, access, (q, r) => {
    const t = String(q.body.trigger || '').trim().slice(0, 100), rp = String(q.body.reply || '').trim().slice(0, 1500);
    if (!t || !rp) return back(r, `/dashboard/${q.guild.id}/auto`, '❌ املأ الكلمة والرد.');
    db.raw.prepare('INSERT INTO autoreplies(guild_id,scope,trigger,reply,mode) VALUES(?,?,?,?,?)').run(q.guild.id, q.body.scope === 'ticket' ? 'ticket' : 'all', t, rp, q.body.mode === 'exact' ? 'exact' : 'contains');
    autoreply.bust(q.guild.id); back(r, `/dashboard/${q.guild.id}/auto`, '✅ تمت الإضافة.');
  });
  app.post('/dashboard/:id/auto/del', auth, access, (q, r) => {
    db.raw.prepare('DELETE FROM autoreplies WHERE guild_id=? AND id=?').run(q.guild.id, Number(q.body.id) || 0);
    autoreply.bust(q.guild.id); back(r, `/dashboard/${q.guild.id}/auto`, '✅ تم الحذف.');
  });

  /* ───── الرومات الصوتية المؤقتة ───── */
  app.get('/dashboard/:id/voice', auth, access, (q, r) => {
    const g = q.guild, gid = g.id, L = lists(g), base = `/dashboard/${gid}/voice`;
    const vcs = [...g.channels.cache.filter(c => c.type === ChannelType.GuildVoice).values()];
    const n = db.raw.prepare('SELECT COUNT(*) n FROM tempvoice WHERE guild_id=?').get(gid).n;
    r.send(page('الرومات المؤقتة', `<h2>🔊 الرومات الصوتية المؤقتة</h2>${flash(q)}<section><form method="post" action="${base}">
<label>روم الإنشاء (أي أحد يدخله ينفتح له روم خاص)</label><select name="tv_hub">${opts(vcs, db.getCfg(gid, 'tv_hub'))}</select>
<label>الكاتيجوري للرومات الجديدة (اختياري، فاضي = نفس كاتيجوري روم الإنشاء)</label><select name="tv_category">${opts(L.cats, db.getCfg(gid, 'tv_category'))}</select>
<small>لوحة التحكم تظهر داخل الروم نفسه: قفل / فتح / إخفاء / إظهار / تسمية / حد الأعضاء / طرد / نقل الملكية / حذف. الروم يتحذف تلقائياً إذا فضي. حالياً: ${n} روم مؤقت.</small>
<button>حفظ</button></form></section>`, q.session.user, gid, '/voice'));
  });
  app.post('/dashboard/:id/voice', auth, access, (q, r) => {
    const g = q.guild, hub = String(q.body.tv_hub || ''), cat = String(q.body.tv_category || '');
    db.setCfg(g.id, 'tv_hub', g.channels.cache.get(hub)?.type === ChannelType.GuildVoice ? hub : '');
    db.setCfg(g.id, 'tv_category', g.channels.cache.get(cat)?.type === ChannelType.GuildCategory ? cat : '');
    back(r, `/dashboard/${g.id}/voice`, '✅ تم الحفظ.');
  });

  app.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log(`🌐 Dashboard شغال على البورت ${process.env.PORT || 3000}`));
};
