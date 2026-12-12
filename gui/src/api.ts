//  Copyright (C) 2022-2026 Theodore Chang
//
//  This program is free software: you can redistribute it and/or modify
//  it under the terms of the GNU General Public License as published by
//  the Free Software Foundation, either version 3 of the License, or
//  (at your option) any later version.

import axios from "axios";

export const DEFAULT_BASE_URL = "http://127.0.0.1:8000";

export const http = axios.create({
    baseURL: DEFAULT_BASE_URL,
    timeout: 30000,
});

export const getBaseUrl = () => http.defaults.baseURL ?? DEFAULT_BASE_URL;

export const setBaseUrl = (url: string) => {
    http.defaults.baseURL = url.trim().replace(/\/+$/, "");
};

export const errorMessage = (error: unknown) =>
    error instanceof Error ? error.message : typeof error === "string" ? error : "Unknown error";

const DEFAULT_LOCATION = [13.4247317, 52.5068441];

const toDate = (value: unknown) => {
    const date = new Date((value as string | number | Date) || 0);
    return Number.isNaN(date.getTime()) ? new Date(0) : date;
};

const toLocation = (value: unknown) =>
    Array.isArray(value) && value.length >= 2 && value.slice(0, 2).every((coordinate) => Number.isFinite(coordinate))
        ? value.slice(0, 2)
        : [...DEFAULT_LOCATION];

export class SeismicRecord {
    public endpoint = "";
    public id = "---";
    public file_name = "---";
    public category = "---";
    public region = "---";
    public uploaded_by = "---";

    public magnitude = 0;
    public maximum_acceleration = 0;

    public event_time: Date = new Date(0);
    public event_location: number[] = [13.4247317, 52.5068441];
    public depth = 0;

    public station_code = "---";
    public station_location: number[] = [13.4247317, 52.5068441];
    public station_elevation = 0;
    public station_elevation_unit = "";
    public record_time: Date = new Date(0);
    public last_update_time: Date = new Date(0);

    public sampling_frequency = 0;
    public sampling_frequency_unit = "---";
    public duration = 0;
    public direction = "---";
    public scale_factor = 0;

    public time_interval = 0;
    public waveform: number[] = [];

    public displacement_unit = "";
    public velocity_unit = "";
    public displacement: number[] = [];
    public velocity: number[] = [];

    public frequency_interval = 0;
    public spectrum: number[] = [];

    public period: number[] = [];
    public displacement_spectrum: number[] = [];
    public velocity_spectrum: number[] = [];
    public acceleration_spectrum: number[] = [];

    constructor(data: any) {
        Object.assign(this, data);
        this.record_time = toDate(data?.record_time);
        this.event_time = toDate(data?.event_time);
        this.last_update_time = toDate(data?.last_update_time);
        this.event_location = toLocation(data?.event_location);
        this.station_location = toLocation(data?.station_location);
    }
}

export interface PaginationConfig {
    page_size?: number;
    page_number?: number;
    sort_by?: string;
}

export interface QueryConfig {
    min_magnitude?: number;
    max_magnitude?: number;
    event_location?: number[];
    station_location?: number[];
    max_event_distance?: number;
    max_station_distance?: number;
    from_date?: Date;
    to_date?: Date;
    min_pga?: number;
    max_pga?: number;
    file_name?: string;
    station_code?: string;
    direction?: string;
    pagination: PaginationConfig;
}

interface QueryResponse {
    records: SeismicRecord[];
    pagination: { page_number: number; page_size: number; total: number };
}

interface TotalResponse {
    total: number[];
}

export interface TurnstileResponse {
    success: boolean;
    errors?: string[];
}

export interface AggregationItem {
    key: number;
    doc_count: number;
    key_as_string?: string;
}

interface StatsResponse {
    year: { buckets: AggregationItem[] };
    magnitude: { buckets: AggregationItem[] };
    pga: { buckets: AggregationItem[] };
}

export interface QueryForm {
    pageNumber: string;
    pageSize: string;
    minMagnitude: string;
    maxMagnitude: string;
    minPGA: string;
    maxPGA: string;
    fromDate: string;
    toDate: string;
    fileName: string;
    stationCode: string;
}

export interface QueryArea {
    location: [number, number];
    distance: number;
}

export const emptyQueryForm = (): QueryForm => ({
    pageNumber: "",
    pageSize: "",
    minMagnitude: "",
    maxMagnitude: "",
    minPGA: "",
    maxPGA: "",
    fromDate: "",
    toDate: "",
    fileName: "",
    stationCode: "",
});

export const isNumeric = (value: string) => /^[-+]?\d*\.?\d+$/.test(value);

const positiveNumber = (value: string) => (isNumeric(value) && Number(value) > 0 ? Number(value) : undefined);

