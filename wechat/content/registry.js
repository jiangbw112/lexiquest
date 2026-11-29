/**
 * 桌面和这里读同一份内容包。
 * 原来：年级如果出现，会写死在页面里。
 * 现在：启用的内容包给出年级。这一份目前只有小学包。
 * 为什么：小程序不另做一套年级表，也不在这里装第二套词表。
 */
const elementary = require("../../src/domain/content/elementary-pack.json");

function enabledPacks(packs) {
  const list = packs || [elementary];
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

module.exports = { elementary, enabledPacks, enabledGrades };
