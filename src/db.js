let DatabaseSync;
try { ({ DatabaseSync } = require('node:sqlite')); } // مدمجة في Node 22.13+ (ما تحتاج بناء)
catch {
  console.error(`❌ نسخة Node الحالية (${process.version}) قديمة. غيّر NODE_VERSION في Render إلى 22 ثم Clear build cache & deploy.`);
  process.exit(1);
}
console.log(`ℹ️ Node ${process.version}`);
const db = new DatabaseSync(process.env.DB_PATH || 'data.db');
db.exec('PRAGMA journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS settings(guild_id TEXT PRIMARY KEY, ticket_category TEXT, staff_role TEXT, senior_role TEXT, log_channel TEXT, levelup_channel TEXT);
CREATE TABLE IF NOT EXISTS users(guild_id TEXT, user_id TEXT, chat_xp INTEGER DEFAULT 0, voice_xp INTEGER DEFAULT 0, messages INTEGER DEFAULT 0, voice_seconds INTEGER DEFAULT 0, PRIMARY KEY(guild_id,user_id));
CREATE TABLE IF NOT EXISTS staff(guild_id TEXT, user_id TEXT, points INTEGER DEFAULT 0, claims INTEGER DEFAULT 0, closed INTEGER DEFAULT 0, rating_sum INTEGER DEFAULT 0, rating_count INTEGER DEFAULT 0, PRIMARY KEY(guild_id,user_id));
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, channel_id TEXT, user_id TEXT, category TEXT, claimed_by TEXT, status TEXT DEFAULT 'open', created_at INTEGER, closed_at INTEGER, close_reason TEXT, rating INTEGER);
CREATE TABLE IF NOT EXISTS warnings(id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, user_id TEXT, mod_id TEXT, reason TEXT, created_at INTEGER);
`);

db.exec(`
CREATE TABLE IF NOT EXISTS ticket_cats(id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, emoji TEXT, label TEXT);
CREATE TABLE IF NOT EXISTS command_config(guild_id TEXT, command TEXT, aliases TEXT DEFAULT '', role_id TEXT, PRIMARY KEY(guild_id,command));
`);
const addCol = (t, c, d) => { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${d}`); } catch {} };
['mod_log_channel', 'prefix', 'panel_channel', 'panel_title', 'panel_desc'].forEach(c => addCol('settings', c, 'TEXT'));
addCol('tickets', 'msg_id', 'TEXT');

db.exec(`
CREATE TABLE IF NOT EXISTS transfer_roles(guild_id TEXT, role_id TEXT, PRIMARY KEY(guild_id,role_id));
CREATE TABLE IF NOT EXISTS level_rewards(id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, kind TEXT, level INTEGER, role_id TEXT);
`);
['request_channel', 'panel_image', 'accept_title', 'accept_desc', 'accept_image', 'rank_bg'].forEach(c => addCol('settings', c, 'TEXT'));
['problem', 'req_msg_id', 'req_channel', 'transfer_role'].forEach(c => addCol('tickets', c, 'TEXT'));
['panel_style', 'ticket_log_channel', 'archive_channel', 'log_members', 'log_messages', 'log_voice', 'log_roles', 'log_server',
  'welcome_channel', 'welcome_msg', 'welcome_bg', 'welcome_role', 'welcome_mention', 'welcome_name', 'welcome_count', 'welcome_title', 'welcome_image_mode'].forEach(c => addCol('settings', c, 'TEXT'));
addCol('tickets', 'accepted_at', 'INTEGER');
['pending_close_by', 'pending_close_reason'].forEach(c => addCol('tickets', c, 'TEXT'));
['line_image', 'staff_card_trigger', 'staff_card_channel'].forEach(c => addCol('settings', c, 'TEXT'));
db.exec(`CREATE TABLE IF NOT EXISTS line_channels(guild_id TEXT, channel_id TEXT, PRIMARY KEY(guild_id,channel_id))`);
// أرشيف التذاكر: كل الرسائل تنحفظ (مضغوطة) عشان تنعرض من الداشبورد حتى بعد حذف القناة
db.exec(`CREATE TABLE IF NOT EXISTS ticket_archive(ticket_id INTEGER PRIMARY KEY, guild_id TEXT, messages INTEGER, data BLOB, archive_channel TEXT, archive_msg TEXT, created_at INTEGER)`);
db.exec(`CREATE TABLE IF NOT EXISTS custom_buttons(id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, place TEXT, label TEXT, emoji TEXT, style TEXT, kind TEXT, value TEXT)`);

