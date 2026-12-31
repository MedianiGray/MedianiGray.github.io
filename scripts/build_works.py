#!/usr/bin/env python3
"""build_works.py —— 由 works.json 生成 /works/ 全部页面与索引。

为什么要脚本：十三个项目的页面结构完全一样，只有内容不同。手写十三遍
必然出现漂移（改了一处样式，忘掉十二处）。这里把结构钉死在模板里，
内容放在 works.json，加一个项目只改一处数据。

加一个新仓库的最小条目（五个字段就够跑起来）：

    {"slug": "xxx", "group": "hands", "name": "叫法", "one": "一句话是什么", "state": "live"}

其余字段都有人兜底：
  no / en / htmlTitle / desc / stateText 由脚本推；
  facts / body / acts 缺省时按 repo_meta.json 里的语言、许可、有无 Pages 自动写成。
自动写的那几项会被标成 _auto，自检时提醒补手写（能跑，但话糙）。

repo_meta.json 是 GitHub 的元数据缓存，由 `--sync-meta` 拉取，不联网时照样构建。

旧地址：条目写 "aliases": ["old-slug"]，脚本会为每个旧名生成一页软跳转
（meta refresh + canonical），旧链接不至于摔成 404。跳转页不进 sitemap。

顺带同步三处"容易漏"的地方：
  - sitemap.xml 里 /works/ 与每个子页
  - llms.txt 的「站点其他入口」
  - 首页顶栏与抽屉的「载体」入口

用法：
  python scripts/build_works.py               # 生成
  python scripts/build_works.py --check       # 只检查数据完整性，不写文件
  python scripts/build_works.py --sync-meta   # 先从 GitHub 拉元数据，再生成
"""

from __future__ import annotations

import argparse
import html
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "scripts" / "works.json"
META = ROOT / "scripts" / "repo_meta.json"
GH_BIN = os.environ.get("GH_BIN") or r"I:\ProgramFiles\GitHub CLI\gh.exe"

def write(path, text):
    """写盘统一 CRLF。

    为什要显式指定：Path.write_text 的换行跟着平台走——Windows 上写出 CRLF、
    Linux 上写出 LF。同一个生成器在两个平台各跑一次，十三页全变成「整文件删了
    再加一遍」，git 里看不出改了什么，review 也就没法做。这里钉死 \r\n，
    与仓库已有文件一致，跑在哪个平台结果都一样。
    """
    with open(path, "w", encoding="utf-8", newline="\r\n") as f:
        f.write(text)


# 允许出现的目标只有两类：自己的站、自己的 GitHub。多一个域名进来就该有人问一句。
ALLOWED_HOSTS = (
    "https://medianigray.github.io/",
    "https://github.com/MedianiGray",
)

STATE_TEXT = {
    "live": "在线",
    "doc": "说明页",
    "code": "代码",
    "build": "在建",
    "old": "旧地址",
}


def esc(s: str) -> str:
    return html.escape(str(s), quote=True)


_CN = "〇一二三四五六七八九"


def cn_num(n: int) -> str:
    """索引页标题里的中文数字，别把"十三"写死。"""
    if n < 10:
        return _CN[n]
    if n == 10:
        return "十"
    if n < 20:
        return "十" + _CN[n - 10]
    return str(n)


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


# ---------------------------------------------------------------- 元数据

def load_meta() -> dict:
    if not META.exists():
        return {}
    try:
        return json.loads(META.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        print("repo_meta.json 解析失败，按空处理（页面会退化成手写内容）")
        return {}


def sync_meta(data: dict) -> int:
    """从 GitHub 拉仓库元数据，落成缓存。离线构建不必联网。"""
    owner = data["github"].rstrip("/").split("/")[-1]
    repos = sorted({it.get("repo", it["slug"]) for it in data["items"] if not it.get("alias_of")})
    out, fails = {}, []
    for r in repos:
        p = subprocess.run(
            [GH_BIN, "api", f"repos/{owner}/{r}"],
            capture_output=True, text=True, encoding="utf-8",
        )
        if p.returncode != 0:
            fails.append(f"{r}: {(p.stderr or '').strip()[:120]}")
            continue
        j = json.loads(p.stdout)
        lic = (j.get("license") or {}).get("spdx_id") or ""
        out[r] = {
            "repo": j.get("name") or r,
            "desc": j.get("description") or "",
            "language": j.get("language") or "",
            "license": "" if lic in ("", "NOASSERTION") else lic,
            "has_pages": bool(j.get("has_pages")),
            "private": bool(j.get("private")),
            "homepage": j.get("homepage") or "",
            "html_url": j.get("html_url") or "",
            "pushed_at": (j.get("pushed_at") or "")[:10],
            "stars": j.get("stargazers_count") or 0,
        }
        m = out[r]
        print(f"  meta {r:32s} {m['language'] or '-':12s} pages={str(m['has_pages']):5s} "
              f"pushed={m['pushed_at'] or '-'} lic={m['license'] or '-'}")
    META.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"写入 scripts/repo_meta.json（{len(out)}/{len(repos)} 个仓库）")
    for f in fails:
        print("  拉取失败", f)
    return 1 if fails else 0


