/**
 * 桌面和这里读同一份内容包。
 * 原来：年级如果出现，会写死在页面里。
 * 现在：启用的内容包给出年级。小学包启用。译林七年级只登记，不启用，没有词表。
 * 为什么：小程序不另做一套年级表。这一轮不装译林词表，页面也不读这份登记。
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
