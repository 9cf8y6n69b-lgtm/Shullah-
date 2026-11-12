require('dotenv').config();
const { Client, GatewayIntentBits: G, Partials, Events } = require('discord.js');
const { handlers, canUse, resolveCommand, buildCommands } = require('./commands');
const T = require('./tickets');
const { handleMessage, startVoiceLoop } = require('./leveling');
const { handlePrefix } = require('./prefix');
const startDashboard = require('./dashboard');
const { EPH } = require('./utils');

const client = new Client({
  intents: [
    G.Guilds,
    G.GuildMembers,
    G.GuildMessages,
    G.MessageContent,
    G.GuildVoiceStates
  ],
  partials: [Partials.Channel],
});

// يسجّل أوامر السلاش + الاختصارات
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
  startVoiceLoop(client);
  console.log('🚀 كل شي جاهز');
});

client.on(Events.GuildCreate, g => client.registerGuild(g));
client.on(Events.MessageCreate, m => { handleMessage(m); handlePrefix(m); });

client.on(Events.InteractionCreate, async i => {
  try {
    if (i.isChatInputCommand()) {
      const name = resolveCommand(i.guildId, i.commandName);
      if (!name || !handlers[name]) return;
      if (!canUse(i.member, name)) return await i.reply({ content: '❌ ما عندك صلاحية لهذا الأمر.', ...EPH });
      return await handlers[name](i);
    }
    if (i.isStringSelectMenu() && i.customId === 'ticket_open') return await T.openTicket(i);
    if (i.isButton()) {
      if (i.customId === 'claim_ticket') return await T.claim(i);
      if (i.customId === 'close_ticket') return await T.closeModal(i);
      if (i.customId.startsWith('rate_')) return await T.rate(i);
    }
    if (i.isModalSubmit() && i.customId === 'close_modal') return await T.closeTicket(i);
  } catch (e) {
    console.error(e);
    const m = { content: '❌ صار خطأ غير متوقع.', ...EPH };
    (i.replied || i.deferred ? i.followUp(m) : i.reply(m)).catch(() => {});
  }
});

process.on('unhandledRejection', e => console.error('unhandledRejection:', e));
client.on(Events.Error, e => console.error('client error:', e));

// تشغيل الداشبورد أولاً عشان رندر يلقى البورت
startDashboard(client);

// التحقق من التوكن وتسجيل الدخول بشكل آمن
if (!process.env.TOKEN) {
  console.error('❌ متغير TOKEN غير موجود في Environment في رندر');
} else {
  console.log('⏳ جاري تسجيل دخول البوت لديسكورد...');
  
  const waiting = setTimeout(() => {
    console.error('⚠️ مر 30 ثانية والبوت ما اتصل. تأكد من صحة TOKEN ومن تفعيل الـ Intents في بوابة المطورين.');
  }, 30000);

  client.once(Events.ClientReady, () => {
    clearTimeout(waiting);
  });

  client.login(process.env.TOKEN).catch(e => {
    clearTimeout(waiting);
    console.error('❌ فشل تسجيل الدخول:', e.message);
  });
}
