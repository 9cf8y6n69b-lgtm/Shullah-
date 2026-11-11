const express = require('express');
const session = require('express-session');
const crypto = require('crypto');
const { ChannelType } = require('discord.js');
const db = require('./db');
const T = require('./tickets');
const { commandInfo, parseAliases } = require('./commands');
const { fmtTime, pad, levelFromXp } = require('./utils');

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
.tag{padding:2px 8px;border-radius:99px;font-size:12px;border:1px solid var(--line)}.open{color:var(--amber)}.closed{color:var(--muted)}
label{display:block;margin:10px 0 4px;color:var(--muted);font-size:13px}
select,input,textarea,button,.btn{width:100%;padding:9px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--text);font:inherit}
textarea{min-height:90px}
button,.btn{background:var(--sky);color:#06101f;font-weight:700;cursor:pointer;margin-top:16px;display:inline-block;text-align:center;width:auto;padding:9px 22px}
button.sm{margin:0;padding:3px 12px;font-size:13px}button.alt{background:transparent;color:var(--text)}button.del{background:var(--red);color:#fff}
form.row{display:inline-flex;gap:6px;align-items:center}form.row input{width:130px;padding:3px 8px;font-size:13px}
.two{display:grid;grid-template-columns:1fr 3fr;gap:10px}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
.empty{color:var(--muted);text-align:center;padding:40px 0}.ok{color:var(--mint)}.err{color:var(--red)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:14px}
.cards a{display:block;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:18px;color:var(--text)}
@media(max-width:600px){.pulse div{border-inline-start:0;border-top:1px solid var(--line)}}`;

const TABS = [['', 'نظرة عامة'], ['/tickets', 'التذاكر'], ['/commands', 'الأوامر والصلاحيات'], ['/settings', 'الإعدادات']];
const page = (title, body, user, gid, active = '') => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header><b>لوحة التحكم</b><span>${user ? `${esc(user.name)} • <a href="/logout">خروج</a>` : ''}</span></header><main>
${gid ? `<nav>${TABS.map(([p, n]) => `<a class="${p === active ? 'on' : ''}" href="/dashboard/${gid}${p}">${n}</a>`).join('')}</nav>` : ''}${body}</main></body></html>`;

module.exports = function startDashboard(client) {
  const app = express();
  const redirect = `${process.env.DASHBOARD_URL}/callback`;
  app.use(express.urlencoded({ extended: true }));
  app.use(session({ secret: process.env.SESSION_SECRET || 'change-me', resave: false, saveUninitialized: false, cookie: { maxAge: 7 * 864e5, sameSite: 'lax' } }));

  const auth = (q, r, n) => (q.session.user ? n() : r.redirect('/'));
  const access = (q, r, n) => {
    const ok = (q.session.guilds || []).some(g => g.id === q.params.id);
    const guild = client.guilds.cache.get(q.params.id);
    if (!ok || !guild) return r.status(403).send(page('ممنوع', '<p class="empty">ما عندك صلاحية لهذا السيرفر، أو البوت مو موجود فيه.</p>', q.session.user));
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

  /* ───── دخول ───── */
  app.get('/', (q, r) => {
    if (q.session.user) return r.redirect('/dashboard');
    r.send(page('تسجيل الدخول', '<p class="empty">سجّل دخولك بحساب ديسكورد لإدارة سيرفرك.<br><a class="btn" href="/login">تسجيل الدخول</a></p>'));
  });
  app.get('/login', (q, r) => {
    q.session.state = crypto.randomBytes(16).toString('hex');
    r.redirect(`https://discord.com/oauth2/authorize?client_id=${process.env.CLIENT_ID}&redirect_uri=${encodeURIComponent(redirect)}&response_type=code&scope=identify%20guilds&state=${q.session.state}`);
  });
  app.get('/callback', async (q, r) => {
    try {
      if (!q.query.code || q.query.state !== q.session.state) return r.redirect('/');
      const tok = await (await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: process.env.CLIENT_ID, client_secret: process.env.CLIENT_SECRET, grant_type: 'authorization_code', code: q.query.code, redirect_uri: redirect }),
      })).json();
      if (!tok.access_token) return r.redirect('/');
      const h = { Authorization: `Bearer ${tok.access_token}` };
      const u = await (await fetch('https://discord.com/api/users/@me', { headers: h })).json();
      const gs = await (await fetch('https://discord.com/api/users/@me/guilds', { headers: h })).json();
      q.session.user = { id: u.id, name: u.global_name || u.username };
      q.session.guilds = gs.filter(g => (BigInt(g.permissions) & 0x28n) !== 0n).map(g => ({ id: g.id, name: g.name })); // Administrator أو Manage Server
      r.redirect('/dashboard');
    } catch (e) { console.error(e); r.redirect('/'); }
  });
  app.get('/logout', (q, r) => q.session.destroy(() => r.redirect('/')));
  app.get('/dashboard', auth, (q, r) => {
    const list = q.session.guilds.filter(g => client.guilds.cache.has(g.id));
    r.send(page('سيرفراتك', `<h2>اختر السيرفر</h2>${list.length ? `<div class="cards">${list.map(g => `<a href="/dashboard/${g.id}">${esc(g.name)}</a>`).join('')}</div>` : '<p class="empty">ما لقينا سيرفر فيه البوت وأنت تديره.</p>'}`, q.session.user));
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
  app.get('/dashboard/:id/tickets', auth, access, async (q, r) => {
    const guild = q.guild, gid = guild.id, s = db.getSettings(gid), base = `/dashboard/${gid}/tickets`;
    const cats = db.getCats(gid), L = lists(guild);
    const tickets = db.raw.prepare("SELECT * FROM tickets WHERE guild_id=? ORDER BY (status='open') DESC, id DESC LIMIT 40").all(gid);
    const nm = await nameOf(guild, tickets.flatMap(t => [t.user_id, t.claimed_by]));
    const rows = tickets.map(t => `<tr><td>${pad(t.id)}</td><td>${nm(t.user_id)}</td><td>${esc(t.category)}</td><td>${nm(t.claimed_by)}</td>
<td><span class="tag ${t.status}">${t.status === 'open' ? 'مفتوحة' : 'مغلقة'}</span></td><td>${t.rating ? t.rating + '/5' : '—'}</td><td>${t.status === 'open' ? `
 ${t.claimed_by ? '' : `<form class="row" method="post" action="${base}/${t.id}/claim"><button class="sm">استلام</button></form>`}
 <form class="row" method="post" action="${base}/${t.id}/close"><input name="reason" placeholder="سبب الإغلاق"><button class="sm del">إغلاق</button></form>
 ${t.channel_id ? `<a href="https://discord.com/channels/${gid}/${t.channel_id}" target="_blank" rel="noopener">فتح الروم</a>` : ''}` : ''}</td></tr>`).join('');
    r.send(page('التذاكر', `<h2>🎫 إدارة التذاكر</h2>${flash(q)}
<div class="grid">
<section><h2>لوحة التذاكر</h2><form method="post" action="${base}/panel">
 <label>الروم اللي تنرسل فيه اللوحة</label><select name="panel_channel">${opts(L.texts, s.panel_channel)}</select>
 <label>عنوان اللوحة</label><input name="panel_title" maxlength="100" value="${esc(s.panel_title || '')}" placeholder="🎫 مركز الدعم">
 <label>الوصف</label><textarea name="panel_desc" maxlength="1500">${esc(s.panel_desc || '')}</textarea>
 <button name="action" value="save" class="alt">حفظ</button> <button name="action" value="send">حفظ وإرسال اللوحة</button></form></section>
<section><h2>أقسام التذاكر</h2><table>${cats.map(c => `<tr><td>${esc(c.emoji)} ${esc(c.label)}</td><td><form class="row" method="post" action="${base}/cats/${c.id}/delete"><button class="sm del">حذف</button></form></td></tr>`).join('')}</table>
 <form method="post" action="${base}/cats"><div class="two"><div><label>إيموجي</label><input name="emoji" maxlength="8" placeholder="🛠"></div><div><label>اسم القسم</label><input name="label" maxlength="80" required></div></div>
 <button>إضافة قسم</button></form><small>بعد التعديل اضغط «حفظ وإرسال اللوحة» لتحديث القائمة داخل ديسكورد.</small></section></div>
<section><h2>التذاكر</h2>${tickets.length ? `<table><tr><th>#</th><th>العضو</th><th>القسم</th><th>المستلم</th><th>الحالة</th><th>تقييم</th><th>إجراءات</th></tr>${rows}</table>` : '<p class="empty">ما فيه تذاكر بعد.</p>'}
<small>الاستلام من الداشبورد يحسب النقطة لحسابك أنت.</small></section>`, q.session.user, gid, '/tickets'));
  });

  app.post('/dashboard/:id/tickets/panel', auth, access, async (q, r) => {
    const g = q.guild, base = `/dashboard/${g.id}/tickets`, chId = String(q.body.panel_channel || ''), ch = g.channels.cache.get(chId);
    const okCh = ch?.type === ChannelType.GuildText;
    db.setSetting(g.id, 'panel_channel', okCh ? chId : null);
    db.setSetting(g.id, 'panel_title', String(q.body.panel_title || '').slice(0, 100));
    db.setSetting(g.id, 'panel_desc', String(q.body.panel_desc || '').slice(0, 1500));
    let msg = '✅ تم حفظ إعدادات اللوحة.';
    if (q.body.action === 'send') {
      if (!okCh) msg = '❌ اختر روم نصي أولاً.';
      else try { await T.sendPanelTo(g, ch); msg = `✅ تم إرسال اللوحة إلى #${ch.name}`; } catch (e) { msg = `❌ تعذر الإرسال: ${e.message}`; }
    }
    back(r, base, msg);
  });
  app.post('/dashboard/:id/tickets/cats', auth, access, (q, r) => {
    const gid = q.guild.id, label = String(q.body.label || '').trim().slice(0, 80), emoji = String(q.body.emoji || '').trim().slice(0, 8);
    const base = `/dashboard/${gid}/tickets`;
    if (!label) return back(r, base, '❌ اكتب اسم القسم.');
    if (db.getCats(gid).length >= 25) return back(r, base, '❌ الحد الأقصى 25 قسم.');
    db.raw.prepare('INSERT INTO ticket_cats(guild_id,emoji,label) VALUES(?,?,?)').run(gid, emoji, label);
    back(r, base, '✅ تمت إضافة القسم.');
  });
  app.post('/dashboard/:id/tickets/cats/:cid/delete', auth, access, (q, r) => {
    const gid = q.guild.id;
    if (db.getCats(gid).length <= 1) return back(r, `/dashboard/${gid}/tickets`, '❌ لازم يبقى قسم واحد على الأقل.');
    db.raw.prepare('DELETE FROM ticket_cats WHERE id=? AND guild_id=?').run(q.params.cid, gid);
    back(r, `/dashboard/${gid}/tickets`, '✅ تم حذف القسم.');
  });
  const ownTicket = (q) => { const t = db.getTicket(Number(q.params.tid)); return t && t.guild_id === q.guild.id ? t : null; };
  app.post('/dashboard/:id/tickets/:tid/claim', auth, access, async (q, r) => {
    const t = ownTicket(q), base = `/dashboard/${q.guild.id}/tickets`;
    if (!t) return back(r, base, '❌ التذكرة غير موجودة.');
    back(r, base, (await T.claimCore(client, t.id, q.session.user.id)).msg);
  });
  app.post('/dashboard/:id/tickets/:tid/close', auth, access, async (q, r) => {
    const t = ownTicket(q), base = `/dashboard/${q.guild.id}/tickets`;
    if (!t) return back(r, base, '❌ التذكرة غير موجودة.');
    back(r, base, (await T.closeCore(client, t.id, { id: q.session.user.id }, String(q.body.reason || '').slice(0, 500) || 'أُغلقت من الداشبورد', true)).msg);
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
    ['ticket_category', 'كاتيجوري التذاكر', 'cats'], ['staff_role', 'رتبة الإدارة (تستلم التذاكر)', 'roles'], ['senior_role', 'رتبة الإدارة العليا', 'roles'],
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

  app.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log(`🌐 Dashboard: ${process.env.DASHBOARD_URL}`));
};
