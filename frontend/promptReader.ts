import { parseSwarmMetadata } from "./redo";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Collection = Json[] | { [key: string]: Json };

const isCollection = (value: Json): value is Collection =>
    value !== null && typeof value === "object";

function parsePrompt(raw: string): Json {
    const parsed: Json = JSON.parse(raw);
    const exact = raw.replace(
        /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi,
        (token) =>
            token.startsWith('"') || String(Number(token)) === token
                ? token
                : JSON.stringify(token),
    );
    return exact === raw ? parsed : JSON.parse(exact);
}

function colorLiteral(value: Json): string | undefined {
    if (typeof value !== "string") return undefined;
    const text = value.trim();
    if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(text)) return text;
    if (
        /^(?:rgb|hsl)a?\(\s*[+.\d-][\d\s.,+%/a-z-]*\)$/i.test(text) &&
        globalThis.CSS?.supports?.("color", text)
    ) {
        return text;
    }
    return undefined;
}

function readerElement<K extends keyof HTMLElementTagNameMap>(
    tag: K,
    className: string,
    text?: string,
): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function fieldLabel(key: string): string {
    const words = key
        .replace(/[_-]+/g, " ")
        .replace(/([a-z\d])([A-Z])/g, "$1 $2")
        .trim();
    return words
        ? words[0].toUpperCase() + words.slice(1)
        : JSON.stringify(key);
}

function scalar(value: Exclude<Json, Collection>): HTMLElement {
    const color = colorLiteral(value);
    if (color) {
        const chip = readerElement("span", "wtd-json-color");
        const sample = readerElement("span", "wtd-json-swatch");
        sample.setAttribute("aria-hidden", "true");
        sample.style.backgroundColor = color;
        chip.append(sample, document.createTextNode(String(value)));
        return chip;
    }
    const text = typeof value === "string" ? value || '""' : String(value);
    return readerElement("span", "wtd-json-value", text);
}

function isPalette(value: Json): value is string[] {
    return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((item) => !!colorLiteral(item))
    );
}

function hasSection(value: Json): value is Collection {
    return (
        isCollection(value) &&
        Object.keys(value).length > 0 &&
        !isPalette(value)
    );
}

function section(
    value: Collection,
    label: string,
    open: boolean,
    path: (string | number)[],
    saved: ReadonlyMap<string, boolean> | undefined,
    key?: string,
): HTMLDetailsElement {
    const details = readerElement("details", "wtd-json-section");
    const summary = readerElement("summary", "wtd-json-heading", label);
    if (key !== undefined) summary.title = key;
    if (Array.isArray(value)) {
        summary.append(
            readerElement(
                "span",
                "wtd-json-count",
                `${value.length} ${value.length === 1 ? "item" : "items"}`,
            ),
        );
    }
    details.append(summary);
    if (saved) {
        const sectionPath = JSON.stringify(path);
        details.dataset.wtdVideoSection = sectionPath;
        open = saved.get(sectionPath) ?? open;
    }
    details.open = open;
    const contents = () => renderValue(value, false, saved, path);
    if (open) {
        details.append(contents());
    } else {
        details.addEventListener("toggle", () => {
            if (
                details.isConnected &&
                details.open &&
                !summary.nextElementSibling
            ) {
                details.append(contents());
            }
        });
    }
    return details;
}

function renderValue(
    value: Json,
    openSections = false,
    saved?: ReadonlyMap<string, boolean>,
    path: (string | number)[] = [],
): HTMLElement {
    if (!isCollection(value)) return scalar(value);
    if (isPalette(value)) {
        const palette = readerElement("span", "wtd-json-palette");
        for (const color of value) palette.append(scalar(color));
        return palette;
    }
    if (!Object.keys(value).length) {
        return readerElement(
            "code",
            "wtd-json-value",
            Array.isArray(value) ? "[]" : "{}",
        );
    }
    if (Array.isArray(value)) {
        const list = readerElement("ol", "wtd-json-list");
        value.forEach((item, index) => {
            const row = document.createElement("li");
            if (hasSection(item)) {
                row.className = "wtd-json-record";
                row.append(
                    section(
                        item,
                        `Item ${index + 1}`,
                        !Array.isArray(item),
                        [...path, index],
                        saved,
                    ),
                );
            } else {
                row.append(renderValue(item));
            }
            list.append(row);
        });
        return list;
    }
    const fields = readerElement("div", "wtd-json-fields");
    const keys = Object.keys(value);
    const labels = keys.map(fieldLabel);
    const distinctLabels = new Set(labels).size === keys.length;
    for (const [index, key] of keys.entries()) {
        const child = value[key];
        const label = distinctLabels ? labels[index] : JSON.stringify(key);
        if (hasSection(child)) {
            fields.append(
                section(child, label, openSections, [...path, key], saved, key),
            );
        } else {
            const row = readerElement("dl", "wtd-json-field");
            const term = readerElement("dt", "", label);
            term.title = key;
            const description = document.createElement("dd");
            description.append(renderValue(child));
            row.append(term, description);
            fields.append(row);
        }
    }
    return fields;
}

