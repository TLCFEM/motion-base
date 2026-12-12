//  Copyright (C) 2022-2026 Theodore Chang
//
//  This program is free software: you can redistribute it and/or modify
//  it under the terms of the GNU General Public License as published by
//  the Free Software Foundation, either version 3 of the License, or
//  (at your option) any later version.

import L, { LatLng } from "leaflet";
import { Component, createEffect, createMemo, createSignal, createStore, For, onSettled, type StoreSetter } from "solid-js";
import type { JSX } from "@solidjs/web";
import {
    buildQueryConfig,
    createDownloadLink,
    emptyQueryForm,
    ifError,
    query_api,
    QueryArea,
    QueryForm,
    responseMessage,
    SeismicRecord,
    toUTC,
} from "./api";
import { DefaultMap, epicenterIcon, selectedStationIcon, stationIcon, toLatLng } from "./Map";
import { ErrorDialog, TextField } from "./ui";

interface Column {
    id: string;
    header: string;
    value: (record: SeismicRecord) => string | number;
    cell?: (record: SeismicRecord) => JSX.Element;
    sortDescFirst?: boolean;
}

const columns: Column[] = [
    { id: "id", header: "ID", value: (record) => record.id },
    { id: "magnitude", header: "Magnitude", value: (record) => record.magnitude, sortDescFirst: true },
    {
        id: "maximum_acceleration",
        header: "PGA (Gal)",
        value: (record) => record.maximum_acceleration,
        cell: (record) => Math.abs(record.maximum_acceleration).toFixed(2),
        sortDescFirst: true,
    },
    { id: "depth", header: "Depth (km)", value: (record) => record.depth, sortDescFirst: true },
    {
        id: "duration",
        header: "Duration (s)",
        value: (record) => record.duration,
        cell: (record) => Math.abs(record.duration).toFixed(2),
        sortDescFirst: true,
    },
    { id: "event_time", header: "Event Time", value: (record) => record.event_time.getTime(), cell: (record) => toUTC(record.event_time) },
    { id: "station_code", header: "Station", value: (record) => record.station_code, cell: (record) => record.station_code.toUpperCase() },
    { id: "direction", header: "Direction", value: (record) => record.direction, cell: (record) => record.direction.toUpperCase() },
];

const clampInteger = (value: string, min: number, max: number) =>
    value === "" ? "" : String(Math.min(max, Math.max(min, Math.round(Number(value)))));

