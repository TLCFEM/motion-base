import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/api")>();
    return {
        ...actual,
        check_backend: vi.fn(async () => true),
        get_total_api: vi.fn(async () => 42),
    };
});

import App from "../src/App";
import { check_backend } from "../src/api";
import { setTheme } from "../src/theme";

const checkBackend = vi.mocked(check_backend);

const stubMarkdownFetch = () =>
    vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL) => {
            const url = String(input);
            const body = url.includes("client.md") ? "# Client\n\nScripting guide" : "# Motion Base\n\nHello";
            return new Response(body);
        }),
    );

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    checkBackend.mockResolvedValue(true);
    setTheme("light");
    flush();
});

describe("App", () => {
    it("renders the shell with the record total and markdown content", async () => {
        stubMarkdownFetch();

        render(() => <App />);
        flush();

        expect(screen.getByText("Motion Base")).toBeTruthy();
        await waitFor(() => expect(screen.getByText("42 records")).toBeTruthy());
        await waitFor(() => expect(screen.getByText("Hello")).toBeTruthy());

        for (const label of ["Overview", "Scripting", "Jackpot", "Query", "Process"]) {
            expect(screen.getByText(label).closest(".tab")).toBeTruthy();
        }
    });

    it("switches between documentation tabs", async () => {
        stubMarkdownFetch();

        render(() => <App />);
        flush();
        await waitFor(() => expect(screen.getByText("Hello")).toBeTruthy());

        fireEvent.click(screen.getByText("Scripting"));
        flush();

        expect(screen.getByText("Scripting").closest(".tab")?.getAttribute("data-selected")).toBe("true");
        await waitFor(() => expect(screen.getByText("Scripting guide")).toBeTruthy());
    });

    it("reports an unavailable server and disables database tabs", async () => {
        stubMarkdownFetch();
        checkBackend.mockResolvedValue(false);

        render(() => <App />);
        flush();

        await waitFor(() => expect(screen.getAllByText("Server unavailable").length).toBeGreaterThan(0));

        for (const label of ["Jackpot", "Query", "Process"]) {
            const tab = screen.getByText(label).closest(".tab") as HTMLButtonElement;
            expect(tab.disabled).toBe(true);
        }

        expect((screen.getByText("Overview").closest(".tab") as HTMLButtonElement).disabled).toBe(false);
        expect((screen.getByText("Scripting").closest(".tab") as HTMLButtonElement).disabled).toBe(false);
    });

    it("toggles the dark theme from the header switch", async () => {
        stubMarkdownFetch();

        render(() => <App />);
        flush();

        const checkbox = screen.getByLabelText("Dark theme") as HTMLInputElement;
        expect(checkbox.checked).toBe(false);

        fireEvent.click(checkbox);
        flush();

        expect(checkbox.checked).toBe(true);
        expect(document.documentElement.dataset.theme).toBe("dark");
    });
});