function preserveVideoMetadataScroll(area: HTMLElement): void {
    if (typeof setCurrentImage !== "function") return;
    const original = setCurrentImage;
    const currentVideo = () =>
        area.querySelector<HTMLVideoElement>("video#current_image_img");
    const maxScroll = () => area.scrollHeight - area.clientHeight;

    globalThis.setCurrentImage = (...args) => {
        const previous = currentVideo();
        if (!previous) {
            original(...args);
            return;
        }
        const top = area.scrollTop;
        const atBottom = top > 0 && top >= maxScroll() - 1;
        original(...args);
        const next = currentVideo();
        if (!next || next === previous) return;

        // The reader's observer formats the new metadata before this runs.
        queueMicrotask(() => {
            if (
                !area.contains(next) ||
                !area.querySelector(".wtd-json-video-stages")
            ) {
                return;
            }
            const restore = () => {
                area.scrollTop = atBottom ? maxScroll() : top;
            };
            restore();
            const applied = area.scrollTop;

            // SwarmUI finalizes the video and metadata widths on loadeddata.
            next.addEventListener(
                "loadeddata",
                () => {
                    if (
                        area.contains(next) &&
                        area.scrollTop === Math.min(applied, maxScroll())
                    ) {
                        restore();
                    }
                },
                { once: true },
            );
        });
    };
}

export function initPromptReader(): void {
    const area = document.getElementById("current_image");
    if (!area) return;
    const processed = new WeakSet<Element>();
    const videoSections = new Map<string, boolean>();
    function refresh() {
        for (const source of area.querySelectorAll<HTMLElement>(
            ".current-image-data > .param_view_block > .param_view",
        )) {
            if (processed.has(source)) continue;
            processed.add(source);
            const block = source.parentElement;
            const label = block
                .querySelector(":scope > .param_view_name")
                ?.textContent.trim();
            const isVideoStages = /^video ?stages:?$/i.test(label ?? "");
            if (
                !isVideoStages &&
                !/^(?:Interpreted Prompt|Prompt):?$/i.test(label ?? "")
            )
                continue;
            const displayed = source.textContent;
            const metadata =
                currentImageHelper.getCurrentImage()?.dataset.metadata;
            const params = parseSwarmMetadata(metadata)?.sui_image_params;
            const stored = params?.[isVideoStages ? "videostages" : "prompt"];
            const raw = String(stored ?? "") || displayed;
            let value: Json;
            try {
                value = parsePrompt(raw);
            } catch {
                continue;
            }
            const reader = readerElement("div", "wtd-json-reader");
            reader.append(
                renderValue(
                    value,
                    true,
                    isVideoStages ? videoSections : undefined,
                ),
            );
            const toggle = readerElement(
                "button",
                "basic-button wtd-json-toggle",
                "Raw JSON",
            );
            toggle.type = "button";
            toggle.setAttribute("aria-pressed", "false");
            toggle.addEventListener("click", () => {
                reader.hidden = !reader.hidden;
                source.hidden = !reader.hidden;
                toggle.setAttribute("aria-pressed", String(reader.hidden));
            });
            source.hidden = true;
            source.classList.add("wtd-json-source");
            source.textContent = raw;
            source.after(toggle);
            const existingCopy = block.querySelector<HTMLButtonElement>(
                ":scope > .prompt-copy-button",
            );
            const copy =
                existingCopy ?? readerElement("button", "basic-button");
            copy.type = "button";
            copy.textContent = "Copy JSON";
            copy.title = "Copy JSON";
            if (!existingCopy || raw.replace(/\r\n?/g, "\n") !== displayed) {
                copy.onclick = () => {
                    copyText(raw);
                    doNoticePopover("Copied!", "notice-pop-green");
                };
            }
            if (!existingCopy) toggle.after(copy);
            block.classList.add("wtd-json-prompt");
            if (isVideoStages) block.classList.add("wtd-json-video-stages");
            block.append(reader);
        }
    }
    new MutationObserver((changes) => {
        for (const change of changes) {
            const details = change.target;
            if (
                change.type === "attributes" &&
                details instanceof HTMLDetailsElement &&
                details.dataset.wtdVideoSection !== undefined
            ) {
                videoSections.set(
                    details.dataset.wtdVideoSection,
                    details.open,
                );
            }
        }
        if (changes.some((change) => change.type === "childList")) refresh();
    }).observe(area, {
        attributeFilter: ["open"],
        childList: true,
        subtree: true,
    });
    refresh();
    preserveVideoMetadataScroll(area);
}
