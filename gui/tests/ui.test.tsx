import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckboxField, DialogShell, ErrorDialog, SelectField, TextField } from "../src/ui";

afterEach(cleanup);

describe("TextField", () => {
    it("renders its label and reports typed values", () => {
        const [value, setValue] = createSignal("");

        render(() => <TextField label="Station Code" value={value()} onValueChange={setValue} />);

        const input = screen.getByLabelText("Station Code") as HTMLInputElement;
        fireEvent.input(input, { target: { value: "WTMC" } });
        flush();

        expect(value()).toBe("WTMC");
    });

    it("forwards native input attributes and validation state", () => {
        render(() => (
            <TextField
                id="page-size"
                label="Page Size"
                type="number"
                value="25"
                min={1}
                max={1000}
                step="any"
                title="Rows per page"
                placeholder="10"
                invalid
                disabled
                onValueChange={() => undefined}
            />
        ));

        const input = screen.getByLabelText("Page Size") as HTMLInputElement;
        expect(input.id).toBe("page-size");
        expect(input.type).toBe("number");
        expect(input.value).toBe("25");
        expect(input.getAttribute("min")).toBe("1");
        expect(input.getAttribute("max")).toBe("1000");
        expect(input.getAttribute("step")).toBe("any");
        expect(input.getAttribute("placeholder")).toBe("10");
        expect(input.disabled).toBe(true);
        expect(input.getAttribute("aria-invalid")).toBe("true");

        const field = input.closest(".field") as HTMLElement;
        expect(field.getAttribute("data-invalid")).toBe("true");
        expect(field.getAttribute("data-disabled")).toBe("true");
        expect(field.getAttribute("title")).toBe("Rows per page");
    });
});

describe("SelectField", () => {
    const options = [
        { label: "Lowpass", value: "lowpass" },
        { label: "Highpass", value: "highpass" },
        { label: "Bandpass", value: "bandpass" },
    ];

    it("renders the supplied options and reports changes", () => {
        const [value, setValue] = createSignal("lowpass");

        render(() => <SelectField label="Filter Type" value={value()} options={options} onValueChange={setValue} />);

        const select = screen.getByLabelText("Filter Type") as HTMLSelectElement;
        expect([...select.options].map((option) => option.textContent)).toEqual(["Lowpass", "Highpass", "Bandpass"]);
        expect(select.value).toBe("lowpass");

        fireEvent.change(select, { target: { value: "bandpass" } });
        flush();

        expect(value()).toBe("bandpass");
    });

    it("disables the control when requested", () => {
        render(() => (
            <SelectField
                id="window-type"
                label="Window Type"
                value="hann"
                options={options}
                disabled
                title="Window"
                class="wide"
                onValueChange={() => undefined}
            />
        ));

        const select = screen.getByLabelText("Window Type") as HTMLSelectElement;
        expect(select.disabled).toBe(true);
        expect(select.id).toBe("window-type");
        expect(select.closest(".field")?.classList.contains("wide")).toBe(true);
        expect(select.closest(".field")?.getAttribute("title")).toBe("Window");
    });
});

describe("CheckboxField", () => {
    it("toggles through the native checkbox", async () => {
        const [checked, setChecked] = createSignal(false);

        render(() => <CheckboxField label="Map" checked={checked()} onCheckedChange={setChecked} />);

        const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
        expect(checkbox.getAttribute("aria-label")).toBe("Map");
        expect(checkbox.closest(".check")?.getAttribute("data-state")).toBe("unchecked");

        fireEvent.click(checkbox);
        flush();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(checked()).toBe(true);
        expect(checkbox.checked).toBe(true);

        fireEvent.click(checkbox);
        flush();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(checked()).toBe(false);
        expect(checkbox.checked).toBe(false);
    });

    it("passes through ids, names, checked state, and disabled state", () => {
        render(() => (
            <CheckboxField
                id="chk-waveform"
                name="waveform"
                label="Waveform"
                checked
                disabled
                title="Show the waveform"
                onCheckedChange={() => undefined}
            />
        ));

        const checkbox = screen.getByRole("checkbox") as HTMLInputElement;
        expect(checkbox.id).toBe("chk-waveform");
        expect(checkbox.name).toBe("waveform");
        expect(checkbox.checked).toBe(true);
        expect(checkbox.disabled).toBe(true);
        expect(checkbox.closest(".check")?.getAttribute("data-state")).toBe("checked");
        expect(checkbox.closest(".check")?.getAttribute("data-disabled")).toBe("true");
        expect(checkbox.closest(".check")?.getAttribute("title")).toBe("Show the waveform");
    });
});

