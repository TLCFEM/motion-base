import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/api")>();
    return { ...actual, query_api: vi.fn() };
});

import { query_api, SeismicRecord } from "../src/api";
import QueryDatabase from "../src/Query";

const queryApi = vi.mocked(query_api);

const records = [
    new SeismicRecord({ id: "rec-0", magnitude: 5, station_code: "wtmc", direction: "ew" }),
    new SeismicRecord({ id: "rec-1", magnitude: 6, station_code: "wtmc", direction: "ns" }),
];

afterEach(() => {
    cleanup();
    queryApi.mockReset();
});

const ids = () => [...document.querySelectorAll("tbody tr td:first-child")].map((cell) => cell.textContent);

describe("QueryDatabase", () => {
    it("runs a search and shows the returned records", async () => {
        queryApi.mockResolvedValue(records);

        render(() => <QueryDatabase />);
        flush();

        fireEvent.click(screen.getByText("Search"));
        await waitFor(() => expect(queryApi).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(ids()).toEqual(["rec-0", "rec-1"]));

        expect(screen.getByText("· 2 fetched")).toBeTruthy();
        expect((screen.getByText("Download").closest("button") as HTMLButtonElement).disabled).toBe(false);
    });

    it("maps form fields and the map area into the query config", async () => {
        queryApi.mockResolvedValue([]);

        render(() => <QueryDatabase />);
        flush();

        fireEvent.input(screen.getByLabelText("Page Size", { selector: "input" }), { target: { value: "25" } });
        fireEvent.input(screen.getByLabelText("Min Magnitude", { selector: "input" }), { target: { value: "4.5" } });
        fireEvent.input(screen.getByLabelText("Station Code", { selector: "input" }), { target: { value: "WTMC" } });
        flush();

        fireEvent.click(screen.getByText("Search"));
        await waitFor(() => expect(queryApi).toHaveBeenCalledTimes(1));

        const config = queryApi.mock.calls[0][0];
        expect(config.pagination.page_size).toBe(25);
        expect(config.min_magnitude).toBe(4.5);
        expect(config.station_code).toBe("WTMC");
        expect(config.event_location).toHaveLength(2);
        expect(config.max_event_distance).toBeGreaterThanOrEqual(0);
    });

    it("clears records, selection, and form values", async () => {
        queryApi.mockResolvedValue(records);

        render(() => <QueryDatabase />);
        flush();

        fireEvent.input(screen.getByLabelText("Station Code", { selector: "input" }), { target: { value: "WTMC" } });
        flush();
        fireEvent.click(screen.getByText("Search"));
        await waitFor(() => expect(ids()).toEqual(["rec-0", "rec-1"]));

        fireEvent.click(screen.getByText("Clear"));
        flush();

        expect(ids()).toEqual([]);
        expect((screen.getByLabelText("Station Code", { selector: "input" }) as HTMLInputElement).value).toBe("");
        expect((screen.getByText("Download").closest("button") as HTMLButtonElement).disabled).toBe(true);
    });

    it("selects and deselects a table row", async () => {
        queryApi.mockResolvedValue(records);

        render(() => <QueryDatabase />);
        flush();

        fireEvent.click(screen.getByText("Search"));
        await waitFor(() => expect(ids()).toEqual(["rec-0", "rec-1"]));

        const rows = () => [...document.querySelectorAll("tbody tr")];
        fireEvent.click(rows()[0]);
        flush();
        expect(rows()[0].classList.contains("selected")).toBe(true);

        fireEvent.click(rows()[0]);
        flush();
        expect(rows()[0].classList.contains("selected")).toBe(false);
    });

    it("shows search failures in an error dialog", async () => {
        queryApi.mockRejectedValue(new Error("Query failed"));

        render(() => <QueryDatabase />);
        flush();

        fireEvent.click(screen.getByText("Search"));

        await waitFor(() => expect(screen.getByText("Query failed")).toBeTruthy());
        expect(ids()).toEqual([]);

        fireEvent.click(screen.getByText("Dismiss"));
        flush();
        expect(screen.queryByText("Query failed")).toBeNull();
    });
});
