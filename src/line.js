// نظام الخط: في الرومات اللي تحددها من الداشبورد، أي رسالة (نص / صورة / ملف) يرد البوت بعدها بخط فاصل.
// الخط الافتراضي مصمم بنفس ستايل الشعار (خط متدرج + مربعات كريمية مائلة). وتقدر تحط خطك الخاص برابط.
const { AttachmentBuilder } = require('discord.js');
const db = require('./db');
const { svgToPng } = require('./render');
const { logo } = require('./rankcard');

function lineSvg() {
  const W = 1200, H = 44, Y = 22;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="L" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#A88C74" stop-opacity="0"/><stop offset=".3" stop-color="#B8977A"/><stop offset="1" stop-color="#F3DFCF"/></linearGradient>
<linearGradient id="R" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#A88C74" stop-opacity="0"/><stop offset=".3" stop-color="#B8977A"/><stop offset="1" stop-color="#F3DFCF"/></linearGradient>
<linearGradient id="t1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D6C9C0"/><stop offset="1" stop-color="#BFAEA4"/></linearGradient>
<linearGradient id="t2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0E6E0"/><stop offset="1" stop-color="#DDD0C8"/></linearGradient>
<linearGradient id="t3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF8F3"/><stop offset="1" stop-color="#F1E4DC"/></linearGradient>
<filter id="sh" x="-30%" y="-30%" width="170%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="11" result="b"/><feOffset in="b" dx="4" dy="16" result="o"/><feFlood flood-color="#3b2a1c" flood-opacity=".42"/><feComposite in2="o" operator="in" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="sh2" x="-5%" y="-200%" width="110%" height="500%"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#3b2a1c" flood-opacity=".55"/></filter>
</defs>
<rect x="40" y="${Y - 2.5}" width="500" height="5" rx="2.5" fill="url(#L)" filter="url(#sh2)"/><rect x="660" y="${Y - 2.5}" width="500" height="5" rx="2.5" fill="url(#R)" filter="url(#sh2)"/>
<rect x="140" y="${Y + 6}" width="380" height="2" rx="1" fill="url(#L)" opacity=".8"/><rect x="680" y="${Y + 6}" width="380" height="2" rx="1" fill="url(#R)" opacity=".8"/>
<g fill="#FBF0EA"><polygon points="553,${Y} 559,${Y - 6} 565,${Y} 559,${Y + 6}" opacity="1" stroke="#B8977A" stroke-width="1"/><polygon points="635,${Y} 641,${Y - 6} 647,${Y} 641,${Y + 6}" opacity="1" stroke="#B8977A" stroke-width="1"/></g>
${logo(600, Y, 0.1)}
</svg>`;
}

let defaultBuf;
const defaultLine = () => (defaultBuf ||= svgToPng(lineSvg(), 1200));

const custom = new Map(); // url -> {buf, name}
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
async function lineFile(s) {
  if (s.line_image) {
    if (!custom.has(s.line_image)) {
      try {
        const res = await fetch(s.line_image), type = (res.headers.get('content-type') || '').split(';')[0];
        const buf = Buffer.from(await res.arrayBuffer());
        if (res.ok && EXT[type] && buf.length < 8e6) custom.set(s.line_image, { buf, name: `line.${EXT[type]}` });
      } catch {}
    }
    if (custom.has(s.line_image)) return custom.get(s.line_image);
  }
  return { buf: defaultLine(), name: 'line.png' };
}

const queues = new Map(); // يرتّب إرسال الخطوط لكل روم عشان ما تتخربط
function handle(msg) {
  if (!msg.guild || msg.author.bot || msg.system || msg.webhookId) return;
  if (!db.isLineChannel(msg.guild.id, msg.channelId)) return;
  const prev = queues.get(msg.channelId) || Promise.resolve();
  const next = prev.then(async () => {
    const f = await lineFile(db.getSettings(msg.guild.id));
    await msg.channel.send({ files: [new AttachmentBuilder(f.buf, { name: f.name })] });
  }).catch(e => console.warn('line:', e.message));
  queues.set(msg.channelId, next);
  next.finally(() => { if (queues.get(msg.channelId) === next) queues.delete(msg.channelId); });
}

module.exports = { handle, lineSvg, lineFile };
