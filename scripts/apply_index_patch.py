#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
观照之境 · 首页升级补丁（幂等、可回滚）

输入：Hexo 生成的原始 index.html
输出：接入 Motion System v2 的 index.html

用法：
  python scripts/apply_index_patch.py index.html

设计意图：
  把「改了什么」写成可复现脚本，而不是手工编辑 35KB 生成物。
  回退时只需从 Git 恢复 index.html，并删除 css/motion-v2.css 与
  js/motion-engine.js；本脚本不改动任何原有链接、meta 与主题资源。
"""
import re
import sys
from pathlib import Path

PATH = Path(sys.argv[1] if len(sys.argv) > 1 else "index.html")
src = PATH.read_text(encoding="utf-8")

if "css/motion-v2.css" in src:
    print("已打过 v2 补丁，跳过。")
    sys.exit(0)

changes = []


def sub_once(pattern, repl, label, count=1, flags=0):
    global src
    new, n = re.subn(pattern, repl, src, count=count, flags=flags)
    if n != count:
        raise SystemExit(f"补丁失败：{label}（期望 {count} 处，实际 {n} 处）")
    src = new
    changes.append(f"{label} ×{n}")


# 1. 接入统一动效层（置于原有样式之后，作为权威覆盖层）
sub_once(
    r'(<script src="/js/site-search\.js" defer></script>)',
    r'\1<link rel="stylesheet" href="/css/motion-v2.css"><script src="/js/motion-engine.js"></script>',
    "引入 motion-v2.css / motion-engine.js",
)

# 2. Hero 标题与品牌定位统一（保留 og:title / <title> 的 SEO 信息）
sub_once(
    r'<h1 id="site-title">MedianiGray的博客hub</h1>',
    '<h1 id="site-title" data-v2-lines="观照之境|技术是载体 · 哲学是内核">观照之境</h1>',
    "Hero 主标题改为观照之境并声明逐行拆分",
)

# 2b. 导航栏品牌名与 Hero 统一（保留 <title>/og:title 的 SEO 信息）
sub_once(
    r'<span class="site-name">MedianiGray的博客hub</span>',
    '<span class="site-name">观照之境</span>',
    "导航品牌名与 Hero 统一",
)

# 3. 打字机默认文案与站点定位对齐，并给 #subtitle 静态兜底文案
sub_once(
    r'const sub = \["记录黄昏、小猫与温柔日常"\]\.slice\(\)',
    'const sub = ["向内观照，也留技术折腾的痕迹"].slice()',
    "副标题文案对齐站点定位",
)
sub_once(
    r'<span id="subtitle"></span>',
    '<span id="subtitle">向内观照，也留技术折腾的痕迹</span>',
    "副标题静态兜底文案",
)

# 4. 修正文章数口径：侧栏 5 -> 4（实际 4 篇，网站信息栏已是 4）
sub_once(
    r'(<div class="site-data text-center"><a href="/archives/"><div class="headline">文章</div><div class="length-num">)5(</div></a>)',
    r'\g<1>4\g<2>',
    "侧栏文章计数 5→4",
)
sub_once(
    r'(<div class="site-data"><a href="/archives/"><div class="headline">文章</div><div class="length-num">)5(</div></a>)',
    r'\g<1>4\g<2>',
    "作者卡文章计数 5→4",
)

# 5. 给路径区与文章卡片加滚动揭示标记
sub_once(r'<div class="mz-lead">', '<div class="mz-lead" data-v2-reveal>', "路径区揭示标记")
sub_once(
    r'<div class="recent-post-item">',
    '<div class="recent-post-item" data-v2-reveal>',
    "文章卡片揭示标记",
    count=4,
)

# 6. 首页卡片由「全文堆叠」改为「受控摘要 + 阅读全文入口」
#    仅替换文章卡片内部的 .content 结束处，链接取自同一卡片的 article-title
pattern = re.compile(
    r'(<div class="recent-post-item" data-v2-reveal>.*?'
    r'<a class="article-title" href="([^"]+)"[^>]*>[^<]*</a>.*?'
    r'<div class="content">.*?</div>)(</div></div>)',
    re.S,
)
posts = []
def add_read_more(m):
    posts.append(m.group(2))
    return m.group(1) + f'<a class="v2-read-more" href="{m.group(2)}">阅读全文</a>' + m.group(3)

src, n = pattern.subn(add_read_more, src)
if n != 4:
    raise SystemExit(f"补丁失败：文章卡片摘要折叠（期望 4 处，实际 {n} 处）")
changes.append(f"首页 4 篇文章摘要折叠并补阅读全文入口 ×{n}")

PATH.write_text(src, encoding="utf-8")
print("补丁完成：")
for c in changes:
    print("  -", c)
print("文章链接：", ", ".join(posts))
