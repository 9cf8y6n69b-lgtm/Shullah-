// أرشيف التذاكر: جمع الرسائل ← ضغطها وحفظها في القاعدة ← تحويلها لملف HTML/نص
const zlib = require('zlib');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function collect(channel, max = 3000) {
  const all = []; let before;
  while (all.length < max) {
    const batch = await channel.messages.fetch({ limit: 100, before });
    if (!batch.size) break;
    all.push(...batch.values()); before = batch.last().id;
  }
  return all.reverse().map(m => ({
    id: m.id, at: m.createdTimestamp, edited: !!m.editedTimestamp,
    author: { id: m.author.id, name: m.member?.displayName || m.author.globalName || m.author.username, avatar: m.author.displayAvatarURL({ extension: 'png', size: 64, forceStatic: true }), bot: m.author.bot },
    content: m.cleanContent || '',
    attachments: [...m.attachments.values()].map(a => ({ name: a.name, url: a.url, type: a.contentType || '' })),
    embeds: m.embeds.slice(0, 5).map(e => ({ title: e.title || '', description: (e.description || '').slice(0, 1500), fields: (e.fields || []).slice(0, 10).map(f => [f.name, String(f.value).slice(0, 500)]) })),
  }));
}

const pack = msgs => zlib.gzipSync(Buffer.from(JSON.stringify(msgs), 'utf8'));
const unpack = buf => { try { return JSON.parse(zlib.gunzipSync(Buffer.from(buf)).toString('utf8')); } catch { return []; } };

const stamp = ms => new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

function toText(msgs) {
  return msgs.map(m => {
    const parts = [`[${stamp(m.at)}] ${m.author.name} (${m.author.id}): ${m.content}`];
    for (const a of m.attachments) parts.push(`   📎 ${a.name}: ${a.url}`);
    for (const e of m.embeds) parts.push(`   ▫ ${[e.title, e.description].filter(Boolean).join(' — ')}`);
    return parts.join('\n');
  }).join('\n') || '(لا توجد رسائل)';
}

// meta: { id, guild, category, owner, handler, closer, reason, problem, opened, closed }
function toHtml(meta, msgs) {
  const rows = msgs.map(m => `<div class="m"><img class="av" src="${esc(m.author.avatar)}" alt="" loading="lazy"><div class="b">
<div class="h"><b>${esc(m.author.name)}</b>${m.author.bot ? '<span class="bot">BOT</span>' : ''}<time>${stamp(m.at)}</time>${m.edited ? '<i>(معدّلة)</i>' : ''}</div>
${m.content ? `<div class="c">${esc(m.content).replace(/\n/g, '<br>')}</div>` : ''}
${m.attachments.map(a => /^image\//.test(a.type) ? `<a href="${esc(a.url)}" target="_blank" rel="noopener"><img class="img" src="${esc(a.url)}" alt="${esc(a.name)}" loading="lazy"></a>` : `<div class="f">📎 <a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.name)}</a></div>`).join('')}
${m.embeds.map(e => `<div class="e">${e.title ? `<b>${esc(e.title)}</b><br>` : ''}${esc(e.description).replace(/\n/g, '<br>')}${e.fields.map(([n, v]) => `<div><b>${esc(n)}:</b> ${esc(v)}</div>`).join('')}</div>`).join('')}
</div></div>`).join('\n');
  const info = [['رقم التذكرة', `#${meta.id}`], ['القسم', meta.category], ['صاحب التذكرة', meta.owner], ['المسؤول', meta.handler || '—'], ['أغلقها', meta.closer || '—'],
    ['فُتحت', meta.opened], ['أُغلقت', meta.closed], ['السبب', meta.reason || '—'], ['عدد الرسائل', msgs.length]];
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>تذكرة #${esc(meta.id)} — ${esc(meta.guild)}</title><style>
body{margin:0;background:#85694f;color:#fff;font:15px/1.7 system-ui,'Segoe UI',Tahoma,sans-serif}
.w{max-width:900px;margin:auto;padding:24px 16px 60px}
h1{font-size:22px;margin:0 0 14px}
.info{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:16px;padding:14px;margin-bottom:20px}
.info div span{display:block;font-size:12px;color:#f1e4dc}.info div b{font-weight:600;word-break:break-word}
.prob{background:rgba(0,0,0,.18);border-radius:12px;padding:12px;margin-bottom:20px;white-space:pre-wrap}
.m{display:flex;gap:12px;padding:10px 6px;border-bottom:1px solid rgba(255,255,255,.12)}
.av{width:40px;height:40px;border-radius:50%;background:#fbf0ea;flex:none}
.b{min-width:0;flex:1}.h time{color:#e9d6c8;font-size:12px;margin-inline-start:8px}.h i{font-size:12px;color:#e9d6c8;margin-inline-start:6px}
.bot{background:#fbf0ea;color:#85694f;font-size:10px;font-weight:700;border-radius:4px;padding:1px 5px;margin-inline-start:6px}
.c{word-break:break-word}.img{max-width:360px;max-height:300px;border-radius:10px;margin-top:6px;display:block}
.f a,a{color:#fff8f3}.e{border-inline-start:4px solid #fbf0ea;background:rgba(0,0,0,.18);padding:8px 12px;border-radius:8px;margin-top:6px}
</style></head><body><div class="w"><h1>📁 أرشيف تذكرة #${esc(meta.id)} — ${esc(meta.guild)}</h1>
<div class="info">${info.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div>
${meta.problem ? `<div class="prob"><b>المشكلة:</b>\n${esc(meta.problem)}</div>` : ''}
${rows || '<p>لا توجد رسائل.</p>'}</div></body></html>`;
}

module.exports = { collect, pack, unpack, toText, toHtml, esc };
