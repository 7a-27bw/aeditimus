(() => {
  "use strict";

  const Core = window.AeditimusCore;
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
  assertCoreIntegrity();

  const VALID_SAVE_STATES = Object.freeze(new Set(["saved", "unsaved", "saving", "error"]));

  // === Runtime State ===
  // gateMode values: "create" or "unlock"
  const state = {
    booted: false,
    closing: false,
    locking: false,
    clearing: false,
    importingEnc: false,
    unlocked: false,
    gateMode: "unlock",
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
    activeEntryId: null,
    sidebarFilter: "all",
    searchQuery: "",
    wlFilter: "all",
    dirty: false,
    saveTimer: null,
    restoreContext: null,
    confirmResolver: null
  };

  const persistence = Core.createPersistenceQueue();

  // === DOM Cache ===
  const byId = (id) => document.getElementById(id);
  const dom = {
    gateScreen: byId("gate-screen"),
    gateTitle: byId("gate-title"),
    gateSubtitle: byId("gate-subtitle"),
    gateAlert: byId("gate-alert"),
    gateForm: byId("gate-form"),
    gatePassphrase: byId("gate-passphrase"),
    gateConfirmWrap: byId("gate-confirm-wrap"),
    gateConfirm: byId("gate-confirm"),
    gateSessionWrap: byId("gate-session-wrap"),
    gateSessionRemember: byId("gate-session-remember"),
    gateSubmit: byId("gate-submit"),
    btnGateRecoverBak: byId("btn-gate-recover-bak"),
    btnGateImportEnc: byId("btn-gate-import-enc"),
    btnGateImportCode: byId("btn-gate-import-code"),
    btnGateClearData: byId("btn-gate-clear-data"),

    appShell: byId("app-shell"),
    saveStatus: byId("save-status"),
    globalSearch: byId("global-search"),
    typeFilters: byId("type-filters"),
    createBar: byId("create-bar"),
    entryList: byId("entry-list"),
    btnOpenFormatting: byId("btn-open-formatting"),
    btnOpenBackup: byId("btn-open-backup"),
    btnOpenSecurity: byId("btn-open-security"),
    btnLockVault: byId("btn-lock-vault"),

    emptyState: byId("empty-state"),
    entryEditor: byId("entry-editor"),
    entryTypeBadge: byId("entry-type-badge"),
    entryTitleInput: byId("entry-title-input"),
    btnTogglePin: byId("btn-toggle-pin"),
    btnPrintEntry: byId("btn-print-entry"),
    btnDeleteEntry: byId("btn-delete-entry"),

    viewWatchlist: byId("view-watchlist"),
    wlFilterBar: byId("wl-filter-bar"),
    wlStats: byId("wl-stats"),
    btnWlBulkToggle: byId("btn-wl-bulk-toggle"),
    wlAddForm: byId("wl-add-form"),
    wlNewTitle: byId("wl-new-title"),
    wlNewYear: byId("wl-new-year"),
    wlNewStatus: byId("wl-new-status"),
    wlBulkPanel: byId("wl-bulk-panel"),
    wlBulkInput: byId("wl-bulk-input"),
    btnWlBulkCancel: byId("btn-wl-bulk-cancel"),
    btnWlBulkImport: byId("btn-wl-bulk-import"),
    wlTbody: byId("wl-tbody"),
    wlEmptyHint: byId("wl-empty-hint"),

    viewChecklist: byId("view-checklist"),
    clAddForm: byId("cl-add-form"),
    clNewText: byId("cl-new-text"),
    clStats: byId("cl-stats"),
    btnClClearDone: byId("btn-cl-clear-done"),
    clList: byId("cl-list"),
    clEmptyHint: byId("cl-empty-hint"),

    viewNote: byId("view-note"),
    noteBody: byId("note-body"),
    noteStats: byId("note-stats"),

    viewLetter: byId("view-letter"),
    letterDate: byId("letter-date"),
    letterRecipient: byId("letter-recipient"),
    letterSubject: byId("letter-subject"),
    letterBody: byId("letter-body"),
    letterSignoff: byId("letter-signoff"),

    printSheet: byId("print-sheet"),

    modalFormatting: byId("modal-formatting"),
    fmtPalette: byId("fmt-palette"),
    fmtFont: byId("fmt-font"),
    fmtSize: byId("fmt-size"),
    fmtLeading: byId("fmt-leading"),
    fmtWidth: byId("fmt-width"),
    fmtAlign: byId("fmt-align"),
    btnFmtReset: byId("btn-fmt-reset"),

    modalBackup: byId("modal-backup"),
    btnCopyRecoveryCode: byId("btn-copy-recovery-code"),
    btnOpenRestoreCode: byId("btn-open-restore-code"),
    btnExportEnc: byId("btn-export-enc"),
    btnImportEnc: byId("btn-import-enc"),
    btnExportHtml: byId("btn-export-html"),
    btnExportPdf: byId("btn-export-pdf"),
    btnExportMd: byId("btn-export-md"),
    btnExportTxt: byId("btn-export-txt"),

    modalSecurity: byId("modal-security"),
    secAlert: byId("sec-alert"),
    secForm: byId("sec-form"),
    secCurrent: byId("sec-current"),
    secNew: byId("sec-new"),
    secConfirm: byId("sec-confirm"),
    secSubmit: byId("sec-submit"),
    secSessionStatus: byId("sec-session-status"),
    btnClearSessionCred: byId("btn-clear-session-cred"),
    btnClearData: byId("btn-clear-data"),

    modalRestore: byId("modal-restore"),
    restoreTitle: byId("restore-title"),
    restoreDesc: byId("restore-desc"),
    restoreAlert: byId("restore-alert"),
    restoreForm: byId("restore-form"),
    restoreCodeWrap: byId("restore-code-wrap"),
    restoreCodeInput: byId("restore-code-input"),
    restorePassphrase: byId("restore-passphrase"),
    restoreSubmit: byId("restore-submit"),

    modalConfirm: byId("modal-confirm"),
    confirmTitle: byId("confirm-title"),
    confirmMessage: byId("confirm-message"),
    btnConfirmCancel: byId("btn-confirm-cancel"),
    btnConfirmOk: byId("btn-confirm-ok"),

    fallbackFileInput: byId("fallback-file-input"),
    toastRegion: byId("toast-region")
  };

  // === Disk State Helpers ===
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

  // === Password Visibility Helpers ===
  function setPasswordVisibility(toggleBtn, visible) {
    if (!toggleBtn) {
      return;
    }
    const inputId = toggleBtn.dataset.togglePassword;
    const input = inputId ? byId(inputId) : null;
    const fieldLabel = toggleBtn.dataset.fieldLabel || "Passphrase";
    const show = Boolean(visible);
    if (input) {
      input.type = show ? "text" : "password";
    }
    toggleBtn.textContent = show ? "Hide" : "Show";
    toggleBtn.setAttribute("aria-pressed", show ? "true" : "false");
    toggleBtn.setAttribute("aria-label", (show ? "Hide " : "Show ") + fieldLabel);
  }

  function resetPasswordToggles(rootEl = document) {
    if (!rootEl || typeof rootEl.querySelectorAll !== "function") {
      return;
    }
    const toggles = rootEl.querySelectorAll("[data-toggle-password]");
    toggles.forEach((btn) => setPasswordVisibility(btn, false));
  }

  // === UI Notification & Modal Helpers ===
  function promoteToastPopover() {
    const region = dom.toastRegion;
    if (!region || typeof region.showPopover !== "function") {
      return;
    }
    try {
      // Re-promote popover above any active <dialog>.showModal() in the browser top layer
      if (region.matches(":popover-open")) {
        region.hidePopover();
      }
      region.showPopover();
    } catch {
      // Fallback to standard fixed positioning if popover promotion is unavailable
    }
  }

  function hideToastPopoverIfEmpty() {
    const region = dom.toastRegion;
    if (!region || region.childElementCount > 0 || typeof region.hidePopover !== "function") {
      return;
    }
    try {
      if (region.matches(":popover-open")) {
        region.hidePopover();
      }
    } catch {
      // Ignore transient popover state errors
    }
  }

  function showToast(message) {
    promoteToastPopover();
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = String(message || "");
    dom.toastRegion.appendChild(el);
    setTimeout(() => {
      el.remove();
      hideToastPopoverIfEmpty();
    }, 3600);
  }

  function setAlert(el, message) {
    if (!message) {
      el.textContent = "";
      el.classList.add("hidden");
    } else {
      el.textContent = String(message);
      el.classList.remove("hidden");
    }
  }

  function setSaveStatus(label, saveState = "saved") {
    const normalizedState = VALID_SAVE_STATES.has(saveState) ? saveState : "saved";
    dom.saveStatus.textContent = label;
    dom.saveStatus.dataset.saveState = normalizedState;
  }

  function clearPrintSheet() {
    dom.printSheet.replaceChildren();
  }

  function scrubSecurityModalInputs() {
    dom.secCurrent.value = "";
    dom.secNew.value = "";
    dom.secConfirm.value = "";
    resetPasswordToggles(dom.modalSecurity);
    setAlert(dom.secAlert, "");
  }

  function scrubRestoreModalInputs() {
    dom.restoreCodeInput.value = "";
    dom.restorePassphrase.value = "";
    resetPasswordToggles(dom.modalRestore);
    setAlert(dom.restoreAlert, "");
    state.restoreContext = null;
  }

  function scrubVaultMemoryAndDom() {
    if (state.saveTimer !== null) {
      clearTimeout(state.saveTimer);
      state.saveTimer = null;
    }

    state.unlocked = false;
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

    dom.globalSearch.value = "";
    dom.entryList.replaceChildren();
    dom.entryTypeBadge.textContent = Core.TYPE_LABELS.note;
    dom.entryTypeBadge.dataset.entryType = "note";
    dom.entryTitleInput.value = "";
    dom.wlNewTitle.value = "";
    dom.wlNewYear.value = "";
    dom.wlNewStatus.value = "pending";
    dom.wlBulkInput.value = "";
    dom.wlBulkPanel.classList.add("hidden");
    dom.wlTbody.replaceChildren();
    dom.clNewText.value = "";
    dom.clList.replaceChildren();
    dom.noteBody.value = "";
    dom.noteStats.textContent = "0 words";
    dom.letterDate.value = "";
    dom.letterRecipient.value = "";
    dom.letterSubject.value = "";
    dom.letterBody.value = "";
    dom.letterSignoff.value = "";
    setSaveStatus("Saved", "saved");
    clearPrintSheet();
    resetPasswordToggles(document);
  }

  function openConfirm(title, message, okLabel = "Confirm") {
    if (state.confirmResolver) {
      resolveConfirm(false);
    }
    dom.confirmTitle.textContent = title;
    dom.confirmMessage.textContent = message;
    dom.btnConfirmOk.textContent = okLabel;
    dom.modalConfirm.showModal();
    return new Promise((resolve) => {
      state.confirmResolver = resolve;
    });
  }

  function resolveConfirm(result) {
    const fn = state.confirmResolver;
    state.confirmResolver = null;
    if (dom.modalConfirm.open) {
      dom.modalConfirm.close();
    }
    if (fn) {
      fn(Boolean(result));
    }
  }

  function closeAllModals() {
    resolveConfirm(false);
    const dialogs = [
      dom.modalFormatting,
      dom.modalBackup,
      dom.modalSecurity,
      dom.modalRestore,
      dom.modalConfirm
    ];
    for (const dlg of dialogs) {
      if (dlg && dlg.open) {
        dlg.close();
      }
    }
    scrubSecurityModalInputs();
    scrubRestoreModalInputs();
  }

  function updateSessionStatusText() {
    if (!state.sessionAvailable) {
      const detail = state.sessionLastError
        ? " (" + Core.formatRuntimeError(state.sessionLastError) + ")"
        : "";
      dom.secSessionStatus.textContent =
        "Windows session unlock unavailable" + detail + "; using interactive passphrase unlock.";
    } else if (state.sessionSaved) {
      dom.secSessionStatus.textContent =
        "Windows session unlock is active for this logon session (CRED_PERSIST_SESSION).";
    } else {
      dom.secSessionStatus.textContent =
        "No session credential stored. Next launch will ask for your passphrase.";
    }
  }

  // === Session Credential Wrappers ===
  async function persistSessionCredential(saltB64, iter, sessionKeyB64) {
    if (!sessionKeyB64) {
      return false;
    }
    const res = await Core.writeSessionCredential(state.sessionTarget, saltB64, iter, sessionKeyB64);
    state.sessionAvailable = res.available;
    state.sessionSaved = res.ok;
    state.sessionLastError = res.error ? Core.formatRuntimeError(res.error) : "";
    updateSessionStatusText();
    if (!res.ok) {
      showToast("Session unlock failed: " + state.sessionLastError);
    }
    return res.ok;
  }

  async function clearSessionCredential() {
    const res = await Core.deleteSessionCredential(state.sessionTarget);
    if (res.ok) {
      state.sessionSaved = false;
    }
    const sanitizedError = res.error ? Core.formatRuntimeError(res.error) : "";
    state.sessionLastError = sanitizedError;
    updateSessionStatusText();
    return { ok: res.ok, error: sanitizedError };
  }

  // === Serialized Persistence Orchestration ===
  function commitVaultToDisk(overrides = null) {
    return persistence.enqueue(async () => {
      assertCoreIntegrity();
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

      if (!cryptoKey) {
        throw new Error("Vault encryption key is unavailable.");
      }

      if (state.unlocked) {
        setSaveStatus("Saving...", "saving");
      }

      const result = await persistence.writeVaultAtomic({
        vault,
        cryptoKey,
        saltB64,
        iter,
        vaultFileExists: hasExisting,
        snapshotPrimaryToBak,
        allowCopyFallback,
        previousPrimaryEnvelope: state.primaryEnvelope
      });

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
        setSaveStatus("Saved", "saved");
      }
      return result.envelope;
    });
  }

  function enqueueBackgroundSave() {
    if (!state.unlocked || !state.cryptoKey || state.clearing) {
      return persistence.whenIdle();
    }
    return commitVaultToDisk().catch((err) => {
      setSaveStatus("Save Error", "error");
      const msg = err ? Core.formatRuntimeError(err) : "file locked or inaccessible";
      showToast("Save failed (in-memory state kept): " + msg);
    });
  }

  function scheduleSave() {
    if (!state.unlocked || state.locking || state.clearing || state.closing) {
      return;
    }
    state.dirty = true;
    setSaveStatus("Unsaved...", "unsaved");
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
    if (state.dirty && state.unlocked && state.cryptoKey && !state.clearing) {
      await enqueueBackgroundSave();
    } else {
      await persistence.whenIdle();
    }
  }

  // === Formatting Application ===
  function applyFormatting(fmt) {
    const merged = { ...Core.DEFAULT_FORMATTING, ...fmt };
    const f = {
      palette: Core.VALID_FORMATTING.palette.has(merged.palette) ? merged.palette : Core.DEFAULT_FORMATTING.palette,
      font: Core.VALID_FORMATTING.font.has(merged.font) ? merged.font : Core.DEFAULT_FORMATTING.font,
      size: Core.VALID_FORMATTING.size.has(merged.size) ? merged.size : Core.DEFAULT_FORMATTING.size,
      leading: Core.VALID_FORMATTING.leading.has(merged.leading) ? merged.leading : Core.DEFAULT_FORMATTING.leading,
      width: Core.VALID_FORMATTING.width.has(merged.width) ? merged.width : Core.DEFAULT_FORMATTING.width,
      align: Core.VALID_FORMATTING.align.has(merged.align) ? merged.align : Core.DEFAULT_FORMATTING.align
    };
    const root = document.documentElement;
    root.dataset.palette = f.palette;
    root.dataset.font = f.font;
    root.dataset.size = f.size;
    root.dataset.leading = f.leading;
    root.dataset.width = f.width;
    root.dataset.align = f.align;

    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) {
      metaScheme.content = f.palette === "light" ? "light" : "dark";
    }

    dom.fmtPalette.value = f.palette;
    dom.fmtFont.value = f.font;
    dom.fmtSize.value = f.size;
    dom.fmtLeading.value = f.leading;
    dom.fmtWidth.value = f.width;
    dom.fmtAlign.value = f.align;
  }

  // === Gate, Boot & Session Lifecycle ===
  async function bootVault() {
    if (state.booted) {
      return;
    }
    state.booted = true;
    applyFormatting(Core.DEFAULT_FORMATTING);

    try {
      assertCoreIntegrity();
      Core.assertSubtleCrypto();
    } catch (err) {
      renderGate();
      setAlert(dom.gateAlert, err ? Core.formatRuntimeError(err) : "Web Crypto API unavailable.");
      dom.gateSubmit.disabled = true;
      return;
    }

    try {
      state.sessionTarget = await Core.computeSessionTarget();
    } catch {
      state.sessionTarget = "local.offline.aeditimus:session";
    }

    const disk = await Core.inspectVaultFiles();
    syncDiskState(disk);

    // Attempt silent session unlock when primary envelope is healthy
    if (state.primaryEnvelope) {
      const readRes = await Core.readSessionCredential(state.sessionTarget);
      state.sessionAvailable = readRes.available;
      state.sessionLastError = readRes.error ? Core.formatRuntimeError(readRes.error) : "";
      const cred = readRes.cred;
      if (cred && cred.salt === state.primaryEnvelope.salt && cred.iter === state.primaryEnvelope.iter) {
        try {
          const imported = await Core.importRawAesKeyWithVerifier(cred.key);
          const vault = await Core.decryptEnvelopeWithKey(state.primaryEnvelope, imported.cryptoKey);
          state.sessionSaved = true;
          enterVault(vault, imported.cryptoKey, imported.keyVerifierB64, cred.salt, cred.iter);
          return;
        } catch {
          await clearSessionCredential();
        }
      }
    }

    renderGate();
  }

  function renderGate() {
    state.unlocked = false;
    dom.appShell.classList.add("hidden");
    dom.gateScreen.classList.remove("hidden");
    dom.gatePassphrase.value = "";
    dom.gateConfirm.value = "";
    resetPasswordToggles(dom.gateScreen);
    setAlert(dom.gateAlert, "");

    const hasPrimary = Boolean(state.primaryEnvelope);
    const hasBak = Boolean(state.bakEnvelope);
    const hasLocalFiles = hasLocalVaultFiles();

    dom.btnGateClearData.classList.toggle("hidden", !hasLocalFiles);

    if (hasPrimary) {
      state.gateMode = "unlock";
      dom.gateTitle.textContent = "Unlock Vault";
      dom.gateSubtitle.textContent = "Enter your master passphrase to decrypt aeditimus.enc.";
      dom.gateSubmit.textContent = "Unlock";
      dom.gateConfirmWrap.classList.add("hidden");
      dom.gateConfirm.required = false;
      dom.btnGateRecoverBak.classList.toggle("hidden", !hasBak);
    } else if (!state.primaryRawError && !hasBak) {
      state.gateMode = "create";
      dom.gateTitle.textContent = "Create Vault";
      dom.gateSubtitle.textContent = "Set a master passphrase. Forgotten passphrases cannot be recovered.";
      dom.gateSubmit.textContent = "Create Vault";
      dom.gateConfirmWrap.classList.remove("hidden");
      dom.gateConfirm.required = true;
      dom.btnGateRecoverBak.classList.add("hidden");
    } else {
      // Primary file missing or corrupted while .bak exists (or primary corrupted alone)
      state.gateMode = hasBak ? "unlock" : "create";
      dom.gateTitle.textContent = hasBak ? "Vault Recovery Needed" : "Primary Vault Unreadable";
      dom.gateSubtitle.textContent = hasBak
        ? "aeditimus.enc is missing or unreadable, but snapshot aeditimus.enc.bak is available."
        : "aeditimus.enc is corrupted. Restore a backup below or create a fresh vault.";
      dom.gateSubmit.textContent = hasBak ? "Unlock Snapshot (.bak)" : "Create New Vault";
      dom.gateConfirmWrap.classList.toggle("hidden", hasBak);
      dom.gateConfirm.required = !hasBak;
      dom.btnGateRecoverBak.classList.toggle("hidden", !hasBak);
      setAlert(
        dom.gateAlert,
        hasBak
          ? "Primary aeditimus.enc failed integrity checks. Enter your passphrase to recover from aeditimus.enc.bak."
          : "Primary aeditimus.enc could not be parsed. Use Restore from .enc Backup or Recovery Code."
      );
    }

    dom.gatePassphrase.focus();
  }

  function enterVault(vault, cryptoKey, keyVerifierB64, saltB64, iter) {
    state.vault = vault;
    state.cryptoKey = cryptoKey;
    state.keyVerifierB64 = keyVerifierB64;
    state.saltB64 = saltB64;
    state.iter = iter;
    state.unlocked = true;
    state.dirty = false;
    state.sidebarFilter = "all";
    state.searchQuery = "";
    state.wlFilter = "all";
    state.activeEntryId = vault.entries.length > 0 ? Core.sortEntries(vault.entries)[0].id : null;

    dom.globalSearch.value = "";
    dom.gatePassphrase.value = "";
    dom.gateConfirm.value = "";
    resetPasswordToggles(dom.gateScreen);
    setAlert(dom.gateAlert, "");

    applyFormatting(vault.formatting);
    updateSessionStatusText();
    setSaveStatus("Saved", "saved");

    dom.gateScreen.classList.add("hidden");
    dom.appShell.classList.remove("hidden");

    renderSidebarFilters();
    renderEntryList();
    renderWorkspace();
  }

  async function lockVault() {
    if (!state.unlocked || state.locking || state.clearing || state.closing) {
      return;
    }
    state.locking = true;
    dom.btnLockVault.disabled = true;
    dom.appShell.inert = true;

    try {
      closeAllModals();
      await flushPendingSave();

      // Clear sensitive cryptographic and document state from memory and DOM before async credential cleanup
      scrubVaultMemoryAndDom();
      applyFormatting(Core.DEFAULT_FORMATTING);
      renderGate();

      const clearRes = await clearSessionCredential();
      if (clearRes.ok) {
        showToast("Vault locked and session credential cleared.");
      } else {
        showToast("Vault locked (session credential clear failed: " + clearRes.error + ").");
      }
    } finally {
      dom.appShell.inert = false;
      dom.btnLockVault.disabled = false;
      state.locking = false;
    }
  }

  async function clearVaultData(origin) {
    if (state.clearing || state.locking || state.closing || state.importingEnc || dom.modalConfirm.open) {
      return;
    }

    const fromSecurity = origin === "security";
    const triggerBtn = fromSecurity ? dom.btnClearData : dom.btnGateClearData;
    if (triggerBtn) {
      triggerBtn.disabled = true;
    }

    let confirmed = false;
    try {
      confirmed = await openConfirm(
        "Clear All Vault Data",
        "Permanently delete all entries, local vault files (aeditimus.enc, aeditimus.enc.bak, aeditimus.enc.tmp), and the Windows session credential? There is 0% recovery unless you have an external backup.",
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
    state.clearing = true;
    dom.btnClearData.disabled = true;
    dom.btnGateClearData.disabled = true;
    dom.btnLockVault.disabled = true;
    dom.appShell.inert = true;
    dom.gateScreen.inert = true;

    try {
      assertCoreIntegrity();
      // Cancel any pending debounced save and clear dirty immediately so windowClose never rewrites during wipe
      if (state.saveTimer !== null) {
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
      }
      state.dirty = false;

      closeAllModals();

      // Serialize local file deletion through the persistence queue so no in-flight write recreates files
      const wipeRes = await persistence.enqueue(() => Core.clearVaultFiles());

      if (!wipeRes.ok) {
        syncDiskState(wipeRes.disk);
        const errMsg = wipeRes.error
          ? Core.formatRuntimeError(wipeRes.error)
          : "Failed to verify vault deletion on disk.";
        if (state.unlocked) {
          state.dirty = hadDirtyBeforeClear;
          setSaveStatus(state.dirty ? "Unsaved..." : "Saved", state.dirty ? "unsaved" : "saved");
        } else {
          renderGate();
          setAlert(dom.gateAlert, errMsg);
        }
        showToast(errMsg);
        return;
      }

      // Disk wipe verified: scrub all in-memory state, keys, DOM inputs, print sheet, and disk flags
      scrubVaultMemoryAndDom();
      syncDiskState(null);
      applyFormatting(Core.DEFAULT_FORMATTING);
      renderGate();

      // Clear Windows session credential after transitioning to fresh Create Vault gate (non-blocking)
      const clearRes = await clearSessionCredential();
      if (clearRes.ok) {
        showToast("Vault data permanently cleared.");
      } else {
        showToast("Vault data cleared (session credential clear failed: " + clearRes.error + ").");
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
        setSaveStatus(state.dirty ? "Unsaved..." : "Saved", state.dirty ? "unsaved" : "saved");
      } else {
        renderGate();
        setAlert(dom.gateAlert, errMsg);
      }
      showToast("Clear Data failed: " + errMsg);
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
    setAlert(dom.gateAlert, "");
    resetPasswordToggles(dom.gateScreen);

    const passphrase = dom.gatePassphrase.value;
    const confirm = dom.gateConfirm.value;
    const rememberSession = dom.gateSessionRemember.checked;

    if (!passphrase) {
      setAlert(dom.gateAlert, "Passphrase is required.");
      return;
    }

    dom.gateSubmit.disabled = true;
    try {
      assertCoreIntegrity();
      if (state.gateMode === "create") {
        if (passphrase.length < 8) {
          setAlert(dom.gateAlert, "Use at least 8 characters for your master passphrase.");
          return;
        }
        if (passphrase !== confirm) {
          setAlert(dom.gateAlert, "Passphrases do not match.");
          return;
        }
        if (state.primaryRawError) {
          const ok = await openConfirm(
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
          allowCopyFallback: state.vaultFileExists
        });
        enterVault(blank, mat.cryptoKey, mat.keyVerifierB64, mat.saltB64, mat.iter);
        if (rememberSession) {
          await persistSessionCredential(mat.saltB64, mat.iter, mat.sessionKeyB64);
        }
        showToast("Encrypted vault created.");
        return;
      }

      // Unlock primary or fallback .bak
      const targetEnv = state.primaryEnvelope || state.bakEnvelope;
      const usingBak = !state.primaryEnvelope && Boolean(state.bakEnvelope);
      if (!targetEnv) {
        setAlert(dom.gateAlert, "No readable vault file found.");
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
        // If primary failed AES-GCM and .bak exists, prompt user about .bak
        if (!usingBak && state.bakEnvelope) {
          dom.btnGateRecoverBak.classList.remove("hidden");
          setAlert(
            dom.gateAlert,
            "Wrong passphrase, or aeditimus.enc is damaged. You can retry or recover from aeditimus.enc.bak below."
          );
        } else {
          setAlert(dom.gateAlert, "Incorrect passphrase or corrupted vault data.");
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
          allowCopyFallback: state.vaultFileExists
        });
        showToast("Recovered vault from aeditimus.enc.bak and restored aeditimus.enc.");
      }

      enterVault(vault, mat.cryptoKey, mat.keyVerifierB64, mat.saltB64, mat.iter);
      if (rememberSession) {
        await persistSessionCredential(mat.saltB64, mat.iter, mat.sessionKeyB64);
      }
    } catch (err) {
      setAlert(dom.gateAlert, err ? Core.formatRuntimeError(err) : "Unable to unlock vault.");
    } finally {
      dom.gateSubmit.disabled = false;
    }
  }

  // === Cross-Drive Safe .enc Import Orchestration ===
  async function importEncFlow(errorTargetEl = null, triggerBtn = null) {
    if (state.importingEnc || state.clearing || state.locking || state.closing) {
      return;
    }
    state.importingEnc = true;
    if (triggerBtn) {
      triggerBtn.disabled = true;
    }
    if (errorTargetEl) {
      setAlert(errorTargetEl, "");
    }

    const reportError = (msg) => {
      if (errorTargetEl) {
        setAlert(errorTargetEl, msg);
      } else {
        showToast(msg);
      }
    };

    try {
      let res = await Core.openEncFileContent(dom.fallbackFileInput, showToast);
      if (res.status === "needs-picker") {
        const proceed = await openConfirm(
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
      openRestoreModal("enc", env);
    } catch (err) {
      reportError(err ? Core.formatRuntimeError(err) : "Unable to import .enc backup.");
    } finally {
      state.importingEnc = false;
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    }
  }

  // === Restore Modal (.enc / Recovery Code / .bak) ===
  function openRestoreModal(mode, preloadedEnvelope = null) {
    if (state.clearing || state.locking || state.closing) {
      return;
    }
    scrubRestoreModalInputs();
    state.restoreContext = { mode, envelope: preloadedEnvelope };

    if (mode === "code") {
      dom.restoreTitle.textContent = "Restore from Recovery Code";
      dom.restoreDesc.textContent = "Paste an AED1: Recovery Code and enter the passphrase that encrypted it.";
      dom.restoreCodeWrap.classList.remove("hidden");
      dom.restoreCodeInput.required = true;
    } else if (mode === "bak") {
      dom.restoreTitle.textContent = "Recover from Snapshot (aeditimus.enc.bak)";
      dom.restoreDesc.textContent = "Enter the passphrase for aeditimus.enc.bak. Decrypted data will replace the current vault.";
      dom.restoreCodeWrap.classList.add("hidden");
      dom.restoreCodeInput.required = false;
    } else {
      dom.restoreTitle.textContent = "Import Encrypted Backup (.enc)";
      dom.restoreDesc.textContent =
        "Enter the passphrase that encrypted this .enc backup (may differ from your current vault passphrase).";
      dom.restoreCodeWrap.classList.add("hidden");
      dom.restoreCodeInput.required = false;
    }

    dom.modalRestore.showModal();
    if (mode === "code") {
      dom.restoreCodeInput.focus();
    } else {
      dom.restorePassphrase.focus();
    }
  }

  async function handleRestoreSubmit(event) {
    event.preventDefault();
    if (state.clearing || state.locking || state.closing) {
      return;
    }
    setAlert(dom.restoreAlert, "");
    resetPasswordToggles(dom.modalRestore);
    if (!state.restoreContext) {
      return;
    }

    const passphrase = dom.restorePassphrase.value;
    if (!passphrase) {
      setAlert(dom.restoreAlert, "Backup passphrase is required.");
      return;
    }

    dom.restoreSubmit.disabled = true;
    try {
      assertCoreIntegrity();
      const mode = state.restoreContext.mode;
      let envelope = state.restoreContext.envelope;
      if (mode === "code") {
        envelope = await Core.decodeRecoveryCode(dom.restoreCodeInput.value);
      }
      if (!Core.isValidEnvelope(envelope)) {
        setAlert(dom.restoreAlert, "Backup envelope is invalid.");
        return;
      }

      const keepActiveKey = state.unlocked && Boolean(state.cryptoKey);
      const wantSessionSecret = !keepActiveKey && dom.gateSessionRemember.checked;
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
        setAlert(dom.restoreAlert, "Decryption failed. Check the backup passphrase or integrity.");
        return;
      }

      if (keepActiveKey) {
        await flushPendingSave();
      }

      const nextKey = keepActiveKey ? state.cryptoKey : mat.cryptoKey;
      const nextVerifier = keepActiveKey ? state.keyVerifierB64 : mat.keyVerifierB64;
      const nextSalt = keepActiveKey ? state.saltB64 : mat.saltB64;
      const nextIter = keepActiveKey ? state.iter : mat.iter;
      const snapshotHealthyPrimary =
        mode !== "bak" && state.vaultFileExists && Boolean(state.primaryEnvelope) && !state.primaryRawError;

      await commitVaultToDisk({
        vault: restoredVault,
        cryptoKey: nextKey,
        saltB64: nextSalt,
        iter: nextIter,
        vaultFileExists: state.vaultFileExists,
        snapshotPrimaryToBak: snapshotHealthyPrimary,
        allowCopyFallback: state.vaultFileExists
      });

      dom.modalRestore.close();
      enterVault(restoredVault, nextKey, nextVerifier, nextSalt, nextIter);

      if (wantSessionSecret) {
        await persistSessionCredential(nextSalt, nextIter, mat.sessionKeyB64);
      }
      showToast("Backup decrypted, validated, and saved to aeditimus.enc.");
    } catch (err) {
      setAlert(dom.restoreAlert, err ? Core.formatRuntimeError(err) : "Restore failed.");
    } finally {
      dom.restoreSubmit.disabled = false;
    }
  }

  // === Atomic Passphrase Rotation ===
  async function handleRotatePassphrase(event) {
    event.preventDefault();
    if (!state.unlocked || state.clearing || state.locking || state.closing) {
      return;
    }
    setAlert(dom.secAlert, "");
    resetPasswordToggles(dom.modalSecurity);

    const current = dom.secCurrent.value;
    const nextPass = dom.secNew.value;
    const confirmPass = dom.secConfirm.value;

    if (!current || !nextPass) {
      setAlert(dom.secAlert, "All fields are required.");
      return;
    }
    if (nextPass.length < 8) {
      setAlert(dom.secAlert, "New passphrase must be at least 8 characters.");
      return;
    }
    if (nextPass !== confirmPass) {
      setAlert(dom.secAlert, "New passphrases do not match.");
      return;
    }

    dom.secSubmit.disabled = true;
    dom.btnClearSessionCred.disabled = true;
    dom.btnClearData.disabled = true;
    try {
      assertCoreIntegrity();
      const check = await Core.deriveKeyMaterial(
        current,
        Core.base64ToBytes(state.saltB64),
        state.iter
      );
      if (!Core.constantTimeEqualBase64(check.keyVerifierB64, state.keyVerifierB64)) {
        setAlert(dom.secAlert, "Current passphrase is incorrect.");
        return;
      }

      await flushPendingSave();

      // Derive replacement key material with a fresh 16-byte salt
      const newSalt = crypto.getRandomValues(new Uint8Array(16));
      const refreshSession = state.sessionSaved;
      const newMat = await Core.deriveKeyMaterial(nextPass, newSalt, Core.DEFAULT_KDF_ITER, {
        includeSessionSecret: refreshSession
      });

      // Persist re-encrypted vault to disk first; state mutates only after disk commit succeeds
      await commitVaultToDisk({
        vault: state.vault,
        cryptoKey: newMat.cryptoKey,
        saltB64: newMat.saltB64,
        iter: newMat.iter,
        vaultFileExists: state.vaultFileExists,
        snapshotPrimaryToBak: state.vaultFileExists && Boolean(state.primaryEnvelope) && !state.primaryRawError,
        allowCopyFallback: state.vaultFileExists
      });

      state.cryptoKey = newMat.cryptoKey;
      state.keyVerifierB64 = newMat.keyVerifierB64;
      state.saltB64 = newMat.saltB64;
      state.iter = newMat.iter;

      if (refreshSession) {
        await persistSessionCredential(newMat.saltB64, newMat.iter, newMat.sessionKeyB64);
      }

      dom.modalSecurity.close();
      showToast("Passphrase rotated and vault re-encrypted.");
    } catch (err) {
      setAlert(dom.secAlert, err ? Core.formatRuntimeError(err) : "Passphrase rotation failed.");
    } finally {
      dom.secSubmit.disabled = false;
      dom.btnClearSessionCred.disabled = false;
      dom.btnClearData.disabled = false;
    }
  }

  // === Entry CRUD ===
  function getActiveEntry() {
    return state.vault.entries.find((e) => e.id === state.activeEntryId) || null;
  }

  function createEntry(type) {
    if (!Core.VALID_TYPES.has(type) || !state.unlocked || state.clearing || state.locking || state.closing) {
      return;
    }
    const stamp = Core.nowIso();
    const entry = {
      id: Core.newId(),
      type,
      title: "",
      pinned: false,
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

    state.vault.entries.unshift(entry);
    state.activeEntryId = entry.id;
    state.wlFilter = "all";
    if (state.sidebarFilter !== "all" && state.sidebarFilter !== type) {
      state.sidebarFilter = "all";
      renderSidebarFilters();
    }

    scheduleSave();
    renderEntryList();
    renderWorkspace();
    dom.entryTitleInput.focus();
  }

  async function deleteActiveEntry() {
    const entry = getActiveEntry();
    if (!entry || state.clearing || state.locking || state.closing) {
      return;
    }
    const name = entry.title.trim() || "Untitled " + Core.TYPE_LABELS[entry.type];
    const ok = await openConfirm("Delete Entry", 'Permanently delete "' + name + '"?', "Delete");
    if (!ok) {
      return;
    }

    state.vault.entries = state.vault.entries.filter((e) => e.id !== entry.id);
    const remaining = Core.sortEntries(state.vault.entries);
    state.activeEntryId = remaining.length > 0 ? remaining[0].id : null;
    scheduleSave();
    renderEntryList();
    renderWorkspace();
    showToast("Entry deleted.");
  }

  function touchEntry(entry) {
    entry.updatedAt = Core.nowIso();
    scheduleSave();
    renderEntryList();
  }

  // === Rendering: Sidebar ===
  function renderSidebarFilters() {
    const filterBtns = dom.typeFilters.querySelectorAll(".tab-btn");
    filterBtns.forEach((btn) => {
      const active = btn.dataset.filter === state.sidebarFilter;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function renderEntryList() {
    dom.entryList.replaceChildren();
    const filtered = Core.sortEntries(
      state.vault.entries.filter((e) => {
        if (state.sidebarFilter !== "all" && e.type !== state.sidebarFilter) {
          return false;
        }
        return Core.entryMatchesSearch(e, state.searchQuery);
      })
    );

    if (filtered.length === 0) {
      const li = document.createElement("li");
      li.className = "muted empty-hint meta-text";
      li.textContent = state.vault.entries.length === 0 ? "No entries yet." : "No matches.";
      dom.entryList.appendChild(li);
      return;
    }

    for (const entry of filtered) {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "entry-item-btn";
      btn.dataset.entryType = entry.type;
      if (entry.id === state.activeEntryId) {
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "true");
      }

      const top = document.createElement("div");
      top.className = "entry-item-top";

      const titleSpan = document.createElement("span");
      titleSpan.className = "entry-item-title";
      titleSpan.textContent = entry.title.trim() || "Untitled " + Core.TYPE_LABELS[entry.type];
      top.appendChild(titleSpan);

      if (entry.pinned) {
        const pin = document.createElement("span");
        pin.className = "pin-mark";
        pin.textContent = "Pinned";
        top.appendChild(pin);
      }

      const meta = document.createElement("div");
      meta.className = "entry-item-meta tabular-nums";
      meta.textContent = Core.summarizeEntryMeta(entry);

      btn.appendChild(top);
      btn.appendChild(meta);
      btn.addEventListener("click", () => {
        state.activeEntryId = entry.id;
        state.wlFilter = "all";
        dom.wlBulkPanel.classList.add("hidden");
        renderEntryList();
        renderWorkspace();
      });

      li.appendChild(btn);
      dom.entryList.appendChild(li);
    }
  }

  // === Rendering: Active Workspace ===
  function renderWorkspace() {
    const entry = getActiveEntry();
    if (!entry) {
      dom.emptyState.classList.remove("hidden");
      dom.entryEditor.classList.add("hidden");
      return;
    }

    dom.emptyState.classList.add("hidden");
    dom.entryEditor.classList.remove("hidden");

    dom.entryTypeBadge.textContent = Core.TYPE_LABELS[entry.type];
    dom.entryTypeBadge.dataset.entryType = entry.type;
    dom.entryTitleInput.value = entry.title;
    dom.btnTogglePin.textContent = entry.pinned ? "Unpin" : "Pin";
    dom.btnTogglePin.setAttribute("aria-pressed", entry.pinned ? "true" : "false");

    dom.viewWatchlist.classList.toggle("hidden", entry.type !== "watchlist");
    dom.viewChecklist.classList.toggle("hidden", entry.type !== "checklist");
    dom.viewNote.classList.toggle("hidden", entry.type !== "note");
    dom.viewLetter.classList.toggle("hidden", entry.type !== "letter");

    if (entry.type === "watchlist") {
      renderWatchlist(entry);
    } else if (entry.type === "checklist") {
      renderChecklist(entry);
    } else if (entry.type === "note") {
      renderNote(entry);
    } else if (entry.type === "letter") {
      renderLetter(entry);
    }
  }

  // --- 1. Watchlist ---
  function renderWatchlist(entry) {
    const segBtns = dom.wlFilterBar.querySelectorAll(".seg-btn");
    segBtns.forEach((b) => {
      const active = b.dataset.wlFilter === state.wlFilter;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const total = entry.items.length;
    const watchedCount = entry.items.filter((i) => i.watched).length;
    const pendingCount = total - watchedCount;
    dom.wlStats.textContent =
      pendingCount + " pending \u00b7 " + watchedCount + " watched \u00b7 " + total + " total";

    const rows = entry.items.filter((item) => {
      if (state.wlFilter === "pending") {
        return !item.watched;
      }
      if (state.wlFilter === "watched") {
        return item.watched;
      }
      return true;
    });

    dom.wlTbody.replaceChildren();
    dom.wlEmptyHint.classList.toggle("hidden", rows.length > 0);

    for (const item of rows) {
      const tr = document.createElement("tr");
      if (item.watched) {
        tr.classList.add("is-watched");
      }

      const tdTitle = document.createElement("td");
      tdTitle.className = "wl-title-cell";
      const titleSpan = document.createElement("span");
      titleSpan.className = "wl-title-text";
      titleSpan.textContent = item.title;
      tdTitle.appendChild(titleSpan);

      const tdYear = document.createElement("td");
      tdYear.className = "wl-year-cell tabular-nums";
      tdYear.textContent = item.year || "\u2014";

      const tdStatus = document.createElement("td");
      tdStatus.className = "wl-status-cell";
      const statusBtn = document.createElement("button");
      statusBtn.type = "button";
      statusBtn.className = "wl-status-btn";
      statusBtn.dataset.status = item.watched ? "watched" : "pending";
      statusBtn.textContent = item.watched ? "Watched" : "Pending";
      statusBtn.setAttribute("aria-pressed", item.watched ? "true" : "false");
      statusBtn.addEventListener("click", () => {
        item.watched = !item.watched;
        touchEntry(entry);
        renderWatchlist(entry);
      });
      tdStatus.appendChild(statusBtn);

      const tdRemove = document.createElement("td");
      tdRemove.className = "wl-remove-cell";
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "icon-btn";
      rmBtn.textContent = "Remove";
      rmBtn.setAttribute("aria-label", "Remove " + item.title);
      rmBtn.addEventListener("click", () => {
        entry.items = entry.items.filter((r) => r.id !== item.id);
        touchEntry(entry);
        renderWatchlist(entry);
      });
      tdRemove.appendChild(rmBtn);

      tr.appendChild(tdTitle);
      tr.appendChild(tdYear);
      tr.appendChild(tdStatus);
      tr.appendChild(tdRemove);
      dom.wlTbody.appendChild(tr);
    }
  }

  // --- 2. Checklist ---
  function renderChecklist(entry) {
    const total = entry.items.length;
    const doneCount = entry.items.filter((i) => i.done).length;
    const remaining = total - doneCount;
    dom.clStats.textContent = remaining + " remaining \u00b7 " + doneCount + " done";
    dom.btnClClearDone.disabled = doneCount === 0;

    dom.clList.replaceChildren();
    dom.clEmptyHint.classList.toggle("hidden", total > 0);

    for (const item of entry.items) {
      const li = document.createElement("li");
      li.className = "cl-row";
      if (item.done) {
        li.classList.add("is-done");
      }

      // Label wraps checkbox and visible text to satisfy WCAG 2.2 SC 2.5.3 Label in Name
      const label = document.createElement("label");
      label.className = "cl-label";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = item.done;
      checkbox.addEventListener("change", () => {
        item.done = checkbox.checked;
        touchEntry(entry);
        renderChecklist(entry);
      });

      const span = document.createElement("span");
      span.className = "cl-text";
      span.textContent = item.text;

      label.appendChild(checkbox);
      label.appendChild(span);

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "icon-btn";
      rmBtn.textContent = "Remove";
      rmBtn.setAttribute("aria-label", "Remove " + item.text);
      rmBtn.addEventListener("click", () => {
        entry.items = entry.items.filter((i) => i.id !== item.id);
        touchEntry(entry);
        renderChecklist(entry);
      });

      li.appendChild(label);
      li.appendChild(rmBtn);
      dom.clList.appendChild(li);
    }
  }

  // --- 3. Note ---
  function renderNote(entry) {
    dom.noteBody.value = entry.body;
    updateNoteStats(entry.body);
  }

  function updateNoteStats(text) {
    const trimmed = String(text || "").trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = String(text || "").length;
    dom.noteStats.textContent = words + " words \u00b7 " + chars + " chars";
  }

  // --- 4. Letter ---
  function renderLetter(entry) {
    dom.letterDate.value = entry.date;
    dom.letterRecipient.value = entry.recipient;
    dom.letterSubject.value = entry.subject;
    dom.letterBody.value = entry.body;
    dom.letterSignoff.value = entry.signoff;
  }

  // === Ink-Safe Print Sheet Rendering ===
  function buildPrintDomForEntry(entry) {
    const frag = document.createDocumentFragment();
    const titleText = entry.title.trim() || "Untitled " + Core.TYPE_LABELS[entry.type];

    if (entry.type === "letter") {
      if (entry.date) {
        const p = document.createElement("p");
        p.className = "print-meta";
        p.textContent = entry.date;
        frag.appendChild(p);
      }
      if (entry.recipient) {
        const p = document.createElement("p");
        p.className = "print-meta";
        p.textContent = entry.recipient;
        frag.appendChild(p);
      }
      if (entry.subject || entry.title.trim()) {
        const p = document.createElement("p");
        p.className = "print-subject";
        p.textContent = entry.subject ? "Subject: " + entry.subject : titleText;
        frag.appendChild(p);
      }
      const body = document.createElement("div");
      body.className = "print-body";
      body.textContent = entry.body;
      frag.appendChild(body);
      if (entry.signoff) {
        const sign = document.createElement("div");
        sign.className = "print-signoff";
        sign.textContent = entry.signoff;
        frag.appendChild(sign);
      }
      return frag;
    }

    const h1 = document.createElement("h1");
    h1.textContent = titleText;
    frag.appendChild(h1);

    if (entry.type === "note") {
      const body = document.createElement("div");
      body.className = "print-body";
      body.textContent = entry.body;
      frag.appendChild(body);
    } else if (entry.type === "checklist") {
      const ul = document.createElement("ul");
      for (const item of entry.items) {
        const li = document.createElement("li");
        li.textContent = (item.done ? "[x] " : "[ ] ") + item.text;
        ul.appendChild(li);
      }
      frag.appendChild(ul);
    } else if (entry.type === "watchlist") {
      const table = document.createElement("table");
      const thead = document.createElement("thead");
      const headRow = document.createElement("tr");
      ["Title", "Year", "Status"].forEach((col) => {
        const th = document.createElement("th");
        th.textContent = col;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement("tbody");
      for (const item of entry.items) {
        const tr = document.createElement("tr");
        const td1 = document.createElement("td");
        td1.textContent = item.title;
        const td2 = document.createElement("td");
        td2.textContent = item.year || "\u2014";
        const td3 = document.createElement("td");
        td3.textContent = item.watched ? "Watched" : "Pending";
        tr.appendChild(td1);
        tr.appendChild(td2);
        tr.appendChild(td3);
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      frag.appendChild(table);
    }

    return frag;
  }

  async function printEntries(entries) {
    clearPrintSheet();
    entries.forEach((entry, idx) => {
      const section = document.createElement("section");
      section.appendChild(buildPrintDomForEntry(entry));
      dom.printSheet.appendChild(section);
      if (idx < entries.length - 1) {
        dom.printSheet.appendChild(document.createElement("hr"));
      }
    });

    try {
      await Neutralino.window.print();
    } catch {
      try {
        window.print();
      } finally {
        clearPrintSheet();
      }
    }
  }

  // === Event Binding ===
  function bindEvents() {
    // Scrub rendered print DOM as soon as printing starts or preview closes
    window.addEventListener("afterprint", clearPrintSheet);

    // Gate events
    dom.gateForm.addEventListener("submit", handleGateSubmit);
    dom.btnGateRecoverBak.addEventListener("click", () => {
      if (state.bakEnvelope) {
        openRestoreModal("bak", state.bakEnvelope);
      }
    });
    dom.btnGateImportCode.addEventListener("click", () => openRestoreModal("code"));
    dom.btnGateImportEnc.addEventListener("click", () => {
      importEncFlow(dom.gateAlert, dom.btnGateImportEnc);
    });
    dom.btnGateClearData.addEventListener("click", () => {
      clearVaultData("gate");
    });

    // Sidebar navigation & creation
    dom.globalSearch.addEventListener("input", () => {
      state.searchQuery = dom.globalSearch.value.trim();
      renderEntryList();
    });

    dom.typeFilters.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-filter]");
      if (!btn) {
        return;
      }
      state.sidebarFilter = btn.dataset.filter;
      renderSidebarFilters();
      renderEntryList();
    });

    document.addEventListener("click", (e) => {
      const toggleBtn = e.target.closest("[data-toggle-password]");
      if (toggleBtn && !state.clearing && !state.locking && !state.closing) {
        const nextVisible = toggleBtn.getAttribute("aria-pressed") !== "true";
        setPasswordVisibility(toggleBtn, nextVisible);
        return;
      }
      const createBtn = e.target.closest("[data-create]");
      if (createBtn && state.unlocked && !state.locking && !state.clearing && !state.closing) {
        createEntry(createBtn.dataset.create);
        return;
      }
      const closeBtn = e.target.closest("[data-close-modal]");
      if (closeBtn) {
        const dlg = byId(closeBtn.dataset.closeModal);
        if (dlg && dlg.open) {
          dlg.close();
        }
      }
    });

    // Footer actions
    dom.btnOpenFormatting.addEventListener("click", () => dom.modalFormatting.showModal());
    dom.btnOpenBackup.addEventListener("click", () => dom.modalBackup.showModal());
    dom.btnOpenSecurity.addEventListener("click", () => {
      scrubSecurityModalInputs();
      updateSessionStatusText();
      dom.modalSecurity.showModal();
    });
    dom.btnLockVault.addEventListener("click", lockVault);

    // Editor header
    dom.entryTitleInput.addEventListener("input", () => {
      const entry = getActiveEntry();
      if (!entry) {
        return;
      }
      entry.title = dom.entryTitleInput.value;
      touchEntry(entry);
    });

    dom.btnTogglePin.addEventListener("click", () => {
      const entry = getActiveEntry();
      if (!entry) {
        return;
      }
      entry.pinned = !entry.pinned;
      touchEntry(entry);
      renderWorkspace();
    });

    dom.btnPrintEntry.addEventListener("click", () => {
      const entry = getActiveEntry();
      if (entry) {
        printEntries([entry]);
      }
    });

    dom.btnDeleteEntry.addEventListener("click", deleteActiveEntry);

    // Watchlist events
    dom.wlFilterBar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-wl-filter]");
      const entry = getActiveEntry();
      if (!btn || !entry || entry.type !== "watchlist") {
        return;
      }
      state.wlFilter = btn.dataset.wlFilter;
      renderWatchlist(entry);
    });

    dom.wlAddForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const entry = getActiveEntry();
      if (!entry || entry.type !== "watchlist") {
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
      renderWatchlist(entry);
      dom.wlNewTitle.focus();
    });

    dom.btnWlBulkToggle.addEventListener("click", () => {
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
      const entry = getActiveEntry();
      if (!entry || entry.type !== "watchlist") {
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
        renderWatchlist(entry);
        showToast("Imported " + added + " " + (added === 1 ? "title" : "titles") + ".");
      }
    });

    // Checklist events
    dom.clAddForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const entry = getActiveEntry();
      if (!entry || entry.type !== "checklist") {
        return;
      }
      const text = dom.clNewText.value.trim();
      if (!text) {
        return;
      }
      entry.items.push({ id: Core.newId(), text, done: false });
      dom.clNewText.value = "";
      touchEntry(entry);
      renderChecklist(entry);
      dom.clNewText.focus();
    });

    dom.btnClClearDone.addEventListener("click", () => {
      const entry = getActiveEntry();
      if (!entry || entry.type !== "checklist") {
        return;
      }
      const before = entry.items.length;
      entry.items = entry.items.filter((i) => !i.done);
      if (entry.items.length !== before) {
        touchEntry(entry);
        renderChecklist(entry);
        showToast("Cleared completed items.");
      }
    });

    // Note events
    dom.noteBody.addEventListener("input", () => {
      const entry = getActiveEntry();
      if (!entry || entry.type !== "note") {
        return;
      }
      entry.body = dom.noteBody.value;
      updateNoteStats(entry.body);
      touchEntry(entry);
    });

    // Letter events
    const bindLetterField = (el, prop) => {
      el.addEventListener("input", () => {
        const entry = getActiveEntry();
        if (!entry || entry.type !== "letter") {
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

    // Formatting modal
    const onFormattingChange = () => {
      state.vault.formatting = {
        palette: dom.fmtPalette.value,
        font: dom.fmtFont.value,
        size: dom.fmtSize.value,
        leading: dom.fmtLeading.value,
        width: dom.fmtWidth.value,
        align: dom.fmtAlign.value
      };
      applyFormatting(state.vault.formatting);
      if (state.unlocked) {
        scheduleSave();
      }
    };
    [dom.fmtPalette, dom.fmtFont, dom.fmtSize, dom.fmtLeading, dom.fmtWidth, dom.fmtAlign]
      .forEach((el) => el.addEventListener("change", onFormattingChange));

    dom.btnFmtReset.addEventListener("click", () => {
      state.vault.formatting = { ...Core.DEFAULT_FORMATTING };
      applyFormatting(state.vault.formatting);
      if (state.unlocked) {
        scheduleSave();
      }
      showToast("Formatting reset to defaults.");
    });

    // Backup & Export modal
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
        showToast("Encrypted Recovery Code copied to clipboard.");
      } catch (err) {
        showToast("Failed to copy Recovery Code: " + Core.formatRuntimeError(err));
      } finally {
        dom.btnCopyRecoveryCode.disabled = false;
      }
    });

    dom.btnOpenRestoreCode.addEventListener("click", () => {
      dom.modalBackup.close();
      openRestoreModal("code");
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
          showToast(res.message);
        }
      } catch (err) {
        showToast("Failed to export .enc backup: " + Core.formatRuntimeError(err));
      } finally {
        dom.btnExportEnc.disabled = false;
      }
    });

    dom.btnImportEnc.addEventListener("click", () => {
      dom.modalBackup.close();
      importEncFlow(null, dom.btnImportEnc);
    });

    dom.btnExportHtml.addEventListener("click", async () => {
      dom.btnExportHtml.disabled = true;
      try {
        const res = await Core.saveExportFile(
          "Export Offline HTML",
          "aeditimus-" + Core.dateStamp() + ".html",
          ["html"],
          "text/html;charset=utf-8",
          Core.buildStaticOfflineHtml(state.vault.entries)
        );
        if (res.ok && res.message) {
          showToast(res.message);
        }
      } finally {
        dom.btnExportHtml.disabled = false;
      }
    });

    dom.btnExportPdf.addEventListener("click", () => {
      dom.modalBackup.close();
      const entries = Core.sortEntries(state.vault.entries);
      if (entries.length === 0) {
        showToast("Vault is empty.");
        return;
      }
      printEntries(entries);
    });

    dom.btnExportMd.addEventListener("click", async () => {
      dom.btnExportMd.disabled = true;
      try {
        const res = await Core.saveExportFile(
          "Export Markdown",
          "aeditimus-" + Core.dateStamp() + ".md",
          ["md"],
          "text/markdown;charset=utf-8",
          Core.buildMarkdownExport(state.vault.entries)
        );
        if (res.ok && res.message) {
          showToast(res.message);
        }
      } finally {
        dom.btnExportMd.disabled = false;
      }
    });

    dom.btnExportTxt.addEventListener("click", async () => {
      dom.btnExportTxt.disabled = true;
      try {
        const res = await Core.saveExportFile(
          "Export Plain Text",
          "aeditimus-" + Core.dateStamp() + ".txt",
          ["txt"],
          "text/plain;charset=utf-8",
          Core.buildPlainTextExport(state.vault.entries)
        );
        if (res.ok && res.message) {
          showToast(res.message);
        }
      } finally {
        dom.btnExportTxt.disabled = false;
      }
    });

    // Security, Restore & Confirm modals (scrub sensitive inputs on close)
    dom.secForm.addEventListener("submit", handleRotatePassphrase);
    dom.modalSecurity.addEventListener("close", scrubSecurityModalInputs);
    dom.btnClearSessionCred.addEventListener("click", async () => {
      if (state.clearing || state.locking || state.closing) {
        return;
      }
      dom.btnClearSessionCred.disabled = true;
      try {
        const res = await clearSessionCredential();
        if (res.ok) {
          showToast("Windows session credential cleared.");
        } else {
          showToast("Failed to clear Windows session credential: " + res.error);
        }
      } finally {
        dom.btnClearSessionCred.disabled = false;
      }
    });
    dom.btnClearData.addEventListener("click", () => {
      clearVaultData("security");
    });

    dom.restoreForm.addEventListener("submit", handleRestoreSubmit);
    dom.modalRestore.addEventListener("close", scrubRestoreModalInputs);

    dom.btnConfirmCancel.addEventListener("click", () => resolveConfirm(false));
    dom.btnConfirmOk.addEventListener("click", () => resolveConfirm(true));
    dom.modalConfirm.addEventListener("cancel", (e) => {
      e.preventDefault();
      resolveConfirm(false);
    });
    dom.modalConfirm.addEventListener("close", () => {
      if (state.confirmResolver) {
        resolveConfirm(false);
      }
    });
  }

  // === Clean Close Handler (0 MB Idle RAM, Bounded Flush Timeout) ===
  async function handleWindowClose() {
    if (state.closing) {
      return;
    }
    state.closing = true;
    clearPrintSheet();
    try {
      await Promise.race([
        flushPendingSave(),
        new Promise((resolve) => setTimeout(resolve, Core.CLOSE_FLUSH_TIMEOUT_MS))
      ]);
    } catch {
      // Never block shutdown on flush failure
    } finally {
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
    bootVault();
  });
})();
