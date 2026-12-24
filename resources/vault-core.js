(() => {
  "use strict";

  // === Constants ===
  const VAULT_FILE = "aeditimus.enc";
  const TMP_FILE = "aeditimus.enc.tmp";
  const BAK_FILE = "aeditimus.enc.bak";
  const ENVELOPE_VERSION = 1;
  const SCHEMA_VERSION = 2;
  const DEFAULT_KDF_ITER = 600000;
  const MIN_KDF_ITER = 100000;
  const MAX_KDF_ITER = 5000000;
  const MAX_DECOMPRESSED_BYTES = 16 * 1024 * 1024;
  const MAX_RECOVERY_CODE_CHARS = 8 * 1024 * 1024;
  const MAX_ENC_FILE_BYTES = 32 * 1024 * 1024;
  const MAX_SHARE_FILE_BYTES = 32 * 1024 * 1024;
  const MAX_RUNTIME_ERROR_CHARS = 180;
  const BLOB_REVOKE_DELAY_MS = 30000;
  const RECOVERY_PREFIX = "AED1:";
  const SHARE_PREFIX = "AEDS1:";
  const SHARE_FORMAT = "aeditimus-share";
  const SHARE_AAD = "aeditimus-share-v1";
  const HIDDEN_AAD = "aeditimus-hidden-v1";
  const KEY_VERIFIER_DOMAIN = "aeditimus-key-verifier-v1:";
  const HIDDEN_VERIFIER_DOMAIN = "aeditimus-hidden-key-verifier-v1:";
  const SAVE_DEBOUNCE_MS = 450;
  const CLOSE_FLUSH_TIMEOUT_MS = 2500;
  // Bare executable names match Neutralinojs v6.11.0 commandAllowList literally without path-separator tokenization conflicts
  const PS_EXE = "powershell.exe";
  const SECRET_TOOL_EXE = "secret-tool";
  const LINUX_SECRET_SERVICE = "local.offline.aeditimus";
  const SESSION_TARGET_PREFIX = "local.offline.aeditimus:session:";
  const SESSION_TARGET_FALLBACK = "local.offline.aeditimus:session";
  const VALID_CRED_ACTIONS = new Set(["write", "read", "delete"]);

  // Precompiled regular expressions using ECMA-262 hex escape \x24 for end anchors
  const RE_TRAILING_SLASHES = new RegExp("[\\\\/]+\x24");
  const RE_TRAILING_EQUALS = new RegExp("=+\x24");
  const RE_WATCHLIST_PAREN = new RegExp("^(.+?)\\s*\\((\\d{4})\\)\\s*\x24");
  const RE_WATCHLIST_DASH = new RegExp("^(.+?)\\s*[-\u2013\u2014]\\s*(\\d{4})\\s*\x24");
  const RE_LINUX_TARGET_TOKEN = new RegExp("^(?:[0-9a-f]{12}|default)\x24");
  const RE_RESERVED_WIN_NAME = new RegExp("^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\x24", "i");
  const RE_SLUG_INVALID = /[^a-z0-9-]+/g;
  const RE_SLUG_MULTI_DASH = /-+/g;
  const RE_SLUG_EDGE_DASH = new RegExp("^-+|-+\x24", "g");
  const RE_MULTI_WS = /\s+/g;
  const RE_SHELL_CMD_ECHO = /Shell command\s+".*"\s+is not allowed\.?/gi;
  const RE_ENCODED_CMD_PAYLOAD = /(?:-EncodedCommand|-Enc|-e)\s+["']?[A-Za-z0-9+/=]{16,}["']?/gi;
  const RE_LONG_B64_BLOB = /[A-Za-z0-9+/_-]{64,}={0,2}/g;

  // Private validation sets shielded from external shallow-freeze Set mutation tampering
  const INTERNAL_VALID_TYPES = new Set(["watchlist", "checklist", "note", "letter"]);
  const INTERNAL_VALID_HIDDEN_MODES = new Set(["separate", "main"]);
  const INTERNAL_VALID_FORMATTING = Object.freeze({
    palette: new Set(["dark", "light"]),
    font: new Set(["sans", "serif", "mono"]),
    size: new Set(["small", "default", "large", "xlarge"]),
    leading: new Set(["compact", "normal", "relaxed"]),
    width: new Set(["narrow", "standard", "wide", "full"]),
    align: new Set(["left", "justify"])
  });

  function createReadOnlySetFacade(sourceSet) {
    const snapshot = Object.freeze(Array.from(sourceSet));
    const facade = Object.create(null);
    Object.defineProperties(facade, {
      has: {
        value: function has(value) {
          return sourceSet.has(value);
        },
        writable: false,
        configurable: false,
        enumerable: true
      },
      size: {
        get: function size() {
          return snapshot.length;
        },
        configurable: false,
        enumerable: true
      },
      values: {
        value: function values() {
          return snapshot.values();
        },
        writable: false,
        configurable: false,
        enumerable: true
      },
      forEach: {
        value: function forEach(callback, thisArg) {
          for (let i = 0; i < snapshot.length; i++) {
            callback.call(thisArg, snapshot[i], snapshot[i], facade);
          }
        },
        writable: false,
        configurable: false,
        enumerable: true
      },
      [Symbol.iterator]: {
        value: function iterator() {
          return snapshot.values();
        },
        writable: false,
        configurable: false,
        enumerable: false
      }
    });
    return Object.freeze(facade);
  }

  const VALID_TYPES = createReadOnlySetFacade(INTERNAL_VALID_TYPES);
  const VALID_HIDDEN_MODES = createReadOnlySetFacade(INTERNAL_VALID_HIDDEN_MODES);

  const TYPE_LABELS = Object.freeze({
    watchlist: "Watchlist",
    checklist: "Checklist",
    note: "Note",
    letter: "Letter"
  });

  const DEFAULT_FORMATTING = Object.freeze({
    palette: "dark",
    font: "sans",
    size: "default",
    leading: "normal",
    width: "standard",
    align: "left"
  });

  const VALID_FORMATTING = Object.freeze({
    palette: createReadOnlySetFacade(INTERNAL_VALID_FORMATTING.palette),
    font: createReadOnlySetFacade(INTERNAL_VALID_FORMATTING.font),
    size: createReadOnlySetFacade(INTERNAL_VALID_FORMATTING.size),
    leading: createReadOnlySetFacade(INTERNAL_VALID_FORMATTING.leading),
    width: createReadOnlySetFacade(INTERNAL_VALID_FORMATTING.width),
    align: createReadOnlySetFacade(INTERNAL_VALID_FORMATTING.align)
  });

  function computeStructuralSeal() {
    const manifest = [
      VAULT_FILE,
      TMP_FILE,
      BAK_FILE,
      RECOVERY_PREFIX,
      SHARE_PREFIX,
      SHARE_AAD,
      HIDDEN_AAD,
      KEY_VERIFIER_DOMAIN,
      HIDDEN_VERIFIER_DOMAIN,
      String(ENVELOPE_VERSION),
      String(SCHEMA_VERSION),
      String(DEFAULT_KDF_ITER),
      String(MIN_KDF_ITER),
      String(MAX_KDF_ITER),
      String(INTERNAL_VALID_TYPES.size),
      String(INTERNAL_VALID_HIDDEN_MODES.size),
      String(INTERNAL_VALID_FORMATTING.palette.size),
      String(INTERNAL_VALID_FORMATTING.font.size),
      String(INTERNAL_VALID_FORMATTING.size.size),
      String(INTERNAL_VALID_FORMATTING.leading.size),
      String(INTERNAL_VALID_FORMATTING.width.size),
      String(INTERNAL_VALID_FORMATTING.align.size)
    ].join("|");
    let hash = 0x811c9dc5;
    for (let i = 0; i < manifest.length; i++) {
      hash ^= manifest.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  const EXPECTED_STRUCTURAL_SEAL = computeStructuralSeal();

  // === Platform Detection & Utility Helpers ===
  function getPlatformOs() {
    if (typeof NL_OS === "string" && NL_OS.trim()) {
      const normalized = NL_OS.trim();
      if (normalized === "Windows" || normalized === "Linux" || normalized === "Darwin") {
        return normalized;
      }
      return normalized;
    }
    return "Unknown";
  }

  function getSessionBackendInfo() {
    const platform = getPlatformOs();
    if (platform === "Windows") {
      return Object.freeze({
        platform: "Windows",
        supported: true,
        label: "Windows Credential Manager (CRED_PERSIST_SESSION)",
        persistenceNote:
          "Session credentials expire automatically on sign-out or reboot, or immediately when you click Lock, Clear Session Credential, or Clear Data."
      });
    }
    if (platform === "Linux") {
      return Object.freeze({
        platform: "Linux",
        supported: true,
        label: "Linux Secret Service (libsecret / secret-tool)",
        persistenceNote:
          "On Linux, session credentials stay stored in your desktop keyring (which may persist across reboots) until you click Lock, Clear Session Credential, or Clear Data."
      });
    }
    return Object.freeze({
      platform,
      supported: false,
      label: "Passphrase-only mode",
      persistenceNote:
        "Session credential storage is not supported on this platform; each launch will ask for your master passphrase."
    });
  }

  function createBlankVault() {
    return {
      schemaVersion: SCHEMA_VERSION,
      formatting: { ...DEFAULT_FORMATTING },
      entries: [],
      hidden: null
    };
  }

  function newId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function allocateUniqueId(candidate, seenSet) {
    let id = typeof candidate === "string" && candidate.trim() ? candidate : newId();
    while (seenSet.has(id)) {
      id = newId();
    }
    seenSet.add(id);
    return id;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function dateStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function sanitizeShareSlug(title) {
    const raw = String(title || "").toLowerCase();
    const cleaned = raw
      .replace(RE_SLUG_INVALID, "-")
      .replace(RE_SLUG_MULTI_DASH, "-")
      .replace(RE_SLUG_EDGE_DASH, "")
      .slice(0, 40)
      .replace(RE_SLUG_EDGE_DASH, "");
    if (!cleaned || RE_RESERVED_WIN_NAME.test(cleaned)) {
      return "";
    }
    return cleaned;
  }

  function buildShareFilename(entries) {
    const stamp = dateStamp();
    if (Array.isArray(entries) && entries.length === 1) {
      const slug = sanitizeShareSlug(entries[0] && entries[0].title);
      if (slug) {
        return "aeditimus-share-" + slug + "-" + stamp + ".aedit";
      }
    }
    return "aeditimus-share-" + stamp + ".aedit";
  }

  // Uses ECMA-262 hex escape \x26 so HTML entity replacements stay intact across clipboard/viewer layers
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "\x26amp;")
      .replace(/</g, "\x26lt;")
      .replace(/>/g, "\x26gt;")
      .replace(/"/g, "\x26quot;")
      .replace(/'/g, "\x26#39;");
  }

  function sanitizeSingleLine(str) {
    return String(str ?? "").replace(/\r?\n+/g, " ").trim();
  }

  function sanitizeMarkdownCell(str) {
    return sanitizeSingleLine(str).replace(/\|/g, "\\|");
  }

  // Strips C0 (0x00-0x1F) and DEL/C1 (0x7F-0x9F) control runs without control-character regex literals
  function stripControlChars(str) {
    let out = "";
    let inControlRun = false;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      const isControl = code <= 0x1f || (code >= 0x7f && code <= 0x9f);
      if (isControl) {
        if (!inControlRun) {
          out += " ";
          inControlRun = true;
        }
      } else {
        out += str[i];
        inControlRun = false;
      }
    }
    return out;
  }

  function formatRuntimeError(err) {
    if (!err) {
      return "unknown error";
    }

    const rawCode = typeof err === "object" && err.code ? String(err.code).trim() : "";
    let rawMsg = "";
    if (typeof err === "string") {
      rawMsg = err;
    } else if (typeof err === "object" && typeof err.message === "string") {
      rawMsg = err.message;
    } else if (typeof err === "object" && !rawCode) {
      try {
        rawMsg = JSON.stringify(err);
      } catch {
        rawMsg = String(err);
      }
    } else if (!rawCode) {
      rawMsg = String(err);
    }

    if (rawCode === "NE_OS_CMDNALW" || /\bNE_OS_CMDNALW\b/i.test(rawMsg)) {
      return "NE_OS_CMDNALW: Session command blocked by sandbox commandAllowList.";
    }

    let combined = rawCode && rawMsg
      ? rawCode + ": " + rawMsg
      : (rawCode || rawMsg || "unknown error");

    combined = stripControlChars(combined)
      .replace(RE_SHELL_CMD_ECHO, "Command blocked by sandbox allowlist.")
      .replace(RE_ENCODED_CMD_PAYLOAD, "-EncodedCommand [redacted]")
      .replace(RE_LONG_B64_BLOB, "[redacted]")
      .replace(RE_MULTI_WS, " ")
      .trim();

    if (!combined) {
      return "unknown error";
    }
    if (combined.length > MAX_RUNTIME_ERROR_CHARS) {
      return combined.slice(0, MAX_RUNTIME_ERROR_CHARS - 3).trimEnd() + "...";
    }
    return combined;
  }

  function joinPath(base, name) {
    const clean = String(base || "").replace(RE_TRAILING_SLASHES, "");
    if (!clean) {
      return name;
    }
    const sep = clean.includes("\\") ? "\\" : "/";
    return clean + sep + name;
  }

  function getAppDir() {
    return typeof NL_PATH === "string" && NL_PATH ? NL_PATH : ".";
  }

  function getHomeDir() {
    return typeof NL_OSHOMEPATH === "string" && NL_OSHOMEPATH ? NL_OSHOMEPATH : getAppDir();
  }

  function vaultPaths() {
    const base = getAppDir();
    return {
      enc: joinPath(base, VAULT_FILE),
      tmp: joinPath(base, TMP_FILE),
      bak: joinPath(base, BAK_FILE)
    };
  }

  function bytesToBase64(bytes) {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToBytes(b64) {
    const binary = atob(String(b64).trim());
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }

  function bytesToBase64Url(bytes) {
    return bytesToBase64(bytes)
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(RE_TRAILING_EQUALS, "");
  }

  function base64UrlToBytes(str) {
    let b64 = String(str).replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4 !== 0) {
      b64 += "=";
    }
    return base64ToBytes(b64);
  }

  function zeroizeBytes(buf) {
    if (buf && typeof buf.fill === "function") {
      buf.fill(0);
    }
  }

  function constantTimeEqualBytes(a, b) {
    if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) {
      return false;
    }
    if (a.length !== b.length || a.length === 0) {
      return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff === 0;
  }

  function constantTimeEqualBase64(aB64, bB64) {
    if (typeof aB64 !== "string" || typeof bB64 !== "string") {
      return false;
    }
    let aBytes = null;
    let bBytes = null;
    try {
      aBytes = base64ToBytes(aB64);
      bBytes = base64ToBytes(bB64);
      return constantTimeEqualBytes(aBytes, bBytes);
    } catch {
      return false;
    } finally {
      zeroizeBytes(aBytes);
      zeroizeBytes(bBytes);
    }
  }

  function encodePowerShellUtf16Base64(script) {
    const bytes = new Uint8Array(script.length * 2);
    for (let i = 0; i < script.length; i++) {
      const code = script.charCodeAt(i);
      bytes[i * 2] = code & 0xff;
      bytes[i * 2 + 1] = code >>> 8;
    }
    return bytesToBase64(bytes);
  }

  function assertSubtleCrypto() {
    if (typeof crypto === "undefined" || !crypto.subtle || typeof crypto.getRandomValues !== "function") {
      throw new Error("Web Crypto API (crypto.subtle) is unavailable in this runtime context.");
    }
  }

  function hasTransientUserActivation() {
    if (typeof navigator !== "undefined" && navigator.userActivation) {
      return Boolean(navigator.userActivation.isActive);
    }
    return true;
  }

  // === Cryptography, Envelope Validation, Hidden Vault, Recovery & .aedit Share ===
  function isValidEnvelope(obj) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      return false;
    }
    if (obj.v !== ENVELOPE_VERSION) {
      return false;
    }
    if (obj.alg !== "AES-256-GCM" || obj.kdf !== "PBKDF2-HMAC-SHA256") {
      return false;
    }
    if (!Number.isInteger(obj.iter) || obj.iter < MIN_KDF_ITER || obj.iter > MAX_KDF_ITER) {
      return false;
    }
    if (typeof obj.salt !== "string" || typeof obj.iv !== "string" || typeof obj.ct !== "string") {
      return false;
    }
    try {
      const salt = base64ToBytes(obj.salt);
      const iv = base64ToBytes(obj.iv);
      const ct = base64ToBytes(obj.ct);
      return salt.length >= 16 && iv.length === 12 && ct.length >= 16;
    } catch {
      return false;
    }
  }

  function parseEnvelopeJson(text) {
    if (typeof text !== "string" || text.length > MAX_ENC_FILE_BYTES) {
      return null;
    }
    try {
      const parsed = JSON.parse(text);
      return isValidEnvelope(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  async function computeKeyVerifierB64(rawKeyBytes, domain = KEY_VERIFIER_DOMAIN) {
    assertSubtleCrypto();
    const resolvedDomain = domain === HIDDEN_VERIFIER_DOMAIN ? HIDDEN_VERIFIER_DOMAIN : KEY_VERIFIER_DOMAIN;
    const prefix = new TextEncoder().encode(resolvedDomain);
    const combined = new Uint8Array(prefix.length + rawKeyBytes.length);
    combined.set(prefix, 0);
    combined.set(rawKeyBytes, prefix.length);
    try {
      const digest = await crypto.subtle.digest("SHA-256", combined);
      return bytesToBase64(new Uint8Array(digest));
    } finally {
      zeroizeBytes(combined);
    }
  }

  async function deriveKeyMaterial(passphrase, saltBytes, iter, options = {}) {
    assertSubtleCrypto();
    if (!Number.isInteger(iter) || iter < MIN_KDF_ITER || iter > MAX_KDF_ITER) {
      throw new Error("Invalid PBKDF2 iteration count.");
    }
    const isHidden = Boolean(
      (options && options.isHidden) ||
      (options && options.verifierDomain === HIDDEN_VERIFIER_DOMAIN)
    );
    const verifierDomain = isHidden ? HIDDEN_VERIFIER_DOMAIN : KEY_VERIFIER_DOMAIN;
    const enc = new TextEncoder();
    const passBytes = enc.encode(String(passphrase));
    let rawBytes = null;
    try {
      const baseKey = await crypto.subtle.importKey(
        "raw",
        passBytes,
        "PBKDF2",
        false,
        ["deriveBits"]
      );
      const bits = await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          hash: "SHA-256",
          salt: saltBytes,
          iterations: iter
        },
        baseKey,
        256
      );
      rawBytes = new Uint8Array(bits);
      const cryptoKey = await crypto.subtle.importKey(
        "raw",
        rawBytes,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );
      const keyVerifierB64 = await computeKeyVerifierB64(rawBytes, verifierDomain);
      // Hidden Vault keys never export raw session secrets for OS credential storage
      const allowSessionExport = !isHidden && Boolean(options && options.includeSessionSecret);
      const sessionKeyB64 = allowSessionExport ? bytesToBase64(rawBytes) : null;
      return {
        cryptoKey,
        keyVerifierB64,
        saltB64: bytesToBase64(saltBytes),
        iter,
        sessionKeyB64
      };
    } finally {
      zeroizeBytes(passBytes);
      zeroizeBytes(rawBytes);
    }
  }

  async function importRawAesKeyWithVerifier(rawKeyB64) {
    assertSubtleCrypto();
    let rawBytes = null;
    try {
      rawBytes = base64ToBytes(rawKeyB64);
      if (rawBytes.length !== 32) {
        throw new Error("Invalid symmetric key length.");
      }
      const cryptoKey = await crypto.subtle.importKey(
        "raw",
        rawBytes,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );
      const keyVerifierB64 = await computeKeyVerifierB64(rawBytes, KEY_VERIFIER_DOMAIN);
      return { cryptoKey, keyVerifierB64 };
    } finally {
      zeroizeBytes(rawBytes);
    }
  }

  async function encryptVaultEnvelope(vaultObj, cryptoKey, saltB64, iter) {
    assertSubtleCrypto();
    // Mandatory fresh 96-bit (12-byte) IV on every encryption write
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode(JSON.stringify(vaultObj));
    try {
      const ctBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, plaintext);
      return {
        v: ENVELOPE_VERSION,
        alg: "AES-256-GCM",
        kdf: "PBKDF2-HMAC-SHA256",
        iter,
        salt: saltB64,
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(ctBuf))
      };
    } finally {
      zeroizeBytes(plaintext);
    }
  }

  async function decryptEnvelopeWithKey(envelope, cryptoKey) {
    assertSubtleCrypto();
    if (!isValidEnvelope(envelope)) {
      throw new Error("Vault envelope metadata is invalid.");
    }
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const ptBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, ct);
    const ptBytes = new Uint8Array(ptBuf);
    try {
      const text = new TextDecoder().decode(ptBytes);
      const parsed = JSON.parse(text);
      return validateAndNormalizeVault(parsed);
    } finally {
      zeroizeBytes(ptBytes);
    }
  }

  async function encryptHiddenEnvelope(entries, cryptoKey, saltB64, iter) {
    assertSubtleCrypto();
    if (!Array.isArray(entries)) {
      throw new Error("Hidden Vault entries must be an array.");
    }
    if (!cryptoKey || typeof saltB64 !== "string" || !Number.isInteger(iter)) {
      throw new Error("Invalid Hidden Vault encryption key parameters.");
    }
    const seenIds = new Set();
    const normalizedEntries = entries.map((e) => validateAndNormalizeEntry(e, seenIds));
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      entries: normalizedEntries
    };
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const additionalData = new TextEncoder().encode(HIDDEN_AAD);
    const plaintext = new TextEncoder().encode(JSON.stringify(payload));
    try {
      const ctBuf = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData },
        cryptoKey,
        plaintext
      );
      return {
        v: ENVELOPE_VERSION,
        alg: "AES-256-GCM",
        kdf: "PBKDF2-HMAC-SHA256",
        iter,
        salt: saltB64,
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(ctBuf))
      };
    } finally {
      zeroizeBytes(plaintext);
    }
  }

  async function decryptHiddenEnvelope(envelope, cryptoKey) {
    assertSubtleCrypto();
    if (!isValidEnvelope(envelope)) {
      throw new Error("Hidden Vault envelope metadata is invalid.");
    }
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const additionalData = new TextEncoder().encode(HIDDEN_AAD);
    const ptBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData },
      cryptoKey,
      ct
    );
    const ptBytes = new Uint8Array(ptBuf);
    try {
      const text = new TextDecoder().decode(ptBytes);
      const parsed = JSON.parse(text);
      return validateAndNormalizeHiddenPayload(parsed);
    } finally {
      zeroizeBytes(ptBytes);
    }
  }

  async function compressBytes(bytes) {
    if (typeof CompressionStream !== "function") {
      throw new Error("CompressionStream is unavailable in this runtime.");
    }
    const cs = new CompressionStream("deflate-raw");
    const writer = cs.writable.getWriter();
    const writePromise = writer.write(bytes).then(() => writer.close());
    const readPromise = new Response(cs.readable).arrayBuffer();
    const [, out] = await Promise.all([writePromise, readPromise]);
    return new Uint8Array(out);
  }

  async function decompressBytes(bytes, maxBytes = MAX_DECOMPRESSED_BYTES) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("DecompressionStream is unavailable in this runtime.");
    }
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;

    const writePromise = writer.write(bytes)
      .then(() => writer.close())
      .catch(() => {
        // Reader cancellation aborts downstream write cleanly
      });

    try {
      while (true) {
        const step = await reader.read();
        if (step.done) {
          break;
        }
        const chunk = step.value;
        total += chunk.byteLength;
        if (total > maxBytes) {
          await reader.cancel("Decompressed payload exceeded maximum size limit.");
          throw new Error("Compressed payload exceeds maximum allowed decompressed size.");
        }
        chunks.push(chunk);
      }
    } finally {
      reader.releaseLock();
      await writePromise;
    }

    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  }

  async function buildRecoveryCode(vaultObj, cryptoKey, saltB64, iter) {
    const envelope = await encryptVaultEnvelope(vaultObj, cryptoKey, saltB64, iter);
    const jsonBytes = new TextEncoder().encode(JSON.stringify(envelope));
    const compressed = await compressBytes(jsonBytes);
    return RECOVERY_PREFIX + bytesToBase64Url(compressed);
  }

  async function decodeRecoveryCode(codeText) {
    const cleaned = String(codeText || "").replace(/\s+/g, "");
    if (cleaned.length > MAX_RECOVERY_CODE_CHARS) {
      throw new Error("Recovery code exceeds maximum allowed length.");
    }
    if (!cleaned.startsWith(RECOVERY_PREFIX)) {
      throw new Error("Recovery code must start with AED1:");
    }
    const payload = cleaned.slice(RECOVERY_PREFIX.length);
    if (!payload) {
      throw new Error("Recovery code is empty.");
    }
    const compressed = base64UrlToBytes(payload);
    const jsonBytes = await decompressBytes(compressed, MAX_DECOMPRESSED_BYTES);
    const env = parseEnvelopeJson(new TextDecoder().decode(jsonBytes));
    if (!env) {
      throw new Error("Recovery code metadata is invalid or corrupted.");
    }
    return env;
  }

  async function buildSharePayload(entryList, sharePassphrase) {
    assertSubtleCrypto();
    if (!Array.isArray(entryList) || entryList.length === 0) {
      throw new Error("Select at least one active entry to share.");
    }
    const pass = String(sharePassphrase || "");
    if (pass.length < 8) {
      throw new Error("Share passphrase must be at least 8 characters.");
    }

    const seenIds = new Set();
    const normalizedEntries = entryList.map((e) =>
      validateAndNormalizeEntry(e, seenIds, { forceActive: true })
    );
    const shareObj = {
      format: SHARE_FORMAT,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: nowIso(),
      entries: normalizedEntries
    };

    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const mat = await deriveKeyMaterial(pass, salt, DEFAULT_KDF_ITER);
    const additionalData = new TextEncoder().encode(SHARE_AAD);
    const plaintext = new TextEncoder().encode(JSON.stringify(shareObj));
    try {
      const ctBuf = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData },
        mat.cryptoKey,
        plaintext
      );
      const envelope = {
        v: ENVELOPE_VERSION,
        alg: "AES-256-GCM",
        kdf: "PBKDF2-HMAC-SHA256",
        iter: mat.iter,
        salt: mat.saltB64,
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(ctBuf))
      };
      const jsonBytes = new TextEncoder().encode(JSON.stringify(envelope));
      const compressed = await compressBytes(jsonBytes);
      return SHARE_PREFIX + bytesToBase64Url(compressed);
    } finally {
      zeroizeBytes(plaintext);
    }
  }

  async function parseShareEnvelope(shareText) {
    const raw = String(shareText || "");
    if (raw.length > MAX_SHARE_FILE_BYTES) {
      throw new Error("Share file exceeds maximum allowed size (32 MB).");
    }
    const cleaned = raw.replace(/\s+/g, "");
    if (!cleaned.startsWith(SHARE_PREFIX)) {
      throw new Error("Invalid .aedit share file (missing AEDS1: header).");
    }
    const payload = cleaned.slice(SHARE_PREFIX.length);
    if (!payload) {
      throw new Error("Share file payload is empty.");
    }
    const compressed = base64UrlToBytes(payload);
    const jsonBytes = await decompressBytes(compressed, MAX_DECOMPRESSED_BYTES);
    const env = parseEnvelopeJson(new TextDecoder().decode(jsonBytes));
    if (!env) {
      throw new Error("Share file envelope metadata is invalid or corrupted.");
    }
    return env;
  }

  async function decodeSharePayload(shareText, sharePassphrase, existingIds = null) {
    assertSubtleCrypto();
    const pass = String(sharePassphrase || "");
    if (!pass) {
      throw new Error("Share passphrase is required.");
    }
    const envelope = await parseShareEnvelope(shareText);
    const mat = await deriveKeyMaterial(pass, base64ToBytes(envelope.salt), envelope.iter);
    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const additionalData = new TextEncoder().encode(SHARE_AAD);
    const ptBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData },
      mat.cryptoKey,
      ct
    );
    const ptBytes = new Uint8Array(ptBuf);
    try {
      const text = new TextDecoder().decode(ptBytes);
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Share payload is not a valid object.");
      }
      if (parsed.format !== SHARE_FORMAT) {
        throw new Error("Unrecognized share payload format.");
      }
      if (parsed.schemaVersion !== SCHEMA_VERSION) {
        throw new Error("Unsupported share schema version.");
      }
      if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) {
        throw new Error("Share payload contains no valid entries.");
      }
      const seenEntryIds = new Set(existingIds || []);
      const entries = parsed.entries.map((e) =>
        validateAndNormalizeEntry(e, seenEntryIds, { forceFreshIds: true, forceActive: true })
      );
      return {
        format: SHARE_FORMAT,
        schemaVersion: SCHEMA_VERSION,
        exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : nowIso(),
        entries
      };
    } finally {
      zeroizeBytes(ptBytes);
    }
  }

  // === Strict Decrypted Schema Validation (v1 -> v2 Lossless Auto-Migration) ===
  function validateAndNormalizeEntry(e, seenEntryIds, options = {}) {
    if (!e || typeof e !== "object" || Array.isArray(e) || !INTERNAL_VALID_TYPES.has(e.type)) {
      throw new Error("Vault contains an invalid entry type.");
    }
    const forceFreshIds = Boolean(options && options.forceFreshIds);
    const forceActive = Boolean(options && options.forceActive);
    const idSet = seenEntryIds instanceof Set ? seenEntryIds : new Set();

    const deletedAt = forceActive
      ? null
      : (typeof e.deletedAt === "string" && e.deletedAt.trim() ? e.deletedAt : null);

    const base = {
      id: allocateUniqueId(forceFreshIds ? null : e.id, idSet),
      type: e.type,
      title: typeof e.title === "string" ? e.title : "",
      pinned: deletedAt !== null ? false : Boolean(e.pinned),
      deletedAt,
      createdAt: typeof e.createdAt === "string" ? e.createdAt : nowIso(),
      updatedAt: typeof e.updatedAt === "string" ? e.updatedAt : nowIso()
    };

    if (e.type === "watchlist") {
      if (!Array.isArray(e.items)) {
        throw new Error("Invalid watchlist items.");
      }
      const seenItemIds = new Set();
      base.items = e.items.map((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error("Invalid watchlist row.");
        }
        return {
          id: allocateUniqueId(forceFreshIds ? null : item.id, seenItemIds),
          title: typeof item.title === "string" ? item.title : "",
          year: typeof item.year === "string" ? item.year : "",
          watched: Boolean(item.watched)
        };
      });
    } else if (e.type === "checklist") {
      if (!Array.isArray(e.items)) {
        throw new Error("Invalid checklist items.");
      }
      const seenItemIds = new Set();
      base.items = e.items.map((item) => {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error("Invalid checklist row.");
        }
        return {
          id: allocateUniqueId(forceFreshIds ? null : item.id, seenItemIds),
          text: typeof item.text === "string" ? item.text : "",
          done: Boolean(item.done)
        };
      });
    } else if (e.type === "note") {
      base.body = typeof e.body === "string" ? e.body : "";
    } else if (e.type === "letter") {
      base.date = typeof e.date === "string" ? e.date : "";
      base.recipient = typeof e.recipient === "string" ? e.recipient : "";
      base.subject = typeof e.subject === "string" ? e.subject : "";
      base.body = typeof e.body === "string" ? e.body : "";
      base.signoff = typeof e.signoff === "string" ? e.signoff : "";
    }

    return base;
  }

  function validateAndNormalizeHiddenPayload(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("Hidden Vault payload is not an object.");
    }
    if (raw.schemaVersion !== 1 && raw.schemaVersion !== SCHEMA_VERSION) {
      throw new Error("Unsupported Hidden Vault schema version.");
    }
    if (!Array.isArray(raw.entries)) {
      throw new Error("Hidden Vault entries list is missing or invalid.");
    }
    const seenIds = new Set();
    const entries = raw.entries.map((e) => validateAndNormalizeEntry(e, seenIds));
    return {
      schemaVersion: SCHEMA_VERSION,
      entries
    };
  }

  function validateAndNormalizeVault(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("Vault payload is not an object.");
    }
    // Lossless auto-migration from v1.0 (schemaVersion: 1) to v2.0 (schemaVersion: 2)
    if (raw.schemaVersion !== 1 && raw.schemaVersion !== SCHEMA_VERSION) {
      throw new Error("Unsupported vault schema version.");
    }
    if (!Array.isArray(raw.entries)) {
      throw new Error("Vault entries list is missing or invalid.");
    }

    const fmtIn = raw.formatting && typeof raw.formatting === "object" && !Array.isArray(raw.formatting)
      ? raw.formatting
      : {};
    const formatting = {
      palette: INTERNAL_VALID_FORMATTING.palette.has(fmtIn.palette) ? fmtIn.palette : DEFAULT_FORMATTING.palette,
      font: INTERNAL_VALID_FORMATTING.font.has(fmtIn.font) ? fmtIn.font : DEFAULT_FORMATTING.font,
      size: INTERNAL_VALID_FORMATTING.size.has(fmtIn.size) ? fmtIn.size : DEFAULT_FORMATTING.size,
      leading: INTERNAL_VALID_FORMATTING.leading.has(fmtIn.leading) ? fmtIn.leading : DEFAULT_FORMATTING.leading,
      width: INTERNAL_VALID_FORMATTING.width.has(fmtIn.width) ? fmtIn.width : DEFAULT_FORMATTING.width,
      align: INTERNAL_VALID_FORMATTING.align.has(fmtIn.align) ? fmtIn.align : DEFAULT_FORMATTING.align
    };

    const seenEntryIds = new Set();
    const entries = raw.entries.map((e) => validateAndNormalizeEntry(e, seenEntryIds));

    // Fail-closed Hidden Vault metadata validation
    let hidden = null;
    if (raw.hidden !== undefined && raw.hidden !== null) {
      if (typeof raw.hidden !== "object" || Array.isArray(raw.hidden)) {
        throw new Error("Vault hidden section metadata is malformed.");
      }
      if (!INTERNAL_VALID_HIDDEN_MODES.has(raw.hidden.mode)) {
        throw new Error("Vault hidden section lock mode is invalid.");
      }
      if (!isValidEnvelope(raw.hidden.envelope)) {
        throw new Error("Vault hidden section encrypted envelope is invalid.");
      }
      hidden = {
        mode: raw.hidden.mode,
        envelope: {
          v: ENVELOPE_VERSION,
          alg: "AES-256-GCM",
          kdf: "PBKDF2-HMAC-SHA256",
          iter: raw.hidden.envelope.iter,
          salt: raw.hidden.envelope.salt,
          iv: raw.hidden.envelope.iv,
          ct: raw.hidden.envelope.ct
        }
      };
    }

    return {
      schemaVersion: SCHEMA_VERSION,
      formatting,
      entries,
      hidden
    };
  }

  function filterActiveEntries(entryList) {
    return (Array.isArray(entryList) ? entryList : []).filter((e) => e && !e.deletedAt);
  }

  function sortEntries(list) {
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) {
        return a.pinned ? -1 : 1;
      }
      return String(b.updatedAt).localeCompare(String(a.updatedAt));
    });
  }

  function sortBinnedEntries(list) {
    return [...list].sort((a, b) => {
      return String(b.deletedAt || b.updatedAt).localeCompare(String(a.deletedAt || a.updatedAt));
    });
  }

  function entryMatchesSearch(entry, query) {
    if (!query) {
      return true;
    }
    const q = query.toLowerCase();
    if (entry.title.toLowerCase().includes(q)) {
      return true;
    }
    if (entry.type === "note") {
      return entry.body.toLowerCase().includes(q);
    }
    if (entry.type === "letter") {
      return [entry.date, entry.recipient, entry.subject, entry.body, entry.signoff]
        .some((v) => String(v || "").toLowerCase().includes(q));
    }
    if (entry.type === "checklist") {
      return entry.items.some((i) => i.text.toLowerCase().includes(q));
    }
    if (entry.type === "watchlist") {
      return entry.items.some((i) => i.title.toLowerCase().includes(q) || i.year.toLowerCase().includes(q));
    }
    return false;
  }

  function parseWatchlistLine(rawLine) {
    const line = String(rawLine || "").trim();
    if (!line) {
      return null;
    }

    // Pattern 1: Title (YYYY)
    const paren = line.match(RE_WATCHLIST_PAREN);
    if (paren) {
      return { title: paren[1].trim(), year: paren[2] };
    }

    // Pattern 2: Title - YYYY (supports hyphen, en-dash, em-dash)
    const dash = line.match(RE_WATCHLIST_DASH);
    if (dash) {
      return { title: dash[1].trim(), year: dash[2] };
    }

    // Pattern 3: Bare Title
    return { title: line, year: "" };
  }

  function summarizeEntryMeta(entry) {
    const label = TYPE_LABELS[entry.type];
    if (entry.type === "watchlist") {
      const pending = entry.items.filter((i) => !i.watched).length;
      return label + " \u00b7 " + pending + " pending / " + entry.items.length;
    }
    if (entry.type === "checklist") {
      const open = entry.items.filter((i) => !i.done).length;
      return label + " \u00b7 " + open + " left";
    }
    if (entry.type === "letter") {
      return entry.date ? label + " \u00b7 " + entry.date : label;
    }
    const words = entry.body.trim() ? entry.body.trim().split(/\s+/).length : 0;
    return label + " \u00b7 " + words + "w";
  }

  // === Multi-OS Session Credential Backends (Windows Reflection.Emit + Linux secret-tool) ===
  // In-memory Reflection.Emit P/Invoke via TypeBuilder.DefineMethod + DllImportAttribute (SetLastError = true)
  // eliminates Add-Type / csc.exe startup latency and %TEMP% assembly writes; uses \x24 escapes for PowerShell variables
  const PS_CRED_SCRIPT = [
    "\x24ErrorActionPreference='Stop'",
    "if([IntPtr]::Size -ne 8){[Console]::Error.Write('Unsupported pointer size');exit 5}",
    "\x24raw=(@(\x24input) -join '').Trim()",
    "if(-not \x24raw){\x24raw=[Console]::In.ReadToEnd().Trim()}",
    "if(-not \x24raw){[Console]::Error.Write('Empty stdIn');exit 3}",
    "\x24r=\x24raw|ConvertFrom-Json",
    "try{",
    "\x24M=[System.Runtime.InteropServices.Marshal]",
    "\x24an=[System.Reflection.AssemblyName]::new('ACred')",
    "\x24ab=[System.Reflection.Emit.AssemblyBuilder]::DefineDynamicAssembly(\x24an,[System.Reflection.Emit.AssemblyBuilderAccess]::Run)",
    "\x24tb=\x24ab.DefineDynamicModule('M').DefineType('W','Public,Abstract,Sealed')",
    "\x24dt=[System.Runtime.InteropServices.DllImportAttribute]",
    "\x24dc=\x24dt.GetConstructor([type[]]@([string]))",
    "\x24df=[System.Reflection.FieldInfo[]]@(\x24dt.GetField('EntryPoint'),\x24dt.GetField('CharSet'),\x24dt.GetField('SetLastError'),\x24dt.GetField('PreserveSig'),\x24dt.GetField('CallingConvention'))",
    "\x24ma=[System.Reflection.MethodAttributes]'Public,Static,PinvokeImpl'",
    "\x24cc=[System.Reflection.CallingConventions]::Standard",
    "\x24cs=[System.Runtime.InteropServices.CharSet]::Unicode",
    "\x24cv=[System.Runtime.InteropServices.CallingConvention]::Winapi",
    "\x24ps=[System.Reflection.MethodImplAttributes]::PreserveSig",
    "function Dm(\x24n,\x24ep,\x24rt,\x24pt){",
    "\x24m=\x24tb.DefineMethod(\x24n,\x24ma,\x24cc,\x24rt,\x24pt)",
    "\x24m.SetImplementationFlags(\x24ps)",
    "\x24ca=[System.Reflection.Emit.CustomAttributeBuilder]::new(\x24dc,[object[]]@('advapi32.dll'),\x24df,[object[]]@(\x24ep,\x24cs,\x24true,\x24true,\x24cv))",
    "\x24m.SetCustomAttribute(\x24ca)",
    "}",
    "Dm 'CW' 'CredWriteW' ([bool]) ([type[]]@([IntPtr],[uint32]))",
    "Dm 'CR' 'CredReadW' ([bool]) ([type[]]@([string],[uint32],[uint32],[IntPtr]))",
    "Dm 'CD' 'CredDeleteW' ([bool]) ([type[]]@([string],[uint32],[uint32]))",
    "Dm 'CF' 'CredFree' ([void]) ([type[]]@([IntPtr]))",
    "\x24W=\x24tb.CreateType()",
    "}catch{[Console]::Error.Write('Reflection.Emit unavailable');exit 5}",
    "if(\x24r.a -eq 'write'){",
    "\x24b=[Text.Encoding]::UTF8.GetBytes([string]\x24r.s)",
    "\x24z=New-Object byte[] 80",
    "\x24cp=[IntPtr]::Zero;\x24bp=[IntPtr]::Zero;\x24np=[IntPtr]::Zero;\x24up=[IntPtr]::Zero",
    "try{",
    "\x24cp=\x24M::AllocHGlobal(80);\x24M::Copy(\x24z,0,\x24cp,80)",
    "\x24bp=\x24M::AllocHGlobal([Math]::Max(1,\x24b.Length))",
    "if(\x24b.Length -gt 0){\x24M::Copy(\x24b,0,\x24bp,\x24b.Length)}",
    "\x24np=\x24M::StringToCoTaskMemUni([string]\x24r.t)",
    "\x24up=\x24M::StringToCoTaskMemUni('Aeditimus')",
    "\x24M::WriteInt32(\x24cp,4,1)",
    "\x24M::WriteIntPtr(\x24cp,8,\x24np)",
    "\x24M::WriteInt32(\x24cp,32,\x24b.Length)",
    "\x24M::WriteIntPtr(\x24cp,40,\x24bp)",
    "\x24M::WriteInt32(\x24cp,48,1)",
    "\x24M::WriteIntPtr(\x24cp,72,\x24up)",
    "if(\x24W::CW(\x24cp,[uint32]0)){[Console]::Out.Write('OK')}else{\x24e=\x24M::GetLastWin32Error();[Console]::Error.Write(\"CredWriteW \x24e\");exit 2}",
    "}finally{",
    "[Array]::Clear(\x24b,0,\x24b.Length)",
    "if(\x24bp -ne [IntPtr]::Zero){if(\x24b.Length -gt 0){\x24M::Copy(\x24b,0,\x24bp,\x24b.Length)}\x24M::FreeHGlobal(\x24bp)}",
    "if(\x24cp -ne [IntPtr]::Zero){\x24M::Copy(\x24z,0,\x24cp,80);\x24M::FreeHGlobal(\x24cp)}",
    "if(\x24np -ne [IntPtr]::Zero){\x24M::FreeCoTaskMem(\x24np)}",
    "if(\x24up -ne [IntPtr]::Zero){\x24M::FreeCoTaskMem(\x24up)}",
    "}}",
    "elseif(\x24r.a -eq 'read'){",
    "\x24pp=[IntPtr]::Zero;\x24p=[IntPtr]::Zero;\x24b=\x24null",
    "try{",
    "\x24pp=\x24M::AllocHGlobal(8);\x24M::WriteIntPtr(\x24pp,[IntPtr]::Zero)",
    "if(\x24W::CR([string]\x24r.t,[uint32]1,[uint32]0,\x24pp)){",
    "\x24p=\x24M::ReadIntPtr(\x24pp)",
    "if(\x24p -ne [IntPtr]::Zero){",
    "\x24sz=\x24M::ReadInt32(\x24p,32);\x24bp=\x24M::ReadIntPtr(\x24p,40)",
    "if(\x24bp -ne [IntPtr]::Zero -and \x24sz -gt 0){\x24b=New-Object byte[] \x24sz;\x24M::Copy(\x24bp,\x24b,0,\x24sz);[Console]::Out.Write([Text.Encoding]::UTF8.GetString(\x24b))}",
    "}}else{\x24e=\x24M::GetLastWin32Error();if(\x24e -ne 1168){[Console]::Error.Write(\"CredReadW \x24e\");exit 2}}",
    "}finally{",
    "if(\x24null -ne \x24b){[Array]::Clear(\x24b,0,\x24b.Length)}",
    "if(\x24p -ne [IntPtr]::Zero){\x24W::CF(\x24p)}",
    "if(\x24pp -ne [IntPtr]::Zero){\x24M::FreeHGlobal(\x24pp)}",
    "}}",
    "elseif(\x24r.a -eq 'delete'){",
    "if(\x24W::CD([string]\x24r.t,[uint32]1,[uint32]0)){[Console]::Out.Write('OK')}",
    "else{\x24e=\x24M::GetLastWin32Error();if(\x24e -eq 1168){[Console]::Out.Write('OK')}else{[Console]::Error.Write(\"CredDeleteW \x24e\");exit 2}}",
    "}else{[Console]::Error.Write('Bad action');exit 4}"
  ].join("\n");

  const PS_CRED_ENCODED = encodePowerShellUtf16Base64(PS_CRED_SCRIPT);

  async function computeSessionTarget() {
    assertSubtleCrypto();
    const encoder = new TextEncoder();
    const digest = await crypto.subtle.digest("SHA-256", encoder.encode(getAppDir().toLowerCase()));
    const hex = Array.from(new Uint8Array(digest).slice(0, 6), (b) => b.toString(16).padStart(2, "0")).join("");
    return SESSION_TARGET_PREFIX + hex;
  }

  function extractLinuxTargetToken(sessionTarget) {
    if (typeof sessionTarget !== "string") {
      throw new Error("Invalid Linux session credential target.");
    }
    const trimmed = sessionTarget.trim();
    let token = "";
    if (trimmed === SESSION_TARGET_FALLBACK) {
      token = "default";
    } else if (trimmed.startsWith(SESSION_TARGET_PREFIX)) {
      token = trimmed.slice(SESSION_TARGET_PREFIX.length);
    } else {
      throw new Error("Invalid Linux session credential target prefix.");
    }
    if (!RE_LINUX_TARGET_TOKEN.test(token)) {
      throw new Error("Invalid Linux session credential target token.");
    }
    return token;
  }

  async function runWindowsSessionCred(sessionTarget, action, secret = "") {
    if (!VALID_CRED_ACTIONS.has(action)) {
      throw new Error("Unsupported session credential action.");
    }
    if (typeof sessionTarget !== "string" || !sessionTarget.trim()) {
      throw new Error("Invalid session credential target.");
    }
    const cmd = PS_EXE +
      " -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand " +
      PS_CRED_ENCODED;
    const stdInPayload = JSON.stringify({
      a: action,
      t: sessionTarget,
      s: action === "write" ? String(secret) : ""
    }) + "\n";
    const res = await Neutralino.os.execCommand(cmd, { stdIn: stdInPayload });
    if (res.exitCode !== 0) {
      const rawDetail = (res.stdErr || res.stdOut || "").trim();
      const detail = rawDetail ? formatRuntimeError(rawDetail) : "";
      throw new Error(detail ? "Exit " + res.exitCode + ": " + detail : "Exit " + res.exitCode);
    }
    return (res.stdOut || "").trim();
  }

  function parseSessionCredJson(text) {
    if (!text) {
      return null;
    }
    const parsed = JSON.parse(text);
    if (
      parsed &&
      parsed.v === 1 &&
      typeof parsed.key === "string" &&
      typeof parsed.salt === "string" &&
      Number.isInteger(parsed.iter)
    ) {
      return parsed;
    }
    return null;
  }

  async function writeSessionCredential(sessionTarget, saltB64, iter, rawKeyB64) {
    const platform = getPlatformOs();
    const payload = JSON.stringify({ v: 1, salt: saltB64, iter, key: rawKeyB64 });

    if (platform === "Windows") {
      try {
        const out = await runWindowsSessionCred(sessionTarget, "write", payload);
        if (out !== "OK") {
          throw new Error("Credential write did not return OK.");
        }
        return { ok: true, available: true, error: "" };
      } catch (err) {
        return { ok: false, available: false, error: formatRuntimeError(err) };
      }
    }

    if (platform === "Linux") {
      try {
        const token = extractLinuxTargetToken(sessionTarget);
        const cmd = SECRET_TOOL_EXE +
          ' store --label="Aeditimus Session" service ' +
          LINUX_SECRET_SERVICE +
          " target " +
          token;
        // Pass raw JSON payload with zero trailing newline so secret-tool stores the exact secret
        const res = await Neutralino.os.execCommand(cmd, { stdIn: payload });
        const errText = (res.stdErr || "").trim();
        if (res.exitCode !== 0 || errText) {
          throw new Error(errText || ("Exit " + res.exitCode));
        }
        return { ok: true, available: true, error: "" };
      } catch (err) {
        return { ok: false, available: false, error: formatRuntimeError(err) };
      }
    }

    return {
      ok: false,
      available: false,
      error: "Session credential storage is unavailable on this platform."
    };
  }

  async function readSessionCredential(sessionTarget) {
    const platform = getPlatformOs();

    if (platform === "Windows") {
      try {
        const out = await runWindowsSessionCred(sessionTarget, "read");
        return { ok: true, available: true, cred: parseSessionCredJson(out), error: "" };
      } catch (err) {
        return { ok: false, available: false, cred: null, error: formatRuntimeError(err) };
      }
    }

    if (platform === "Linux") {
      try {
        const token = extractLinuxTargetToken(sessionTarget);
        const cmd = SECRET_TOOL_EXE +
          " lookup service " +
          LINUX_SECRET_SERVICE +
          " target " +
          token;
        const res = await Neutralino.os.execCommand(cmd);
        const out = (res.stdOut || "").trim();
        const errText = (res.stdErr || "").trim();
        // Cleanly distinguish not-found (exitCode 1 with empty stdOut and stdErr) from backend failures
        if (res.exitCode === 1 && !out && !errText) {
          return { ok: true, available: true, cred: null, error: "" };
        }
        if (res.exitCode !== 0 || errText) {
          throw new Error(errText || ("Exit " + res.exitCode));
        }
        return { ok: true, available: true, cred: parseSessionCredJson(out), error: "" };
      } catch (err) {
        return { ok: false, available: false, cred: null, error: formatRuntimeError(err) };
      }
    }

    return {
      ok: false,
      available: false,
      cred: null,
      error: "Session credential storage is unavailable on this platform."
    };
  }

  async function deleteSessionCredential(sessionTarget) {
    const platform = getPlatformOs();

    if (platform === "Windows") {
      try {
        const out = await runWindowsSessionCred(sessionTarget, "delete");
        if (out !== "OK") {
          throw new Error("Credential delete did not return OK.");
        }
        return { ok: true, error: "" };
      } catch (err) {
        return { ok: false, error: formatRuntimeError(err) };
      }
    }

    if (platform === "Linux") {
      try {
        const token = extractLinuxTargetToken(sessionTarget);
        const cmd = SECRET_TOOL_EXE +
          " clear service " +
          LINUX_SECRET_SERVICE +
          " target " +
          token;
        const res = await Neutralino.os.execCommand(cmd);
        const errText = (res.stdErr || "").trim();
        if (res.exitCode !== 0 || errText) {
          throw new Error(errText || ("Exit " + res.exitCode));
        }
        return { ok: true, error: "" };
      } catch (err) {
        return { ok: false, error: formatRuntimeError(err) };
      }
    }

    return {
      ok: false,
      error: "Session credential storage is unavailable on this platform."
    };
  }

  // === Crash-Safe Atomic Persistence, Verified Wipe & Serialized Queue ===
  async function readFileOptional(path) {
    try {
      return await Neutralino.filesystem.readFile(path);
    } catch {
      return null;
    }
  }

  async function inspectVaultFiles() {
    const paths = vaultPaths();
    const rawEnc = await readFileOptional(paths.enc);
    const rawBak = await readFileOptional(paths.bak);
    const rawTmp = await readFileOptional(paths.tmp);
    const primaryEnvelope = rawEnc !== null ? parseEnvelopeJson(rawEnc) : null;
    const primaryRawError = rawEnc !== null && !primaryEnvelope;
    const bakEnvelope = rawBak !== null ? parseEnvelopeJson(rawBak) : null;
    const vaultFileExists = rawEnc !== null;
    const bakFileExists = rawBak !== null;
    const tmpFileExists = rawTmp !== null;
    return {
      primaryEnvelope,
      primaryRawError,
      bakEnvelope,
      vaultFileExists,
      bakFileExists,
      tmpFileExists,
      anyLocalFileExists: vaultFileExists || bakFileExists || tmpFileExists
    };
  }

  async function clearVaultFiles() {
    const paths = vaultPaths();
    const targets = [
      { name: VAULT_FILE, path: paths.enc },
      { name: BAK_FILE, path: paths.bak },
      { name: TMP_FILE, path: paths.tmp }
    ];
    const removeErrors = [];
    const hardErrors = [];

    for (const target of targets) {
      try {
        await Neutralino.filesystem.remove(target.path);
      } catch (err) {
        const formatted = formatRuntimeError(err);
        removeErrors.push(target.name + " (" + formatted + ")");
        if (!err || err.code !== "NE_FS_REMVERR") {
          hardErrors.push(target.name + " (" + formatted + ")");
        }
      }
    }

    // Actively verify post-deletion absence because NE_FS_REMVERR conflates missing and locked files
    const disk = await inspectVaultFiles();
    const remainingFiles = [];
    if (disk.vaultFileExists) {
      remainingFiles.push(VAULT_FILE);
    }
    if (disk.bakFileExists) {
      remainingFiles.push(BAK_FILE);
    }
    if (disk.tmpFileExists) {
      remainingFiles.push(TMP_FILE);
    }

    if (remainingFiles.length > 0) {
      const detail = removeErrors.length > 0 ? " " + removeErrors[0] : "";
      return {
        ok: false,
        disk,
        remainingFiles,
        error: formatRuntimeError(
          "Could not delete local vault file(s): " + remainingFiles.join(", ") + "." + detail
        )
      };
    }

    if (hardErrors.length > 0) {
      return {
        ok: false,
        disk,
        remainingFiles: [],
        error: formatRuntimeError("Vault deletion failed: " + hardErrors[0])
      };
    }

    return {
      ok: true,
      disk,
      remainingFiles: [],
      error: ""
    };
  }

  function createPersistenceQueue() {
    let tail = Promise.resolve();

    function enqueue(taskFn) {
      const run = tail.then(() => taskFn());
      tail = run.catch(() => {
        // Keep queue chain alive after caller-handled error
      });
      return run;
    }

    function whenIdle() {
      return tail;
    }

    async function writeVaultAtomic(params) {
      const {
        vault,
        cryptoKey,
        saltB64,
        iter,
        vaultFileExists,
        snapshotPrimaryToBak,
        allowCopyFallback,
        previousPrimaryEnvelope
      } = params;

      if (!cryptoKey || typeof saltB64 !== "string" || !Number.isInteger(iter)) {
        throw new Error("Invalid persistence key parameters.");
      }

      const shouldSnapshotBak = typeof snapshotPrimaryToBak === "boolean"
        ? snapshotPrimaryToBak
        : Boolean(vaultFileExists);
      const canCopyFallback = typeof allowCopyFallback === "boolean"
        ? allowCopyFallback
        : Boolean(vaultFileExists);

      const envelope = await encryptVaultEnvelope(vault, cryptoKey, saltB64, iter);
      const serialized = JSON.stringify(envelope, null, 2);
      const paths = vaultPaths();
      let nextBakEnvelope = null;

      // Step 1: Snapshot healthy primary aeditimus.enc to aeditimus.enc.bak only when explicitly allowed
      if (shouldSnapshotBak) {
        await Neutralino.filesystem.copy(paths.enc, paths.bak, { overwrite: true });
        nextBakEnvelope = previousPrimaryEnvelope || null;
      }

      // Step 2: Write full new ciphertext to aeditimus.enc.tmp
      await Neutralino.filesystem.writeFile(paths.tmp, serialized);

      // Step 3: Swap aeditimus.enc.tmp into aeditimus.enc
      try {
        await Neutralino.filesystem.move(paths.tmp, paths.enc);
      } catch (moveErr) {
        // Fallback when platform rename rejects an existing destination file
        if (canCopyFallback) {
          await Neutralino.filesystem.copy(paths.tmp, paths.enc, { overwrite: true });
          // Best-effort non-fatal cleanup so harmless staging errors never surface false Save Errors
          try {
            await Neutralino.filesystem.remove(paths.tmp);
          } catch {
            // Non-fatal: primary aeditimus.enc is already committed safely
          }
        } else {
          throw moveErr;
        }
      }

      return { envelope, bakEnvelope: nextBakEnvelope };
    }

    return Object.freeze({
      enqueue,
      whenIdle,
      writeVaultAtomic
    });
  }

  // === Scoped File Export / Import with Cross-Drive WebView Fallback (.enc & .aedit) ===
  function triggerBlobDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), BLOB_REVOKE_DELAY_MS);
  }

  async function saveExportFile(title, defaultFilename, extensions, mimeType, content) {
    try {
      const defaultPath = joinPath(getHomeDir(), defaultFilename);
      const chosen = await Neutralino.os.showSaveDialog(title, {
        defaultPath,
        filters: [{ name: title, extensions }]
      });
      if (!chosen) {
        return { ok: false, cancelled: true, mode: "none", message: "" };
      }

      try {
        await Neutralino.filesystem.writeFile(chosen, content);
        return { ok: true, cancelled: false, mode: "native", message: "Saved " + defaultFilename + "." };
      } catch (writeErr) {
        if (writeErr && writeErr.code === "NE_FS_SCOPERR") {
          triggerBlobDownload(defaultFilename, content, mimeType);
          return {
            ok: true,
            cancelled: false,
            mode: "blob",
            message: "Target path is outside sandbox scope; downloaded via browser fallback."
          };
        }
        throw writeErr;
      }
    } catch {
      triggerBlobDownload(defaultFilename, content, mimeType);
      return { ok: true, cancelled: false, mode: "blob", message: "Downloaded " + defaultFilename + "." };
    }
  }

  function pickFileViaInput(fileInputEl, options = {}) {
    const accept = typeof options.accept === "string" && options.accept
      ? options.accept
      : ".enc,application/json";
    const maxBytes = Number.isInteger(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : MAX_ENC_FILE_BYTES;
    const label = typeof options.label === "string" && options.label
      ? options.label
      : "file";
    const maxMb = Math.round(maxBytes / (1024 * 1024));

    return new Promise((resolve) => {
      if (!fileInputEl) {
        resolve({ status: "error", file: null, error: "File picker element is unavailable." });
        return;
      }
      fileInputEl.accept = accept;
      fileInputEl.value = "";
      let settled = false;
      let focusTimer = null;

      function cleanup() {
        fileInputEl.removeEventListener("change", onChange);
        fileInputEl.removeEventListener("cancel", onCancel);
        window.removeEventListener("focus", onWindowFocus);
        if (focusTimer !== null) {
          clearTimeout(focusTimer);
          focusTimer = null;
        }
      }

      function finish(result) {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(result);
      }

      function onCancel() {
        finish({ status: "cancelled", file: null, error: "" });
      }

      function onWindowFocus() {
        // Fallback for WebView builds that return focus without firing cancel
        focusTimer = setTimeout(() => {
          if (!settled && (!fileInputEl.files || fileInputEl.files.length === 0)) {
            finish({ status: "cancelled", file: null, error: "" });
          }
        }, 350);
      }

      function onChange() {
        const file = fileInputEl.files && fileInputEl.files[0];
        if (!file) {
          finish({ status: "cancelled", file: null, error: "" });
          return;
        }
        if (file.size > maxBytes) {
          finish({
            status: "error",
            file: null,
            error: "Selected " + label + " exceeds maximum allowed size (" + maxMb + " MB)."
          });
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const content = String(reader.result || "");
          if (content.length > maxBytes) {
            finish({
              status: "error",
              file: null,
              error: "Selected " + label + " exceeds maximum allowed size (" + maxMb + " MB)."
            });
            return;
          }
          finish({ status: "ok", file: { name: file.name, content }, error: "" });
        };
        reader.onerror = () => finish({
          status: "error",
          file: null,
          error: "Failed to read selected " + label + "."
        });
        reader.readAsText(file);
      }

      fileInputEl.addEventListener("change", onChange);
      fileInputEl.addEventListener("cancel", onCancel);
      window.addEventListener("focus", onWindowFocus);

      try {
        if (typeof fileInputEl.showPicker === "function") {
          fileInputEl.showPicker();
        } else {
          if (!hasTransientUserActivation()) {
            finish({ status: "needs-gesture", file: null, error: "" });
            return;
          }
          fileInputEl.click();
        }
      } catch (err) {
        if (err && err.name === "NotAllowedError") {
          finish({ status: "needs-gesture", file: null, error: "" });
          return;
        }
        if (!hasTransientUserActivation()) {
          finish({ status: "needs-gesture", file: null, error: "" });
          return;
        }
        fileInputEl.click();
      }
    });
  }

  async function openScopedFileContent(options, fileInputEl, onFallbackNotice) {
    const title = options && options.title ? options.title : "Select File";
    const filterName = options && options.filterName ? options.filterName : "Files";
    const extensions = options && Array.isArray(options.extensions) ? options.extensions : ["enc"];
    const accept = options && options.accept ? options.accept : ".enc,application/json";
    const maxBytes = options && Number.isInteger(options.maxBytes) && options.maxBytes > 0
      ? options.maxBytes
      : MAX_ENC_FILE_BYTES;
    const label = options && options.label ? options.label : "file";
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    const pickerOpts = { accept, maxBytes, label };

    try {
      const entries = await Neutralino.os.showOpenDialog(title, {
        defaultPath: getHomeDir(),
        filters: [{ name: filterName, extensions }]
      });
      if (!entries || entries.length === 0) {
        return { status: "cancelled", file: null, error: "" };
      }
      const chosen = entries[0];
      try {
        const content = await Neutralino.filesystem.readFile(chosen);
        if (typeof content !== "string" || content.length > maxBytes) {
          return {
            status: "error",
            file: null,
            error: "Selected " + label + " exceeds maximum allowed size (" + maxMb + " MB)."
          };
        }
        return { status: "ok", file: { name: chosen, content }, error: "" };
      } catch (readErr) {
        if (readErr && readErr.code === "NE_FS_SCOPERR") {
          if (!hasTransientUserActivation()) {
            return { status: "needs-picker", file: null, error: "" };
          }
          if (typeof onFallbackNotice === "function") {
            onFallbackNotice("Path is outside sandbox scope; re-select the " + label + " via file picker.");
          }
          const picked = await pickFileViaInput(fileInputEl, pickerOpts);
          if (picked.status === "needs-gesture") {
            return { status: "needs-picker", file: null, error: "" };
          }
          return picked;
        }
        return { status: "error", file: null, error: formatRuntimeError(readErr) };
      }
    } catch {
      if (!hasTransientUserActivation()) {
        return { status: "needs-picker", file: null, error: "" };
      }
      const picked = await pickFileViaInput(fileInputEl, pickerOpts);
      if (picked.status === "needs-gesture") {
        return { status: "needs-picker", file: null, error: "" };
      }
      return picked;
    }
  }

  function pickEncFileViaInput(fileInputEl) {
    return pickFileViaInput(fileInputEl, {
      accept: ".enc,application/json",
      maxBytes: MAX_ENC_FILE_BYTES,
      label: ".enc file"
    });
  }

  function openEncFileContent(fileInputEl, onFallbackNotice) {
    return openScopedFileContent(
      {
        title: "Select Encrypted Backup (.enc)",
        filterName: "Aeditimus Vault",
        extensions: ["enc", "json"],
        accept: ".enc,application/json",
        maxBytes: MAX_ENC_FILE_BYTES,
        label: ".enc file"
      },
      fileInputEl,
      onFallbackNotice
    );
  }

  function pickShareFileViaInput(fileInputEl) {
    return pickFileViaInput(fileInputEl, {
      accept: ".aedit,text/plain",
      maxBytes: MAX_SHARE_FILE_BYTES,
      label: ".aedit share file"
    });
  }

  function openShareFileContent(fileInputEl, onFallbackNotice) {
    return openScopedFileContent(
      {
        title: "Select Encrypted Share (.aedit)",
        filterName: "Aeditimus Share",
        extensions: ["aedit"],
        accept: ".aedit,text/plain",
        maxBytes: MAX_SHARE_FILE_BYTES,
        label: ".aedit share file"
      },
      fileInputEl,
      onFallbackNotice
    );
  }

  // === Read-Only Mobile Exporters (Zero-JS Offline HTML, Markdown, Plain Text) ===
  function buildStaticOfflineHtml(entryList) {
    const entries = sortEntries(filterActiveEntries(entryList));
    const stamp = dateStamp();
    const sections = entries.map((entry) => {
      const title = escapeHtml(entry.title.trim() || "Untitled " + TYPE_LABELS[entry.type]);
      const badge = escapeHtml(TYPE_LABELS[entry.type]);
      if (entry.type === "watchlist") {
        const rows = entry.items
          .map((i) => {
            const cls = i.watched ? ' class="done"' : "";
            const statusText = i.watched ? "Watched" : "Pending";
            return "<tr" + cls + "><td>" + escapeHtml(i.title) + "</td><td class=\"num\">" +
              escapeHtml(i.year || "\u2014") + "</td><td>" + statusText + "</td></tr>";
          })
          .join("");
        return "<section class=\"card\"><div class=\"badge\">" + badge + "</div><h2>" + title +
          "</h2><table><thead><tr><th>Title</th><th>Year</th><th>Status</th></tr></thead><tbody>" +
          rows + "</tbody></table></section>";
      }
      if (entry.type === "checklist") {
        const items = entry.items
          .map((i) => {
            const cls = i.done ? "done" : "";
            const mark = i.done ? "[x] " : "[ ] ";
            return "<li class=\"" + cls + "\">" + mark + escapeHtml(i.text) + "</li>";
          })
          .join("");
        return "<section class=\"card\"><div class=\"badge\">" + badge + "</div><h2>" + title +
          "</h2><ul>" + items + "</ul></section>";
      }
      if (entry.type === "letter") {
        const parts = [
          entry.date ? "<p class=\"meta\">" + escapeHtml(entry.date) + "</p>" : "",
          entry.recipient ? "<p class=\"meta\">" + escapeHtml(entry.recipient) + "</p>" : "",
          entry.subject ? "<p class=\"subject\">Subject: " + escapeHtml(entry.subject) + "</p>" : "",
          "<div class=\"prose\">" + escapeHtml(entry.body) + "</div>",
          entry.signoff ? "<div class=\"signoff\">" + escapeHtml(entry.signoff) + "</div>" : ""
        ].join("");
        return "<section class=\"card\"><div class=\"badge\">" + badge + "</div><h2>" + title +
          "</h2>" + parts + "</section>";
      }
      return "<section class=\"card\"><div class=\"badge\">" + badge + "</div><h2>" + title +
        "</h2><div class=\"prose\">" + escapeHtml(entry.body) + "</div></section>";
    });

    return [
      "<!DOCTYPE html>",
      '<html lang="en">',
      "<head>",
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '<meta name="color-scheme" content="dark light">',
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
      "<title>Aeditimus Read-Only Copy (" + stamp + ")</title>",
      "<style>",
      '  :root { color-scheme: dark; background: #000000; color: #ffffff; --surface: #0a0c10; --border: #252b36; --badge-bg: #09111f; --badge-border: #27436e; --done-bg: #07170f; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Ubuntu", "Cantarell", sans-serif; }',
      "  @media (prefers-color-scheme: light) {",
      "    :root { color-scheme: light; background: #ffffff; color: #000000; --surface: #f7f8fa; --border: #d5dce6; --badge-bg: #eef4ff; --badge-border: #bfd4fa; --done-bg: #ecfaf2; }",
      "  }",
      "  body { max-width: 820px; margin: 0 auto; padding: 24px 16px; line-height: 1.6; background: inherit; color: inherit; }",
      "  header { border-bottom: 1px solid var(--border); padding-bottom: 12px; margin-bottom: 24px; }",
      "  h1 { margin: 0; font-size: 22px; }",
      "  .sub { color: inherit; font-size: 13px; margin: 4px 0 0; }",
      "  .card { border: 1px solid var(--border); border-radius: 6px; padding: 16px; margin-bottom: 18px; background: inherit; }",
      "  .badge { display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; padding: 2px 7px; border-radius: 3px; border: 1px solid var(--badge-border); background: var(--badge-bg); color: inherit; margin-bottom: 6px; }",
      "  h2 { margin: 4px 0 12px; font-size: 18px; }",
      "  .prose, .signoff, .meta { white-space: pre-wrap; overflow-wrap: anywhere; }",
      "  .subject { font-weight: 700; }",
      "  .signoff { margin-top: 16px; }",
      "  table { width: 100%; border-collapse: collapse; }",
      "  th, td { border: 1px solid var(--border); padding: 7px 10px; text-align: left; overflow-wrap: anywhere; }",
      "  th { background: var(--surface); font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; }",
      "  .num { font-variant-numeric: tabular-nums; }",
      "  .done { text-decoration: line-through; background: var(--done-bg); color: inherit; }",
      "  ul { padding-left: 20px; }",
      "  @media print {",
      "    :root, body { color-scheme: light !important; background: #ffffff !important; color: #000000 !important; }",
      "    .card, th, td, header, .badge, .done { background: #ffffff !important; border-color: #000000 !important; color: #000000 !important; }",
      "    .sub { color: #000000 !important; }",
      "  }",
      "</style>",
      "</head>",
      "<body>",
      "<header>",
      "  <h1>Aeditimus Vault</h1>",
      '  <p class="sub">Unencrypted offline read-only snapshot \u00b7 ' + stamp + "</p>",
      "</header>",
      sections.join("\n") || "<p>Vault is empty.</p>",
      "</body>",
      "</html>"
    ].join("\n");
  }

  function buildMarkdownExport(entryList) {
    const entries = sortEntries(filterActiveEntries(entryList));
    const lines = ["# Aeditimus Vault (" + dateStamp() + ")", ""];
    for (const entry of entries) {
      const title = sanitizeSingleLine(entry.title) || "Untitled " + TYPE_LABELS[entry.type];
      lines.push("## [" + TYPE_LABELS[entry.type] + "] " + title);
      lines.push("");
      if (entry.type === "watchlist") {
        lines.push("| Title | Year | Status |");
        lines.push("| --- | --- | --- |");
        for (const item of entry.items) {
          const t = sanitizeMarkdownCell(item.title);
          const yr = sanitizeMarkdownCell(item.year || "\u2014");
          const st = item.watched ? "Watched" : "Pending";
          lines.push("| " + t + " | " + yr + " | " + st + " |");
        }
      } else if (entry.type === "checklist") {
        for (const item of entry.items) {
          lines.push("- [" + (item.done ? "x" : " ") + "] " + sanitizeSingleLine(item.text));
        }
      } else if (entry.type === "letter") {
        if (entry.date) {
          lines.push("**Date:** " + sanitizeSingleLine(entry.date));
        }
        if (entry.recipient) {
          lines.push("**Recipient:** " + sanitizeSingleLine(entry.recipient));
        }
        if (entry.subject) {
          lines.push("**Subject:** " + sanitizeSingleLine(entry.subject));
        }
        lines.push("");
        lines.push(entry.body);
        if (entry.signoff) {
          lines.push("");
          lines.push(entry.signoff);
        }
      } else {
        lines.push(entry.body);
      }
      lines.push("", "---", "");
    }
    return lines.join("\n");
  }

  function buildPlainTextExport(entryList) {
    const entries = sortEntries(filterActiveEntries(entryList));
    const lines = ["AEDITIMUS VAULT (" + dateStamp() + ")", "=".repeat(40), ""];
    for (const entry of entries) {
      const title = entry.title.trim() || "Untitled " + TYPE_LABELS[entry.type];
      lines.push("[" + TYPE_LABELS[entry.type].toUpperCase() + "] " + title);
      lines.push("-".repeat(40));
      if (entry.type === "watchlist") {
        for (const item of entry.items) {
          const yr = item.year ? " (" + item.year + ")" : "";
          const st = item.watched ? "Watched" : "Pending";
          lines.push("- [" + st + "] " + item.title + yr);
        }
      } else if (entry.type === "checklist") {
        for (const item of entry.items) {
          lines.push("- [" + (item.done ? "x" : " ") + "] " + item.text);
        }
      } else if (entry.type === "letter") {
        if (entry.date) {
          lines.push("Date: " + entry.date);
        }
        if (entry.recipient) {
          lines.push("To: " + entry.recipient);
        }
        if (entry.subject) {
          lines.push("Subject: " + entry.subject);
        }
        lines.push("", entry.body);
        if (entry.signoff) {
          lines.push("", entry.signoff);
        }
      } else {
        lines.push(entry.body);
      }
      lines.push("", "");
    }
    return lines.join("\n");
  }

  // === Runtime Integrity Seal Verification ===
  function verifyIntegrity() {
    if (
      !Object.isFrozen(AeditimusCore) ||
      !Object.isFrozen(TYPE_LABELS) ||
      !Object.isFrozen(DEFAULT_FORMATTING) ||
      !Object.isFrozen(VALID_TYPES) ||
      !Object.isFrozen(VALID_HIDDEN_MODES) ||
      !Object.isFrozen(VALID_FORMATTING)
    ) {
      return false;
    }
    if (
      typeof VALID_TYPES.add !== "undefined" ||
      typeof VALID_TYPES.delete !== "undefined" ||
      typeof VALID_TYPES.clear !== "undefined" ||
      VALID_TYPES.size !== INTERNAL_VALID_TYPES.size
    ) {
      return false;
    }
    if (
      typeof VALID_HIDDEN_MODES.add !== "undefined" ||
      typeof VALID_HIDDEN_MODES.delete !== "undefined" ||
      typeof VALID_HIDDEN_MODES.clear !== "undefined" ||
      VALID_HIDDEN_MODES.size !== INTERNAL_VALID_HIDDEN_MODES.size
    ) {
      return false;
    }
    const fmtKeys = Object.keys(INTERNAL_VALID_FORMATTING);
    for (let i = 0; i < fmtKeys.length; i++) {
      const key = fmtKeys[i];
      const facade = VALID_FORMATTING[key];
      if (
        !facade ||
        !Object.isFrozen(facade) ||
        typeof facade.add !== "undefined" ||
        typeof facade.delete !== "undefined" ||
        typeof facade.clear !== "undefined" ||
        facade.size !== INTERNAL_VALID_FORMATTING[key].size
      ) {
        return false;
      }
    }
    const desc = Object.getOwnPropertyDescriptor(window, "AeditimusCore");
    if (!desc || desc.value !== AeditimusCore || desc.writable !== false || desc.configurable !== false) {
      return false;
    }
    if (computeStructuralSeal() !== EXPECTED_STRUCTURAL_SEAL) {
      return false;
    }
    if (
      VAULT_FILE !== "aeditimus.enc" ||
      RECOVERY_PREFIX !== "AED1:" ||
      SHARE_PREFIX !== "AEDS1:" ||
      SHARE_AAD !== "aeditimus-share-v1" ||
      HIDDEN_AAD !== "aeditimus-hidden-v1" ||
      KEY_VERIFIER_DOMAIN !== "aeditimus-key-verifier-v1:" ||
      HIDDEN_VERIFIER_DOMAIN !== "aeditimus-hidden-key-verifier-v1:" ||
      SCHEMA_VERSION !== 2 ||
      DEFAULT_KDF_ITER < MIN_KDF_ITER ||
      DEFAULT_KDF_ITER > MAX_KDF_ITER
    ) {
      return false;
    }
    if (
      typeof AeditimusCore.deriveKeyMaterial !== "function" ||
      typeof AeditimusCore.encryptVaultEnvelope !== "function" ||
      typeof AeditimusCore.decryptEnvelopeWithKey !== "function" ||
      typeof AeditimusCore.encryptHiddenEnvelope !== "function" ||
      typeof AeditimusCore.decryptHiddenEnvelope !== "function" ||
      typeof AeditimusCore.buildSharePayload !== "function" ||
      typeof AeditimusCore.decodeSharePayload !== "function" ||
      typeof AeditimusCore.validateAndNormalizeVault !== "function" ||
      typeof AeditimusCore.createPersistenceQueue !== "function" ||
      typeof AeditimusCore.clearVaultFiles !== "function"
    ) {
      return false;
    }
    return true;
  }

  // === Immutable Module Export ===
  const AeditimusCore = Object.freeze({
    VAULT_FILE,
    TMP_FILE,
    BAK_FILE,
    ENVELOPE_VERSION,
    SCHEMA_VERSION,
    DEFAULT_KDF_ITER,
    MIN_KDF_ITER,
    MAX_KDF_ITER,
    MAX_DECOMPRESSED_BYTES,
    MAX_RECOVERY_CODE_CHARS,
    MAX_ENC_FILE_BYTES,
    MAX_SHARE_FILE_BYTES,
    MAX_RUNTIME_ERROR_CHARS,
    RECOVERY_PREFIX,
    SHARE_PREFIX,
    SHARE_FORMAT,
    SHARE_AAD,
    HIDDEN_AAD,
    KEY_VERIFIER_DOMAIN,
    HIDDEN_VERIFIER_DOMAIN,
    SAVE_DEBOUNCE_MS,
    CLOSE_FLUSH_TIMEOUT_MS,
    VALID_TYPES,
    VALID_HIDDEN_MODES,
    TYPE_LABELS,
    DEFAULT_FORMATTING,
    VALID_FORMATTING,
    verifyIntegrity,
    getPlatformOs,
    getSessionBackendInfo,
    createBlankVault,
    newId,
    nowIso,
    dateStamp,
    sanitizeShareSlug,
    buildShareFilename,
    escapeHtml,
    formatRuntimeError,
    joinPath,
    getAppDir,
    getHomeDir,
    vaultPaths,
    bytesToBase64,
    base64ToBytes,
    bytesToBase64Url,
    base64UrlToBytes,
    zeroizeBytes,
    constantTimeEqualBytes,
    constantTimeEqualBase64,
    assertSubtleCrypto,
    isValidEnvelope,
    parseEnvelopeJson,
    deriveKeyMaterial,
    importRawAesKeyWithVerifier,
    encryptVaultEnvelope,
    decryptEnvelopeWithKey,
    encryptHiddenEnvelope,
    decryptHiddenEnvelope,
    buildRecoveryCode,
    decodeRecoveryCode,
    buildSharePayload,
    parseShareEnvelope,
    decodeSharePayload,
    validateAndNormalizeEntry,
    validateAndNormalizeHiddenPayload,
    validateAndNormalizeVault,
    filterActiveEntries,
    sortEntries,
    sortBinnedEntries,
    entryMatchesSearch,
    parseWatchlistLine,
    summarizeEntryMeta,
    computeSessionTarget,
    writeSessionCredential,
    readSessionCredential,
    deleteSessionCredential,
    inspectVaultFiles,
    clearVaultFiles,
    createPersistenceQueue,
    saveExportFile,
    pickFileViaInput,
    openScopedFileContent,
    pickEncFileViaInput,
    openEncFileContent,
    pickShareFileViaInput,
    openShareFileContent,
    buildStaticOfflineHtml,
    buildMarkdownExport,
    buildPlainTextExport
  });

  Object.defineProperty(window, "AeditimusCore", {
    value: AeditimusCore,
    writable: false,
    configurable: false,
    enumerable: true
  });
})();