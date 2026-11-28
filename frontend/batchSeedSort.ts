import { parseSwarmMetadata } from "./redo";

const tileSeed = (tile: HTMLElement): bigint | null => {
    const metadata = tile.dataset.metadata?.replace(
        /("seed"\s*:\s*)(-?\d{16,})(?=\s*[,}])/g,
        '$1"$2"',
    );
    const seed = parseSwarmMetadata(metadata)?.sui_image_params?.seed;
    if (typeof seed === "number" && Number.isSafeInteger(seed)) {
        return BigInt(seed);
    }
    return typeof seed === "string" && /^-?\d+$/.test(seed)
        ? BigInt(seed)
        : null;
};

interface BatchGroup {
    first: HTMLElement;
    wrapper: HTMLElement | null;
    tiles: { tile: HTMLElement; seed: bigint | null }[];
}

const sortBatches = (sidebar: HTMLElement): void => {
    const groups = new Map<string, BatchGroup>();
    for (const tile of sidebar.querySelectorAll<HTMLElement>(
        ".image-block[data-request_id]",
    )) {
        const requestId = tile.dataset.request_id;
        if (!requestId) continue;
        let group = groups.get(requestId);
        if (!group) {
            group = { first: tile, wrapper: null, tiles: [] };
            groups.set(requestId, group);
        }
        group.wrapper ??= tile.closest<HTMLElement>(".batch-container");
        group.tiles.push({ tile, seed: tileSeed(tile) });
    }

    for (const { first, wrapper, tiles } of groups.values()) {
        if (wrapper && first.parentElement === sidebar) first.before(wrapper);
        const parent = wrapper ?? sidebar;
        let next = wrapper ? wrapper.firstElementChild : first;
        tiles.sort(({ seed: a }, { seed: b }) => {
            if (a === b) return 0;
            if (a === null) return 1;
            if (b === null) return -1;
            return a > b ? -1 : 1;
        });
        for (const { tile } of tiles) {
            if (tile === next) next = tile.nextElementSibling;
            else parent.insertBefore(tile, next);
        }
    }
};

export const initBatchSeedSort = (): void => {
    const menu = document.getElementById("popover_batchgear");
    if (!menu || document.getElementById("wtd-sort-by-seed")) return;

    const row = document.createElement("div");
    row.className = "batchgear-toggler";
    row.title =
        "Group images by generation request and sort each batch by seed, highest first.";
    const button = document.createElement("button");
    button.type = "button";
    button.id = "wtd-sort-by-seed";
    button.className = "basic-button translate";
    button.textContent = "Sort by Seed";
    button.addEventListener("click", () => {
        const batch = document.getElementById("current_image_batch");
        if (batch) sortBatches(batch);
    });
    row.append(button);
    menu.append(row);
};
