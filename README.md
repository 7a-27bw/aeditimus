# Aeditimus

**Version:** `v1.0` (`1.0.0` SemVer / Windows PE) · **Documentation Revision:** `21/12/2026` · **License:** [GNU AGPL-3.0](LICENSE)

**Aeditimus** is a strictly offline, local-first personal vault for Windows built on Neutralinojs (`v6.11.0`) and Microsoft Edge WebView2. It encrypts your watchlists, checklists, notes, and letters locally with Web Crypto **AES-256-GCM**—with zero accounts, zero cloud sync, zero telemetry, zero external network dependencies, and **0 MB idle RAM** when closed.

## Features

- **Blank Initial State**: Starts completely empty with zero preloaded entries or sample data.
- **Four Native Entry Types**:
  - **Watchlist**: Structured table with **All / Pending / Watched** filters, clickable status toggles with strikethrough styling, `tabular-nums` release years, live item counters, and **Bulk Paste Import** (`Title (Year)`, `Title - Year`, or bare `Title`, one per line).
  - **Checklist**: Quick item entry, check-off toggles, remaining/completed counts, and one-click **Clear Done**.
  - **Note**: Distraction-free prose editor with live word and character counts.
  - **Letter**: Structured correspondence view with Date, Recipient, Subject, Body, and Sign-off fields formatted for clean printing.
