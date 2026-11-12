// تحويل SVG إلى PNG بدون أي مكتبة تحتاج بناء (resvg جاهزة). الخط من ملفات font.ttf في جذر المشروع.
const path = require('path');
const fs = require('fs');

const FONT_FAMILY = 'DejaVu Sans';
const fontFiles = ['font.ttf', 'font-bold.ttf'].map(f => path.join(__dirname, '..', f)).filter(f => fs.existsSync(f));
if (!fontFiles.length) console.warn('⚠️ ملفات الخط font.ttf / font-bold.ttf غير موجودة في جذر المشروع، العربي ممكن ما يظهر صح في الصور.');

let Resvg;
function svgToPng(svg, width) {
  if (!Resvg) ({ Resvg } = require('@resvg/resvg-js'));
  const r = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { fontFiles, loadSystemFonts: fontFiles.length === 0, defaultFontFamily: FONT_FAMILY },
  });
  return r.render().asPng();
}

module.exports = { svgToPng, FONT_FAMILY };
