// نسخة احتياطية كاملة (الكود + قاعدة البيانات) ترسل لآيدي محدد
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { AttachmentBuilder } = require('discord.js');
const db = require('./db');

const BACKUP_TO = process.env.BACKUP_ID || '1345715711095472280';
const HOURS = Number(process.env.BACKUP_HOURS || 24); // 0 = بدون تلقائي
const ROOT = path.join(__dirname, '..');
const PART = 9 * 1024 * 1024; // حد الملف في ديسكورد
// ما ننسخ الأسرار (التوكن وكلمة سر الداشبورد) ولا المكتبات
const SKIP = /^(node_modules|\.git|\.env.*)$|\.(db|db-wal|db-shm|log)$/i;

const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  if (SKIP.test(e.name)) return [];
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p) : e.isFile() ? [p] : [];
});

function zip(entries) {
  const parts = [], central = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const n = Buffer.from(name), comp = zlib.deflateRawSync(data), crc = zlib.crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(33, 12);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(offset, 42);
    parts.push(h, n, comp); central.push(c, n);
    offset += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

function build() {
  const tmp = path.join(os.tmpdir(), `backup-${Date.now()}.db`);
  try {
    db.raw.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`); // لقطة سليمة والبوت شغال
    const files = walk(ROOT).map(f => [path.relative(ROOT, f).split(path.sep).join('/'), fs.readFileSync(f)]);
    return zip([...files, ['data.db', fs.readFileSync(tmp)]]);
  } finally { fs.rmSync(tmp, { force: true }); }
}

let busy = false;
async function sendBackup(client) {
  if (busy) return { ok: false, msg: '⏳ فيه نسخة قيد الإرسال.' };
  busy = true;
  try {
    // الآيدي ممكن يكون حساب (خاص) أو روم
    const dest = await client.users.fetch(BACKUP_TO).catch(() => null) || await client.channels.fetch(BACKUP_TO).catch(() => null);
    if (!dest?.send) return { ok: false, msg: '❌ ما لقيت وجهة النسخة الاحتياطية.' };
    const buf = build(), total = Math.ceil(buf.length / PART);
    const name = `backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.zip`;
    for (let i = 0; i < total; i++) {
      await dest.send({
        content: `🗄 نسخة احتياطية <t:${Math.floor(Date.now() / 1000)}:F>${total > 1 ? ` (جزء ${i + 1}/${total})` : ''}`,
        files: [new AttachmentBuilder(buf.subarray(i * PART, (i + 1) * PART), { name: total > 1 ? `${name}.${String(i + 1).padStart(3, '0')}` : name })],
      });
    }
    return { ok: true, msg: '✅ تم إرسال النسخة الاحتياطية.' };
  } catch (e) {
    console.error('backup:', e.message);
    return { ok: false, msg: '❌ فشل الإرسال. تأكد إن الخاص مفتوح والبوت معك بنفس السيرفر.' };
  } finally { busy = false; }
}

function startBackupLoop(client) {
  if (!(HOURS > 0)) return;
  const run = () => sendBackup(client).then(r => console.log('backup:', r.msg));
  run(); // نسخة عند التشغيل ثم كل HOURS ساعة
  setInterval(run, Math.min(HOURS, 500) * 36e5);
}

module.exports = { sendBackup, startBackupLoop, build, BACKUP_TO };
