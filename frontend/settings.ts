import {
    type ArchFolderMapping,
    foldersFromModelList,
    normalizeMappings,
    setArchFolderMappings,
} from "./archFolders";
import { initArchPickers, renderArchPicker } from "./archPicker";
import { initBatchCompare } from "./batchCompare";
import { initCompareShortcuts } from "./compareShortcuts";
import { escapeAttr, escapeHtml } from "./escape";
import { initKeyboardNavigation } from "./keyboardNavigation";
import {
    DEFAULT_METADATA_COLUMN_MIN_WIDTH,
    MAX_METADATA_COLUMN_WIDTH,
    MIN_METADATA_COLUMN_WIDTH,
    setMetadataColumnMinWidth,
    validMetadataColumnWidth,
} from "./metadataColumnWidth";

type MiniMaxImageTextEncoder = "32b" | "8b" | "4b";

interface WhatTheDuckSettingsResponse {
    success: boolean;
    keyboardNavigationEnabled?: boolean;
    trimPromptVariables?: boolean;
    normalizeOutputFilenames?: boolean;
    metadataColumnMinWidth?: number;
    miniMaxImageTextEncoder?: MiniMaxImageTextEncoder;
    clipProjInstalled?: boolean;
    clipboardPathFrom?: string;
    clipboardPathTo?: string;
    serverRootPath?: string;
    archFolderMappings?: unknown;
    architectures?: string[];
    error?: string;
}

export interface SettingsFormState {
    keyboardNavigationEnabled: boolean;
    trimPromptVariables: boolean;
    normalizeOutputFilenames?: boolean;
    metadataColumnMinWidth?: number;
    miniMaxImageTextEncoder?: MiniMaxImageTextEncoder;
    archFolderMappings: ArchFolderMapping[];
    clipboardPathFrom: string;
    clipboardPathTo: string;
    /** Swarm's own base path, if the server has reported it yet. */
    serverRootPath?: string;
}

const STATUS_TIMEOUT_MS = 5000;
const CLIP_PROJ_INSTALL_ID = "whattheduck-install-clipproj";

/** Stand-in shown for the Server Path Prefix before the server reports its base path. */
export const SERVER_PATH_PLACEHOLDER_FALLBACK = "/path/to/SwarmUI";

/**
 * What to show in the empty Server Path Prefix box: Swarm's own base path, since
 * the dumps live under it and it's the prefix a container maps away.
 */
export const serverPathPlaceholder = (serverRootPath?: string): string =>
    serverRootPath?.trim() || SERVER_PATH_PLACEHOLDER_FALLBACK;

// --- Pure helpers (no I/O; directly unit-testable) ---------------------------

/** Option lists for the three dropdowns in a mapping row. */
export interface ArchRowOptions {
    architectures: string[];
    checkpointFolders: string[];
    loraFolders: string[];
}

/**
 * A SwarmUI-styled dropdown for one mapping-row field. The empty-value option
 * means "not set"; a current value missing from the option list is injected
 * so saved settings always round-trip.
 */
export const renderMappingSelect = (
    className: string,
    placeholder: string,
    options: string[],
    value: string,
): string => {
    const withValue =
        value && !options.includes(value) ? [...options, value] : options;
    const optionsHtml = withValue
        .map(
            (opt) =>
                `<option value="${escapeAttr(opt)}"${opt === value ? " selected" : ""}>${escapeHtml(opt)}</option>`,
        )
        .join("");
    return `<select class="auto-dropdown ${className}" autocomplete="off"><option value="">${escapeHtml(placeholder)}</option>${optionsHtml}</select>`;
};

/** One editable architectures-to-folder mapping row. */
export const renderArchMappingRow = (
    mapping: ArchFolderMapping,
    options: ArchRowOptions,
): string => `
            <tr class="whattheduck-arch-row" data-wtd-arch-row>
                <td data-label="Architectures">${renderArchPicker(mapping.architectures, options.architectures)}</td>
                <td data-label="Base folder">
                    <select class="auto-dropdown wtd-arch-base" aria-label="Checkpoint base folder">
                        <option value="Stable-Diffusion"${mapping.baseFolder === "Stable-Diffusion" ? " selected" : ""}>Stable-Diffusion</option>
                        <option value="diffusion_models"${mapping.baseFolder === "diffusion_models" ? " selected" : ""}>diffusion_models</option>
                    </select>
                </td>
                <td data-label="Checkpoint folder">${renderMappingSelect("wtd-arch-checkpoint", "(No checkpoint folder)", options.checkpointFolders, mapping.checkpointFolder)}</td>
                <td data-label="LoRA folder">${renderMappingSelect("wtd-arch-lora", "(No LoRA folder)", options.loraFolders, mapping.loraFolder)}</td>
                <td class="wtd-arch-remove-cell"><button type="button" class="basic-button wtd-arch-remove" title="Remove this mapping">✕</button></td>
            </tr>`;