const SETTING_KEYS = ['ticket_category', 'staff_role', 'senior_role', 'log_channel', 'levelup_channel', 'mod_log_channel', 'panel_channel', 'prefix', 'panel_title', 'panel_desc',
  'request_channel', 'panel_image', 'accept_title', 'accept_desc', 'accept_image', 'rank_bg',
  'panel_style', 'ticket_log_channel', 'archive_channel', 'log_members', 'log_messages', 'log_voice', 'log_roles', 'log_server',
  'welcome_channel', 'welcome_msg', 'welcome_bg', 'welcome_role', 'welcome_mention', 'welcome_name', 'welcome_count', 'welcome_title', 'welcome_image_mode',
  'line_image', 'staff_card_trigger', 'staff_card_channel'];

const getSettings = g => db.prepare('SELECT * FROM settings WHERE guild_id=?').get(g) || { guild_id: g };
function setSetting(g, k, v) {
  if (!SETTING_KEYS.includes(k)) return;
  db.prepare('INSERT OR IGNORE INTO settings(guild_id) VALUES(?)').run(g);
  db.prepare(`UPDATE settings SET ${k}=? WHERE guild_id=?`).run(v || null, g);
}
function getUser(g, u) {
  db.prepare('INSERT OR IGNORE INTO users(guild_id,user_id) VALUES(?,?)').run(g, u);
  return db.prepare('SELECT * FROM users WHERE guild_id=? AND user_id=?').get(g, u);
}
function getStaff(g, u) {
  db.prepare('INSERT OR IGNORE INTO staff(guild_id,user_id) VALUES(?,?)').run(g, u);
  return db.prepare('SELECT * FROM staff WHERE guild_id=? AND user_id=?').get(g, u);
}
function addPoints(g, u, n) {
  getStaff(g, u);
  db.prepare('UPDATE staff SET points=MAX(points+?,0) WHERE guild_id=? AND user_id=?').run(n, g, u);
  return getStaff(g, u);
}
function addClaim(g, u) {
  getStaff(g, u);
  db.prepare('UPDATE staff SET points=points+1, claims=claims+1 WHERE guild_id=? AND user_id=?').run(g, u);
  return getStaff(g, u);
}
function addClosed(g, u) {
  getStaff(g, u);
  db.prepare('UPDATE staff SET closed=closed+1 WHERE guild_id=? AND user_id=?').run(g, u);
}
const getTicketByChannel = c => db.prepare('SELECT * FROM tickets WHERE channel_id=?').get(c);
const getTicket = id => db.prepare('SELECT * FROM tickets WHERE id=?').get(id);

const DEFAULT_CATS = [['❓', 'استفسار'], ['📢', 'شكوى'], ['🛠', 'دعم فني'], ['💰', 'تعويض']];
function getCats(g) {
  let r = db.prepare('SELECT * FROM ticket_cats WHERE guild_id=? ORDER BY id').all(g);
  if (!r.length) {
    const ins = db.prepare('INSERT INTO ticket_cats(guild_id,emoji,label) VALUES(?,?,?)');
    DEFAULT_CATS.forEach(x => ins.run(g, ...x));
    r = db.prepare('SELECT * FROM ticket_cats WHERE guild_id=? ORDER BY id').all(g);
  }
  return r;
}
const allCmds = g => db.prepare('SELECT * FROM command_config WHERE guild_id=?').all(g);
const getCmd = (g, c) => db.prepare('SELECT * FROM command_config WHERE guild_id=? AND command=?').get(g, c);
function setCmd(g, c, aliases, role) {
  db.prepare('INSERT OR IGNORE INTO command_config(guild_id,command) VALUES(?,?)').run(g, c);
  db.prepare('UPDATE command_config SET aliases=?, role_id=? WHERE guild_id=? AND command=?').run(aliases || '', role || null, g, c);
}

db.exec(`CREATE TABLE IF NOT EXISTS role_perms(guild_id TEXT, role_id TEXT, command TEXT, PRIMARY KEY(guild_id,role_id,command))`);
const getRolePerms = g => db.prepare('SELECT * FROM role_perms WHERE guild_id=? ORDER BY role_id, command').all(g);
const addRolePerm = (g, r, c) => db.prepare('INSERT OR IGNORE INTO role_perms(guild_id,role_id,command) VALUES(?,?,?)').run(g, r, c);
const removeRolePerm = (g, r, c) => db.prepare('DELETE FROM role_perms WHERE guild_id=? AND role_id=? AND command=?').run(g, r, c);
const clearRolePerms = (g, r) => db.prepare('DELETE FROM role_perms WHERE guild_id=? AND role_id=?').run(g, r);