const Settings: Component<{
    form: QueryForm;
    setForm: StoreSetter<QueryForm>;
    loading: boolean;
    hasRecords: boolean;
    onSearch: () => void;
    onClear: () => void;
    onDownload: () => void;
}> = (props) => {
    const setField = <K extends keyof QueryForm>(key: K, value: QueryForm[K]) => {
        props.setForm((draft) => {
            draft[key] = value;
        });
    };

    return (
        <section class="panel query-settings">
            <div class="panel-body col">
                <div class="settings-grid">
                    <TextField
                        id="page-number"
                        label="Page Number"
                        type="number"
                        min={0}
                        value={props.form.pageNumber}
                        onValueChange={(value) => setField("pageNumber", clampInteger(value, 0, 1_000_000))}
                        disabled={props.loading}
                        title="The query results are paginated. Choose which page to fetch."
                    />
                    <TextField
                        id="page-size"
                        label="Page Size"
                        type="number"
                        min={1}
                        max={1000}
                        value={props.form.pageSize}
                        onValueChange={(value) => setField("pageSize", value === "" ? "" : clampInteger(value, 1, 1000))}
                        disabled={props.loading}
                        title="The number of records per page."
                    />
                    <TextField
                        id="min-magnitude"
                        label="Min Magnitude"
                        type="number"
                        min={0}
                        max={10}
                        step="any"
                        value={props.form.minMagnitude}
                        invalid={ifError(props.form.minMagnitude)}
                        onValueChange={(value) => setField("minMagnitude", Number(value) > 10 ? "10" : value)}
                        disabled={props.loading}
                        title="The minimum magnitude of interest."
                    />
                    <TextField
                        id="max-magnitude"
                        label="Max Magnitude"
                        type="number"
                        min={0}
                        max={10}
                        step="any"
                        value={props.form.maxMagnitude}
                        invalid={ifError(props.form.maxMagnitude)}
                        onValueChange={(value) => setField("maxMagnitude", Number(value) > 10 ? "10" : value)}
                        disabled={props.loading}
                        title="The maximum magnitude of interest."
                    />
                    <TextField
                        id="min-pga"
                        label="Min PGA (Gal)"
                        type="number"
                        min={0}
                        step="any"
                        value={props.form.minPGA}
                        invalid={ifError(props.form.minPGA)}
                        onValueChange={(value) => setField("minPGA", value)}
                        disabled={props.loading}
                        title="The minimum PGA of interest."
                    />
                    <TextField
                        id="max-pga"
                        label="Max PGA (Gal)"
                        type="number"
                        min={0}
                        step="any"
                        value={props.form.maxPGA}
                        invalid={ifError(props.form.maxPGA)}
                        onValueChange={(value) => setField("maxPGA", value)}
                        disabled={props.loading}
                        title="The maximum PGA of interest."
                    />
                    <TextField
                        id="from-date"
                        label="From"
                        type="date"
                        value={props.form.fromDate}
                        onValueChange={(value) => setField("fromDate", value)}
                        disabled={props.loading}
                        title="The earliest event date."
                    />
                    <TextField
                        id="to-date"
                        label="To"
                        type="date"
                        value={props.form.toDate}
                        onValueChange={(value) => setField("toDate", value)}
                        disabled={props.loading}
                        title="The latest event date."
                    />
                    <TextField
                        id="file-name"
                        label="File Name"
                        value={props.form.fileName}
                        onValueChange={(value) => setField("fileName", value)}
                        disabled={props.loading}
                        title="Regular expression to filter file names."
                    />
                    <TextField
                        id="station-code"
                        label="Station Code"
                        value={props.form.stationCode}
                        onValueChange={(value) => setField("stationCode", value)}
                        disabled={props.loading}
                        title="Regular expression to filter station codes."
                    />
                    <div class="settings-actions">
                        <button
                            class={{ btn: true, loading: props.loading }}
                            id="btn-search"
                            onClick={props.onSearch}
                            disabled={props.loading}
                            aria-busy={props.loading ? "true" : "false"}
                        >
                            Search
                        </button>
                        <button class="btn secondary" id="btn-clear" onClick={props.onClear} disabled={props.loading}>
                            Clear
                        </button>
                        <button
                            class="btn secondary"
                            id="btn-save"
                            onClick={props.onDownload}
                            disabled={props.loading || !props.hasRecords}
                        >
                            Download
                        </button>
                    </div>
                </div>
            </div>
        </section>
    );
};