/** All mapping rows for the Model Auto-Folders section. */
export const renderArchMappingRows = (
    mappings: ArchFolderMapping[],
    options: ArchRowOptions,
): string => mappings.map((m) => renderArchMappingRow(m, options)).join("");

/**
 * Live option lists for a mapping row: the backend's architecture list plus
 * the checkpoint/LoRA folders from SwarmUI's model listing (`coreModelMap`
 * is guarded - jsdom tests don't define it and it fills after page load).
 */
const getArchRowOptions = (): ArchRowOptions => {
    const map = typeof coreModelMap === "undefined" ? undefined : coreModelMap;
    return {
        architectures: knownArchitectures,
        checkpointFolders: foldersFromModelList(
            map?.["Stable-Diffusion"] ?? [],
        ),
        loraFolders: foldersFromModelList(map?.LoRA ?? []),
    };
};

/**
 * Read the current mapping rows back out of the DOM. Incomplete rows (no
 * architecture selected, or neither folder set) are dropped, matching what
 * the backend would persist anyway.
 */
export const readArchMappings = (root: ParentNode): ArchFolderMapping[] =>
    normalizeMappings(
        Array.from(root.querySelectorAll("[data-wtd-arch-row]")).map((row) => ({
            architectures: Array.from(
                row.querySelector<HTMLSelectElement>(".wtd-arch-select")
                    ?.selectedOptions ?? [],
            ).map((option) => option.value),
            baseFolder:
                row.querySelector<HTMLSelectElement>(".wtd-arch-base")?.value,
            checkpointFolder:
                row.querySelector<HTMLSelectElement>(".wtd-arch-checkpoint")
                    ?.value ?? "",
            loraFolder:
                row.querySelector<HTMLSelectElement>(".wtd-arch-lora")?.value ??
                "",
        })),
    );

