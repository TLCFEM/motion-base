import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SeismicRecord } from "../src/api";
import { QueryTable } from "../src/Query";

afterEach(cleanup);

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const record = (index: number) =>
    new SeismicRecord({
        id: `record-${index}`,
        magnitude: index === 0 ? 9 : 1,
        station_code: "wtmc",
        direction: "ew",
        event_location: [0, 0],
        station_location: [0, 0],
    });

const setup = (count: number) => {
    const records = Array.from({ length: count }, (_, index) => record(index));
    const view = render(() => <QueryTable records={records} onSelect={() => undefined} />);
    const ids = () => [...view.container.querySelectorAll("tbody tr td:first-child")].map((cell) => cell.textContent);
    return { ...view, ids };
};

describe("QueryTable pagination", () => {
    it("paginates the fetched records at ten rows per page", () => {
        const { container, ids } = setup(500);

        expect(container.querySelectorAll("tbody tr")).toHaveLength(10);
        expect(ids()[0]).toBe("record-0");
        expect(screen.getByText("10 / page")).toBeTruthy();
        expect(screen.getByText("· 500 fetched")).toBeTruthy();
        expect(screen.getByText("1 / 50")).toBeTruthy();
    });

    it("reaches every fetched record through the table pages", async () => {
        const { container, ids } = setup(500);

        const first = () => screen.getByTitle("First page") as HTMLButtonElement;
        const previous = () => screen.getByTitle("Previous page") as HTMLButtonElement;
        const next = () => screen.getByTitle("Next page") as HTMLButtonElement;
        const last = () => screen.getByTitle("Last page") as HTMLButtonElement;

        expect(first().disabled).toBe(true);
        expect(previous().disabled).toBe(true);
        expect(next().disabled).toBe(false);
        expect(last().disabled).toBe(false);

        fireEvent.click(next());
        flush();
        await tick();
        expect(ids()[0]).toBe("record-10");
        expect(screen.getByText("2 / 50")).toBeTruthy();

        fireEvent.click(screen.getByTitle("Last page"));
        flush();
        await tick();
        expect(container.querySelectorAll("tbody tr")).toHaveLength(10);
        expect(ids()[0]).toBe("record-490");
        expect(next().disabled).toBe(true);
        expect(last().disabled).toBe(true);

        fireEvent.click(first());
        flush();
        await tick();
        expect(ids()[0]).toBe("record-0");
        expect(first().disabled).toBe(true);
    });

    it("changes the table page size without refetching", async () => {
        const { container, ids } = setup(500);

        fireEvent.click(screen.getByLabelText("More rows per page"));
        flush();
        await tick();
        expect(container.querySelectorAll("tbody tr")).toHaveLength(11);
        expect(ids()[0]).toBe("record-0");
        expect(screen.getByText("11 / page")).toBeTruthy();

        fireEvent.click(screen.getByTitle("Last page"));
        flush();
        await tick();
        expect(ids()[0]).toBe("record-495");
        expect(container.querySelectorAll("tbody tr")).toHaveLength(5);
    });

    it("sorts all fetched records while keeping the table page size", async () => {
        const { container, ids } = setup(60);

        const header = [...container.querySelectorAll("th")].find((cell) => cell.textContent?.includes("Magnitude"));
        header?.click();
        flush();
        await tick();

        expect(container.querySelectorAll("tbody tr")).toHaveLength(10);
        expect(ids()[0]).toBe("record-0");
    });

    it("cycles a descending column through descending, ascending, and unsorted", async () => {
        const { container, ids } = setup(12);

        const header = [...container.querySelectorAll("th")].find((cell) => cell.textContent?.includes("Magnitude")) as HTMLElement;
        const sortMark = () => header.querySelector(".sort-mark")?.textContent;

        header.click();
        flush();
        await tick();
        expect(sortMark()).toBe("▼");
        expect(ids()[0]).toBe("record-0");

        header.click();
        flush();
        await tick();
        expect(sortMark()).toBe("▲");
        expect(ids()[0]).toBe("record-1");

        fireEvent.click(screen.getByTitle("Last page"));
        flush();
        await tick();
        expect(ids().at(-1)).toBe("record-0");

        header.click();
        flush();
        await tick();
        expect(sortMark()).toBe("");
        expect(ids()[0]).toBe("record-0");
        expect(ids()[1]).toBe("record-1");
    });

    it("sorts ascending columns lexicographically and resets to the first page", async () => {
        const { container, ids } = setup(30);

        fireEvent.click(screen.getByTitle("Next page"));
        flush();
        await tick();
        expect(screen.getByText("2 / 3")).toBeTruthy();

        const header = [...container.querySelectorAll("th")].find((cell) => cell.textContent?.includes("ID")) as HTMLElement;
        header.click();
        flush();
        await tick();

        expect(screen.getByText("1 / 3")).toBeTruthy();
        expect(ids()[0]).toBe("record-0");
        expect(ids()[1]).toBe("record-1");
        expect(ids()[2]).toBe("record-10");
    });

    it("sorts from the keyboard and exposes the sort direction", async () => {
        const { container } = setup(5);

        const header = [...container.querySelectorAll("th")].find((cell) => cell.textContent?.includes("Magnitude")) as HTMLElement;
        expect(header.getAttribute("aria-sort")).toBe("none");

        fireEvent.keyDown(header, { key: "Enter" });
        flush();
        await tick();
        expect(header.getAttribute("aria-sort")).toBe("descending");

        fireEvent.keyDown(header, { key: " " });
        flush();
        await tick();
        expect(header.getAttribute("aria-sort")).toBe("ascending");
    });

    it("marks the selected row and reports clicks", () => {
        const records = Array.from({ length: 3 }, (_, index) => record(index));
        const onSelect = vi.fn();
        const selected = records[1];

        const { container } = render(() => <QueryTable records={records} selected={selected} onSelect={onSelect} />);

        const rows = [...container.querySelectorAll("tbody tr")];
        expect(rows[0].classList.contains("selected")).toBe(false);
        expect(rows[1].classList.contains("selected")).toBe(true);

        fireEvent.click(rows[2]);
        expect(onSelect).toHaveBeenCalledWith(records[2]);
    });

    it("disables page-size controls at their bounds", async () => {
        setup(5);

        const fewer = screen.getByLabelText("Fewer rows per page") as HTMLButtonElement;
        const more = screen.getByLabelText("More rows per page") as HTMLButtonElement;

        expect(more.disabled).toBe(true);

        for (let index = 10; index > 1; index--) {
            fireEvent.click(fewer);
            flush();
        }

        expect(fewer.disabled).toBe(true);
        expect(screen.getByText("1 / page")).toBeTruthy();
    });

    it("returns to the first page when the fetched records change", async () => {
        const [records, setRecords] = createSignal(Array.from({ length: 30 }, (_, index) => record(index)));
        const view = render(() => <QueryTable records={records()} onSelect={() => undefined} />);
        const ids = () => [...view.container.querySelectorAll("tbody tr td:first-child")].map((cell) => cell.textContent);

        fireEvent.click(screen.getByTitle("Next page"));
        flush();
        await tick();
        expect(ids()[0]).toBe("record-10");

        setRecords(Array.from({ length: 15 }, (_, index) => record(index)));
        flush();
        await tick();

        expect(ids()[0]).toBe("record-0");
        expect(screen.getByText("1 / 2")).toBeTruthy();
    });
});
