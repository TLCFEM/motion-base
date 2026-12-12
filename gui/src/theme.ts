//  Copyright (C) 2022-2026 Theodore Chang
//
//  This program is free software: you can redistribute it and/or modify
//  it under the terms of the GNU General Public License as published by
//  the Free Software Foundation, either version 3 of the License, or
//  (at your option) any later version.

import { createSignal } from "solid-js";

export type Theme = "light" | "dark";

const STORAGE_KEY = "mb-theme";

const isTheme = (value: unknown): value is Theme => value === "light" || value === "dark";

export function systemTheme(): Theme {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "light";
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function storedTheme(): Theme | null {
    if (typeof window === "undefined") return null;

    try {
        const value = window.localStorage.getItem(STORAGE_KEY);
        return isTheme(value) ? value : null;
    } catch {
        return null;
    }
}

export function initialTheme(): Theme {
    const stored = storedTheme();
    if (stored) return stored;

    const current = typeof document === "undefined" ? undefined : document.documentElement.dataset.theme;
    return isTheme(current) ? current : systemTheme();
}

export const [theme, setThemeSignal] = createSignal<Theme>(initialTheme());

export function applyTheme(value: Theme) {
    if (typeof document === "undefined") return;

    document.documentElement.dataset.theme = value;
    document.documentElement.style.colorScheme = value;

    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;

    const background =
        typeof getComputedStyle === "function" ? getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() : "";
    meta.setAttribute("content", background || (value === "dark" ? "#0b1220" : "#f3f6f7"));
}

export function setTheme(value: Theme) {
    try {
        window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
        // Storage can be unavailable in private or embedded contexts.
    }

    setThemeSignal(value);
}

export function toggleTheme() {
    setTheme(theme() === "dark" ? "light" : "dark");
}

export function followsSystem() {
    return storedTheme() === null;
}

export function watchSystemTheme(): () => void {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => undefined;

    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const update = (event: MediaQueryListEvent) => {
        if (followsSystem()) setThemeSignal(event.matches ? "dark" : "light");
    };

    if (query.addEventListener) query.addEventListener("change", update);
    else query.addListener?.(update);

    return () => {
        if (query.removeEventListener) query.removeEventListener("change", update);
        else query.removeListener?.(update);
    };
}