/** Full settings-panel markup, given the values to seed the form controls. */
export const renderSettingsForm = (state: SettingsFormState): string => `
            <div class="whattheduck-settings">
                <section class="input-group input-group-open wtd-browser-extension" aria-labelledby="whattheduck-browser-extension-title">
                    <span class="input-group-header input-group-noshrink">
                        <span class="header-label-wrap">
                            <span class="header-label" id="whattheduck-browser-extension-title">Send Link to SwarmUI</span>
                        </span>
                    </span>
                    <div class="input-group-content">
                        <p class="wtd-browser-extension-note">Chrome extension</p>
                        <ul class="wtd-browser-extension-features">
                            <li>Send model and download links to SwarmUI’s Model Downloader with a right-click.</li>
                            <li>See whether the displayed Civitai checkpoint or LoRA version is downloaded, or an older or different version is installed.</li>
                        </ul>
                        <p class="wtd-browser-extension-note">After installing, set your SwarmUI server address in the extension’s options.</p>
                        <a class="basic-button wtd-browser-extension-link" href="https://chromewebstore.google.com/detail/send-link-to-swarmui/ldpjgjjdhhjpmjinlnmhjchcfdamecnh?hl=en-US" target="_blank" rel="noopener noreferrer" aria-label="View in Chrome Web Store (opens in a new tab)">View in Chrome Web Store <span aria-hidden="true">↗</span></a>
                    </div>
                </section>
                <form id="whattheduck-form">
                    <div class="input-group input-group-open">
                        <span class="input-group-header input-group-noshrink">
                            <span class="header-label-wrap">
                                <span class="header-label">🦆 WhatTheDuck</span>
                            </span>
                        </span>
                        <div class="input-group-content">
                            <div class="auto-input auto-input-flex">
                                <span class="auto-input-name">
                                    Keyboard Navigation
                                    <span class="auto-input-qbutton info-popover-button" onclick="doPopover('whattheduck_keyboard_nav', arguments[0])">?</span>
                                </span>
                                <label class="auto-checkbox">
                                    <input type="checkbox" id="whattheduck-keyboard-nav" ${state.keyboardNavigationEnabled ? "checked" : ""}>
                                    <span class="auto-checkbox-label">Enable</span>
                                </label>
                            </div>
                            <div class="sui-popover sui-info-popover" id="popover_whattheduck_keyboard_nav">
                                <b>Keyboard Navigation</b> (toggle):<br>
                                <span class="slight-left-margin-block">
                                    Enables keyboard shortcuts for image navigation and actions:
                                    <br>• <code>A</code> - Navigate to previous image
                                    <br>• <code>D</code> - Navigate to next image
                                    <br>• <code>S</code> - Toggle star/favorite
                                    <br>• <code>X</code> - Delete image (double-tap required)
                                    <br>• <code>C</code> - Compare: mark a batch item, press again on another to open compare (<code>Esc</code> to clear)
                                    <br>• <code>A</code>/<code>D</code> or <code>←</code>/<code>→</code> in the comparison modal - Move both images to the previous or next pair
                                    <br>• <code>1</code>-<code>7</code> (or Shift symbols <code>!@#$%^&</code>) - In the comparison modal, switch view: Side by Side, Horizontal Slide, Vertical Slide, Transparency Overlay, Single View, Switch Image, Toggle Metadata
                                </span>
                                <br><b>Note:</b> Changes take effect after page reload.
                            </div>

                            <div class="auto-input auto-input-flex">
                                <span class="auto-input-name">
                                    Trim Prompt Variables
                                    <span class="auto-input-qbutton info-popover-button" onclick="doPopover('whattheduck_trim_prompt_variables', arguments[0])">?</span>
                                </span>
                                <label class="auto-checkbox">
                                    <input type="checkbox" id="whattheduck-trim-prompt-variables" ${state.trimPromptVariables ? "checked" : ""}>
                                    <span class="auto-checkbox-label">Enable</span>
                                </label>
                            </div>
                            <div class="sui-popover sui-info-popover" id="popover_whattheduck_trim_prompt_variables">
                                <b>Trim Prompt Variables</b> (toggle):<br>
                                <span class="slight-left-margin-block">
                                    Removes whitespace from the beginning and end of every value resolved by a prompt <code>&lt;setvar[...]:...&gt;</code> tag. The trimmed value is stored in the current generation's variable data, so both the tag's emitted text and later <code>&lt;var:...&gt;</code> references use it.
                                </span>
                                <br><b>Note:</b> Nested prompt tags are resolved before trimming, and changes apply to new generations immediately.
                            </div>

                            <div class="auto-input auto-input-flex">
                                <span class="auto-input-name">
                                    Normalize Output Filenames
                                    <span class="auto-input-qbutton info-popover-button" onclick="doPopover('whattheduck_normalize_output_filenames', arguments[0])">?</span>
                                </span>
                                <label class="auto-checkbox">
                                    <input type="checkbox" id="whattheduck-normalize-output-filenames" ${state.normalizeOutputFilenames ? "checked" : ""}>
                                    <span class="auto-checkbox-label">Enable</span>
                                </label>
                            </div>
                            <div class="sui-popover sui-info-popover" id="popover_whattheduck_normalize_output_filenames">
                                <b>Normalize Output Filenames</b> (toggle):<br>
                                <span class="slight-left-margin-block">
                                    Standardizes Unicode in generated filenames and subfolders before saving. This prevents sync tools such as Syncthing from renaming accented filenames and breaking image actions in the browser. Accents are preserved; prompts and metadata are unchanged.
                                </span>
                                <br>Uses the server's platform: NFC on Linux and Windows, NFD on macOS.
                                <br><b>Note:</b> Disabled by default. Applies immediately to future saves for all users. Existing files are not renamed.
                            </div>

                            <div class="auto-input auto-input-flex">
                                <label for="whattheduck-metadata-column-width">
                                    <span class="auto-input-name">
                                        Metadata Column Minimum Width
                                        <span class="auto-input-qbutton info-popover-button" onclick="doPopover('whattheduck_metadata_column_width', arguments[0])">?</span>
                                    </span>
                                </label>
                                <input class="auto-text wtd-metadata-column-width" type="number" id="whattheduck-metadata-column-width" min="${MIN_METADATA_COLUMN_WIDTH}" max="${MAX_METADATA_COLUMN_WIDTH}" step="1" value="${state.metadataColumnMinWidth ?? DEFAULT_METADATA_COLUMN_MIN_WIDTH}" aria-label="Metadata column minimum width in pixels">
                                <span>px</span>
                            </div>
                            <div class="sui-popover sui-info-popover" id="popover_whattheduck_metadata_column_width">
                                <b>Metadata Column Minimum Width</b> (pixels):<br>
                                <span class="slight-left-margin-block">
                                    In SwarmUI's Auto metadata layout, show metadata beside the image when at least this much width remains. SwarmUI normally requires more than 480 px. Lower values keep metadata beside the image more often. This does not change forced Side or Bottom layouts.
                                </span>
                                <br>Allowed range: ${MIN_METADATA_COLUMN_WIDTH}–${MAX_METADATA_COLUMN_WIDTH} px. Applies immediately after saving.
                            </div>

                            <div class="auto-input auto-input-flex">
                                <label class="auto-input-name" for="whattheduck-minimax-image-text-encoder">MiniMax H3 Image Text Encoder</label>
                                <select class="auto-dropdown" id="whattheduck-minimax-image-text-encoder">
                                    <option value="32b">32B (default)</option>
                                    <option value="8b"${state.miniMaxImageTextEncoder === "8b" ? " selected" : ""}>8B (INT8 ConvRot)</option>
                                    <option value="4b"${state.miniMaxImageTextEncoder === "4b" ? " selected" : ""}>4B (FP8 scaled)</option>
                                </select>
                                <span id="${CLIP_PROJ_INSTALL_ID}" hidden>
                                    <button type="button" class="basic-button">Install ComfyUI-ClipProj</button>
                                </span>
                            </div>
                            <p>8B and 4B use less VRAM and require <a href="https://github.com/nicolab28/ComfyUI-ClipProj" target="_blank" rel="noopener noreferrer">ComfyUI-ClipProj</a> 0.1.13 or later. SwarmUI downloads the selected encoder and projection on first use.</p>

                        </div>
                    </div>

                    <div class="input-group input-group-open wtd-model-folders">
                        <span class="input-group-header input-group-noshrink">
                            <span class="header-label-wrap">
                                <span class="header-label">📥 Model Auto-Folders</span>
                            </span>
                        </span>
                        <div class="input-group-content">
                            <div class="auto-input auto-input-flex">
                                <span class="auto-input-name">
                                    Folder by Architecture
                                    <span class="auto-input-qbutton info-popover-button" onclick="doPopover('whattheduck_arch_folders', arguments[0])">?</span>
                                </span>
                            </div>
                            <div class="sui-popover sui-info-popover" id="popover_whattheduck_arch_folders">
                                <b>Model Auto-Folders</b> (mapping list):<br>
                                <span class="slight-left-margin-block">
                                    When a model URL lands in the Model Downloader utility (civitai, huggingface, or any direct safetensors/GGUF link), the extension fetches just the remote file's metadata header and identifies the architecture with SwarmUI's own model-class detection. The matched row's folder is then auto-selected in the downloader's Folder dropdown, and the Model Type is set from whether the file is a checkpoint or a LoRA.
                                    <br>• <b>Architectures</b>: one or more SwarmUI architecture IDs (e.g. <code>flux-1</code>, <code>stable-diffusion-xl-v1</code>) - click the control to open a searchable checklist (it stays open while you pick several), or remove one via its pill's ✕. Each architecture can belong to only one row, so IDs already used by another row are not offered. One ID covers both checkpoints and LoRAs of that family.
                                    <br>• <b>Base folder</b>: checkpoint downloads go under <code>Stable-Diffusion</code> (the configured checkpoint location) or <code>diffusion_models</code> in the configured download model root. LoRAs always use their normal LoRA location. GGUF downloads use SwarmUI’s core downloader and ignore this base folder setting.
                                    <br>• <b>Checkpoint folder</b>: folder auto-selected for checkpoint downloads. Leave unset to not auto-select checkpoints.
                                    <br>• <b>LoRA folder</b>: folder auto-selected for LoRA downloads. Leave unset to not auto-select LoRAs.
                                    <br>The folder lists show folders that already contain at least one model. To use a brand-new folder, download one model into it first by typing a path in the downloader's "Save as" box.
                                    <br><b>Note:</b> detection sees the true architecture, so SDXL finetunes that civitai labels separately (Pony, Illustrious, NoobAI, ...) all match the one SDXL row. Gated files need your civitai/huggingface API key set in User Settings.
                                </span>
                            </div>

                            <table class="whattheduck-arch-table" aria-label="Model auto-folder mappings">
                                <colgroup><col class="wtd-arch-column"><col><col><col><col class="wtd-arch-remove-column"></colgroup>
                                <thead><tr>
                                    <th scope="col">Architectures</th>
                                    <th scope="col">Base folder</th>
                                    <th scope="col">Checkpoint folder</th>
                                    <th scope="col">LoRA folder</th>
                                    <th scope="col"><span class="wtd-visually-hidden">Actions</span></th>
                                </tr></thead>
                                <tbody id="whattheduck-arch-mappings">${renderArchMappingRows(state.archFolderMappings, getArchRowOptions())}</tbody>
                            </table>

                            <div class="whattheduck-arch-actions">
                                <button type="button" id="whattheduck-arch-add" class="basic-button">+ Add Mapping</button>
                            </div>
                        </div>
                    </div>

                    <div class="input-group input-group-open">
                        <span class="input-group-header input-group-noshrink">
                            <span class="header-label-wrap">
                                <span class="header-label">🧩 Comfy Workflow Dump</span>
                            </span>
                        </span>
                        <div class="input-group-content">
                            <div class="auto-input auto-input-flex">
                                <label for="whattheduck-clipboard-from">
                                    <span class="auto-input-name">
                                        Server Path Prefix
                                        <span class="auto-input-qbutton info-popover-button" onclick="doPopover('whattheduck_clipboard_paths', arguments[0])">?</span>
                                    </span>
                                </label>
                                <input class="auto-text" type="text" id="whattheduck-clipboard-from" value="${escapeAttr(state.clipboardPathFrom)}" placeholder="${escapeAttr(serverPathPlaceholder(state.serverRootPath))}" autocomplete="off">
                            </div>
                            <div class="auto-input auto-input-flex">
                                <label for="whattheduck-clipboard-to">
                                    <span class="auto-input-name">
                                        Local Path Prefix
                                        <span class="auto-input-qbutton info-popover-button" onclick="doPopover('whattheduck_clipboard_paths', arguments[0])">?</span>
                                    </span>
                                </label>
                                <input class="auto-text" type="text" id="whattheduck-clipboard-to" value="${escapeAttr(state.clipboardPathTo)}" placeholder="~/swarm-data" autocomplete="off">
                            </div>
                            <div class="sui-popover sui-info-popover" id="popover_whattheduck_clipboard_paths">
                                <b>Server / Local Path Prefix</b> (string pair):<br>
                                <span class="slight-left-margin-block">
                                    Rewrites the file paths that the Comfy Workflow tab's "Import &amp; Save To Server" button copies to your clipboard, for when SwarmUI sees a different filesystem than you do (a container, a network share, a remote box).
                                    <br>• <b>Server Path Prefix</b>: the directory as SwarmUI sees it, e.g. <code>/workspace</code> - the box's placeholder shows SwarmUI's own base path.
                                    <br>• <b>Local Path Prefix</b>: the same directory as your editor sees it, e.g. <code>~/swarm-data</code>.
                                    <br>Files are still <b>saved</b> to the real server path; only the copied text is rewritten. A path outside the prefix, or an empty pair, is copied unchanged.
                                </span>
                                <br>Example: <code>/workspace/Data/WhatTheDuck/...</code> is copied as <code>~/swarm-data/Data/WhatTheDuck/...</code>
                            </div>
                        </div>
                    </div>

                    <div id="whattheduck-status" class="whattheduck-status"></div>

                    <div class="whattheduck-actions">
                        <button type="submit" class="basic-button">Save Settings</button>
                    </div>
                </form>
            </div>
        `;

