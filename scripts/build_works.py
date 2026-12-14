#!/usr/bin/env python3
"""build_works.py —— 由 works.json 生成 /works/ 全部页面与索引。

为什么要脚本：十三个项目的页面结构完全一样，只有内容不同。手写十三遍
必然出现漂移（改了一处样式，忘掉十二处）。这里把结构钉死在模板里，
内容放在 works.json，加一个项目只改一处数据。

顺带同步三处"容易漏"的地方：
  - sitemap.xml 里 /works/ 与每个子页
  - llms.txt 的「站点其他入口」
  - 首页顶栏与抽屉的「载体」入口

用法：
  python scripts/build_works.py            # 生成
  python scripts/build_works.py --check    # 只检查数据完整性，不写文件
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "scripts" / "works.json"
# 允许出现的目标只有两类：自己的站、自己的 GitHub。多一个域名进来就该有人问一句。
ALLOWED_HOSTS = (
    "https://medianigray.github.io/",
    "https://github.com/MedianiGray",
)


def esc(s: str) -> str:
    return html.escape(str(s), quote=True)


HEAD = """<!doctype html>
<html lang="zh-CN" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | MedianiGray的博客hub</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#0d1014">
<link rel="canonical" href="{canonical}">
<link rel="stylesheet" href="/works/works.css">
<link rel="shortcut icon" href="/img/favicon.png">
<meta property="og:type" content="{ogtype}">
<meta property="og:title" content="{ogtitle}">
<meta property="og:url" content="{canonical}">
<meta property="og:site_name" content="MedianiGray的博客hub">
<meta property="og:description" content="{ogdesc}">
<meta property="og:locale" content="zh_CN">
<meta property="og:image" content="{site}/img/og-cover.png">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{jsonld}</script>
</head>
<body>
<div class="wrap">

  <header class="top">
    <a class="brand" href="/">MedianiGray<b>的博客hub</b></a>
    <nav>
      <a href="/home/">门廊</a>
      <a href="/">思想</a>
      <a href="/tools/">器用</a>
      <a href="/works/">载体</a>
      <a href="/search/">搜索</a>
    </nav>
  </header>
"""

FOOT_COMMON = """
  <footer>
    {lead}
    <a href="/tools/">器用</a>
    <a href="/map/">脉络</a>
    <a href="{github}?tab=repositories" target="_blank" rel="noopener">GitHub 仓库</a>
    {foot}
  </footer>

