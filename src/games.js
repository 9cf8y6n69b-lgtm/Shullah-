// ألعاب: حجرة ورقة مقص، إكس أو (لاعبين)، أسئلة، سلوتس، كرة الحظ، نرد، عملة
const { ActionRowBuilder, ButtonBuilder, ButtonStyle: S, EmbedBuilder } = require('discord.js');
const { COLORS, EPH } = require('./utils');

const pick = a => a[Math.floor(Math.random() * a.length)];
const NM = { allowedMentions: { parse: [] } };

/* ───── أسئلة ───── */
const QS = [
  ['ما عاصمة السعودية؟', ['جدة', 'الرياض', 'مكة', 'الدمام'], 1], ['كم عدد أيام الأسبوع؟', ['5', '6', '7', '8'], 2],
  ['ما أكبر كوكب في المجموعة الشمسية؟', ['الأرض', 'زحل', 'المشتري', 'المريخ'], 2], ['ما عاصمة الإمارات؟', ['دبي', 'أبوظبي', 'الشارقة', 'العين'], 1],
  ['كم عدد ألوان قوس قزح؟', ['5', '6', '7', '9'], 2], ['ما أسرع حيوان بري؟', ['الأسد', 'الفهد', 'الحصان', 'النمر'], 1],
  ['ما عاصمة مصر؟', ['الإسكندرية', 'القاهرة', 'الجيزة', 'أسوان'], 1], ['ما أطول نهر في العالم؟', ['النيل', 'الأمازون', 'الفرات', 'الدانوب'], 0],
  ['كم عدد قارات العالم؟', ['5', '6', '7', '8'], 2], ['ما هو الكوكب الأحمر؟', ['الزهرة', 'المريخ', 'عطارد', 'نبتون'], 1],
  ['ما عاصمة الكويت؟', ['الجهراء', 'الكويت', 'الأحمدي', 'حولي'], 1], ['من هو أطول حيوان في العالم؟', ['الفيل', 'الزرافة', 'الجمل', 'النعامة'], 1],
  ['كم يساوي 12 × 12؟', ['124', '132', '144', '154'], 2], ['ما أكبر محيط في العالم؟', ['الأطلسي', 'الهندي', 'المتجمد', 'الهادئ'], 3],
  ['ما عاصمة قطر؟', ['الدوحة', 'الوكرة', 'الخور', 'لوسيل'], 0], ['كم عدد أضلاع المسدس؟', ['5', '6', '7', '8'], 1],
  ['ما الغاز الذي نتنفسه ليبقينا أحياء؟', ['النيتروجين', 'الأكسجين', 'الهيدروجين', 'الهيليوم'], 1], ['في أي قارة تقع مصر؟', ['آسيا', 'أفريقيا', 'أوروبا', 'أمريكا'], 1],
];
const BALL = ['أكيد ✅', 'ايوه 👍', 'غالباً نعم', 'يمكن 🤔', 'مو متأكد، اسأل مرة ثانية', 'لا أظن', 'لا ❌', 'مستحيل 🚫', 'الأمور تقول نعم', 'تقدر تعتمد عليه'];
const RPS = { r: ['🪨', 'حجر'], p: ['📄', 'ورقة'], s: ['✂️', 'مقص'] };
const beats = { r: 's', p: 'r', s: 'p' };
const xos = new Map();

const rows = (...r) => r.map(c => new ActionRowBuilder().addComponents(c));
const bt = (id, label, style = S.Secondary, dis = false) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style).setDisabled(dis);