// --- Mutable module state ----------------------------------------------------

let keyboardNavigationEnabled = true;
let trimPromptVariables = false;
let normalizeOutputFilenames = false;
let metadataColumnMinWidth = DEFAULT_METADATA_COLUMN_MIN_WIDTH;
let miniMaxImageTextEncoder: MiniMaxImageTextEncoder = "32b";
let archFolderMappings: ArchFolderMapping[] = [];
let clipboardPathFrom = "";
let clipboardPathTo = "";
let serverRootPath = "";
let knownArchitectures: string[] = [];
let statusTimer: ReturnType<typeof setTimeout> | null = null;

// --- DOM read helpers --------------------------------------------------------

const readChecked = (id: string): boolean =>
    (document.getElementById(id) as HTMLInputElement | null)?.checked ?? false;

const readValue = (id: string): string =>
    (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)
        ?.value ?? "";

// --- DOM apply helpers (thin wrappers around the pure renderers) -------------

/**
 * Re-render the mapping rows (with fresh folder options from the live model
 * listing) and remember them as the current state.
 */
const applyArchMappings = (mappings: ArchFolderMapping[]): void => {
    archFolderMappings = mappings;
    setArchFolderMappings(mappings);
    const container = document.getElementById("whattheduck-arch-mappings");
    if (container) {
        container.innerHTML = renderArchMappingRows(
            mappings,
            getArchRowOptions(),
        );
    }
};

