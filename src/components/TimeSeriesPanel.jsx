import React from "react";
import { apiUrl, isVpnMode } from "../services/api.js";
import { useEffect, useMemo, useRef, useState } from "react";
import LODGraph from "./LODGraph.jsx";

import {
  Chart,
  LineController,
  BarController,
  LineElement,
  BarElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";

Chart.register(
  LineController,
  BarController,
  LineElement,
  BarElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler
);

/* ============================================================
   VARIABLES
   ============================================================ */

const VARIABLES = [
  {
    value: "air_temperature",
    label: "Air temperature",
    unit: "°C",
    forecast: "temperature_2m",
  },
  {
    value: "atmosphoric_pressure",
    label: "Atmospheric pressure",
    unit: "hPa",
    forecast: "surface_pressure",
  },
  {
    value: "cloud_cover",
    label: "Cloud cover",
    unit: "%",
    forecast: "cloud_cover",
  },
  {
    value: "precipitation_amount",
    label: "Precipitation amount",
    unit: "mm",
    forecast: "precipitation",
  },
  {
    value: "pressure_msl",
    label: "Pressure MSL",
    unit: "hPa",
    forecast: "pressure_msl",
  },
  {
    value: "relative_humidity",
    label: "Relative humidity",
    unit: "%",
    forecast: "relative_humidity_2m",
  },
  {
    value: "surface_pressure",
    label: "Surface pressure",
    unit: "hPa",
    forecast: "surface_pressure",
  },
  {
    value: "wind_direction",
    label: "Wind direction",
    unit: "°",
    forecast: "wind_direction_10m",
  },
  {
    value: "wind_speed",
    label: "Wind speed",
    unit: "m/s",
    forecast: "wind_speed_10m",
  },
];

/* ============================================================
   HISTORICAL WINDOWS
   ============================================================ */

const HISTORICAL_RANGES = [
  {
    key: "hour",
    label: "Last hour",
    milliseconds: 60 * 60 * 1000,
  },
  {
    key: "day",
    label: "Last day",
    milliseconds: 24 * 60 * 60 * 1000,
  },
  {
    key: "week",
    label: "Last week",
    milliseconds: 7 * 24 * 60 * 60 * 1000,
  },
  {
    key: "month",
    label: "Last month",
    milliseconds: 30 * 24 * 60 * 60 * 1000,
  },
  {
    key: "year",
    label: "Last year",
    milliseconds: 365 * 24 * 60 * 60 * 1000,
  },
];

/* ============================================================
   MODES
   ============================================================ */

const MODES = [
  {
    key: "current_forecast",
    label: "Current & Forecast",
  },
  {
    key: "historical",
    label: "Historical",
  },
  {
    key: "extreme",
    label: "Extreme Weather",
  },
  {
    key: "risk",
    label: "Risk",
  },
];

/* ============================================================
   HELPERS
   ============================================================ */

function toApiDate(date) {
  return date.toISOString();
}

function formatDateTime(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value ?? "");
  }

  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatInputDate(date) {
  const local = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );

  return local.toISOString().slice(0, 16);
}

/* ============================================================
   COMPONENT
   ============================================================ */

