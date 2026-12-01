/**
 * stats-live —— /stats/ 页的「真实访问」一块
 *
 * 上面那些数是文章现算的（篇数、字数、标签）。这一块是云函数里真实的计数：
 * 页面被打开几次、多少人、点了几个赞、留了几条言。
 * 数据来源：siteApi?action=overview（云开发/functions/siteApi）。
 */
(() => {
  const API =
    "https://class-cloud-d0gpmd6vg58eab7aa-1533844902.ap-shanghai.app.tcloudbase.com/site?action=overview";

  const box = document.getElementById("live");
  if (!box) return;

  const style = document.createElement("style");
  style.textContent = `
  #live{margin:34px 0 0}
  #live h2{font-size:1.15em;letter-spacing:.04em;margin-bottom:6px;color:var(--ink,#e8eaed)}
  #live .sub{color:var(--sub,#9aa4b2);font-size:.9em;margin-bottom:16px}
  #live .nums{display:flex;flex-wrap:wrap;gap:14px;margin-bottom:22px}
  #live .num{flex:1;min-width:132px;padding:14px 16px;border:1px solid var(--line,#2a3140);border-radius:10px;background:var(--panel,#141821)}
  #live .num .k{color:var(--mute,#6f7887);font-size:.86em}
  #live .num .v{font-size:1.6em;font-weight:600;color:var(--gold,#c9a227);line-height:1.4}
  #live .table-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
  #live table{width:100%;border-collapse:collapse;font-size:.92em}
  #live thead th{text-align:left;color:var(--mute,#6f7887);font-weight:500;padding:6px 8px;border-bottom:1px solid var(--line,#2a3140)}
  #live tbody td{padding:7px 8px;border-bottom:1px solid var(--line-soft,#20262f)}
  #live tbody td.p{color:var(--sub,#9aa4b2);font-family:var(--sans,sans-serif);font-size:.94em}
  #live .stale{color:var(--mute,#6f7887);font-size:.82em;margin-top:12px}
  #live .err{color:var(--sub,#9aa4b2);font-size:.9em;padding:12px 0}
  `;
  document.head.appendChild(style);

  function num(n) {
    n = Number(n) || 0;
    return n >= 10000 ? (n / 10000).toFixed(1) + " 万" : String(n);
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function render(d) {
    box.textContent = "";
    box.appendChild(el("h2", null, "真实访问"));
    box.appendChild(
      el("p", "sub", "下面这几个数是云函数里的真实记录，不是估算；同一浏览器 20 分钟内重复刷新只算一次。")
    );

    const nums = el("div", "nums");
    [
      ["全站浏览", d.sitePv],
      ["独立访客", d.siteUv],
      ["有记录的文章", (d.pages || []).length],
    ].forEach(([k, v]) => {
      const box2 = el("div", "num");
      box2.appendChild(el("div", "k", k));
      box2.appendChild(el("div", "v", num(v)));
      nums.appendChild(box2);
    });
    box.appendChild(nums);

    const rows = (d.pages || []).filter((p) => p.pv > 0 || p.likes > 0 || p.comments > 0);
    if (!rows.length) {
      box.appendChild(el("p", "err", "还没有数据。等第一位读者。"));
    } else {
      const table = document.createElement("table");
      const thead = document.createElement("thead");
      const hr = document.createElement("tr");
      ["页面", "浏览", "♥", "留言"].forEach((h) => hr.appendChild(el("th", null, h)));
      thead.appendChild(hr);
      const tb = document.createElement("tbody");
      rows
        .sort((a, b) => (b.pv || 0) - (a.pv || 0))
        .forEach((p) => {
          const tr = document.createElement("tr");
          tr.appendChild(el("td", "p", p.page));
          tr.appendChild(el("td", null, num(p.pv)));
          tr.appendChild(el("td", null, num(p.likes)));
          tr.appendChild(el("td", null, num(p.comments)));
          tb.appendChild(tr);
        });
      table.appendChild(thead);
      table.appendChild(tb);
      const scroll = document.createElement("div");
      scroll.className = "table-scroll";
      scroll.appendChild(table);
      box.appendChild(scroll);
    }

    if (d.updatedAt) {
      const t = new Date(d.updatedAt);
      box.appendChild(
        el("p", "stale", "读数时间 " + t.toLocaleString("zh-CN", { hour12: false }))
      );
    }
  }

  fetch(API, { cache: "no-store" })
    .then((r) => r.json())
    .then((d) => {
      if (d && d.ok) render(d);
      else throw new Error("bad");
    })
    .catch(() => {
      box.textContent = "";
      box.appendChild(el("h2", null, "真实访问"));
      box.appendChild(el("p", "err", "计数后端暂时没接上，稍后刷新即可。"));
    });
})();