</div>
</body>
</html>
"""


def breadcrumb_jsonld(site: str, items: list[tuple[str, str]]) -> str:
    payload = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "name": n, "item": u}
            for i, (n, u) in enumerate(items)
        ],
    }
    return json.dumps(payload, ensure_ascii=False, separators=(",", ":"))


def render_item(it: dict, data: dict, idx: int) -> str:
    site = data["site"]
    slides = data["items"]
    grp = data["groups"][it["group"]]
    canonical = f"{site}/works/{it['slug']}/"

    head = HEAD.format(
        title=esc(it["htmlTitle"]),
        desc=esc(it["desc"]),
        canonical=canonical,
        ogtype="article",
        ogtitle=esc(it["htmlTitle"]),
        ogdesc=esc(it["desc"]),
        site=site,
        jsonld=breadcrumb_jsonld(
            site,
            [("首页", site + "/"), ("载体", site + "/works/"), (it["name"], canonical)],
        ),
    )

    facts = "\n".join(
        f'      <div class="fact"><span class="fact-k">{esc(f["k"]).upper() if f["k"].isascii() else esc(f["k"])}</span>'
        f'<p class="fact-v">{esc(f["v"])}</p></div>'
        for f in it["facts"]
    )

    paras = "\n".join(
        f'        <p{"" if i else " class=\"first\""}>{esc(p)}</p>'
        for i, p in enumerate(it["body"])
    )

    acts = ""
    if it.get("acts"):
        rows = []
        for a in it["acts"]:
            cls = "act quiet" if a.get("quiet") else "act"
            rows.append(
                f'        <a class="{cls}" href="{esc(a["href"])}"'
                + (' target="_blank" rel="noopener"' if a["href"].startswith("http") else "")
                + f'>{esc(a["label"])}<i>{esc(a.get("i", ""))}</i></a>'
            )
        acts = '\n      <div class="acts">\n' + "\n".join(rows) + "\n      </div>"

    note = ""
    if it.get("note"):
        note = f'\n      <div class="note">\n        {it["note"]}\n      </div>'

    # 前后项：按 no 顺序走，形成一条线，避免子页成为孤岛
    prev_it = slides[idx - 1] if idx > 0 else None
    next_it = slides[idx + 1] if idx + 1 < len(slides) else None
    pn = []
    if prev_it:
        pn.append(f'<a href="/works/{prev_it["slug"]}/">{esc(prev_it["no"])} {esc(prev_it["name"])} ←</a>')
    if next_it:
        pn.append(f'<a href="/works/{next_it["slug"]}/">→ {esc(next_it["no"])} {esc(next_it["name"])}</a>')
    foot_extra = "".join(pn) if pn else "<span>这一项是这条线的尽头。</span>"

    body = f"""
  <a class="crumb" href="/works/">载体</a> <span class="crumb">/ {esc(grp["cn"])}</span>

  <section class="hero">
    <div class="eyebrow">{esc(it["en"])}</div>
    <h1 class="one">{esc(it["name"])}</h1>
    <p class="lede">{esc(it["one"])}</p>
  </section>

  <div class="facts">
{facts}
  </div>

      <div class="body-copy">
{paras}
      </div>{acts}{note}
"""
    return head + body + FOOT_COMMON.format(
        github=data["github"], foot=foot_extra,
        lead='<a href="/works/">← 回载体</a>')


def render_index(data: dict) -> str:
    site = data["site"]
    canonical = f"{site}/works/"
    items = data["items"]

    head = HEAD.format(
        title="载体 · 十三个做出来的东西",
        desc="技术是载体。十三个仓库在站上各有一页：它是什么、现在到哪一步、怎么用。分四类——给别人用的、能自己动手的、还在造的、以及只剩一块路牌的旧门。",
        canonical=canonical,
        ogtype="website",
        ogtitle="载体 · 十三个做出来的东西",
        ogdesc="技术是载体，哲学是内核，人是终极。十三个仓库，在站上各有一页。",
        site=site,
        jsonld=json.dumps(
            {
                "@context": "https://schema.org",
                "@type": "CollectionPage",
                "name": "载体",
                "url": canonical,
                "isPartOf": {"@type": "WebSite", "name": "MedianiGray的博客hub", "url": site + "/"},
                "description": "十三个仓库在站上各有一页：是什么、到哪一步、怎么用。",
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ),
    )

    # 状态由数据给（state 字段），不按分组猜：同组里也有"只有说明页"的。
    state_cls = {"live": "state-live", "doc": "state-code",
                 "code": "state-code", "build": "state-code", "old": "state-old"}
    group_notes = {
        "given": "已经有具体的人在等它：一个班、一堂课、一次汇报、一个要交接的岗位。做完了才敢放进这一类。",
        "hands": "不需要服务对象，点开就能玩、能读、能学。它们的用处是把一个东西讲到你手上为止。",
        "building": "没有服务对象，也没有可玩的东西，只有一层一层往上垒的结构。放进这里不表示它不重要，只表示它还没交出去。",
        "old": "东西搬走了，路牌还立着。删掉会让旧链接变成 404，所以留一块。",
    }

    blocks = []
    for gkey, g in data["groups"].items():
        rows = []
        for it in items:
            if it["group"] != gkey:
                continue
            rows.append(
                f"""      <a class="item" href="/works/{it['slug']}/">
        <span class="no">{esc(it['no'])}</span>
        <span><span class="item-name">{esc(it['name'])}</span>
        <p class="item-say">{esc(it['one'])}</p></span>
        <span class="item-meta {state_cls.get(it.get('state', 'live'), 'state-live')}">{esc(it.get('stateText', '在线'))}</span>
      </a>"""
            )
        if not rows:
            continue
        blocks.append(
            f"""
  <section class="group">
    <div class="group-head">
      <span class="group-en">{esc(g['en'])}</span>
      <h2 class="group-name">{esc(g['cn'])}</h2>
      <p class="group-note">{esc(group_notes[gkey])}</p>
    </div>
    <div class="items">
{chr(10).join(rows)}
    </div>
  </section>"""
        )
    blocks = "\n".join(blocks)

    hero = f"""
  <section class="hero">
    <div class="eyebrow">CARRIER · 载体</div>
    <h1>技术是载体</h1>
    <p class="lede">仓库是零件，这里是把零件装成东西的地方。十三个仓库，站上各有一页：它是什么，现在到哪一步，能不能直接用。不按语言分，按你和它的关系分。</p>
  </section>
{blocks}

  <div class="note">
    <b>这页怎么用。</b>仓库在 GitHub，入口在这里。点任意一项，会看到它是什么、到哪一步、怎么打开；想读源码，页尾有仓库地址。分类只按你和它的关系分——能给别人用、能自己动手、还在造、只剩路牌，不按语言也不按时间。
  </div>
