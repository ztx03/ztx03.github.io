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
  async function createManifest(fixedDekRaw) {
    const dekRaw = fixedDekRaw ? new Uint8Array(fixedDekRaw) : rand(32);
    const fp = await subtle.digest("SHA-256", dekRaw);
    return {
      manifest: {
        dekFingerprint: Array.from(new Uint8Array(fp).subarray(0, 8))
          .map(x => x.toString(16).padStart(2, "0")).join(""),
        format: "mowen-xiaoguan-vault", version: 3, appVersion: "4.5.0",
        auth: "signed-license-only",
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
    try { if (storage) { storage.removeItem(OVERRIDE_KEY);
      storage.removeItem(OVERRIDE_KEY + ".tmp"); } } catch (e) {}
  }
  function isUnlocked() { return !!dek; }
  async function unlock() {
    const err = new Error("旧发行密码已停用，请使用激活码解锁典籍");
    err.code = "VAULT_LEGACY_DISABLED";
    throw err;
  }
  function lock() { dek = null; }
  async function unlockWithDek(dekRaw) {
    if (!manifest) throw new Error("授权数据未就绪");
    const raw = new Uint8Array(dekRaw);
    if (raw.length !== 32) throw new Error("授权数据校验失败：密钥长度异常");
    if (manifest.dekFingerprint) {
      const fp = await subtle.digest("SHA-256", raw);
      const got = Array.from(new Uint8Array(fp).subarray(0, 8))
        .map(x => x.toString(16).padStart(2, "0")).join("");
      if (got !== manifest.dekFingerprint)
        throw new Error("授权数据校验失败：激活码与本版典籍不匹配，请联系发行方");
    }
    dek = await importDek(raw);
    return true;
  }
  async function decryptResource(id, path) {
    if (!dek) {
      const err = new Error("典籍未授权：输入激活码解锁后可阅读与检索");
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
  async function changePassword() {
    const err = new Error("旧发行密码已停用，本机改密功能已移除，请使用激活码");
    err.code = "VAULT_LEGACY_DISABLED";
    throw err;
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
