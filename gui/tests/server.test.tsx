import { cleanup, fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("plotly.js-basic-dist-min", () => ({
    default: { newPlot: vi.fn(async () => undefined), purge: vi.fn() },
}));

vi.mock("../src/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../src/api")>();
    return { ...actual, get_stats: vi.fn() };
});

import { get_stats, getBaseUrl, http, setBaseUrl } from "../src/api";
import ServerModal from "../src/Server";

const stats = vi.mocked(get_stats);

const sampleStats = {
    year: { buckets: [{ key: 2011, doc_count: 5 }] },
    magnitude: { buckets: [{ key: 5, doc_count: 3 }] },
    pga: { buckets: [{ key: 100, doc_count: 2 }] },
};

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    stats.mockReset();
    setBaseUrl("http://127.0.0.1:8000");
});

describe("ServerModal", () => {
    it("loads and renders server statistics when opened", async () => {
        stats.mockResolvedValue(sampleStats);

        render(() => <ServerModal onConnected={() => undefined} />);
        fireEvent.click(screen.getByText("Change Server"));
        flush();

        expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("Server");
        await waitFor(() => expect(document.querySelectorAll(".histogram")).toHaveLength(3));
        expect(stats).toHaveBeenCalledTimes(1);
    });

    it("reports statistics failures inside the dialog", async () => {
        stats.mockRejectedValue(new Error("stats unavailable"));

        render(() => <ServerModal onConnected={() => undefined} />);
        fireEvent.click(screen.getByText("Change Server"));
        flush();

        await waitFor(() => expect(screen.getByText("No statistics available.")).toBeTruthy());
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    it("switches to a reachable server and reports the connection", async () => {
        stats.mockResolvedValue(sampleStats);
        const onConnected = vi.fn();
        const get = vi.spyOn(http, "get").mockResolvedValue({ data: {} } as any);

        render(() => <ServerModal onConnected={onConnected} />);
        fireEvent.click(screen.getByText("Change Server"));
        flush();

        const input = screen.getByLabelText("Server", { selector: "input" }) as HTMLInputElement;
        fireEvent.input(input, { target: { value: "http://example.test/" } });
        flush();

        fireEvent.click(screen.getByText("Change"));
        await waitFor(() => expect(onConnected).toHaveBeenCalledTimes(1));

        expect(get).toHaveBeenCalledWith("http://example.test/alive", { timeout: 5000 });
        expect(getBaseUrl()).toBe("http://example.test");
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("keeps the dialog open and reports an unreachable server", async () => {
        stats.mockResolvedValue(sampleStats);
        const onConnected = vi.fn();
        vi.spyOn(http, "get").mockRejectedValue(new Error("Network Error"));

        render(() => <ServerModal onConnected={onConnected} />);
        fireEvent.click(screen.getByText("Change Server"));
        flush();

        fireEvent.click(screen.getByText("Change"));
        await waitFor(() => expect(screen.getByText("Network Error")).toBeTruthy());

        expect(onConnected).not.toHaveBeenCalled();
        expect(getBaseUrl()).toBe("http://127.0.0.1:8000");
        expect(screen.getByRole("dialog")).toBeTruthy();
    });

    it("rejects an empty server URL without a request", async () => {
        stats.mockResolvedValue(sampleStats);
        const get = vi.spyOn(http, "get");

        render(() => <ServerModal onConnected={() => undefined} />);
        fireEvent.click(screen.getByText("Change Server"));
        flush();

        const input = screen.getByLabelText("Server", { selector: "input" }) as HTMLInputElement;
        fireEvent.input(input, { target: { value: "   " } });
        flush();

        fireEvent.click(screen.getByText("Change"));
        flush();

        await waitFor(() => expect(screen.getByText("Enter a server URL.")).toBeTruthy());
        expect(get).not.toHaveBeenCalled();
    });

    it("closes without changing the server when cancelled", async () => {
        stats.mockResolvedValue(sampleStats);

        render(() => <ServerModal onConnected={() => undefined} />);
        fireEvent.click(screen.getByText("Change Server"));
        flush();

        fireEvent.click(screen.getByText("Cancel"));
        flush();

        expect(screen.queryByRole("dialog")).toBeNull();
        expect(getBaseUrl()).toBe("http://127.0.0.1:8000");
    });
});