function TimeSeriesPanel({ spatialSelection, theme }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);
  const customHistoricalRangeRef = useRef(null);
  const historicalRequestRef = useRef(0);
  const chartShellRef = useRef(null);
  const dividerRef = useRef(null);
  const dragStateRef = useRef({
    dragging: false,
    startY: 0,
    startHeight: 320,
  });

  const [chartHeight, setChartHeight] = useState(Math.max(240,Math.round(window.innerHeight*0.40)));
  const [draggingDivider, setDraggingDivider] = useState(false);

  const [mode, setMode] = useState(() => isVpnMode() ? "historical" : "current_forecast");

  const [variable, setVariable] =
    useState("air_temperature");

  const [historicalUnit, setHistoricalUnit] = useState(null);

  const [locations, setLocations] = useState([]);

  const [location, setLocation] = useState("");

  const [rows, setRows] = useState([]);

  const [dataKind, setDataKind] =
    useState("forecast");

  const [status, setStatus] =
    useState("loading");

  const [error, setError] = useState("");

  const [historicalRange, setHistoricalRange] =
    useState("all");

  const [forecastRange, setForecastRange] =
    useState("next_12_hours");

  const [extremeRange, setExtremeRange] =
    useState("next_12_hours");

  const [riskRange, setRiskRange] =
    useState("next_12_hours");

  const [panelView, setPanelView] =
    useState("timeseries");

  const [customStart, setCustomStart] =
    useState("");

  const [customEnd, setCustomEnd] =
    useState("");

  /* ============================================================
     SELECTED VARIABLE
     ============================================================ */

  const selectedVariable = useMemo(
    () =>
      VARIABLES.find(
        (item) => item.value === variable
      ) || VARIABLES[0],
    [variable]
  );
  const chartUnit = mode === "historical" && isVpnMode()
    ? (historicalUnit || "unit unavailable")
    : selectedVariable.unit;

  /* ============================================================
     SELECTED LOCATION
     ============================================================ */

  const selectedLocation = useMemo(
    () =>
      locations.find(
        (item) =>
          item.location_code === location
      ),
    [locations, location]
  );

  /* ============================================================
     LOAD LOCATIONS
     ============================================================ */

  useEffect(() => {
    let cancelled = false;

    async function loadLocations() {
      try {
        setStatus("loading");

        const response = await fetch(
          apiUrl("/api/observations/locations")
        );

        if (!response.ok) {
          throw new Error(
            `Location API returned HTTP ${response.status}`
          );
        }

        const data = await response.json();

        if (cancelled) {
          return;
        }

        const list =
          Array.isArray(data)
            ? data
            : [];

        setLocations(list);

        if (
          list.length > 0 &&
          !location
        ) {
          setLocation(
            list[0].location_code
          );
        }

        setStatus("connected");
      } catch (err) {
        if (cancelled) {
          return;
        }

        setStatus("error");

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load locations."
        );
      }
    }

    loadLocations();

    return () => {
      cancelled = true;
    };
  }, []);

  /* ============================================================
     HISTORICAL DATA
     ============================================================ */

  async function loadHistorical(
    start,
    end,
    { forceSingleLocation = false } = {}
  ) {
    /*
     * ============================================================
     * SINGLE HISTORICAL REQUEST PIPELINE
     * ============================================================
     *
     * Every historical request receives a sequence number.
     * If the user changes location/range/variable while an older
     * request is still running, the older response is ignored.
     *
     * This prevents an old response from overwriting the newest
     * selection.
     *
     * `forceSingleLocation` is set by every caller that was
     * triggered by an explicit, single-location action (a range
     * button, "All available", a custom range, or the location
     * dropdown itself). Without it, a stale `spatialSelection` prop
     * left over from an earlier map click would silently hijack
     * EVERY one of those buttons into the multi-station path and
     * ignore the dropdown's location entirely — which looks like
     * "none of these buttons do anything".
     */

    const requestId =
      ++historicalRequestRef.current;

    const spatialLocations =
      forceSingleLocation
        ? []
        : Array.isArray(
            spatialSelection?.selectedLocations
          )
          ? spatialSelection.selectedLocations
          : [];

    if (spatialLocations.length > 0) {
      await loadSpatialHistorical(
        start,
        end,
        spatialLocations,
        requestId
      );
      return;
    }

    if (!location) {
      return;
    }

    setStatus("loading");
    setError("");

    try {
      const params =
        new URLSearchParams({
          variable,
          location,
          start: toApiDate(start),
          end: toApiDate(end),
        });

      const response =
        await fetch(
          apiUrl(`/api/observations/range?${params.toString()}`)
        );

      if (!response.ok) {
        throw new Error(
          (await response.json().catch(() => null))?.message || `Historical API returned HTTP ${response.status}`
        );
      }

      const data =
        await response.json();

      /*
       * Ignore a response that is no longer the newest request.
       */
      if (
        requestId !==
        historicalRequestRef.current
      ) {
        return;
      }

      /*
       * The API may contain duplicate rows with the same
       * observed_time. Treat one timestamp as one chart point.
       */
      setHistoricalUnit(Array.isArray(data) ? data.find(row => row?.unit)?.unit ?? null : null);
      const grouped = new Map();

      (Array.isArray(data) ? data : []).forEach(
        (row) => {
          const time =
            row?.series_time ||
            row?.ingestion_time ||
            row?.observed_time;
          const value = Number(
            row?.value_numeric
          );

          if (
            !time ||
            !Number.isFinite(value)
          ) {
            return;
          }

          if (!grouped.has(time)) {
            grouped.set(time, []);
          }

          grouped
            .get(time)
            .push(value);
        }
      );

      const normalizedRows =
        Array.from(grouped.entries())
          .map(
            ([time, values]) => ({
              time,
              value:
                values.reduce(
                  (sum, value) =>
                    sum + value,
                  0
                ) / values.length,
            })
          )
          .sort(
            (a, b) =>
              new Date(a.time).getTime() -
              new Date(b.time).getTime()
          );

      setRows(normalizedRows);
      setDataKind("historical");
      setStatus("connected");

      if (!normalizedRows.length) {
        setError(
          "No historical observations are available for this location, variable, and time range."
        );
      }
    } catch (err) {
      if (
        requestId !==
        historicalRequestRef.current
      ) {
        return;
      }

      setRows([]);
      setStatus("error");

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load historical observations."
      );
    }
  }

  /*
   * ============================================================
   * SPATIAL HISTORICAL LOADER
   * ============================================================
   */

  async function loadSpatialHistorical(
    start,
    end,
    selectedLocations,
    requestId = historicalRequestRef.current
  ) {
    setStatus("loading");
    setError("");

    try {
      const requests =
        selectedLocations.map(
          async (selected) => {

            const locationCode =
              selected.locationCode ||
              selected.location_code;

            if (!locationCode) {
              return [];
            }

            const params =
              new URLSearchParams({
                variable,
                location:
                  locationCode,
                start:
                  toApiDate(start),
                end:
                  toApiDate(end),
              });

            const response =
              await fetch(
                apiUrl(`/api/observations/range?${params.toString()}`)
              );

            if (!response.ok) {
              throw new Error(
                `Location ${locationCode} returned HTTP ${response.status}`
              );
            }

            const data =
              await response.json();

            return Array.isArray(data)
              ? data
              : [];
          }
        );

      const locationResults =
        await Promise.all(
          requests
        );

      if (
        requestId !==
        historicalRequestRef.current
      ) {
        return;
      }

      const allRows =
        locationResults.flat();
      const sources = new Set(allRows.map(row=>row.source).filter(Boolean));
      if (sources.size > 1) throw new Error("Select a single location to view its observations.");
      const units = new Set(allRows.map(row=>row.unit).filter(Boolean));
      if (units.size > 1) throw new Error("Selected locations use different units.");
      setHistoricalUnit([...units][0] || null);

      /*
       * Group records by observation timestamp.
       *
       * Example:
       *
       * 10:00 station A = 27.1
       * 10:00 station B = 28.0
       * 10:00 station C = missing
       *
       * Result:
       * 10:00 = (27.1 + 28.0) / 2
       */

      // First deduplicate each location at each timestamp. The API can
      // return multiple records for the same location/timestamp, and those
      // duplicates must not be counted as separate spatial stations.
      const perLocation = new Map();

      allRows.forEach((row) => {
        const time =
          row.series_time ||
          row.ingestion_time ||
          row.observed_time;
        const value = Number(row.value_numeric);
        const locationCode =
          row.location_code ||
          row.locationCode ||
          "unknown";

        if (!time || !Number.isFinite(value)) {
          return;
        }

        const key = `${locationCode}::${time}`;

        if (!perLocation.has(key)) {
          perLocation.set(key, []);
        }

        perLocation.get(key).push(value);
      });

      // Then average the normalized station values by exact timestamp.
      const grouped = new Map();

      perLocation.forEach((values, key) => {
        const separator = key.indexOf("::");
        const time = key.slice(separator + 2);
        const value =
          values.reduce((sum, item) => sum + item, 0) / values.length;

        if (!grouped.has(time)) {
          grouped.set(time, []);
        }

        grouped.get(time).push(value);
      });

      const averagedRows = Array.from(grouped.entries())
        .map(([time, values]) => ({
          time,
          value: values.reduce((sum, value) => sum + value, 0) / values.length,
        }))
        .sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());

      setRows(
        averagedRows
      );

      setDataKind(
        "spatial"
      );

      setStatus(
        "connected"
      );
    } catch (err) {
      setRows([]);
      setStatus("error");

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load spatial weather observations."
      );
    }
  }
  /* ============================================================
     HISTORICAL QUICK RANGE
     ============================================================ */

  function loadHistoricalRange(
    range
  ) {
    customHistoricalRangeRef.current = null;

    setHistoricalRange(
      range.key
    );

    const end = new Date();

    const start = new Date(
      end.getTime() -
        range.milliseconds
    );

    loadHistorical(
      start,
      end,
      { forceSingleLocation: true }
    );
  }

  /* ============================================================
     ALL AVAILABLE HISTORICAL DATA
     ============================================================ */

  function loadAllHistorical() {
    customHistoricalRangeRef.current = null;

    setHistoricalRange("all");

    const start =
      new Date("2000-01-01T00:00:00");

    const end = new Date();

    loadHistorical(
      start,
      end,
      { forceSingleLocation: true }
    );
  }

  /*
   * ============================================================
   * REACT TO MAP SPATIAL SELECTION
   * ============================================================
   */

  useEffect(() => {
    const selected =
      Array.isArray(
        spatialSelection?.selectedLocations
      )
        ? spatialSelection.selectedLocations
        : [];

    if (!selected.length) {
      return;
    }

    setDataKind("spatial");

    if (mode !== "historical") {
      setMode("historical");
    }

    const customRange =
      customHistoricalRangeRef.current;

    const end =
      customRange?.end ||
      new Date();

    const start =
      customRange?.start ||
      new Date(
        end.getTime() -
          60 * 60 * 1000
      );

    loadHistorical(
      start,
      end
    );
  }, [
    spatialSelection,
    variable,
  ]);

  /*
   * ============================================================
   * RESOLVE THE ACTIVE HISTORICAL WINDOW
   * ============================================================
   *
   * Single source of truth for "what time window is currently
   * selected", used whenever we need to *re-fetch the same window*
   * (e.g. after a location/variable change) instead of guessing.
   *
   *   - "custom"        -> whatever the user picked, from the ref
   *   - "all"            -> 2000-01-01 .. now
   *   - any quick-range key ("hour"/"day"/"week"/"month"/"year")
   *                      -> now - milliseconds .. now
   *   - anything else / missing -> fall back to "hour"
   */
  function resolveHistoricalWindow() {
    if (historicalRange === "custom") {
      const customRange =
        customHistoricalRangeRef.current;

      if (customRange) {
        return customRange;
      }
    }

    if (historicalRange === "all") {
      return {
        start: new Date("2000-01-01T00:00:00"),
        end: new Date(),
      };
    }

    const matchedRange = HISTORICAL_RANGES.find(
      (item) => item.key === historicalRange
    );

    const end = new Date();

    const start = new Date(
      end.getTime() -
        (matchedRange
          ? matchedRange.milliseconds
          : 60 * 60 * 1000)
    );

    return { start, end };
  }

  /*
   * ============================================================
   * NORMAL HISTORICAL LOCATION / VARIABLE CHANGES
   * ============================================================
   *
   * The location selector changes React state. This effect is the
   * single owner of the normal historical fetch.
   *
   * `mode` is intentionally NOT a dependency. Entering Historical
   * mode already calls loadAllHistorical() in handleModeChange().
   * Adding mode here would create a second request and could replace
   * the requested "all available" result with only one hour.
   *
   * IMPORTANT: this must re-fetch whatever range/window was already
   * selected (quick range, "all", or a custom range) — it must NOT
   * silently fall back to "last hour" just because there is no
   * custom range set. Falling back to "hour" here was the bug that
   * made the chart "lose detail" whenever the location changed while
   * viewing e.g. "Last week".
   */

  useEffect(() => {
    const selectedSpatial =
      Array.isArray(
        spatialSelection?.selectedLocations
      )
        ? spatialSelection.selectedLocations
        : [];

    if (
      mode !== "historical" ||
      !location ||
      selectedSpatial.length > 0
    ) {
      return;
    }

    const { start, end } = resolveHistoricalWindow();

    loadHistorical(
      start,
      end,
      { forceSingleLocation: true }
    );
  }, [
    location,
    variable,
  ]);

  /* ============================================================
     FORECAST API
     
     Uses Open-Meteo forecast service.
     No forecast values are invented locally.
     ============================================================ */

  async function loadForecast(
    hours
  ) {
    if (!selectedLocation) {
      return;
    }

    setStatus("loading");
    setError("");

    try {
      const latitude =
        selectedLocation.latitude;

      const longitude =
        selectedLocation.longitude;

      const url =
        "https://api.open-meteo.com/v1/forecast" +
        `?latitude=${encodeURIComponent(
          latitude
        )}` +
        `&longitude=${encodeURIComponent(
          longitude
        )}` +
        `&hourly=${encodeURIComponent(
          selectedVariable.forecast
        )}` +
        `&forecast_days=16` +
        "&timezone=auto";

      const response =
        await fetch(url);

      if (!response.ok) {
        throw new Error(
          `Forecast API returned HTTP ${response.status}`
        );
      }

      const data =
        await response.json();

      const times =
        data?.hourly?.time || [];

      const values =
        data?.hourly?.[
          selectedVariable.forecast
        ] || [];

      const now =
        new Date();

      const end =
        new Date(
          now.getTime() +
            hours * 60 * 60 * 1000
        );

      const forecastRows =
        times
          .map((time, index) => ({
            time,
            value:
              Number(values[index]),
          }))
          .filter((row) => {
            const date =
              new Date(row.time);

            return (
              !Number.isNaN(
                date.getTime()
              ) &&
              date >= now &&
              date <= end &&
              Number.isFinite(
                row.value
              )
            );
          });

      setRows(forecastRows);
      setDataKind("forecast");
      setStatus("connected");

      if (!forecastRows.length) {
        setError(
          "No forecast points were returned for the selected window."
        );
      }
    } catch (err) {
      setRows([]);
      setStatus("error");

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load forecast data."
      );
    }
  }

  /* ============================================================
     DEFAULT CURRENT & FORECAST
     
     Automatically starts from query moment and shows 12 hours.
     ============================================================ */

  useEffect(() => {
    if (
      !selectedLocation ||
      mode !== "current_forecast"
    ) {
      return;
    }

    setForecastRange(
      "next_12_hours"
    );

    loadForecast(12);
  }, [
    location,
    variable,
    mode,
  ]);

  /* ============================================================
     FORECAST RANGE
     ============================================================ */

  function handleForecastRange(
    range
  ) {
    setForecastRange(range);

    if (range === "current") {
      loadHistoricalRange(
        HISTORICAL_RANGES[0]
      );

      return;
    }

    if (range === "next_hour") {
      loadForecast(1);
      return;
    }

    if (range === "next_6_hours") {
      loadForecast(6);
      return;
    }

    if (range === "next_12_hours") {
      loadForecast(12);
      return;
    }

    if (range === "next_day") {
      loadForecast(24);
      return;
    }

    if (range === "next_7_days") {
      loadForecast(24 * 7);
      return;
    }
  }

  /* ============================================================
     CUSTOM RANGE
     ============================================================ */

  function handleCustomRange() {
    if (
      !customStart ||
      !customEnd
    ) {
      setError(
        "Please select both start and end."
      );

      setStatus("error");

      return;
    }

    const start =
      new Date(customStart);

    const end =
      new Date(customEnd);

    if (
      Number.isNaN(
        start.getTime()
      ) ||
      Number.isNaN(
        end.getTime()
      )
    ) {
      setError(
        "Invalid date/time."
      );

      setStatus("error");

      return;
    }

    if (start >= end) {
      setError(
        "Start must be before end."
      );

      setStatus("error");

      return;
    }

    if (
      mode === "historical"
    ) {
      customHistoricalRangeRef.current = {
        start,
        end,
      };

      setHistoricalRange("custom");
      loadHistorical(start, end, {
        forceSingleLocation: true,
      });

      return;
    }

    const hours =
      Math.max(
        1,
        Math.ceil(
          (end.getTime() -
            start.getTime()) /
            3600000
        )
      );

    loadForecast(hours);
  }

  /* ============================================================
     MODE SWITCH
     ============================================================ */

  function handleModeChange(
    nextMode
  ) {
    setMode(nextMode);
    setError("");

    if (
      nextMode ===
      "current_forecast"
    ) {
      loadForecast(12);
      return;
    }

    if (
      nextMode === "historical"
    ) {
      loadAllHistorical();
      return;
    }

    if (
      nextMode === "extreme"
    ) {
      loadForecast(12);
      return;
    }

    if (
      nextMode === "risk"
    ) {
      loadForecast(12);
    }
  }

  /* ============================================================
     EXTREME / RISK DATA
     ============================================================ */

  const numericValues = useMemo(
    () =>
      rows
        .map((row) =>
          Number(row.value)
        )
        .filter((value) =>
          Number.isFinite(value)
        ),
    [rows]
  );

  const extremeRows = useMemo(() => {
    if (!numericValues.length) {
      return [];
    }

    const min =
      Math.min(
        ...numericValues
      );

    const max =
      Math.max(
        ...numericValues
      );

    const difference =
      max - min;

    return rows.map((row) => {
      const value =
        Number(row.value);

      const index =
        difference === 0
          ? 0
          : (value - min) /
            difference;

      return {
        time: row.time,
        value: Math.max(
          0,
          Math.min(1, index)
        ),
      };
    });
  }, [
    rows,
    numericValues,
  ]);

  const riskRows = useMemo(() => {
    if (!numericValues.length) {
      return [];
    }

    const mean =
      numericValues.reduce(
        (sum, value) =>
          sum + value,
        0
      ) /
      numericValues.length;

    const deviations =
      numericValues.map(
        (value) =>
          Math.abs(
            value - mean
          )
      );

    const maximumDeviation =
      Math.max(
        ...deviations
      );

    return rows.map((row) => {
      const value =
        Number(row.value);

      const score =
        maximumDeviation === 0
          ? 0
          : Math.abs(
              value - mean
            ) /
            maximumDeviation;

      return {
        time: row.time,
        value: Math.max(
          0,
          Math.min(1, score)
        ),
      };
    });
  }, [
    rows,
    numericValues,
  ]);

  /* ============================================================
     CHART DATA
     ============================================================ */

  const chartRows =
    mode === "extreme"
      ? extremeRows
      : mode === "risk"
        ? riskRows
        : rows;

  /* ============================================================
     CHART
     ============================================================

     Keep a single Chart.js instance alive while the data changes.
     Recreating the canvas on every fetch/update causes the graph to
     disappear and reappear at the new values. Updating the existing
     dataset lets Chart.js interpolate the changed points smoothly.
     ============================================================ */

  useEffect(() => {
    if (panelView !== "timeseries") {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }

      return;
    }

    if (!canvasRef.current) {
      return;
    }

    const labels = chartRows.map((row) =>
      formatDateTime(row.time)
    );

    const values = chartRows.map((row) =>
      Number(row.value)
    );

    const indexMode =
      mode === "extreme" || mode === "risk";

    const finiteValues = values.filter(Number.isFinite);
    const dataMin = finiteValues.length
      ? Math.min(...finiteValues)
      : 0;
    const dataMax = finiteValues.length
      ? Math.max(...finiteValues)
      : 1;
    const dataSpan = Math.max(dataMax - dataMin, 0);
    const axisPadding = indexMode
      ? 0.05
      : Math.max(dataSpan * 0.10, 0.5);
    const ySuggestedMin = indexMode
      ? 0
      : dataMin - axisPadding;
    const ySuggestedMax = indexMode
      ? 1
      : dataMax + axisPadding;

    const chartType =
      mode === "risk" ? "bar" : "line";

    let label =
      `${selectedVariable.label} (${chartUnit})`;

    if (mode === "current_forecast") {
      label = `Forecast ${selectedVariable.label}`;
    }

    if (mode === "historical") {
      label = `Historical ${selectedVariable.label}`;
    }

    if (mode === "extreme") {
      label = "Extreme weather index";
    }

    if (mode === "risk") {
      label = "Risk screening index";
    }

    /*
     * A mode change can switch line <-> bar. That is a structural
     * change, so recreate the chart only in that case. Normal data
     * updates never destroy the existing chart.
     */
    if (
      chartRef.current &&
      chartRef.current.config.type !== chartType
    ) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const light = theme === "light";
    const chartPalette = {
      line: light ? "#1268ac" : "#1da7ff",
      point: light ? "#1268ac" : "#9be2ff",
      pointBorder: light ? "#09599e" : "#1588e8",
      xText: light ? "#000" : "#7fa9c7",
      yText: light ? "#000" : "#8db7d5",
      axisTitle: light ? "#000" : "#8fc9e8",
      grid: light ? "rgba(52, 79, 108, 0.18)" : "rgba(66, 142, 190, 0.12)",
      tooltip: light ? "#fff" : "rgba(3, 17, 31, 0.96)",
      tooltipBorder: light ? "#7897b4" : "#208edb",
      tooltipTitle: light ? "#000" : "#d9f3ff",
      tooltipText: light ? "#000" : "#9ed9f7",
    };

    if (!chartRef.current) {
      chartRef.current = new Chart(
        canvasRef.current,
        {
          type: chartType,

          data: {
            labels,

            datasets: [
              {
                label,
                data: values,

                borderColor: chartPalette.line,

                backgroundColor:
                  mode === "risk"
                    ? "rgba(40, 151, 255, 0.62)"
                    : "rgba(29, 167, 255, 0.16)",

                pointBackgroundColor: chartPalette.point,
                pointBorderColor: chartPalette.pointBorder,

                pointRadius:
                  mode === "risk" ? 0 : 3.5,

                pointHoverRadius: 6,
                borderWidth: 2.5,
                tension: 0.22,
                fill: mode === "historical",
              },
            ],
          },

          options: {
            responsive: true,
            maintainAspectRatio: false,

            /* Smooth interpolation when data is replaced. */
            animation: {
              duration: 650,
              easing: "easeOutQuart",
            },

            transitions: {
              active: {
                animation: {
                  duration: 250,
                },
              },
            },

            interaction: {
              mode: "index",
              intersect: false,
            },

            plugins: {
              legend: {
                display: false,
              },

              tooltip: {
                backgroundColor: chartPalette.tooltip,
                borderColor: chartPalette.tooltipBorder,
                borderWidth: 1,
                titleColor: chartPalette.tooltipTitle,
                bodyColor: chartPalette.tooltipText,

                callbacks: {
                  label(context) {
                    const value = Number(context.parsed.y);

                    if (indexMode) {
                      return `${label}: ${value.toFixed(3)}`;
                    }

                    return `${label}: ${value.toFixed(2)} ${chartUnit}`;
                  },
                },
              },
            },

            scales: {
              x: {
                ticks: {
                  color: chartPalette.xText,
                  maxTicksLimit: 8,
                  maxRotation: 35,
                  minRotation: 0,
                },

                grid: {
                  color: chartPalette.grid,
                },
              },

              y: {
                beginAtZero: indexMode,
                suggestedMin: ySuggestedMin,
                suggestedMax: ySuggestedMax,

                ticks: {
                  color: chartPalette.yText,
                },

                title: {
                  display: true,
                  text: indexMode
                    ? "Index (0-1)"
                    : chartUnit,
                  color: chartPalette.axisTitle,
                  font: {
                    weight: "normal",
                  },
                },

                grid: {
                  color: chartPalette.grid,
                },
              },
            },
          },
        }
      );

      return;
    }

    const chart = chartRef.current;
    const dataset = chart.data.datasets[0];

    /*
     * Mutate the existing arrays instead of replacing the chart.
     * Chart.js can then animate each changed point from its previous
     * value to its new value.
     */
    chart.data.labels = labels;
    dataset.data = values;
    dataset.label = label;
    dataset.borderColor = chartPalette.line;
    dataset.pointBackgroundColor = chartPalette.point;
    dataset.pointBorderColor = chartPalette.pointBorder;
    const { x, y } = chart.options.scales;
    x.ticks.color = chartPalette.xText;
    y.ticks.color = chartPalette.yText;
    y.title.color = chartPalette.axisTitle;
    x.grid.color = chartPalette.grid;
    y.grid.color = chartPalette.grid;
    Object.assign(chart.options.plugins.tooltip, {
      backgroundColor: chartPalette.tooltip,
      borderColor: chartPalette.tooltipBorder,
      titleColor: chartPalette.tooltipTitle,
      bodyColor: chartPalette.tooltipText,
    });
    dataset.fill = mode === "historical";
    dataset.pointRadius = mode === "risk" ? 0 : 3.5;
    dataset.backgroundColor =
      mode === "risk"
        ? "rgba(40, 151, 255, 0.62)"
        : "rgba(29, 167, 255, 0.16)";

    const finiteChartValues = values.filter(Number.isFinite);
    const chartMin = finiteChartValues.length
      ? Math.min(...finiteChartValues)
      : 0;
    const chartMax = finiteChartValues.length
      ? Math.max(...finiteChartValues)
      : 1;
    const chartSpan = Math.max(chartMax - chartMin, 0);
    const chartPadding = indexMode
      ? 0.05
      : Math.max(chartSpan * 0.10, 0.5);

    chart.options.scales.y.beginAtZero = indexMode;
    chart.options.scales.y.suggestedMin = indexMode
      ? 0
      : chartMin - chartPadding;
    chart.options.scales.y.suggestedMax = indexMode
      ? 1
      : chartMax + chartPadding;
    chart.options.scales.y.title.text = indexMode
      ? "Index (0-1)"
      : chartUnit;

    chart.options.plugins.tooltip.callbacks.label = (context) => {
      const value = Number(context.parsed.y);

      if (indexMode) {
        return `${label}: ${value.toFixed(3)}`;
      }

      return `${label}: ${value.toFixed(2)} ${chartUnit}`;
    };

    /*
     * 'none' is intentionally NOT used here: Chart.js needs to run
     * its interpolation engine so the visualization moves rather than
     * snapping to the next server response.
     */
    chart.update();
  }, [
    chartRows,
    mode,
    selectedVariable,
    chartUnit,
    panelView,
    theme,
  ]);

  /* Destroy exactly once when the component itself unmounts. */
  useEffect(() => {
    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, []);

  /* ============================================================
     SUMMARY
     ============================================================ */

  const latest =
    numericValues.length
      ? numericValues[
          numericValues.length - 1
        ]
      : null;

  const minimum =
    numericValues.length
      ? Math.min(
          ...numericValues
        )
      : null;

  const maximum =
    numericValues.length
      ? Math.max(
          ...numericValues
        )
      : null;

  const average =
    numericValues.length
      ? numericValues.reduce(
          (sum, value) =>
            sum + value,
          0
        ) /
        numericValues.length
      : null;

  function displayValue(value) {
    if (value === null) {
      return "N/A";
    }

    return Number(value).toFixed(2);
  }

  /* ============================================================
     CUSTOM DEFAULTS
     ============================================================ */

  useEffect(() => {
    const now = new Date();

    setCustomStart(
      formatInputDate(now)
    );

    setCustomEnd(
      formatInputDate(
        new Date(
          now.getTime() +
            12 * 3600000
        )
      )
    );
  }, []);

  const handleChartDividerPointerDown = (event) => {
    event.preventDefault();
    event.stopPropagation();

    const chartShell = chartShellRef.current;
    const root = event.currentTarget.closest(".ts-panel-root");

    if (!chartShell || !root) {
      return;
    }

    dragStateRef.current = {
      dragging: true,
      startY: event.clientY,
      startHeight: chartShell.getBoundingClientRect().height,
    };

    setDraggingDivider(true);

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture may be unavailable in some browser contexts.
    }

    document.body.style.userSelect = "none";
  };

  const handleChartDividerPointerMove = (event) => {
    if (!dragStateRef.current.dragging) {
      return;
    }

    event.preventDefault();

    const chartShell = chartShellRef.current;
    const root = event.currentTarget.closest(".ts-panel-root");

    if (!chartShell || !root) {
      return;
    }

    const rootHeight = root.getBoundingClientRect().height;
    const chartTop = chartShell.getBoundingClientRect().top;
    const rootTop = root.getBoundingClientRect().top;
    const dividerHeight =
      dividerRef.current?.getBoundingClientRect().height || 18;

    const menuMinimum = 150;

    const maximumHeight = Math.max(0, rootHeight -
        (chartTop - rootTop) -
        dividerHeight -
        menuMinimum
    );

    const delta =
      event.clientY -
      dragStateRef.current.startY;

    const nextHeight = Math.max(0, Math.min(
        maximumHeight,
        dragStateRef.current.startHeight + delta
      )
    );

    setChartHeight(nextHeight);

    window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
    });
  };

  const handleChartDividerPointerUp = (event) => {
    if (!dragStateRef.current.dragging) {
      return;
    }

    dragStateRef.current.dragging = false;
    setDraggingDivider(false);

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // No-op.
    }

    document.body.style.userSelect = "";
  };

  /* ============================================================
     RENDER
     ============================================================ */

  return (
    <div
      className="ts-panel-root"
      style={{
        width: "100%",
        height: "100%",
        minHeight: 0,
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <style>{`
        .ts-panel-root {
          flex: 1 1 auto !important;
          min-height: 0 !important;
          height: 100% !important;
          overflow: hidden !important;
        }

        .ts-panel-root .primary-chart-shell {
          flex: 0 0 auto !important;
          width: 100% !important;
          height: ${chartHeight}px !important;
          min-height: ${chartHeight}px !important;
          max-height: ${chartHeight}px !important;
          overflow: hidden !important;
        }

        .ts-panel-root .chart-controls-divider {
          flex: 0 0 18px !important;
          width: 100% !important;
          height: 18px !important;
          min-height: 18px !important;
          max-height: 18px !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
          margin: 0 !important;
          padding: 0 !important;
          background: ${draggingDivider ? "#079fe5" : "#082f4d"} !important;
          border-top: 1px solid #17608a !important;
          border-bottom: 1px solid #17608a !important;
          cursor: ns-resize !important;
          touch-action: none !important;
          user-select: none !important;
          pointer-events: auto !important;
          z-index: 99999 !important;
        }

        .ts-panel-root .chart-divider-grip {
          pointer-events: none !important;
          color: #59ceff !important;
          font-size: 13px !important;
          font-weight: 900 !important;
          letter-spacing: 4px !important;
          line-height: 1 !important;
        }

        .ts-panel-root .graph-message {
          flex: 0 0 auto !important;
        }

        .ts-panel-root .time-series-menu {
          flex: 1 1 0 !important;
          min-height: 150px !important;
          height: auto !important;
          max-height: none !important;
          overflow-x: hidden !important;
          overflow-y: auto !important;
          min-width: 0 !important;
        }
      `}</style>

      {/* ========================================================
          HEADER
          ======================================================== */}

      <header className="graph-header">

        <div>
          <h1>
            {panelView === "timeseries"
              ? "Weather Time-Series"
              : "LOD View"}
          </h1>

          <p>
            {panelView === "timeseries"
              ? (
                selectedLocation
                  ? `${selectedLocation.location_name} - weather observations`
                  : "weather observations"
              )
              : "Linked Open Data"}
          </p>
        </div>

        <div className="graph-header-actions">

          <button
            type="button"
            className={
              panelView === "timeseries"
                ? "graph-view-switch active"
                : "graph-view-switch"
            }
            onClick={() =>
              setPanelView("timeseries")
            }
          >
            Time-Series
          </button>

          <button
            type="button"
            className={
              panelView === "lod"
                ? "graph-view-switch active"
                : "graph-view-switch"
            }
            onClick={() =>
              setPanelView("lod")
            }
          >
            LOD View
          </button>

          <span
            className={`status status-${status}`}
          >
            {status === "connected"
              ? "Connected"
              : status === "loading"
                ? "Loading"
                : status === "error"
                  ? "Not Connected"
                  : "Ready"}
          </span>

        </div>

      </header>

      {panelView === "timeseries" ? (
        <div
          style={{
            flex: "1 1 auto",
            minHeight: 0,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
      {/* ========================================================
          SUMMARY
          ======================================================== */}

      <div className="graph-summary">

        <div>
          <span>Latest</span>

          <strong>
            {displayValue(latest)}

            {latest !== null &&
              ` ${chartUnit}`}
          </strong>
        </div>

        <div>
          <span>Minimum</span>

          <strong>
            {displayValue(minimum)}
          </strong>
        </div>

        <div>
          <span>Maximum</span>

          <strong>
            {displayValue(maximum)}
          </strong>
        </div>

        <div>
          <span>Average</span>

          <strong>
            {displayValue(average)}
          </strong>
        </div>

        <div>
          <span>Records</span>

          <strong>
            {rows.length}
          </strong>
        </div>

      </div>

      {/* ========================================================
          MODE TITLE
          ======================================================== */}

      <div className="analysis-mode-heading">
        <span className="analysis-mode-heading-main">
          {
            MODES.find(
              (item) =>
                item.key === mode
            )?.label
          }
        </span>

        <span className="analysis-mode-heading-sub">
          {dataKind === "forecast"
            ? "Forecast data"
            : "Observation data"}
        </span>
      </div>

      {/* ========================================================
          CHART
          ======================================================== */}

      <div
        ref={chartShellRef}
        className="chart-shell primary-chart-shell"
        style={{
          flex: `0 0 ${chartHeight}px`,
          height: `${chartHeight}px`,
          minHeight: `${chartHeight}px`,
          maxHeight: `${chartHeight}px`,
        }}
      >

        <canvas ref={canvasRef} />

        {status === "loading" && (
          <div className="chart-empty-state">
            <span>Loading chart data...</span>
          </div>
        )}

        {!rows.length &&
          status !== "loading" && (
            <div className="chart-empty-state">
              <span>
                No chart data available
              </span>

              <small>
                {error ||
                  "Select another time window or location."}
              </small>
            </div>
          )}

      </div>

      <div
        ref={dividerRef}
        className={
          draggingDivider
            ? "chart-controls-divider dragging"
            : "chart-controls-divider"
        }
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize chart and weather analysis menu"
        title="Drag up or down to resize chart and menu"
        onPointerDown={handleChartDividerPointerDown}
        onPointerMove={handleChartDividerPointerMove}
        onPointerUp={handleChartDividerPointerUp}
        onPointerCancel={handleChartDividerPointerUp}
      >
        <span className="chart-divider-grip">⋮</span>
      </div>

      {/* ========================================================
          ANALYSIS MODES
          ======================================================== */}

      <aside className="time-series-menu">

        <div className="analysis-mode-card">

          <div className="analysis-mode-title">
            Weather Analysis
          </div>

          <div className="analysis-mode-subtitle">
            Select an analysis mode
          </div>

          <div className="weather-mode-tabs">

            {MODES.map((item) => (
              <button
                key={item.key}
                type="button"
                className={
                  mode === item.key
                    ? "weather-mode-tab active"
                    : "weather-mode-tab"
                }
                onClick={() =>
                  handleModeChange(
                    item.key
                  )
                }
              >
                {item.label}
              </button>
            ))}

          </div>

        </div>

        {/* ======================================================
            CURRENT + FORECAST
            ====================================================== */}

        {mode ===
          "current_forecast" && (
          <section className="mode-section">

            <h3>
              Current &amp; Forecast
            </h3>

            <p className="mode-description">
              Forecast starts automatically
              from the moment you query the
              selected location.
            </p>

            <label>
              Variable
            </label>

            <select
              value={variable}
              onChange={(event) =>
                setVariable(
                  event.target.value
                )
              }
            >
              {VARIABLES.map(
                (item) => (
                  <option
                    key={item.value}
                    value={item.value}
                  >
                    {item.label} ({item.unit})
                  </option>
                )
              )}
            </select>

            <label>
              Location
            </label>

            <select
              value={location}
              onChange={(event) =>
                setLocation(
                  event.target.value
                )
              }
            >
              {locations.map(
                (item) => (
                  <option
                    key={
                      item.location_code
                    }
                    value={
                      item.location_code
                    }
                  >
                    {item.location_name}
                  </option>
                )
              )}
            </select>

            {selectedLocation && (
              <div className="coordinates">{selectedLocation.latitude} - {selectedLocation.longitude}</div>
            )}

            <div className="range-button-grid">

              <button
                className={
                  forecastRange ===
                  "current"
                    ? "range-button active"
                    : "range-button"
                }
                onClick={() =>
                  handleForecastRange(
                    "current"
                  )
                }
              >
                Current
              </button>

              <button
                className={
                  forecastRange ===
                  "next_hour"
                    ? "range-button active"
                    : "range-button"
                }
                onClick={() =>
                  handleForecastRange(
                    "next_hour"
                  )
                }
              >
                Next hour
              </button>

              <button
                className={
                  forecastRange ===
                  "next_6_hours"
                    ? "range-button active"
                    : "range-button"
                }
                onClick={() =>
                  handleForecastRange(
                    "next_6_hours"
                  )
                }
              >
                Next 6 hours
              </button>

              <button
                className={
                  forecastRange ===
                  "next_12_hours"
                    ? "range-button active"
                    : "range-button"
                }
                onClick={() =>
                  handleForecastRange(
                    "next_12_hours"
                  )
                }
              >
                Next 12 hours
              </button>

              <button
                className={
                  forecastRange ===
                  "next_day"
                    ? "range-button active"
                    : "range-button"
                }
                onClick={() =>
                  handleForecastRange(
                    "next_day"
                  )
                }
              >
                Next day
              </button>

              <button
                className={
                  forecastRange ===
                  "next_7_days"
                    ? "range-button active"
                    : "range-button"
                }
                onClick={() =>
                  handleForecastRange(
                    "next_7_days"
                  )
                }
              >
                Next 7 days
              </button>

              <button
                className="range-button custom-range-button"
                onClick={() => {
                  const panel =
                    document.querySelector(
                      ".forecast-custom-panel"
                    );

                  panel?.classList.toggle(
                    "show"
                  );
                }}
              >
                Custom time
              </button>

            </div>

            <div className="forecast-custom-panel">

              <label>
                Start
              </label>

              <input
                type="datetime-local"
                value={customStart}
                onChange={(event) =>
                  setCustomStart(
                    event.target.value
                  )
                }
              />

              <label>
                End
              </label>

              <input
                type="datetime-local"
                value={customEnd}
                onChange={(event) =>
                  setCustomEnd(
                    event.target.value
                  )
                }
              />

              <button
                className="load-range-button"
                onClick={
                  handleCustomRange
                }
              >
                Load custom forecast
              </button>

            </div>

          </section>
        )}

        {/* ======================================================
            HISTORICAL
            ====================================================== */}

        {mode ===
          "historical" && (
          <section className="mode-section">

            <h3>
              Historical
            </h3>

            <p className="mode-description">
              {location
                ? `Station: ${selectedLocation?.location_name || location}`
                : "Select a station."}
              {" "}•{" "}
              {rows.length} chart point{rows.length === 1 ? "" : "s"}
            </p>

            <label>
              Variable
            </label>

            <select
              value={variable}
              onChange={(event) =>
                setVariable(
                  event.target.value
                )
              }
            >
              {VARIABLES.map(
                (item) => (
                  <option
                    key={item.value}
                    value={item.value}
                  >
                    {item.label} ({item.unit})
                  </option>
                )
              )}
            </select>

            <label>
              Location
            </label>

            <select
              value={location}
              onChange={(event) => {
                customHistoricalRangeRef.current =
                  null;

                setHistoricalRange("hour");
                setLocation(
                  event.target.value
                );
              }}
            >
              {locations.map(
                (item) => (
                  <option
                    key={
                      item.location_code
                    }
                    value={
                      item.location_code
                    }
                  >
                    {item.location_name}
                  </option>
                )
              )}
            </select>

            <div className="range-button-grid">

              {HISTORICAL_RANGES.map(
                (range) => (
                  <button
                    key={range.key}
                    className={
                      historicalRange ===
                      range.key
                        ? "range-button active"
                        : "range-button"
                    }
                    onClick={() =>
                      loadHistoricalRange(
                        range
                      )
                    }
                  >
                    {range.label}
                  </button>
                )
              )}

              <button
                className={
                  historicalRange ===
                  "all"
                    ? "range-button active"
                    : "range-button"
                }
                onClick={
                  loadAllHistorical
                }
              >
                All available
              </button>

            </div>

            <div className="custom-range-panel show">

              <h4>
                Custom data range
              </h4>

              <label>
                Start
              </label>

              <input
                type="datetime-local"
                value={customStart}
                onChange={(event) =>
                  setCustomStart(
                    event.target.value
                  )
                }
              />

              <label>
                End
              </label>

              <input
                type="datetime-local"
                value={customEnd}
                onChange={(event) =>
                  setCustomEnd(
                    event.target.value
                  )
                }
              />

              <button
                className="load-range-button"
                onClick={
                  handleCustomRange
                }
              >
                Load custom range
              </button>

            </div>

          </section>
        )}

        {/* ======================================================
            EXTREME WEATHER
            ====================================================== */}

        {mode ===
          "extreme" && (
          <section className="mode-section">

            <h3>
              Extreme Weather
            </h3>

            <p className="mode-description">
              Compare historical extremes
              and forecast conditions using
              the selected variable.
            </p>

            <label>
              Variable
            </label>

            <select
              value={variable}
              onChange={(event) =>
                setVariable(
                  event.target.value
                )
              }
            >
              {VARIABLES.map(
                (item) => (
                  <option
                    key={item.value}
                    value={item.value}
                  >
                    {item.label} ({item.unit})
                  </option>
                )
              )}
            </select>

            <label>
              Location
            </label>

            <select
              value={location}
              onChange={(event) =>
                setLocation(
                  event.target.value
                )
              }
            >
              {locations.map(
                (item) => (
                  <option
                    key={
                      item.location_code
                    }
                    value={
                      item.location_code
                    }
                  >
                    {item.location_name}
                  </option>
                )
              )}
            </select>

            <div className="range-group-title">
              Historical
            </div>

            <div className="range-button-grid">

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "last_hour"
                  );

                  loadHistoricalRange(
                    HISTORICAL_RANGES[0]
                  );
                }}
              >
                Last hour
              </button>

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "last_day"
                  );

                  loadHistoricalRange(
                    HISTORICAL_RANGES[1]
                  );
                }}
              >
                Last day
              </button>

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "last_week"
                  );

                  loadHistoricalRange(
                    HISTORICAL_RANGES[2]
                  );
                }}
              >
                Last week
              </button>

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "last_month"
                  );

                  loadHistoricalRange(
                    HISTORICAL_RANGES[3]
                  );
                }}
              >
                Last month
              </button>

            </div>

            <div className="range-group-title">
              Forecast
            </div>

            <div className="range-button-grid">

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "next_6_hours"
                  );

                  loadForecast(6);
                }}
              >
                Next 6 hours
              </button>

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "next_12_hours"
                  );

                  loadForecast(12);
                }}
              >
                Next 12 hours
              </button>

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "next_day"
                  );

                  loadForecast(24);
                }}
              >
                Next day
              </button>

              <button
                className="range-button"
                onClick={() => {
                  setExtremeRange(
                    "next_7_days"
                  );

                  loadForecast(
                    24 * 7
                  );
                }}
              >
                Next 7 days
              </button>

            </div>

            <div className="custom-range-panel show">

              <h4>
                Custom time
              </h4>

              <input
                type="datetime-local"
                value={customStart}
                onChange={(event) =>
                  setCustomStart(
                    event.target.value
                  )
                }
              />

              <input
                type="datetime-local"
                value={customEnd}
                onChange={(event) =>
                  setCustomEnd(
                    event.target.value
                  )
                }
              />

              <button
                className="load-range-button"
                onClick={
                  handleCustomRange
                }
              >
                Load custom range
              </button>

            </div>

          </section>
        )}

        {/* ======================================================
            RISK
            ====================================================== */}

        {mode === "risk" && (
          <section className="mode-section">

            <h3>
              Risk
            </h3>

            <p className="mode-description">
              Screening view combining
              historical observations and
              upcoming forecast conditions.
            </p>

            <label>
              Variable
            </label>

            <select
              value={variable}
              onChange={(event) =>
                setVariable(
                  event.target.value
                )
              }
            >
              {VARIABLES.map(
                (item) => (
                  <option
                    key={item.value}
                    value={item.value}
                  >
                    {item.label} ({item.unit})
                  </option>
                )
              )}
            </select>

            <label>
              Location
            </label>

            <select
              value={location}
              onChange={(event) =>
                setLocation(
                  event.target.value
                )
              }
            >
              {locations.map(
                (item) => (
                  <option
                    key={
                      item.location_code
                    }
                    value={
                      item.location_code
                    }
                  >
                    {item.location_name}
                  </option>
                )
              )}
            </select>

            <div className="range-group-title">
              Historical
            </div>

            <div className="range-button-grid">

              <button
                className="range-button"
                onClick={() =>
                  loadHistoricalRange(
                    HISTORICAL_RANGES[0]
                  )
                }
              >
                Last hour
              </button>

              <button
                className="range-button"
                onClick={() =>
                  loadHistoricalRange(
                    HISTORICAL_RANGES[1]
                  )
                }
              >
                Last day
              </button>

              <button
                className="range-button"
                onClick={() =>
                  loadHistoricalRange(
                    HISTORICAL_RANGES[2]
                  )
                }
              >
                Last week
              </button>

              <button
                className="range-button"
                onClick={() =>
                  loadHistoricalRange(
                    HISTORICAL_RANGES[3]
                  )
                }
              >
                Last month
              </button>

            </div>

            <div className="range-group-title">
              Forecast
            </div>

            <div className="range-button-grid">

              <button
                className="range-button"
                onClick={() =>
                  loadForecast(1)
                }
              >
                Next hour
              </button>

              <button
                className="range-button"
                onClick={() =>
                  loadForecast(6)
                }
              >
                Next 6 hours
              </button>

              <button
                className="range-button"
                onClick={() =>
                  loadForecast(12)
                }
              >
                Next 12 hours
              </button>

              <button
                className="range-button"
                onClick={() =>
                  loadForecast(24)
                }
              >
                Next day
              </button>

              <button
                className="range-button"
                onClick={() =>
                  loadForecast(
                    24 * 7
                  )
                }
              >
                Next 7 days
              </button>

            </div>

            <div className="custom-range-panel show">

              <h4>
                Custom time
              </h4>

              <input
                type="datetime-local"
                value={customStart}
                onChange={(event) =>
                  setCustomStart(
                    event.target.value
                  )
                }
              />

              <input
                type="datetime-local"
                value={customEnd}
                onChange={(event) =>
                  setCustomEnd(
                    event.target.value
                  )
                }
              />

              <button
                className="load-range-button"
                onClick={
                  handleCustomRange
                }
              >
                Load custom range
              </button>

            </div>

          </section>
        )}

        </aside>
        </div>
      ) : (
        <section
          className="lod-view-panel"
          style={{
            flex: "1 1 auto",
            minHeight: 0,
            minWidth: 0,
            overflow: "hidden",
            padding: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <LODGraph
            theme={theme}
            selectedLocation={selectedLocation}
          />
        </section>
      )}
    </div>
  );
}

export default TimeSeriesPanel;



