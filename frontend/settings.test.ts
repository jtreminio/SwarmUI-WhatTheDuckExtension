import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { escapeAttr, escapeHtml } from "./escape";
import {
    type ArchRowOptions,
    readArchMappings,
    renderArchMappingRows,
    renderMappingSelect,
    renderSettingsForm,
    SERVER_PATH_PLACEHOLDER_FALLBACK,
    serverPathPlaceholder,
    whatTheDuck,
} from "./settings";

const ROW_OPTIONS: ArchRowOptions = {
    architectures: ["Anima", "Pony", "SDXL 1.0"],
    checkpointFolders: ["anima", "pony"],
    loraFolders: ["anima", "anima/loras", "pony"],
};

describe("settings pure renderers", () => {
    describe("escapeHtml", () => {
        it("escapes HTML-significant characters", () => {
            expect(escapeHtml("<b>&\"'</b>")).toBe(
                "&lt;b&gt;&amp;\"'&lt;/b&gt;",
            );
        });

        it("leaves plain text untouched", () => {
            expect(escapeHtml("season_01.txt")).toBe("season_01.txt");
        });
    });

    describe("serverPathPlaceholder", () => {
        it("uses the server's base path when it is known", () => {
            expect(serverPathPlaceholder("  /workspace  ")).toBe("/workspace");
        });

        it("falls back when the path is missing or blank", () => {
            expect(serverPathPlaceholder(undefined)).toBe(
                SERVER_PATH_PLACEHOLDER_FALLBACK,
            );
            expect(serverPathPlaceholder("   ")).toBe(
                SERVER_PATH_PLACEHOLDER_FALLBACK,
            );
        });
    });

    describe("renderSettingsForm", () => {
        it("checks keyboard navigation when enabled in state", () => {
            const html = renderSettingsForm({
                keyboardNavigationEnabled: true,
                trimPromptVariables: false,
                archFolderMappings: [],
                clipboardPathFrom: "",
                clipboardPathTo: "",
            });

            const wrapper = document.createElement("div");
            wrapper.innerHTML = html;

            const keyboardNav = wrapper.querySelector<HTMLInputElement>(
                "#whattheduck-keyboard-nav",
            );
            expect(keyboardNav?.checked).toBe(true);
        });

        it("leaves keyboard navigation unchecked when disabled in state", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderSettingsForm({
                keyboardNavigationEnabled: false,
                trimPromptVariables: false,
                archFolderMappings: [],
                clipboardPathFrom: "",
                clipboardPathTo: "",
            });

            const keyboardNav = wrapper.querySelector<HTMLInputElement>(
                "#whattheduck-keyboard-nav",
            );
            expect(keyboardNav?.checked).toBe(false);
        });

        it("checks prompt-variable trimming when enabled in state", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderSettingsForm({
                keyboardNavigationEnabled: false,
                trimPromptVariables: true,
                archFolderMappings: [],
                clipboardPathFrom: "",
                clipboardPathTo: "",
            });

            expect(
                wrapper.querySelector<HTMLInputElement>(
                    "#whattheduck-trim-prompt-variables",
                )?.checked,
            ).toBe(true);
        });

        it("includes the containers the controller later populates", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderSettingsForm({
                keyboardNavigationEnabled: false,
                trimPromptVariables: false,
                archFolderMappings: [],
                clipboardPathFrom: "",
                clipboardPathTo: "",
            });

            expect(wrapper.querySelector("#whattheduck-form")).not.toBeNull();
            expect(
                wrapper.querySelector("#whattheduck-arch-mappings"),
            ).not.toBeNull();
            expect(
                wrapper.querySelector("#whattheduck-arch-add"),
            ).not.toBeNull();
        });

        it("shows the server's own base path as the server-prefix placeholder", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderSettingsForm({
                keyboardNavigationEnabled: false,
                trimPromptVariables: false,
                archFolderMappings: [],
                clipboardPathFrom: "",
                clipboardPathTo: "",
                serverRootPath: "/opt/SwarmUI",
            });

            expect(
                wrapper.querySelector<HTMLInputElement>(
                    "#whattheduck-clipboard-from",
                )?.placeholder,
            ).toBe("/opt/SwarmUI");
        });

        it("falls back to a generic placeholder before the server reports its path", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderSettingsForm({
                keyboardNavigationEnabled: false,
                trimPromptVariables: false,
                archFolderMappings: [],
                clipboardPathFrom: "",
                clipboardPathTo: "",
            });

            expect(
                wrapper.querySelector<HTMLInputElement>(
                    "#whattheduck-clipboard-from",
                )?.placeholder,
            ).toBe(SERVER_PATH_PLACEHOLDER_FALLBACK);
        });

        it("seeds the clipboard path-mapping inputs from state", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderSettingsForm({
                keyboardNavigationEnabled: false,
                trimPromptVariables: false,
                archFolderMappings: [],
                clipboardPathFrom: "/workspace",
                clipboardPathTo: "~/swarm-data",
            });

            expect(
                wrapper.querySelector<HTMLInputElement>(
                    "#whattheduck-clipboard-from",
                )?.value,
            ).toBe("/workspace");
            expect(
                wrapper.querySelector<HTMLInputElement>(
                    "#whattheduck-clipboard-to",
                )?.value,
            ).toBe("~/swarm-data");
        });

        it("seeds the mapping rows from state", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderSettingsForm({
                keyboardNavigationEnabled: false,
                trimPromptVariables: false,
                archFolderMappings: [
                    {
                        architectures: ["Anima", "Pony"],
                        baseFolder: "Stable-Diffusion",
                        checkpointFolder: "anima",
                        loraFolder: "anima/loras",
                    },
                ],
                clipboardPathFrom: "",
                clipboardPathTo: "",
            });

            const row = wrapper.querySelector("[data-wtd-arch-row]");
            expect(row).not.toBeNull();
            const archSelect =
                row?.querySelector<HTMLSelectElement>(".wtd-arch-select");
            expect(
                Array.from(archSelect?.selectedOptions ?? []).map(
                    (o) => o.value,
                ),
            ).toEqual(["Anima", "Pony"]);
            // Folder values not present in the (empty in jsdom) coreModelMap
            // folder lists are injected as options so they still round-trip.
            expect(
                row?.querySelector<HTMLSelectElement>(".wtd-arch-checkpoint")
                    ?.value,
            ).toBe("anima");
            expect(
                row?.querySelector<HTMLSelectElement>(".wtd-arch-lora")?.value,
            ).toBe("anima/loras");
        });
    });

    describe("escapeAttr", () => {
        it("escapes double quotes on top of HTML escaping", () => {
            expect(escapeAttr('a"b<c>&d')).toBe("a&quot;b&lt;c&gt;&amp;d");
        });
    });

    describe("renderMappingSelect", () => {
        it("renders a SwarmUI-styled dropdown with a placeholder and selects the value", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderMappingSelect(
                "wtd-arch-checkpoint",
                "(No checkpoint folder)",
                ["anima", "pony"],
                "pony",
            );
            const select = wrapper.querySelector<HTMLSelectElement>("select");
            expect(select?.classList.contains("auto-dropdown")).toBe(true);
            expect(select?.classList.contains("wtd-arch-checkpoint")).toBe(
                true,
            );
            expect(select?.value).toBe("pony");
            expect(select?.options[0]?.value).toBe("");
            expect(select?.options[0]?.textContent).toBe(
                "(No checkpoint folder)",
            );
            expect(select?.options.length).toBe(3);
        });

        it("defaults to the empty placeholder when no value is set", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderMappingSelect(
                "wtd-arch-lora",
                "(No LoRA folder)",
                ["anima"],
                "",
            );
            expect(
                wrapper.querySelector<HTMLSelectElement>("select")?.value,
            ).toBe("");
        });

        it("injects an unknown value as an extra option so it round-trips", () => {
            const wrapper = document.createElement("div");
            wrapper.innerHTML = renderMappingSelect(
                "wtd-arch-checkpoint",
                "(No checkpoint folder)",
                ["anima"],
                "brand/new-folder",
            );
            const select = wrapper.querySelector<HTMLSelectElement>("select");
            expect(select?.value).toBe("brand/new-folder");
            expect(select?.options.length).toBe(3);
        });

        it("escapes values to prevent markup injection", () => {
            const html = renderMappingSelect(
                "wtd-arch-checkpoint",
                "(No checkpoint folder)",
                [],
                '"><script>alert(1)</script>',
            );
            expect(html).not.toContain("<script>");
            expect(html).toContain("&quot;&gt;&lt;script&gt;");
        });
    });

    describe("arch mapping rows", () => {
        it("round-trips rows through the DOM via readArchMappings", () => {
            const wrapper = document.createElement("tbody");
            wrapper.innerHTML = renderArchMappingRows(
                [
                    {
                        architectures: ["Anima", "SDXL 1.0"],
                        baseFolder: "Stable-Diffusion",
                        checkpointFolder: "anima",
                        loraFolder: "anima",
                    },
                    {
                        architectures: ["Pony"],
                        baseFolder: "Stable-Diffusion",
                        checkpointFolder: "",
                        loraFolder: "pony",
                    },
                ],
                ROW_OPTIONS,
            );

            expect(readArchMappings(wrapper)).toEqual([
                {
                    architectures: ["Anima", "SDXL 1.0"],
                    baseFolder: "Stable-Diffusion",
                    checkpointFolder: "anima",
                    loraFolder: "anima",
                },
                {
                    architectures: ["Pony"],
                    baseFolder: "Stable-Diffusion",
                    checkpointFolder: "",
                    loraFolder: "pony",
                },
            ]);
        });

        it("offers exactly two base folders and saves changes to the selection", () => {
            const wrapper = document.createElement("tbody");
            wrapper.innerHTML = renderArchMappingRows(
                [
                    {
                        architectures: ["Anima"],
                        checkpointFolder: "anima",
                        loraFolder: "anima",
                        baseFolder: "diffusion_models",
                    },
                ],
                ROW_OPTIONS,
            );
            const select =
                wrapper.querySelector<HTMLSelectElement>(".wtd-arch-base");
            expect(
                Array.from(select?.options ?? []).map((option) => option.value),
            ).toEqual(["Stable-Diffusion", "diffusion_models"]);
            expect(readArchMappings(wrapper)[0].baseFolder).toBe(
                "diffusion_models",
            );
            if (select) select.value = "Stable-Diffusion";
            expect(readArchMappings(wrapper)[0].baseFolder).toBe(
                "Stable-Diffusion",
            );
        });

        it("drops incomplete rows when reading back", () => {
            const wrapper = document.createElement("tbody");
            wrapper.innerHTML = renderArchMappingRows(
                [
                    {
                        architectures: [],
                        baseFolder: "Stable-Diffusion",
                        checkpointFolder: "x",
                        loraFolder: "",
                    },
                    {
                        architectures: ["Anima"],
                        baseFolder: "Stable-Diffusion",
                        checkpointFolder: "",
                        loraFolder: "",
                    },
                    {
                        architectures: ["Pony"],
                        baseFolder: "Stable-Diffusion",
                        checkpointFolder: "pony",
                        loraFolder: "",
                    },
                ],
                ROW_OPTIONS,
            );

            expect(readArchMappings(wrapper)).toEqual([
                {
                    architectures: ["Pony"],
                    baseFolder: "Stable-Diffusion",
                    checkpointFolder: "pony",
                    loraFolder: "",
                },
            ]);
        });
    });
});

