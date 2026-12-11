import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("plotly.js-basic-dist-min", () => ({
    default: { newPlot: vi.fn(async () => undefined), purge: vi.fn() },
}));

vi.mock("../src/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/api")>();
    return { ...actual, process_api: vi.fn() };
});

import { process_api } from "../src/api";
import Process from "../src/Process";

const processApi = vi.mocked(process_api);

const result = {
    id: "rec-1",
    file_name: "rec-1.V1A",
    waveform: [],
    spectrum: [],
    period: [],
} as any;

afterEach(() => {
    cleanup();
    processApi.mockReset();
});

describe("Process", () => {
    it("gates filter and response-spectrum fields behind their checkboxes", async () => {
        render(() => <Process />);

        const filter = screen.getByRole("checkbox", { name: "Apply Filter" }) as HTMLInputElement;
        const upsampling = screen.getByLabelText("Upsampling", { selector: "input" }) as HTMLInputElement;
        expect(upsampling.disabled).toBe(true);

        fireEvent.click(filter);
        flush();
        expect(upsampling.disabled).toBe(false);

        const response = screen.getByRole("checkbox", { name: "Compute Response Spectrum" }) as HTMLInputElement;
        const damping = screen.getByLabelText("Damping Ratio", { selector: "input" }) as HTMLInputElement;
        expect(damping.disabled).toBe(true);

        fireEvent.click(response);
        flush();
        expect(damping.disabled).toBe(false);
    });

    it("flags out-of-range numeric options as invalid", () => {
        render(() => <Process />);

        fireEvent.click(screen.getByRole("checkbox", { name: "Apply Filter" }));
        flush();

        const filterLength = screen.getByLabelText("Filter Length", { selector: "input" }) as HTMLInputElement;
        fireEvent.input(filterLength, { target: { value: "4" } });
        flush();

        expect(filterLength.closest(".field")?.getAttribute("data-invalid")).toBe("true");
    });

    it("processes a record, appends the result, and resets", async () => {
        processApi.mockResolvedValue(result);

        render(() => <Process />);

        const processButton = screen.getByText("Process").closest("button") as HTMLButtonElement;
        const download = screen.getByText("Download").closest("button") as HTMLButtonElement;
        expect(processButton.disabled).toBe(true);
        expect(download.disabled).toBe(true);

        const id = screen.getByLabelText("ID", { selector: "input" }) as HTMLInputElement;
        fireEvent.input(id, { target: { value: "rec-1" } });
        flush();

        expect(processButton.disabled).toBe(false);

        fireEvent.click(processButton);
        await waitFor(() => expect(processApi).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(download.disabled).toBe(false));

        expect(processApi.mock.calls[0][0]).toBe("rec-1");

        fireEvent.click(screen.getByText("Reset"));
        flush();

        expect((screen.getByLabelText("ID", { selector: "input" }) as HTMLInputElement).value).toBe("");
        expect(download.disabled).toBe(true);
    });

    it("shows backend failures in an error dialog", async () => {
        processApi.mockRejectedValue(new Error("Processing failed"));

        render(() => <Process />);

        fireEvent.input(screen.getByLabelText("ID", { selector: "input" }), { target: { value: "rec-1" } });
        flush();
        fireEvent.click(screen.getByText("Process"));

        await waitFor(() => expect(screen.getByText("Processing failed")).toBeTruthy());

        fireEvent.click(screen.getByText("Dismiss"));
        flush();
        expect(screen.queryByText("Processing failed")).toBeNull();
    });
});