/* ───── الأمر ───── */
async function run(i) {
  const sub = i.options.getSubcommand();
  if (sub === 'coin') return i.reply(`🪙 ${pick(['وجه', 'كتابة'])}`);
  if (sub === 'dice') { const n = i.options.getInteger('sides') || 6; return i.reply(`🎲 طلع **${1 + Math.floor(Math.random() * n)}** (من ${n})`); }
  if (sub === '8ball') return i.reply({ content: `🎱 **${i.options.getString('question')}**\n${pick(BALL)}`, ...NM });
  if (sub === 'slots') {
    const sy = ['🍒', '🍋', '🍇', '🔔', '⭐', '💎'], r = [pick(sy), pick(sy), pick(sy)];
    const win = r[0] === r[1] && r[1] === r[2] ? '🎉 جاكبوت!' : new Set(r).size === 2 ? '✨ شبه فوز!' : '😅 حظ أوفر';
    return i.reply(`🎰 | ${r.join(' | ')} |\n${win}`);
  }
  if (sub === 'rps') {
    return i.reply({ embeds: [new EmbedBuilder().setColor(COLORS.main).setTitle('✊ حجرة ورقة مقص').setDescription('اختر حركتك ضد البوت:')],
      components: rows([...Object.entries(RPS).map(([k, [e, n]]) => bt(`g_rps_${i.user.id}_${k}`, `${e} ${n}`))]) });
  }
  if (sub === 'trivia') {
    const qi = Math.floor(Math.random() * QS.length), q = QS[qi];
    return i.reply({ embeds: [new EmbedBuilder().setColor(COLORS.gold).setTitle('🧠 سؤال').setDescription(`**${q[0]}**\n\nأول واحد يجاوب صح يفوز!`)],
      components: rows(q[1].map((o, k) => bt(`g_tr_${qi}_${k}`, o))) });
  }
  if (sub === 'xo') {
    const opp = i.options.getUser('opponent');
    if (opp.bot || opp.id === i.user.id) return i.reply({ content: '❌ اختر عضو حقيقي غيرك.', ...EPH });
    const msg = await i.reply({ ...xoView({ board: Array(9).fill(null), x: i.user.id, o: opp.id, turn: 'x' }), fetchReply: true });
    xos.set(msg.id, { board: Array(9).fill(null), x: i.user.id, o: opp.id, turn: 'x' });
    setTimeout(() => xos.delete(msg.id), 15 * 60000);
  }
}

/* ───── إكس أو ───── */
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
const winner = b => { for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a]; return null; };
function xoView(st, end) {
  const w = winner(st.board), full = st.board.every(Boolean), over = !!w || full || end;
  const head = w ? `🏆 الفائز: <@${st[w]}> (${w === 'x' ? '❌' : '⭕'})` : full ? '🤝 تعادل!' : `الدور على <@${st[st.turn]}> (${st.turn === 'x' ? '❌' : '⭕'})`;
  const comps = [0, 1, 2].map(r => new ActionRowBuilder().addComponents([0, 1, 2].map(c => {
    const k = r * 3 + c, v = st.board[k];
    return bt(`g_xo_${k}`, v === 'x' ? '❌' : v === 'o' ? '⭕' : '‎ ', v === 'x' ? S.Danger : v === 'o' ? S.Primary : S.Secondary, over || !!v);
  })));
  return { content: `❌ <@${st.x}>  ضد  ⭕ <@${st.o}>\n${head}`, components: comps, ...NM };
}

/* ───── الأزرار ───── */
async function handleButton(i) {
  const p = i.customId.split('_'); // g, kind, ...
  if (p[1] === 'rps') {
    if (p[2] !== i.user.id) return i.reply({ content: '❌ هذي اللعبة مو لك. اكتب `/game rps`.', ...EPH });
    const me = p[3], bot = pick(['r', 'p', 's']);
    const res = me === bot ? '🤝 تعادل!' : beats[me] === bot ? '🏆 فزت!' : '😢 البوت فاز!';
    return i.update({ embeds: [new EmbedBuilder().setColor(me === bot ? COLORS.gold : beats[me] === bot ? COLORS.green : COLORS.red).setTitle('✊ حجرة ورقة مقص')
      .setDescription(`أنت: ${RPS[me][0]} ${RPS[me][1]}\nالبوت: ${RPS[bot][0]} ${RPS[bot][1]}\n\n**${res}**`)], components: [] });
  }
  if (p[1] === 'tr') {
    const q = QS[+p[2]], ok = +p[3] === q[2];
    if (!ok) return i.reply({ content: '❌ إجابة خاطئة، جرب غيرك!', ...EPH });
    return i.update({ embeds: [new EmbedBuilder().setColor(COLORS.green).setTitle('🧠 سؤال').setDescription(`**${q[0]}**\n\n✅ الإجابة: **${q[1][q[2]]}**\n🏆 الفائز: <@${i.user.id}>`)], components: [], ...NM });
  }
  if (p[1] === 'xo') {
    const st = xos.get(i.message.id);
    if (!st) return i.reply({ content: '❌ انتهت اللعبة.', ...EPH });
    if (i.user.id !== st[st.turn]) return i.reply({ content: i.user.id === st.x || i.user.id === st.o ? '⏳ مو دورك.' : '❌ أنت مو من اللاعبين.', ...EPH });
    const k = +p[2];
    if (st.board[k]) return i.reply({ content: '❌ المربع مأخوذ.', ...EPH });
    st.board[k] = st.turn; st.turn = st.turn === 'x' ? 'o' : 'x';
    if (winner(st.board) || st.board.every(Boolean)) xos.delete(i.message.id);
    return i.update(xoView(st));
  }
}

module.exports = { run, handleButton };
