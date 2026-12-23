/**
 * 观照之境 · Motion Engine v2
 * ------------------------------------------------------------
 * 单一状态层：把散落在旧样式里的动效、主题偏好与用户开关收到一个入口。
 *
 * 结构：config（可持久化的用户偏好） / state（运行时状态） / actions（生命周期）
 * 原则：
 *   - 零外部依赖，原生 Web API，渐进增强
 *   - 跟手而不播放：所有位移绑定 scroll 或 pointer
 *   - 尊重 prefers-reduced-motion，并提供显式「暂停动效」按钮
 *   - 支持 Hexo Butterfly 的 pjax 重新初始化，destroy() 可完整回滚
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'mz.motion.v2';
  var defaults = {
    motion: 'auto',      // auto | off | on
    intensity: 1,        // 0.5 ~ 1.5
    cursorGlow: true
  };

  function loadConfig() {
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      return Object.assign({}, defaults, saved);
    } catch (e) {
      return Object.assign({}, defaults);
    }
  }

  var config = loadConfig();
  var state = {
    ready: false,
    reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    finePointer: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    scrollY: 0,
    heroProgress: 0,
    raf: 0,
    observers: [],
    listeners: []
  };

  function isMotionEnabled() {
    if (config.motion === 'off' || state.reduced) return false;
    return true;
  }

  function saveConfig() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(config)); } catch (e) {}
    applyMotionFlag();
  }

  function applyMotionFlag() {
    var enabled = isMotionEnabled();
    document.documentElement.setAttribute('data-motion', enabled ? 'on' : 'off');
    var btn = document.getElementById('v2-motion-toggle');
    if (btn) {
      btn.setAttribute('aria-pressed', String(!enabled));
      btn.title = enabled ? '暂停动效' : '开启动效';
      btn.textContent = enabled ? '✦' : '✧';
    }
    var glow = document.getElementById('v2-cursor-glow');
    if (glow && !enabled) glow.style.opacity = '0';
  }

  function on(target, type, fn, opts) {
    if (!target) return;
    target.addEventListener(type, fn, opts || false);
    state.listeners.push([target, type, fn, opts || false]);
  }

  /* ---------- 把 H1 拆成逐行升起的遮罩行 ---------- */
  function setupHeroLines() {
    var title = document.getElementById('site-title');
    if (!title || title.dataset.v2Split === '1') return;
    var raw = title.getAttribute('data-v2-lines') || title.textContent.trim();
    var lines = raw.split('|').filter(Boolean);
    title.innerHTML = lines.map(function (line, i) {
      return '<span class="v2-line" style="--v2-i:' + i + '"><span>' + line + '</span></span>';
    }).join('');
    title.dataset.v2Split = '1';
  }

  /* ---------- 注入全局 UI 节点（进度条 / 光晕 / 暂停按钮） ---------- */
  function injectChrome() {
    if (!document.getElementById('v2-progress')) {
      var bar = document.createElement('div');
      bar.id = 'v2-progress';
      bar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(bar);
    }
    if (!document.getElementById('v2-cursor-glow') && config.cursorGlow) {
      var glow = document.createElement('div');
      glow.id = 'v2-cursor-glow';
      glow.setAttribute('aria-hidden', 'true');
      document.body.appendChild(glow);
    }
    if (!document.getElementById('v2-motion-toggle')) {
      var btn = document.createElement('button');
      btn.id = 'v2-motion-toggle';
      btn.type = 'button';
      btn.setAttribute('aria-label', '暂停或开启动效');
      document.body.appendChild(btn);
      on(btn, 'click', function () {
        config.motion = isMotionEnabled() ? 'off' : 'on';
        saveConfig();
      });
    }
  }

  /* ---------- 滚动跟手：进度条 + Hero 缩框 ---------- */
  function setupScroll() {
    var header = document.getElementById('page-header');
    var doc = document.documentElement;

    function tick() {
      state.raf = 0;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      state.scrollY = window.scrollY || doc.scrollTop || 0;
      var ratio = Math.min(1, Math.max(0, state.scrollY / max));
      doc.style.setProperty('--v2-scroll', ratio.toFixed(4));
      state.scrollProgress = ratio;

      if (header && header.classList.contains('full_page') && isMotionEnabled()) {
        var heroH = Math.max(1, header.offsetHeight);
        var hero = Math.min(1, Math.max(0, state.scrollY / heroH));
        state.heroProgress = hero;
        header.style.setProperty('--v2-hero', hero.toFixed(4));
      } else if (header) {
        header.style.removeProperty('--v2-hero');
      }
    }

    function requestTick() {
      if (!state.raf) state.raf = requestAnimationFrame(tick);
    }

    on(window, 'scroll', requestTick, { passive: true });
    on(window, 'resize', requestTick, { passive: true });
    tick();
  }

  /* ---------- 指针跟手：光晕 + 路径卡 3D 倾斜 ---------- */
  function setupPointer() {
    if (!state.finePointer || !isMotionEnabled()) return;

    var glow = document.getElementById('v2-cursor-glow');
    var gx = 0, gy = 0, tx = 0, ty = 0, glowRaf = 0;

    function glowTick() {
      glowRaf = 0;
      gx += (tx - gx) * 0.14;
      gy += (ty - gy) * 0.14;
      if (glow) glow.style.transform = 'translate3d(' + gx + 'px,' + gy + 'px,0) translate(-50%,-50%)';
    }

    on(window, 'pointermove', function (e) {
      tx = e.clientX;
      ty = e.clientY;
      if (!gx && !gy) { gx = tx; gy = ty; }
      if (glow) glow.style.opacity = '1';
      if (!glowRaf) glowRaf = requestAnimationFrame(glowTick);
    }, { passive: true });

    document.querySelectorAll('.mz-way').forEach(function (card) {
      on(card, 'pointerenter', function () { card.style.setProperty('--v2-hover', '1'); });
      on(card, 'pointerleave', function () {
        card.style.setProperty('--v2-hover', '0');
        card.style.setProperty('--v2-tx', '0');
        card.style.setProperty('--v2-ty', '0');
      });
      on(card, 'pointermove', function (e) {
        var r = card.getBoundingClientRect();
        var nx = (e.clientX - r.left) / r.width - 0.5;
        var ny = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--v2-tx', (nx * 2 * config.intensity).toFixed(3));
        card.style.setProperty('--v2-ty', (-ny * 2 * config.intensity).toFixed(3));
        card.style.setProperty('--v2-px', ((nx + 0.5) * 100).toFixed(1) + '%');
        card.style.setProperty('--v2-py', ((ny + 0.5) * 100).toFixed(1) + '%');
      }, { passive: true });
    });
  }

  /* ---------- 滚动揭示：交错入场，一次触发 ---------- */
  function setupReveal() {
    var targets = document.querySelectorAll('[data-v2-reveal]');
    if (!targets.length) return;
    if (!isMotionEnabled() || !('IntersectionObserver' in window)) {
      targets.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    targets.forEach(function (el, i) {
      if (!el.style.getPropertyValue('--v2-delay')) {
        el.style.setProperty('--v2-delay', String(i % 4));
      }
      // 首屏内元素直接显示，避免首屏空窗
      if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
        el.classList.add('is-visible');
      } else {
        io.observe(el);
      }
    });
    state.observers.push(io);
  }

  /* ---------- 生命周期 ---------- */
  function init() {
    destroy();
    document.documentElement.classList.add('motion-v2');
    applyMotionFlag();
    injectChrome();
    setupHeroLines();
    setupScroll();
    setupPointer();
    setupReveal();
    document.documentElement.classList.add('v2-ready');
    state.ready = true;
  }

  function destroy() {
    document.documentElement.classList.remove('v2-ready');
    state.listeners.forEach(function (item) {
      item[0].removeEventListener(item[1], item[2], item[3]);
    });
    state.listeners = [];
    state.observers.forEach(function (io) { io.disconnect(); });
    state.observers = [];
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0;
    state.ready = false;
  }

  function setMotion(mode) {
    config.motion = mode === 'off' ? 'off' : 'on';
    saveConfig();
    init();
  }

  root.MotionV2 = {
    config: config,
    state: state,
    init: init,
    destroy: destroy,
    setMotion: setMotion,
    setIntensity: function (n) {
      config.intensity = Math.min(1.5, Math.max(0.5, Number(n) || 1));
      saveConfig();
    }
  };

  function boot() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
      init();
    }
  }

  // Butterfly pjax 切换页面后重新绑定（常驻监听，不随 destroy 清除）
  window.addEventListener('pjax:complete', function () { setTimeout(init, 60); });
  window.addEventListener('mz:motion-refresh', init);

  boot();
})(window);
