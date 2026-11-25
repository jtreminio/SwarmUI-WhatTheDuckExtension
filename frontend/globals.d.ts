declare function registerNewTool(id: string, name: string): HTMLElement;
declare function installFeatureById(
    featureId: string,
    buttonContainerId: string,
): void;

/**
 * Callback signature of SwarmUI's `ModelDownloaderUtil.getCivitaiMetadata`.
 * `rawData`/`rawVersion` are raw civitai API objects; on failure every
 * argument except `errMsg` is null.
 */
type CivitaiMetadataCallback = (
    rawData: { name?: string } | null,
    rawVersion: { baseModel?: string; name?: string } | null,
    metadata: Record<string, string> | null,
    modelType: string | null,
    downloadUrl: string | null,
    img: string | null,
    imgs: string[] | null,
    errMsg: string | null,
) => void;

type CivitaiDelayedCallback = (img: string | null, imgs: string[]) => void;

/** SwarmUI's global Model Downloader utility instance (utiltab.js). */
declare var modelDownloader:
    | {
          url: HTMLInputElement;
          type: HTMLSelectElement;
          folders: HTMLSelectElement;
          urlInput(): void;
          getCivitaiMetadata(
              id: string | null,
              versId: string | null,
              callback: CivitaiMetadataCallback,
              identifier?: string,
              validateSafe?: boolean,
              delayedCallback?: CivitaiDelayedCallback | null,
              preloadedData?: unknown,
              fileId?: string | null,
          ): void;
      }
    | undefined;

/** SwarmUI's global model listing: model type (e.g. "Stable-Diffusion",
 * "LoRA") to model names, where names may contain folder paths. */
declare var coreModelMap: Record<string, string[]> | undefined;

declare function genericRequest<T = unknown>(
    endpoint: string,
    data: Record<string, unknown>,
    callback: (data: T) => void,
    depth?: number,
    errorHandle?: (message: string) => void,
): void;

interface WtdModelBrowser {
    subType: string;
    modelDescribeCallbacks: ((description: {
        buttons: { label: string }[];
    }) => void)[];
    browser: {
        allowMultiSelect: boolean;
        contentDiv: HTMLElement;
        setMultiSelectActive(active: boolean): void;
        handleMultiSelectTileClick(tile: HTMLElement, event?: Event): boolean;
        getMultiSelectedFiles(): { name: string; data: { name: string } }[];
        getCommonMultiSelectActionLabels(): string[];
        runMultiSelectAction(label: string): void;
        lightRefresh(): void;
        rerender(): void;
    };
}

type WtdPresetLinks = Record<string, Record<string, string[]>>;
declare var allModelBrowsers: WtdModelBrowser[] | undefined;
declare var allPresetsUnsorted:
    | { title?: string; data?: { title: string } }[]
    | undefined;
declare var modelPresetLinkManager: { links: WtdPresetLinks } | undefined;
declare function cleanModelName(name: string): string;

declare function getMediaType(src: string): string;

/** Collects the current generate-tab parameters as an API request payload. */
declare function getGenInput(
    inputOverrides?: Record<string, unknown>,
    inputPreOverrides?: Record<string, unknown>,
): Record<string, unknown>;

/** The iframe hosting the embedded ComfyUI editor. Throws if the tab is absent. */
declare function comfyFrame(): HTMLIFrameElement | null;

declare function showError(message: string): void;

interface CompareItem {
    src: string;
    mediaType: string;
    metadata?: string;
}

interface CompareSelectionResult {
    state: string;
    reason?: string;
}

declare const imageCompareHelper: {
    readonly left: CompareItem | null;
    readonly right: CompareItem | null;
    evaluateSelection(items: CompareItem[]): CompareSelectionResult;
    isShowingPair(a: CompareItem, b: CompareItem): boolean;
    isOpen(): boolean;
    reset(): void;
    showComparison(a: CompareItem, b: CompareItem): void;
};

declare const imageHistoryBrowser: {
    getFileFor(name: string): { data: { metadata?: string } } | undefined;
};

interface Window {
    quarryGetImageSearchMetadata?: (name: string) => string | undefined;
}

declare const mainGenHandler: {
    doInterrupt(): void;
    doGenerate(
        inputOverrides?: Record<string, unknown>,
        inputPreOverrides?: Record<string, unknown>,
        postCollectRun?: (actualInput: Record<string, unknown>) => void,
    ): void;
};

/** Optional MagicPrompt integration, available when its Refine Img button is loaded. */
declare function magicPromptRefineImage(src: string): void;

declare function registerMediaButton(
    name: string,
    action: (src: string) => void,
    title?: string,
    mediaTypes?: string[] | null,
    isDefault?: boolean,
    showInHistory?: boolean,
): void;

declare var currentMetadataVal: string | null;
declare var currentImgSrc: string | null;

declare function getImageFullSrc(src: string | null | undefined): string | null;

declare const currentImageHelper: {
    getCurrentImage(): HTMLImageElement | null;
    getCurrentImageContainer(): HTMLElement | null;
};

declare const imageFullView: {
    isOpen(): boolean;
    copyState(): unknown;
    pasteState(state: unknown): void;
    showImage(src: string, metadata?: string, batchId?: string): void;
};

declare function alignImageDataFormat(): void;
declare function getUserSetting(id: string, defaultValue?: string): string;
declare function getUserSetting(id: string, defaultValue: boolean): boolean;

declare function interpretMetadata(
    metadata: string | Uint8Array | number[] | null,
): string | null;

declare function setCurrentImage(
    src: string,
    metadata?: string,
    batchId?: string,
    previewGrow?: boolean,
    smoothAdd?: boolean,
    canReparse?: boolean,
    isPlaceholder?: boolean,
): void;

declare function doNoticePopover(message: string, className: string): void;

declare function copyText(text: string): void;

declare function $(selector: string): {
    modal(action: "show" | "hide" | "toggle" | "dispose"): unknown;
};

/** Core downloader card and websocket transport (utiltab.js / site.js). */
declare class ActiveModelDownload {
    url: string;
    type: string;
    download(): void;
}
declare function makeWSRequest(
    endpoint: string,
    data: Record<string, unknown>,
    callback: (data: Record<string, unknown>) => void,
    depth?: number,
    errorHandle?: ((message: string) => void) | null,
    onOpen?: ((socket: WebSocket) => void) | null,
): WebSocket | undefined;
