"use strict";
const LICENSE = (() => {
  const subtle = (globalThis.crypto && globalThis.crypto.subtle) || null;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const LICENSE_PUB = {"x":"bKgDXLc-UB4zXHBLOS8XrQJ2AoW884I-vpWcmvLNkoY","y":"_yENAttJ0LbGrUSbXOTvguz_V3RaEyN0nxXSc11FMQM"};
  const CONFIG_PUB = {"x":"GEfsU-Lom850SVtMVFc_7dHl_dBHi91ytq8aPL4Am8M","y":"ECgJ1OM_DroojyroYy3BA9F8cyHdbni44lWtK2in-Ig"};
  const APP_VERSION = "4.5.0";
  const CONFIG_URL = "https://ztx03.github.io/config.json";
  const PLANS = { month: 1, year: 2, permanent: 3, trial: 4, week: 5 };
  const PLAN_NAMES = { 1: "month", 2: "year", 3: "permanent", 4: "trial", 5: "week" };
  const PLAN_DURATIONS = { trial: 86400, week: 7 * 86400, month: 31 * 86400,
    year: 366 * 86400, permanent: 0 };
  const b64u = bytes => {
    let s = "";
    const b = new Uint8Array(bytes);
    for (let i = 0; i < b.length; i += 0x8000)
      s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const unb64u = s => {
    s = String(s).replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  const hex = bytes => Array.from(new Uint8Array(bytes))
    .map(x => x.toString(16).padStart(2, "0")).join("");
  const unhex = s => {
    const out = new Uint8Array(s.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
    return out;
  };
  const rand = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
  const concat = (...arrs) => {
    const len = arrs.reduce((a, b) => a + b.length, 0), out = new Uint8Array(len);
    let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; }
    return out;
  };
  async function importPub(pub) {
    return subtle.importKey("jwk",
      { kty: "EC", crv: "P-256", x: pub.x, y: pub.y, ext: true },
      { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  }
  async function verifySig(pub, sig, data) {
    const key = await importPub(pub);
    return subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, sig, data);
  }
  async function wrapKey(idBytes, secret) {
    const material = concat(enc.encode("mowen-xiaoguan:license-wrap:v1:"), idBytes, secret);
    const digest = await subtle.digest("SHA-256", material);
    return subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  }
  const PAYLOAD_LEN = 96;
  async function issueCode(opts) {
    const idBytes = unhex(opts.id);
    if (idBytes.length !== 8) throw new Error("授权编号须为 8 字节");
    const secret = rand(16), nonce = rand(12);
    const key = await wrapKey(idBytes, secret);
    const wrapped = new Uint8Array(await subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: enc.encode("mowen-xiaoguan:license-dek:v1") },
      key, opts.dekRaw));
    const p = new Uint8Array(PAYLOAD_LEN);
    const dv = new DataView(p.buffer);
    const v2 = opts.durationSec != null;
    p[0] = v2 ? 2 : 1; p[1] = PLANS[opts.plan]; p[2] = opts.policy || 2; p[3] = 0;
    dv.setUint32(4, opts.iat >>> 0);
    dv.setUint32(8, (v2 ? opts.durationSec : (opts.exp || 0)) >>> 0);
    p.set(idBytes, 12); p.set(secret, 20); p.set(nonce, 36); p.set(wrapped, 48);
    const signed = concat(enc.encode("MW41"), p);
    const sig = new Uint8Array(await opts.sign(signed));
    if (sig.length !== 64) throw new Error("签名长度异常");
    return "MW41 " + b64u(concat(p, sig)).replace(/(.{4})/g, "$1 ").trim();
  }
  async function verifyCode(code, pub) {
    const clean = String(code || "").replace(/\s/g, "");
    if (!/^MW41/i.test(clean)) throw new Error("激活码格式无效：应以 MW41 开头");
    let raw;
    try { raw = unb64u(clean.slice(4)); } catch (e) { throw new Error("激活码无效：编码损坏"); }
    if (raw.length !== PAYLOAD_LEN + 64) throw new Error("激活码无效：长度不对，请完整粘贴");
    const p = raw.subarray(0, PAYLOAD_LEN), sig = raw.subarray(PAYLOAD_LEN);
    const ok = await verifySig(pub || LICENSE_PUB, sig, concat(enc.encode("MW41"), p));
    if (!ok) throw new Error("激活码签名无效：可能被篡改或不是本应用的码");
    const dv = new DataView(p.buffer, p.byteOffset, p.byteLength);
    if (![1, 2].includes(p[0]) || !PLAN_NAMES[p[1]]) throw new Error("激活码版本不受支持，请更新应用");
    const idBytes = p.subarray(12, 20), secret = p.subarray(20, 36);
    const key = await wrapKey(idBytes, secret);
    let dekRaw;
    try {
      dekRaw = new Uint8Array(await subtle.decrypt(
        { name: "AES-GCM", iv: p.subarray(36, 48),
          additionalData: enc.encode("mowen-xiaoguan:license-dek:v1") },
        key, p.subarray(48, 96).subarray(0, 48)));
    } catch (e) { throw new Error("激活码无效：授权数据校验失败"); }
    const field = dv.getUint32(8);
    const planName = PLAN_NAMES[p[1]];
    if (p[0] === 2) {
      const want = PLAN_DURATIONS[planName];
      if (field !== want) throw new Error("激活码套餐与时长不一致，已拒绝");
    } else if (planName !== "permanent" && (!field || field <= dv.getUint32(4))) {
      throw new Error("激活码到期时间无效，已拒绝");
    }
    return { id: hex(idBytes), plan: PLAN_NAMES[p[1]], policy: p[2], version: p[0],
             iat: dv.getUint32(4), exp: p[0] === 2 ? 0 : field,
             durationSec: p[0] === 2 ? field : null, dekRaw };
  }
  function evaluate(record, config, now, lastOnline, maxSeen) {
    if (!record) return { state: "none" };
    const clockRollback = maxSeen && now < maxSeen - 300;
    const effNow = Math.max(now, maxSeen || 0);
    const revoked = config && Array.isArray(config.revoked) && config.revoked.includes(record.id);
    if (revoked) return { state: "revoked", clockRollback: !!clockRollback };
    if (record.plan !== "permanent" && !record.exp)
      return { state: "reverify", offlineRemainSec: 0, clockRollback: !!clockRollback };
    if (record.exp && effNow >= record.exp)
      return { state: "expired", clockRollback: !!clockRollback };
    if (clockRollback && record.plan !== "permanent" && maxSeen - now > 3600)
      return { state: "reverify", offlineRemainSec: 0, clockRollback: true };
    const graceHours = config && config.graceHours ? config.graceHours : 72;
    let offlineRemainSec = null;
    if (record.plan !== "permanent") {
      const since = effNow - (lastOnline || record.iat || effNow);
      offlineRemainSec = graceHours * 3600 - since;
      if (offlineRemainSec <= 0)
        return { state: "reverify", offlineRemainSec: 0, clockRollback: !!clockRollback };
    }
    const soonSec = record.plan === "trial" ? 6 * 3600
      : record.plan === "week" ? 86400 : 7 * 86400;
    if (record.exp && record.exp - effNow <= soonSec)
      return { state: "expiring", offlineRemainSec, clockRollback: !!clockRollback };
    if (offlineRemainSec !== null && effNow - (lastOnline || effNow) > 3600)
      return { state: "grace", offlineRemainSec, clockRollback: !!clockRollback };
    return { state: "active", offlineRemainSec, clockRollback: !!clockRollback };
  }
  function canonical(obj) {
    if (Array.isArray(obj)) return "[" + obj.map(canonical).join(",") + "]";
    if (obj && typeof obj === "object")
      return "{" + Object.keys(obj).sort()
        .map(k => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
    return JSON.stringify(obj);
  }
  function signConfig(conf, sign) {
    const sig = sign(enc.encode("MWCFG1:" + canonical(conf)));
    return { ...conf, sig: b64u(sig) };
  }
  async function verifyConfig(signed, pub, lastSeq) {
    if (!signed || typeof signed !== "object" || !signed.sig)
      throw new Error("远程配置格式无效");
    const { sig, ...conf } = signed;
    if (conf.v !== 1 || !Number.isInteger(conf.seq) || conf.seq < 1)
      throw new Error("远程配置格式无效");
    if (!Number.isFinite(conf.graceHours) || conf.graceHours < 24 || conf.graceHours > 24 * 90)
      throw new Error("远程配置宽限时长不合理，已拒绝");
    if (!Array.isArray(conf.revoked) || conf.revoked.length > 5000 ||
        conf.revoked.some(x => typeof x !== "string" || x.length > 64))
      throw new Error("远程配置撤销名单格式无效");
    for (const k of ["announcement", "latest", "minVersion", "downloadUrl", "changelog", "plansText"])
      if (conf[k] != null && (typeof conf[k] !== "string" || conf[k].length > 4000))
        throw new Error("远程配置字段格式无效：" + k);
    if (conf.downloadUrl && !/^https:\/\//.test(conf.downloadUrl))
      throw new Error("远程配置下载地址必须为 https");
    let ok = false;
    try {
      ok = await verifySig(pub || CONFIG_PUB, unb64u(sig),
        enc.encode("MWCFG1:" + canonical(conf)));
    } catch (e) { ok = false; }
    if (!ok) throw new Error("远程配置签名无效，已拒绝");
    if (lastSeq && conf.seq <= lastSeq)
      throw new Error("远程配置为旧版本（防回滚），已忽略");
    return conf;
  }
  function cmpVersion(a, b) {
    const pa = String(a).split(".").map(Number), pb = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
    return 0;
  }
  return { issueCode, verifyCode, evaluate, signConfig, verifyConfig, cmpVersion,
           canonical, APP_VERSION, CONFIG_URL, PLANS, PLAN_DURATIONS,
           hasPubKeys: () => !!(LICENSE_PUB && CONFIG_PUB) };
})();
if (typeof module !== "undefined" && module.exports) module.exports = LICENSE;
if (typeof window !== "undefined") window.LICENSE = LICENSE;