export const QueryTable: Component<{
    records: SeismicRecord[];
    selected?: SeismicRecord;
    onSelect: (record: SeismicRecord) => void;
}> = (props) => {
    const [sorting, setSorting] = createSignal<{ id: string; desc: boolean }>();
    const [pagination, setPagination] = createSignal({ pageIndex: 0, pageSize: 10 });

    createEffect(
        () => props.records,
        () => {
            setPagination((current) => (current.pageIndex === 0 ? current : { ...current, pageIndex: 0 }));
        },
        { defer: true },
    );

    const sortedRecords = createMemo(() => {
        const order = sorting();
        if (!order) return props.records;

        const column = columns.find((candidate) => candidate.id === order.id);
        if (!column) return props.records;

        const direction = order.desc ? -1 : 1;
        return [...props.records].sort((left, right) => {
            const a = column.value(left);
            const b = column.value(right);
            if (a === b) return 0;
            return (a > b ? 1 : -1) * direction;
        });
    });

    const pageCount = createMemo(() => Math.max(1, Math.ceil(sortedRecords().length / pagination().pageSize)));
    const pageIndex = () => Math.min(pagination().pageIndex, pageCount() - 1);
    const page = () => pageIndex() + 1;
    const rows = createMemo(() => {
        const start = pageIndex() * pagination().pageSize;
        return sortedRecords().slice(start, start + pagination().pageSize);
    });

    function goTo(index: number) {
        setPagination((current) => ({
            ...current,
            pageIndex: Math.min(pageCount() - 1, Math.max(0, index)),
        }));
    }

    function changePageSize(delta: number) {
        setPagination((current) => ({
            ...current,
            pageIndex: 0,
            pageSize: Math.max(1, current.pageSize + delta),
        }));
    }

    function toggleSort(column: Column) {
        setSorting((current) => {
            if (!current || current.id !== column.id) return { id: column.id, desc: column.sortDescFirst ?? false };
            if (current.desc) return { id: column.id, desc: false };
            return undefined;
        });
        setPagination((current) => ({ ...current, pageIndex: 0 }));
    }

    return (
        <section class="panel query-table">
            <div class="table-wrap">
                <table class="data">
                    <thead id="table-header">
                        <tr>
                            <For each={columns}>
                                {(column) => (
                                    <th
                                        onClick={() => toggleSort(column)}
                                        tabindex={0}
                                        aria-sort={sorting()?.id === column.id ? (sorting()!.desc ? "descending" : "ascending") : "none"}
                                        onKeyDown={(event) => {
                                            if (event.key !== "Enter" && event.key !== " ") return;
                                            event.preventDefault();
                                            toggleSort(column);
                                        }}
                                    >
                                        {column.header}
                                        <span class="sort-mark">{sorting()?.id === column.id ? (sorting()!.desc ? "▼" : "▲") : ""}</span>
                                    </th>
                                )}
                            </For>
                        </tr>
                    </thead>
                    <tbody>
                        <For each={rows()}>
                            {(row) => (
                                <tr class={{ selected: props.selected?.id === row.id }} onClick={() => props.onSelect(row)}>
                                    <For each={columns}>
                                        {(column) => <td>{column.cell ? column.cell(row) : String(column.value(row))}</td>}
                                    </For>
                                </tr>
                            )}
                        </For>
                    </tbody>
                </table>
            </div>
            <div class="table-foot">
                <button
                    class="icon-btn"
                    onClick={() => changePageSize(-1)}
                    disabled={pagination().pageSize <= 1}
                    title="Fewer rows per page"
                    aria-label="Fewer rows per page"
                >
                    −
                </button>
                <button
                    class="icon-btn"
                    onClick={() => changePageSize(1)}
                    disabled={pagination().pageSize >= props.records.length}
                    title="More rows per page"
                    aria-label="More rows per page"
                >
                    +
                </button>
                <span class="muted">{pagination().pageSize} / page</span>
                <span class="muted" title="Records returned by the current search">
                    · {props.records.length} fetched
                </span>
                <span class="spacer" />
                <div class="pager">
                    <button class="page-btn" title="First page" onClick={() => goTo(0)} disabled={pageIndex() === 0}>
                        «
                    </button>
                    <button class="page-btn" title="Previous page" onClick={() => goTo(pageIndex() - 1)} disabled={pageIndex() === 0}>
                        ‹
                    </button>
                    <span
                        class="page-count"
                        title={`Page ${page()} of ${pageCount()}`}
                        aria-label={`Page ${page()} of ${pageCount()}`}
                        aria-live="polite"
                    >
                        {page()} / {pageCount()}
                    </span>
                    <button
                        class="page-btn"
                        title="Next page"
                        onClick={() => goTo(pageIndex() + 1)}
                        disabled={pageIndex() >= pageCount() - 1}
                    >
                        ›
                    </button>
                    <button
                        class="page-btn"
                        title="Last page"
                        onClick={() => goTo(pageCount() - 1)}
                        disabled={pageIndex() >= pageCount() - 1}
                    >
                        »
                    </button>
                </div>
            </div>
        </section>
    );
};

