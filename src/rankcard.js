// كرت اللفل كصورة بنفس ستايل الشعار: خلفية بنية + مربعات كريمية مائلة
const { svgToPng, FONT_FAMILY } = require('./render');

const F = FONT_FAMILY;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = s => (String(s || '').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').trim().slice(0, 24) || 'عضو');
const fmt = n => Number(n || 0).toLocaleString('en-US');
const CREAM = '#FBF0EA';

function logo(cx, cy, scale) {
  const D = 108;
  const tile = (x, y, g) => `<polygon points="${x},${y - D} ${x + D},${y} ${x},${y + D} ${x - D},${y}" fill="url(#${g})" filter="url(#sh)"/>`;
  return `<g transform="translate(${cx} ${cy}) scale(${scale}) translate(-585 -515)">
${tile(585, 389, 't1')}${tile(475, 515, 't2')}${tile(695, 515, 't2')}${tile(365, 640, 't3')}${tile(585, 640, 't3')}${tile(805, 640, 't3')}</g>`;
}

function panel(top, label, d, tint) {
  const R = 1036, L = 424, W = 612;
  const pct = d.needed ? Math.max(0, Math.min(1, d.current / d.needed)) : 0;
  const fw = pct > 0 ? Math.max(24, W * pct) : 0;
  const lv = String(d.level), lvW = 34 * lv.length;
  return `
<rect x="400" y="${top}" width="660" height="150" rx="26" fill="#fff" fill-opacity=".13" stroke="#fff" stroke-opacity=".28"/>
<text x="${R}" y="${top + 42}" text-anchor="end" font-family="${F}" font-size="27" font-weight="bold" fill="${CREAM}">${label}</text>
<text x="${L}" y="${top + 44}" text-anchor="start" font-family="${F}" font-size="34" font-weight="bold" fill="${CREAM}">#${fmt(d.rank)}</text>
<text x="${L}" y="${top + 68}" text-anchor="start" font-family="${F}" font-size="16" fill="${CREAM}" fill-opacity=".8">الترتيب</text>
<text x="${R}" y="${top + 100}" text-anchor="end" font-family="${F}" font-size="48" font-weight="bold" fill="#fff">${esc(lv)}</text>
<text x="${R - lvW - 14}" y="${top + 98}" text-anchor="end" font-family="${F}" font-size="21" fill="${CREAM}" fill-opacity=".85">المستوى</text>
<text x="${L}" y="${top + 100}" text-anchor="start" font-family="${F}" font-size="21" fill="${CREAM}" fill-opacity=".9">${fmt(d.current)} / ${fmt(d.needed)} XP</text>
<rect x="${L}" y="${top + 114}" width="${W}" height="22" rx="11" fill="#000" fill-opacity=".22"/>
${fw ? `<rect x="${R - fw}" y="${top + 114}" width="${fw}" height="22" rx="11" fill="url(#${tint})"/>` : ''}`;
}

// o: { name, username, avatar(dataUri|null), bg(dataUri|null), staff, chat:{level,current,needed,rank}, voice:{...} }
function buildRankSvg(o) {
  const W = 1100, H = 510, name = clean(o.name), initial = esc([...name][0] || '?');
  const avatar = o.avatar
    ? `<image href="${o.avatar}" x="932" y="24" width="116" height="116" preserveAspectRatio="xMidYMid slice" clip-path="url(#av)"/>`
    : `<circle cx="990" cy="82" r="58" fill="${CREAM}"/><text x="990" y="98" text-anchor="middle" font-family="${F}" font-size="52" font-weight="bold" fill="#977B63">${initial}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="38"/></clipPath>
<clipPath id="av"><circle cx="990" cy="82" r="58"/></clipPath>
<radialGradient id="bgr" cx=".18" cy=".3" r=".95"><stop offset="0" stop-color="#A88C74"/><stop offset="1" stop-color="#85694F"/></radialGradient>
<linearGradient id="t1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D6C9C0"/><stop offset="1" stop-color="#BFAEA4"/></linearGradient>
<linearGradient id="t2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0E6E0"/><stop offset="1" stop-color="#DDD0C8"/></linearGradient>
<linearGradient id="t3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF8F3"/><stop offset="1" stop-color="#F1E4DC"/></linearGradient>
<linearGradient id="chatbar" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#FFF8F3"/><stop offset="1" stop-color="#E9D6C8"/></linearGradient>
<linearGradient id="voicebar" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#F6E3CF"/><stop offset="1" stop-color="#D9B997"/></linearGradient>
<filter id="sh" x="-30%" y="-30%" width="170%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="11" result="b"/><feOffset in="b" dx="4" dy="16" result="o"/><feFlood flood-color="#3b2a1c" flood-opacity=".42"/><feComposite in2="o" operator="in" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="url(#bgr)"/>
${o.bg ? `<image href="${o.bg}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/><rect width="${W}" height="${H}" fill="#6f5441" fill-opacity=".45"/>` : ''}
${logo(205, 330, 0.5)}
${o.staff ? `<rect x="400" y="46" width="124" height="38" rx="19" fill="${CREAM}"/><text x="462" y="72" text-anchor="middle" font-family="${F}" font-size="20" font-weight="bold" fill="#85694F">الإدارة</text>` : ''}
<text x="900" y="82" text-anchor="end" font-family="${F}" font-size="42" font-weight="bold" fill="#fff">${esc(name)}</text>
<text x="900" y="122" text-anchor="end" font-family="${F}" font-size="22" fill="${CREAM}" fill-opacity=".85">@${esc(String(o.username || '').replace(/[^\w.]/g, '').slice(0, 24))}</text>
<circle cx="990" cy="82" r="64" fill="none" stroke="${CREAM}" stroke-width="6"/>
${avatar}
${panel(165, 'لفل الشات', o.chat, 'chatbar')}
${panel(335, 'لفل الفويس', o.voice, 'voicebar')}
</g></svg>`;
}

const renderRankCard = o => svgToPng(buildRankSvg(o), 1100);

// تنزيل صورة (أفاتار / خلفية) وتحويلها إلى data URI
async function toDataUri(url, fallbackMime = 'image/png') {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || fallbackMime).split(';')[0];
    if (!type.startsWith('image/')) return null;
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  } catch { return null; }
}

module.exports = { buildRankSvg, renderRankCard, toDataUri, logo, esc, clean, fmt };