describe("output filename normalization setting", () => {
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    it.each([
        undefined,
        false,
        true,
    ])("loads saved value %s and submits a changed value", (savedValue) => {
        jest.useFakeTimers();
        const container = document.createElement("div");
        document.body.appendChild(container);
        globalThis.registerNewTool = jest.fn(() => container);
        const requests: {
            route: string;
            data: Record<string, unknown>;
        }[] = [];
        globalThis.genericRequest = ((route, data, callback) => {
            requests.push({ route, data });
            const complete = callback as (response: unknown) => void;
            complete({
                success: true,
                keyboardNavigationEnabled: false,
                normalizeOutputFilenames: savedValue,
            });
        }) as typeof genericRequest;

        whatTheDuck.init();
        const checkbox = document.getElementById(
            "whattheduck-normalize-output-filenames",
        ) as HTMLInputElement;
        expect(checkbox.checked).toBe(savedValue ?? false);
        checkbox.checked = !checkbox.checked;
        document
            .getElementById("whattheduck-form")
            ?.dispatchEvent(new Event("submit", { cancelable: true }));

        expect(requests.at(-1)).toMatchObject({
            route: "WhatTheDuckSaveSettings",
            data: { normalizeOutputFilenames: !(savedValue ?? false) },
        });
        jest.runOnlyPendingTimers();
    });
});

