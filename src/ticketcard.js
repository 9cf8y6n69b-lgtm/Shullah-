// صور التذاكر (بنفس ستايل الشعار): اللوحة + طلب التذكرة + داخل التذكرة — كلها باسم القسم اللي فتحه العضو
const { svgToPng, FONT_FAMILY: F } = require('./render');
const { logo, esc, clean, fmt } = require('./rankcard');

const CREAM = '#FBF0EA';
const cat = s => clean(String(s || '').replace(/<a?:\w+:\d+>/g, ''));
const big = t => (t.length <= 10 ? 76 : t.length <= 16 ? 62 : t.length <= 22 ? 50 : 42);

// o: { kind: 'panel'|'request'|'ticket', title, category, name, avatar, id, handler, cats:[...] }
function buildTicketSvg(o) {
  const W = 1100, H = 300, kind = o.kind, R = 1040;
  const title = kind === 'panel' ? (cat(o.title) || 'مركز الدعم') : (cat(o.category) || 'تذكرة');
  const label = { panel: 'مركز الدعم', request: 'طلب تذكرة جديد', ticket: 'تذكرة مفتوحة' }[kind];
  const pw = Math.max(150, label.length * 16 + 44), px = R - pw;
  const idPill = o.id ? `<rect x="${px - 118}" y="34" width="106" height="42" rx="21" fill="#fff" fill-opacity=".16" stroke="#fff" stroke-opacity=".32"/><text x="${px - 65}" y="63" text-anchor="middle" font-family="${F}" font-size="22" font-weight="bold" fill="#fff">#${esc(o.id)}</text>` : '';
  let below = '';
  if (kind === 'panel') {
    let x = R;
    below = (o.cats || []).slice(0, 5).map(c => {
      const t = cat(c).slice(0, 14), w = Math.max(90, t.length * 17 + 36); x -= w;
      const r = `<rect x="${x}" y="212" width="${w}" height="44" rx="22" fill="#fff" fill-opacity=".14" stroke="#fff" stroke-opacity=".3"/><text x="${x + w / 2}" y="241" text-anchor="middle" font-family="${F}" font-size="21" fill="#fff">${esc(t)}</text>`;
      x -= 12; return r;
    }).join('');
  } else {
    const name = esc(cat(o.name));
    const av = o.avatar
      ? `<circle cx="${R - 34}" cy="232" r="38" fill="none" stroke="${CREAM}" stroke-width="4"/><image href="${o.avatar}" x="${R - 68}" y="198" width="68" height="68" preserveAspectRatio="xMidYMid slice" clip-path="url(#av)"/>` : '';
    const nx = o.avatar ? R - 88 : R;
    below = `${av}<text x="${nx}" y="222" text-anchor="end" font-family="${F}" font-size="17" fill="${CREAM}" fill-opacity=".85">${kind === 'ticket' ? 'صاحب التذكرة' : 'صاحب الطلب'}</text>
<text x="${nx}" y="254" text-anchor="end" font-family="${F}" font-size="30" font-weight="bold" fill="#fff">${name}</text>`;
    if (kind === 'ticket' && o.handler) below += `<text x="640" y="222" text-anchor="end" font-family="${F}" font-size="17" fill="${CREAM}" fill-opacity=".85">المسؤول</text><text x="640" y="254" text-anchor="end" font-family="${F}" font-size="30" font-weight="bold" fill="#fff">${esc(cat(o.handler))}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="32"/></clipPath><clipPath id="av"><circle cx="${R - 34}" cy="232" r="34"/></clipPath>
<radialGradient id="bgr" cx=".15" cy=".3" r=".95"><stop offset="0" stop-color="#A88C74"/><stop offset="1" stop-color="#85694F"/></radialGradient>
<linearGradient id="t1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D6C9C0"/><stop offset="1" stop-color="#BFAEA4"/></linearGradient>
<linearGradient id="t2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0E6E0"/><stop offset="1" stop-color="#DDD0C8"/></linearGradient>
<linearGradient id="t3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF8F3"/><stop offset="1" stop-color="#F1E4DC"/></linearGradient>
<filter id="sh" x="-30%" y="-30%" width="170%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="11" result="b"/><feOffset in="b" dx="4" dy="16" result="o"/><feFlood flood-color="#3b2a1c" flood-opacity=".42"/><feComposite in2="o" operator="in" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<g clip-path="url(#card)"><rect width="${W}" height="${H}" fill="url(#bgr)"/>
${logo(185, 150, 0.36)}
<rect x="${px}" y="34" width="${pw}" height="42" rx="21" fill="${CREAM}"/><text x="${px + pw / 2}" y="63" text-anchor="middle" font-family="${F}" font-size="22" font-weight="bold" fill="#85694F">${label}</text>
${idPill}
<text x="${R}" y="150" text-anchor="end" font-family="${F}" font-size="${big(title)}" font-weight="bold" fill="#fff">${esc(title)}</text>
<rect x="380" y="176" width="${R - 380}" height="2.5" rx="1.25" fill="${CREAM}" fill-opacity=".35"/>
${below}</g></svg>`;
}

const renderTicketCard = o => svgToPng(buildTicketSvg(o), 1100);
module.exports = { buildTicketSvg, renderTicketCard };
