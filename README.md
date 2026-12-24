# Aeditimus

**Version:** `v2.0` (`2.0.0` SemVer / Windows PE) · **Documentation Revision:** `24/12/2026` · **License:** [GNU AGPL-3.0](LICENSE)

**Aeditimus** is a strictly offline, local-first, portable personal vault for **Windows 10/11 (x64)** and **Linux (x64)** built on Neutralinojs (`v6.11.0`) and system WebViews (Microsoft Edge WebView2 on Windows, WebKitGTK on Linux). It encrypts your watchlists, checklists, notes, and letters locally with Web Crypto **AES-256-GCM**—with zero accounts, zero cloud sync, zero telemetry, zero external network dependencies, and **0 MB idle RAM** when closed.

## Features

- **Blank Initial State**: Starts completely empty with zero preloaded entries or sample data.
- **Zero-Flash Resilient Startup & Low-Latency Launch**: Paints a clean `#boot-screen` surface while `bootVault()` concurrently resolves the session target hash and inspects local vault files via `Promise.all()` inside a `try / catch` resilience boundary—silently unlocking returning sessions without flashing the login gate and falling back cleanly to `#gate-screen` with a sanitized alert if an unexpected bridge or filesystem error occurs. Windows session credential interop uses in-memory `System.Reflection.Emit` P/Invoke (eliminating `Add-Type` / `csc.exe` runtime C# compilation latency and `%TEMP%` assembly writes) without expanding the minimal 11-method `nativeAllowList`.
- **Four Native Entry Types**:
  - **Watchlist**: Structured table with **All / Pending / Watched** filters, clickable status toggles with strikethrough styling, `tabular-nums` release years, live item counters, and **Bulk Paste Import** (`Title (Year)`, `Title - Year`, or bare `Title`, one per line).
  - **Checklist**: Quick item entry, check-off toggles, remaining/completed counts, and one-click **Clear Done**.
  - **Note**: Distraction-free prose editor with live word and character counts.
  - **Letter**: Structured correspondence view with Date, Recipient, Subject, Body, and Sign-off fields formatted for clean printing.
- **Move to Bin (Soft Delete Lifecycle)**: Replaces immediate permanent deletion in the main workspace with single-click non-destructive **Move to Bin**. A dedicated **Bin** view isolates **Restore**, **Delete Permanently**, and **Empty Bin** while gating entry creation, pinning, sharing, printing, and relocating until an entry is restored. Binned entries are read-only, excluded from main lists, main search, and unencrypted read-only exports, and preserved verbatim in lossless encrypted `.enc` / `AED1:` backups.
- **Hidden Vault (True Cryptographic Isolation)**: Optional nested encrypted section storing hidden entries strictly inside a separate domain-separated `AES-256-GCM` ciphertext envelope (`aeditimus-hidden-v1` AAD)—never in plaintext alongside main vault entries. Supports locking with either a **Separate Passphrase** (independent `600,000`-iteration `PBKDF2-HMAC-SHA256` key derivation and fresh 16-byte salt) or **Same as Main Vault Passphrase** (explicit re-authentication gate). Once enabled, active Main Vault entries show **Move to Hidden** even while Hidden Vault is locked (prompting to unlock Hidden Vault and completing the relocation automatically upon authentication). Completely isolated from main search, public Bin (binned hidden entries stay exclusively inside the unlocked Hidden Vault's own Bin), and Settings-level read-only exports, with volatile RAM-only unlock state that is never saved to OS credential stores.
- **Unified Settings & Two-Button Sidebar Footer**: Streamlines navigation into a locked 2-button sidebar footer (**Settings** + one-click **Lock**). Clicking **Settings** opens a compact, W3C WAI-ARIA APG horizontal-tabbed `<dialog>` organizing **Formatting**, **Backup & Share**, and **Security** controls without modal clutter.
- **Dual Share & Export Mode**: Adds opaque, domain-separated, passphrase-protected **`.aedit`** (`AEDS1:`) app-only encrypted shares for single or selected entries that external viewers cannot read and only Aeditimus can decrypt and merge non-destructively into an unlocked vault, alongside **unencrypted** portable read-only exports (`.html`, Print/PDF, `.md`, `.txt`) supporting both **All Active Entries** and **Current Entry Only** for phone or on-the-go viewing.
- **Organization & Search**: Instant local search across titles and entry contents (scoped strictly to the active workspace), entry-type filtering, and entry pinning (pinned items stay at the top, sorted by most recently updated).
- **Two-Theme Pure Polarity & WCAG 2.2 Accessibility**:
  - Strictly two built-in themes: **Dark** (`#000000` / `#FFFFFF`, default) and **Light** (`#FFFFFF` / `#000000`), enforcing pure polarity across 100% of text surfaces (zero washed-out grey text) enhanced with a balanced, opaque ghost-shade accent token system meeting WCAG 2.2 AAA text legibility (`> 18:1`), SC 1.4.11 non-text control contrast (`>= 3.0:1`), SC 2.4.13 non-inset `2px` focus rings (unclipped across segmented controls and tab rails), SC 1.4.1 non-color-only state semantics, and strict non-`'unsafe-inline'` CSP compliance via deterministic `data-*` attributes.
  - Live **Formatting** controls inside **Settings -> Formatting** for font family (System Sans with Windows + Linux fallbacks, Classic Serif, Monospace), font size (`14px`–`20px`), line height (`1.4` / `1.65` / `1.9`), content width (`640px` / `820px` / `1060px` / Full), and text alignment (`Left` / `Justify`).
  - Persistent **Show / Hide** visibility toggles on all passphrase inputs (replacing WebView2's vanishing `::-ms-reveal` control) that stay usable after blur and automatically re-mask on submit, modal close, lock, or Clear Data.
  - Built to WCAG 2.2 accessibility practices using native `<dialog>` modals, W3C WAI-ARIA APG horizontal tabs (`ArrowLeft`/`ArrowRight`/`Home`/`End` with roving `tabindex`), explicit `aria-pressed` and `aria-current` states, wrapped checkbox labels (SC 2.5.3), and top-layer `popover="manual"` notifications with WebKitGTK feature-detection fallback.
- **Permanent Vault Reset (Clear Data)**: Reachable anytime from **Settings -> Security** when unlocked and from the locked **Gate** screen whenever local vault files exist (hidden on a clean first-time Create Vault gate). Confirms destructively, deletes `aeditimus.enc`, `aeditimus.enc.bak`, and `aeditimus.enc.tmp`, actively verifies disk deletion, scrubs main and hidden volatile memory and DOM fields, resets formatting to **Dark** defaults on the fresh Create Vault gate, and clears the stored OS session credential.
- **Zero Idle Footprint**: Closing the window runs a bounded save flush (up to `2500 ms`), scrubs volatile main and hidden cryptographic state, and exits the process completely via `Neutralino.app.exit()`, leaving no background service or system tray icon running.

## Security & Architecture

| Layer | Implementation |
| --- | --- |
| **Cipher & Domain Separation** | Web Crypto API `AES-256-GCM` with a fresh random 96-bit (12-byte) IV on every write; domain-separated `additionalData` (AAD) for Hidden Vault (`aeditimus-hidden-v1`) and `.aedit` Shares (`aeditimus-share-v1`) |
| **Key Derivation** | `PBKDF2-HMAC-SHA256` (`600,000` iterations) with a 16-byte random salt (minimum 8-character passphrase; independent salt and derived key for separate-passphrase Hidden Vault and `.aedit` shares) |
| **Schema Migration** | `schemaVersion: 2` with 100% lossless automatic in-memory migration of `v1.0` (`schemaVersion: 1`) `.enc` vaults and `AED1:` Recovery Codes (`deletedAt: null`, `hidden: null`) and fail-closed rejection of malformed `hidden` structures |
| **Hidden Vault Isolation** | Nested `AES-256-GCM` ciphertext envelope (`vault.hidden.envelope`) with `aeditimus-hidden-v1` AAD; volatile RAM-only keys (never written to OS credential stores), serialized dirty re-encryption inside disk commits, flush-before-scrub on lock, unlock-on-move entry relocation, explicit confirmation gates before single-entry plaintext export or printing, and synchronized re-wrapping of `mode: "main"` envelopes during main passphrase rotation and unlocked backup restores |
| **Passphrase Rotation** | Constant-time SHA-256 key verification (`aeditimus-key-verifier-v1:` for main vault; `aeditimus-hidden-key-verifier-v1:` for separate Hidden Vault), fresh 16-byte salt derivation, and atomic disk commit before updating memory |
| **Atomic Persistence** | Serialized write queue: re-encrypts dirty Hidden Vault state if unlocked, snapshots healthy `aeditimus.enc` to `aeditimus.enc.bak`, writes full ciphertext to `aeditimus.enc.tmp`, then swaps into `aeditimus.enc` (with overwrite-copy fallback and best-effort non-fatal `aeditimus.enc.tmp` cleanup) |
| **Modular Frontend Architecture** | Strict three-script same-origin pipeline under `script-src 'self'`: `vault-core.js` (cryptography, persistence, OS session, exporters) -> `app-views.js` (frozen DOM cache, UI primitives, WAI-ARIA Settings tabs, renderers, print sheet) -> `app.js` (state, resilient zero-flash boot, lifecycle, crypto/CRUD/share controllers, event bindings) |
| **Crash Recovery** | Startup detects missing or unreadable `aeditimus.enc` and offers built-in `aeditimus.enc.bak` snapshot recovery without overwriting the healthy backup |
| **Permanent Reset (Clear Data)** | Re-entrancy-locked reset reachable from **Settings -> Security** (unlocked) and the locked **Gate** screen (when local vault files exist): cancels pending saves, removes `aeditimus.enc`, `aeditimus.enc.bak`, and `aeditimus.enc.tmp` through the persistence queue, actively verifies absence on disk, scrubs main and hidden memory/DOM, resets to Create Vault, and clears the OS session credential |
| **Multi-OS Session Unlock (Optional)** | Runtime `NL_OS` backend abstraction: **Windows** uses Windows Credential Manager (`CRED_PERSIST_SESSION`, target `local.offline.aeditimus:session:<hash>`) via `powershell.exe` + in-memory `System.Reflection.Emit` P/Invoke to `advapi32.dll`; **Linux** uses Secret Service (`libsecret` / `secret-tool`) via raw `stdIn` with zero CLI secret exposure; fails softly to interactive passphrase unlock when unavailable |
| **Sandbox Policy** | `tokenSecurity: "one-time"`, inspector and file logging disabled, `filesystemScopes` locked to `${NL_PATH}` and `${NL_OSHOMEPATH}`, `commandAllowList` restricted strictly to `["powershell.exe", "secret-tool"]`, minimal 11-method `nativeAllowList` (no `window.show`) |

- **No Backdoors or Recovery Service**: Forgotten master, hidden, or share passphrases cannot be recovered.
- **Windows Logon-Session Key Hygiene (`NL_OS === "Windows"`)**: When **Stay unlocked for this session** is enabled on Windows, secret material is passed exclusively via redirected `stdIn` JSON—never via command-line arguments or disk—to a compact PowerShell script that dynamically emits in-memory `System.Reflection.Emit` P/Invoke bindings (`TypeBuilder.DefineMethod` + `DllImportAttribute` with `SetLastError = true`) for `advapi32.dll` (`CredWriteW`, `CredReadW`, `CredDeleteW`, `CredFree`). It guards 64-bit pointer layout, explicitly zero-fills the entire 80-byte unmanaged x64 `CREDENTIALW` structure before field assignment, captures `Marshal.GetLastWin32Error()` immediately after every P/Invoke call, zeroizes managed and unmanaged secret buffers in `finally` blocks, enforces strict `OK` stdout verification on write/delete, keeps the UTF-16LE Base64 `-EncodedCommand` safely below `cmd.exe`'s 8,191-character ceiling (`MAX_PS_ENCODED_CHARS = 7800`), and fails softly to interactive passphrase unlock if host policy (such as PowerShell Constrained Language Mode or AppLocker) restricts dynamic emit. Windows `CRED_PERSIST_SESSION` credentials expire automatically on Windows sign-out or reboot, and can be wiped immediately via **Lock**, **Clear Session Credential**, or **Clear Data**.
- **Linux Secret Service Key Hygiene (`NL_OS === "Linux"`)**: On Linux, session credentials use bare `secret-tool` (`libsecret-tools`), transmitting the JSON session payload strictly via raw `stdIn` with **no trailing newline** (preventing `secret-tool` from storing a literal newline inside the secret) and validating the extracted target token strictly as either 12 lowercase hexadecimal characters (`[0-9a-f]{12}`) or the literal `default` (enforced via an ECMA-262 `\x24`-anchored full-string regex: `^(?:[0-9a-f]{12}|default)\x24`) prior to execution. Missing credentials (`exitCode === 1` with empty `stdOut` and `stdErr`) are cleanly separated from backend failures, and absence of `secret-tool` or a desktop keyring daemon degrades gracefully to interactive passphrase unlock. **Important Linux Persistence Note**: Unlike Windows `CRED_PERSIST_SESSION`, `secret-tool store` writes to your unlocked Linux desktop keyring, which may persist across system reboots until you click **Lock**, **Clear Session Credential**, or **Clear Data**.
- **Hidden Vault Keys Never Leave RAM**: Even when OS session unlock is enabled for the main vault, Hidden Vault keys and decrypted hidden entries stay strictly in volatile memory and are never persisted to Windows Credential Manager or Linux Secret Service.
- **`commandAllowList` & Windows Folder Hygiene**: `neutralino.config.json` restricts `commandAllowList` strictly to `["powershell.exe", "secret-tool"]` with zero shell interpreters (`cmd.exe`, `sh`, `bash`), paired with bare executable names in `vault-core.js` so Neutralinojs `v6.11.0`'s shell-quote tokenizer matches `argv[0]` literally without path-separator rejections (`NE_OS_CMDNALW`). Specifically on **Windows**, because Windows resolves bare `powershell.exe` from the application directory (`${NL_PATH}`) before searching `PATH`, place `Aeditimus.exe` in a dedicated writable folder free of untrusted executables.
- **Allowed Native APIs (`nativeAllowList`)**: `app.exit`, `clipboard.writeText`, `filesystem.copy`, `filesystem.move`, `filesystem.readFile`, `filesystem.remove`, `filesystem.writeFile`, `os.execCommand`, `os.showOpenDialog`, `os.showSaveDialog`, and `window.print`.

### Application Content Security Policy

Aeditimus enforces a strict non-`'unsafe-inline'` Content Security Policy across the application UI with zero inline `<script>`, zero inline `<style>`, and zero `element.style.*` mutations, loading classic same-origin scripts sequentially (`/js/neutralino.js`, `/vault-core.js`, `/app-views.js`, `/app.js`):

    default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'

## Runtime Integrity & Anti-Tamper Posture

- **Immutable Core & View Modules and Read-Only Validation Facades**: Both `window.AeditimusCore` (`vault-core.js`) and `window.AeditimusViews` (`app-views.js`) are exposed through `Object.freeze` and `Object.defineProperty` with `writable: false` and `configurable: false`. Internal schema validation sets (`INTERNAL_VALID_TYPES`, `INTERNAL_VALID_HIDDEN_MODES`, and `INTERNAL_VALID_FORMATTING`) stay private inside `vault-core.js`'s closure and are exposed exclusively via frozen read-only `Set`-compatible facades (`createReadOnlySetFacade`), preventing shallow-freeze `.add()`, `.delete()`, or `.clear()` tampering.
- **Fail-Closed v2.0 Structural Seal Enforcement**: `vault-core.js` computes a deterministic FNV-1a structural seal across all v2.0 storage, KDF, recovery-prefix, share-prefix, AAD, verifier-domain, schema-version, `MAX_PS_ENCODED_CHARS`, and validation constants exposed via `AeditimusCore.verifyIntegrity()`, alongside explicit checks for `PS_CRED_ENCODED.length <= 7800`, `VAULT_FILE === "aeditimus.enc"`, `RECOVERY_PREFIX === "AED1:"`, `SHARE_PREFIX === "AEDS1:"`, `SHARE_AAD === "aeditimus-share-v1"`, `HIDDEN_AAD === "aeditimus-hidden-v1"`, `KEY_VERIFIER_DOMAIN === "aeditimus-key-verifier-v1:"`, `HIDDEN_VERIFIER_DOMAIN === "aeditimus-hidden-key-verifier-v1:"`, `SCHEMA_VERSION === 2`, and core exported functions (`deriveKeyMaterial`, `encryptVaultEnvelope`, `decryptEnvelopeWithKey`, `encryptHiddenEnvelope`, `decryptHiddenEnvelope`, `buildSharePayload`, `decodeSharePayload`, `validateAndNormalizeVault`, `createPersistenceQueue`, and `clearVaultFiles`). `app-views.js` verifies `AeditimusCore` at load and exposes its own FNV-1a structural seal via `AeditimusViews.verifyIntegrity()` (validating frozen `SETTINGS_TABS`, `VALID_SAVE_STATES`, non-writable/non-configurable `window.AeditimusViews`, and core DOM/render/print exports). `app.js` executes fail-closed `assertRuntimeIntegrity()` (`assertCoreIntegrity()` + `assertViewsIntegrity()`) checks at bootstrap, vault boot, atomic commit, unlock/create, backup restore, passphrase rotation, Clear Data, Hidden Vault unlock/setup/rotation, and `.aedit` share encrypt/decrypt boundaries.
- **Cryptographic & Memory Hygiene Guards**: Passphrase verification uses constant-time byte comparison against domain-separated SHA-256 key verifiers; transient passphrase bytes, derived raw key buffers, plaintext buffers, and unmanaged Win32 credential buffers are explicitly zeroized in `finally` blocks.
- **Centralized Error Sanitization & Bounded UI Surfaces**: `formatRuntimeError` in `vault-core.js` maps `NE_OS_CMDNALW` cleanly, strips raw shell command echoes, `-EncodedCommand` Base64 payloads, long Base64 blobs, and control characters, and caps messages at `180` characters. Defensive `.toast` vertical bounds and wrapping in `styles.css` prevent runtime or credential errors from flooding the viewport or Settings status text.
- **Strict Schema & Resource-Exhaustion Guards**: All decrypted vault, hidden, and share payloads pass strict structural validation (`validateAndNormalizeVault` / `validateAndNormalizeEntry`) with duplicate entry and item ID neutralization (`allocateUniqueId`) and fail-closed `hidden` validation. External inputs enforce hard ceilings: `8 MB` maximum `AED1:` Recovery Code text length, `16 MB` decompression cap on `deflate-raw` streams, and `32 MB` maximum `.enc` and `.aedit` import file size.
- **UI State Isolation, Verified Wipe & Plaintext Scrubbing**: Locking (`lockVault`), Hidden locking (`lockHiddenVault` with mandatory flush-before-scrub), and permanent reset (`clearVaultData`) are re-entrancy-locked across `locking`, `clearing`, and `closing`, freeze UI shells via HTML `inert` during async transitions, cancel pending debounced saves, scrub all sensitive DOM inputs and state attributes (`#app-shell[data-view-mode]`, `#btn-open-hidden[data-hidden-state]`, sidebar section badges/subbars, and editor visibility), re-mask passphrase visibility toggles, clear in-memory main/hidden state and `#print-sheet` before async credential deletion, and clear rendered print DOM immediately after printing via the `window` `afterprint` lifecycle. Because Neutralinojs `NE_FS_REMVERR` does not distinguish missing files from locked or access-denied files, `clearVaultData` actively verifies post-deletion absence across `aeditimus.enc`, `aeditimus.enc.bak`, and `aeditimus.enc.tmp` before resetting to Create Vault.
- **Binary Identity & Build Hygiene**: `neutralino.config.json` disables the WebView DevTools inspector (`enableInspector: false`), disables runtime log files (`logging.enabled: false`, `writeToLogFile: false`), and declares explicit identity metadata (`applicationName`, `description`, `author`, `copyright`, `applicationIcon`, `version: "2.0.0"`) attributed to `Bruen Wayce` (`Copyright (c) 2026 Bruen Wayce`).

## Backup, Encrypted Sharing & Read-Only Exports

### App-Only Encrypted Shares (`.aedit` / `AEDS1:`)

- **Opaque App-Only Format**: Exported `.aedit` files contain strictly an opaque ASCII payload prefixed with `AEDS1:` followed by Base64url-encoded `deflate-raw` compressed `AES-256-GCM` ciphertext (`aeditimus-share-v1` AAD, fresh 12-byte IV, fresh 16-byte salt, `600,000`-iteration `PBKDF2-HMAC-SHA256`). Opening a `.aedit` file in a text editor or file viewer reveals zero JSON structure, zero entry titles, and zero metadata.
- **Independent Share Passphrase**: Exporting prompts for a dedicated **Share Passphrase** (minimum 8 characters) so sharing an entry with another Aeditimus user never exposes your master vault passphrase.
- **Single-Entry & Selective Bundles**: Share the active entry directly from the editor header (**Share -> Encrypted .aedit**) or select multiple active entries inside **Settings -> Backup & Share**. Filenames use deterministic ASCII slug sanitization (`aeditimus-share-<slug>-<date>.aedit`, stripping unsafe characters and guarding reserved Windows device names).
- **Non-Destructive Atomic Merge (Unlocked Vault Only)**: Importing a `.aedit` file is available strictly inside an unlocked vault (into Main Vault, or into Hidden Vault when initiated while unlocked inside Hidden Vault). Every imported entry is strictly validated, forced active (`deletedAt: null`), assigned fresh unique entry and nested-item IDs to prevent collisions, merged non-destructively, and committed atomically with full in-memory rollback if disk persistence fails (`32 MB` file cap / `16 MB` decompressed cap, with cross-drive `NE_FS_SCOPERR` file-picker fallback).

### Lossless Encrypted Vault Recovery (`.enc` & `AED1:`)

- **Recovery Codes (`AED1:`)**: Copies an `AES-256-GCM` encrypted, `deflate-raw` compressed, Base64url-encoded full vault string to your clipboard (`8 MB` input ceiling and `16 MB` decompression cap on restore), preserving binned entries and any configured Hidden Vault envelope verbatim.
- **Encrypted `.enc` Backups**: Export and import standalone `.enc` files (`32 MB` import ceiling) across Windows and Linux, including backups encrypted under a different passphrase than your currently unlocked vault. Existing `v1.0` (`schemaVersion: 1`) `.enc` files and `AED1:` Recovery Codes migrate automatically and losslessly to `schemaVersion: 2` on load.
- **Cross-Drive Sandbox Fallback**: If you export to or import from a path outside `${NL_PATH}` and `${NL_OSHOMEPATH}`, Aeditimus falls back to browser Blob download or a fresh-gesture WebView file picker for both `.enc` and `.aedit` files.

### Unencrypted Read-Only Copies (Phone / On-the-Go / Printing)

- **Scope Selection & Hidden Vault Boundary**: Inside **Settings -> Backup & Share**, you can export either **All Active Entries** or **Current Entry Only** from the Main Vault—binned entries and Hidden Vault entries are always excluded from Settings-level read-only exports. When you have unlocked the Hidden Vault and opened a hidden entry, the editor header's single-entry **Share** menu (`.html`, Print/PDF, `.md`, `.txt`) and **Print / PDF** button intentionally allow exporting or printing that single unlocked Hidden entry only after an explicit plaintext-export confirmation dialog.
- **Offline `.html`**: Self-contained zero-JavaScript HTML snapshot enforcing `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'` with pure `#000000`/`#FFFFFF` Dark default polarity, `@media (prefers-color-scheme: light)` pure `#FFFFFF`/`#000000` Light inversion with light native scrollbars, subtle opaque ghost borders, and a pure `#FFFFFF`/`#000000` ink-safe `@media print` stylesheet (`color-scheme: light !important;`).
- **Print / Save PDF**: Ink-safe pure black-on-white `@media print` layout excluding `#boot-screen`, `#gate-screen`, `#app-shell`, modals, and toasts; rendered print DOM is automatically cleared after printing.
- **Markdown (`.md`)** and **Plain Text (`.txt`)**: Clean portable exports with newline-sanitized table cells and list items.

> [!WARNING]
> Read-only exports (`.html`, PDF, `.md`, `.txt`) are **unencrypted**. Store and delete exported copies carefully. Use **`.aedit`** when sharing entries securely with another Aeditimus user.

## Explicit Non-Goals

Aeditimus is intentionally scoped to stay lean, auditable, and strictly offline. The following are out of scope by design:

- **Not a password manager** (no browser autofill, TOTP, or credential-vault workflows).
- **No native Android or iOS app** (phone viewing uses read-only offline exports).
- **No cloud sync, user accounts, or online services**.
- **No online movie/media lookup** (no TMDB/OMDb API calls and no bundled movie database).
- **No OCR, voice-to-text, or stylus/handwriting features**.

## Quick Start (Portable Releases)

### Windows 10/11 (x64)

1. Download `Aeditimus.exe` from the **Releases** page.
2. Place `Aeditimus.exe` in a dedicated writable folder of your choice free of untrusted executables (for example, `D:\Apps\Aeditimus\`).
3. Run `Aeditimus.exe` and create your master passphrase.

**Requirements:** Windows 10/11 (x64) with Microsoft Edge WebView2 Runtime (preinstalled on Windows 11).

> [!NOTE]
> Because `Aeditimus.exe` is an unsigned independent open-source binary, Windows SmartScreen may display a warning on first launch. You can inspect the full source code and build the executable yourself using the steps below.

### Linux (x64)

1. Download `Aeditimus-linux_x64` from the **Releases** page and place it in a dedicated writable folder (for example, `~/Apps/Aeditimus/`).
2. Mark the binary executable and launch it:

       chmod +x ~/Apps/Aeditimus/Aeditimus-linux_x64
       ~/Apps/Aeditimus/Aeditimus-linux_x64

**Requirements:** Linux x64 desktop environment with a system WebKitGTK runtime library (Neutralinojs `v6.11.0` dynamically resolves either `libwebkit2gtk-4.1-0` or `libwebkit2gtk-4.0-37` on Debian/Ubuntu, or the equivalent WebKitGTK package on Fedora/Arch). Optional session unlock uses `secret-tool` (`libsecret-tools`) paired with a running Secret Service desktop keyring; if unavailable, Aeditimus automatically falls back to passphrase-only mode.

Debian / Ubuntu runtime package install example:

    sudo apt install libwebkit2gtk-4.1-0 libsecret-tools

### Local Vault Files

Aeditimus stores your encrypted vault beside the executable (`${NL_PATH}`):

| File | Purpose |
| --- | --- |
| `aeditimus.enc` | Primary encrypted vault (`schemaVersion: 2`) |
| `aeditimus.enc.bak` | Automatic encrypted snapshot of the previous healthy save |
| `aeditimus.enc.tmp` | Temporary staging file used during atomic writes (removed via best-effort non-fatal `filesystem.remove` cleanup after overwrite-copy fallback, and deleted alongside `aeditimus.enc` and `aeditimus.enc.bak` by **Clear Data**) |

## Build From Source

### Prerequisites

- **Windows 10/11 (x64)** with Microsoft Edge WebView2 Runtime, OR **Linux (x64)** with WebKitGTK (`libwebkit2gtk-4.1-0` or `libwebkit2gtk-4.0-37`) and optional `libsecret-tools`
- [Node.js](https://nodejs.org/) (LTS `v26.15.1` or later 'Lithium' LTS required; includes the `17/12/2026` security patch for `CVE-2026-143945`)
- Neutralinojs CLI (`@neutralinojs/neu`)

Open a standard (non-Admin) terminal (`cmd` on Windows, or your shell on Linux) in the repository root and run the following steps.

#### 1. Ensure `LICENSE`, `.gitignore`, and the Exported `512x512` PNG Icon Exist

- Save the verbatim GNU AGPL-3.0 license text from [gnu.org/licenses/agpl-3.0.txt](https://www.gnu.org/licenses/agpl-3.0.txt) at `./LICENSE` (or initialize via GitHub's native GNU AGPL-3.0 template).
- Verify `.gitignore` in the repository root excludes `bin/`, `dist/`, `resources.neu`, `resources/js/neutralino.js`, `*.enc*`, and `*.aedit`.
- Keep the locked `512x512` `#000000`/`#FFFFFF` monochrome Vault Sanctuary vector master (`resources/icons/appIcon.svg`) and its exported `512x512` PNG (`resources/icons/appIcon.png`, required by `neutralino.config.json`) committed to Git so fresh clones build cleanly.

Reproducible `512x512` SVG-to-PNG conversion commands (if regenerating from `appIcon.svg` on a clean asset setup):

    inkscape resources/icons/appIcon.svg --export-type=png --export-width=512 --export-height=512 --export-filename=resources/icons/appIcon.png

ImageMagick fallback:

    magick -background "#000000" -density 384 resources/icons/appIcon.svg -resize 512x512 resources/icons/appIcon.png

Node.js one-liner via `sharp` (or `@resvg/resvg-js`):

    node -e "const sharp = require('sharp'); sharp('resources/icons/appIcon.svg', { density: 384 }).resize(512, 512).png().toFile('resources/icons/appIcon.png');"

#### 2. Install the Neutralinojs CLI

Install `@neutralinojs/neu` globally (or prefix every `neu` command below with `npx @neutralinojs/neu`):

    npm install -g @neutralinojs/neu

#### 3. Fetch Pinned Neutralinojs `v6.11.0` Runtime & Client Library

Downloads the pinned `v6.11.0` binaries and gitignored `resources/js/neutralino.js` (without global install: `npx @neutralinojs/neu update`):

    neu update

#### 4. Run Locally to Test

Launches Aeditimus directly from source (without global install: `npx @neutralinojs/neu run`):

    neu run

Before building a release, verify: resilient zero-flash `#boot-screen` startup on returning session unlock, Create Vault, `v1.0` -> `v2.0` lossless `.enc`/`AED1:` migration, all four entry types (Watchlist, Checklist, Note, Letter), **Move to Bin** / **Restore** / **Delete Permanently** / **Empty Bin** and strict Bin Mode gating, **Hidden Vault** setup/unlock/lock/passphrase rotation (both separate passphrase and main passphrase modes, unlock-on-move **Move to Hidden**, explicit single-entry plaintext export/print confirmation, and Hidden Bin isolation), the 2-button sidebar footer (**Settings** + **Lock**) and WAI-ARIA keyboard navigation across **Formatting**, **Backup & Share**, and **Security** tabs, `.aedit` encrypted single/multi-entry share export and non-destructive merge import, single-entry + whole-vault unencrypted read-only exports (`.html`, Print/PDF, `.md`, `.txt`), Dark (`#000000`/`#FFFFFF`) and Light (`#FFFFFF`/`#000000`) pure polarity and WCAG 2.2 focus rings, OS session unlock on Windows (`Reflection.Emit`) and Linux (`secret-tool`), Lock, and Clear Data.

#### 5. Build Standalone Portable Executables (Windows & Linux x64)

Injects all application resources directly into the platform binaries with no external `resources.neu` file and embeds icon and PE metadata (`applicationName`, `description`, `author`, `copyright`, `applicationIcon`, `version: "2.0.0"`) from `neutralino.config.json` (without global install: `npx @neutralinojs/neu build --embed-resources --clean`):

    neu build --embed-resources --clean

Generated standalone x64 executables:

- **Windows x64**: `dist\Aeditimus\Aeditimus-win_x64.exe` (rename to `Aeditimus.exe` for GitHub Releases `v2.0`).
- **Linux x64**: `dist/Aeditimus/Aeditimus-linux_x64` (run `chmod +x` before testing or packaging for GitHub Releases `v2.0`).

#### 6. Verify Windows Executable Metadata (and Optional PE Patching Fallback)

1. Copy the renamed `Aeditimus.exe` into a fresh folder before testing—Windows caches previous executable display names per file path in `MuiCache`, so running an updated binary from an older folder can show stale text.
2. Right-click `Aeditimus.exe` -> **Properties** -> **Details** and confirm **File description** reads `Aeditimus`, **Product name** reads `Aeditimus`, **File version** / **Product version** reads `2.0.0.0` (mapping to release `v2.0` / `neutralino.config.json` `"2.0.0"`), and **Copyright** reads `Copyright (c) 2026 Bruen Wayce`.
3. Launch `Aeditimus.exe` and confirm both **Task Manager** and the **Taskbar right-click menu** display `Aeditimus` (not `A Neutralinojs application`) alongside the Aeditimus icon.

**Fallback (only if an older `@neutralinojs/neu` CLI still leaves `A Neutralinojs application` in PE metadata):** Update the CLI with `npm install -g @neutralinojs/neu@latest` and re-run Step 5 as the primary supported fix. If manual PE resource patching is still required, prefer the actively maintained `resedit` ecosystem (`resedit` / `resedit-cli`); `electron/rcedit` was archived read-only on `06/04/2026`, though existing local `rcedit` installs can still patch the binary directly:

    rcedit "Aeditimus.exe" --set-version-string "FileDescription" "Aeditimus" --set-version-string "ProductName" "Aeditimus" --set-version-string "CompanyName" "Bruen Wayce" --set-version-string "LegalCopyright" "Copyright (c) 2026 Bruen Wayce" --set-file-version "2.0.0.0" --set-product-version "2.0.0.0"

## Project Structure

    .
    ├── .gitignore                  # Excludes Neutralinojs binaries, build artifacts, resources/js/neutralino.js, *.enc*, and *.aedit
    ├── LICENSE                     # GNU AGPL-3.0 (verbatim official text)
    ├── README.md                   # Project documentation, v2.0 security architecture, and Windows + Linux build guide
    ├── neutralino.config.json      # Neutralinojs v6.11.0 v2.0.0 identity metadata, window, CLI, and multi-OS sandbox config
    └── resources/
        ├── index.html              # Strict-CSP markup: #boot-screen, Bin view, Hidden Vault UI, Unified Settings, Share/Import modals
        ├── styles.css              # Pure B/W polarity, opaque ghost-shade tokens, boot/Bin/Hidden/Settings tabs, WCAG 2.2, print
        ├── vault-core.js           # Web Crypto, schema v2 migration, Hidden Vault, AEDS1 .aedit share, Reflection.Emit, Linux secret-tool
        ├── app-views.js            # Frozen DOM cache, popover toasts, WAI-ARIA Settings tabs, Gate/Workspace renderers & print sheet
        ├── app.js                  # State, resilient zero-flash boot, Bin lifecycle, Hidden Vault controller, Dual Share/Export & event wiring
        ├── icons/
        │   ├── appIcon.svg         # 512x512 pure #000000/#FFFFFF monochrome Vault Sanctuary vector master (locked)
        │   └── appIcon.png         # 512x512 exported PNG application icon from appIcon.svg (locked & committed to Git)
        └── js/
            └── neutralino.js       # Neutralinojs v6.11.0 client library (gitignored; fetched via neu update)

## License & Upstream Third-Party Notices

### Aeditimus License (GNU AGPL-3.0)

Aeditimus—including all authored Aeditimus source files and the combined `Aeditimus.exe` and `Aeditimus-linux_x64` executables distributed under Releases—is Copyright (c) 2026 **Bruen Wayce** and licensed strictly under the **GNU Affero General Public License v3.0 (GNU AGPL-3.0)**. See the [LICENSE](LICENSE) file in this repository for the complete terms.

### Upstream Third-Party Runtime Notices (Attribution Only)

The notices below apply exclusively to upstream third-party runtime components bundled when building or distributing Aeditimus release binaries. Retaining these upstream copyright and license notices is required by those upstream licenses and does **not** relicense Aeditimus itself away from GNU AGPL-3.0:

- **Neutralinojs** (runtime binary, CLI, and `neutralino.js` client library) — Copyright (c) 2021–2025 Neutralinojs and contributors. Released upstream by the Neutralinojs project under the **MIT License** (a permissive license compatible with inclusion inside a GNU AGPL-3.0 release provided upstream notices are retained).
- **Bundled Upstream C/C++ Libraries** — Official Neutralinojs runtime binaries incorporate upstream open-source libraries (including `webview`/WebView2/WebKitGTK bindings, `nlohmann/json`, `cpp-httplib`, `websocketpp`, Mbed TLS under Apache-2.0, `portable-file-dialogs`, `clip`, `asio`, `efsw`, `libtrashcan`, and `postject`) under their respective upstream permissive licenses.
- **Official Upstream Neutralinojs Repository & Full Upstream License Texts**: [github.com/neutralinojs/neutralinojs](https://github.com/neutralinojs/neutralinojs) · [Neutralinojs LICENSE](https://github.com/neutralinojs/neutralinojs/blob/main/LICENSE)