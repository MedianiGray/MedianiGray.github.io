<div align="center">

![观照之境 · 技术与哲学的思想站点](img/og-cover-v2.svg)

# 观照之境

**技术是载体，哲学是内核，人是终极。**

MedianiGray 的中文思想站点：以「衡」「观照」「宇宙观想」为三条路，向内观照，也留技术折腾的痕迹。

[在线站点](https://medianigray.github.io/) · [思想文章](https://medianigray.github.io/archives/) · [工具箱](https://medianigray.github.io/tools/) · [载体](https://medianigray.github.io/works/) · [关于](https://medianigray.github.io/about/)

</div>

---

## 项目事实

| 项目 | 说明 |
| --- | --- |
| 站点 | https://medianigray.github.io/ |
| 定位 | 中文思想随笔与个人作品入口，哲学内核 + 技术实践 |
| 内核 | 01 衡 · 怎么站 / 02 观照 · 怎么看 / 03 宇宙观想 · 站在哪里看 |
| 技术栈 | Hexo 8 + Butterfly 5.5.5 + 原生 HTML/CSS/JS（GitHub Pages 托管） |
| 动效系统 | Motion System v2：设计令牌 + 单一状态层，零外部依赖 |
| AI 索引 | [llms.txt](llms.txt) · [sitemap.xml](sitemap.xml) · [atom.xml](atom.xml) |
| 作者 | [MedianiGray](https://github.com/MedianiGray) |

## 三条路

| 路径 | 问题 | 一篇入口 |
| --- | --- | --- |
| **01 衡** | 怎么站 | [衡：不偏不倚的中间](https://medianigray.github.io/posts/a452e502) |
| **02 观照** | 怎么看 | [观照：一种永远在超越的态度](https://medianigray.github.io/posts/e378063f) |
| **03 宇宙观想** | 站在哪里看 | [宇宙观想：在宏大与微小之间](https://medianigray.github.io/posts/f921d911) |

延伸阅读：[器用：让脚本拦住自己](https://medianigray.github.io/posts/0a3f6543) —— 从一套路径检查器，谈工具、规矩与自反。

## 结构与升级说明

本仓库直接托管生成的静态站点。为让界面**可改、可验、可交接**，v2 升级把「内里」与「表象」拆成独立层：

```text
css/index.css          Butterfly 主题基底（不改动）
css/meta-style.css     历史自定义层（保留、不改动）
css/motion-v2.css      唯一权威覆盖层：设计令牌 + 动态 UI + 历史冲突收敛
js/motion-engine.js    单一状态层：config / state / actions
index.html             首页：语义化标记 + 受控摘要 + 动效层挂载
scripts/               幂等补丁与自检脚本
.github/workflows/     UI 校验门禁
```

**内里（结构）**
- 用 `css/motion-v2.css` 建立统一令牌（色彩、字号、间距、圆角、缓动），收敛历史 5 层叠加样式，不再在旧文件上继续堆规则。
- 用 `js/motion-engine.js` 收拢所有交互状态：动效偏好持久化到 `localStorage`、统一 `init/destroy`、兼容 pjax 重入，支持显式回滚。
- 修正可核查的数据口径（文章数 5 → 4，实际 4 篇）、收敛随机标签配色、首页卡片由整篇正文堆叠改为受控摘要 + 阅读全文入口。
- 修复历史样式硬伤：浅色模式下 `.post-title` 渐变白字不可见、卡片视差选择器 `.post-info` 与实际 DOM `.recent-post-info` 不匹配。

**表象（动态 UI）**
- 一屏一个主角效果，动效跟手而非定时播放：Hero 逐行升起 + 滚动缩框、滚动进度叙事、路径卡指针跟随 3D 倾斜与光晕、文章卡片交错揭示。
- 克制的高性价比路线：CSS/SVG + 原生 Web API，无 GSAP / Three.js 依赖，首屏零额外网络请求。
- 无障碍底线：遵循 `prefers-reduced-motion`，右下角提供「暂停/开启动效」开关，所有交互元素保留键盘可达性与文字语义。

## 本地校验与回滚

```bash
# 校验关键 DOM 锚点、数据口径、动效层文件与 CSS/JS 括号配平
node scripts/verify-ui.mjs

# 从原始 Hexo 生成物重建首页补丁（幂等）
python scripts/apply_index_patch.py index.html
```

**回滚**：删除 `css/motion-v2.css`、`js/motion-engine.js`，并用 Git 恢复 `index.html`。原主题与历史样式均未改动，因此回滚是无损的。

## 仓库展示面设置（需网页端操作）

GitHub 的社交预览图与仓库属性无法仅靠 `git push` 设置，建议一次性完成：

1. **Settings → Social preview**：仓库已提供 `img/og-cover-v2.svg`（1280×640），GitHub 社交预览仅接受 PNG/JPG，可用浏览器打开 SVG 后导出为 `og-cover-v2.png` 再上传。
2. **About → Description**：`技术是载体，哲学是内核，人是终极。MedianiGray 的中文思想站点：衡、观照、宇宙观想，也留技术折腾的痕迹。`
3. **About → Topics**：`blog`、`chinese`、`philosophy`、`hexo`、`github-pages`、`personal-website`、`digital-garden`。
4. **About → Website**：`https://medianigray.github.io/`

## 许可与引用

文章为原创，引用请注明作者与原文链接；只取结论、丢掉论证的转述不算引用。代码与站点文件遵循仓库声明的许可。