"""
    return head + hero + FOOT_COMMON.format(
        github=data["github"],
        foot="<span>十三个，按关系分，不按时间排。</span>",
        # 索引页自己就是载体，页脚不该再"回载体"，退一层回思想。
        lead='<a href="/">← 回思想</a>\n    <a href="/home/">门廊</a>')


def update_sitemap(data: dict) -> str:
    path = ROOT / "sitemap.xml"
    text = path.read_text(encoding="utf-8")
    today = data["updated"]
    if "<loc>https://medianigray.github.io/works/</loc>" in text:
        return "sitemap: 已包含，跳过"
    entries = [
        (f"{data['site']}/works/", "0.7", "weekly"),
    ] + [
        (f"{data['site']}/works/{it['slug']}/", "0.6", "monthly") for it in data["items"]
    ]
    block = "".join(
        f"""  <url>
    <loc>{loc}</loc>
    <lastmod>{today}</lastmod>
    <changefreq>{cf}</changefreq>
    <priority>{pr}</priority>
  </url>
""" for loc, pr, cf in entries
    )
    text = text.replace("</urlset>", block + "</urlset>")
    path.write_text(text, encoding="utf-8")
    return f"sitemap: 追加 {len(entries)} 条"


def update_llms(data: dict) -> str:
    path = ROOT / "llms.txt"
    text = path.read_text(encoding="utf-8")
    if "](https://medianigray.github.io/works/)" in text:
        return "llms.txt: 已包含，跳过"
    anchor = "- [工具箱](https://medianigray.github.io/tools/)\n"
    if anchor not in text:
        return "llms.txt: 未找到锚点，跳过"
    text = text.replace(
        anchor, anchor + "- [载体 · 十三个做出来的东西](https://medianigray.github.io/works/)\n"
    )
    path.write_text(text, encoding="utf-8")
    return "llms.txt: 已加入载体入口"


def update_nav() -> str:
    """首页顶栏与抽屉各一处，同一段 HTML，可整段替换。"""
    path = ROOT / "index.html"
    text = path.read_text(encoding="utf-8")
    if 'href="/works/"' in text:
        return "首页导航: 已包含，跳过"
    old = ('<div class="menus_item"><a class="site-page" href="/tools/">'
           '<i class="fa-fw fas fa-toolbox"></i><span> 工具箱</span></a></div>')
    new = (old + '<div class="menus_item"><a class="site-page" href="/works/">'
           '<i class="fa-fw fas fa-cubes"></i><span> 载体</span></a></div>')
    n = text.count(old)
    if not n:
        return "首页导航: 未找到锚点，跳过"
    text = text.replace(old, new)
    path.write_text(text, encoding="utf-8")
    return f"首页导航: 替换 {n} 处"


def update_map_footer() -> str:
    """地图页是站内天然的目录枢纽，把它接上，载体就不至于只有首页一个门。"""
    path = ROOT / "map" / "index.html"
    if not path.exists():
        return "地图页脚: 无此文件，跳过"
    text = path.read_text(encoding="utf-8")
    if 'href="/works/"' in text:
        return "地图页脚: 已包含，跳过"
    old = '    <a href="/stats/">数据</a>\n'
    if old not in text:
        return "地图页脚: 未找到锚点，跳过"
    text = text.replace(old, old + '    <a href="/works/">载体</a>\n', 1)
    path.write_text(text, encoding="utf-8")
    return "地图页脚: 已加入载体"


def verify(data: dict) -> list[str]:
    """生成后自检：页面都在、链接都指对。比靠眼睛看十三页稳。"""
    errs = []
    for it in data["items"]:
        f = ROOT / "works" / it["slug"] / "index.html"
        if not f.exists():
            errs.append(f"缺少 {f.relative_to(ROOT)}")
        elif f.stat().st_size < 2000:
            errs.append(f"页面过小（可能被写坏）: {it['slug']}")
        for a in it.get("acts", []):
            href = a["href"]
            if href.startswith("http") and not href.startswith(ALLOWED_HOSTS):
                errs.append(f"{it['slug']} 指向站外未知域名: {href}")
            if href.startswith("/works/") and not (ROOT / href.strip("/") / "index.html").exists():
                errs.append(f"{it['slug']} 指向不存在的站内页: {href}")
    idx = (ROOT / "works" / "index.html").read_text(encoding="utf-8")
    if idx.count('class="item"') != len(data["items"]):
        errs.append("索引页条目数与数据不一致")
    return errs


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    data = json.loads(DATA.read_text(encoding="utf-8"))
    items = data["items"]

    # 完整性检查：字段齐、slug 唯一、分组存在
    need = {"slug", "no", "group", "name", "en", "htmlTitle", "desc", "one", "facts", "body", "acts"}
    errs = []
    slugs = set()
    for it in items:
        miss = need - set(it.keys())
        if miss:
            errs.append(f"{it.get('slug', '?')} 缺字段 {sorted(miss)}")
        if it["slug"] in slugs:
            errs.append(f"slug 重复: {it['slug']}")
        slugs.add(it["slug"])
        if it["group"] not in data["groups"]:
            errs.append(f"{it['slug']} 分组不存在: {it['group']}")
        if len(it["facts"]) != 3:
            errs.append(f"{it['slug']} 三栏信息不是 3 条（实际 {len(it['facts'])}）")
    if errs:
        print("数据有问题：")
        for e in errs:
            print("  -", e)
        return 1
    print(f"数据完整：{len(items)} 项，slug 唯一，分组齐。")

    if args.check:
        return 0

    out = ROOT / "works"
    out.mkdir(exist_ok=True)
    (out / "index.html").write_text(render_index(data), encoding="utf-8")
    print("写入 works/index.html")
    for i, it in enumerate(items):
        d = out / it["slug"]
        d.mkdir(exist_ok=True)
        (d / "index.html").write_text(render_item(it, data, i), encoding="utf-8")
        print(f"写入 works/{it['slug']}/index.html")
    print(update_sitemap(data))
    print(update_llms(data))
    print(update_nav())
    print(update_map_footer())

    errs = verify(data)
    if errs:
        print("自检未通过：")
        for e in errs:
            print("  -", e)
        return 1
    print(f"自检通过：{len(items)} 页齐，站内外链全部落在站内域。")
    print("完成。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
