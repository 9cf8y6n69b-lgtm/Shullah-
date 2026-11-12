// كرت الترحيب بنفس ستايل الشعار (بني + مربعات كريمية مائلة)
const { svgToPng, FONT_FAMILY: F } = require('./render');
const { logo, esc, clean, fmt } = require('./rankcard');

const CREAM = '#FBF0EA';

// o: { name, avatar, bg, count, server, title, showName(=true), showCount(=true) }
function buildWelcomeSvg(o) {
  const W = 1100, H = 440, title = String(o.title || 'أهلاً بك').slice(0, 24), name = clean(o.name), initial = esc([...name][0] || '?');
  const avatar = o.avatar
    ? `<image href="${o.avatar}" x="710" y="40" width="120" height="120" preserveAspectRatio="xMidYMid slice" clip-path="url(#av)"/>`
    : `<circle cx="770" cy="100" r="60" fill="${CREAM}"/><text x="770" y="118" text-anchor="middle" font-family="${F}" font-size="54" font-weight="bold" fill="#977B63">${initial}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<clipPath id="card"><rect width="${W}" height="${H}" rx="38"/></clipPath>
<clipPath id="av"><circle cx="770" cy="100" r="60"/></clipPath>
<radialGradient id="bgr" cx=".18" cy=".3" r=".95"><stop offset="0" stop-color="#A88C74"/><stop offset="1" stop-color="#85694F"/></radialGradient>
<linearGradient id="t1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D6C9C0"/><stop offset="1" stop-color="#BFAEA4"/></linearGradient>
<linearGradient id="t2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0E6E0"/><stop offset="1" stop-color="#DDD0C8"/></linearGradient>
<linearGradient id="t3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF8F3"/><stop offset="1" stop-color="#F1E4DC"/></linearGradient>
<filter id="sh" x="-30%" y="-30%" width="170%" height="180%"><feGaussianBlur in="SourceAlpha" stdDeviation="11" result="b"/><feOffset in="b" dx="4" dy="16" result="o"/><feFlood flood-color="#3b2a1c" flood-opacity=".42"/><feComposite in2="o" operator="in" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${H}" fill="url(#bgr)"/>
${o.bg ? `<image href="${o.bg}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/><rect width="${W}" height="${H}" fill="#6f5441" fill-opacity=".45"/>` : ''}
${logo(250, 225, 0.62)}
<circle cx="770" cy="100" r="66" fill="none" stroke="${CREAM}" stroke-width="6"/>
${avatar}
<text x="770" y="236" text-anchor="middle" font-family="${F}" font-size="${title.length > 12 ? 48 : 66}" font-weight="bold" fill="#fff">${esc(title)}</text>
${o.showName === false ? '' : `<text x="770" y="296" text-anchor="middle" font-family="${F}" font-size="42" font-weight="bold" fill="${CREAM}">${esc(name)}</text>`}
${o.showCount === false ? '' : `<rect x="640" y="320" width="260" height="46" rx="23" fill="#fff" fill-opacity=".16" stroke="#fff" stroke-opacity=".3"/>
<text x="770" y="352" text-anchor="middle" font-family="${F}" font-size="24" fill="#fff">العضو رقم ${esc(fmt(o.count))}</text>`}
<text x="770" y="406" text-anchor="middle" font-family="${F}" font-size="22" fill="${CREAM}" fill-opacity=".85">${esc(String(o.server || '').slice(0, 40))}</text>
</g></svg>`;
}

const renderWelcomeCard = o => svgToPng(buildWelcomeSvg(o), 1100);
module.exports = { buildWelcomeSvg, renderWelcomeCard };