const showStatus = (message: string, type: "success" | "error"): void => {
    const statusDiv = document.getElementById("whattheduck-status");
    if (!statusDiv) {
        return;
    }
    statusDiv.textContent = message;
    statusDiv.className = `whattheduck-status whattheduck-status-${type}`;

    if (statusTimer) {
        clearTimeout(statusTimer);
    }
    statusTimer = setTimeout(() => {
        statusDiv.textContent = "";
        statusDiv.className = "whattheduck-status";
        statusTimer = null;
    }, STATUS_TIMEOUT_MS);
};

// --- Controller (I/O against SwarmUI globals) --------------------------------

const loadSettings = (): void => {
    genericRequest<WhatTheDuckSettingsResponse>(
        "WhatTheDuckGetSettings",
        {},
        (data) => {
            if (!data.success) {
                return;
            }

            keyboardNavigationEnabled = data.keyboardNavigationEnabled ?? false;
            trimPromptVariables = data.trimPromptVariables ?? false;
            normalizeOutputFilenames = data.normalizeOutputFilenames ?? false;
            metadataColumnMinWidth =
                data.metadataColumnMinWidth ??
                DEFAULT_METADATA_COLUMN_MIN_WIDTH;
            setMetadataColumnMinWidth(metadataColumnMinWidth);
            clipboardPathFrom = data.clipboardPathFrom || "";
            clipboardPathTo = data.clipboardPathTo || "";
            serverRootPath = data.serverRootPath || "";

            (
                document.getElementById(
                    "whattheduck-keyboard-nav",
                ) as HTMLInputElement
            ).checked = keyboardNavigationEnabled;
            const trimPromptVariablesInput = document.getElementById(
                "whattheduck-trim-prompt-variables",
            ) as HTMLInputElement | null;
            if (trimPromptVariablesInput) {
                trimPromptVariablesInput.checked = trimPromptVariables;
            }
            const normalizeOutputFilenamesInput = document.getElementById(
                "whattheduck-normalize-output-filenames",
            ) as HTMLInputElement | null;
            if (normalizeOutputFilenamesInput) {
                normalizeOutputFilenamesInput.checked =
                    normalizeOutputFilenames;
            }
            const metadataWidthInput = document.getElementById(
                "whattheduck-metadata-column-width",
            ) as HTMLInputElement | null;
            if (metadataWidthInput) {
                metadataWidthInput.value = String(metadataColumnMinWidth);
            }
            miniMaxImageTextEncoder = data.miniMaxImageTextEncoder ?? "32b";
            const miniMaxInput = document.querySelector<HTMLSelectElement>(
                "#whattheduck-minimax-image-text-encoder",
            );
            if (miniMaxInput) {
                miniMaxInput.value = miniMaxImageTextEncoder;
            }
            const clipProjInstaller =
                document.getElementById(CLIP_PROJ_INSTALL_ID);
            if (clipProjInstaller) {
                clipProjInstaller.hidden =
                    data.clipProjInstalled !== false ||
                    typeof installFeatureById !== "function";
            }
            const fromInput = document.getElementById(
                "whattheduck-clipboard-from",
            ) as HTMLInputElement | null;
            if (fromInput) {
                fromInput.value = clipboardPathFrom;
                fromInput.placeholder = serverPathPlaceholder(serverRootPath);
            }
            const toInput = document.getElementById(
                "whattheduck-clipboard-to",
            ) as HTMLInputElement | null;
            if (toInput) {
                toInput.value = clipboardPathTo;
            }

            knownArchitectures = data.architectures ?? [];
            applyArchMappings(normalizeMappings(data.archFolderMappings));

            if (keyboardNavigationEnabled) {
                initKeyboardNavigation();
                initBatchCompare();
                initCompareShortcuts();
            }
        },
    );
};

