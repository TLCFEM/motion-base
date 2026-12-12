import { afterEach, describe, expect, it, vi } from "vitest";
import {
    buildProcessConfig,
    buildQueryConfig,
    check_backend,
    createDownloadLink,
    defaultProcessForm,
    emptyQueryForm,
    errorMessage,
    get_stats,
    get_total_api,
    getBaseUrl,
    http,
    isNumeric,
    ifError,
    jackpot_waveform_api,
    post_total_api,
    process_api,
    query_api,
    responseMessage,
    SeismicRecord,
    setBaseUrl,
    toUTC,
} from "../src/api";

describe("SeismicRecord", () => {
    it("fills safe defaults for missing metadata", () => {
        const record = new SeismicRecord({});

        expect(record.id).toBe("---");
        expect(record.event_time.getTime()).toBe(0);
        expect(record.event_location).toEqual([13.4247317, 52.5068441]);
        expect(record.waveform).toEqual([]);
    });

    it("parses dates and keeps server coordinates", () => {
        const record = new SeismicRecord({
            id: "abc",
            event_time: "2016-11-13T11:02:56",
            event_location: [173.02, -42.69],
            station_location: [173.054, -42.619],
        });

        expect(record.id).toBe("abc");
        expect(record.event_time).toBeInstanceOf(Date);
        expect(record.event_location).toEqual([173.02, -42.69]);
        expect(record.station_location).toEqual([173.054, -42.619]);
    });

    it("falls back for malformed dates and locations", () => {
        const record = new SeismicRecord({
            event_time: "not-a-date",
            record_time: null,
            event_location: [],
            station_location: [173.054, "north"],
        });

        expect(record.event_time.getTime()).toBe(0);
        expect(record.record_time.getTime()).toBe(0);
        expect(record.event_location).toEqual([13.4247317, 52.5068441]);
        expect(record.station_location).toEqual([13.4247317, 52.5068441]);
    });
});

describe("query helpers", () => {
    it("recognises valid positive numbers", () => {
        expect(isNumeric("12.5")).toBe(true);
        expect(isNumeric("abc")).toBe(false);
        expect(ifError("")).toBe(false);
        expect(ifError("0")).toBe(true);
        expect(ifError("-2")).toBe(true);
    });

    it("omits empty fields", () => {
        expect(buildQueryConfig(emptyQueryForm())).toEqual({ pagination: {} });
    });

    it("maps form values to the backend query shape", () => {
        const config = buildQueryConfig(
            {
                ...emptyQueryForm(),
                pageNumber: "2",
                pageSize: "25",
                minMagnitude: "5.5",
                maxMagnitude: "8",
                minPGA: "100",
                maxPGA: "900",
                fromDate: "2011-01-01",
                toDate: "2012-01-01",
                fileName: "*.V2A",
                stationCode: "ABC",
            },
            { location: [140, 35], distance: 250 },
        );

        expect(config.pagination).toEqual({ page_size: 25, page_number: 2 });
        expect(config.min_magnitude).toBe(5.5);
        expect(config.max_magnitude).toBe(8);
        expect(config.min_pga).toBe(100);
        expect(config.max_pga).toBe(900);
        expect(config.from_date).toEqual(new Date("2011-01-01"));
        expect(config.to_date).toEqual(new Date("2012-01-01"));
        expect(config.file_name).toBe("*.V2A");
        expect(config.station_code).toBe("ABC");
        expect(config.event_location).toEqual([140, 35]);
        expect(config.max_event_distance).toBe(250);
    });

    it("clamps the page size to the server limit", () => {
        const config = buildQueryConfig({ ...emptyQueryForm(), pageSize: "5000" });
        expect(config.pagination.page_size).toBe(1000);
    });
});

describe("process helpers", () => {
    it("always sends the boolean processing flags", () => {
        const config = buildProcessConfig(defaultProcessForm());

        expect(config.with_filter).toBe(false);
        expect(config.with_spectrum).toBe(false);
        expect(config.with_response_spectrum).toBe(false);
        expect(config.filter_type).toBe("lowpass");
        expect(config.window_type).toBe("hann");
        expect(config.normalised).toBeUndefined();
        expect(config.up_ratio).toBeUndefined();
    });

    it("maps valid numeric options and drops defaults", () => {
        const config = buildProcessConfig({
            ...defaultProcessForm(),
            normalised: true,
            withFilter: true,
            withSpectrum: true,
            withResponseSpectrum: true,
            upRatio: "2",
            downRatio: "1",
            filterLength: "8",
            filterType: "bandpass",
            windowType: "kaiser",
            lowCut: "0.1",
            highCut: "40",
            dampingRatio: "0.05",
            periodStep: "0.02",
            periodEnd: "8",
            removeHead: "1.5",
        });

        expect(config.normalised).toBe(true);
        expect(config.with_filter).toBe(true);
        expect(config.with_spectrum).toBe(true);
        expect(config.with_response_spectrum).toBe(true);
        expect(config.up_ratio).toBe(2);
        expect(config.down_ratio).toBeUndefined();
        expect(config.filter_length).toBeUndefined();
        expect(config.filter_type).toBe("bandpass");
        expect(config.window_type).toBe("kaiser");
        expect(config.low_cut).toBe(0.1);
        expect(config.high_cut).toBe(40);
        expect(config.damping_ratio).toBe(0.05);
        expect(config.period_step).toBe(0.02);
        expect(config.period_end).toBe(8);
        expect(config.remove_head).toBe(1.5);
    });

    it("maps time integration options", () => {
        const config = buildProcessConfig({
            ...defaultProcessForm(),
            withIntegration: true,
            integrationType: "BatheTwoStep",
            spectralRadius: "0.8",
            gamma: "0.4",
        });

        expect(config.with_integration).toBe(true);
        expect(config.integration).toEqual({
            integration_type: "BatheTwoStep",
            spectral_radius: 0.8,
            gamma: 0.4,
        });
    });

    it("keeps integration disabled by default", () => {
        const config = buildProcessConfig(defaultProcessForm());

        expect(config.with_integration).toBe(false);
        expect(config.integration?.integration_type).toBe("Newmark");
        expect(config.integration?.gamma).toBeUndefined();
    });
});

