import React from "react";
import {
  useEffect,
  useMemo,
  useState,
} from "react";

import { apiUrl } from "../services/api.js";

function LODView({
  spatialSelection,
}) {
  const [rows, setRows] =
    useState([]);

  const [status, setStatus] =
    useState("idle");

  const [error, setError] =
    useState("");

  const selectedCodes =
    useMemo(
      () =>
        Array.isArray(
          spatialSelection?.selectedLocations
        )
          ? spatialSelection.selectedLocations
              .map(
                (item) =>
                  item.locationCode ||
                  item.location_code
              )
              .filter(Boolean)
          : [],
      [spatialSelection]
    );

  useEffect(() => {
    let cancelled = false;

    async function loadLOD() {
      if (!selectedCodes.length) {
        setRows([]);
        setStatus("idle");
        setError("");
        return;
      }

      setStatus("loading");
      setError("");

      /*
       * IMPORTANT:
       *
       * The query is restricted to the exact
       * PostgreSQL location codes selected
       * by the map.
       */

      const filters =
        selectedCodes
          .map(
            (code) =>
              `CONTAINS(STR(?s), "${code}") || CONTAINS(STR(?o), "${code}")`
          )
          .join(" || ");

      const query = `
SELECT ?s ?p ?o
WHERE {
  ?s ?p ?o .
  FILTER (
    ${filters}
  )
}
LIMIT 500
`;

      try {
        const url =
          `${apiUrl("/api/knowledge/sparql")}?query=` +
          encodeURIComponent(query) +
          "&format=application%2Fsparql-results%2Bjson";

        const response =
          await fetch(url, {
            headers: {
              Accept:
                "application/sparql-results+json",
            },
          });

        if (!response.ok) {
          throw new Error(
            `Fuseki returned HTTP ${response.status}`
          );
        }

        const data =
          await response.json();

        if (cancelled) {
          return;
        }

        const bindings =
          Array.isArray(
            data?.results?.bindings
          )
            ? data.results.bindings
            : [];

        setRows(
          bindings.map(
            (binding) => ({
              s:
                binding.s?.value ||
                "",
              p:
                binding.p?.value ||
                "",
              o:
                binding.o?.value ||
                "",
            })
          )
        );

        setStatus("connected");
      } catch (err) {
        if (cancelled) {
          return;
        }

        setRows([]);
        setStatus("error");

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load LOD data."
        );
      }
    }

    loadLOD();

    return () => {
      cancelled = true;
    };
  }, [selectedCodes]);

  if (!selectedCodes.length) {
    return (
      <div className="lod-empty">
        Select a pin, square or AOI on the map
        to view linked-data information.
      </div>
    );
  }

  return (
    <div className="lod-view">
      <div className="lod-header">
        <div>
          <strong>
            Linked Open Data
          </strong>

          <small>
            {selectedCodes.length} selected location
            {selectedCodes.length === 1
              ? ""
              : "s"}
          </small>
        </div>

        <span
          className={`lod-status lod-status-${status}`}
        >
          {status === "loading" &&
            "Loading"}

          {status === "connected" &&
            `${rows.length} triples`}

          {status === "error" &&
            "Error"}

          {status === "idle" &&
            "Ready"}
        </span>
      </div>

      <div className="lod-location-list">
        {selectedCodes.map(
          (code) => (
            <span
              key={code}
              className="lod-location-chip"
            >
              {code}
            </span>
          )
        )}
      </div>

      {status === "error" && (
        <div className="lod-error">
          {error}
        </div>
      )}

      {status === "connected" &&
        rows.length === 0 && (
          <div className="lod-empty">
            No RDF triples were found for
            the selected location code
            {selectedCodes.length === 1
              ? ""
              : "s"}.
          </div>
        )}

      {rows.length > 0 && (
        <div className="lod-table-wrap">
          <table className="lod-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Predicate</th>
                <th>Object</th>
              </tr>
            </thead>

            <tbody>
              {rows.map(
                (row, index) => (
                  <tr key={index}>
                    <td title={row.s}>
                      {row.s}
                    </td>

                    <td title={row.p}>
                      {row.p}
                    </td>

                    <td title={row.o}>
                      {row.o}
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default LODView;