const saveSettings = (): void => {
    const keyboardNav = readChecked("whattheduck-keyboard-nav");
    const nextTrimPromptVariables = readChecked(
        "whattheduck-trim-prompt-variables",
    );
    const nextArchMappings = readArchMappings(document);
    const nextNormalizeOutputFilenames = readChecked(
        "whattheduck-normalize-output-filenames",
    );
    const nextMetadataColumnMinWidth = Number(
        readValue("whattheduck-metadata-column-width"),
    );
    if (!validMetadataColumnWidth(nextMetadataColumnMinWidth)) {
        showStatus(
            `Metadata column width must be a whole number from ${MIN_METADATA_COLUMN_WIDTH} to ${MAX_METADATA_COLUMN_WIDTH} px.`,
            "error",
        );
        return;
    }
    const nextClipboardFrom = readValue("whattheduck-clipboard-from").trim();
    const nextClipboardTo = readValue("whattheduck-clipboard-to").trim();
    const nextMiniMaxImageTextEncoder = readValue(
        "whattheduck-minimax-image-text-encoder",
    ) as MiniMaxImageTextEncoder;

    genericRequest<WhatTheDuckSettingsResponse>(
        "WhatTheDuckSaveSettings",
        {
            keyboardNavigationEnabled: keyboardNav,
            trimPromptVariables: nextTrimPromptVariables,
            normalizeOutputFilenames: nextNormalizeOutputFilenames,
            metadataColumnMinWidth: nextMetadataColumnMinWidth,
            miniMaxImageTextEncoder: nextMiniMaxImageTextEncoder,
            archFolderMappings: JSON.stringify(nextArchMappings),
            clipboardPathFrom: nextClipboardFrom,
            clipboardPathTo: nextClipboardTo,
        },
        (data) => {
            if (data.success) {
                keyboardNavigationEnabled = keyboardNav;
                trimPromptVariables = nextTrimPromptVariables;
                normalizeOutputFilenames = nextNormalizeOutputFilenames;
                metadataColumnMinWidth = nextMetadataColumnMinWidth;
                miniMaxImageTextEncoder = nextMiniMaxImageTextEncoder;
                setMetadataColumnMinWidth(metadataColumnMinWidth);
                clipboardPathFrom = nextClipboardFrom;
                clipboardPathTo = nextClipboardTo;
                applyArchMappings(nextArchMappings);

                showStatus(
                    "Settings saved! Reload page for keyboard navigation changes to take effect.",
                    "success",
                );
            } else {
                showStatus(
                    `Failed to save settings: ${data.error || "Unknown error"}`,
                    "error",
                );
            }
        },
    );
};

