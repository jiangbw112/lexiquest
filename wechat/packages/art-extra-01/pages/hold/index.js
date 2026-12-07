const { createHoldPage } = require("../../../../platform/hold-page.js");
// 原来：空 Page，打开后停在这一页。
// 现在：进来就返回游戏页。
// 为什么：部分真机要打开分包里的页面，才会把这个分包的资源挂进包路径。
Page(createHoldPage());
