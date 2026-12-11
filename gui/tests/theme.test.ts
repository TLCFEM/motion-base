import { afterEach, describe, expect, it, vi } from "vitest";
import { flush } from "solid-js";
import { applyTheme, followsSystem, setTheme, storedTheme, systemTheme, theme, toggleTheme, watchSystemTheme } from "../src/theme";

const matchMedia = (matches: boolean) => {
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    const query = {
        matches,
        addEventListener: vi.fn((_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener)),
        removeEventListener: vi.fn((_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener)),
    };

    vi.stubGlobal(
        "matchMedia",
        vi.fn(() => query),
    );

    return {
        query,
        emit: (value: boolean) => {
            for (const listener of [...listeners]) listener({ matches: value } as MediaQueryListEvent);
        },
    };
};

afterEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.style.colorScheme = "";
    document.querySelector('meta[name="theme-color"]')?.remove();
    vi.unstubAllGlobals();
    setTheme("light");
    flush();
});

describe("theme", () => {
    it("persists and applies an explicit theme", () => {
        setTheme("dark");
        flush();
        applyTheme(theme());

        expect(theme()).toBe("dark");
        expect(storedTheme()).toBe("dark");
        expect(document.documentElement.dataset.theme).toBe("dark");
        expect(document.documentElement.style.colorScheme).toBe("dark");
    });

    it("toggles between light and dark", () => {
        setTheme("light");
        flush();
        toggleTheme();
        flush();
        expect(theme()).toBe("dark");

        toggleTheme();
        flush();
        expect(theme()).toBe("light");
    });

    it("ignores malformed stored values", () => {
        localStorage.setItem("mb-theme", "solarized");
        expect(storedTheme()).toBeNull();
    });

    it("applies the matching browser chrome colour", () => {
        const meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);

        applyTheme("dark");
        expect(meta.getAttribute("content")).toBe("#0b1220");

        applyTheme("light");
        expect(meta.getAttribute("content")).toBe("#f3f6f7");
    });

    it("reads the system preference when matchMedia is available", () => {
        matchMedia(true);
        expect(systemTheme()).toBe("dark");

        matchMedia(false);
        expect(systemTheme()).toBe("light");
    });

    it("tracks system changes only while no explicit theme is stored", () => {
        const media = matchMedia(false);
        localStorage.clear();
        expect(followsSystem()).toBe(true);

        const stop = watchSystemTheme();
        expect(media.query.addEventListener).toHaveBeenCalledTimes(1);

        media.emit(true);
        flush();
        expect(theme()).toBe("dark");

        setTheme("light");
        flush();
        media.emit(true);
        flush();
        expect(theme()).toBe("light");

        stop();
        expect(media.query.removeEventListener).toHaveBeenCalledTimes(1);
    });
});
