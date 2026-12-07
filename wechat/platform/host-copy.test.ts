import { describe, expect, it } from "vitest";
import { pinNoteParts, shellCopy } from "./host-copy";

describe("wechat host copy", () => {
  it("uses the accepted profiles pin sentence and keeps the desktop sentence", () => {
    const pin = "用来避免孩子不小心改掉年级和每日目标。清掉小程序数据后要重新设置。这不是安全登录。";
    expect(shellCopy(false).pinNote).toBe(pin);
    expect(shellCopy(true).pinNote).toBe("用来避免孩子不小心改掉年级和每日目标。清掉这台电脑的数据后要重新设置。这不是安全登录。");
    const parts = pinNoteParts(false);
    expect(parts.word).toBe("小程序");
    expect(`${parts.before}${parts.word}${parts.after}`).toBe(pin);
    expect(pinNoteParts(true).word).toBe("这台电脑");
  });
});