describe("toUTC", () => {
    it("renders the wall-clock time as UTC", () => {
        const date = new Date(2016, 10, 13, 11, 2, 56);
        expect(toUTC(date)).toContain("13 Nov 2016 11:02:56 GMT");
    });
});

afterEach(() => {
    vi.restoreAllMocks();
    setBaseUrl("http://127.0.0.1:8000");
});

describe("server configuration", () => {
    it("normalises the base URL", () => {
        expect(getBaseUrl()).toBe("http://127.0.0.1:8000");

        setBaseUrl("  http://example.test/// ");
        expect(getBaseUrl()).toBe("http://example.test");
    });
});

describe("error messages", () => {
    it("unwraps Error and string values", () => {
        expect(errorMessage(new Error("boom"))).toBe("boom");
        expect(errorMessage("plain")).toBe("plain");
        expect(errorMessage(42)).toBe("Unknown error");
    });

    it("prefers an Axios response detail", () => {
        expect(responseMessage({ isAxiosError: true, response: { data: { detail: "Invalid token" } } })).toBe("Invalid token");
        expect(responseMessage({ isAxiosError: true, response: { data: {} } })).toBe("Unknown error");
    });
});

describe("API wrappers", () => {
    it("fetches the record total", async () => {
        vi.spyOn(http, "get").mockResolvedValue({ data: { total: [123] } } as any);
        await expect(get_total_api()).resolves.toBe(123);
    });

    it("maps query responses to SeismicRecord instances", async () => {
        const post = vi.spyOn(http, "post").mockResolvedValue({ data: { records: [{ id: "a" }, { id: "b" }], pagination: {} } } as any);

        const records = await query_api({ pagination: { page_size: 2 } });

        expect(post).toHaveBeenCalledWith("/search", { pagination: { page_size: 2 } });
        expect(records).toHaveLength(2);
        expect(records[0]).toBeInstanceOf(SeismicRecord);
        expect(records.map((record) => record.id)).toEqual(["a", "b"]);
    });

    it("fetches a jackpot record", async () => {
        vi.spyOn(http, "get").mockResolvedValue({ data: { id: "lucky", waveform: [1, 2] } } as any);

        const record = await jackpot_waveform_api();

        expect(record).toBeInstanceOf(SeismicRecord);
        expect(record.id).toBe("lucky");
        expect(record.waveform).toEqual([1, 2]);
    });

    it("fetches statistics", async () => {
        const stats = {
            year: { buckets: [] as any[] },
            magnitude: { buckets: [] as any[] },
            pga: { buckets: [] as any[] },
        };
        vi.spyOn(http, "get").mockResolvedValue({ data: stats } as any);

        await expect(get_stats()).resolves.toEqual(stats);
    });

    it("posts total queries", async () => {
        const post = vi.spyOn(http, "post").mockResolvedValue({ data: { total: [1, 2, 3] } } as any);
        const configs = [{ pagination: {} }];

        await expect(post_total_api(configs)).resolves.toEqual([1, 2, 3]);
        expect(post).toHaveBeenCalledWith("/total", configs);
    });

    it("encodes the record id when processing", async () => {
        const post = vi.spyOn(http, "post").mockResolvedValue({ data: { id: "record 1", waveform: [1], process_config: {} } } as any);

        const result = await process_api("record 1", { with_filter: true });

        expect(post).toHaveBeenCalledWith("/process?record_id=record%201", { with_filter: true });
        expect(result.id).toBe("record 1");
        expect(result).toBeInstanceOf(SeismicRecord);
        expect(result.process_config).toEqual({});
    });
});

describe("createDownloadLink", () => {
    it("serialises a record and drops empty values", async () => {
        const createObjectURL = vi.fn((_blob: Blob) => "blob:mock");
        (URL as any).createObjectURL = createObjectURL;

        const element = createDownloadLink({ id: "a", waveform: [], missing: null, flag: false, nested: { gone: undefined } });

        expect(element.tagName).toBe("A");
        expect(element.href).toBe("blob:mock");

        const blob = createObjectURL.mock.calls[0][0] as Blob;
        expect(blob.type).toBe("application/json");
        expect(JSON.parse(await blob.text())).toEqual({ id: "a", flag: false, nested: {} });

        delete (URL as any).createObjectURL;
    });
});

describe("check_backend", () => {
    it("retries transient failures", async () => {
        const get = vi
            .spyOn(http, "get")
            .mockRejectedValueOnce(new Error("offline"))
            .mockResolvedValueOnce({ data: {} } as any);

        await expect(check_backend(1, 0)).resolves.toBe(true);
        expect(get).toHaveBeenCalledTimes(2);
    });

    it("gives up after exhausting retries", async () => {
        const get = vi.spyOn(http, "get").mockRejectedValue(new Error("offline"));

        await expect(check_backend(1, 0)).resolves.toBe(false);
        expect(get).toHaveBeenCalledTimes(2);
    });
});
