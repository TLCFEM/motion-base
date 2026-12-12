//  Copyright (C) 2022-2026 Theodore Chang
//
//  This program is free software: you can redistribute it and/or modify
//  it under the terms of the GNU General Public License as published by
//  the Free Software Foundation, either version 3 of the License, or
//  (at your option) any later version.

import { marked } from "marked";
import hljs from "highlight.js/lib/common";
import {
    Component,
    createEffect,
    createMemo,
    createSignal,
    Errored,
    For,
    Loading,
    Match,
    onSettled,
    refresh,
    Show,
    Switch,
} from "solid-js";
import AboutModal from "./About";
import { check_backend, get_total_api } from "./api";
import mb_logo from "./assets/logo.svg";
import Jackpot from "./Jackpot";
import Process from "./Process";
import QueryDatabase from "./Query";
import ServerModal from "./Server";
import { applyTheme, setTheme, theme, watchSystemTheme } from "./theme";
import TurnstileGate from "./Turnstile";
import { hasTurnstileSession, TURNSTILE_ENABLED } from "./turnstile";

type Mode = "brief" | "scripting" | "jackpot" | "query" | "process";

const MarkdownBody: Component<{ html: string }> = (props) => {
    let container: HTMLDivElement | undefined;

    createEffect(
        () => props.html,
        () => {
            if (!container) return;
            container.querySelectorAll("pre code").forEach((element) => hljs.highlightElement(element as HTMLElement));
        },
    );

    return <div ref={container} class="markdown" innerHTML={props.html} />;
};

const MarkdownContent: Component<{ src: string }> = (props) => {
    const content = createMemo(async () => {
        const response = await fetch(`./${props.src}`);
        if (!response.ok) throw new Error(`Unable to load ${props.src} (${response.status})`);

        const text = (await response.text()).replace(/\(client_files\//g, "(./client_files/");
        return marked.parse(text) as string;
    });

    return (
        <Errored
            fallback={
                <div class="markdown">
                    <p class="error-text">Unable to load the documentation.</p>
                </div>
            }
        >
            <Loading fallback={<div class="markdown" />}>
                <MarkdownBody html={content() ?? ""} />
            </Loading>
        </Errored>
    );
};

const tabs: { value: Mode; label: string; title: string }[] = [
    { value: "brief", label: "Overview", title: "Project overview" },
    { value: "scripting", label: "Scripting", title: "Guides to programmatic usage" },
    { value: "jackpot", label: "Jackpot", title: "Get a random record from the database" },
    { value: "query", label: "Query", title: "Query the database according to certain criteria" },
    { value: "process", label: "Process", title: "Apply further processing to records" },
];

const MainApp: Component = () => {
    const [mode, setMode] = createSignal<Mode>("brief");
    const [online, setOnline] = createSignal<boolean>();
    const isOnline = () => online() === true;
    const total = createMemo(() => (isOnline() ? get_total_api().catch(() => undefined) : Promise.resolve(0)));

    createEffect(
        () => check_backend(),
        (reachable) => {
            setOnline(reachable);
        },
    );
    createEffect(
        () => theme(),
        (value) => applyTheme(value),
    );

    onSettled(() => watchSystemTheme());

    const subtitle = () => {
        if (!isOnline()) return "Server unavailable";
        const count = total();
        return count === undefined ? "Record count unavailable" : `${count.toLocaleString()} records`;
    };

    return (
        <>
            <header class="app-header">
                <div class="brand">
                    <img class="brand-mark" src={mb_logo} alt="" aria-hidden="true" />
                    <strong>Motion Base</strong>
                    <span class={{ online: isOnline(), offline: online() === false }}>
                        <Show when={online() !== undefined} fallback="Checking server…">
                            <Show when={isOnline()} fallback="Server unavailable">
                                <Loading fallback="Loading records…">{subtitle()}</Loading>
                            </Show>
                        </Show>
                    </span>
                </div>
                <nav class="nav" aria-label="Application sections">
                    <For each={tabs}>
                        {(tab) => (
                            <button
                                class="tab"
                                data-selected={mode() === tab.value ? "true" : undefined}
                                disabled={tab.value !== "brief" && tab.value !== "scripting" && !isOnline()}
                                title={tab.title}
                                onClick={() => setMode(tab.value)}
                            >
                                {tab.label}
                            </button>
                        )}
                    </For>
                </nav>
                <div class="header-actions">
                    <label class="theme-switch" data-state={theme() === "dark" ? "checked" : "unchecked"} title="Toggle dark theme">
                        <input
                            class="sr-only"
                            type="checkbox"
                            checked={theme() === "dark"}
                            aria-label="Dark theme"
                            onChange={(event) => setTheme(event.currentTarget.checked ? "dark" : "light")}
                        />
                        <span class="theme-switch-control">
                            <span class="theme-switch-thumb" aria-hidden="true">
                                {theme() === "dark" ? "☾" : "☀"}
                            </span>
                        </span>
                        <span class="theme-switch-label">Dark</span>
                    </label>
                    <AboutModal online={isOnline()} />
                    <ServerModal
                        onConnected={() => {
                            setOnline(true);
                            void refresh(total);
                        }}
                    />
                </div>
            </header>

            <main class={{ page: true, fixed: mode() === "query" }}>
                <Switch>
                    <Match when={mode() === "jackpot"}>
                        <Jackpot />
                    </Match>
                    <Match when={mode() === "query"}>
                        <QueryDatabase />
                    </Match>
                    <Match when={mode() === "process"}>
                        <Process />
                    </Match>
                    <Match when={mode() === "scripting"}>
                        <MarkdownContent src="client.md" />
                    </Match>
                    <Match when={mode() === "brief"}>
                        <MarkdownContent src="brief.md" />
                    </Match>
                </Switch>
            </main>
        </>
    );
};

const App: Component = () => {
    const [verified, setVerified] = createSignal(!TURNSTILE_ENABLED || hasTurnstileSession());

    return (
        <Show when={verified()} fallback={<TurnstileGate onVerified={() => setVerified(true)} />}>
            <MainApp />
        </Show>
    );
};

export default App;
