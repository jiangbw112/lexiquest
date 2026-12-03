// 原来：index.js 没有声明，tsc 报 TS7016。
// 现在：只补类型。运行时仍是 module.exports = {}，不生成录音，也不写 fileID。
// 为什么：这一批只清缺声明，不改词音行为，也不把 tsc 接进 check:wechat。
declare const words: Record<string, string>;
export default words;
