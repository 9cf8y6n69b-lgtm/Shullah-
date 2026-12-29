require('dotenv').config();
const { Client, GatewayIntentBits: G, Partials, Events } = require('discord.js');
const { handlers, canUse, resolveCommand, buildCommands } = require('./commands');
const T = require('./tickets');
const { handleMessage, startVoiceLoop } = require('./leveling');
const { handlePrefix } = require('./prefix');
const { ensureEmojis } = require('./emojis');
const startDashboard = require('./dashboard');
const logs = require('./logs');
const welcome = require('./welcome');
const line = require('./line');
const moderation = require('./moderation');
const autoreply = require('./autoreply');
const protect = require('./protect');
const tempvoice = require('./tempvoice');
const games = require('./games');
const staffcard = require('./staffcard');
const { startBackupLoop } = require('./backup');
const { EPH } = require('./utils');

const client = new Client({
  intents: [G.Guilds, G.GuildMembers, G.GuildMessages, G.MessageContent, G.GuildVoiceStates, G.GuildModeration],
  partials: [Partials.Channel, Partials.Message, Partials.GuildMember],
});
logs.register(client);     // لوقات السيرفر (أعضاء / رسائل / فويس / رتب / رومات)
welcome.register(client);  // ترحيب + رتبة تلقائية
protect.register(client);
tempvoice.register(client);
moderation.register(client); // استرجاع الرتب + سجن مستمر + بلاك ليست

// يسجّل أوامر السلاش + الاختصارات (تُستدعى أيضاً من الداشبورد بعد الحفظ)
client.registerGuild = async guild => {
  try {
    const cmds = buildCommands(guild.id);
    await guild.commands.set(cmds);
    console.log(`✅ تم تحميل ${cmds.length} أمر في سيرفر: ${guild.name}`);
    return true;
  } catch (e) {
    console.error(`❌ فشل تحميل الأوامر في ${guild.name}: ${e.message}`);
    return false;
  }
};

client.once(Events.ClientReady, async () => {
  console.log(`✅ البوت اشتغل: ${client.user.tag} | عدد السيرفرات: ${client.guilds.cache.size}`);
  for (const g of client.guilds.cache.values()) await client.registerGuild(g);
  await ensureEmojis(client);
  startVoiceLoop(client);
  moderation.startLoops(client);
  startBackupLoop(client);
  console.log('🚀 كل شي جاهز');
});
client.on(Events.GuildCreate, g => client.registerGuild(g));
client.on(Events.MessageCreate, m => { handleMessage(m); handlePrefix(m); line.handle(m); autoreply.handle(m).catch(() => {}); staffcard.handle(m).catch(() => {}); });

client.on(Events.InteractionCreate, async i => {
  try {
    if (i.isChatInputCommand()) {
      const name = resolveCommand(i.guildId, i.commandName);
      if (!name || !handlers[name]) return;
      if (!canUse(i.member, name)) return await i.reply({ content: '❌ ما عندك صلاحية لهذا الأمر.', ...EPH });
      return await handlers[name](i);
    }
    if (i.isStringSelectMenu()) {
      if (i.customId === 'ticket_open') return await T.openTicket(i);
      if (i.customId === 't_transfer_sel') return await T.tTransferSel(i);
    }
    if (i.isUserSelectMenu() && i.customId.startsWith('tvsel_')) return await tempvoice.handleSelect(i);
    if (i.isButton()) {
      const id = i.customId;
      if (id.startsWith('tv_')) return await tempvoice.handle(i);
      if (id.startsWith('g_')) return await games.handleButton(i);
      if (id.startsWith('tbtn_')) return await T.openTicketBtn(i);
      if (id.startsWith('req_accept_')) return await T.reqAccept(i);
      if (id.startsWith('req_reject_')) return await T.reqRejectModal(i);
      if (id === 't_close') return await T.closeModal(i);
      if (id === 't_summon') return await T.tSummon(i);
      if (id === 't_askrate') return await T.askRate(i);
      if (id.startsWith('trate_')) return await T.rateInTicket(i);
      if (id.startsWith('tskip_')) return await T.skipRating(i);
      if (id === 't_transfer') return await T.tTransfer(i);
      if (id.startsWith('cb_')) return await T.customButton(i);
      if (id.startsWith('rate_')) return await T.rate(i);
    }
    if (i.isModalSubmit()) {
      const id = i.customId;
      if (id.startsWith('tvm_')) return await tempvoice.handleModal(i);
      if (id.startsWith('tmodal_')) return await T.submitRequest(i);
      if (id.startsWith('rejmodal_')) return await T.reqRejectSubmit(i);
      if (id === 'close_modal') return await T.closeTicket(i);
    }
  } catch (e) {
    console.error(e);
    const m = { content: '❌ صار خطأ غير متوقع.', ...EPH };
    (i.replied || i.deferred ? i.followUp(m) : i.reply(m)).catch(() => {});
  }
});

process.on('unhandledRejection', e => console.error('unhandledRejection:', e));
client.on(Events.Error, e => console.error('client error:', e));
client.on(Events.Warn, m => console.warn('warn:', m));
client.on(Events.ShardError, e => console.error('❌ shard error:', e.message));
client.on(Events.ShardDisconnect, (ev, id) => console.error(`❌ shard ${id} انقطع، الكود: ${ev.code}`));
const dbg = m => console.log('[debug]', m);
client.on(Events.Debug, dbg);
client.once(Events.ClientReady, () => client.off(Events.Debug, dbg));

// الداشبورد يشتغل أولاً عشان Render يلقى البورت حتى لو الاتصال بديسكورد تأخر
startDashboard(client);

// ننظف التوكن من المسافات وعلامات التنصيص وكلمة Bot
const TOKEN = (process.env.TOKEN || '').trim().replace(/^["']|["']$/g, '').replace(/^Bot\s+/i, '').trim();
if (!TOKEN) console.error('❌ متغير TOKEN غير موجود في Environment');
else console.log(`🔑 طول التوكن: ${TOKEN.length} حرف (الصحيح غالباً 70-72)`);

// فحص مباشر: يبين هل التوكن صح وهل ديسكورد يقبل الاتصال من هذا السيرفر
(async () => {
  try {
    const r = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bot ${TOKEN}` } });
    const t = await r.text();
    if (r.status === 200) console.log(`🔎 فحص التوكن: ✅ صحيح (${JSON.parse(t).username})`);
    else if (r.status === 401) console.error('🔎 فحص التوكن: ❌ التوكن غلط (401). سوّ Reset Token وانسخه من جديد.');
    else console.error(`🔎 فحص التوكن: ⚠️ HTTP ${r.status} — غالباً ديسكورد حاجب عنوان الاستضافة مؤقتاً. ${t.slice(0, 100)}`);
  } catch (e) { console.error('🔎 تعذر الوصول لديسكورد من السيرفر:', e.message); }
})();

console.log('⏳ جاري تسجيل دخول البوت لديسكورد...');
const waiting = setTimeout(() => console.error('⚠️ مر 30 ثانية والبوت ما اتصل. شوف سطور [debug] و 🔎 فوق.'), 30000);
client.once(Events.ClientReady, () => clearTimeout(waiting));
client.login(TOKEN).catch(e => { clearTimeout(waiting); console.error('❌ فشل تسجيل الدخول:', e.message); });