- **Organization & Search**: Instant local search across titles and entry contents, entry-type filtering, and entry pinning (pinned items stay at the top, sorted by most recently updated).
- **Two-Theme Pure Polarity & Accessibility**:
  - Strictly two built-in themes: **Dark** (`#000000` / `#FFFFFF`, default) and **Light** (`#FFFFFF` / `#000000`), enforcing pure polarity across 100% of text surfaces (zero washed-out grey text) enhanced with a balanced, opaque ghost-shade accent token system meeting WCAG 2.2 AAA text legibility (`> 18:1`), SC 1.4.11 non-text control contrast (`>= 3.0:1`), SC 2.4.13 non-inset `2px` focus appearance, SC 1.4.1 non-color-only semantics, and strict zero-inline-style CSP compliance via deterministic `data-*` attributes.
  - Live **Formatting** controls for font family (System Sans, Classic Serif, Monospace), font size (`14px`–`20px`), line height (`1.4` / `1.65` / `1.9`), content width (`640px` / `820px` / `1060px` / Full), and text alignment (`Left` / `Justify`).
  - Persistent **Show / Hide** visibility toggles on all passphrase inputs (replacing WebView2's vanishing `::-ms-reveal` control) that stay usable after blur and automatically re-mask on submit, modal close, lock, or Clear Data.
  - Built to WCAG 2.2 accessibility practices using native `<dialog>` modals, explicit `aria-pressed` and `aria-current` states, wrapped checkbox labels (SC 2.5.3), and top-layer `popover="manual"` notifications.
- **Permanent Vault Reset (Clear Data)**: Reachable anytime from **Passphrase & Session** when unlocked and from the locked **Gate** screen whenever local vault files exist (hidden on a clean first-time Create Vault gate). Confirms destructively, deletes `aeditimus.enc`, `aeditimus.enc.bak`, and `aeditimus.enc.tmp`, actively verifies disk deletion, scrubs memory and DOM fields, resets formatting to **Dark** defaults on the fresh Create Vault gate, and clears the Windows session credential.
- **Zero Idle Footprint**: Closing the window runs a bounded save flush (up to `2500 ms`) and exits the process completely via `Neutralino.app.exit()`, leaving no background service or system tray icon running.

## Security & Architecture

| Layer | Implementation |
| --- | --- |
| **Cipher** | Web Crypto API `AES-256-GCM` with a fresh random 96-bit (12-byte) IV on every write |
| **Key Derivation** | `PBKDF2-HMAC-SHA256` (`600,000` iterations) with a 16-byte random salt (minimum 8-character master passphrase) |
| **Passphrase Rotation** | Verifies current passphrase via constant-time SHA-256 key verifier (`aeditimus-key-verifier-v1:`), derives a fresh 16-byte salt, and commits re-encrypted disk state before updating memory |
| **Atomic Persistence** | Serialized write queue: snapshots healthy `aeditimus.enc` to `aeditimus.enc.bak`, writes full ciphertext to `aeditimus.enc.tmp`, then swaps into `aeditimus.enc` (with overwrite-copy fallback on Windows and best-effort non-fatal `aeditimus.enc.tmp` cleanup) |
| **Crash Recovery** | Startup detects missing or unreadable `aeditimus.enc` and offers built-in `aeditimus.enc.bak` snapshot recovery without overwriting the healthy backup |
| **Permanent Reset (Clear Data)** | Re-entrancy-locked reset reachable from **Passphrase & Session** (unlocked) and the locked **Gate** screen (when local vault files exist): cancels pending saves, removes `aeditimus.enc`, `aeditimus.enc.bak`, and `aeditimus.enc.tmp` through the persistence queue, actively verifies absence on disk, scrubs memory/DOM, resets to Create Vault, and clears the Windows session credential |
| **Session Unlock (Optional)** | Stores derived session key in Windows Credential Manager (`CRED_PERSIST_SESSION`, target `local.offline.aeditimus:session:<hash>`) via `powershell.exe` + Win32 `advapi32.dll` (`CredWriteW` / `CredReadW` / `CredDeleteW` / `CredFree`) using redirected `stdIn` JSON transport |
| **Sandbox Policy** | `tokenSecurity: "one-time"`, inspector and file logging disabled, `filesystemScopes` locked to `${NL_PATH}` and `${NL_OSHOMEPATH}`, `commandAllowList` restricted to `powershell.exe`, minimal 11-method `nativeAllowList` |

- **No Backdoors or Recovery Service**: Forgotten master passphrases cannot be recovered.
- **Windows Logon-Session Key Hygiene**: When **Stay unlocked for this Windows logon session** is enabled, secret material is passed exclusively via redirected child-process standard input (`stdIn` JSON)—never via command-line arguments or disk—and zeroized in both managed and unmanaged memory buffers. Session credentials expire automatically on Windows sign-out or reboot, and can be wiped immediately via **Lock**, **Clear Windows Session Credential**, or **Clear Data**.
- **PowerShell `commandAllowList` Scope**: `neutralino.config.json` restricts `commandAllowList` strictly to `powershell.exe`, paired with bare `powershell.exe` invocation in `vault-core.js` so Neutralinojs `v6.11.0`'s shell-quote tokenizer matches `argv[0]` literally without Windows path-separator rejections (`NE_OS_CMDNALW`). The compact script keeps the UTF-16LE Base64 `-EncodedCommand` payload well below `cmd.exe`'s 8,191-character command-line ceiling, reads redirected `stdIn` JSON via PowerShell's `$input` stream (with `[Console]::In.ReadToEnd()` fallback), binds `CredFree` with an explicit `EntryPoint="CredFree"` P/Invoke attribute, exits non-zero on empty `stdIn` (`exit 3`) or unrecognized actions (`exit 4`), and enforces strict `OK` response verification in `writeSessionCredential` and `deleteSessionCredential` so silent no-ops cannot succeed. Because Windows resolves bare `powershell.exe` from the application directory (`${NL_PATH}`) before searching `PATH`, place `Aeditimus.exe` in a dedicated writable folder free of untrusted executables.
- **Allowed Native APIs (`nativeAllowList`)**: `app.exit`, `clipboard.writeText`, `filesystem.copy`, `filesystem.move`, `filesystem.readFile`, `filesystem.remove`, `filesystem.writeFile`, `os.execCommand`, `os.showOpenDialog`, `os.showSaveDialog`, and `window.print`.

### Application Content Security Policy

Aeditimus enforces a strict non-`'unsafe-inline'` Content Security Policy across the application UI:

    default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'

## Runtime Integrity & Anti-Tamper Posture

- **Immutable Core Module & Read-Only Validation Facades**: `window.AeditimusCore` is exposed through `Object.freeze` and `Object.defineProperty` with `writable: false` and `configurable: false`. Internal schema validation sets (`INTERNAL_VALID_TYPES` and `INTERNAL_VALID_FORMATTING`) stay private inside the module closure and are exposed exclusively via frozen read-only `Set`-compatible facades (`createReadOnlySetFacade`), preventing shallow-freeze `.add()`, `.delete()`, or `.clear()` tampering.
- **Fail-Closed Structural Seal Enforcement**: `vault-core.js` computes a deterministic FNV-1a structural seal across critical storage, KDF, recovery-prefix, and validation constants exposed via `AeditimusCore.verifyIntegrity()`, alongside explicit literal checks for `window.AeditimusCore`, `VAULT_FILE === "aeditimus.enc"`, `RECOVERY_PREFIX === "AED1:"`, and `KEY_VERIFIER_DOMAIN === "aeditimus-key-verifier-v1:"`. `app.js` executes fail-closed `assertCoreIntegrity()` checks at bootstrap, vault boot, atomic persistence commit, unlock/create, backup restore, passphrase rotation, and Clear Data boundaries, halting execution before touching disk or credentials if `window.AeditimusCore` is tampered with or unfrozen.
- **Cryptographic & Memory Hygiene Guards**: Passphrase verification uses constant-time byte comparison against a domain-separated SHA-256 key verifier; transient passphrase bytes, derived raw key buffers, plaintext buffers, and Win32 credential memory buffers are explicitly zeroized in `finally` blocks.
- **Centralized Error Sanitization & Bounded UI Surfaces**: `formatRuntimeError` in `vault-core.js` maps `NE_OS_CMDNALW` cleanly, strips raw shell command echoes, `-EncodedCommand` Base64 payloads, long Base64 blobs, and control characters, and caps messages at `180` characters. Defensive `.toast` vertical bounds and wrapping in `styles.css` prevent runtime or credential errors from flooding the viewport or `Passphrase & Session` status text.
- **Strict Schema & Resource-Exhaustion Guards**: All decrypted payloads pass strict structural validation (`validateAndNormalizeVault`) with duplicate entry and item ID neutralization (`allocateUniqueId`). External inputs enforce hard ceilings: `8 MB` maximum `AED1:` Recovery Code text length, `16 MB` decompression cap on `deflate-raw` streams, and `32 MB` maximum `.enc` import file size.
- **UI State Isolation, Verified Wipe & Plaintext Scrubbing**: Both manual locking (`lockVault`) and permanent reset (`clearVaultData`) are re-entrancy-locked across `locking`, `clearing`, and `closing`, freeze UI shells via HTML `inert` during async transitions, cancel pending debounced saves, scrub all sensitive DOM inputs, re-mask passphrase visibility toggles, clear in-memory state and `#print-sheet` before async credential deletion, and clear rendered print DOM immediately after printing via the `window` `afterprint` lifecycle. Because Neutralinojs `NE_FS_REMVERR` does not distinguish missing files from locked or access-denied files, `clearVaultData` actively verifies post-deletion absence across `aeditimus.enc`, `aeditimus.enc.bak`, and `aeditimus.enc.tmp` before resetting to Create Vault, resyncing disk state and surfacing a sanitized error if any file remains.
- **Binary Identity & Build Hygiene**: `neutralino.config.json` disables the WebView DevTools inspector (`enableInspector: false`), disables runtime log files (`logging.enabled: false`, `writeToLogFile: false`), and declares explicit Windows PE identity metadata (`applicationName`, `description`, `author`, `copyright`, `applicationIcon`, `version`) attributed to `Bruen Wayce` (`Copyright (c) 2026 Bruen Wayce`). Release builds should be verified in a fresh folder to avoid stale Windows `MuiCache` entries and confirm proper `File description`, `Product name`, and `Copyright` branding.

## Backup, Recovery & Read-Only Exports

### Lossless Encrypted Backups (Windows Recovery)

- **Recovery Codes (`AED1:`)**: Copies an `AES-256-GCM` encrypted, `deflate-raw` compressed, Base64url-encoded vault string to your clipboard (`8 MB` input ceiling and `16 MB` decompression cap on restore). Recovery codes enforce a clean break on the `AED1:` prefix; older pre-rebrand recovery code prefixes are intentionally incompatible.
- **Encrypted `.enc` Backups**: Export and import standalone `.enc` files (`32 MB` import ceiling). Restoring a backup supports files encrypted under a different passphrase than your currently unlocked vault. Because `.enc` files use a brand-agnostic `AES-256-GCM` JSON envelope (`v: 1`, `schemaVersion: 1`), legacy `.enc` backups remain directly importable, and any legacy palette values automatically normalize to **Dark** (`dark`) during validation.
- **Cross-Drive Sandbox Fallback**: If you export to or import from a drive outside `${NL_PATH}` and `${NL_OSHOMEPATH}`, Aeditimus falls back to browser Blob download or a fresh-gesture WebView file picker.

### Read-Only Copies (Android / iPhone / Printing)

- **Offline `.html`**: Self-contained zero-JavaScript HTML snapshot enforcing `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'` with pure `#000000`/`#FFFFFF` Dark default polarity, `@media (prefers-color-scheme: light)` pure `#FFFFFF`/`#000000` Light inversion with light native scrollbars, subtle opaque ghost borders, and a pure `#FFFFFF`/`#000000` ink-safe `@media print` stylesheet (`color-scheme: light !important;`).
- **Print / Save PDF**: Ink-safe pure black-on-white `@media print` layout with zero tinted ghost fills or shadows; rendered print DOM is automatically cleared after printing.
- **Markdown (`.md`)** and **Plain Text (`.txt`)**: Clean portable exports of all vault entries with newline-sanitized table cells and list items.

> [!WARNING]
> Read-only exports (`.html`, PDF, `.md`, `.txt`) are **unencrypted**. Store and delete exported copies carefully.

## Explicit Non-Goals

Aeditimus is intentionally scoped to stay lean, auditable, and strictly offline. The following are out of scope by design:

- **Not a password manager** (no browser autofill, TOTP, or credential-vault workflows).
- **No native Android or iOS app** (phone viewing uses read-only offline exports).
- **No cloud sync, user accounts, or online services**.
- **No online movie/media lookup** (no TMDB/OMDb API calls and no bundled movie database).
- **No OCR, voice-to-text, or stylus/handwriting features**.

## Quick Start (Portable Windows Release)

1. Download `Aeditimus.exe` from the **Releases** page.
2. Place `Aeditimus.exe` in a dedicated writable folder of your choice (for example, `D:\Apps\Aeditimus\`).
3. Run `Aeditimus.exe` and create your master passphrase.

**Requirements:** Windows 10/11 (x64) with Microsoft Edge WebView2 Runtime (preinstalled on Windows 11).

### Local Vault Files

Aeditimus stores your encrypted vault beside `Aeditimus.exe`:

| File | Purpose |
| --- | --- |
| `aeditimus.enc` | Primary encrypted vault |
| `aeditimus.enc.bak` | Automatic encrypted snapshot of the previous healthy save |
| `aeditimus.enc.tmp` | Temporary staging file used during atomic writes (removed via best-effort non-fatal `filesystem.remove` cleanup after overwrite-copy fallback on Windows, and deleted alongside `aeditimus.enc` and `aeditimus.enc.bak` by **Clear Data**) |

> [!NOTE]
> Because `Aeditimus.exe` is an unsigned independent open-source binary, Windows SmartScreen may display a warning on first launch. You can inspect the full source code and build the executable yourself using the steps below.

## Build From Source

### Prerequisites

- Windows 10/11 (x64) with Microsoft Edge WebView2 Runtime
- [Node.js](https://nodejs.org/) (LTS `v26.15.1` or later 'Lithium' LTS required; includes the `17/12/2026` security patch for `CVE-2026-143945`)
- Neutralinojs CLI (`@neutralinojs/neu`)

Open a standard (non-Admin) Command Prompt (`cmd`) in the repository root and run the following steps.

#### 1. Ensure `LICENSE`, `.gitignore`, and the Exported `512x512` PNG Icon Exist

- Save the verbatim GNU AGPL-3.0 license text from [gnu.org/licenses/agpl-3.0.txt](https://www.gnu.org/licenses/agpl-3.0.txt) at `./LICENSE` (or initialize via GitHub's native GNU AGPL-3.0 template).
- Verify `.gitignore` in the repository root excludes `bin/`, `dist/`, `resources.neu`, `resources/js/neutralino.js`, and `*.enc*`.
- Export the locked `512x512` `#000000`/`#FFFFFF` monochrome Vault Sanctuary vector master (`resources/icons/appIcon.svg`) to a `512x512` PNG at `resources/icons/appIcon.png` (required by `neutralino.config.json`) and **commit `resources/icons/appIcon.png` to Git alongside `resources/icons/appIcon.svg`** so fresh clones build cleanly. The full-bleed `#000000` background with `#FFFFFF` emblem (`21.0:1` internal contrast) intentionally preserves crisp edge definition across both light and dark Windows taskbars.

Reproducible `512x512` SVG-to-PNG conversion commands (choose any one):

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

Before building a release, verify: Create Vault, all four entry types (Watchlist, Checklist, Note, Letter), Dark (`#000000`/`#FFFFFF`) and Light (`#FFFFFF`/`#000000`) theme switching, pure text polarity (zero grey text), balanced opaque ghost accents, WCAG non-inset focus visibility, locked monochrome logo alignment and crispness on both themes, Print/PDF ink-safety, Offline `.html` light/dark readability and scrollbars, `AED1:` and `.enc` backup/recovery, passphrase rotation, Lock, and Clear Data.

#### 5. Build the Standalone Portable Windows Executable

Injects all application resources directly into the platform binaries with no external `resources.neu` file and embeds Windows icon and PE metadata (`applicationName`, `description`, `author`, `copyright`, `applicationIcon`, `version`) from `neutralino.config.json` (without global install: `npx @neutralinojs/neu build --embed-resources --clean`):

    neu build --embed-resources --clean

The standalone Windows x64 executable is generated at `dist\Aeditimus\Aeditimus-win_x64.exe`. For GitHub Releases (`v1.0`), rename `dist\Aeditimus\Aeditimus-win_x64.exe` to `Aeditimus.exe` and upload only that standalone Windows binary.

#### 6. Verify Windows Executable Metadata (and Optional PE Patching Fallback)

1. Copy the renamed `Aeditimus.exe` into a fresh folder before testing—Windows caches previous executable display names per file path in `MuiCache`, so running an updated binary from an older folder can show stale text.
2. Right-click `Aeditimus.exe` -> **Properties** -> **Details** and confirm **File description** reads `Aeditimus`, **Product name** reads `Aeditimus`, **File version** / **Product version** reads `1.0.0.0` (mapping to release `v1.0` / `neutralino.config.json` `"1.0.0"`), and **Copyright** reads `Copyright (c) 2026 Bruen Wayce`.
3. Launch `Aeditimus.exe` and confirm both **Task Manager** and the **Taskbar right-click menu** display `Aeditimus` (not `A Neutralinojs application`) alongside the Aeditimus icon.

**Fallback (only if an older `@neutralinojs/neu` CLI still leaves `A Neutralinojs application` in PE metadata):** Update the CLI with `npm install -g @neutralinojs/neu@latest` and re-run Step 5 as the primary supported fix. If manual PE resource patching is still required, prefer the actively maintained `resedit` ecosystem (`resedit` / `resedit-cli`); `electron/rcedit` was archived read-only on `06/04/2026`, though existing local `rcedit` installs can still patch the binary directly:

    rcedit "Aeditimus.exe" --set-version-string "FileDescription" "Aeditimus" --set-version-string "ProductName" "Aeditimus" --set-version-string "CompanyName" "Bruen Wayce" --set-version-string "LegalCopyright" "Copyright (c) 2026 Bruen Wayce" --set-file-version "1.0.0.0" --set-product-version "1.0.0.0"

## Project Structure

    .
    ├── .gitignore                  # Excludes Neutralinojs binaries, build artifacts, resources/js/neutralino.js, and *.enc*
    ├── LICENSE                     # GNU AGPL-3.0 (verbatim official text)
    ├── README.md                   # Project documentation, 2-theme architecture, and build/release guide
    ├── neutralino.config.json      # Neutralinojs v6.11.0 identity metadata, window, CLI, and sandbox config
    └── resources/
        ├── index.html              # Strict-CSP markup, 2-theme selector, deterministic data-* defaults, logo & favicon
        ├── styles.css              # Pure B/W polarity, opaque ghost-shade tokens, WCAG 2.2, responsive & print styles
        ├── vault-core.js           # Web Crypto, AED1: codes, integrity seal, atomic queue, WinCred, 2 palettes, exports
        ├── app.js                  # UI controller, DOM rendering, data-* hooks, integrity guards, events, lifecycle
        ├── icons/
        │   ├── appIcon.svg         # 512x512 pure #000000/#FFFFFF monochrome Vault Sanctuary vector master
        │   └── appIcon.png         # 512x512 exported PNG application icon from appIcon.svg (committed to Git)
        └── js/
            └── neutralino.js       # Neutralinojs v6.11.0 client library (gitignored; fetched via neu update)

## License & Upstream Third-Party Notices

### Aeditimus License (GNU AGPL-3.0)

Aeditimus—including all authored Aeditimus source files and the combined `Aeditimus.exe` executable distributed under Releases—is Copyright (c) 2026 **Bruen Wayce** and licensed strictly under the **GNU Affero General Public License v3.0 (GNU AGPL-3.0)**. See the [LICENSE](LICENSE) file in this repository for the complete terms.

### Upstream Third-Party Runtime Notices (Attribution Only)

The notices below apply exclusively to upstream third-party runtime components bundled when building or distributing `Aeditimus.exe`. Retaining these upstream copyright and license notices is required by those upstream licenses and does **not** relicense Aeditimus itself away from GNU AGPL-3.0:

- **Neutralinojs** (runtime binary, CLI, and `neutralino.js` client library) — Copyright (c) 2021–2025 Neutralinojs and contributors. Released upstream by the Neutralinojs project under the **MIT License** (a permissive license compatible with inclusion inside a GNU AGPL-3.0 release provided upstream notices are retained).
- **Bundled Upstream C/C++ Libraries** — Official Neutralinojs runtime binaries incorporate upstream open-source libraries (including `webview`/WebView2 bindings, `nlohmann/json`, `cpp-httplib`, `websocketpp`, Mbed TLS under Apache-2.0, `portable-file-dialogs`, `clip`, `asio`, `efsw`, `libtrashcan`, and `postject`) under their respective upstream permissive licenses.
- **Official Upstream Neutralinojs Repository & Full Upstream License Texts**: [github.com/neutralinojs/neutralinojs](https://github.com/neutralinojs/neutralinojs) · [Neutralinojs LICENSE](https://github.com/neutralinojs/neutralinojs/blob/main/LICENSE)