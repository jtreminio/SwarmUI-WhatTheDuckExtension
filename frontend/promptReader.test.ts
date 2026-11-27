import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { initPromptReader } from "./promptReader";

function entry(label: string, value: string) {
    const block = document.createElement("span");
    block.className = "param_view_block";
    block.innerHTML =
        '<span class="param_view_name"></span> <span class="param_view"></span><button class="prompt-copy-button"></button>';
    block.querySelector(".param_view_name").textContent = label;
    block.querySelector(".param_view").textContent = value.replace(
        /\r\n?/g,
        "\n",
    );
    return block;
}

describe("JSON prompt reading view", () => {
    let metadata: HTMLElement;
    let image: HTMLImageElement;
    beforeEach(() => {
        document.body.innerHTML =
            '<div id="current_image"><div class="current-image-data"></div></div>';
        metadata = document.querySelector(".current-image-data");
        image = document.createElement("img");
        Object.assign(globalThis, {
            currentImageHelper: { getCurrentImage: () => image },
        });
    });

    it("uses arbitrary field names and keeps literal colors and ordinary values together", () => {
        const block = entry(
            "Interpreted Prompt:",
            JSON.stringify({
                any_group: {
                    accentInk: "#7A4A7C",
                    strange_list: ["#abc", "#AbC8", "#12345678"],
                    notes: [
                        "Keep #abc in prose",
                        "#12",
                        "#fffff",
                        "var(--blue)",
                        "#000",
                    ],
                },
                empty: {},
                enabled: false,
                optional: null,
                sequence: [1, 2, 3],
            }),
        );
        metadata.append(block);
        initPromptReader();
        const reader = block.querySelector(".wtd-json-reader");
        expect(reader.textContent).toContain("Any group");
        expect(reader.textContent).toContain("Accent Ink");
        expect(reader.textContent).toContain("false");
        expect(reader.textContent).toContain("null");
        expect(reader.textContent).toContain("{}");
        const group = reader.querySelector("details");
        for (const details of group.querySelectorAll("details")) {
            details.open = true;
            details.dispatchEvent(new Event("toggle"));
        }
        expect(reader.textContent).toContain("Keep #abc in prose");
        expect(
            Array.from(
                reader.querySelectorAll(".wtd-json-color"),
                (chip) => chip.textContent,
            ),
        ).toEqual(["#7A4A7C", "#abc", "#AbC8", "#12345678", "#000"]);
        expect(
            reader.querySelector<HTMLElement>(".wtd-json-swatch").style
                .backgroundColor,
        ).toBe("rgb(122, 74, 124)");
    });

    it("opens records with every field labeled, even when coordinates come first", () => {
        const block = entry(
            "Prompt:",
            '[{"where":"cx: 0.500","mood":"Twilight","<img>":"<img src=x>","other":["#e92"]}]',
        );
        metadata.append(block);
        initPromptReader();
        const item = block.querySelector("details");
        expect(item.open).toBe(true);
        expect(item.querySelector("summary").textContent).toBe("Item 1");
        expect(
            Array.from(item.querySelectorAll("dt"), (term) => term.title),
        ).toEqual(["where", "mood", "<img>", "other"]);
        expect(item.textContent).toContain("<img src=x>");
        expect(item.querySelector("img")).toBeNull();
        expect(item.querySelector(".wtd-json-color").textContent).toBe("#e92");
    });

    it("distinguishes keys with identical readable labels and preserves numeric literals", () => {
        const block = entry(
            "Prompt:",
            '{"a_b":9007199254740993,"a-b":1e400,"a b":-0,"text":"quoted \\"1e400\\""}',
        );
        metadata.append(block);
        initPromptReader();
        const reader = block.querySelector(".wtd-json-reader");
        expect(
            Array.from(
                reader.querySelectorAll("dt"),
                (term) => term.textContent,
            ),
        ).toEqual(['"a_b"', '"a-b"', '"a b"', '"text"']);
        expect(
            Array.from(
                reader.querySelectorAll("dd"),
                (field) => field.textContent,
            ),
        ).toEqual(["9007199254740993", "1e400", "-0", 'quoted "1e400"']);
    });

    it("reads and copies the final prompt when SwarmUI displays the original model reference", () => {
        const original = '{"model":"<model:ink>"}';
        const final = '{"model":"<model:ink//cid=123>"}';
        image.dataset.metadata = JSON.stringify({
            sui_image_params: { prompt: final },
            sui_extra_data: { original_prompt: original },
        });
        const block = entry("Prompt:", original);
        const copy = block.querySelector("button");
        globalThis.copyText = jest.fn();
        globalThis.doNoticePopover = jest.fn();
        copy.onclick = () => copyText(original);
        metadata.append(block);
        initPromptReader();
        expect(block.querySelector("dd").textContent).toBe(
            "<model:ink//cid=123>",
        );
        expect(block.querySelector(".wtd-json-source").textContent).toBe(final);
        copy.click();
        expect(copyText).toHaveBeenCalledTimes(1);
        expect(copyText).toHaveBeenCalledWith(final);
    });

    it("keeps the exact source and SwarmUI copy action when switching views", () => {
        const source = '  {\r\n  "Text" : "<sky> & sea"\r\n}  ';
        image.dataset.metadata = JSON.stringify({
            sui_image_params: { prompt: source },
        });
        const block = entry("Prompt:", source);
        const copy = block.querySelector("button");
        const originalAction = jest.fn();
        copy.addEventListener("click", originalAction);
        metadata.append(block);
        initPromptReader();
        const raw = block.querySelector<HTMLElement>(".param_view");
        const toggle =
            block.querySelector<HTMLButtonElement>(".wtd-json-toggle");
        expect(raw.hidden).toBe(true);
        toggle.click();
        expect(raw.hidden).toBe(false);
        expect(raw.textContent).toBe(source);
        expect(
            block.querySelector<HTMLElement>(".wtd-json-reader").hidden,
        ).toBe(true);
        toggle.click();
        expect(toggle.getAttribute("aria-pressed")).toBe("false");
        expect(raw.hidden).toBe(true);
        copy.click();
        expect(originalAction).toHaveBeenCalledTimes(1);
    });

    it("only enhances complete JSON in the final prompt and follows image switches", async () => {
        metadata.append(
            entry("Original Prompt:", '{"first":1}'),
            entry("Negative Prompt:", "[2]"),
            entry("Interpreted Prompt:", '{ "unfinished": 1, }'),
        );
        initPromptReader();
        expect(metadata.querySelector(".wtd-json-reader")).toBeNull();
        for (const source of [
            "null",
            "false",
            "42",
            '"#fff"',
            "[]",
            "{}",
            "A twilight portrait",
        ]) {
            metadata.replaceChildren(entry("Prompt:", source));
            await Promise.resolve();
            const readers = metadata.querySelectorAll(".wtd-json-reader");
            if (source === "A twilight portrait") {
                expect(readers).toHaveLength(0);
            } else {
                expect(readers).toHaveLength(1);
                expect(readers[0].textContent).toBe(source.replaceAll('"', ""));
            }
        }
    });
});
