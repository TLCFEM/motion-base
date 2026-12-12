import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("plotly.js-basic-dist-min", () => ({
    default: { newPlot: vi.fn(async () => undefined), purge: vi.fn() },
}));

vi.mock("../src/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/api")>();
    return {
        ...actual,
        check_backend: vi.fn(async () => true),
        get_total_api: vi.fn(async () => 42),
        get_stats: vi.fn(async () => ({
            year: { buckets: [] },
            magnitude: { buckets: [] },
            pga: { buckets: [] },
        })),
    };
});

import App from "../src/App";
import { check_backend, get_total_api, http, setBaseUrl } from "../src/api";
import { setTheme } from "../src/theme";

const checkBackend = vi.mocked(check_backend);
const getTotal = vi.mocked(get_total_api);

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
    vi.restoreAllMocks();
    checkBackend.mockResolvedValue(true);
    getTotal.mockResolvedValue(42);
    setBaseUrl("http://127.0.0.1:8000");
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

    it("shows a fallback when the documentation fails to load", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn(async () => new Response("not found", { status: 404 })),
        );

        render(() => <App />);
        flush();

        await waitFor(() => expect(screen.getByText("Unable to load the documentation.")).toBeTruthy());
    });

    it("keeps the header usable when the record total fails", async () => {
        stubMarkdownFetch();
        getTotal.mockRejectedValue(new Error("total unavailable"));

        render(() => <App />);
        flush();

        await waitFor(() => expect(screen.getByText("Record count unavailable")).toBeTruthy());
        expect(screen.getByText("Overview")).toBeTruthy();
    });

    it("refreshes the record total after connecting to another server", async () => {
        stubMarkdownFetch();
        getTotal.mockResolvedValueOnce(42).mockResolvedValueOnce(99);
        vi.spyOn(http, "get").mockResolvedValue({ data: {} } as any);

        render(() => <App />);
        flush();
        await waitFor(() => expect(screen.getByText("42 records")).toBeTruthy());

        fireEvent.click(screen.getByText("Change Server"));
        flush();

        fireEvent.input(screen.getByLabelText("Server", { selector: "input" }), {
            target: { value: "http://example.test" },
        });
        flush();
        fireEvent.click(screen.getByText("Change"));

        await waitFor(() => expect(screen.getByText("99 records")).toBeTruthy());
        expect(getTotal).toHaveBeenCalledTimes(2);
    });
});