describe("metadata column width setting", () => {
    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        document.body.innerHTML = "";
    });

    it("loads saved width and submits a changed width", () => {
        jest.useFakeTimers();
        const container = document.createElement("div");
        document.body.appendChild(container);
        globalThis.registerNewTool = jest.fn(() => container);
        const requests: {
            route: string;
            data: Record<string, unknown>;
        }[] = [];
        globalThis.genericRequest = ((route, data, callback) => {
            requests.push({ route, data });
            const complete = callback as (response: unknown) => void;
            complete({
                success: true,
                keyboardNavigationEnabled: false,
                metadataColumnMinWidth: 380,
            });
        }) as typeof genericRequest;

        whatTheDuck.init();
        const input = document.getElementById(
            "whattheduck-metadata-column-width",
        ) as HTMLInputElement;
        expect(input.value).toBe("380");
        input.value = "300";
        document
            .getElementById("whattheduck-form")
            ?.dispatchEvent(new Event("submit", { cancelable: true }));
        expect(requests.at(-1)).toMatchObject({
            route: "WhatTheDuckSaveSettings",
            data: { metadataColumnMinWidth: 300 },
        });
        jest.runOnlyPendingTimers();
    });
});

describe("MiniMax H3 Image text encoder setting", () => {
    afterEach(() => {
        jest.useRealTimers();
        document.body.innerHTML = "";
        Reflect.deleteProperty(globalThis, "installFeatureById");
    });

    it.each([
        [undefined, "32b", false],
        ["8b", "8b", true],
        ["4b", "4b", true],
    ])("loads %s and saves a new selection", (saved, expected, installed) => {
        jest.useFakeTimers();
        const container = document.createElement("div");
        document.body.appendChild(container);
        globalThis.registerNewTool = jest.fn(() => container);
        globalThis.installFeatureById = jest.fn();
        const requests: { route: string; data: Record<string, unknown> }[] = [];
        globalThis.genericRequest = ((route, data, callback) => {
            requests.push({ route, data });
            (callback as (response: unknown) => void)({
                success: true,
                keyboardNavigationEnabled: false,
                miniMaxImageTextEncoder: saved,
                clipProjInstalled: installed,
            });
        }) as typeof genericRequest;

        whatTheDuck.init();
        const select = container.querySelector<HTMLSelectElement>(
            "#whattheduck-minimax-image-text-encoder",
        );
        expect(select?.value).toBe(expected);
        expect(Array.from(select?.options ?? [], ({ value }) => value)).toEqual(
            ["32b", "8b", "4b"],
        );

        const installer = container.querySelector<HTMLElement>(
            "#whattheduck-install-clipproj",
        );
        expect(installer?.hidden).toBe(installed);
        if (!installed) {
            installer?.querySelector("button")?.click();
            expect(installFeatureById).toHaveBeenCalledWith(
                "clipproj",
                "whattheduck-install-clipproj",
            );
        }
        if (select) select.value = "4b";
        container
            .querySelector("form")
            ?.dispatchEvent(new Event("submit", { cancelable: true }));
        expect(requests.at(-1)).toMatchObject({
            route: "WhatTheDuckSaveSettings",
            data: { miniMaxImageTextEncoder: "4b" },
        });
        jest.runOnlyPendingTimers();
    });
});