const getTransferRoles = g => db.prepare('SELECT role_id FROM transfer_roles WHERE guild_id=?').all(g).map(r => r.role_id);
const getRewards = (g, kind) => (kind
  ? db.prepare('SELECT * FROM level_rewards WHERE guild_id=? AND kind=? ORDER BY level').all(g, kind)
  : db.prepare('SELECT * FROM level_rewards WHERE guild_id=? ORDER BY kind, level').all(g));

const getButtons = (g, place) => db.prepare('SELECT * FROM custom_buttons WHERE guild_id=? AND place=? ORDER BY id').all(g, place);
const getButton = id => db.prepare('SELECT * FROM custom_buttons WHERE id=?').get(id);

// إعدادات حرة (مفتاح/قيمة) للأنظمة الجديدة: حماية، سجن، رومات مؤقتة...
db.exec(`CREATE TABLE IF NOT EXISTS cfg(guild_id TEXT, k TEXT, v TEXT, PRIMARY KEY(guild_id,k))`);
db.exec(`CREATE TABLE IF NOT EXISTS jail(guild_id TEXT, user_id TEXT, roles TEXT, reason TEXT, mod_id TEXT, until INTEGER, created_at INTEGER, PRIMARY KEY(guild_id,user_id))`);
db.exec(`CREATE TABLE IF NOT EXISTS blacklist(guild_id TEXT, user_id TEXT, reason TEXT, mod_id TEXT, created_at INTEGER, PRIMARY KEY(guild_id,user_id))`);
db.exec(`CREATE TABLE IF NOT EXISTS autoreplies(id INTEGER PRIMARY KEY AUTOINCREMENT, guild_id TEXT, scope TEXT DEFAULT 'all', trigger TEXT, reply TEXT, mode TEXT DEFAULT 'contains')`);
db.exec(`CREATE TABLE IF NOT EXISTS tempvoice(channel_id TEXT PRIMARY KEY, guild_id TEXT, owner_id TEXT, created_at INTEGER)`);
db.exec(`CREATE TABLE IF NOT EXISTS saved_roles(guild_id TEXT, user_id TEXT, roles TEXT, saved_at INTEGER, PRIMARY KEY(guild_id,user_id))`);
// تحديث لمرة واحدة: البادئة "-" وأزرار التذاكر الأربعة
if (!db.prepare("SELECT 1 FROM cfg WHERE guild_id='' AND k='update2'").get()) {
  db.exec("UPDATE settings SET prefix='-', panel_style='buttons'; DELETE FROM ticket_cats; INSERT INTO cfg(guild_id,k,v) VALUES('','update2','1')");
}
const getCfg = (g, k, d = null) => { const r = db.prepare('SELECT v FROM cfg WHERE guild_id=? AND k=?').get(g, k); return r ? r.v : d; };
const setCfg = (g, k, v) => (v === null || v === undefined || v === '' ? db.prepare('DELETE FROM cfg WHERE guild_id=? AND k=?').run(g, k) : db.prepare('INSERT OR REPLACE INTO cfg(guild_id,k,v) VALUES(?,?,?)').run(g, k, String(v)));
const cfgOn = (g, k, d = true) => { const v = getCfg(g, k); return v === null ? d : v === '1'; };
const getLineChannels = g => db.prepare('SELECT channel_id FROM line_channels WHERE guild_id=?').all(g).map(r => r.channel_id);
const isLineChannel = (g, c) => !!db.prepare('SELECT 1 FROM line_channels WHERE guild_id=? AND channel_id=?').get(g, c);
const getArchive = id => db.prepare('SELECT * FROM ticket_archive WHERE ticket_id=?').get(id);

module.exports = { getRolePerms, addRolePerm, removeRolePerm, clearRolePerms, getCfg, setCfg, cfgOn, getLineChannels, isLineChannel, getArchive, getButtons, getButton, getTransferRoles, getRewards, getCats, allCmds, getCmd, setCmd, raw: db, SETTING_KEYS, getSettings, setSetting, getUser, getStaff, addPoints, addClaim, addClosed, getTicketByChannel, getTicket };
