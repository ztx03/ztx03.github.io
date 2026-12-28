"use strict";
const VAULT = (() => {
  const subtle = (globalThis.crypto && globalThis.crypto.subtle) || null;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = buf => {
    const bytes = new Uint8Array(buf); let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  };
  const unb64 = s => {
    const bin = atob(s), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  };
  const rand = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
  async function deriveKek(password, salt, iterations) {
    const base = await subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    return subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function gzip(text) {
    if (typeof CompressionStream === "undefined") return enc.encode(text);
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function gunzip(bytes, compressed) {
    if (!compressed) return dec.decode(bytes);
    if (typeof DecompressionStream === "undefined")
      throw new Error("当前浏览器不支持解压典籍数据，请升级系统浏览器后重试");
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return await new Response(stream).text();
  }
  async function createManifest(password, iterations, fixedDekRaw) {
    const dekRaw = fixedDekRaw ? new Uint8Array(fixedDekRaw) : rand(32);
    const salt = rand(16), nonce = rand(12);
    const kek = await deriveKek(password, salt, iterations);
    const wrapped = await subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: enc.encode("mowen-xiaoguan:dek:v1") },
      kek, dekRaw);
    const fp = await subtle.digest("SHA-256", dekRaw);
    return {
      manifest: {
        dekFingerprint: Array.from(new Uint8Array(fp).subarray(0, 8))
          .map(x => x.toString(16).padStart(2, "0")).join(""),
        format: "mowen-xiaoguan-vault", version: 2, appVersion: "4.1.0",
        kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: b64(salt) },
        wrap: { alg: "AES-256-GCM", nonce: b64(nonce), data: b64(wrapped) },
        cipher: { alg: "AES-256-GCM", compression: "gzip" }
      },
      dekRaw
    };
  }
  async function importDek(dekRaw) {
    return subtle.importKey("raw", dekRaw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  }
  async function encryptResource(dek, id, text) {
    const nonce = rand(12);
    const plain = await gzip(text);
    const ct = await subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: enc.encode("mowen-xiaoguan:" + id) },
      dek, plain);
    const out = new Uint8Array(12 + ct.byteLength);
    out.set(nonce, 0); out.set(new Uint8Array(ct), 12);
    return out;
  }
  let dek = null, manifest = null, fetchBytes = null, storage = null;
  const OVERRIDE_KEY = "mw.xiaoguan.vaultManifest";
  function init(opts) {
    manifest = opts.manifest;
    fetchBytes = opts.fetchBytes;
    storage = opts.storage || null;
    try {
      const raw = storage && storage.getItem(OVERRIDE_KEY);
      if (raw) { const m = JSON.parse(raw);
        if (m && m.format === manifest.format && m.version === manifest.version &&
            m.dekFingerprint && m.dekFingerprint === manifest.dekFingerprint) manifest = m;
        else if (storage) storage.removeItem(OVERRIDE_KEY);
      }
    } catch (e) { /* 覆盖损坏则回退发行 manifest */ }
  }
  function isUnlocked() { return !!dek; }
  async function unlock(password) {
    if (!manifest) throw new Error("授权数据未就绪");
    const kek = await deriveKek(password, unb64(manifest.kdf.salt), manifest.kdf.iterations);
    let dekRaw;
    try {
      dekRaw = await subtle.decrypt(
        { name: "AES-GCM", iv: unb64(manifest.wrap.nonce),
          additionalData: enc.encode("mowen-xiaoguan:dek:v1") },
        kek, unb64(manifest.wrap.data));
    } catch (e) {
      const err = new Error("授权密码不正确，请核对后重试");
      err.code = "VAULT_BAD_PASSWORD";
      throw err;
    }
    dek = await importDek(new Uint8Array(dekRaw));
    return true;
  }
  function lock() { dek = null; }
  async function unlockWithDek(dekRaw) {
    if (!manifest) throw new Error("授权数据未就绪");
    dek = await importDek(new Uint8Array(dekRaw));
    return true;
  }
  async function decryptResource(id, path) {
    if (!dek) {
      const err = new Error("典籍未授权：输入统一授权密码解锁后可阅读与检索");
      err.code = "VAULT_LOCKED";
      throw err;
    }
    const bytes = await fetchBytes(path);
    const nonce = bytes.subarray(0, 12), ct = bytes.subarray(12);
    let plain;
    try {
      plain = await subtle.decrypt(
        { name: "AES-GCM", iv: nonce, additionalData: enc.encode("mowen-xiaoguan:" + id) },
        dek, ct);
    } catch (e) {
      throw new Error("典籍数据校验失败（可能已损坏），请重新安装或联系发行方");
    }
    return gunzip(new Uint8Array(plain), manifest.cipher.compression === "gzip");
  }
  async function changePassword(oldPassword, newPassword) {
    if (!storage) throw new Error("当前环境不支持本机改密");
    if (!newPassword || newPassword.length < 8) throw new Error("新密码至少 8 位");
    const kekOld = await deriveKek(oldPassword, unb64(manifest.kdf.salt), manifest.kdf.iterations);
    let dekRaw;
    try {
      dekRaw = new Uint8Array(await subtle.decrypt(
        { name: "AES-GCM", iv: unb64(manifest.wrap.nonce),
          additionalData: enc.encode("mowen-xiaoguan:dek:v1") },
        kekOld, unb64(manifest.wrap.data)));
    } catch (e) {
      const err = new Error("原授权密码不正确，未做任何更改");
      err.code = "VAULT_BAD_PASSWORD";
      throw err;
    }
    const salt = rand(16), nonce = rand(12);
    const kekNew = await deriveKek(newPassword, salt, manifest.kdf.iterations);
    const wrapped = await subtle.encrypt(
      { name: "AES-GCM", iv: nonce, additionalData: enc.encode("mowen-xiaoguan:dek:v1") },
      kekNew, dekRaw);
    const next = JSON.parse(JSON.stringify(manifest));
    next.kdf.salt = b64(salt);
    next.wrap = { alg: "AES-256-GCM", nonce: b64(nonce), data: b64(wrapped) };
    next.localPasswordChangedAt = new Date().toISOString();
    const prevRaw = storage.getItem(OVERRIDE_KEY);
    try {
      storage.setItem(OVERRIDE_KEY + ".tmp", JSON.stringify(next));
      const check = JSON.parse(storage.getItem(OVERRIDE_KEY + ".tmp"));
      const kekCheck = await deriveKek(newPassword, unb64(check.kdf.salt), check.kdf.iterations);
      await subtle.decrypt(
        { name: "AES-GCM", iv: unb64(check.wrap.nonce),
          additionalData: enc.encode("mowen-xiaoguan:dek:v1") },
        kekCheck, unb64(check.wrap.data));
      storage.setItem(OVERRIDE_KEY, JSON.stringify(next));
      storage.removeItem(OVERRIDE_KEY + ".tmp");
    } catch (e) {
      try {
        if (prevRaw == null) storage.removeItem(OVERRIDE_KEY);
        else storage.setItem(OVERRIDE_KEY, prevRaw);
        storage.removeItem(OVERRIDE_KEY + ".tmp");
      } catch (_) {}
      throw new Error("改密失败，已回滚到原密码，典籍数据未受影响");
    }
    manifest = next;
    dek = await importDek(dekRaw);
    return true;
  }
  function resetLocalPassword() {
    if (storage) storage.removeItem(OVERRIDE_KEY);
  }
  return { createManifest, importDek, encryptResource, init, isUnlocked, unlock, lock, unlockWithDek,
           decryptResource, changePassword, resetLocalPassword,
           _b64: b64, _unb64: unb64 };
})();
if (typeof module !== "undefined" && module.exports) module.exports = VAULT;
if (typeof window !== "undefined") window.VAULT = VAULT;