describe("DialogShell", () => {
    it("only mounts its contents while open and closes from the close button", async () => {
        const [open, setOpen] = createSignal(false);
        const onOpenChange = vi.fn((value: boolean) => setOpen(value));

        render(() => (
            <DialogShell open={open()} onOpenChange={onOpenChange} title="Settings" size="sm">
                <p>Dialog body</p>
            </DialogShell>
        ));

        expect(screen.queryByText("Dialog body")).toBeNull();

        setOpen(true);
        flush();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(screen.getByRole("dialog").getAttribute("aria-label")).toBe("Settings");
        expect(screen.getByText("Dialog body")).toBeTruthy();
        expect(screen.getByText("Dialog body").closest(".modal")?.classList.contains("modal-sm")).toBe(true);

        fireEvent.click(screen.getByTitle("Close"));
        flush();

        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(screen.queryByText("Dialog body")).toBeNull();
    });

    it("closes when the backdrop is clicked", async () => {
        const [open, setOpen] = createSignal(true);
        const onOpenChange = vi.fn((value: boolean) => setOpen(value));

        render(() => (
            <DialogShell open={open()} onOpenChange={onOpenChange} title="About">
                <p>Backdrop test</p>
            </DialogShell>
        ));

        flush();
        await new Promise((resolve) => setTimeout(resolve, 0));

        const backdrop = document.querySelector(".modal-backdrop") as HTMLElement;
        expect(backdrop).toBeTruthy();

        fireEvent.click(backdrop);
        flush();

        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("closes on Escape and locks body scrolling while open", async () => {
        const [open, setOpen] = createSignal(true);
        const onOpenChange = vi.fn((value: boolean) => setOpen(value));

        render(() => (
            <DialogShell open={open()} onOpenChange={onOpenChange} title="Escape">
                <p>Escape test</p>
            </DialogShell>
        ));

        flush();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(document.body.style.overflow).toBe("hidden");

        fireEvent.keyDown(document, { key: "Escape" });
        flush();

        expect(onOpenChange).toHaveBeenCalledWith(false);
        expect(screen.queryByText("Escape test")).toBeNull();
        expect(document.body.style.overflow).toBe("");
    });

    it("keeps tab focus inside the dialog", async () => {
        render(() => (
            <DialogShell open={true} onOpenChange={() => undefined} title="Focus">
                <button>Inner</button>
            </DialogShell>
        ));

        flush();
        await new Promise((resolve) => setTimeout(resolve, 0));

        const close = screen.getByTitle("Close");
        const inner = screen.getByText("Inner");

        close.focus();
        fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
        expect(document.activeElement).toBe(inner);

        inner.focus();
        fireEvent.keyDown(document, { key: "Tab" });
        expect(document.activeElement).toBe(close);
    });
});

describe("ErrorDialog", () => {
    it("shows the supplied error message and closes", async () => {
        const onClose = vi.fn();

        render(() => <ErrorDialog open={true} message="Backend unavailable" onClose={onClose} />);
        flush();
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(screen.getByText("Backend unavailable")).toBeTruthy();

        fireEvent.click(screen.getByText("Dismiss"));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("falls back to an unknown error message", () => {
        render(() => <ErrorDialog open={true} message="" onClose={() => undefined} />);

        expect(screen.getByText("Unknown error")).toBeTruthy();
    });
});
