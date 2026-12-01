/* cloud-compat.js —— 一层 Supabase 兼容壳，底子可切「腾讯云开发」或「本地仿真后端」
 *
 * 目的：9 个页面里成百行 sb.from(...).select(...) 不改，只换掉 createClient 这一行。
 *   driver=cloudbase：走 libs/cloudbase 的 SDK，真正连云开发环境（需要 CLOUD_ENV_ID）
 *   driver=local   ：走 /api 本地仿真后端（交付/云开发-本地仿真后端.py），无账号也能把流程跑通
 *
 * 切驱动：网址加 ?driver=local 或 localStorage.setItem('cb_driver','local')；默认 cloudbase。
 */
(function (w) {
  'use strict';

  var DRIVER = (function () {
    try {
      var q = new URLSearchParams(location.search).get('driver');
      if (q) { localStorage.setItem('cb_driver', q); return q; }
      return localStorage.getItem('cb_driver') || 'cloudbase';
    } catch (e) { return 'cloudbase'; }
  })();

  function mapRow(r) {
    if (!r) return r;
    if (r._id !== undefined && r.id === undefined) { var o = Object.assign({}, r); o.id = r._id; return o; }
    return r;
  }
  function err(msg, code) { return { message: String(msg), code: code || 'COMPAT_ERROR', details: msg }; }

  /* ---------------- 本地仿真后端 ---------------- */
  function LocalBackend(base) {
    this.base = base || '/api';
  }
  LocalBackend.prototype._fetch = function (path, opts) {
    opts = opts || {};
    var h = { 'Content-Type': 'application/json' };
    try { var t = localStorage.getItem('cb_token'); if (t) h.Authorization = 'Bearer ' + t; } catch (e) {}
    return fetch(this.base + path, { method: opts.method || 'GET', headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined, cache: 'no-store' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw err(j.message || ('HTTP ' + r.status), j.code); return j; }); });
  };
  LocalBackend.prototype.query = function (q) {
    var qs = new URLSearchParams();
    (q.filters || []).forEach(function (f) { qs.append('w', f.k + '=' + f.v); });
    (q.order || []).forEach(function (o) { qs.append('o', o.k + ':' + (o.asc ? 'asc' : 'desc')); });
    if (q.limit) qs.append('limit', q.limit);
    if (q.count) qs.append('count', '1');
    return this._fetch('/db/' + q.table + '?' + qs.toString()).then(function (j) {
      var rows = (j.data || []).map(mapRow);
      return { data: q.single ? (rows[0] || null) : rows, count: j.count, error: null };
    });
  };
  LocalBackend.prototype.insert = function (t, row) {
    return this._fetch('/db/' + t, { method: 'POST', body: row }).then(function (j) { return { data: mapRow(j.data), error: null }; });
  };
  LocalBackend.prototype.update = function (t, id, patch) {
    return this._fetch('/db/' + t + '/' + id, { method: 'PATCH', body: patch }).then(function (j) { return { data: mapRow(j.data), error: null }; });
  };
  LocalBackend.prototype.remove = function (t, id) {
    return this._fetch('/db/' + t + '/' + id, { method: 'DELETE' }).then(function () { return { data: null, error: null }; });
  };
  LocalBackend.prototype.authMe = function () { return this._fetch('/auth/me').then(function (j) { return j.user ? mapRow(j.user) : null; }); };
  LocalBackend.prototype.authSignIn = function (email, password) {
    return this._fetch('/auth/login', { method: 'POST', body: { email: email, password: password } }).then(function (j) {
      try { localStorage.setItem('cb_token', j.token); } catch (e) {}
      return mapRow(j.user);
    });
  };
  LocalBackend.prototype.authSignUp = function (email, password, meta) {
    return this._fetch('/auth/signup', { method: 'POST', body: { email: email, password: password, meta: meta || {} } }).then(function (j) {
      if (j.token) { try { localStorage.setItem('cb_token', j.token); } catch (e) {} }
      return mapRow(j.user);
    });
  };
  LocalBackend.prototype.authSignOut = function () {
    try { localStorage.removeItem('cb_token'); } catch (e) {}
    return this._fetch('/auth/signout', { method: 'POST' }).then(function () { return true; });
  };
  LocalBackend.prototype.health = function () { return this._fetch('/health').then(function () { return true; }).catch(function () { return false; }); };

  /* ---------------- 云开发后端 ---------------- */
  function CloudBackend() { this.app = null; }
  CloudBackend.prototype._app = function () {
    var self = this;
    if (self.app) return Promise.resolve(self.app);
    if (!w.CloudBase) return Promise.reject(err('cloudbase-config.js 未加载'));
    return w.CloudBase.getApp().then(function (a) { self.app = a; return a; });
  };
  CloudBackend.prototype._db = function () { return this._app().then(function (a) { return a.database(); }); };
  CloudBackend.prototype.query = function (q) {
    var self = this;
    return this._db().then(function (db) {
      var cond = {};
      (q.filters || []).forEach(function (f) { cond[f.k === 'id' ? '_id' : f.k] = f.v; });
      var col = db.collection(q.table);
      if (Object.keys(cond).length) col = col.where(cond);
      (q.order || []).forEach(function (o) { col = col.orderBy(o.k, o.asc ? 'asc' : 'desc'); });
      if (q.limit) col = col.limit(q.limit);
      if (q.count) {
        // Supabase 的 count:'exact' —— 云开发用 collection.count() 单独取总数
        return col.count().then(function (c) {
          return { data: [], count: (c && (c.total !== undefined ? c.total : c)) || 0, error: null };
        });
      }
      return col.get().then(function (r) {
        var rows = (r.data || []).map(mapRow);
        return { data: q.single ? (rows[0] || null) : rows, count: undefined, error: null };
      });
    }).catch(function (e) { return { data: q.single ? null : [], count: undefined, error: err(e.message || e, e.code) }; });
  };
  CloudBackend.prototype.insert = function (t, row) {
    return this._db().then(function (db) { return db.collection(t).add(row); })
      .then(function (r) { var d = Object.assign({}, row, { id: r.id, _id: r.id }); return { data: mapRow(d), error: null }; })
      .catch(function (e) { return { data: null, error: err(e.message || e, e.code) }; });
  };
  CloudBackend.prototype.update = function (t, id, patch) {
    return this._db().then(function (db) { return db.collection(t).doc(id).update(patch); })
      .then(function () { return { data: mapRow(Object.assign({ id: id }, patch)), error: null }; })
      .catch(function (e) { return { data: null, error: err(e.message || e, e.code) }; });
  };
  CloudBackend.prototype.remove = function (t, id) {
    return this._db().then(function (db) { return db.collection(t).doc(id).remove(); })
      .then(function () { return { data: null, error: null }; })
      .catch(function (e) { return { data: null, error: err(e.message || e, e.code) }; });
  };
  CloudBackend.prototype.authMe = function () {
    // 真机上 getLoginState() 有时只回状态码不带 user，必须能退到 getCurrentUser()
    function toUser(u) {
      return u ? { id: u.uid || u.id, email: u.email, user_metadata: u } : null;
    }
    return this._app().then(function (a) {
      var auth = a.auth();
      var viaCurrent = function () {
        if (typeof auth.getCurrentUser !== 'function') return Promise.reject(new Error('no getCurrentUser'));
        return auth.getCurrentUser().then(function (r) {
          var u = (r && (r.user || (r.data && (r.data.user || r.data)))) || (r && (r.uid || r.id) ? r : null);
          return toUser(u);
        });
      };
      return viaCurrent().catch(function () {
        return auth.getLoginState().then(function (st) {
          var u = (st && (st.user || (st.data && st.data.user))) || null;
          return toUser(u);
        });
      });
    }).catch(function () { return null; });
  };
  CloudBackend.prototype.authSignIn = function (email, password) {
    var self = this;
    return this._app().then(function (a) { return a.auth().signInWithEmailAndPassword(email, password); })
      .then(function () { return self.authMe(); });
  };
  CloudBackend.prototype.authSignUp = function (email, password, meta) {
    var self = this;
    return this._app().then(function (a) { return a.auth().signUpWithEmailAndPassword(email, password); })
      .then(function () { return self.authMe(); });
  };
  CloudBackend.prototype.authSignOut = function () {
    return this._app().then(function (a) { return a.auth().signOut(); }).then(function () { return true; })
      .catch(function () { return true; });
  };
  CloudBackend.prototype.health = function () {
    var self = this;
    return self._app().then(function (a) { return a.database().collection('probe').limit(1).get(); })
      .then(function () { return true; }).catch(function () { return false; });
  };

  /* ---------------- Supabase 风味的 Builder ---------------- */
  function Builder(table, backend) {
    this.table = table; this.backend = backend;
    this.action = 'select'; this.filters = []; this._order = []; this.limitN = 0;
    this._single = false; this.rows = null; this.patch = null; this.wantCount = false;
  }
  Builder.prototype.select = function (_cols, opts) {
    if (this.action === 'select' || this.action === 'insert' || this.action === 'update' || this.action === 'upsert') {
      if (opts && opts.count) this.wantCount = true;
    }
    return this;
  };
  Builder.prototype.eq = function (k, v) { this.filters.push({ k: k, v: v }); return this; };
  Builder.prototype.order = function (k, o) { this._order.push({ k: k, asc: !(o && o.ascending === false) }); return this; };
  Builder.prototype.limit = function (n) { this.limitN = n; return this; };
  Builder.prototype.single = function () { this._single = true; return this; };
  Builder.prototype.maybeSingle = function () { this._single = true; return this; };
  Builder.prototype.insert = function (rows) { this.action = 'insert'; this.rows = Array.isArray(rows) ? rows : [rows]; return this; };
  Builder.prototype.upsert = function (rows) { this.action = 'upsert'; this.rows = Array.isArray(rows) ? rows : [rows]; return this; };
  Builder.prototype.update = function (patch) { this.action = 'update'; this.patch = patch; return this; };
  Builder.prototype['delete'] = function () { this.action = 'delete'; return this; };

  Builder.prototype._exec = function () {
    var self = this, b = self.backend;
    if (self.action === 'select') {
      return b.query({ table: self.table, filters: self.filters, order: self._order, limit: self.limitN, single: self._single, count: self.wantCount });
    }
    if (self.action === 'insert' || self.action === 'upsert') {
      var written = [];
      var seq = Promise.resolve();
      self.rows.forEach(function (row) {
        seq = seq.then(function () {
          var p;
          if (self.action === 'upsert') {
            // 有 eq 过滤就用过滤条件；没有就用行里的 id 做主键匹配（Supabase 的 upsert 语义）
            var filters = self.filters.length ? self.filters : (row.id ? [{ k: 'id', v: row.id }] : []);
            p = b.query({ table: self.table, filters: filters, limit: 1 }).then(function (q) {
              var hit = q.data && q.data[0];
              return hit ? b.update(self.table, hit.id, row) : b.insert(self.table, row);
            });
          } else {
            p = b.insert(self.table, row);
          }
          return p.then(function (r) {
            if (r.error) throw r.error;
            written.push(r.data);
          });
        });
      });
      return seq.then(function () { return { data: self._single ? written[0] : written, error: null }; })
        .catch(function (e) { return { data: null, error: (e && e.message) ? e : err(e) }; });
    }
    if (self.action === 'update' || self.action === 'delete') {
      var idf = self.filters.filter(function (f) { return f.k === 'id'; })[0];
      var target = idf ? Promise.resolve(idf.v) : b.query({ table: self.table, filters: self.filters, limit: 1 }).then(function (q) { return (q.data && q.data[0] || {}).id; });
      return target.then(function (id) {
        if (!id) throw err('找不到目标记录（update/delete 需要 eq("id", ...)）', 'NOT_FOUND');
        return self.action === 'update' ? b.update(self.table, id, self.patch) : b.remove(self.table, id);
      }).then(function (r) { return { data: r.data, error: null }; })
        .catch(function (e) { return { data: null, error: e }; });
    }
    return Promise.resolve({ data: null, error: err('未知操作') });
  };
  Builder.prototype.then = function (ok, bad) { return this._exec().then(ok, bad); };
  Builder.prototype['catch'] = function (bad) { return this._exec().catch(bad); };

  /* ---------------- 对外 ---------------- */
  function createClient() {
    var backend = DRIVER === 'local' ? new LocalBackend('/api') : new CloudBackend();
    var auth = {
      getUser: function () {
        if (backend.authMe) return backend.authMe().then(function (u) { return { data: { user: u }, error: null }; });
        return Promise.resolve({ data: { user: null }, error: null });
      },
      getSession: function () {
        return backend.authMe().then(function (u) { return { data: { session: u ? { user: u } : null }, error: null }; });
      },
      getCurrentUser: function () { return auth.getUser(); },
      signInWithPassword: function (o) {
        return backend.authSignIn(o.email, o.password)
          .then(function (u) { return { data: { user: u, session: { user: u } }, error: null }; })
          .catch(function (e) { return { data: { user: null, session: null }, error: e }; });
      },
      signUp: function (o) {
        var meta = (o.options && o.options.data) || {};
        return backend.authSignUp(o.email, o.password, meta)
          .then(function (u) { return { data: { user: u, session: u ? { user: u } : null }, error: null }; })
          .catch(function (e) { return { data: { user: null, session: null }, error: e }; });
      },
      signOut: function () { return backend.authSignOut().then(function () { return { error: null }; }); },
      resetPasswordForEmail: function () {
        return Promise.resolve({ data: null, error: err('云开发未提供邮件重置，改为管理员改密', 'NOT_SUPPORTED') });
      }
    };
    return {
      auth: auth,
      from: function (t) { return new Builder(t, backend); },
      driver: DRIVER,
      health: function () { return backend.health(); }
    };
  }

  var _client = null;
  function shared() { return _client || (_client = createClient()); }
  w.CloudSB = {
    createClient: createClient,
    driver: DRIVER,
    health: function () { return shared().health(); },
    auth: function () { return shared().auth; }
  };
})(window);
