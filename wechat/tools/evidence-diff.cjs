/**
 * 证据文件的比对器，给 `--check` 用。
 *
 * 原来：size-report.cjs 和 scene-smoke.cjs 每跑一次就覆写 evidence/*.json，
 *      本地验证一遍，工作区就脏一遍，看不出「树真的变了」还是「只是重跑了一次」。
 * 现在：带 `--check` 时不落盘，只把「仓库里的数」和「这棵树算出来的数」逐字段对一遍，
 *      差异按路径打出来，退出码非 0，可以接进 CI 或 pre-commit。
 *      不带 `--check` 时行为不变，仍然覆盖写入。
 */

/** 深度比对。数组下标打成 `rows[3]`，对象键打成 `a.b`。 */
function diff(expected, actual, at = "", out = []) {
  if (Object.is(expected, actual)) return out;
  const expectedObject = expected !== null && typeof expected === "object";
  const actualObject = actual !== null && typeof actual === "object";
  if (!expectedObject || !actualObject || Array.isArray(expected) !== Array.isArray(actual)) {
    out.push({ at: at || "(root)", expected, actual });
    return out;
  }
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const key of keys) {
    // 分包名里有斜杠和连字符，用 ["packages/art-ui"] 才读得懂，不打成点号。
    const simple = /^[A-Za-z_$][\w$]*$/.test(key);
    const next = Array.isArray(actual) && /^\d+$/.test(key)
      ? `${at}[${key}]`
      : simple
        ? at ? `${at}.${key}` : key
        : `${at}[${JSON.stringify(key)}]`;
    if (!Object.prototype.hasOwnProperty.call(expected, key)) {
      out.push({ at: next, expected: undefined, actual: actual[key] });
    } else if (!Object.prototype.hasOwnProperty.call(actual, key)) {
      out.push({ at: next, expected: expected[key], actual: undefined });
    } else {
      diff(expected[key], actual[key], next, out);
    }
  }
  return out;
}

function show(value) {
  if (value === undefined) return "(missing)";
  const text = JSON.stringify(value);
  if (text === undefined) return String(value);
  return text.length > 72 ? `${text.slice(0, 69)}...` : text;
}

/** 打印结果并返回是否一致。label 用证据文件名，便于 CI 日志定位。 */
function report(label, expected, actual) {
  const differences = diff(expected, actual);
  if (differences.length === 0) {
    console.log(`check OK ${label} matches this tree`);
    return true;
  }
  console.log(`check FAILED ${label}: ${differences.length} difference${differences.length === 1 ? "" : "s"}`);
  for (const item of differences.slice(0, 40)) {
    console.log(`  ${item.at}: ${show(item.expected)} -> ${show(item.actual)}`);
  }
  if (differences.length > 40) console.log(`  ... ${differences.length - 40} more`);
  console.log(`  evidence is stale; re-run without --check to refresh it`);
  return false;
}

module.exports = { diff, report };