# ---------------------------------------------------------------- 兜底与归一

def auto_facts(it: dict, m: dict) -> list[dict]:
    said = m.get("desc") or it["one"]
    if not m:
        # 没拉到元数据就别替仓库下结论：宁可说"还不知道"，不猜有没有线上页
        return [
            {"k": "是什么", "v": said},
            {"k": "现在到哪", "v": "这一条的仓库信息还没拉取；跑一次 --sync-meta 才写得准。"},
            {"k": "怎么用", "v": "先看 GitHub 仓库；线上入口等元数据补齐后再定。"},
        ]
    bits = []
    if m.get("language"):
        bits.append(f"主要语言 {m['language']}")
    if m.get("license"):
        bits.append(m["license"])
    bits.append("GitHub Pages 已开" if m.get("has_pages")
                else ("仓库私有，无线上页" if m.get("private") else "暂无线上页"))
    if m.get("pushed_at"):
        bits.append(f"最近推送 {m['pushed_at']}")
    return [
        {"k": "是什么", "v": said},
        {"k": "现在到哪", "v": "；".join(bits)},
        {"k": "怎么用", "v": "浏览器直接打开，不用装；源码在 GitHub。" if m.get("has_pages")
         else "克隆仓库读源码；目前没有可打开的线上页。"},
    ]


def auto_body(it: dict, m: dict, data: dict) -> list[str]:
    repo = it.get("repo", it["slug"])
    tail = ("仓库私有，入口只在站上。" if m.get("private")
            else f"仓库在 {data['github']}/{repo}。")
    return [
        f"{it['one'].rstrip('。')}。这一页先按 GitHub 上的公开信息立骨架："
        f"语言、许可、有没有线上页，都以仓库元数据为准，不另写没核过的话。{tail}"
    ]


def auto_acts(it: dict, m: dict, data: dict) -> list[dict]:
    repo = it.get("repo", it["slug"])
    acts = []
    if m.get("has_pages"):
        acts.append({
            "label": f"打开{it['name']}",
            "href": it.get("online") or f"{data['site']}/{repo}/",
            "i": "ONLINE",
        })
    acts.append({"label": "看仓库", "href": f"{data['github']}/{repo}", "i": "GITHUB", "quiet": True})
    return acts


def normalize(data: dict, meta: dict) -> dict:
    """把"五个字段"的简条目补成完整条目。手写优先，缺的才自动。"""
    items = []
    for i, raw in enumerate(data["items"]):
        it = dict(raw)
        repo = it.get("repo") or it["slug"]
        it["repo"] = repo
        m = meta.get(repo, {})
        auto = []

        it.setdefault("no", f"{i + 1:02d}")
        it.setdefault("en", it["slug"].replace("-", " ").upper())
        if "htmlTitle" not in it:
            it["htmlTitle"] = f"{it['name']} · {it['one'].rstrip('。')}"
        it.setdefault("desc", it["one"])
        it.setdefault("state", "live" if m.get("has_pages") else "doc")
        it.setdefault("stateText", STATE_TEXT.get(it["state"], "在线"))

        if not it.get("alias_of"):
            if "facts" not in it:
                it["facts"] = auto_facts(it, m)
                auto.append("facts")
            if "body" not in it:
                it["body"] = auto_body(it, m, data)
                auto.append("body")
            if "acts" not in it:
                it["acts"] = auto_acts(it, m, data)
                auto.append("acts")
        if m:
            it["_meta"] = m
        if auto:
            it["_auto"] = auto
        items.append(it)

    out = dict(data)
    out["items"] = items
    return out