const init = (): void => {
    const toolDiv = registerNewTool("whattheduck", "WhatTheDuck Settings");

    toolDiv.innerHTML = renderSettingsForm({
        keyboardNavigationEnabled,
        trimPromptVariables,
        normalizeOutputFilenames,
        metadataColumnMinWidth,
        miniMaxImageTextEncoder,
        archFolderMappings,
        clipboardPathFrom,
        clipboardPathTo,
        serverRootPath,
    });

    loadSettings();
    initArchPickers(document);

    document
        .querySelector(`#${CLIP_PROJ_INSTALL_ID} button`)
        ?.addEventListener("click", () =>
            installFeatureById("clipproj", CLIP_PROJ_INSTALL_ID),
        );

    const form = document.getElementById("whattheduck-form");
    if (form) {
        form.addEventListener("submit", (e) => {
            e.preventDefault();
            saveSettings();
        });
    }

    document
        .getElementById("whattheduck-arch-add")
        ?.addEventListener("click", () => {
            document
                .getElementById("whattheduck-arch-mappings")
                ?.insertAdjacentHTML(
                    "beforeend",
                    renderArchMappingRow(
                        {
                            architectures: [],
                            baseFolder: "Stable-Diffusion",
                            checkpointFolder: "",
                            loraFolder: "",
                        },
                        getArchRowOptions(),
                    ),
                );
        });

    // Row removal is delegated so rows added later are covered too.
    document
        .getElementById("whattheduck-arch-mappings")
        ?.addEventListener("click", (e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest(".wtd-arch-remove")) {
                target.closest("[data-wtd-arch-row]")?.remove();
            }
        });
};

export const whatTheDuck = {
    init,
};
