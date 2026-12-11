//  Copyright (C) 2022-2026 Theodore Chang
//
//  This program is free software: you can redistribute it and/or modify
//  it under the terms of the GNU General Public License as published by
//  the Free Software Foundation, either version 3 of the License, or
//  (at your option) any later version.

import { For } from "solid-js";
import { Portal, type JSX } from "@solidjs/web";

export interface TextFieldProps {
    id?: string;
    label: string;
    value: string;
    onValueChange: (value: string) => void;
    type?: "text" | "number" | "date";
    disabled?: boolean;
    invalid?: boolean;
    title?: string;
    placeholder?: string;
    min?: number | string;
    max?: number | string;
    step?: number | string;
    class?: string;
}

const fieldClass = (className?: string) => (className ? `field ${className}` : "field");

export function TextField(props: TextFieldProps) {
    return (
        <label
            class={fieldClass(props.class)}
            data-invalid={props.invalid ? "true" : undefined}
            data-disabled={props.disabled ? "true" : undefined}
            title={props.title}
        >
            <span class="field-label">{props.label}</span>
            <input
                id={props.id}
                class="input"
                type={props.type ?? "text"}
                value={props.value}
                placeholder={props.placeholder}
                min={props.min}
                max={props.max}
                step={props.step}
                disabled={props.disabled}
                aria-invalid={props.invalid ? "true" : undefined}
                onInput={(event) => props.onValueChange(event.currentTarget.value)}
            />
        </label>
    );
}

export interface CheckboxFieldProps {
    id?: string;
    name?: string;
    label: string;
    checked: boolean;
    onCheckedChange: (checked: boolean) => void;
    disabled?: boolean;
    title?: string;
}

export function CheckboxField(props: CheckboxFieldProps) {
    return (
        <label
            class="check"
            data-state={props.checked ? "checked" : "unchecked"}
            data-disabled={props.disabled ? "true" : undefined}
            title={props.title}
        >
            <input
                id={props.id}
                name={props.name}
                class="sr-only"
                type="checkbox"
                checked={props.checked}
                disabled={props.disabled}
                aria-label={props.label}
                onChange={(event) => props.onCheckedChange(event.currentTarget.checked)}
            />
            <span class="check-control">
                <span class="check-indicator">{props.checked ? "✓" : ""}</span>
            </span>
            <span>{props.label}</span>
        </label>
    );
}

export interface Option {
    label: string;
    value: string;
}

export interface SelectFieldProps {
    id?: string;
    label: string;
    value: string;
    options: Option[];
    onValueChange: (value: string) => void;
    disabled?: boolean;
    title?: string;
    class?: string;
}

export function SelectField(props: SelectFieldProps) {
    return (
        <label class={fieldClass(props.class)} data-disabled={props.disabled ? "true" : undefined} title={props.title}>
            <span class="field-label">{props.label}</span>
            <select
                id={props.id}
                class="input"
                value={props.value}
                disabled={props.disabled}
                onChange={(event) => props.onValueChange(event.currentTarget.value)}
            >
                <For each={props.options}>{(option) => <option value={option.value}>{option.label}</option>}</For>
            </select>
        </label>
    );
}

export interface DialogShellProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    children: JSX.Element;
    size?: "sm" | "md" | "lg" | "xl";
}

export function DialogShell(props: DialogShellProps) {
    return (
        <Portal>
            {props.open && (
                <>
                    <div class="modal-backdrop" onClick={() => props.onOpenChange(false)} />
                    <div class="modal-positioner">
                        <div class={`modal modal-${props.size ?? "md"}`} role="dialog" aria-modal="true" aria-label={props.title}>
                            <header class="modal-head">
                                <h2 class="modal-title">{props.title}</h2>
                                <button class="icon-btn" aria-label="Close" title="Close" onClick={() => props.onOpenChange(false)}>
                                    ×
                                </button>
                            </header>
                            <div class="modal-body">{props.children}</div>
                        </div>
                    </div>
                </>
            )}
        </Portal>
    );
}

export function ErrorDialog(props: { open: boolean; message: string; onClose: () => void }) {
    return (
        <DialogShell open={props.open} onOpenChange={(open) => !open && props.onClose()} title="Error" size="sm">
            <p class="error-text">{props.message || "Unknown error"}</p>
            <div class="row end">
                <button class="btn" onClick={props.onClose}>
                    Dismiss
                </button>
            </div>
        </DialogShell>
    );
}