# ---------------------------------------------------------------- 渲染

def render_item(it: dict, data: dict, idx: int) -> str:
    site = data["site"]
    live = [x for x in data["items"] if not x.get("alias_of")]
    grp = data["groups"].get(it["group"], {"cn": "", "en": ""})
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

    # 仓库的事实行：语言、许可、最近推送——都能在 GitHub 上核对，不是修辞
    meta_line = ""
    m = it.get("_meta") or {}
    mb = []
    if m.get("language"):
        mb.append(m["language"])
    if m.get("license"):
        mb.append(m["license"])
    if m.get("pushed_at"):
        mb.append(f"最近推送 {m['pushed_at']}")
    if m.get("private"):
        mb.append("私有仓库")
    elif m.get("stars"):
        # 个位数星星是噪声，写出来只是让人以为这是排行榜
        mb.append(f"stars {m['stars']}")
    if m and not it.get("alias_of"):
        meta_line = f'\n      <div class="repo-meta">{esc(" · ".join(mb))}</div>'

    note = ""
    if it.get("note"):
        note = f'\n      <div class="note">\n        {it["note"]}\n      </div>'

    # 前后项：按 no 顺序走，形成一条线，避免子页成为孤岛
    prev_it = live[idx - 1] if idx > 0 else None
    next_it = live[idx + 1] if idx + 1 < len(live) else None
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
      </div>{acts}{meta_line}{note}
"""
    return head + body + FOOT_COMMON.format(
        github=data["github"], foot=foot_extra,
        lead='<a href="/works/">← 回载体</a>')


def render_alias(it: dict, data: dict) -> str:
    """旧名保留的一页：软跳转。没有 301 就用 refresh + canonical，够用。"""
    tgt = it["alias_of"]
    tgt_slug = tgt
    ts = next((x for x in data["items"] if x["slug"] == tgt), None)
    tname = ts["name"] if ts else tgt
    url = f"/works/{tgt_slug}/"
    canonical = f"{data['site']}{url}"

    head = HEAD.format(
        title=esc(it.get("htmlTitle") or f"{it['name']} · 已迁到{tname}"),
        desc=esc(it.get("desc") or f"旧地址，已迁到「{tname}」，这一页只负责送人过去。"),
        canonical=canonical,
        ogtype="website",
        ogtitle=esc(it.get("htmlTitle") or f"{it['name']} · 已迁到{tname}"),
        ogdesc=esc(it.get("one") or f"旧地址，已迁到「{tname}」。"),
        site=data["site"],
        jsonld=breadcrumb_jsonld(
            data["site"],
            [("首页", data["site"] + "/"), ("载体", data["site"] + "/works/"), (it["name"], f"{data['site']}/works/{it['slug']}/")],
        ),
    )
    head = head.replace(
        "</head>",
        f'<meta http-equiv="refresh" content="0; url={url}">\n'
        f'<meta name="robots" content="noindex,follow">\n</head>',
    )

    body = f"""
  <a class="crumb" href="/works/">载体</a> <span class="crumb">/ 旧地址</span>

  <section class="hero">
    <div class="eyebrow">MOVED</div>
    <h1 class="one">{esc(it["name"])}</h1>
    <p class="lede">{esc(it.get("one") or f"这一页搬了，现在在「{tname}」。")}</p>
  </section>

  <div class="acts">
        <a class="act" href="{url}">去「{esc(tname)}」<i>ONLINE</i></a>
  </div>
