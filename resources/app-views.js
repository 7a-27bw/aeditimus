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
      throw new Error("AeditimusCore failed integrity verification or did not load before app-views.js.");
    }
  }
  assertCoreIntegrity();

  // === Constants & Structural Seal ===
  const VALID_SAVE_STATES = new Set(["saved", "unsaved", "saving", "error"]);
  const SETTINGS_TABS = Object.freeze(["formatting", "backup", "security"]);
  const TOAST_DURATION_MS = 3600;
  const SUPPORTS_POPOVER =
    typeof HTMLElement !== "undefined" &&
    Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "popover");

  function computeStructuralSeal() {
    const manifest = [
      "AeditimusViews",
      SETTINGS_TABS.join(","),
      String(VALID_SAVE_STATES.size),
      String(TOAST_DURATION_MS),
      String(Core.SCHEMA_VERSION)
    ].join("|");
    let hash = 0x811c9dc5;
    for (let i = 0; i < manifest.length; i++) {
      hash ^= manifest.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  const EXPECTED_STRUCTURAL_SEAL = computeStructuralSeal();

  // === DOM Cache ===
  const byId = (id) => document.getElementById(id);

  function createDomCache() {
    const dom = {
      bootScreen: byId("boot-screen"),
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
      gateSessionLabel: byId("gate-session-label"),
      gateSubmit: byId("gate-submit"),
      btnGateRecoverBak: byId("btn-gate-recover-bak"),
      btnGateImportEnc: byId("btn-gate-import-enc"),
      btnGateImportCode: byId("btn-gate-import-code"),
      btnGateClearData: byId("btn-gate-clear-data"),

      appShell: byId("app-shell"),
      saveStatus: byId("save-status"),
      sectionNav: byId("section-nav"),
      btnOpenActive: byId("btn-open-active"),
      activeCountBadge: byId("active-count-badge"),
      btnOpenHidden: byId("btn-open-hidden"),
      hiddenBtnLabel: byId("hidden-btn-label"),
      hiddenCountBadge: byId("hidden-count-badge"),
      btnOpenBin: byId("btn-open-bin"),
      binBtnLabel: byId("bin-btn-label"),
      binCountBadge: byId("bin-count-badge"),
      hiddenSubbar: byId("hidden-subbar"),
      btnToggleHiddenBin: byId("btn-toggle-hidden-bin"),
      hiddenBinCount: byId("hidden-bin-count"),
      btnLockHidden: byId("btn-lock-hidden"),
      binSubbar: byId("bin-subbar"),
      binSubbarLabel: byId("bin-subbar-label"),
      btnEmptyBin: byId("btn-empty-bin"),
      globalSearchLabel: byId("global-search-label"),
      globalSearch: byId("global-search"),
      typeFilters: byId("type-filters"),
      createBar: byId("create-bar"),
      entryList: byId("entry-list"),
      btnOpenSettings: byId("btn-open-settings"),
      btnLockVault: byId("btn-lock-vault"),

      emptyState: byId("empty-state"),
      emptyStateTitle: byId("empty-state-title"),
      emptyStateDesc: byId("empty-state-desc"),
      emptyActions: byId("empty-actions"),
      btnEmptyImportShare: byId("btn-empty-import-share"),

      entryEditor: byId("entry-editor"),
      readonlyBanner: byId("readonly-banner"),
      readonlyBannerText: byId("readonly-banner-text"),
      btnRestoreEntry: byId("btn-restore-entry"),
      btnDeletePermanent: byId("btn-delete-permanent"),
      entryTypeBadge: byId("entry-type-badge"),
      entryTitleInput: byId("entry-title-input"),
      btnTogglePin: byId("btn-toggle-pin"),
      btnMoveHidden: byId("btn-move-hidden"),
      btnShareEntry: byId("btn-share-entry"),
      btnPrintEntry: byId("btn-print-entry"),
      btnMoveToBin: byId("btn-move-to-bin"),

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

      modalSettings: byId("modal-settings"),
      settingsTablist: byId("settings-tablist"),
      tabSettingsFormatting: byId("tab-settings-formatting"),
      tabSettingsBackup: byId("tab-settings-backup"),
      tabSettingsSecurity: byId("tab-settings-security"),
      fmtPalette: byId("fmt-palette"),
      fmtFont: byId("fmt-font"),
      fmtSize: byId("fmt-size"),
      fmtLeading: byId("fmt-leading"),
      fmtWidth: byId("fmt-width"),
      fmtAlign: byId("fmt-align"),
      btnFmtReset: byId("btn-fmt-reset"),

      btnShareCurrentAedit: byId("btn-share-current-aedit"),
      btnShareSelectAedit: byId("btn-share-select-aedit"),
      btnImportAedit: byId("btn-import-aedit"),
      btnCopyRecoveryCode: byId("btn-copy-recovery-code"),
      btnOpenRestoreCode: byId("btn-open-restore-code"),
      btnExportEnc: byId("btn-export-enc"),
      btnImportEnc: byId("btn-import-enc"),
      exportRoScope: byId("export-ro-scope"),
      btnExportHtml: byId("btn-export-html"),
      btnExportPdf: byId("btn-export-pdf"),
      btnExportMd: byId("btn-export-md"),
      btnExportTxt: byId("btn-export-txt"),

      secAlert: byId("sec-alert"),
      secForm: byId("sec-form"),
      secCurrent: byId("sec-current"),
      secNew: byId("sec-new"),
      secConfirm: byId("sec-confirm"),
      secSubmit: byId("sec-submit"),
      secHiddenStatus: byId("sec-hidden-status"),
      btnSecHiddenEnable: byId("btn-sec-hidden-enable"),
      btnSecHiddenToggleLock: byId("btn-sec-hidden-toggle-lock"),
      btnSecHiddenRotate: byId("btn-sec-hidden-rotate"),
      secSessionStatus: byId("sec-session-status"),
      secSessionNote: byId("sec-session-note"),
      btnClearSessionCred: byId("btn-clear-session-cred"),
      btnClearData: byId("btn-clear-data"),

      modalHiddenAuth: byId("modal-hidden-auth"),
      hiddenAuthTitle: byId("hidden-auth-title"),
      hiddenAuthDesc: byId("hidden-auth-desc"),
      hiddenAuthAlert: byId("hidden-auth-alert"),
      hiddenAuthForm: byId("hidden-auth-form"),
      hiddenModeWrap: byId("hidden-mode-wrap"),
      hiddenLockMode: byId("hidden-lock-mode"),
      hiddenCurrentWrap: byId("hidden-current-wrap"),
      hiddenCurrentLabel: byId("hidden-current-label"),
      hiddenCurrent: byId("hidden-current"),
      hiddenPassWrap: byId("hidden-pass-wrap"),
      hiddenPassLabel: byId("hidden-pass-label"),
      hiddenPassphrase: byId("hidden-passphrase"),
      hiddenConfirmWrap: byId("hidden-confirm-wrap"),
      hiddenConfirm: byId("hidden-confirm"),
      hiddenAuthSubmit: byId("hidden-auth-submit"),

      modalShareCrypto: byId("modal-share-crypto"),
      shareCryptoTitle: byId("share-crypto-title"),
      shareCryptoDesc: byId("share-crypto-desc"),
      shareCryptoAlert: byId("share-crypto-alert"),
      shareQuickPanel: byId("share-quick-panel"),
      btnQuickShareAedit: byId("btn-quick-share-aedit"),
      btnQuickExportHtml: byId("btn-quick-export-html"),
      btnQuickExportPdf: byId("btn-quick-export-pdf"),
      btnQuickExportMd: byId("btn-quick-export-md"),
      btnQuickExportTxt: byId("btn-quick-export-txt"),
      shareSelectWrap: byId("share-select-wrap"),
      shareSelectCount: byId("share-select-count"),
      btnShareSelectAll: byId("btn-share-select-all"),
      btnShareSelectNone: byId("btn-share-select-none"),
      shareSelectList: byId("share-select-list"),
      shareCryptoForm: byId("share-crypto-form"),
      sharePassLabel: byId("share-pass-label"),
      sharePassphrase: byId("share-passphrase"),
      shareConfirmWrap: byId("share-confirm-wrap"),
      shareConfirm: byId("share-confirm"),
      shareCryptoSubmit: byId("share-crypto-submit"),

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

    if (!SUPPORTS_POPOVER && dom.toastRegion) {
      dom.toastRegion.removeAttribute("popover");
    }

    return Object.freeze(dom);
  }

  // === Shared Scope Selectors ===
  function isHiddenActiveMode(state) {
    return state.viewMode === "hidden" && state.hiddenUnlocked;
  }

  function isCurrentViewBin(state) {
    return state.viewMode === "bin" || (isHiddenActiveMode(state) && state.hiddenBinView);
  }

  function getCurrentPool(state) {
    if (isHiddenActiveMode(state)) {
      return state.hiddenEntries;
    }
    return state.vault.entries;
  }

  function getVisiblePoolEntries(state) {
    const pool = getCurrentPool(state);
    if (isCurrentViewBin(state)) {
      return Core.sortBinnedEntries(pool.filter((e) => Boolean(e.deletedAt)));
    }
    return Core.sortEntries(pool.filter((e) => !e.deletedAt));
  }

  function getActiveEntry(state) {
    const visible = getVisiblePoolEntries(state);
    return visible.find((e) => e.id === state.activeEntryId) || null;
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

  // === Notifications, Alerts, Status & DOM Scrubbing ===
  function promoteToastPopover(dom) {
    const region = dom.toastRegion;
    if (!SUPPORTS_POPOVER || !region || typeof region.showPopover !== "function") {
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

  function hideToastPopoverIfEmpty(dom) {
    const region = dom.toastRegion;
    if (!SUPPORTS_POPOVER || !region || region.childElementCount > 0 || typeof region.hidePopover !== "function") {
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

  function showToast(dom, message) {
    promoteToastPopover(dom);
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = String(message || "");
    dom.toastRegion.appendChild(el);
    setTimeout(() => {
      el.remove();
      hideToastPopoverIfEmpty(dom);
    }, TOAST_DURATION_MS);
  }

  function setAlert(el, message) {
    if (!el) {
      return;
    }
    if (!message) {
      el.textContent = "";
      el.classList.add("hidden");
    } else {
      el.textContent = String(message);
      el.classList.remove("hidden");
    }
  }

  function setSaveStatus(dom, label, saveState = "saved") {
    const normalizedState = VALID_SAVE_STATES.has(saveState) ? saveState : "saved";
    dom.saveStatus.textContent = label;
    dom.saveStatus.dataset.saveState = normalizedState;
  }

  function clearPrintSheet(dom) {
    dom.printSheet.replaceChildren();
  }

  function scrubSecurityModalInputs(dom) {
    dom.secCurrent.value = "";
    dom.secNew.value = "";
    dom.secConfirm.value = "";
    resetPasswordToggles(dom.modalSettings);
    setAlert(dom.secAlert, "");
  }

  function scrubHiddenAuthModalInputs(dom, state) {
    dom.hiddenCurrent.value = "";
    dom.hiddenPassphrase.value = "";
    dom.hiddenConfirm.value = "";
    resetPasswordToggles(dom.modalHiddenAuth);
    setAlert(dom.hiddenAuthAlert, "");
    state.hiddenAuthMode = null;
    state.pendingMoveToHiddenEntryId = null;
  }

  function scrubShareModalInputs(dom, state) {
    dom.sharePassphrase.value = "";
    dom.shareConfirm.value = "";
    dom.shareSelectList.replaceChildren();
    resetPasswordToggles(dom.modalShareCrypto);
    setAlert(dom.shareCryptoAlert, "");
    state.shareContext = null;
  }

  function scrubRestoreModalInputs(dom, state) {
    dom.restoreCodeInput.value = "";
    dom.restorePassphrase.value = "";
    resetPasswordToggles(dom.modalRestore);
    setAlert(dom.restoreAlert, "");
    state.restoreContext = null;
  }

  function scrubEditorDom(dom) {
    dom.appShell.dataset.viewMode = "active";
    dom.btnOpenActive.classList.add("is-active");
    dom.btnOpenActive.setAttribute("aria-pressed", "true");
    dom.activeCountBadge.textContent = "0";
    dom.btnOpenHidden.dataset.hiddenState = "unconfigured";
    dom.btnOpenHidden.classList.remove("is-active");
    dom.btnOpenHidden.setAttribute("aria-pressed", "false");
    dom.hiddenBtnLabel.textContent = "Hidden (Off)";
    dom.hiddenCountBadge.textContent = "0";
    dom.hiddenCountBadge.classList.add("hidden");
    dom.btnOpenBin.classList.remove("is-active");
    dom.btnOpenBin.setAttribute("aria-pressed", "false");
    dom.binCountBadge.textContent = "0";
    dom.hiddenSubbar.classList.add("hidden");
    dom.btnToggleHiddenBin.setAttribute("aria-pressed", "false");
    dom.hiddenBinCount.textContent = "0";
    dom.binSubbar.classList.add("hidden");
    dom.btnEmptyBin.disabled = true;
    dom.createBar.classList.remove("hidden");
    dom.globalSearchLabel.textContent = "Search Vault";
    dom.globalSearch.value = "";
    dom.entryList.replaceChildren();
    dom.emptyState.classList.remove("hidden");
    dom.entryEditor.classList.add("hidden");
    dom.entryEditor.dataset.readonly = "false";
    dom.entryTypeBadge.textContent = Core.TYPE_LABELS.note;
    dom.entryTypeBadge.dataset.entryType = "note";
    dom.entryTitleInput.value = "";
    dom.btnTogglePin.textContent = "Pin";
    dom.btnTogglePin.setAttribute("aria-pressed", "false");
    dom.btnMoveHidden.classList.add("hidden");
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
    setSaveStatus(dom, "Saved", "saved");
    clearPrintSheet(dom);
    resetPasswordToggles(document);
  }

  // === Confirm & Modal Lifecycle Helpers ===
  // Guard showModal() against InvalidStateError on Linux WebKitGTK when transitioning an already-open dialog
  function showModalSafe(dlg) {
    if (dlg && !dlg.open) {
      dlg.showModal();
    }
  }

  function openConfirm(dom, state, title, message, okLabel = "Confirm") {
    if (state.confirmResolver) {
      resolveConfirm(dom, state, false);
    }
    dom.confirmTitle.textContent = title;
    dom.confirmMessage.textContent = message;
    dom.btnConfirmOk.textContent = okLabel;
    showModalSafe(dom.modalConfirm);
    return new Promise((resolve) => {
      state.confirmResolver = resolve;
    });
  }

  function resolveConfirm(dom, state, result) {
    const fn = state.confirmResolver;
    state.confirmResolver = null;
    if (dom.modalConfirm.open) {
      dom.modalConfirm.close();
    }
    if (fn) {
      fn(Boolean(result));
    }
  }

  function closeAllModals(dom, state) {
    resolveConfirm(dom, state, false);
    const dialogs = [
      dom.modalSettings,
      dom.modalHiddenAuth,
      dom.modalShareCrypto,
      dom.modalRestore,
      dom.modalConfirm
    ];
    for (const dlg of dialogs) {
      if (dlg && dlg.open) {
        dlg.close();
      }
    }
    scrubSecurityModalInputs(dom);
    scrubHiddenAuthModalInputs(dom, state);
    scrubShareModalInputs(dom, state);
    scrubRestoreModalInputs(dom, state);
  }

  // === Formatting & Settings Modal (W3C WAI-ARIA APG Horizontal Tabs) ===
  function applyFormatting(dom, fmt) {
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

  function updateSessionStatusText(dom, state) {
    const info = Core.getSessionBackendInfo();
    dom.secSessionNote.textContent = info.persistenceNote;

    if (!info.supported) {
      dom.secSessionStatus.textContent = "Session unlock is not supported on this platform (" + info.label + ").";
      dom.btnClearSessionCred.disabled = true;
      return;
    }

    dom.btnClearSessionCred.disabled = false;
    if (!state.sessionAvailable) {
      const detail = state.sessionLastError
        ? " (" + Core.formatRuntimeError(state.sessionLastError) + ")"
        : "";
      dom.secSessionStatus.textContent =
        info.label + " unavailable" + detail + "; using interactive passphrase unlock.";
    } else if (state.sessionSaved) {
      dom.secSessionStatus.textContent =
        "Session unlock is active via " + info.label + ".";
    } else {
      dom.secSessionStatus.textContent =
        "No session credential stored (" + info.label + "). Next launch will ask for your passphrase.";
    }
  }

  function updateHiddenSecurityPanel(dom, state) {
    const hasHidden = Boolean(state.vault.hidden);
    if (!hasHidden) {
      dom.secHiddenStatus.textContent =
        "Hidden Vault is not enabled. Enable it to store cryptographically isolated entries inside a nested encrypted envelope.";
      dom.btnSecHiddenEnable.classList.remove("hidden");
      dom.btnSecHiddenToggleLock.classList.add("hidden");
      dom.btnSecHiddenRotate.classList.add("hidden");
      return;
    }

    const modeDesc = state.vault.hidden.mode === "separate"
      ? "Separate Passphrase (cryptographic isolation)"
      : "Same as Main Vault Passphrase (re-auth gate)";
    const lockDesc = state.hiddenUnlocked ? "Unlocked in volatile RAM" : "Locked";
    dom.secHiddenStatus.textContent =
      "Hidden Vault is enabled (" + modeDesc + "). Status: " + lockDesc + ". Hidden keys are never saved to OS credential stores.";
    dom.btnSecHiddenEnable.classList.add("hidden");
    dom.btnSecHiddenToggleLock.classList.remove("hidden");
    dom.btnSecHiddenToggleLock.textContent = state.hiddenUnlocked
      ? "Lock Hidden Vault"
      : "Unlock Hidden Vault";
    dom.btnSecHiddenRotate.classList.remove("hidden");
  }

  function updateBackupTabButtons(dom, state) {
    const activeEntry = getActiveEntry(state);
    const canShareCurrent = Boolean(activeEntry && !activeEntry.deletedAt);
    const activePoolCount = Core.filterActiveEntries(getCurrentPool(state)).length;
    dom.btnShareCurrentAedit.disabled = !canShareCurrent;
    dom.btnShareSelectAedit.disabled = activePoolCount === 0;
  }

  function getSettingsTabButton(dom, tabName) {
    if (tabName === "backup") {
      return dom.tabSettingsBackup;
    }
    if (tabName === "security") {
      return dom.tabSettingsSecurity;
    }
    return dom.tabSettingsFormatting;
  }

  function setSettingsTab(dom, state, tabName, options = {}) {
    const resolved = SETTINGS_TABS.includes(tabName) ? tabName : "formatting";
    if (state.settingsTab === "security" && resolved !== "security") {
      scrubSecurityModalInputs(dom);
    }
    state.settingsTab = resolved;
    dom.modalSettings.dataset.settingsTab = resolved;

    for (const name of SETTINGS_TABS) {
      const btn = getSettingsTabButton(dom, name);
      const selected = name === resolved;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.setAttribute("tabindex", selected ? "0" : "-1");
    }

    if (resolved === "backup") {
      updateBackupTabButtons(dom, state);
    } else if (resolved === "security") {
      updateSessionStatusText(dom, state);
      updateHiddenSecurityPanel(dom, state);
    }

    if (options && options.focusTab) {
      getSettingsTabButton(dom, resolved).focus();
    }
  }

  function openSettingsModal(dom, state, initialTab = "formatting") {
    if (!state.unlocked || state.clearing || state.locking || state.closing) {
      return;
    }
    scrubSecurityModalInputs(dom);
    updateSessionStatusText(dom, state);
    updateHiddenSecurityPanel(dom, state);
    updateBackupTabButtons(dom, state);
    setSettingsTab(dom, state, initialTab);
    showModalSafe(dom.modalSettings);
  }

  // === Hidden Auth, Share & Restore Modal Views ===
  function syncHiddenAuthModalFields(dom, state) {
    const mode = state.hiddenAuthMode;
    const selectedLockMode = dom.hiddenLockMode.value;
    const currentHiddenMode = state.vault.hidden ? state.vault.hidden.mode : null;

    if (mode === "setup") {
      dom.hiddenAuthTitle.textContent = "Enable Hidden Vault";
      dom.hiddenModeWrap.classList.remove("hidden");
      dom.hiddenCurrentWrap.classList.add("hidden");
      dom.hiddenCurrent.required = false;
      dom.hiddenPassWrap.classList.remove("hidden");
      dom.hiddenPassphrase.required = true;
      dom.hiddenAuthSubmit.textContent = "Enable & Unlock";

      if (selectedLockMode === "separate") {
        dom.hiddenAuthDesc.textContent =
          "Create a dedicated passphrase for Hidden Vault entries. Hidden data is encrypted inside a separate AES-256-GCM envelope and keys never leave RAM.";
        dom.hiddenPassLabel.textContent = "Hidden Passphrase";
        dom.hiddenConfirmWrap.classList.remove("hidden");
        dom.hiddenConfirm.required = true;
      } else {
        dom.hiddenAuthDesc.textContent =
          "Re-enter your current master passphrase to enable Hidden Vault using Main Passphrase re-authentication.";
        dom.hiddenPassLabel.textContent = "Master Passphrase";
        dom.hiddenConfirmWrap.classList.add("hidden");
        dom.hiddenConfirm.required = false;
      }
      return;
    }

    if (mode === "unlock") {
      dom.hiddenAuthTitle.textContent = "Unlock Hidden Vault";
      dom.hiddenModeWrap.classList.add("hidden");
      dom.hiddenCurrentWrap.classList.add("hidden");
      dom.hiddenCurrent.required = false;
      dom.hiddenPassWrap.classList.remove("hidden");
      dom.hiddenPassphrase.required = true;
      dom.hiddenConfirmWrap.classList.add("hidden");
      dom.hiddenConfirm.required = false;
      dom.hiddenAuthSubmit.textContent = "Unlock Hidden Vault";

      if (currentHiddenMode === "main") {
        dom.hiddenAuthDesc.textContent =
          "Re-enter your master passphrase to unlock the Hidden Vault for this session (RAM-only).";
        dom.hiddenPassLabel.textContent = "Master Passphrase";
      } else {
        dom.hiddenAuthDesc.textContent =
          "Enter your Hidden Vault passphrase to decrypt hidden entries into volatile memory.";
        dom.hiddenPassLabel.textContent = "Hidden Passphrase";
      }
      return;
    }

    if (mode === "rotate") {
      dom.hiddenAuthTitle.textContent = "Change Hidden Passphrase / Mode";
      dom.hiddenModeWrap.classList.remove("hidden");
      dom.hiddenCurrentWrap.classList.remove("hidden");
      dom.hiddenCurrent.required = true;
      dom.hiddenCurrentLabel.textContent = currentHiddenMode === "main"
        ? "Current Master Passphrase"
        : "Current Hidden Passphrase";
      dom.hiddenAuthSubmit.textContent = "Re-encrypt Hidden Vault";

      if (selectedLockMode === "separate") {
        dom.hiddenAuthDesc.textContent =
          "Verify your current Hidden Vault passphrase and set a new independent Hidden Passphrase (fresh 16-byte salt).";
        dom.hiddenPassWrap.classList.remove("hidden");
        dom.hiddenPassphrase.required = true;
        dom.hiddenPassLabel.textContent = "New Hidden Passphrase";
        dom.hiddenConfirmWrap.classList.remove("hidden");
        dom.hiddenConfirm.required = true;
      } else {
        dom.hiddenAuthDesc.textContent = currentHiddenMode === "main"
          ? "Hidden Vault is already linked to your Master Passphrase. Choose Separate Passphrase above to isolate it with an independent key."
          : "Verify your current Hidden Passphrase and re-enter your Master Passphrase to switch Hidden Vault to Main Passphrase re-authentication.";
        dom.hiddenPassWrap.classList.toggle("hidden", currentHiddenMode === "main");
        dom.hiddenPassphrase.required = currentHiddenMode !== "main";
        dom.hiddenPassLabel.textContent = "Master Passphrase";
        dom.hiddenConfirmWrap.classList.add("hidden");
        dom.hiddenConfirm.required = false;
      }
    }
  }

  function openHiddenAuthModal(dom, state, mode) {
    if (!state.unlocked || state.clearing || state.locking || state.closing || state.hiddenBusy) {
      return;
    }
    if (dom.modalSettings.open) {
      dom.modalSettings.close();
    }
    scrubHiddenAuthModalInputs(dom, state);
    state.hiddenAuthMode = mode;
    if (mode === "setup" || mode === "rotate") {
      dom.hiddenLockMode.value = "separate";
    }
    syncHiddenAuthModalFields(dom, state);
    showModalSafe(dom.modalHiddenAuth);
    if (mode === "rotate") {
      dom.hiddenCurrent.focus();
    } else {
      dom.hiddenPassphrase.focus();
    }
  }

  function updateSharePickerCount(dom) {
    const boxes = dom.shareSelectList.querySelectorAll('input[type="checkbox"]');
    let checked = 0;
    boxes.forEach((cb) => {
      if (cb.checked) {
        checked++;
      }
    });
    dom.shareSelectCount.textContent = checked + " selected";
  }

  function renderSharePickerList(dom, entries, activeEntryId) {
    dom.shareSelectList.replaceChildren();
    for (const entry of entries) {
      const li = document.createElement("li");
      li.className = "share-picker-row";

      const label = document.createElement("label");
      label.className = "share-picker-label";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.value = entry.id;
      cb.checked = entry.id === activeEntryId;
      cb.addEventListener("change", () => updateSharePickerCount(dom));

      const titleSpan = document.createElement("span");
      titleSpan.className = "share-picker-title";
      titleSpan.textContent = entry.title.trim() || "Untitled " + Core.TYPE_LABELS[entry.type];

      label.appendChild(cb);
      label.appendChild(titleSpan);

      const badge = document.createElement("span");
      badge.className = "type-badge";
      badge.dataset.entryType = entry.type;
      badge.textContent = Core.TYPE_LABELS[entry.type];

      li.appendChild(label);
      li.appendChild(badge);
      dom.shareSelectList.appendChild(li);
    }
    updateSharePickerCount(dom);
  }

  function openShareModal(dom, state, mode, payload = null) {
    if (!state.unlocked || state.clearing || state.locking || state.closing) {
      return;
    }
    if (dom.modalSettings.open) {
      dom.modalSettings.close();
    }
    scrubShareModalInputs(dom, state);
    state.shareContext = { mode, payload };

    dom.shareQuickPanel.classList.add("hidden");
    dom.shareSelectWrap.classList.add("hidden");
    dom.shareCryptoForm.classList.add("hidden");
    dom.shareConfirmWrap.classList.add("hidden");
    dom.shareConfirm.required = false;

    if (mode === "quick") {
      const entry = payload;
      const name = entry.title.trim() || "Untitled " + Core.TYPE_LABELS[entry.type];
      dom.shareCryptoTitle.textContent = "Share Entry";
      dom.shareCryptoDesc.textContent = 'Choose how to share "' + name + '".';
      dom.shareQuickPanel.classList.remove("hidden");
      showModalSafe(dom.modalShareCrypto);
      dom.btnQuickShareAedit.focus();
      return;
    }

    if (mode === "export-fixed") {
      const entries = payload;
      const label = entries.length === 1
        ? '"' + (entries[0].title.trim() || "Untitled " + Core.TYPE_LABELS[entries[0].type]) + '"'
        : entries.length + " entries";
      dom.shareCryptoTitle.textContent = "Export Encrypted .aedit Share";
      dom.shareCryptoDesc.textContent =
        "Set an independent Share Passphrase (min 8 chars) to encrypt " + label + ". Only Aeditimus can decrypt and import it.";
      dom.sharePassLabel.textContent = "Share Passphrase";
      dom.shareConfirmWrap.classList.remove("hidden");
      dom.shareConfirm.required = true;
      dom.shareCryptoSubmit.textContent = "Export .aedit";
      dom.shareCryptoForm.classList.remove("hidden");
      showModalSafe(dom.modalShareCrypto);
      dom.sharePassphrase.focus();
      return;
    }

    if (mode === "export-select") {
      const entries = payload;
      dom.shareCryptoTitle.textContent = "Export Selected Entries (.aedit)";
      dom.shareCryptoDesc.textContent =
        "Select active entries and set an independent Share Passphrase (min 8 chars). Binned entries are excluded.";
      dom.shareSelectWrap.classList.remove("hidden");
      renderSharePickerList(dom, entries, state.activeEntryId);
      dom.sharePassLabel.textContent = "Share Passphrase";
      dom.shareConfirmWrap.classList.remove("hidden");
      dom.shareConfirm.required = true;
      dom.shareCryptoSubmit.textContent = "Export .aedit";
      dom.shareCryptoForm.classList.remove("hidden");
      showModalSafe(dom.modalShareCrypto);
      dom.sharePassphrase.focus();
      return;
    }

    if (mode === "import") {
      const targetName = isHiddenActiveMode(state) ? "Hidden Vault" : "Vault";
      dom.shareCryptoTitle.textContent = "Import Encrypted .aedit Share";
      dom.shareCryptoDesc.textContent =
        "Enter the Share Passphrase to decrypt and merge entries non-destructively into your " + targetName + ".";
      dom.sharePassLabel.textContent = "Share Passphrase";
      dom.shareCryptoSubmit.textContent = "Decrypt & Merge";
      dom.shareCryptoForm.classList.remove("hidden");
      showModalSafe(dom.modalShareCrypto);
      dom.sharePassphrase.focus();
    }
  }

  function openRestoreModal(dom, state, mode, preloadedEnvelope = null) {
    if (state.clearing || state.locking || state.closing) {
      return;
    }
    scrubRestoreModalInputs(dom, state);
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

    showModalSafe(dom.modalRestore);
    if (mode === "code") {
      dom.restoreCodeInput.focus();
    } else {
      dom.restorePassphrase.focus();
    }
  }

  // === Gate, Sidebar & Workspace Renderers ===
  function renderGate(dom, state, hasLocalFiles) {
    state.unlocked = false;
    dom.bootScreen.classList.add("hidden");
    dom.appShell.classList.add("hidden");
    dom.gateScreen.classList.remove("hidden");
    dom.gatePassphrase.value = "";
    dom.gateConfirm.value = "";
    resetPasswordToggles(dom.gateScreen);
    setAlert(dom.gateAlert, "");

    const backendInfo = Core.getSessionBackendInfo();
    if (backendInfo.supported) {
      dom.gateSessionRemember.disabled = false;
      dom.gateSessionLabel.textContent = "Stay unlocked for this session";
    } else {
      dom.gateSessionRemember.checked = false;
      dom.gateSessionRemember.disabled = true;
      dom.gateSessionLabel.textContent = "Session unlock unavailable on this platform";
    }

    const hasPrimary = Boolean(state.primaryEnvelope);
    const hasBak = Boolean(state.bakEnvelope);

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

  function renderSidebarNav(dom, state) {
    dom.appShell.dataset.viewMode = state.viewMode;

    const mainActiveCount = state.vault.entries.filter((e) => !e.deletedAt).length;
    const mainBinCount = state.vault.entries.filter((e) => Boolean(e.deletedAt)).length;
    dom.activeCountBadge.textContent = String(mainActiveCount);
    dom.binCountBadge.textContent = String(mainBinCount);

    const hasHidden = Boolean(state.vault.hidden);
    if (!hasHidden) {
      dom.btnOpenHidden.dataset.hiddenState = "unconfigured";
      dom.hiddenBtnLabel.textContent = "Hidden (Off)";
      dom.hiddenCountBadge.classList.add("hidden");
    } else if (!state.hiddenUnlocked) {
      dom.btnOpenHidden.dataset.hiddenState = "locked";
      dom.hiddenBtnLabel.textContent = "Hidden (Locked)";
      dom.hiddenCountBadge.classList.add("hidden");
    } else {
      const hiddenActiveCount = state.hiddenEntries.filter((e) => !e.deletedAt).length;
      const hiddenBinCount = state.hiddenEntries.filter((e) => Boolean(e.deletedAt)).length;
      dom.btnOpenHidden.dataset.hiddenState = "unlocked";
      dom.hiddenBtnLabel.textContent = "Hidden";
      dom.hiddenCountBadge.textContent = String(hiddenActiveCount);
      dom.hiddenCountBadge.classList.remove("hidden");
      dom.hiddenBinCount.textContent = String(hiddenBinCount);
    }

    const activeSelected = state.viewMode === "active";
    const hiddenSelected = state.viewMode === "hidden";
    const binSelected = state.viewMode === "bin";

    dom.btnOpenActive.classList.toggle("is-active", activeSelected);
    dom.btnOpenActive.setAttribute("aria-pressed", activeSelected ? "true" : "false");
    dom.btnOpenHidden.classList.toggle("is-active", hiddenSelected);
    dom.btnOpenHidden.setAttribute("aria-pressed", hiddenSelected ? "true" : "false");
    dom.btnOpenBin.classList.toggle("is-active", binSelected);
    dom.btnOpenBin.setAttribute("aria-pressed", binSelected ? "true" : "false");

    const inHidden = isHiddenActiveMode(state);
    const inBin = isCurrentViewBin(state);

    dom.hiddenSubbar.classList.toggle("hidden", !inHidden);
    dom.btnToggleHiddenBin.setAttribute("aria-pressed", inHidden && state.hiddenBinView ? "true" : "false");

    dom.binSubbar.classList.toggle("hidden", !inBin);
    if (inBin) {
      const currentBinCount = getVisiblePoolEntries(state).length;
      dom.binSubbarLabel.textContent = inHidden ? "Hidden Bin" : "Vault Bin";
      dom.btnEmptyBin.disabled = currentBinCount === 0;
    }

    dom.createBar.classList.toggle("hidden", inBin);

    if (inHidden) {
      dom.globalSearchLabel.textContent = state.hiddenBinView ? "Search Hidden Bin" : "Search Hidden Vault";
    } else if (binSelected) {
      dom.globalSearchLabel.textContent = "Search Bin";
    } else {
      dom.globalSearchLabel.textContent = "Search Vault";
    }
  }

  function renderSidebarFilters(dom, state) {
    const filterBtns = dom.typeFilters.querySelectorAll(".tab-btn");
    filterBtns.forEach((btn) => {
      const active = btn.dataset.filter === state.sidebarFilter;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function renderEntryList(dom, state, onSelectEntry) {
    dom.entryList.replaceChildren();
    const visiblePool = getVisiblePoolEntries(state);
    const filtered = visiblePool.filter((e) => {
      if (state.sidebarFilter !== "all" && e.type !== state.sidebarFilter) {
        return false;
      }
      return Core.entryMatchesSearch(e, state.searchQuery);
    });

    if (filtered.length === 0) {
      const li = document.createElement("li");
      li.className = "muted empty-hint meta-text";
      if (visiblePool.length === 0) {
        if (isCurrentViewBin(state)) {
          li.textContent = isHiddenActiveMode(state) ? "Hidden Bin is empty." : "Bin is empty.";
        } else if (isHiddenActiveMode(state)) {
          li.textContent = "No hidden entries yet.";
        } else {
          li.textContent = "No entries yet.";
        }
      } else {
        li.textContent = "No matches.";
      }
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

      if (entry.pinned && !entry.deletedAt) {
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
        if (typeof onSelectEntry === "function") {
          onSelectEntry(entry.id);
        }
      });

      li.appendChild(btn);
      dom.entryList.appendChild(li);
    }
  }

  function renderWatchlist(dom, state, entry, isReadOnly, onMutate) {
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
    dom.wlEmptyHint.textContent = isReadOnly
      ? "No titles in this binned watchlist."
      : "No titles yet. Add one above or use Bulk Paste Import.";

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
      statusBtn.disabled = isReadOnly;
      statusBtn.addEventListener("click", () => {
        if (isReadOnly) {
          return;
        }
        item.watched = !item.watched;
        if (typeof onMutate === "function") {
          onMutate(entry);
        }
        renderWatchlist(dom, state, entry, false, onMutate);
      });
      tdStatus.appendChild(statusBtn);

      const tdRemove = document.createElement("td");
      tdRemove.className = "wl-remove-cell";
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "icon-btn";
      rmBtn.textContent = "Remove";
      rmBtn.setAttribute("aria-label", "Remove " + item.title);
      rmBtn.disabled = isReadOnly;
      rmBtn.addEventListener("click", () => {
        if (isReadOnly) {
          return;
        }
        entry.items = entry.items.filter((r) => r.id !== item.id);
        if (typeof onMutate === "function") {
          onMutate(entry);
        }
        renderWatchlist(dom, state, entry, false, onMutate);
      });
      tdRemove.appendChild(rmBtn);

      tr.appendChild(tdTitle);
      tr.appendChild(tdYear);
      tr.appendChild(tdStatus);
      tr.appendChild(tdRemove);
      dom.wlTbody.appendChild(tr);
    }
  }

  function renderChecklist(dom, entry, isReadOnly, onMutate) {
    const total = entry.items.length;
    const doneCount = entry.items.filter((i) => i.done).length;
    const remaining = total - doneCount;
    dom.clStats.textContent = remaining + " remaining \u00b7 " + doneCount + " done";
    dom.btnClClearDone.disabled = isReadOnly || doneCount === 0;

    dom.clList.replaceChildren();
    dom.clEmptyHint.classList.toggle("hidden", total > 0);
    dom.clEmptyHint.textContent = isReadOnly ? "No items in this binned checklist." : "No items yet.";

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
      checkbox.disabled = isReadOnly;
      checkbox.addEventListener("change", () => {
        if (isReadOnly) {
          checkbox.checked = item.done;
          return;
        }
        item.done = checkbox.checked;
        if (typeof onMutate === "function") {
          onMutate(entry);
        }
        renderChecklist(dom, entry, false, onMutate);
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
      rmBtn.disabled = isReadOnly;
      rmBtn.addEventListener("click", () => {
        if (isReadOnly) {
          return;
        }
        entry.items = entry.items.filter((i) => i.id !== item.id);
        if (typeof onMutate === "function") {
          onMutate(entry);
        }
        renderChecklist(dom, entry, false, onMutate);
      });

      li.appendChild(label);
      li.appendChild(rmBtn);
      dom.clList.appendChild(li);
    }
  }

  function updateNoteStats(dom, text) {
    const trimmed = String(text || "").trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = String(text || "").length;
    dom.noteStats.textContent = words + " words \u00b7 " + chars + " chars";
  }

  function renderNote(dom, entry, isReadOnly) {
    dom.noteBody.value = entry.body;
    dom.noteBody.readOnly = isReadOnly;
    updateNoteStats(dom, entry.body);
  }

  function renderLetter(dom, entry, isReadOnly) {
    dom.letterDate.value = entry.date;
    dom.letterRecipient.value = entry.recipient;
    dom.letterSubject.value = entry.subject;
    dom.letterBody.value = entry.body;
    dom.letterSignoff.value = entry.signoff;
    dom.letterDate.readOnly = isReadOnly;
    dom.letterRecipient.readOnly = isReadOnly;
    dom.letterSubject.readOnly = isReadOnly;
    dom.letterBody.readOnly = isReadOnly;
    dom.letterSignoff.readOnly = isReadOnly;
  }

  function renderWorkspace(dom, state, onMutate) {
    const entry = getActiveEntry(state);
    const inBin = isCurrentViewBin(state);
    const inHidden = isHiddenActiveMode(state);

    if (!entry) {
      dom.emptyState.classList.remove("hidden");
      dom.entryEditor.classList.add("hidden");
      dom.entryEditor.dataset.readonly = "false";

      const visibleCount = getVisiblePoolEntries(state).length;
      if (inBin) {
        dom.emptyStateTitle.textContent = visibleCount === 0
          ? (inHidden ? "Hidden Bin is Empty" : "Bin is Empty")
          : (inHidden ? "Select a Binned Hidden Entry" : "Select a Binned Entry");
        dom.emptyStateDesc.textContent = inHidden
          ? "Binned hidden entries remain isolated inside the Hidden Vault as read-only until restored or deleted permanently."
          : "Entries moved to Bin appear here as read-only until you restore them or delete them permanently.";
        dom.emptyActions.classList.add("hidden");
      } else if (inHidden) {
        dom.emptyStateTitle.textContent = "Hidden Vault is Unlocked";
        dom.emptyStateDesc.textContent =
          "Create a new hidden entry, move one from your main vault, or import a .aedit share directly into Hidden Vault.";
        dom.emptyActions.classList.remove("hidden");
      } else {
        dom.emptyStateTitle.textContent = "Vault is Ready";
        dom.emptyStateDesc.textContent = "Select an entry on the left or create a new one.";
        dom.emptyActions.classList.remove("hidden");
      }
      return;
    }

    const isReadOnly = Boolean(entry.deletedAt);
    dom.emptyState.classList.add("hidden");
    dom.entryEditor.classList.remove("hidden");
    dom.entryEditor.dataset.readonly = isReadOnly ? "true" : "false";

    dom.readonlyBannerText.textContent = inHidden
      ? "In Hidden Bin — Restore to edit, or delete permanently."
      : "In Bin — Restore to edit, or delete permanently.";

    dom.entryTypeBadge.textContent = Core.TYPE_LABELS[entry.type];
    dom.entryTypeBadge.dataset.entryType = entry.type;
    dom.entryTitleInput.value = entry.title;
    dom.entryTitleInput.readOnly = isReadOnly;

    dom.btnTogglePin.textContent = entry.pinned ? "Unpin" : "Pin";
    dom.btnTogglePin.setAttribute("aria-pressed", entry.pinned ? "true" : "false");

    const canRelocate = (state.hiddenUnlocked || Boolean(state.vault.hidden)) && !isReadOnly;
    dom.btnMoveHidden.classList.toggle("hidden", !canRelocate);
    if (canRelocate) {
      dom.btnMoveHidden.textContent = inHidden ? "Move to Main Vault" : "Move to Hidden";
    }

    dom.viewWatchlist.classList.toggle("hidden", entry.type !== "watchlist");
    dom.viewChecklist.classList.toggle("hidden", entry.type !== "checklist");
    dom.viewNote.classList.toggle("hidden", entry.type !== "note");
    dom.viewLetter.classList.toggle("hidden", entry.type !== "letter");

    if (entry.type === "watchlist") {
      renderWatchlist(dom, state, entry, isReadOnly, onMutate);
    } else if (entry.type === "checklist") {
      renderChecklist(dom, entry, isReadOnly, onMutate);
    } else if (entry.type === "note") {
      renderNote(dom, entry, isReadOnly);
    } else if (entry.type === "letter") {
      renderLetter(dom, entry, isReadOnly);
    }
  }

  function renderAll(dom, state, callbacks = {}) {
    renderSidebarNav(dom, state);
    renderSidebarFilters(dom, state);
    renderEntryList(dom, state, callbacks.onSelectEntry);
    renderWorkspace(dom, state, callbacks.onMutate);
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

  async function printEntries(dom, entries) {
    clearPrintSheet(dom);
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
        clearPrintSheet(dom);
      }
    }
  }

  // === Runtime Integrity Seal Verification ===
  function verifyIntegrity() {
    if (!Object.isFrozen(AeditimusViews) || !Object.isFrozen(SETTINGS_TABS)) {
      return false;
    }
    const desc = Object.getOwnPropertyDescriptor(window, "AeditimusViews");
    if (!desc || desc.value !== AeditimusViews || desc.writable !== false || desc.configurable !== false) {
      return false;
    }
    if (computeStructuralSeal() !== EXPECTED_STRUCTURAL_SEAL) {
      return false;
    }
    if (
      SETTINGS_TABS.length !== 3 ||
      SETTINGS_TABS[0] !== "formatting" ||
      SETTINGS_TABS[1] !== "backup" ||
      SETTINGS_TABS[2] !== "security" ||
      VALID_SAVE_STATES.size !== 4
    ) {
      return false;
    }
    if (
      typeof AeditimusViews.createDomCache !== "function" ||
      typeof AeditimusViews.showToast !== "function" ||
      typeof AeditimusViews.applyFormatting !== "function" ||
      typeof AeditimusViews.openConfirm !== "function" ||
      typeof AeditimusViews.closeAllModals !== "function" ||
      typeof AeditimusViews.openSettingsModal !== "function" ||
      typeof AeditimusViews.setSettingsTab !== "function" ||
      typeof AeditimusViews.openHiddenAuthModal !== "function" ||
      typeof AeditimusViews.openShareModal !== "function" ||
      typeof AeditimusViews.openRestoreModal !== "function" ||
      typeof AeditimusViews.renderGate !== "function" ||
      typeof AeditimusViews.renderAll !== "function" ||
      typeof AeditimusViews.printEntries !== "function"
    ) {
      return false;
    }
    return true;
  }

  // === Immutable Module Export ===
  const AeditimusViews = Object.freeze({
    SETTINGS_TABS,
    SUPPORTS_POPOVER,
    verifyIntegrity,
    createDomCache,
    isHiddenActiveMode,
    isCurrentViewBin,
    getCurrentPool,
    getVisiblePoolEntries,
    getActiveEntry,
    setPasswordVisibility,
    resetPasswordToggles,
    showToast,
    setAlert,
    setSaveStatus,
    clearPrintSheet,
    scrubSecurityModalInputs,
    scrubHiddenAuthModalInputs,
    scrubShareModalInputs,
    scrubRestoreModalInputs,
    scrubEditorDom,
    openConfirm,
    resolveConfirm,
    closeAllModals,
    applyFormatting,
    updateSessionStatusText,
    updateHiddenSecurityPanel,
    updateBackupTabButtons,
    setSettingsTab,
    openSettingsModal,
    syncHiddenAuthModalFields,
    openHiddenAuthModal,
    updateSharePickerCount,
    renderSharePickerList,
    openShareModal,
    openRestoreModal,
    renderGate,
    renderSidebarNav,
    renderSidebarFilters,
    renderEntryList,
    renderWatchlist,
    renderChecklist,
    updateNoteStats,
    renderNote,
    renderLetter,
    renderWorkspace,
    renderAll,
    buildPrintDomForEntry,
    printEntries
  });

  Object.defineProperty(window, "AeditimusViews", {
    value: AeditimusViews,
    writable: false,
    configurable: false,
    enumerable: true
  });
})();