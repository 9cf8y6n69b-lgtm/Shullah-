// إيموجيات مخصصة بنفس ألوان الشعار (بني + كريمي). تتحول لـ PNG وتُرفع كإيموجيات للتطبيق تلقائياً.
const { svgToPng } = require('./render');

const C = '#FBF0EA', T = '#997D64';
const star = (cx, cy, R, r) => Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + i * Math.PI / 5, d = i % 2 ? r : R;
  return `${(cx + d * Math.cos(a)).toFixed(1)},${(cy + d * Math.sin(a)).toFixed(1)}`;
}).join(' ');
const st = (w = 11) => `fill="none" stroke="${C}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;

const ART = {
  ticket: `<path d="M24 46a8 8 0 0 1 8-8h64a8 8 0 0 1 8 8v10a9 9 0 0 0 0 18v10a8 8 0 0 1-8 8H32a8 8 0 0 1-8-8V74a9 9 0 0 0 0-18z" fill="${C}"/><path d="M78 44v40" stroke="${T}" stroke-width="4" stroke-dasharray="5 6" stroke-linecap="round"/><rect x="38" y="52" width="26" height="6" rx="3" fill="${T}"/><rect x="38" y="66" width="18" height="6" rx="3" fill="${T}"/>`,
  accept: `<path d="M34 66l20 20 40-44" ${st(15)}/>`,
  reject: `<path d="M40 40l48 48M88 40L40 88" ${st(15)}/>`,
  close: `<rect x="36" y="58" width="56" height="42" rx="9" fill="${C}"/><path d="M47 58V48a17 17 0 0 1 34 0v10" ${st(10)}/><circle cx="64" cy="76" r="6" fill="${T}"/><rect x="61" y="78" width="6" height="12" rx="3" fill="${T}"/>`,
  summon: `<circle cx="64" cy="24" r="5" fill="${C}"/><path d="M64 28c-17 0-27 13-27 30v14l-9 13h72l-9-13V58c0-17-10-30-27-30z" fill="${C}"/><path d="M52 92a12 12 0 0 0 24 0z" fill="${C}"/>`,
  transfer: `<path d="M30 48h60M76 34l16 14-16 14" ${st(11)}/><path d="M98 82H38M52 68L36 82l16 14" ${st(11)}/>`,
  user: `<circle cx="64" cy="48" r="17" fill="${C}"/><path d="M30 102c0-20 14-32 34-32s34 12 34 32z" fill="${C}"/>`,
  staff: `<path d="M64 24l34 12v26c0 22-14 36-34 44-20-8-34-22-34-44V36z" fill="${C}"/><path d="M48 64l12 12 22-24" fill="none" stroke="${T}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`,
  crown: `<path d="M28 92L22 46l24 18 18-30 18 30 24-18-6 46z" fill="${C}" stroke="${C}" stroke-width="5" stroke-linejoin="round"/><rect x="30" y="98" width="68" height="9" rx="4.5" fill="${C}"/>`,
  star: `<polygon points="${star(64, 67, 41, 18)}" fill="${C}" stroke="${C}" stroke-width="7" stroke-linejoin="round"/>`,
  chat: `<path d="M28 40a12 12 0 0 1 12-12h48a12 12 0 0 1 12 12v32a12 12 0 0 1-12 12H62L42 102V84h-2a12 12 0 0 1-12-12z" fill="${C}"/><circle cx="50" cy="56" r="5" fill="${T}"/><circle cx="64" cy="56" r="5" fill="${T}"/><circle cx="78" cy="56" r="5" fill="${T}"/>`,
  voice: `<rect x="50" y="22" width="28" height="48" rx="14" fill="${C}"/><path d="M36 62a28 28 0 0 0 56 0" ${st(9)}/><path d="M64 90v14M48 106h32" ${st(9)}/>`,
  level: `<path d="M64 24l36 40H80v36H48V64H28z" fill="${C}" stroke="${C}" stroke-width="5" stroke-linejoin="round"/>`,
  trophy: `<path d="M42 28h44v26a22 22 0 0 1-44 0z" fill="${C}"/><path d="M42 36H28v6a16 16 0 0 0 16 16M86 36h14v6a16 16 0 0 1-16 16" ${st(8)}/><rect x="58" y="74" width="12" height="16" fill="${C}"/><rect x="42" y="90" width="44" height="10" rx="5" fill="${C}"/>`,
  warn: `<path d="M64 28L102 92H26z" fill="${C}" stroke="${C}" stroke-width="9" stroke-linejoin="round"/><rect x="60" y="50" width="8" height="22" rx="4" fill="${T}"/><circle cx="64" cy="81" r="5" fill="${T}"/>`,
  ban: `<g transform="rotate(-40 64 60)"><rect x="34" y="26" width="60" height="26" rx="7" fill="${C}"/><rect x="58" y="50" width="12" height="54" rx="6" fill="${C}"/></g><rect x="30" y="102" width="46" height="8" rx="4" fill="${C}"/>`,
  timeout: `<circle cx="64" cy="64" r="38" ${st(11)}/><path d="M64 42v24l16 10" ${st(9)}/>`,
  kick: `<path d="M70 32H44a8 8 0 0 0-8 8v48a8 8 0 0 0 8 8h26" ${st(10)}/><path d="M58 64h46M90 48l16 16-16 16" ${st(10)}/>`,
  info: `<circle cx="64" cy="64" r="40" fill="${C}"/><circle cx="64" cy="44" r="6" fill="${T}"/><rect x="58" y="56" width="12" height="34" rx="6" fill="${T}"/>`,
  image: `<rect x="24" y="32" width="80" height="64" rx="10" fill="none" stroke="${C}" stroke-width="9"/><circle cx="82" cy="54" r="8" fill="${C}"/><path d="M32 88l22-24 18 20 12-12 18 16z" fill="${C}"/>`,
  settings: `${[0, 45, 90, 135].map(a => `<rect x="57" y="20" width="14" height="88" rx="5" fill="${C}" transform="rotate(${a} 64 64)"/>`).join('')}<circle cx="64" cy="64" r="28" fill="${C}"/><circle cx="64" cy="64" r="13" fill="${T}"/>`,
  folder: `<path d="M24 44a8 8 0 0 1 8-8h20l10 10h34a8 8 0 0 1 8 8v36a8 8 0 0 1-8 8H32a8 8 0 0 1-8-8z" fill="${C}"/>`,
  xp: `<path d="M74 22L38 70h24l-8 36 38-52H68z" fill="${C}" stroke="${C}" stroke-width="5" stroke-linejoin="round"/>`,
};