const QueryMap: Component<{
    records: SeismicRecord[];
    selected?: SeismicRecord;
    onAreaChange: (area: QueryArea) => void;
}> = (props) => {
    const [map, setMap] = createSignal<L.Map>();
    const stationMarkers = new Map<string, L.Marker>();
    const eventMarkers = new Map<string, L.Marker>();
    const eventIds = new Map<string, Set<string>>();
    let selectedMarker: L.Marker | undefined;

    const normalizeLongitude = (longitude: number) => {
        if (!Number.isFinite(longitude)) return 0;
        return ((((longitude + 180) % 360) + 360) % 360) - 180;
    };

    const normalizeLatitude = (latitude: number) => (Number.isFinite(latitude) ? Math.max(-90, Math.min(90, latitude)) : 0);

    function updateArea(current = map()) {
        if (!current) return;
        const bounds = current.getBounds();
        const center = current.getCenter();
        props.onAreaChange({
            location: [normalizeLongitude(center.lng), normalizeLatitude(center.lat)],
            distance: bounds.getNorthEast().distanceTo(bounds.getSouthWest()) / 2,
        });
    }

    const handleMoveEnd = () => updateArea();

    onSettled(() => {
        const current = DefaultMap("overview", new LatLng(-0.58725, 157.20725), 4);
        setMap(current);
        updateArea(current);
        current.on("moveend", handleMoveEnd);

        return () => {
            current.off("moveend", handleMoveEnd);
            current.remove();
        };
    });

    createEffect(
        () => ({ current: map(), records: props.records }),
        ({ current, records }) => {
            if (!current) return;

            for (const marker of stationMarkers.values()) marker.remove();
            for (const marker of eventMarkers.values()) marker.remove();
            stationMarkers.clear();
            eventMarkers.clear();
            eventIds.clear();

            for (const record of records) {
                const stationKey = record.station_location.join(",");
                const existingStation = stationMarkers.get(stationKey);
                if (existingStation) {
                    existingStation.bindPopup(`Station Designation: ${record.station_code.toUpperCase()}`);
                } else {
                    const marker = L.marker(toLatLng(record.station_location), { icon: stationIcon }).addTo(current);
                    marker.bindPopup(`Station Designation: ${record.station_code.toUpperCase()}`);
                    stationMarkers.set(stationKey, marker);
                }

                const eventKey = record.event_location.join(",");
                let ids = eventIds.get(eventKey);
                if (!ids) {
                    ids = new Set();
                    eventIds.set(eventKey, ids);
                }
                ids.add(record.id);

                const existingEvent = eventMarkers.get(eventKey);
                if (existingEvent) {
                    existingEvent.bindPopup([...ids].join("<br>"));
                } else {
                    const marker = L.marker(toLatLng(record.event_location), { icon: epicenterIcon }).addTo(current);
                    marker.bindPopup([...ids].join("<br>"));
                    eventMarkers.set(eventKey, marker);
                }
            }
        },
    );

    createEffect(
        () => ({ current: map(), record: props.selected }),
        ({ current, record }) => {
            if (!current) return;

            selectedMarker?.remove();
            selectedMarker = undefined;

            if (!record) return;

            const location = toLatLng(record.station_location);
            selectedMarker = L.marker(location, { icon: selectedStationIcon }).addTo(current);
            selectedMarker.bindPopup(record.id);
            selectedMarker.setZIndexOffset(9999);
            current.flyTo(location, current.getZoom());
        },
    );

    return <div id="overview" class="panel map query-map" />;
};

const QueryDatabase: Component = () => {
    const [form, setForm] = createStore<QueryForm>(emptyQueryForm());
    const [records, setRecords] = createSignal<SeismicRecord[]>([]);
    const [loading, setLoading] = createSignal(false);
    const [error, setError] = createSignal("");
    const [area, setArea] = createSignal<QueryArea>();
    const [selected, setSelected] = createSignal<SeismicRecord>();

    async function search() {
        setLoading(true);
        setError("");
        setSelected(undefined);
        try {
            setRecords(await query_api(buildQueryConfig(form, area())));
        } catch (err) {
            setError(responseMessage(err));
        } finally {
            setLoading(false);
        }
    }

    function clear() {
        setForm(() => emptyQueryForm());
        setRecords([]);
        setSelected(undefined);
        setError("");
    }

    function download() {
        const element = createDownloadLink(records());
        element.download = "search.json";
        document.body.appendChild(element);
        element.click();
        element.remove();
    }

    function select(record: SeismicRecord) {
        setSelected((current) => (current?.id === record.id ? undefined : record));
    }

    return (
        <div class="query-layout">
            <QueryMap records={records()} selected={selected()} onAreaChange={setArea} />
            <div class="query-side">
                <Settings
                    form={form}
                    setForm={setForm}
                    loading={loading()}
                    hasRecords={records().length > 0}
                    onSearch={search}
                    onClear={clear}
                    onDownload={download}
                />
                <QueryTable records={records()} selected={selected()} onSelect={select} />
            </div>
            <ErrorDialog open={error() !== ""} message={error()} onClose={() => setError("")} />
        </div>
    );
};

export default QueryDatabase;
