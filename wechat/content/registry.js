/**
 * 桌面和这里读同一份内容包。
 * 启用的内容包给出年级。小学包和译林七年级都启用，读的是同一份 JSON。
 * 小程序页面仍不调用这份加载器。这里没有把页面接上。
 */
const elementary = require("../../src/domain/content/elementary-pack.json");
const yilinGrade7 = require("../../src/domain/content/yilin-grade7-pack.json");

function enabledPacks(packs) {
  const list = packs || [elementary, yilinGrade7];
  return list.filter((pack) => pack && pack.enabled);
}

function enabledGrades(packs) {
  const grades = [];
  const seen = new Set();
  for (const pack of enabledPacks(packs)) {
    for (const grade of pack.grades || []) {
      if (!grade.selectable || seen.has(grade.id)) continue;
      seen.add(grade.id);
      grades.push(grade);
    }
  }
  return grades;
}

module.exports = { elementary, yilinGrade7, enabledPacks, enabledGrades };
