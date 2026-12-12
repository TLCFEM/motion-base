import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("plotly.js-basic-dist-min", () => ({
    default: { newPlot: vi.fn(async () => undefined), purge: vi.fn() },
}));

vi.mock("../src/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/api")>();
    return { ...actual, jackpot_waveform_api: vi.fn() };
});

import Plotly from "plotly.js-basic-dist-min";
import { jackpot_waveform_api, SeismicRecord } from "../src/api";
import Jackpot from "../src/Jackpot";

const jackpot = vi.mocked(jackpot_waveform_api);
const newPlot = vi.mocked(Plotly.newPlot);

const record = (id: string) =>
    new SeismicRecord({
        id,
        file_name: `${id}.V2A`,
        region: "canterbury",
        category: "strong",
        direction: "ew",
        magnitude: 6.2,
        depth: 12,
        maximum_acceleration: -345.678,
        sampling_frequency: 100,
        sampling_frequency_unit: "Hz",
        event_time: "2016-11-13T11:02:56",
        event_location: [173.02, -42.69],
        station_location: [173.054, -42.619],
        time_interval: 0.01,
        waveform: [0.1, 0.2, 0.3],
    });

afterEach(() => {
    cleanup();
    jackpot.mockReset();
    newPlot.mockClear();
});

describe("Jackpot", () => {
    it("renders metadata for the fetched record", async () => {
        jackpot.mockResolvedValue(record("rec-1"));

        render(() => <Jackpot />);

        await waitFor(() => expect(screen.getByText("rec-1")).toBeTruthy());

        expect(screen.getByText("CANTERBURY")).toBeTruthy();
        expect(screen.getByText("STRONG")).toBeTruthy();
        expect(screen.getByText("EW")).toBeTruthy();
        expect(screen.getByText("6.2")).toBeTruthy();
        expect(screen.getByText("345.68")).toBeTruthy();
        expect(screen.getByText("Sampling Frequency (Hz)")).toBeTruthy();
    });

    it("fetches another record from the next button", async () => {
        jackpot.mockResolvedValueOnce(record("rec-1")).mockResolvedValueOnce(record("rec-2"));

        render(() => <Jackpot />);
        await waitFor(() => expect(screen.getByText("rec-1")).toBeTruthy());

        fireEvent.click(screen.getByLabelText("Next record"));
        await waitFor(() => expect(jackpot).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.getByText("rec-2")).toBeTruthy());
    });

    it("reports failures and retries the fetch", async () => {
        jackpot.mockRejectedValueOnce(new Error("Jackpot failed")).mockResolvedValueOnce(record("rec-2"));

        render(() => <Jackpot />);

        await waitFor(() => expect(screen.getByText("Jackpot failed")).toBeTruthy());

        fireEvent.click(screen.getByText("Try again"));

        await waitFor(() => expect(jackpot).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(screen.getByText("rec-2")).toBeTruthy());
    });

    it("keeps at least one visualization enabled", async () => {
        jackpot.mockResolvedValue(record("rec-1"));

        render(() => <Jackpot />);
        await waitFor(() => expect(screen.getByText("rec-1")).toBeTruthy());

        const map = screen.getByRole("checkbox", { name: "Map" }) as HTMLInputElement;
        const waveform = screen.getByRole("checkbox", { name: "Waveform" }) as HTMLInputElement;

        fireEvent.click(map);
        flush();
        expect(map.checked).toBe(false);
        expect(document.querySelector("#epicenter")).toBeNull();
        expect(waveform.disabled).toBe(true);

        fireEvent.click(waveform);
        flush();
        expect(document.querySelector("#canvas")).toBeTruthy();

        fireEvent.click(map);
        flush();
        expect(map.checked).toBe(true);
        expect(waveform.disabled).toBe(false);
    });

    it("draws the waveform when one is returned", async () => {
        jackpot.mockResolvedValue(record("rec-1"));

        render(() => <Jackpot />);
        await waitFor(() => expect(screen.getByText("rec-1")).toBeTruthy());
        await waitFor(() => expect(newPlot).toHaveBeenCalled());

        expect(newPlot.mock.calls[0][0]).toBe("canvas");
        expect((newPlot.mock.calls[0][1] as any[])[0].name).toBe("rec-1");
    });
});