const DOT = { dot_green: ['#9DF5D2', '#2FB584'], dot_yellow: ['#FFE6A6', '#E0A12A'], dot_red: ['#FFA3A7', '#CC3A40'] };
const NAMES = [...Object.keys(ART), ...Object.keys(DOT)];

const FALLBACK = { ticket: '🎫', accept: '✅', reject: '❌', close: '🔒', summon: '🔔', transfer: '🔁', user: '👤', staff: '🛡️', crown: '👑', star: '⭐',
  chat: '💬', voice: '🎙️', level: '📈', trophy: '🏆', warn: '⚠️', ban: '🔨', timeout: '⏳', kick: '👢', info: 'ℹ️', image: '🖼️', settings: '⚙️',
  folder: '📁', xp: '⚡', dot_green: '🟢', dot_yellow: '🟡', dot_red: '🔴' };

function svgFor(name) {
  if (DOT[name]) {
    const [a, b] = DOT[name];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><defs><radialGradient id="d" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient></defs><circle cx="64" cy="64" r="46" fill="url(#d)"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128"><defs>
<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#AD917A"/><stop offset="1" stop-color="#85694F"/></linearGradient>
<filter id="s" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="b"/><feOffset in="b" dy="3" result="o"/><feFlood flood-color="#3b2a1c" flood-opacity=".4"/><feComposite in2="o" operator="in" result="sh"/><feMerge><feMergeNode in="sh"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
<rect x="4" y="4" width="120" height="120" rx="30" fill="url(#g)"/><rect x="4.5" y="4.5" width="119" height="119" rx="29.5" fill="none" stroke="#fff" stroke-opacity=".22"/>
<g filter="url(#s)">${ART[name]}</g></svg>`;
}

const pngCache = {};
const renderPng = name => (pngCache[name] ||= svgToPng(svgFor(name), 128));

const CACHE = {}, IDS = {};
const E = name => CACHE[name] || FALLBACK[name] || '';

async function ensureEmojis(client) {
  try {
    const mgr = client.application?.emojis;
    if (!mgr) return { ok: 0, total: NAMES.length, error: 'نسخة discord.js ما تدعم إيموجيات التطبيق' };
    const existing = await mgr.fetch();
    const byName = new Map([...existing.values()].map(e => [e.name, e]));
    let ok = 0;
    for (const n of NAMES) {
      const full = `sh_${n}`;
      let e = byName.get(full);
      if (!e) {
        try { e = await mgr.create({ attachment: renderPng(n), name: full }); }
        catch (err) { console.warn(`⚠️ تعذر رفع إيموجي ${full}: ${err.message}`); continue; }
      }
      CACHE[n] = e.toString(); IDS[n] = e.id; ok++;
    }
    console.log(`✅ إيموجيات البوت جاهزة (${ok}/${NAMES.length})`);
    return { ok, total: NAMES.length };
  } catch (e) {
    console.warn('⚠️ الإيموجيات المخصصة غير متاحة، بنستخدم الإيموجيات العادية:', e.message);
    return { ok: 0, total: NAMES.length, error: e.message };
  }
}

module.exports = { E, IDS, NAMES, svgFor, renderPng, ensureEmojis, FALLBACK };
