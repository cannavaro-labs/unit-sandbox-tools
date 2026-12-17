// Node stubs for the submilli:* modules. State lives on globalThis.__sim so tests can set the
// fake Unit, the secrets and the policy, and read every call made.
const sim = (globalThis.__sim = { unit: () => ({ status: 404, body: "{}" }), secrets: {}, deny: () => false, checks: [], requests: [] });
const stubs = {
  "submilli:http": {
    get(url, headers) {
      sim.requests.push(url);
      const r = sim.unit(url, headers);
      return { ok: r.status < 400, status: r.status, statusText: String(r.status), body: r.body };
    },
    post() { throw new Error("post is not used by the revenue reads"); },
    put() { throw new Error("put is not used by the revenue reads"); },
    patch() { throw new Error("patch is not used by the revenue reads"); },
  },
  "submilli:secrets": { default: { get: (name) => sim.secrets[name] } },
  "submilli:security": {
    check(name, facts) {
      sim.checks.push({ name, facts });
      if (sim.deny(name, facts)) { const e = new Error("PermissionDenied: " + name); e.name = "PermissionDeniedError"; throw e; }
    },
  },
  "submilli:url": {
    encodeQuery(q) { return [...q].map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&"); },
  },
  "submilli:test": {
    label(t) { console.log("  - " + t); },
    expectException(fn, type) {
      try { fn(); } catch (e) {
        if (type !== undefined && e.constructor.name !== type) throw new Error("expected " + type + " but got " + e.constructor.name + ": " + e.message);
        return e;
      }
      throw new Error("expected an exception");
    },
  },
};
globalThis.assert = (c, m) => { if (!c) throw new Error("assertion failed: " + (m ?? "")); };
const Module = require("module");
const orig = Module._load;
Module._load = function (request, ...rest) {
  if (stubs[request]) return Object.assign({ __esModule: true }, stubs[request]);
  if (request === "@cannavaro-labs/unit") return orig.call(this, process.env.UNIT_LIB, ...rest);
  return orig.call(this, request, ...rest);
};
