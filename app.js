(() => {
  "use strict";

  const Core = window.AeditimusCore;
  const Views = window.AeditimusViews;

  function assertCoreIntegrity() {
    if (
      !Core ||
      window.AeditimusCore !== Core ||
      !Object.isFrozen(Core) ||
      typeof Core.verifyIntegrity !== "function" ||
      !Core.verifyIntegrity()
    ) {
      throw new Error("AeditimusCore failed integrity verification or did not load before app.js.");
    }
  }

  function assertViewsIntegrity() {
    if (
      !Views ||
      window.AeditimusViews !== Views ||
      !Object.isFrozen(Views) ||
      typeof Views.verifyIntegrity !== "function" ||
      !Views.verifyIntegrity()
    ) {
      throw new Error("AeditimusViews failed integrity verification or did not load before app.js.");
    }
  }

  function assertRuntimeIntegrity() {
    assertCoreIntegrity();
    assertViewsIntegrity();
  }

  assertRuntimeIntegrity();

  // === Runtime State ===
  // viewMode values: "active", "bin", or "hidden"
  // gateMode values: "create" or "unlock"
  const state = {
    booted: false,
    closing: false,
    locking: false,
    clearing: false,
    importingEnc: false,
    importingShare: false,
    hiddenBusy: false,
    unlocked: false,
    gateMode: "unlock",
    viewMode: "active",
    settingsTab: "formatting",
    primaryEnvelope: null,
    primaryRawError: false,
    bakEnvelope: null,
    vaultFileExists: false,
    bakFileExists: false,
    tmpFileExists: false,
    sessionAvailable: true,
    sessionSaved: false,
    sessionLastError: "",
    sessionTarget: "local.offline.aeditimus:session",
    cryptoKey: null,
    keyVerifierB64: null,
    saltB64: null,
    iter: Core.DEFAULT_KDF_ITER,
    vault: Core.createBlankVault(),
    hiddenUnlocked: false,
    hiddenCryptoKey: null,
    hiddenKeyVerifierB64: null,
    hiddenSaltB64: null,
    hiddenIter: Core.DEFAULT_KDF_ITER,
    hiddenEntries: [],
    hiddenDirty: false,
    hiddenBinView: false,
    hiddenAuthMode: null,
    pendingMoveToHiddenEntryId: null,
    activeEntryId: null,
    sidebarFilter: "all",
    searchQuery: "",
    wlFilter: "all",
    dirty: false,
    saveTimer: null,
    restoreContext: null,
    shareContext: null,
    confirmResolver: null
  };

  const persistence = Core.createPersistenceQueue();
  const dom = Views.createDomCache();

  // === Disk, Pool & Memory Helpers ===
  function syncDiskState(disk) {
    state.primaryEnvelope = disk ? disk.primaryEnvelope : null;
    state.primaryRawError = Boolean(disk && disk.primaryRawError);
    state.bakEnvelope = disk ? disk.bakEnvelope : null;
    state.vaultFileExists = Boolean(disk && disk.vaultFileExists);
    state.bakFileExists = Boolean(disk && disk.bakFileExists);
    state.tmpFileExists = Boolean(disk && disk.tmpFileExists);
  }

  function hasLocalVaultFiles() {
    return Boolean(
      state.vaultFileExists ||
      state.bakFileExists ||
      state.tmpFileExists ||
      state.primaryEnvelope ||
      state.bakEnvelope
    );
  }

  function setCurrentPool(nextEntries) {
    if (Views.isHiddenActiveMode(state)) {
      state.hiddenEntries = nextEntries;
      state.hiddenDirty = true;
    } else {
      state.vault.entries = nextEntries;
    }
  }

  function selectFirstVisibleEntry() {
    const visible = Views.getVisiblePoolEntries(state);
    state.activeEntryId = visible.length > 0 ? visible[0].id : null;
  }

  function scrubHiddenMemory() {
    state.hiddenUnlocked = false;
    state.hiddenCryptoKey = null;
    state.hiddenKeyVerifierB64 = null;
    state.hiddenSaltB64 = null;
    state.hiddenIter = Core.DEFAULT_KDF_ITER;
    state.hiddenEntries = [];
    state.hiddenDirty = false;
    state.hiddenBinView = false;
    state.pendingMoveToHiddenEntryId = null;
  }

  function scrubVaultMemoryAndDom() {
    if (state.saveTimer !== null) {
      clearTimeout(state.saveTimer);
      state.saveTimer = null;
    }

    scrubHiddenMemory();
    state.unlocked = false;
    state.viewMode = "active";
    state.cryptoKey = null;
    state.keyVerifierB64 = null;
    state.saltB64 = null;
    state.iter = Core.DEFAULT_KDF_ITER;
    state.vault = Core.createBlankVault();
    state.activeEntryId = null;
    state.sidebarFilter = "all";
    state.searchQuery = "";
    state.wlFilter = "all";
    state.dirty = false;

    Views.scrubEditorDom(dom);
  }

  function handleSelectEntry(entryId) {
    state.activeEntryId = entryId;
    state.wlFilter = "all";
    dom.wlBulkPanel.classList.add("hidden");
    Views.renderEntryList(dom, state, handleSelectEntry);
    Views.renderWorkspace(dom, state, touchEntry);
  }

  function renderAllView() {
    Views.renderAll(dom, state, {
      onSelectEntry: handleSelectEntry,
      onMutate: touchEntry
    });
  }

  // === Session Credential Wrappers ===
  async function persistSessionCredential(saltB64, iter, sessionKeyB64) {
    const info = Core.getSessionBackendInfo();
    if (!info.supported || !sessionKeyB64) {
      return false;
    }
    const res = await Core.writeSessionCredential(state.sessionTarget, saltB64, iter, sessionKeyB64);
    state.sessionAvailable = res.available;
    state.sessionSaved = res.ok;
    state.sessionLastError = res.error ? Core.formatRuntimeError(res.error) : "";
    Views.updateSessionStatusText(dom, state);
    if (!res.ok) {
      Views.showToast(dom, "Session unlock failed: " + state.sessionLastError);
    }
    return res.ok;
  }

  async function clearSessionCredential() {
    const info = Core.getSessionBackendInfo();
    if (!info.supported) {
      state.sessionSaved = false;
      Views.updateSessionStatusText(dom, state);
      return { ok: true, error: "" };
    }
    const res = await Core.deleteSessionCredential(state.sessionTarget);
    if (res.ok) {
      state.sessionSaved = false;
    }
    const sanitizedError = res.error ? Core.formatRuntimeError(res.error) : "";
    state.sessionLastError = sanitizedError;
    Views.updateSessionStatusText(dom, state);
    return { ok: res.ok, error: sanitizedError };
  }

  // === Serialized Persistence Orchestration ===
  function commitVaultToDisk(overrides = null) {
    return persistence.enqueue(async () => {
      assertRuntimeIntegrity();
      const vault = overrides && overrides.vault ? overrides.vault : state.vault;
      const cryptoKey = overrides && overrides.cryptoKey ? overrides.cryptoKey : state.cryptoKey;
      const saltB64 = overrides && overrides.saltB64 ? overrides.saltB64 : state.saltB64;
      const iter = overrides && Number.isInteger(overrides.iter) ? overrides.iter : state.iter;
      const hasExisting = overrides && typeof overrides.vaultFileExists === "boolean"
        ? overrides.vaultFileExists
        : state.vaultFileExists;
      const hasHealthyPrimary = hasExisting && Boolean(state.primaryEnvelope) && !state.primaryRawError;
      const snapshotPrimaryToBak = overrides && typeof overrides.snapshotPrimaryToBak === "boolean"
        ? overrides.snapshotPrimaryToBak
        : hasHealthyPrimary;
      const allowCopyFallback = overrides && typeof overrides.allowCopyFallback === "boolean"
        ? overrides.allowCopyFallback
        : hasExisting;
      const syncHidden = !overrides || overrides.syncHidden !== false;

      if (!cryptoKey) {
        throw new Error("Vault encryption key is unavailable.");
      }

      if (state.unlocked) {
        Views.setSaveStatus(dom, "Saving...", "saving");
      }

      // Build an immutable write payload so vault.hidden only updates after disk commit succeeds
      let reencryptedHidden = false;
      let vaultToWrite = vault;
      if (syncHidden && state.hiddenUnlocked && state.hiddenDirty && vault.hidden) {
        if (!state.hiddenCryptoKey) {
          throw new Error("Hidden Vault encryption key is unavailable.");
        }
        const nextHiddenEnvelope = await Core.encryptHiddenEnvelope(
          state.hiddenEntries,
          state.hiddenCryptoKey,
          state.hiddenSaltB64,
          state.hiddenIter
        );
        vaultToWrite = {
          ...vault,
          hidden: {
            mode: vault.hidden.mode,
            envelope: nextHiddenEnvelope
          }
        };
        reencryptedHidden = true;
      }

      const result = await persistence.writeVaultAtomic({
        vault: vaultToWrite,
        cryptoKey,
        saltB64,
        iter,
        vaultFileExists: hasExisting,
        snapshotPrimaryToBak,
        allowCopyFallback,
        previousPrimaryEnvelope: state.primaryEnvelope
      });

      if (reencryptedHidden) {
        vault.hidden = vaultToWrite.hidden;
        state.hiddenDirty = false;
      }
      state.vaultFileExists = true;
      state.primaryEnvelope = result.envelope;
      state.primaryRawError = false;
      if (snapshotPrimaryToBak) {
        state.bakFileExists = true;
      }
      if (result.bakEnvelope) {
        state.bakEnvelope = result.bakEnvelope;
      }
      state.dirty = false;
      if (state.unlocked) {
        Views.setSaveStatus(dom, "Saved", "saved");
      }
      return result.envelope;
    });
  }

  function enqueueBackgroundSave() {
    if (!state.unlocked || !state.cryptoKey || state.clearing) {
      return persistence.whenIdle();
    }
    return commitVaultToDisk().catch((err) => {
      Views.setSaveStatus(dom, "Save Error", "error");
      const msg = err ? Core.formatRuntimeError(err) : "file locked or inaccessible";
      Views.showToast(dom, "Save failed (in-memory state kept): " + msg);
    });
  }

  function scheduleSave(markHiddenDirty = false) {
    if (!state.unlocked || state.locking || state.clearing || state.closing) {
      return;
    }
    if (markHiddenDirty) {
      state.hiddenDirty = true;
    }
    state.dirty = true;
    Views.setSaveStatus(dom, "Unsaved...", "unsaved");
    if (state.saveTimer !== null) {
      clearTimeout(state.saveTimer);
    }
    state.saveTimer = setTimeout(() => {
      state.saveTimer = null;
      enqueueBackgroundSave();
    }, Core.SAVE_DEBOUNCE_MS);
  }

  async function flushPendingSave() {
    if (state.saveTimer !== null) {
      clearTimeout(state.saveTimer);
      state.saveTimer = null;
    }
    if ((state.dirty || state.hiddenDirty) && state.unlocked && state.cryptoKey && !state.clearing) {
      await enqueueBackgroundSave();
    } else {
      await persistence.whenIdle();
    }
  }

  // === Gate, Zero-Flash Boot & Session Lifecycle ===
  async function bootVault() {
    if (state.booted) {
      return;
    }
    state.booted = true;
    Views.applyFormatting(dom, Core.DEFAULT_FORMATTING);

    try {
      assertRuntimeIntegrity();
      Core.assertSubtleCrypto();
    } catch (err) {
      Views.renderGate(dom, state, hasLocalVaultFiles());
      Views.setAlert(dom.gateAlert, err ? Core.formatRuntimeError(err) : "Web Crypto API unavailable.");
      dom.gateSubmit.disabled = true;
      return;
    }

    try {
      const backendInfo = Core.getSessionBackendInfo();
      state.sessionAvailable = backendInfo.supported;

      // Resolve session target hash and inspect local vault files concurrently for faster startup
      const [sessionTarget, disk] = await Promise.all([
        Core.computeSessionTarget().catch(() => "local.offline.aeditimus:session"),
        Core.inspectVaultFiles()
      ]);
      state.sessionTarget = sessionTarget;
      syncDiskState(disk);

      // Attempt silent session unlock before revealing Gate to avoid startup flash
      if (state.primaryEnvelope && backendInfo.supported) {
        const readRes = await Core.readSessionCredential(state.sessionTarget);
        state.sessionAvailable = Boolean(readRes && readRes.available);
        state.sessionLastError = readRes && readRes.error ? Core.formatRuntimeError(readRes.error) : "";
        const cred = readRes ? readRes.cred : null;
        if (cred && cred.salt === state.primaryEnvelope.salt && cred.iter === state.primaryEnvelope.iter) {
          try {
            const imported = await Core.importRawAesKeyWithVerifier(cred.key);
            const vault = await Core.decryptEnvelopeWithKey(state.primaryEnvelope, imported.cryptoKey);
            state.sessionSaved = true;
            enterVault(vault, imported.cryptoKey, imported.keyVerifierB64, cred.salt, cred.iter);
            return;
          } catch {
            try {
              await clearSessionCredential();
            } catch {
              // Non-fatal: continue cleanly to interactive passphrase Gate
            }
          }
        }
      }

      Views.renderGate(dom, state, hasLocalVaultFiles());
    } catch (err) {
      Views.renderGate(dom, state, hasLocalVaultFiles());
      Views.setAlert(
        dom.gateAlert,
        "Startup check encountered an error: " + Core.formatRuntimeError(err)
      );
    }
  }

  function enterVault(vault, cryptoKey, keyVerifierB64, saltB64, iter) {
    scrubHiddenMemory();
    state.vault = vault;
    state.cryptoKey = cryptoKey;
    state.keyVerifierB64 = keyVerifierB64;
    state.saltB64 = saltB64;
    state.iter = iter;
    state.unlocked = true;
    state.dirty = false;
    state.viewMode = "active";
    state.sidebarFilter = "all";
    state.searchQuery = "";
    state.wlFilter = "all";

    selectFirstVisibleEntry();

    dom.globalSearch.value = "";
    dom.gatePassphrase.value = "";
    dom.gateConfirm.value = "";
    Views.resetPasswordToggles(dom.gateScreen);
    Views.setAlert(dom.gateAlert, "");

    Views.applyFormatting(dom, vault.formatting);
    Views.updateSessionStatusText(dom, state);
    Views.updateHiddenSecurityPanel(dom, state);
    Views.setSaveStatus(dom, "Saved", "saved");

    dom.bootScreen.classList.add("hidden");
    dom.gateScreen.classList.add("hidden");
    dom.appShell.classList.remove("hidden");

    renderAllView();
  }

  async function lockVault() {
    if (!state.unlocked || state.locking || state.clearing || state.closing) {
      return;
    }
    state.locking = true;
    dom.btnLockVault.disabled = true;
    dom.appShell.inert = true;

    try {
      Views.closeAllModals(dom, state);
      await flushPendingSave();

      // Scrub main and hidden cryptographic/document state before async credential cleanup
      scrubVaultMemoryAndDom();
      Views.applyFormatting(dom, Core.DEFAULT_FORMATTING);
      Views.renderGate(dom, state, hasLocalVaultFiles());

      const clearRes = await clearSessionCredential();
      if (clearRes.ok) {
        Views.showToast(dom, "Vault locked and session credential cleared.");
      } else {
        Views.showToast(dom, "Vault locked (session credential clear failed: " + clearRes.error + ").");
      }
    } finally {
      dom.appShell.inert = false;
      dom.btnLockVault.disabled = false;
      state.locking = false;
    }
  }

  async function clearVaultData(origin) {
    if (
      state.clearing ||
      state.locking ||
      state.closing ||
      state.importingEnc ||
      state.importingShare ||
      state.hiddenBusy ||
      dom.modalConfirm.open
    ) {
      return;
    }

    const fromSecurity = origin === "security";
    const triggerBtn = fromSecurity ? dom.btnClearData : dom.btnGateClearData;
    if (triggerBtn) {
      triggerBtn.disabled = true;
    }

    let confirmed = false;
    try {
      confirmed = await Views.openConfirm(
        dom,
        state,
        "Clear All Vault Data",
        "Permanently delete all entries, Hidden Vault data, local vault files (aeditimus.enc, aeditimus.enc.bak, aeditimus.enc.tmp), and any stored session credential? There is 0% recovery unless you have an external backup.",
        "Clear Data"
      );
    } catch {
      confirmed = false;
    }

    if (!confirmed) {
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
      return;
    }

    if (state.clearing || state.locking || state.closing) {
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
      return;
    }

    const hadDirtyBeforeClear = state.dirty;
    const hadHiddenDirtyBeforeClear = state.hiddenDirty;
    state.clearing = true;
    dom.btnClearData.disabled = true;
    dom.btnGateClearData.disabled = true;
    dom.btnLockVault.disabled = true;
    dom.appShell.inert = true;
    dom.gateScreen.inert = true;

    try {
      assertRuntimeIntegrity();
      if (state.saveTimer !== null) {
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
      }
      state.dirty = false;
      state.hiddenDirty = false;

      Views.closeAllModals(dom, state);

      const wipeRes = await persistence.enqueue(() => Core.clearVaultFiles());

      if (!wipeRes.ok) {
        syncDiskState(wipeRes.disk);
        const errMsg = wipeRes.error
          ? Core.formatRuntimeError(wipeRes.error)
          : "Failed to verify vault deletion on disk.";
        if (state.unlocked) {
          state.dirty = hadDirtyBeforeClear;
          state.hiddenDirty = hadHiddenDirtyBeforeClear;
          Views.setSaveStatus(dom, state.dirty ? "Unsaved..." : "Saved", state.dirty ? "unsaved" : "saved");
        } else {
          Views.renderGate(dom, state, hasLocalVaultFiles());
          Views.setAlert(dom.gateAlert, errMsg);
        }
        Views.showToast(dom, errMsg);
        return;
      }

      scrubVaultMemoryAndDom();
      syncDiskState(null);
      Views.applyFormatting(dom, Core.DEFAULT_FORMATTING);
      Views.renderGate(dom, state, false);

      const clearRes = await clearSessionCredential();
      if (clearRes.ok) {
        Views.showToast(dom, "Vault data permanently cleared.");
      } else {
        Views.showToast(dom, "Vault data cleared (session credential clear failed: " + clearRes.error + ").");
      }
    } catch (err) {
      const errMsg = Core.formatRuntimeError(err);
      try {
        const disk = await Core.inspectVaultFiles();
        syncDiskState(disk);
      } catch {
        // Keep last known disk state if follow-up inspection fails
      }
      if (state.unlocked) {
        state.dirty = hadDirtyBeforeClear;
        state.hiddenDirty = hadHiddenDirtyBeforeClear;
        Views.setSaveStatus(dom, state.dirty ? "Unsaved..." : "Saved", state.dirty ? "unsaved" : "saved");
      } else {
        Views.renderGate(dom, state, hasLocalVaultFiles());
        Views.setAlert(dom.gateAlert, errMsg);
      }
      Views.showToast(dom, "Clear Data failed: " + errMsg);
    } finally {
      dom.appShell.inert = false;
      dom.gateScreen.inert = false;
      dom.btnClearData.disabled = false;
      dom.btnGateClearData.disabled = false;
      dom.btnLockVault.disabled = false;
      state.clearing = false;
    }
  }

  async function handleGateSubmit(event) {
    event.preventDefault();
    if (state.clearing || state.locking || state.closing) {
      return;
    }
    Views.setAlert(dom.gateAlert, "");
    Views.resetPasswordToggles(dom.gateScreen);

    const passphrase = dom.gatePassphrase.value;
    const confirm = dom.gateConfirm.value;
    const backendInfo = Core.getSessionBackendInfo();
    const rememberSession = backendInfo.supported && dom.gateSessionRemember.checked;

    if (!passphrase) {
      Views.setAlert(dom.gateAlert, "Passphrase is required.");
      return;
    }

    dom.gateSubmit.disabled = true;
    try {
      assertRuntimeIntegrity();
      if (state.gateMode === "create") {
        if (passphrase.length < 8) {
          Views.setAlert(dom.gateAlert, "Use at least 8 characters for your master passphrase.");
          return;
        }
        if (passphrase !== confirm) {
          Views.setAlert(dom.gateAlert, "Passphrases do not match.");
          return;
        }
        if (state.primaryRawError) {
          const ok = await Views.openConfirm(
            dom,
            state,
            "Overwrite Unreadable Vault",
            "An unreadable aeditimus.enc file exists on disk. Creating a new vault will permanently overwrite it.",
            "Overwrite"
          );
          if (!ok) {
            return;
          }
        }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const mat = await Core.deriveKeyMaterial(passphrase, salt, Core.DEFAULT_KDF_ITER, {
          includeSessionSecret: rememberSession
        });
        const blank = Core.createBlankVault();
        await commitVaultToDisk({
          vault: blank,
          cryptoKey: mat.cryptoKey,
          saltB64: mat.saltB64,
          iter: mat.iter,
          vaultFileExists: state.vaultFileExists,
          snapshotPrimaryToBak: false,
          allowCopyFallback: state.vaultFileExists,
          syncHidden: false
        });
        enterVault(blank, mat.cryptoKey, mat.keyVerifierB64, mat.saltB64, mat.iter);
        if (rememberSession) {
          await persistSessionCredential(mat.saltB64, mat.iter, mat.sessionKeyB64);
        }
        Views.showToast(dom, "Encrypted vault created.");
        return;
      }

      const targetEnv = state.primaryEnvelope || state.bakEnvelope;
      const usingBak = !state.primaryEnvelope && Boolean(state.bakEnvelope);
      if (!targetEnv) {
        Views.setAlert(dom.gateAlert, "No readable vault file found.");
        return;
      }

      let mat;
      let vault;
      try {
        mat = await Core.deriveKeyMaterial(
          passphrase,
          Core.base64ToBytes(targetEnv.salt),
          targetEnv.iter,
          { includeSessionSecret: rememberSession }
        );
        vault = await Core.decryptEnvelopeWithKey(targetEnv, mat.cryptoKey);
      } catch {
        if (!usingBak && state.bakEnvelope) {
          dom.btnGateRecoverBak.classList.remove("hidden");
          Views.setAlert(
            dom.gateAlert,
            "Wrong passphrase, or aeditimus.enc is damaged. You can retry or recover from aeditimus.enc.bak below."
          );
        } else {
          Views.setAlert(dom.gateAlert, "Incorrect passphrase or corrupted vault data.");
        }
        return;
      }

      if (usingBak) {
        await commitVaultToDisk({
          vault,
          cryptoKey: mat.cryptoKey,
          saltB64: mat.saltB64,
          iter: mat.iter,
          vaultFileExists: state.vaultFileExists,
          snapshotPrimaryToBak: false,
          allowCopyFallback: state.vaultFileExists,
          syncHidden: false
        });
        Views.showToast(dom, "Recovered vault from aeditimus.enc.bak and restored aeditimus.enc.");
      }

      enterVault(vault, mat.cryptoKey, mat.keyVerifierB64, mat.saltB64, mat.iter);
      if (rememberSession) {
        await persistSessionCredential(mat.saltB64, mat.iter, mat.sessionKeyB64);
      }
    } catch (err) {
      Views.setAlert(dom.gateAlert, err ? Core.formatRuntimeError(err) : "Unable to unlock vault.");
    } finally {
      dom.gateSubmit.disabled = false;
    }
  }

  // === Hidden Vault Cryptographic Auth & Lock Orchestration ===
  async function verifyMainPassphrase(passphrase) {
    const check = await Core.deriveKeyMaterial(
      passphrase,
      Core.base64ToBytes(state.saltB64),
      state.iter
    );
    return Core.constantTimeEqualBase64(check.keyVerifierB64, state.keyVerifierB64);
  }

  async function handleHiddenAuthSubmit(event) {
    event.preventDefault();
    if (!state.unlocked || state.clearing || state.locking || state.closing || state.hiddenBusy) {
      return;
    }
    Views.setAlert(dom.hiddenAuthAlert, "");
    Views.resetPasswordToggles(dom.modalHiddenAuth);

    const mode = state.hiddenAuthMode;
    if (!mode) {
      return;
    }

    state.hiddenBusy = true;
    dom.hiddenAuthSubmit.disabled = true;
    try {
      assertRuntimeIntegrity();

      if (mode === "setup") {
        const lockMode = dom.hiddenLockMode.value === "main" ? "main" : "separate";
        const pass = dom.hiddenPassphrase.value;
        const confirm = dom.hiddenConfirm.value;
        if (!pass) {
          Views.setAlert(dom.hiddenAuthAlert, "Passphrase is required.");
          return;
        }

        let nextKey;
        let nextVerifier;
        let nextSaltB64;
        let nextIter;

        if (lockMode === "main") {
          const okMain = await verifyMainPassphrase(pass);
          if (!okMain) {
            Views.setAlert(dom.hiddenAuthAlert, "Master passphrase is incorrect.");
            return;
          }
          nextKey = state.cryptoKey;
          nextVerifier = state.keyVerifierB64;
          nextSaltB64 = state.saltB64;
          nextIter = state.iter;
        } else {
          if (pass.length < 8) {
            Views.setAlert(dom.hiddenAuthAlert, "Use at least 8 characters for your Hidden Passphrase.");
            return;
          }
          if (pass !== confirm) {
            Views.setAlert(dom.hiddenAuthAlert, "Hidden passphrases do not match.");
            return;
          }
          const salt = crypto.getRandomValues(new Uint8Array(16));
          const mat = await Core.deriveKeyMaterial(pass, salt, Core.DEFAULT_KDF_ITER, {
            isHidden: true
          });
          nextKey = mat.cryptoKey;
          nextVerifier = mat.keyVerifierB64;
          nextSaltB64 = mat.saltB64;
          nextIter = mat.iter;
        }

        await flushPendingSave();
        const envelope = await Core.encryptHiddenEnvelope([], nextKey, nextSaltB64, nextIter);
        const nextVault = {
          ...state.vault,
          hidden: { mode: lockMode, envelope }
        };

        await commitVaultToDisk({
          vault: nextVault,
          syncHidden: false
        });

        state.vault.hidden = nextVault.hidden;
        state.hiddenUnlocked = true;
        state.hiddenCryptoKey = nextKey;
        state.hiddenKeyVerifierB64 = nextVerifier;
        state.hiddenSaltB64 = nextSaltB64;
        state.hiddenIter = nextIter;
        state.hiddenEntries = [];
        state.hiddenDirty = false;
        state.hiddenBinView = false;
        state.pendingMoveToHiddenEntryId = null;

        dom.modalHiddenAuth.close();
        Views.updateHiddenSecurityPanel(dom, state);
        switchViewMode("hidden");
        Views.showToast(dom, "Hidden Vault enabled and unlocked.");
        return;
      }

      if (mode === "unlock") {
        if (!state.vault.hidden) {
          Views.setAlert(dom.hiddenAuthAlert, "Hidden Vault is not enabled.");
          return;
        }
        const pass = dom.hiddenPassphrase.value;
        if (!pass) {
          Views.setAlert(dom.hiddenAuthAlert, "Passphrase is required.");
          return;
        }

        const hiddenEnv = state.vault.hidden.envelope;
        let nextKey;
        let nextVerifier;
        let nextSaltB64;
        let nextIter;
        let decrypted;

        if (state.vault.hidden.mode === "main") {
          const okMain = await verifyMainPassphrase(pass);
          if (!okMain) {
            Views.setAlert(dom.hiddenAuthAlert, "Master passphrase is incorrect.");
            return;
          }
          try {
            decrypted = await Core.decryptHiddenEnvelope(hiddenEnv, state.cryptoKey);
            nextKey = state.cryptoKey;
            nextVerifier = state.keyVerifierB64;
            nextSaltB64 = state.saltB64;
            nextIter = state.iter;
          } catch {
            Views.setAlert(dom.hiddenAuthAlert, "Unable to decrypt Hidden Vault envelope.");
            return;
          }
        } else {
          try {
            const mat = await Core.deriveKeyMaterial(
              pass,
              Core.base64ToBytes(hiddenEnv.salt),
              hiddenEnv.iter,
              { isHidden: true }
            );
            decrypted = await Core.decryptHiddenEnvelope(hiddenEnv, mat.cryptoKey);
            nextKey = mat.cryptoKey;
            nextVerifier = mat.keyVerifierB64;
            nextSaltB64 = mat.saltB64;
            nextIter = mat.iter;
          } catch {
            Views.setAlert(dom.hiddenAuthAlert, "Incorrect Hidden Passphrase or corrupted Hidden Vault.");
            return;
          }
        }

        state.hiddenUnlocked = true;
        state.hiddenCryptoKey = nextKey;
        state.hiddenKeyVerifierB64 = nextVerifier;
        state.hiddenSaltB64 = nextSaltB64;
        state.hiddenIter = nextIter;
        state.hiddenEntries = decrypted.entries;
        state.hiddenDirty = false;
        state.hiddenBinView = false;

        // Capture any queued unlock-then-relocate target before modal close scrubs dialog state
        const pendingMoveId = state.pendingMoveToHiddenEntryId;
        state.pendingMoveToHiddenEntryId = null;

        let movedEntry = null;
        if (pendingMoveId) {
          const idx = state.vault.entries.findIndex((e) => e.id === pendingMoveId && !e.deletedAt);
          if (idx !== -1) {
            movedEntry = state.vault.entries[idx];
            state.vault.entries.splice(idx, 1);
            movedEntry.updatedAt = Core.nowIso();
            state.hiddenEntries.unshift(movedEntry);
            state.hiddenDirty = true;
          }
        }

        dom.modalHiddenAuth.close();
        Views.updateHiddenSecurityPanel(dom, state);
        switchViewMode("hidden");
        if (movedEntry) {
          state.activeEntryId = movedEntry.id;
          scheduleSave(true);
          renderAllView();
          Views.showToast(dom, "Hidden Vault unlocked and entry moved to Hidden Vault.");
        } else {
          Views.showToast(dom, "Hidden Vault unlocked.");
        }
        return;
      }

      if (mode === "rotate") {
        if (!state.vault.hidden) {
          Views.setAlert(dom.hiddenAuthAlert, "Hidden Vault is not enabled.");
          return;
        }
        const currentMode = state.vault.hidden.mode;
        const nextLockMode = dom.hiddenLockMode.value === "main" ? "main" : "separate";
        const currentPass = dom.hiddenCurrent.value;
        const nextPass = dom.hiddenPassphrase.value;
        const confirmPass = dom.hiddenConfirm.value;

        if (currentMode === "main" && nextLockMode === "main") {
          Views.setAlert(
            dom.hiddenAuthAlert,
            "Hidden Vault is already using Main Vault Passphrase mode. Rotate your Master Passphrase or switch to Separate Passphrase."
          );
          return;
        }

        if (!currentPass) {
          Views.setAlert(dom.hiddenAuthAlert, "Current passphrase is required.");
          return;
        }

        await flushPendingSave();

        let currentEntries;
        if (currentMode === "main") {
          const okMain = await verifyMainPassphrase(currentPass);
          if (!okMain) {
            Views.setAlert(dom.hiddenAuthAlert, "Current master passphrase is incorrect.");
            return;
          }
          if (state.hiddenUnlocked) {
            currentEntries = state.hiddenEntries;
          } else {
            const dec = await Core.decryptHiddenEnvelope(state.vault.hidden.envelope, state.cryptoKey);
            currentEntries = dec.entries;
          }
        } else {
          try {
            const checkMat = await Core.deriveKeyMaterial(
              currentPass,
              Core.base64ToBytes(state.vault.hidden.envelope.salt),
              state.vault.hidden.envelope.iter,
              { isHidden: true }
            );
            if (state.hiddenUnlocked) {
              if (!Core.constantTimeEqualBase64(checkMat.keyVerifierB64, state.hiddenKeyVerifierB64)) {
                Views.setAlert(dom.hiddenAuthAlert, "Current Hidden Passphrase is incorrect.");
                return;
              }
              currentEntries = state.hiddenEntries;
            } else {
              const dec = await Core.decryptHiddenEnvelope(state.vault.hidden.envelope, checkMat.cryptoKey);
              currentEntries = dec.entries;
            }
          } catch {
            Views.setAlert(dom.hiddenAuthAlert, "Current Hidden Passphrase is incorrect.");
            return;
          }
        }

        let nextKey;
        let nextVerifier;
        let nextSaltB64;
        let nextIter;

        if (nextLockMode === "separate") {
          if (nextPass.length < 8) {
            Views.setAlert(dom.hiddenAuthAlert, "New Hidden Passphrase must be at least 8 characters.");
            return;
          }
          if (nextPass !== confirmPass) {
            Views.setAlert(dom.hiddenAuthAlert, "New Hidden Passphrases do not match.");
            return;
          }
          const newSalt = crypto.getRandomValues(new Uint8Array(16));
          const newMat = await Core.deriveKeyMaterial(nextPass, newSalt, Core.DEFAULT_KDF_ITER, {
            isHidden: true
          });
          nextKey = newMat.cryptoKey;
          nextVerifier = newMat.keyVerifierB64;
          nextSaltB64 = newMat.saltB64;
          nextIter = newMat.iter;
        } else {
          const okMain = await verifyMainPassphrase(nextPass);
          if (!okMain) {
            Views.setAlert(dom.hiddenAuthAlert, "Master passphrase is incorrect.");
            return;
          }
          nextKey = state.cryptoKey;
          nextVerifier = state.keyVerifierB64;
          nextSaltB64 = state.saltB64;
          nextIter = state.iter;
        }

        const nextEnvelope = await Core.encryptHiddenEnvelope(
          currentEntries,
          nextKey,
          nextSaltB64,
          nextIter
        );
        const nextVault = {
          ...state.vault,
          hidden: { mode: nextLockMode, envelope: nextEnvelope }
        };

        await commitVaultToDisk({
          vault: nextVault,
          syncHidden: false
        });

        state.vault.hidden = nextVault.hidden;
        if (state.hiddenUnlocked) {
          state.hiddenCryptoKey = nextKey;
          state.hiddenKeyVerifierB64 = nextVerifier;
          state.hiddenSaltB64 = nextSaltB64;
          state.hiddenIter = nextIter;
          state.hiddenDirty = false;
        }

        dom.modalHiddenAuth.close();
        Views.updateHiddenSecurityPanel(dom, state);
        Views.renderSidebarNav(dom, state);
        Views.showToast(dom, "Hidden Vault security updated and re-encrypted.");
      }
    } catch (err) {
      Views.setAlert(dom.hiddenAuthAlert, err ? Core.formatRuntimeError(err) : "Hidden Vault operation failed.");
    } finally {
      dom.hiddenAuthSubmit.disabled = false;
      state.hiddenBusy = false;
    }
  }

  async function lockHiddenVault() {
    if (!state.hiddenUnlocked || state.hiddenBusy || state.locking || state.clearing || state.closing) {
      return;
    }
    state.hiddenBusy = true;
    dom.btnLockHidden.disabled = true;
    dom.btnSecHiddenToggleLock.disabled = true;
    try {
      await flushPendingSave();
      if (state.hiddenDirty) {
        Views.showToast(dom, "Could not lock Hidden Vault because pending changes failed to save.");
        return;
      }
      scrubHiddenMemory();
      if (state.viewMode === "hidden") {
        state.viewMode = "active";
        state.searchQuery = "";
        dom.globalSearch.value = "";
        state.sidebarFilter = "all";
        selectFirstVisibleEntry();
      }
      Views.updateHiddenSecurityPanel(dom, state);
      renderAllView();
      Views.showToast(dom, "Hidden Vault locked and cleared from memory.");
    } finally {
      dom.btnLockHidden.disabled = false;
      dom.btnSecHiddenToggleLock.disabled = false;
      state.hiddenBusy = false;
    }
  }

  // === Cross-Drive Safe .enc Import & Backup Restore ===
  async function importEncFlow(errorTargetEl = null, triggerBtn = null) {
    if (state.importingEnc || state.clearing || state.locking || state.closing) {
      return;
    }
    state.importingEnc = true;
    if (triggerBtn) {
      triggerBtn.disabled = true;
    }
    if (errorTargetEl) {
      Views.setAlert(errorTargetEl, "");
    }

    const reportError = (msg) => {
      if (errorTargetEl) {
        Views.setAlert(errorTargetEl, msg);
      } else {
        Views.showToast(dom, msg);
      }
    };

    try {
      assertRuntimeIntegrity();
      let res = await Core.openEncFileContent(dom.fallbackFileInput, (notice) => Views.showToast(dom, notice));
      if (res.status === "needs-picker") {
        const proceed = await Views.openConfirm(
          dom,
          state,
          "Select Backup via File Picker",
          "The chosen path is outside Aeditimus's sandbox scope. Click Open File Picker to select the .enc backup.",
          "Open File Picker"
        );
        if (!proceed) {
          return;
        }
        res = await Core.pickEncFileViaInput(dom.fallbackFileInput);
      }

      if (res.status === "cancelled") {
        return;
      }
      if (res.status === "needs-gesture") {
        reportError("Browser blocked the fallback file picker. Click Restore again to retry.");
        return;
      }
      if (res.status !== "ok" || !res.file) {
        reportError(
          res.error ? Core.formatRuntimeError(res.error) : "Unable to read the selected .enc backup."
        );
        return;
      }

      const env = Core.parseEnvelopeJson(res.file.content);
      if (!env) {
        reportError("Selected file is not a valid Aeditimus .enc backup.");
        return;
      }
      Views.openRestoreModal(dom, state, "enc", env);
    } catch (err) {
      reportError(err ? Core.formatRuntimeError(err) : "Unable to import .enc backup.");
    } finally {
      state.importingEnc = false;
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    }
  }

  async function handleRestoreSubmit(event) {
    event.preventDefault();
    if (state.clearing || state.locking || state.closing) {
      return;
    }
    Views.setAlert(dom.restoreAlert, "");
    Views.resetPasswordToggles(dom.modalRestore);
    if (!state.restoreContext) {
      return;
    }

    const passphrase = dom.restorePassphrase.value;
    if (!passphrase) {
      Views.setAlert(dom.restoreAlert, "Backup passphrase is required.");
      return;
    }

    dom.restoreSubmit.disabled = true;
    try {
      assertRuntimeIntegrity();
      const mode = state.restoreContext.mode;
      let envelope = state.restoreContext.envelope;
      if (mode === "code") {
        envelope = await Core.decodeRecoveryCode(dom.restoreCodeInput.value);
      }
      if (!Core.isValidEnvelope(envelope)) {
        Views.setAlert(dom.restoreAlert, "Backup envelope is invalid.");
        return;
      }

      const keepActiveKey = state.unlocked && Boolean(state.cryptoKey);
      const backendInfo = Core.getSessionBackendInfo();
      const wantSessionSecret = !keepActiveKey && backendInfo.supported && dom.gateSessionRemember.checked;
      const mat = await Core.deriveKeyMaterial(
        passphrase,
        Core.base64ToBytes(envelope.salt),
        envelope.iter,
        { includeSessionSecret: wantSessionSecret }
      );

      let restoredVault;
      try {
        restoredVault = await Core.decryptEnvelopeWithKey(envelope, mat.cryptoKey);
      } catch {
        Views.setAlert(dom.restoreAlert, "Decryption failed. Check the backup passphrase or integrity.");
        return;
      }

      if (keepActiveKey) {
        await flushPendingSave();
      }

      const nextKey = keepActiveKey ? state.cryptoKey : mat.cryptoKey;
      const nextVerifier = keepActiveKey ? state.keyVerifierB64 : mat.keyVerifierB64;
      const nextSalt = keepActiveKey ? state.saltB64 : mat.saltB64;
      const nextIter = keepActiveKey ? state.iter : mat.iter;

      // Keep mode:"main" Hidden Vault synchronized with active master key during unlocked backup restores
      if (keepActiveKey && restoredVault.hidden && restoredVault.hidden.mode === "main") {
        const hiddenPayload = await Core.decryptHiddenEnvelope(restoredVault.hidden.envelope, mat.cryptoKey);
        const rewrappedHidden = await Core.encryptHiddenEnvelope(
          hiddenPayload.entries,
          nextKey,
          nextSalt,
          nextIter
        );
        restoredVault = {
          ...restoredVault,
          hidden: {
            mode: "main",
            envelope: rewrappedHidden
          }
        };
      }

      const snapshotHealthyPrimary =
        mode !== "bak" && state.vaultFileExists && Boolean(state.primaryEnvelope) && !state.primaryRawError;

      await commitVaultToDisk({
        vault: restoredVault,
        cryptoKey: nextKey,
        saltB64: nextSalt,
        iter: nextIter,
        vaultFileExists: state.vaultFileExists,
        snapshotPrimaryToBak: snapshotHealthyPrimary,
        allowCopyFallback: state.vaultFileExists,
        syncHidden: false
      });

      dom.modalRestore.close();
      enterVault(restoredVault, nextKey, nextVerifier, nextSalt, nextIter);

      if (wantSessionSecret) {
        await persistSessionCredential(nextSalt, nextIter, mat.sessionKeyB64);
      }
      Views.showToast(dom, "Backup decrypted, validated, and saved to aeditimus.enc.");
    } catch (err) {
      Views.setAlert(dom.restoreAlert, err ? Core.formatRuntimeError(err) : "Restore failed.");
    } finally {
      dom.restoreSubmit.disabled = false;
    }
  }

  // === Atomic Master Passphrase Rotation ===
  async function handleRotatePassphrase(event) {
    event.preventDefault();
    if (!state.unlocked || state.clearing || state.locking || state.closing || state.hiddenBusy) {
      return;
    }
    Views.setAlert(dom.secAlert, "");
    Views.resetPasswordToggles(dom.modalSettings);

    const current = dom.secCurrent.value;
    const nextPass = dom.secNew.value;
    const confirmPass = dom.secConfirm.value;

    if (!current || !nextPass) {
      Views.setAlert(dom.secAlert, "All fields are required.");
      return;
    }
    if (nextPass.length < 8) {
      Views.setAlert(dom.secAlert, "New passphrase must be at least 8 characters.");
      return;
    }
    if (nextPass !== confirmPass) {
      Views.setAlert(dom.secAlert, "New passphrases do not match.");
      return;
    }

    dom.secSubmit.disabled = true;
    dom.btnClearSessionCred.disabled = true;
    dom.btnClearData.disabled = true;
    try {
      assertRuntimeIntegrity();
      const okCurrent = await verifyMainPassphrase(current);
      if (!okCurrent) {
        Views.setAlert(dom.secAlert, "Current passphrase is incorrect.");
        return;
      }

      await flushPendingSave();

      const newSalt = crypto.getRandomValues(new Uint8Array(16));
      const refreshSession = state.sessionSaved && Core.getSessionBackendInfo().supported;
      const newMat = await Core.deriveKeyMaterial(nextPass, newSalt, Core.DEFAULT_KDF_ITER, {
        includeSessionSecret: refreshSession
      });

      // Re-wrap mode:"main" Hidden Vault envelope atomically with the new master key
      let nextVault = state.vault;
      let rewrappedMainHidden = null;
      if (state.vault.hidden && state.vault.hidden.mode === "main") {
        let hiddenEntriesToWrap;
        if (state.hiddenUnlocked) {
          hiddenEntriesToWrap = state.hiddenEntries;
        } else {
          const dec = await Core.decryptHiddenEnvelope(state.vault.hidden.envelope, state.cryptoKey);
          hiddenEntriesToWrap = dec.entries;
        }
        rewrappedMainHidden = await Core.encryptHiddenEnvelope(
          hiddenEntriesToWrap,
          newMat.cryptoKey,
          newMat.saltB64,
          newMat.iter
        );
        nextVault = {
          ...state.vault,
          hidden: {
            mode: "main",
            envelope: rewrappedMainHidden
          }
        };
      }

      // Persist re-encrypted vault to disk first; mutate volatile keys only after disk commit succeeds
      await commitVaultToDisk({
        vault: nextVault,
        cryptoKey: newMat.cryptoKey,
        saltB64: newMat.saltB64,
        iter: newMat.iter,
        vaultFileExists: state.vaultFileExists,
        snapshotPrimaryToBak: state.vaultFileExists && Boolean(state.primaryEnvelope) && !state.primaryRawError,
        allowCopyFallback: state.vaultFileExists,
        syncHidden: false
      });

      state.cryptoKey = newMat.cryptoKey;
      state.keyVerifierB64 = newMat.keyVerifierB64;
      state.saltB64 = newMat.saltB64;
      state.iter = newMat.iter;
      if (rewrappedMainHidden && state.vault.hidden) {
        state.vault.hidden = {
          mode: "main",
          envelope: rewrappedMainHidden
        };
        if (state.hiddenUnlocked) {
          state.hiddenCryptoKey = newMat.cryptoKey;
          state.hiddenKeyVerifierB64 = newMat.keyVerifierB64;
          state.hiddenSaltB64 = newMat.saltB64;
          state.hiddenIter = newMat.iter;
          state.hiddenDirty = false;
        }
      }

      if (refreshSession) {
        await persistSessionCredential(newMat.saltB64, newMat.iter, newMat.sessionKeyB64);
      }

      dom.modalSettings.close();
      Views.showToast(dom, "Master passphrase rotated and vault re-encrypted.");
    } catch (err) {
      Views.setAlert(dom.secAlert, err ? Core.formatRuntimeError(err) : "Passphrase rotation failed.");
    } finally {
      dom.secSubmit.disabled = false;
      dom.btnClearSessionCred.disabled = !Core.getSessionBackendInfo().supported;
      dom.btnClearData.disabled = false;
    }
  }

  // === Dual Share & Export (.aedit Encrypted Shares + Scoped Read-Only Copies) ===
  async function importShareFlow(triggerBtn = null) {
    if (!state.unlocked || state.importingShare || state.clearing || state.locking || state.closing) {
      return;
    }
    state.importingShare = true;
    if (triggerBtn) {
      triggerBtn.disabled = true;
    }
    try {
      assertRuntimeIntegrity();
      let res = await Core.openShareFileContent(dom.fallbackFileInput, (notice) => Views.showToast(dom, notice));
      if (res.status === "needs-picker") {
        const proceed = await Views.openConfirm(
          dom,
          state,
          "Select .aedit Share via File Picker",
          "The chosen path is outside Aeditimus's sandbox scope. Click Open File Picker to select the .aedit share file.",
          "Open File Picker"
        );
        if (!proceed) {
          return;
        }
        res = await Core.pickShareFileViaInput(dom.fallbackFileInput);
      }

      if (res.status === "cancelled") {
        return;
      }
      if (res.status === "needs-gesture") {
        Views.showToast(dom, "Browser blocked the fallback file picker. Click Import again to retry.");
        return;
      }
      if (res.status !== "ok" || !res.file) {
        Views.showToast(
          dom,
          res.error ? Core.formatRuntimeError(res.error) : "Unable to read the selected .aedit share file."
        );
        return;
      }

      // Validate opaque AEDS1: share envelope structure before prompting for Share Passphrase
      await Core.parseShareEnvelope(res.file.content);
      Views.openShareModal(dom, state, "import", res.file.content);
    } catch (err) {
      Views.showToast(dom, err ? Core.formatRuntimeError(err) : "Selected file is not a valid .aedit share.");
    } finally {
      state.importingShare = false;
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    }
  }

  async function handleShareCryptoSubmit(event) {
    event.preventDefault();
    if (!state.unlocked || state.clearing || state.locking || state.closing || !state.shareContext) {
      return;
    }
    Views.setAlert(dom.shareCryptoAlert, "");
    Views.resetPasswordToggles(dom.modalShareCrypto);

    const mode = state.shareContext.mode;
    const pass = dom.sharePassphrase.value;
    const confirm = dom.shareConfirm.value;

    if (!pass) {
      Views.setAlert(dom.shareCryptoAlert, "Share passphrase is required.");
      return;
    }

    dom.shareCryptoSubmit.disabled = true;
    try {
      assertRuntimeIntegrity();

      if (mode === "export-fixed" || mode === "export-select") {
        if (pass.length < 8) {
          Views.setAlert(dom.shareCryptoAlert, "Share passphrase must be at least 8 characters.");
          return;
        }
        if (pass !== confirm) {
          Views.setAlert(dom.shareCryptoAlert, "Share passphrases do not match.");
          return;
        }

        let selectedEntries = [];
        if (mode === "export-fixed") {
          selectedEntries = state.shareContext.payload || [];
        } else {
          const allEntries = state.shareContext.payload || [];
          const pickedIds = new Set();
          dom.shareSelectList.querySelectorAll('input[type="checkbox"]:checked').forEach((cb) => {
            pickedIds.add(cb.value);
          });
          selectedEntries = allEntries.filter((e) => pickedIds.has(e.id));
        }

        if (selectedEntries.length === 0) {
          Views.setAlert(dom.shareCryptoAlert, "Select at least one active entry to export.");
          return;
        }

        const sharePayload = await Core.buildSharePayload(selectedEntries, pass);
        const filename = Core.buildShareFilename(selectedEntries);
        const res = await Core.saveExportFile(
          "Export Encrypted Share (.aedit)",
          filename,
          ["aedit"],
          "text/plain;charset=utf-8",
          sharePayload
        );
        if (res.ok) {
          dom.modalShareCrypto.close();
          if (res.message) {
            Views.showToast(dom, res.message);
          }
        }
        return;
      }

      if (mode === "import") {
        const shareText = state.shareContext.payload;
        const intoHidden = Views.isHiddenActiveMode(state);
        const targetPool = intoHidden ? state.hiddenEntries : state.vault.entries;
        const existingIds = targetPool.map((e) => e.id);

        let decoded;
        try {
          decoded = await Core.decodeSharePayload(shareText, pass, existingIds);
        } catch {
          Views.setAlert(
            dom.shareCryptoAlert,
            "Decryption failed. Check the Share Passphrase or verify the .aedit file."
          );
          return;
        }

        await flushPendingSave();

        // Snapshot mutable state before merge so a failed disk commit rolls back atomically
        const prevHiddenEntries = state.hiddenEntries;
        const prevMainEntries = state.vault.entries;
        const prevHiddenDirty = state.hiddenDirty;
        const prevHiddenBinView = state.hiddenBinView;
        const prevViewMode = state.viewMode;
        const prevSidebarFilter = state.sidebarFilter;
        const prevSearchQuery = state.searchQuery;
        const prevActiveEntryId = state.activeEntryId;

        if (intoHidden) {
          state.hiddenEntries = [...decoded.entries, ...prevHiddenEntries];
          state.hiddenDirty = true;
          state.hiddenBinView = false;
        } else {
          state.vault.entries = [...decoded.entries, ...prevMainEntries];
          state.viewMode = "active";
        }

        state.sidebarFilter = "all";
        state.searchQuery = "";
        dom.globalSearch.value = "";
        state.activeEntryId = decoded.entries[0].id;

        try {
          await commitVaultToDisk();
        } catch (commitErr) {
          state.hiddenEntries = prevHiddenEntries;
          state.vault.entries = prevMainEntries;
          state.hiddenDirty = prevHiddenDirty;
          state.hiddenBinView = prevHiddenBinView;
          state.viewMode = prevViewMode;
          state.sidebarFilter = prevSidebarFilter;
          state.searchQuery = prevSearchQuery;
          dom.globalSearch.value = prevSearchQuery;
          state.activeEntryId = prevActiveEntryId;
          Views.setSaveStatus(dom, "Save Error", "error");
          throw commitErr;
        }

        dom.modalShareCrypto.close();
        renderAllView();
        const count = decoded.entries.length;
        const targetLabel = intoHidden ? "Hidden Vault" : "Vault";
        Views.showToast(
          dom,
          "Imported " + count + " " + (count === 1 ? "entry" : "entries") + " into " + targetLabel + "."
        );
      }
    } catch (err) {
      Views.setAlert(dom.shareCryptoAlert, err ? Core.formatRuntimeError(err) : "Share operation failed.");
    } finally {
      dom.shareCryptoSubmit.disabled = false;
    }
  }

  function resolveSettingsReadOnlyEntries() {
    const scope = dom.exportRoScope.value;
    if (scope === "current") {
      if (state.viewMode !== "active") {
        Views.showToast(dom, "Switch to an active Main Vault entry to export the current entry as read-only.");
        return null;
      }
      const current = Views.getActiveEntry(state);
      if (!current || current.deletedAt) {
        Views.showToast(dom, "Select an active Main Vault entry first.");
        return null;
      }
      return [current];
    }
    const activeMain = Core.filterActiveEntries(state.vault.entries);
    if (activeMain.length === 0) {
      Views.showToast(dom, "No active Main Vault entries to export.");
      return null;
    }
    return activeMain;
  }

  async function runReadOnlyExport(format, entries, triggerBtn = null) {
    if (!Array.isArray(entries) || entries.length === 0) {
      Views.showToast(dom, "No active entries to export.");
      return;
    }
    if (triggerBtn) {
      triggerBtn.disabled = true;
    }
    try {
      if (format === "pdf") {
        if (dom.modalSettings.open) {
          dom.modalSettings.close();
        }
        if (dom.modalShareCrypto.open) {
          dom.modalShareCrypto.close();
        }
        Views.printEntries(dom, Core.sortEntries(entries));
        return;
      }
      const stamp = Core.dateStamp();
      const suffix = entries.length === 1 ? "-entry" : "";
      let res;
      if (format === "html") {
        res = await Core.saveExportFile(
          "Export Offline HTML",
          "aeditimus" + suffix + "-" + stamp + ".html",
          ["html"],
          "text/html;charset=utf-8",
          Core.buildStaticOfflineHtml(entries)
        );
      } else if (format === "md") {
        res = await Core.saveExportFile(
          "Export Markdown",
          "aeditimus" + suffix + "-" + stamp + ".md",
          ["md"],
          "text/markdown;charset=utf-8",
          Core.buildMarkdownExport(entries)
        );
      } else {
        res = await Core.saveExportFile(
          "Export Plain Text",
          "aeditimus" + suffix + "-" + stamp + ".txt",
          ["txt"],
          "text/plain;charset=utf-8",
          Core.buildPlainTextExport(entries)
        );
      }
      if (res && res.ok && res.message) {
        Views.showToast(dom, res.message);
      }
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    }
  }

  async function runQuickReadOnlyExport(format, triggerBtn = null) {
    const entry = state.shareContext && state.shareContext.payload;
    if (!entry || entry.deletedAt || state.clearing || state.locking || state.closing) {
      return;
    }
    if (Views.isHiddenActiveMode(state)) {
      const ok = await Views.openConfirm(
        dom,
        state,
        "Export Unencrypted Hidden Entry",
        "This entry belongs to your Hidden Vault. Exporting an unencrypted read-only copy writes plaintext outside Aeditimus. Continue?",
        "Export Unencrypted"
      );
      if (!ok || !state.unlocked || state.clearing || state.locking || state.closing) {
        return;
      }
    }
    await runReadOnlyExport(format, [entry], triggerBtn);
  }

  async function handlePrintActiveEntry() {
    const entry = Views.getActiveEntry(state);
    if (!entry || entry.deletedAt || !state.unlocked || state.clearing || state.locking || state.closing) {
      return;
    }
    dom.btnPrintEntry.disabled = true;
    try {
      if (Views.isHiddenActiveMode(state)) {
        const ok = await Views.openConfirm(
          dom,
          state,
          "Print Unencrypted Hidden Entry",
          "This entry belongs to your Hidden Vault. Printing or saving as PDF exposes plaintext outside Aeditimus. Continue?",
          "Print / PDF"
        );
        if (!ok || !state.unlocked || state.clearing || state.locking || state.closing) {
          return;
        }
      }
      await Views.printEntries(dom, [entry]);
    } finally {
      dom.btnPrintEntry.disabled = false;
    }
  }

  // === Entry CRUD, Move to Bin, Restore, Delete Permanently, Empty Bin & Relocate ===
  function createEntry(type) {
    if (
      !Core.VALID_TYPES.has(type) ||
      !state.unlocked ||
      Views.isCurrentViewBin(state) ||
      state.clearing ||
      state.locking ||
      state.closing
    ) {
      return;
    }
    const stamp = Core.nowIso();
    const entry = {
      id: Core.newId(),
      type,
      title: "",
      pinned: false,
      deletedAt: null,
      createdAt: stamp,
      updatedAt: stamp
    };

    if (type === "watchlist" || type === "checklist") {
      entry.items = [];
    } else if (type === "note") {
      entry.body = "";
    } else if (type === "letter") {
      entry.date = "";
      entry.recipient = "";
      entry.subject = "";
      entry.body = "";
      entry.signoff = "";
    }

    const pool = Views.getCurrentPool(state);
    pool.unshift(entry);
    state.activeEntryId = entry.id;
    state.wlFilter = "all";
    if (state.sidebarFilter !== "all" && state.sidebarFilter !== type) {
      state.sidebarFilter = "all";
    }

    scheduleSave(Views.isHiddenActiveMode(state));
    renderAllView();
    dom.entryTitleInput.focus();
  }

  function moveActiveEntryToBin() {
    const entry = Views.getActiveEntry(state);
    if (!entry || entry.deletedAt || state.clearing || state.locking || state.closing) {
      return;
    }
    entry.deletedAt = Core.nowIso();
    entry.pinned = false;
    entry.updatedAt = Core.nowIso();

    selectFirstVisibleEntry();
    scheduleSave(Views.isHiddenActiveMode(state));
    renderAllView();
    Views.showToast(dom, Views.isHiddenActiveMode(state) ? "Moved to Hidden Bin." : "Moved to Bin.");
  }

  function restoreActiveEntry() {
    const entry = Views.getActiveEntry(state);
    if (!entry || !entry.deletedAt || state.clearing || state.locking || state.closing) {
      return;
    }
    entry.deletedAt = null;
    entry.updatedAt = Core.nowIso();

    selectFirstVisibleEntry();
    scheduleSave(Views.isHiddenActiveMode(state));
    renderAllView();
    Views.showToast(
      dom,
      Views.isHiddenActiveMode(state) ? "Entry restored to Hidden Vault." : "Entry restored to Vault."
    );
  }

  async function deleteActiveEntryPermanently() {
    const entry = Views.getActiveEntry(state);
    if (!entry || !entry.deletedAt || state.clearing || state.locking || state.closing) {
      return;
    }
    const name = entry.title.trim() || "Untitled " + Core.TYPE_LABELS[entry.type];
    const ok = await Views.openConfirm(
      dom,
      state,
      "Delete Entry Permanently",
      'Permanently delete "' + name + '"? This cannot be undone.',
      "Delete Permanently"
    );
    if (!ok) {
      return;
    }

    const nextPool = Views.getCurrentPool(state).filter((e) => e.id !== entry.id);
    setCurrentPool(nextPool);
    selectFirstVisibleEntry();
    scheduleSave(Views.isHiddenActiveMode(state));
    renderAllView();
    Views.showToast(dom, "Entry permanently deleted.");
  }

  async function emptyCurrentBin() {
    if (!Views.isCurrentViewBin(state) || state.clearing || state.locking || state.closing) {
      return;
    }
    const binned = Views.getCurrentPool(state).filter((e) => Boolean(e.deletedAt));
    if (binned.length === 0) {
      return;
    }
    const binName = Views.isHiddenActiveMode(state) ? "Hidden Bin" : "Vault Bin";
    const ok = await Views.openConfirm(
      dom,
      state,
      "Empty " + binName,
      "Permanently delete all " + binned.length + " " + (binned.length === 1 ? "entry" : "entries") +
        " in " + binName + "? This cannot be undone.",
      "Empty Bin"
    );
    if (!ok) {
      return;
    }

    const nextPool = Views.getCurrentPool(state).filter((e) => !e.deletedAt);
    setCurrentPool(nextPool);
    state.activeEntryId = null;
    scheduleSave(Views.isHiddenActiveMode(state));
    renderAllView();
    Views.showToast(dom, binName + " emptied.");
  }

  function moveActiveEntryBetweenVaults() {
    const entry = Views.getActiveEntry(state);
    if (!entry || entry.deletedAt || state.clearing || state.locking || state.closing || state.hiddenBusy) {
      return;
    }

    // If Hidden Vault is configured but locked, prompt to unlock and complete relocation upon auth
    if (!state.hiddenUnlocked) {
      if (!state.vault.hidden) {
        return;
      }
      Views.openHiddenAuthModal(dom, state, "unlock");
      if (dom.modalHiddenAuth.open) {
        state.pendingMoveToHiddenEntryId = entry.id;
      }
      return;
    }

    if (Views.isHiddenActiveMode(state)) {
      state.hiddenEntries = state.hiddenEntries.filter((e) => e.id !== entry.id);
      entry.updatedAt = Core.nowIso();
      state.vault.entries.unshift(entry);
      selectFirstVisibleEntry();
      scheduleSave(true);
      renderAllView();
      Views.showToast(dom, "Moved entry to Main Vault.");
    } else {
      state.vault.entries = state.vault.entries.filter((e) => e.id !== entry.id);
      entry.updatedAt = Core.nowIso();
      state.hiddenEntries.unshift(entry);
      selectFirstVisibleEntry();
      scheduleSave(true);
      renderAllView();
      Views.showToast(dom, "Moved entry to Hidden Vault.");
    }
  }

  function touchEntry(entry) {
    entry.updatedAt = Core.nowIso();
    scheduleSave(Views.isHiddenActiveMode(state));
    Views.renderEntryList(dom, state, handleSelectEntry);
  }

  // === Section / View Switching ===
  function switchViewMode(nextMode) {
    if (!state.unlocked || state.clearing || state.locking || state.closing) {
      return;
    }
    if (nextMode === "hidden") {
      if (!state.vault.hidden) {
        Views.openHiddenAuthModal(dom, state, "setup");
        return;
      }
      if (!state.hiddenUnlocked) {
        Views.openHiddenAuthModal(dom, state, "unlock");
        return;
      }
      state.viewMode = "hidden";
      state.hiddenBinView = false;
    } else if (nextMode === "bin") {
      state.viewMode = "bin";
    } else {
      state.viewMode = "active";
    }

    state.sidebarFilter = "all";
    state.searchQuery = "";
    state.wlFilter = "all";
    dom.globalSearch.value = "";
    dom.wlBulkPanel.classList.add("hidden");
    selectFirstVisibleEntry();
    renderAllView();
  }

  function toggleHiddenBinView() {
    if (!Views.isHiddenActiveMode(state) || state.clearing || state.locking || state.closing) {
      return;
    }
    state.hiddenBinView = !state.hiddenBinView;
    state.sidebarFilter = "all";
    state.searchQuery = "";
    state.wlFilter = "all";
    dom.globalSearch.value = "";
    dom.wlBulkPanel.classList.add("hidden");
    selectFirstVisibleEntry();
    renderAllView();
  }

  // === Event Binding ===
  function bindEvents() {
    // Scrub rendered print DOM as soon as printing starts or preview closes
    window.addEventListener("afterprint", () => Views.clearPrintSheet(dom));

    // Gate events
    dom.gateForm.addEventListener("submit", handleGateSubmit);
    dom.btnGateRecoverBak.addEventListener("click", () => {
      if (state.bakEnvelope) {
        Views.openRestoreModal(dom, state, "bak", state.bakEnvelope);
      }
    });
    dom.btnGateImportCode.addEventListener("click", () => Views.openRestoreModal(dom, state, "code"));
    dom.btnGateImportEnc.addEventListener("click", () => {
      importEncFlow(dom.gateAlert, dom.btnGateImportEnc);
    });
    dom.btnGateClearData.addEventListener("click", () => {
      clearVaultData("gate");
    });

    // Sidebar section navigation (Vault / Hidden / Bin)
    dom.btnOpenActive.addEventListener("click", () => switchViewMode("active"));
    dom.btnOpenHidden.addEventListener("click", () => switchViewMode("hidden"));
    dom.btnOpenBin.addEventListener("click", () => switchViewMode("bin"));
    dom.btnToggleHiddenBin.addEventListener("click", toggleHiddenBinView);
    dom.btnLockHidden.addEventListener("click", lockHiddenVault);
    dom.btnEmptyBin.addEventListener("click", emptyCurrentBin);

    // Sidebar search & type filters
    dom.globalSearch.addEventListener("input", () => {
      state.searchQuery = dom.globalSearch.value.trim();
      Views.renderEntryList(dom, state, handleSelectEntry);
    });

    dom.typeFilters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-filter]");
      if (!btn) {
        return;
      }
      state.sidebarFilter = btn.dataset.filter;
      Views.renderSidebarFilters(dom, state);
      Views.renderEntryList(dom, state, handleSelectEntry);
    });

    // Delegated clicks (password toggles, create entry, modal close)
    document.addEventListener("click", (e) => {
      const toggleBtn = e.target.closest("[data-toggle-password]");
      if (toggleBtn && !state.clearing && !state.locking && !state.closing) {
        const nextVisible = toggleBtn.getAttribute("aria-pressed") !== "true";
        Views.setPasswordVisibility(toggleBtn, nextVisible);
        return;
      }
      const createBtn = e.target.closest("[data-create]");
      if (
        createBtn &&
        state.unlocked &&
        !Views.isCurrentViewBin(state) &&
        !state.locking &&
        !state.clearing &&
        !state.closing
      ) {
        createEntry(createBtn.dataset.create);
        return;
      }
      const closeBtn = e.target.closest("[data-close-modal]");
      if (closeBtn) {
        const dlg = document.getElementById(closeBtn.dataset.closeModal);
        if (dlg && dlg.open) {
          dlg.close();
        }
      }
    });

    // Locked 2-button sidebar footer
    dom.btnOpenSettings.addEventListener("click", () => Views.openSettingsModal(dom, state, "formatting"));
    dom.btnLockVault.addEventListener("click", lockVault);

    // Empty state direct .aedit share import
    dom.btnEmptyImportShare.addEventListener("click", () => {
      importShareFlow(dom.btnEmptyImportShare);
    });

    // Bin read-only banner actions
    dom.btnRestoreEntry.addEventListener("click", restoreActiveEntry);
    dom.btnDeletePermanent.addEventListener("click", deleteActiveEntryPermanently);

    // Editor header actions
    dom.entryTitleInput.addEventListener("input", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt) {
        return;
      }
      entry.title = dom.entryTitleInput.value;
      touchEntry(entry);
    });

    dom.btnTogglePin.addEventListener("click", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt) {
        return;
      }
      entry.pinned = !entry.pinned;
      touchEntry(entry);
      Views.renderWorkspace(dom, state, touchEntry);
    });

    dom.btnMoveHidden.addEventListener("click", moveActiveEntryBetweenVaults);

    dom.btnShareEntry.addEventListener("click", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt) {
        return;
      }
      Views.openShareModal(dom, state, "quick", entry);
    });

    dom.btnPrintEntry.addEventListener("click", handlePrintActiveEntry);

    dom.btnMoveToBin.addEventListener("click", moveActiveEntryToBin);

    // Watchlist events
    dom.wlFilterBar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-wl-filter]");
      const entry = Views.getActiveEntry(state);
      if (!btn || !entry || entry.type !== "watchlist") {
        return;
      }
      state.wlFilter = btn.dataset.wlFilter;
      Views.renderWatchlist(dom, state, entry, Boolean(entry.deletedAt), touchEntry);
    });

    dom.wlAddForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt || entry.type !== "watchlist") {
        return;
      }
      const title = dom.wlNewTitle.value.trim();
      const year = dom.wlNewYear.value.replace(/[^0-9]/g, "").slice(0, 4);
      if (!title) {
        return;
      }
      entry.items.push({
        id: Core.newId(),
        title,
        year,
        watched: dom.wlNewStatus.value === "watched"
      });
      dom.wlNewTitle.value = "";
      dom.wlNewYear.value = "";
      dom.wlNewStatus.value = "pending";
      touchEntry(entry);
      Views.renderWatchlist(dom, state, entry, false, touchEntry);
      dom.wlNewTitle.focus();
    });

    dom.btnWlBulkToggle.addEventListener("click", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt) {
        return;
      }
      dom.wlBulkPanel.classList.toggle("hidden");
      if (!dom.wlBulkPanel.classList.contains("hidden")) {
        dom.wlBulkInput.focus();
      }
    });

    dom.btnWlBulkCancel.addEventListener("click", () => {
      dom.wlBulkInput.value = "";
      dom.wlBulkPanel.classList.add("hidden");
    });

    dom.btnWlBulkImport.addEventListener("click", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt || entry.type !== "watchlist") {
        return;
      }
      const rawLines = dom.wlBulkInput.value.split(/\r?\n/);
      let added = 0;
      for (const line of rawLines) {
        const parsed = Core.parseWatchlistLine(line);
        if (!parsed) {
          continue;
        }
        entry.items.push({
          id: Core.newId(),
          title: parsed.title,
          year: parsed.year,
          watched: false
        });
        added++;
      }
      dom.wlBulkInput.value = "";
      dom.wlBulkPanel.classList.add("hidden");
      if (added > 0) {
        touchEntry(entry);
        Views.renderWatchlist(dom, state, entry, false, touchEntry);
        Views.showToast(dom, "Imported " + added + " " + (added === 1 ? "title" : "titles") + ".");
      }
    });

    // Checklist events
    dom.clAddForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt || entry.type !== "checklist") {
        return;
      }
      const text = dom.clNewText.value.trim();
      if (!text) {
        return;
      }
      entry.items.push({ id: Core.newId(), text, done: false });
      dom.clNewText.value = "";
      touchEntry(entry);
      Views.renderChecklist(dom, entry, false, touchEntry);
      dom.clNewText.focus();
    });

    dom.btnClClearDone.addEventListener("click", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt || entry.type !== "checklist") {
        return;
      }
      const before = entry.items.length;
      entry.items = entry.items.filter((i) => !i.done);
      if (entry.items.length !== before) {
        touchEntry(entry);
        Views.renderChecklist(dom, entry, false, touchEntry);
        Views.showToast(dom, "Cleared completed items.");
      }
    });

    // Note events
    dom.noteBody.addEventListener("input", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt || entry.type !== "note") {
        return;
      }
      entry.body = dom.noteBody.value;
      Views.updateNoteStats(dom, entry.body);
      touchEntry(entry);
    });

    // Letter events
    const bindLetterField = (el, prop) => {
      el.addEventListener("input", () => {
        const entry = Views.getActiveEntry(state);
        if (!entry || entry.deletedAt || entry.type !== "letter") {
          return;
        }
        entry[prop] = el.value;
        touchEntry(entry);
      });
    };
    bindLetterField(dom.letterDate, "date");
    bindLetterField(dom.letterRecipient, "recipient");
    bindLetterField(dom.letterSubject, "subject");
    bindLetterField(dom.letterBody, "body");
    bindLetterField(dom.letterSignoff, "signoff");

    // Unified Settings W3C WAI-ARIA APG Horizontal Tabs
    dom.settingsTablist.addEventListener("click", (e) => {
      const tabBtn = e.target.closest("[data-settings-tab-target]");
      if (!tabBtn) {
        return;
      }
      Views.setSettingsTab(dom, state, tabBtn.dataset.settingsTabTarget);
    });

    dom.settingsTablist.addEventListener("keydown", (e) => {
      const tabs = Views.SETTINGS_TABS;
      const currentIdx = tabs.indexOf(state.settingsTab);
      if (currentIdx === -1) {
        return;
      }
      let nextIdx = -1;
      if (e.key === "ArrowRight") {
        nextIdx = (currentIdx + 1) % tabs.length;
      } else if (e.key === "ArrowLeft") {
        nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
      } else if (e.key === "Home") {
        nextIdx = 0;
      } else if (e.key === "End") {
        nextIdx = tabs.length - 1;
      }
      if (nextIdx !== -1) {
        e.preventDefault();
        Views.setSettingsTab(dom, state, tabs[nextIdx], { focusTab: true });
      }
    });

    dom.modalSettings.addEventListener("close", () => Views.scrubSecurityModalInputs(dom));

    // Settings Tab 1: Formatting
    const onFormattingChange = () => {
      state.vault.formatting = {
        palette: dom.fmtPalette.value,
        font: dom.fmtFont.value,
        size: dom.fmtSize.value,
        leading: dom.fmtLeading.value,
        width: dom.fmtWidth.value,
        align: dom.fmtAlign.value
      };
      Views.applyFormatting(dom, state.vault.formatting);
      if (state.unlocked) {
        scheduleSave(false);
      }
    };
    [dom.fmtPalette, dom.fmtFont, dom.fmtSize, dom.fmtLeading, dom.fmtWidth, dom.fmtAlign]
      .forEach((el) => el.addEventListener("change", onFormattingChange));

    dom.btnFmtReset.addEventListener("click", () => {
      state.vault.formatting = { ...Core.DEFAULT_FORMATTING };
      Views.applyFormatting(dom, state.vault.formatting);
      if (state.unlocked) {
        scheduleSave(false);
      }
      Views.showToast(dom, "Formatting reset to defaults.");
    });

    // Settings Tab 2: Backup & Share
    dom.btnShareCurrentAedit.addEventListener("click", () => {
      const entry = Views.getActiveEntry(state);
      if (!entry || entry.deletedAt) {
        Views.showToast(dom, "Select an active entry to export as .aedit.");
        return;
      }
      Views.openShareModal(dom, state, "export-fixed", [entry]);
    });

    dom.btnShareSelectAedit.addEventListener("click", () => {
      const activePool = Core.sortEntries(Core.filterActiveEntries(Views.getCurrentPool(state)));
      if (activePool.length === 0) {
        Views.showToast(dom, "No active entries available to export.");
        return;
      }
      Views.openShareModal(dom, state, "export-select", activePool);
    });

    dom.btnImportAedit.addEventListener("click", () => {
      dom.modalSettings.close();
      importShareFlow(dom.btnImportAedit);
    });

    dom.btnCopyRecoveryCode.addEventListener("click", async () => {
      dom.btnCopyRecoveryCode.disabled = true;
      try {
        await flushPendingSave();
        const code = await Core.buildRecoveryCode(
          state.vault,
          state.cryptoKey,
          state.saltB64,
          state.iter
        );
        try {
          await Neutralino.clipboard.writeText(code);
        } catch {
          await navigator.clipboard.writeText(code);
        }
        Views.showToast(dom, "Encrypted Recovery Code copied to clipboard.");
      } catch (err) {
        Views.showToast(dom, "Failed to copy Recovery Code: " + Core.formatRuntimeError(err));
      } finally {
        dom.btnCopyRecoveryCode.disabled = false;
      }
    });

    dom.btnOpenRestoreCode.addEventListener("click", () => {
      dom.modalSettings.close();
      Views.openRestoreModal(dom, state, "code");
    });

    dom.btnExportEnc.addEventListener("click", async () => {
      dom.btnExportEnc.disabled = true;
      try {
        await flushPendingSave();
        const env = await Core.encryptVaultEnvelope(
          state.vault,
          state.cryptoKey,
          state.saltB64,
          state.iter
        );
        const res = await Core.saveExportFile(
          "Export Encrypted Vault (.enc)",
          "aeditimus-backup-" + Core.dateStamp() + ".enc",
          ["enc"],
          "application/json",
          JSON.stringify(env, null, 2)
        );
        if (res.ok && res.message) {
          Views.showToast(dom, res.message);
        }
      } catch (err) {
        Views.showToast(dom, "Failed to export .enc backup: " + Core.formatRuntimeError(err));
      } finally {
        dom.btnExportEnc.disabled = false;
      }
    });

    dom.btnImportEnc.addEventListener("click", () => {
      dom.modalSettings.close();
      importEncFlow(null, dom.btnImportEnc);
    });

    dom.btnExportHtml.addEventListener("click", () => {
      const entries = resolveSettingsReadOnlyEntries();
      if (entries) {
        runReadOnlyExport("html", entries, dom.btnExportHtml);
      }
    });

    dom.btnExportPdf.addEventListener("click", () => {
      const entries = resolveSettingsReadOnlyEntries();
      if (entries) {
        runReadOnlyExport("pdf", entries, dom.btnExportPdf);
      }
    });

    dom.btnExportMd.addEventListener("click", () => {
      const entries = resolveSettingsReadOnlyEntries();
      if (entries) {
        runReadOnlyExport("md", entries, dom.btnExportMd);
      }
    });

    dom.btnExportTxt.addEventListener("click", () => {
      const entries = resolveSettingsReadOnlyEntries();
      if (entries) {
        runReadOnlyExport("txt", entries, dom.btnExportTxt);
      }
    });

    // Settings Tab 3: Security
    dom.secForm.addEventListener("submit", handleRotatePassphrase);
    dom.btnSecHiddenEnable.addEventListener("click", () => Views.openHiddenAuthModal(dom, state, "setup"));
    dom.btnSecHiddenToggleLock.addEventListener("click", () => {
      if (state.hiddenUnlocked) {
        lockHiddenVault();
      } else {
        Views.openHiddenAuthModal(dom, state, "unlock");
      }
    });
    dom.btnSecHiddenRotate.addEventListener("click", () => Views.openHiddenAuthModal(dom, state, "rotate"));

    dom.btnClearSessionCred.addEventListener("click", async () => {
      if (state.clearing || state.locking || state.closing) {
        return;
      }
      dom.btnClearSessionCred.disabled = true;
      try {
        const res = await clearSessionCredential();
        if (res.ok) {
          Views.showToast(dom, "Session credential cleared.");
        } else {
          Views.showToast(dom, "Failed to clear session credential: " + res.error);
        }
      } finally {
        dom.btnClearSessionCred.disabled = !Core.getSessionBackendInfo().supported;
      }
    });

    dom.btnClearData.addEventListener("click", () => {
      clearVaultData("security");
    });

    // Hidden Vault Auth Modal
    dom.hiddenLockMode.addEventListener("change", () => Views.syncHiddenAuthModalFields(dom, state));
    dom.hiddenAuthForm.addEventListener("submit", handleHiddenAuthSubmit);
    dom.modalHiddenAuth.addEventListener("close", () => {
      Views.scrubHiddenAuthModalInputs(dom, state);
      state.pendingMoveToHiddenEntryId = null;
    });

    // Share / .aedit Modal
    dom.btnQuickShareAedit.addEventListener("click", () => {
      const entry = state.shareContext && state.shareContext.payload;
      if (!entry || entry.deletedAt) {
        return;
      }
      Views.openShareModal(dom, state, "export-fixed", [entry]);
    });
    dom.btnQuickExportHtml.addEventListener("click", () => {
      runQuickReadOnlyExport("html", dom.btnQuickExportHtml);
    });
    dom.btnQuickExportPdf.addEventListener("click", () => {
      runQuickReadOnlyExport("pdf", dom.btnQuickExportPdf);
    });
    dom.btnQuickExportMd.addEventListener("click", () => {
      runQuickReadOnlyExport("md", dom.btnQuickExportMd);
    });
    dom.btnQuickExportTxt.addEventListener("click", () => {
      runQuickReadOnlyExport("txt", dom.btnQuickExportTxt);
    });
    dom.btnShareSelectAll.addEventListener("click", () => {
      dom.shareSelectList.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.checked = true;
      });
      Views.updateSharePickerCount(dom);
    });
    dom.btnShareSelectNone.addEventListener("click", () => {
      dom.shareSelectList.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.checked = false;
      });
      Views.updateSharePickerCount(dom);
    });
    dom.shareCryptoForm.addEventListener("submit", handleShareCryptoSubmit);
    dom.modalShareCrypto.addEventListener("close", () => Views.scrubShareModalInputs(dom, state));

    // Restore & Confirm Modals
    dom.restoreForm.addEventListener("submit", handleRestoreSubmit);
    dom.modalRestore.addEventListener("close", () => Views.scrubRestoreModalInputs(dom, state));

    dom.btnConfirmCancel.addEventListener("click", () => Views.resolveConfirm(dom, state, false));
    dom.btnConfirmOk.addEventListener("click", () => Views.resolveConfirm(dom, state, true));
    dom.modalConfirm.addEventListener("cancel", (e) => {
      e.preventDefault();
      Views.resolveConfirm(dom, state, false);
    });
    dom.modalConfirm.addEventListener("close", () => {
      if (state.confirmResolver) {
        Views.resolveConfirm(dom, state, false);
      }
    });
  }

  // === Clean Close Handler (0 MB Idle RAM, Bounded Flush Timeout) ===
  async function handleWindowClose() {
    if (state.closing) {
      return;
    }
    state.closing = true;
    Views.clearPrintSheet(dom);
    try {
      await Promise.race([
        flushPendingSave(),
        new Promise((resolve) => setTimeout(resolve, Core.CLOSE_FLUSH_TIMEOUT_MS))
      ]);
    } catch {
      // Never block shutdown on flush failure
    } finally {
      scrubVaultMemoryAndDom();
      try {
        await Neutralino.app.exit();
      } catch {
        window.close();
      }
    }
  }

  // === Bootstrap ===
  bindEvents();
  Neutralino.init();
  Neutralino.events.on("windowClose", handleWindowClose);
  Neutralino.events.on("ready", () => {
    bootVault().catch((err) => {
      Views.renderGate(dom, state, hasLocalVaultFiles());
      Views.setAlert(dom.gateAlert, "Startup failed: " + Core.formatRuntimeError(err));
    });
  });
})();