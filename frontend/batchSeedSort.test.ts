import { beforeEach, expect, it } from "@jest/globals";
import { initBatchSeedSort } from "./batchSeedSort";

let batch: HTMLElement;
let button: HTMLButtonElement;

beforeEach(() => {
    document.body.innerHTML =
        '<div id="popover_batchgear"></div><div id="current_image_batch"></div>';
    initBatchSeedSort();
    batch = document.getElementById("current_image_batch");
    button = document.querySelector("#popover_batchgear button");
});

const tile = (
    request: string,
    rawSeed: string,
    parent = batch,
): HTMLElement => {
    const element = document.createElement("div");
    element.className = "image-block";
    element.dataset.request_id = request;
    element.dataset.batch_id = `${request}_${parent.children.length}`;
    element.dataset.metadata = `{"sui_image_params":{"seed":${rawSeed}}}`;
    parent.append(element);
    return element;
};

it("regroups three interleaved four-image requests and sorts each by descending seed", () => {
    const groups = new Map<string, HTMLElement[]>();
    for (const seed of [3, 1, 4, 2]) {
        for (const request of ["b", "c", "a"]) {
            const group = groups.get(request) ?? [];
            group[seed - 1] = tile(request, String(seed));
            groups.set(request, group);
        }
    }
    button.click();
    expect(Array.from(batch.children)).toEqual(
        [...groups.values()].flatMap((group) => group.reverse()),
    );
});

it("preserves ties and places seedless tiles at the end of their batch", () => {
    const a10 = tile("a", "10");
    const bMax = tile("b", "9223372036854775807");
    const a2 = tile("a", '"2"');
    const unknown = tile("a", "null");
    const bLower = tile("b", "9223372036854775806");
    const another2 = tile("a", "2");
    button.click();
    expect(Array.from(batch.children)).toEqual([
        a10,
        a2,
        another2,
        unknown,
        bMax,
        bLower,
    ]);
});

it("groups loose tiles alongside an existing batch container", () => {
    const looseHigh = tile("a", "5");
    const group = document.createElement("div");
    group.className = "batch-container";
    batch.append(group);
    const high = tile("b", "12", group);
    const low = tile("b", "1", group);
    const looseLow = tile("a", "0");

    button.click();
    expect(Array.from(batch.children)).toEqual([looseHigh, looseLow, group]);
    expect(Array.from(group.children)).toEqual([high, low]);
});

it("reunites a request split by a change to Separate Batches", () => {
    const loose = tile("a", "4");
    const other = tile("b", "2");
    const wrapper = document.createElement("div");
    wrapper.className = "batch-container";
    batch.append(wrapper);
    const wrapped = tile("a", "1", wrapper);
    button.click();
    expect(Array.from(batch.children)).toEqual([wrapper, other]);
    expect(Array.from(wrapper.children)).toEqual([loose, wrapped]);
});
