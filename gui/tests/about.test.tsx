import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/api")>();
    return { ...actual, post_total_api: vi.fn() };
});

import { post_total_api } from "../src/api";
import AboutModal from "../src/About";

const totals = vi.mocked(post_total_api);

afterEach(() => {
    cleanup();
    totals.mockReset();
});

describe("AboutModal", () => {
    it("shows database statistics when the server is online", async () => {
        totals.mockResolvedValue([1234, 56, 78]);

        render(() => <AboutModal online={true} />);
        fireEvent.click(screen.getByText("About"));
        flush();

        expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("About");
        await waitFor(() => expect(screen.getByText(/1,234 records/)).toBeTruthy());

        const paragraph = screen.getByText(/1,234 records/).textContent ?? "";
        expect(paragraph).toContain("56");
        expect(paragraph).toContain("78");
    });

    it("does not query statistics while offline", async () => {
        render(() => <AboutModal online={false} />);
        fireEvent.click(screen.getByText("About"));
        flush();

        expect(screen.getByRole("dialog")).toBeTruthy();
        expect(totals).not.toHaveBeenCalled();
        expect(screen.queryByText(/This server currently contains/)).toBeNull();
    });

    it("closes from the close button", async () => {
        render(() => <AboutModal online={false} />);
        fireEvent.click(screen.getByText("About"));
        flush();

        expect(screen.getByRole("dialog")).toBeTruthy();

        fireEvent.click(screen.getByTitle("Close"));
        flush();

        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("reports statistics failures without breaking the dialog", async () => {
        totals.mockRejectedValue(new Error("stats unavailable"));

        render(() => <AboutModal online={true} />);
        fireEvent.click(screen.getByText("About"));
        flush();

        await waitFor(() => expect(screen.getByText("Statistics unavailable.")).toBeTruthy());
        expect(screen.getByRole("dialog")).toBeTruthy();
    });
});
