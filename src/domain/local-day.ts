/**
 * 真机 appservice 里没有 Intl —— 裸标识符直接 `ReferenceError: Intl is not defined`。
 * 证据（真机截图红字，原文）：scene overworld failed to start: Intl is not defined
 * OverworldScene.create() 第一件事就是 `ensureDailyGoal(save, studyNow(save))`，
 * 而 ensureDailyGoal 的 timeZone 默认参数走 deviceTimeZone() → Intl.DateTimeFormat()。
 * 这一抛，整条 create() 就断了：舞台留在一个 children 为空的村子上，只剩 layoutVillage
 * 那块无条件 pushSheet 的木框。
 *
 * 而且这不是 overworld 独有的：deviceTimeZone() / localDayKey() 是 parent.ts /
 * progress.ts / review.ts / map-panel.ts / cover-spell.ts / battle-results.ts /
 * exam-questions.ts 里大约三十处默认值。任何一个场景碰到日键都会以同样的方式炸掉。
 *
 * 所以这里不再硬依赖 Intl：有 Intl 的运行时（浏览器、Node、开发者工具）行为完全不变，
 * 没有 Intl 的运行时退化成按偏移算设备本地日历日。
 */

/** 真机上 Intl 整个全局都不存在，裸标识符取值会抛，所以只能用 typeof 探。 */
function hasIntl(): boolean {
  return typeof Intl !== "undefined" && typeof Intl.DateTimeFormat === "function";
}

/** 我们自己生成的固定偏移 id：UTC、UTC+08:00、UTC-05:30。 */
const FIXED_ZONE = /^UTC(?:([+-])(\d{2}):(\d{2}))?$/;

/** 设备在 `at` 这一刻的偏移（东八区为正）。getTimezoneOffset 返回的是「落后 UTC 的分钟数」。 */
function deviceOffsetMs(at: Date): number {
  return -at.getTimezoneOffset() * 60000;
}

function fixedZoneOffsetMs(zone: string): number | null {
  const match = FIXED_ZONE.exec(zone);
  if (!match) return null;
  if (!match[1]) return 0;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (Number(match[2]) * 60 + Number(match[3])) * 60000;
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

/** The device zone. Tests pass an explicit zone instead of changing the machine. */
export function deviceTimeZone(): string {
  if (hasIntl()) {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      /* 取不到就走下面的偏移退化 */
    }
  }
  // 没有 Intl 就拿不到 IANA 名字。退化成设备当前的固定偏移，
  // 这样 localDayKey 之后还能把这个 id 解析回来。
  const offset = deviceOffsetMs(new Date());
  if (offset === 0) return "UTC";
  const total = Math.round(Math.abs(offset) / 60000);
  return `UTC${offset < 0 ? "-" : "+"}${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

/**
 * The calendar date in `timeZone`, from local midnight.
 * Beijing 00:00–08:00 is that Beijing date even when the UTC date is still yesterday.
 * Stored day keys are not rewritten; callers compare this string with the key already saved.
 */
export function localDayKey(now: Date, timeZone = deviceTimeZone()): string {
  if (hasIntl()) {
    try {
      return new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(now);
    } catch {
      // 时区名解析不了 —— 多半是存档里存着我们自己生成的固定偏移 id。走下面的偏移算法。
    }
  }
  const fixed = fixedZoneOffsetMs(timeZone);
  // 认不出的 IANA 名字（真机上没有 tz 库，解析不了）只能按设备当前偏移算。
  // 语义不变：仍然是「用户所在时区的日历日」，只是拿不到那个时区的历史/夏令规则。
  const offset = fixed === null ? deviceOffsetMs(now) : fixed;
  const shifted = new Date(now.getTime() + offset);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}