"""
    return head + body + FOOT_COMMON.format(
        github=data["github"],
        foot="<span>旧链接留一页，比让人点进 404 便宜。</span>",
        lead='<a href="/works/">← 回载体</a>')


def render_index(data: dict) -> str:
    site = data["site"]
    canonical = f"{site}/works/"
    items = [it for it in data["items"] if not it.get("alias_of")]
    n = len(items)
    cn = cn_num(n)

    live = sum(1 for it in items if it["state"] == "live")
    old = sum(1 for it in items if it["state"] == "old")
    rest = n - live - old

    head = HEAD.format(
        title=f"载体 · {cn}个做出来的东西",
        desc=(f"技术是载体。{cn}个仓库在站上各有一页：它是什么、现在到哪一步、怎么用。"
              "分四类——给别人用的、能自己动手的、还在造的、以及只剩一块路牌的旧门。"),
        canonical=canonical,
        ogtype="website",
        ogtitle=f"载体 · {cn}个做出来的东西",
        ogdesc=f"技术是载体，哲学是内核，人是终极。{cn}个仓库，在站上各有一页。",
        site=site,
        jsonld=json.dumps(
            {
                "@context": "https://schema.org",
                "@type": "CollectionPage",
                "name": "载体",
                "url": canonical,
                "isPartOf": {"@type": "WebSite", "name": "MedianiGray的博客hub", "url": site + "/"},
                "description": f"{cn}个仓库在站上各有一页：是什么、到哪一步、怎么用。",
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
      <p class="group-note">{esc(group_notes.get(gkey, ''))}</p>
    </div>
    <div class="items">
{chr(10).join(rows)}
    </div>
  </section>"""
        )
    blocks = "\n".join(blocks)

    # 总账：现场算，不手填。看目录的人先要知道这一册有多少货、有多少现在能用。
    tally = (
        f'<div class="tally"><span><b>{n}</b> 项</span>'
        f'<span>现在能在线打开 <b class="gold">{live}</b></span>'
        f'<span>只留说明或源码 {rest}</span>'
        f'<span>旧门 {old}</span></div>'
    )

    hero = f"""
  <section class="hero">
    <div class="eyebrow">CARRIER · 载体</div>
    <h1>技术是载体</h1>
    <p class="lede">仓库是零件，这里是把零件装成东西的地方。{cn}个仓库，站上各有一页：它是什么，现在到哪一步，能不能直接用。不按语言分，按你和它的关系分。</p>
  </section>
{tally}
{blocks}

  <div class="note">
    <b>这页怎么用。</b>仓库在 GitHub，入口在这里。点任意一项，会看到它是什么、到哪一步、怎么打开；想读源码，页尾有仓库地址。分类只按你和它的关系分——能给别人用、能自己动手、还在造、只剩路牌，不按语言也不按时间。改过名的项目会留一页旧地址自动转过去，旧链接不会摔成 404。
  </div>
"""
    return head + hero + FOOT_COMMON.format(
        github=data["github"],
        foot=f"<span>{n} 个，按关系分，不按时间排。</span>",
        # 索引页自己就是载体，页脚不该再"回载体"，退一层回思想。
        lead='<a href="/">← 回思想</a>\n    <a href="/home/">门廊</a>')


# ---------------------------------------------------------------- 站点同步

