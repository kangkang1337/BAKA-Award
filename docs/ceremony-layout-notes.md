# 典礼排版踩坑记录

> 这几轮反复在修「标题被切 / 短评看不全 / 滚动条太多 / 短评盖住 WHY IT WON」。
> 下面是把原因和结论沉淀下来的清单，下次改典礼样式前先扫一眼。

## 1. 滚动要落在真正溢出的那一层

**症状**：`.ceremony-stage` 明明写了 `overflow-y: auto`，滚轮没反应。

**原因**：舞台里的 `.award-stage` 被 `height: 100%` 卡住，内容并没有撑出 stage 的滚动区域，
所以 stage 的 `overflow-y` 根本没有可滚的高度。

**做法**：把 `overflow-y: auto` 给真正发生溢出的列（`.award-stage__main`），
或者保证 stage 高度确定、其子元素高度 `auto`。

## 2. `justify-content: center` 的溢出陷阱

**症状**：内容一高，标题从顶部被切掉一半。

**原因**：flex column + `justify-content: center` 在内容高于容器时会**上下各溢出一半**，
`scrollTop = 0` 时内容顶部已经跑到容器外面了。

**做法**：`justify-content: safe center`——装得下居中，装不下贴顶。
但要注意：**「始终居中」和「始终不被裁」在内容高于容器时只能二选一**，
真要两者兼得只能压缩内容（缩图 / 限高）。

## 3. 选择器优先级会吃掉后面加的规则

**症状**：给 2026 加的 `.award-story` 限高不生效，「最佳艺术设计」的文字盖住短评头像。

**原因**：

```css
/* 之前为 2025 写的「story 不滚」 */
.ceremony-page .layout-image .award-story {   /* 3 个类 */
  max-height: none; overflow-y: visible;
}

/* 后来给 2026 写的限高 */
.ceremony-page--2026 .award-story {           /* 2 个类 */
  max-height: min(46svh, 400px); overflow-y: auto;
}
```

3 个类的选择器赢过 2 个类的，**哪怕它出现在前面**。而「最佳艺术设计」正好是
`layout-image`，所以只有这一屏出问题。

**做法**：把变体也写上（`.ceremony-page--2026 .layout-image .award-story`）；
改一条规则前先 grep 全站所有同类选择器，数清是几个类。

## 4. 别把重置规则只写在某个 media query 里

**症状**：把 `judge-note` 改回文档流的规则只在 `(min-width: 641px) and (max-width: 1200px)` 里，
于是 ≤640 和 ≥1201 都拿到桌面的绝对定位 / 旧布局，短评压在标题上。

**做法**：按三段检查——**≤640、641–1200、≥1201**。
宽度和高度都要看，`max-height: 700px` 也常被当成单独区间。

## 5. 两届共用 class，改样式要同时想到 2026 和 2025

- 2026 的 `.award-visual` 有 `clamp(270px, 40svh, 440px)` 限高，2025 没有，
  所以 2025 天然更容易溢出——「2026 正常、2025 溢出」不是 bug 而是布局差异。
- 给 `.ceremony-page ...` 加规则会同时改两届；加之前确认另一届是否也需要。

## 6. 滚动条只要一条

舞台、`.award-stage__main`、`.award-story`、`.judge-note`、短评里的 `<p>` 都曾各自 `overflow-y: auto`，
结果出现三条滚动条、嵌套滚动还会卡在半路。

**最终约定**：只让一个容器负责滚动（目前是 `.award-stage__main`），
其余元素 `max-height: none; overflow-y: visible`。
短评不再单独限高——它在舞台里自然展开，由舞台滚。
（出问题时的回退点：`.award-story` 的 400px 上限、`.judge-note` 的 240/200px 上限都还是历史代码，别乱恢复。）

## 7. 调试方法

- 线上问题**先拉线上 CSS** 验证规则是否存在（`assets/index-<hash>.css`），
  再对照源码，比在本地猜快很多。
- 沙箱里的 Chrome/Edge headless 常因命名管道（EPERM）起不来；
  起不来时改走源码推理，按三件事推：
  **选择器特异性 → 出现顺序 → 命中的 media 区间**。
- `git log` 定位回归：这次是 `7c0f661`（「story 不再滚动」）漏掉了 3 类选择器，导致 2026 的 layout-image 溢出。

## 附：改动的主线（方便回看）

| 症状 | 根因 | 关键修复 |
|---|---|---|
| 标题被裁 | `award-stage__main` 的 `height: 100%` + `justify-content: center` | `height: auto` / `safe center` |
| 滚轮没反应 | 内容没撑出 stage 的滚动区域 | 把 `overflow-y: auto` 给真正溢出的 `.award-stage__main` |
| 底部被裁 | 有一条 `ceremony-stage { height: auto; overflow: visible }` 覆盖 | 固定 stage 高度（`100svh - 178px`） |
| 三条滚动条 | story / judge-note / stage 各自 overflow | 只留一条（舞台主列） |
| 2026 艺术设计叠字 | `.ceremony-page .layout-image .award-story` 优先级高过 `--2026` | 2026 限高规则加上 `.layout-image` 变体 |
| 窄窗 / 宽屏短评盖字 | 重置规则只在 641–1200 的 media 里 | 补 ≤640、≥1201 两段 |