export const ifError = (input: string) => input !== "" && positiveNumber(input) === undefined;

export function buildQueryConfig(form: QueryForm, area?: QueryArea): QueryConfig {
    const config: QueryConfig = { pagination: {} };

    const pageSize = positiveNumber(form.pageSize);
    const pageNumber = positiveNumber(form.pageNumber);
    if (pageSize) config.pagination.page_size = Math.min(1000, Math.round(pageSize));
    if (pageNumber) config.pagination.page_number = Math.round(pageNumber);

    const minMagnitude = positiveNumber(form.minMagnitude);
    const maxMagnitude = positiveNumber(form.maxMagnitude);
    const minPGA = positiveNumber(form.minPGA);
    const maxPGA = positiveNumber(form.maxPGA);
    if (minMagnitude) config.min_magnitude = minMagnitude;
    if (maxMagnitude) config.max_magnitude = maxMagnitude;
    if (minPGA) config.min_pga = minPGA;
    if (maxPGA) config.max_pga = maxPGA;

    if (form.fromDate) config.from_date = new Date(form.fromDate);
    if (form.toDate) config.to_date = new Date(form.toDate);
    if (form.fileName) config.file_name = form.fileName;
    if (form.stationCode) config.station_code = form.stationCode;
    if (area) {
        config.event_location = area.location;
        config.max_event_distance = area.distance;
    }

    return config;
}

export type IntegrationType =
    | "Newmark"
    | "GeneralizedAlpha"
    | "GeneralizedAlphaExplicit"
    | "GSSSSU0"
    | "GSSSSV0"
    | "GSSSSOptimal"
    | "GSSE"
    | "ICL"
    | "Tchamwa"
    | "BatheExplicit"
    | "BatheTwoStep"
    | "OALTS"
    | "WAT2";

export interface IntegrationConfig {
    integration_type?: IntegrationType;
    gamma?: number;
    beta?: number;
    spectral_radius?: number;
    alpha_f?: number;
    alpha_m?: number;
    r1?: number;
    r2?: number;
    r3?: number;
    rs?: number;
    rb?: number;
    parameter?: number;
}

export interface ProcessConfig {
    up_ratio?: number;
    down_ratio?: number;
    filter_length?: number;
    filter_type?: string;
    window_type?: string;
    low_cut?: number;
    high_cut?: number;
    damping_ratio?: number;
    period_end?: number;
    period_step?: number;
    normalised?: boolean;
    with_filter?: boolean;
    with_spectrum?: boolean;
    with_response_spectrum?: boolean;
    with_integration?: boolean;
    integration?: IntegrationConfig;
    remove_head?: number;
}

export interface ProcessForm {
    recordId: string;
    normalised: boolean;
    withFilter: boolean;
    withSpectrum: boolean;
    withResponseSpectrum: boolean;
    withIntegration: boolean;
    upRatio: string;
    downRatio: string;
    filterLength: string;
    filterType: string;
    windowType: string;
    lowCut: string;
    highCut: string;
    dampingRatio: string;
    periodStep: string;
    periodEnd: string;
    removeHead: string;
    integrationType: string;
    gamma: string;
    beta: string;
    spectralRadius: string;
    alphaF: string;
    alphaM: string;
    r1: string;
    r2: string;
    r3: string;
    rs: string;
    rb: string;
    parameter: string;
}

export const defaultProcessForm = (): ProcessForm => ({
    recordId: "",
    normalised: false,
    withFilter: false,
    withSpectrum: false,
    withResponseSpectrum: false,
    withIntegration: false,
    upRatio: "",
    downRatio: "",
    filterLength: "",
    filterType: "lowpass",
    windowType: "hann",
    lowCut: "",
    highCut: "",
    dampingRatio: "",
    periodStep: "",
    periodEnd: "",
    removeHead: "",
    integrationType: "Newmark",
    gamma: "",
    beta: "",
    spectralRadius: "",
    alphaF: "",
    alphaM: "",
    r1: "",
    r2: "",
    r3: "",
    rs: "",
    rb: "",
    parameter: "",
});