def update_sitemap(data: dict) -> str:
    path = ROOT / "sitemap.xml"
    text = path.read_text(encoding="utf-8")
    today = data["updated"]
    if "<loc>https://medianigray.github.io/works/</loc>" in text:
        return "sitemap: 已包含，跳过"
    entries = [
        (f"{data['site']}/works/", "0.7", "weekly"),
    ] + [
        (f"{data['site']}/works/{it['slug']}/", "0.6", "monthly")
        for it in data["items"] if not it.get("alias_of")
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
    write(path, text)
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
    write(path, text)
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
    write(path, text)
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
    write(path, text)
    return "地图页脚: 已加入载体"


# ---------------------------------------------------------------- 自检

def verify(data: dict) -> tuple[list[str], list[str]]:
    """生成后自检：页面都在、链接都指对、状态不吹牛。比靠眼睛看十三页稳。"""
    errs, warns = [], []
    items = data["items"]
    meta = load_meta()
    slugs = {it["slug"] for it in items}

    for it in items:
        f = ROOT / "works" / it["slug"] / "index.html"
        if not f.exists():
            errs.append(f"缺少 {f.relative_to(ROOT)}")
            continue

        if it.get("alias_of"):
            txt = f.read_text(encoding="utf-8")
            if 'http-equiv="refresh"' not in txt:
                errs.append(f"{it['slug']} 是旧地址页却没有 refresh")
            if it["alias_of"] not in slugs:
                errs.append(f"{it['slug']} 指向不存在的目标 {it['alias_of']}")
            continue

        if f.stat().st_size < 2000:
            errs.append(f"页面过小（可能被写坏）: {it['slug']}")
        for a in it.get("acts", []):
            href = a["href"]
            if href.startswith("http") and not href.startswith(ALLOWED_HOSTS):
                errs.append(f"{it['slug']} 指向站外未知域名: {href}")
            if href.startswith("/works/") and not (ROOT / href.strip("/") / "index.html").exists():
                errs.append(f"{it['slug']} 指向不存在的站内页: {href}")
        # 状态不吹牛：说"在线"但仓库根本没有 Pages，就是话说过头了
        m = meta.get(it.get("repo", it["slug"]))
        if it["state"] == "live" and m and not m.get("has_pages") and not it.get("online"):
            errs.append(f"{it['slug']} 标成在线，但仓库 has_pages=false 且没给 online 地址")
        if it.get("_auto"):
            warns.append(f"{it['slug']} 有自动兜底的字段 {it['_auto']}（能跑，但建议补手写）")

    # 索引页条目数与数据一致（旧地址页不进目录）
    idx = (ROOT / "works" / "index.html").read_text(encoding="utf-8")
    want = sum(1 for it in items if not it.get("alias_of"))
    if idx.count('class="item"') != want:
        errs.append(f"索引页条目数 {idx.count('class=\"item\"')} 与数据 {want} 不一致")
    if '<div class="tally">' not in idx:
        errs.append("索引页缺少总账行")

    # 目录里多出来的页面：不删，只报，可能是别人手写的
    for d in (ROOT / "works").iterdir():
        if d.is_dir() and d.name not in slugs:
            warns.append(f"works/{d.name}/ 不在数据里（孤立目录，未删）")

    return errs, warns


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="只检查数据，不写文件")
    ap.add_argument("--sync-meta", action="store_true", help="先从 GitHub 拉元数据再生成")
    args = ap.parse_args()

    raw = json.loads(DATA.read_text(encoding="utf-8"))

    # 数据体检先做在原始条目上：报错必须指向作者真正少填的那几个字段
    need = {"slug", "group", "name", "one"}
    errs = []
    slugs = set()
    for it in raw["items"]:
        miss = need - set(it.keys())
        if miss:
            errs.append(f"{it.get('slug', '?')} 缺必填字段 {sorted(miss)}")
        if it.get("slug") in slugs:
            errs.append(f"slug 重复: {it.get('slug')}")
        slugs.add(it.get("slug"))
        if it["group"] not in raw["groups"]:
            errs.append(f"{it['slug']} 分组不存在: {it['group']}")
        if it.get("facts") and len(it["facts"]) != 3:
            errs.append(f"{it['slug']} 三栏信息不是 3 条（实际 {len(it['facts'])}）")
        if it["slug"].startswith("-") or not re.fullmatch(r"[a-z0-9][a-z0-9-]*", it["slug"]):
            errs.append(f"{it['slug']} 不是合法 slug（小写字母、数字、连字符）")
        if it.get("alias_of") and it["alias_of"] not in {x.get("slug") for x in raw["items"]}:
            errs.append(f"{it['slug']} 的 alias_of 指向不存在的条目 {it['alias_of']}")
    if errs:
        print("数据有问题：")
        for e in errs:
            print("  -", e)
        return 1
    print(f"数据完整：{len(raw['items'])} 项（含 {sum(1 for x in raw['items'] if x.get('alias_of'))} 个旧地址），slug 唯一，分组齐。")

    if args.check:
        return 0

    if args.sync_meta:
        rc = sync_meta(raw)
        if rc:
            print("元数据没拉全，继续用已有的缓存生成。")

    data = normalize(raw, load_meta())
    items = data["items"]

    out = ROOT / "works"
    out.mkdir(exist_ok=True)
    write(out / "index.html", render_index(data))
    print("写入 works/index.html")

    live = [it for it in items if not it.get("alias_of")]
    for i, it in enumerate(live):
        d = out / it["slug"]
        d.mkdir(exist_ok=True)
        write(d / "index.html", render_item(it, data, i))
        print(f"写入 works/{it['slug']}/index.html")
    for it in items:
        if not it.get("alias_of"):
            continue
        d = out / it["slug"]
        d.mkdir(exist_ok=True)
        write(d / "index.html", render_alias(it, data))
        print(f"写入 works/{it['slug']}/index.html（旧地址 → {it['alias_of']}）")

    print(update_sitemap(data))
    print(update_llms(data))
    print(update_nav())
    print(update_map_footer())

    errs, warns = verify(data)
    for w in warns:
        print("  提醒:", w)
    if errs:
        print("自检未通过：")
        for e in errs:
            print("  -", e)
        return 1
    print(f"自检通过：{len(live)} 页齐，站内外链全部落在站内域。")
    print("完成。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
