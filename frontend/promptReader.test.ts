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

    it("reads, toggles, and copies Video Stages independently of a JSON prompt", async () => {
        const prompt = '{"scene":"beach"}';
        const stages =
            '{\r\n  "schemaVersion": 11, "clips": [{"id":"clip_1_2","stages":[{"steps":4}]}]\r\n}';
        image.dataset.metadata = JSON.stringify({
            sui_image_params: { prompt, videostages: stages },
        });
        const promptBlock = entry("Prompt:", prompt);
        const stageBlock = entry("Video Stages:", stages);
        stageBlock.querySelector("button").remove();
        metadata.append(promptBlock, stageBlock);
        globalThis.copyText = jest.fn();
        globalThis.doNoticePopover = jest.fn();
        initPromptReader();
        const reader =
            stageBlock.querySelector<HTMLElement>(".wtd-json-reader");
        expect(reader.textContent).toContain("clip_1_2");
        const nested = Array.from(reader.querySelectorAll("details")).find(
            (group) => group.querySelector("summary").title === "stages",
        );
        nested.open = true;
        nested.dispatchEvent(new Event("toggle"));
        expect(nested.textContent).toContain("Steps4");
        const toggle =
            stageBlock.querySelector<HTMLButtonElement>(".wtd-json-toggle");
        toggle.click();
        expect(reader.hidden).toBe(true);
        expect(
            promptBlock.querySelector<HTMLElement>(".wtd-json-reader").hidden,
        ).toBe(false);
        expect(stageBlock.querySelector(".wtd-json-source").textContent).toBe(
            stages,
        );
        const copy = stageBlock.querySelector<HTMLButtonElement>(
            'button[title="Copy JSON"]',
        );
        copy.click();
        expect(copyText).toHaveBeenCalledWith(stages);
        await Promise.resolve();
        expect(stageBlock.querySelectorAll("button")).toHaveLength(2);
    });

    it("carries open and closed sections between videos by clip position and field", async () => {
        const selectVideo = async (steps: number) => {
            const config = JSON.stringify({
                clips: [{ stages: [{ steps }] }, { stages: [{ steps: 12 }] }],
            });
            const stages = entry("Video Stages:", config);
            const prompt = entry("Prompt:", config);
            metadata.replaceChildren(stages, prompt);
            await Promise.resolve();
            return { stages, prompt };
        };
        const groups = (block: HTMLElement, key: string) =>
            Array.from(
                block.querySelectorAll<HTMLDetailsElement>("details"),
            ).filter(
                (details) => details.querySelector("summary").title === key,
            );
        initPromptReader();
        let video = await selectVideo(4);
        const initial = groups(video.stages, "stages")[0];
        expect(initial.open).toBe(false);
        initial.querySelector("summary").click();
        video = await selectVideo(8);
        const [first, second] = groups(video.stages, "stages");
        expect(first.open).toBe(true);
        expect(first.querySelector("dd").textContent).toBe("8");
        expect(second.open).toBe(false);
        expect(groups(video.prompt, "stages")[0].open).toBe(false);
        first.querySelector("summary").click();
        groups(video.stages, "clips")[0].querySelector("summary").click();
        video = await selectVideo(16);
        const clips = groups(video.stages, "clips")[0];
        expect(clips.open).toBe(false);
        clips.open = true;
        clips.dispatchEvent(new Event("toggle"));
        expect(groups(video.stages, "stages")[0].open).toBe(false);
    });

    it.each([
        { previous: 0, formatted: 0, loaded: 0 },
        { previous: 150, formatted: 150, loaded: 150 },
        { previous: 600, formatted: 300, loaded: 900 },
        { previous: 600, formatted: 300, userScroll: 170, loaded: 170 },
    ])("preserves video metadata scroll from $previous to $loaded", async ({
        previous,
        formatted,
        userScroll,
        loaded,
    }) => {
        const area = metadata.parentElement;
        const original = globalThis.setCurrentImage;
        const setVideo = () => {
            const video = document.createElement("video");
            video.id = "current_image_img";
            area.querySelector("video")?.remove();
            area.prepend(video);
            metadata.replaceChildren(entry("Video Stages:", "{}"));
            return video;
        };
        let height = 800;
        Object.defineProperties(area, {
            clientHeight: { value: 200 },
            scrollHeight: { get: () => height },
        });
        setVideo();
        area.scrollTop = previous;
        globalThis.setCurrentImage = () => {
            setVideo();
            height = 500;
            area.scrollTop = 250;
        };

        try {
            initPromptReader();
            setCurrentImage("next.webm");
            await Promise.resolve();
            expect(area.scrollTop).toBe(formatted);
            if (userScroll !== undefined) area.scrollTop = userScroll;
            height = 1100;
            area.querySelector("video").dispatchEvent(new Event("loadeddata"));
            expect(area.scrollTop).toBe(loaded);
        } finally {
            globalThis.setCurrentImage = original;
        }
    });

    it("recognizes the bare videostages key and leaves invalid or unrelated entries alone", () => {
        const valid = entry("videostages:", '{"clips":[]}');
        const invalid = entry("Video Stages:", "{bad json}");
        const unrelated = entry("Video Stages Enabled:", "true");
        metadata.append(valid, invalid, unrelated);
        initPromptReader();
        expect(valid.querySelector(".wtd-json-reader").textContent).toContain(
            "Clips",
        );
        expect(invalid.querySelector(".wtd-json-reader")).toBeNull();
        expect(unrelated.querySelector(".wtd-json-reader")).toBeNull();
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
