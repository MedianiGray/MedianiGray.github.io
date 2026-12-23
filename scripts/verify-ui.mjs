#!/usr/bin/env node
/**
 * 观照之境 · UI 门禁自检
 *  Checks: 关键文件 / 动效层挂载 / 数据口径 / 语义标记 / 括号配平 / 站内链接
 *  零依赖，Node 18+ 可运行，CI 直接调用。
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];
const passes = [];

function check(cond, label) {
  if (cond) passes.push(label);
  else errors.push(label);
}

function read(rel) {
  const p = path.join(root, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
}

const files = ['index.html', 'css/motion-v2.css', 'js/motion-engine.js', 'README.md', 'llms.txt'];
for (const f of files) check(fs.existsSync(path.join(root, f)), `文件存在: ${f}`);

const html = read('index.html') || '';
const css = read('css/motion-v2.css') || '';
const js = read('js/motion-engine.js') || '';

check(html.includes('/css/motion-v2.css'), '首页挂载 motion-v2.css');
check(html.includes('/js/motion-engine.js'), '首页挂载 motion-engine.js');
check(html.includes('data-v2-lines='), 'Hero 声明逐行升起文案');

const postCount = (html.match(/<div class="recent-post-item"/g) || []).length;
const countNums = [...html.matchAll(/<div class="headline">文章<\/div><div class="length-num">(\d+)<\/div>/g)]
  .map(m => Number(m[1]));
check(postCount > 0, `首页文章卡片数 ${postCount} > 0`);
check(countNums.length > 0 && countNums.every(n => n === postCount),
  `文章数口径一致 (卡片 ${postCount} / 计数 ${countNums.join(',')})`);

check((html.match(/<div class="recent-post-item" data-v2-reveal>/g) || []).length === postCount,
  '所有文章卡片带滚动揭示标记');
check((html.match(/class="v2-read-more"/g) || []).length === postCount,
  '所有文章卡片带阅读全文入口');
check(!html.includes('post-title"'), '首页未使用旧版 post-title 卡片结构');

function balanced(src, open, close) {
  let n = 0;
  for (const ch of src) {
    if (ch === open) n++;
    else if (ch === close) n--;
    if (n < 0) return false;
  }
  return n === 0;
}
check(balanced(css, '{', '}'), 'CSS 花括号配平');
check(balanced(js, '{', '}') && balanced(js, '(', ')'), 'JS 括号配平');

check(css.includes('prefers-reduced-motion'), 'CSS 尊重减少动态偏好');
check(css.includes('data-motion="off"'), 'CSS 提供显式动效总开关');
check(js.includes('MotionV2'), 'JS 暴露统一状态入口');
check(js.includes('pjax:complete'), 'JS 兼容 pjax 重入');
check(!/gsap|three\.js|lenis/i.test(html), '首页未引入重型动效依赖');

// 关键内链可达性（完整仓库中默认开启；本地增量预览可用 --skip-links）
if (!process.argv.includes('--skip-links')) {
  const internalHrefs = [...new Set([...html.matchAll(/href="(\/[^"#?]+)"/g)].map(m => m[1]))]
    .filter(href => !href.startsWith('//')); // 跳过协议相对外链，如 //busuanzi.ibruce.info
  const broken = internalHrefs.filter(href => {
    const clean = decodeURIComponent(href).replace(/^\/+|\/+$/g, '');
    if (!clean) return false;
    const asFile = path.join(root, clean);
    const asHtml = path.join(root, clean + '.html');
    const asIndex = path.join(root, clean, 'index.html');
    return !(fs.existsSync(asFile) || fs.existsSync(asHtml) || fs.existsSync(asIndex));
  });
  check(broken.length === 0, `站内链接可达（检查 ${internalHrefs.length} 条，失效 ${broken.length} 条）`);
  if (broken.length) console.log('  失效链接:', broken.join(', '));
}

console.log(`\nUI 门禁：${passes.length} 通过 / ${errors.length} 失败`);
for (const e of errors) console.log('  ✗', e);
if (errors.length) process.exit(1);