export function buildProcessConfig(form: ProcessForm): ProcessConfig {
    const config: ProcessConfig = {
        with_spectrum: form.withSpectrum,
        with_filter: form.withFilter,
        with_response_spectrum: form.withResponseSpectrum,
        with_integration: form.withIntegration,
        filter_type: form.filterType,
        window_type: form.windowType,
        integration: { integration_type: (form.integrationType || "Newmark") as IntegrationType },
    };

    const integration = config.integration!;
    const optionalNumber = (value: string) => (isNumeric(value) ? Number(value) : undefined);
    const gamma = optionalNumber(form.gamma);
    const beta = optionalNumber(form.beta);
    const spectralRadius = optionalNumber(form.spectralRadius);
    const alphaF = optionalNumber(form.alphaF);
    const alphaM = optionalNumber(form.alphaM);
    const r1 = optionalNumber(form.r1);
    const r2 = optionalNumber(form.r2);
    const r3 = optionalNumber(form.r3);
    const rs = optionalNumber(form.rs);
    const rb = optionalNumber(form.rb);
    const parameter = optionalNumber(form.parameter);
    if (gamma !== undefined) integration.gamma = gamma;
    if (beta !== undefined) integration.beta = beta;
    if (spectralRadius !== undefined) integration.spectral_radius = spectralRadius;
    if (alphaF !== undefined) integration.alpha_f = alphaF;
    if (alphaM !== undefined) integration.alpha_m = alphaM;
    if (r1 !== undefined) integration.r1 = r1;
    if (r2 !== undefined) integration.r2 = r2;
    if (r3 !== undefined) integration.r3 = r3;
    if (rs !== undefined) integration.rs = rs;
    if (rb !== undefined) integration.rb = rb;
    if (parameter !== undefined) integration.parameter = parameter;

    if (form.normalised) config.normalised = true;
    const upRatio = positiveNumber(form.upRatio);
    const downRatio = positiveNumber(form.downRatio);
    const filterLength = positiveNumber(form.filterLength);
    if (upRatio !== undefined && upRatio > 1) config.up_ratio = Math.round(upRatio);
    if (downRatio !== undefined && downRatio > 1) config.down_ratio = Math.round(downRatio);
    if (filterLength !== undefined && filterLength > 8) config.filter_length = Math.round(filterLength);

    const lowCut = positiveNumber(form.lowCut);
    const highCut = positiveNumber(form.highCut);
    const dampingRatio = positiveNumber(form.dampingRatio);
    const periodStep = positiveNumber(form.periodStep);
    const periodEnd = positiveNumber(form.periodEnd);
    const removeHead = positiveNumber(form.removeHead);
    if (lowCut) config.low_cut = lowCut;
    if (highCut) config.high_cut = highCut;
    if (dampingRatio) config.damping_ratio = dampingRatio;
    if (periodStep) config.period_step = periodStep;
    if (periodEnd) config.period_end = periodEnd;
    if (removeHead) config.remove_head = removeHead;

    return config;
}

export class ProcessResponse extends SeismicRecord {
    process_config?: ProcessConfig;
}

export async function jackpot_waveform_api() {
    return new SeismicRecord((await http.get("/waveform/jackpot")).data);
}

export async function query_api(config: QueryConfig) {
    const response = (await http.post<QueryResponse>("/search", config)).data;
    return response.records.map((record) => new SeismicRecord(record));
}

export async function get_total_api() {
    return (await http.get<TotalResponse>("/total")).data.total[0];
}

export async function verify_turnstile_api(token: string) {
    const payload = new URLSearchParams();
    payload.set("turnstile_token", token);
    return (await http.post<TurnstileResponse>("/turnstile", payload)).data;
}

/** Prefer the backend's error detail over Axios' generic status message. */
export function responseMessage(error: unknown) {
    if (axios.isAxiosError(error)) {
        const detail = (error.response?.data as { detail?: unknown } | undefined)?.detail;
        if (typeof detail === "string" && detail) return detail;
    }

    return errorMessage(error);
}

export async function get_stats() {
    return (await http.get<StatsResponse>("/stats")).data;
}

export async function post_total_api(configs: QueryConfig[]) {
    return (await http.post<TotalResponse>("/total", configs)).data.total;
}

export async function process_api(record_id: string, config: ProcessConfig) {
    const data = (await http.post<ProcessResponse>(`/process?record_id=${encodeURIComponent(record_id)}`, config)).data;
    return Object.assign(new SeismicRecord(data), data) as ProcessResponse;
}

export const toUTC = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toUTCString();

export function createDownloadLink(obj: unknown) {
    const element = document.createElement("a");
    const file = new Blob(
        [JSON.stringify(obj, (_, value) => (value === null || value === undefined || value?.length === 0 ? undefined : value))],
        { type: "application/json" },
    );
    element.href = URL.createObjectURL(file);
    element.addEventListener(
        "click",
        () => {
            const revoke = URL.revokeObjectURL;
            if (typeof revoke === "function") setTimeout(() => revoke.call(URL, element.href), 0);
        },
        { once: true },
    );
    return element;
}

export async function check_backend(retry = 3, backoff = 3000) {
    for (let attempt = 0; attempt <= retry; attempt++) {
        try {
            await http.get("/alive", { timeout: 3000 });
            return true;
        } catch {
            if (attempt === retry) return false;
            await new Promise((resolve) => setTimeout(resolve, backoff));
        }
    }

    return false;
}
