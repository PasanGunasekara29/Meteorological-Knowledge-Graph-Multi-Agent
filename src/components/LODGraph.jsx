import React from "react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import ForceGraph2D from "react-force-graph-2d";

import { apiUrl } from "../services/api.js";

const CORE =
  "http://meteo_onto.org/meteo_core/";

const RDF =
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#";

const RDFS =
  "http://www.w3.org/2000/01/rdf-schema#";

const OWL =
  "http://www.w3.org/2002/07/owl#";

function getLocalName(value) {
  if (!value) return "";

  const cleaned = value.replace(/[#/]+$/, "");

  const hash = cleaned.lastIndexOf("#");
  const slash = cleaned.lastIndexOf("/");
  const colon = cleaned.lastIndexOf(":");

  const index = Math.max(
    hash,
    slash,
    colon
  );

  return index >= 0
    ? cleaned.slice(index + 1)
    : cleaned;
}

function shortenUri(value) {
  if (!value) return "";

  if (value.startsWith(CORE)) {
    return `core:${value.slice(CORE.length)}`;
  }

  if (value.startsWith(RDF)) {
    return `rdf:${value.slice(RDF.length)}`;
  }

  if (value.startsWith(RDFS)) {
    return `rdfs:${value.slice(RDFS.length)}`;
  }

  if (value.startsWith(OWL)) {
    return `owl:${value.slice(OWL.length)}`;
  }

  return getLocalName(value);
}

function getBinding(binding) {
  if (!binding) return null;

  return {
    value: binding.value || "",
    type: binding.type || "uri",
    datatype: binding.datatype || "",
    lang: binding["xml:lang"] || "",
  };
}

function termId(term) {
  if (!term) return "";

  return [
    term.type,
    term.value,
    term.datatype || "",
    term.lang || "",
  ].join("|");
}

function termLabel(term) {
  if (!term) return "";

  if (term.type === "uri") {
    return shortenUri(term.value);
  }

  if (term.value.length > 45) {
    return `${term.value.slice(0, 45)}...`;
  }

  return term.value;
}

function queryForMode(mode) {
  if (mode === "observations") {
    return `
PREFIX core: <${CORE}>

SELECT DISTINCT ?s ?p ?o
WHERE {
  ?s a core:Observation .
  ?s ?p ?o .
}
LIMIT 300
`;
  }

  if (mode === "knowledge") {
    return `
PREFIX rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#>
PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
PREFIX owl: <http://www.w3.org/2002/07/owl#>
PREFIX k: <http://meteo_onto.org/meteo_knowledge/>

# Show the knowledge model's meaningful resource-to-resource structure.
# Keep datatype values (long text, source URLs, claim strings) out of the force graph
# so that the visualisation stays readable; these can be inspected in a detail panel.
SELECT DISTINCT ?s ?p ?o
WHERE {
  GRAPH <http://meteo_onto.org/graphs/knowledge> {
    ?s ?p ?o .
    FILTER(
      ?p = rdf:type ||
      ?p = rdfs:subClassOf ||
      ?p = k:subtopic ||
      ?p = k:isSubTopicOf ||
      ?p = k:hasAssertion ||
      ?p = k:isAssertionOf ||
      ?p = k:hasEvidence ||
      ?p = k:isEvidenceOf
    )
    FILTER NOT EXISTS { ?s rdf:type owl:Ontology }
    FILTER(?o != owl:Ontology)
    FILTER(isIRI(?o))
  }
}
ORDER BY ?p ?s ?o
LIMIT 1800
`;
  }

  return `
PREFIX rdf:  <${RDF}>
PREFIX rdfs: <${RDFS}>
PREFIX owl:  <${OWL}>

SELECT DISTINCT ?s ?p ?o
WHERE {
  GRAPH <http://meteo_onto.org/graphs/full-ontology> {
    {
      ?property rdfs:domain ?s ;
                rdfs:range ?o .
      BIND(?property AS ?p)
    }
    UNION
    {
      ?s rdfs:subClassOf ?o .
      BIND(rdfs:subClassOf AS ?p)
    }
    UNION
    {
      ?s owl:equivalentClass ?o .
      BIND(owl:equivalentClass AS ?p)
    }

    ?s rdf:type ?sType .
    FILTER(?sType IN (owl:Class, rdfs:Class))
    OPTIONAL {
      ?o rdf:type ?oType .
      FILTER(?oType IN (owl:Class, rdfs:Class))
    }
    FILTER(?o = owl:Thing || BOUND(?oType))
    FILTER(STRSTARTS(STR(?s), "http://meteo_onto.org/"))
    FILTER(STRSTARTS(STR(?o), "http://meteo_onto.org/") || ?o = owl:Thing)
  }
}
LIMIT 2000
`;
}
async function queryFuseki(mode) {
  const query =
    queryForMode(mode);

  const url =
    `${apiUrl("/api/knowledge/sparql")}?query=${encodeURIComponent(
      query
    )}&format=application%2Fsparql-results%2Bjson`;

  const response =
    await fetch(url, {
      headers: {
        Accept:
          "application/sparql-results+json",
      },
    });

  if (!response.ok) {
    throw new Error(
      `Fuseki HTTP ${response.status}`
    );
  }

  return response.json();
}

function getOntologyGroup(value) {
  if (value === `${OWL}Thing`) return "owlThing";
  const match = value.match(/^https?:\/\/meteo_onto\.org\/(meteo_[^/#]+)/i);
  return match ? match[1].replace("meteo_", "") : "resource";
}

function getOntologyColor(group) {
  const colors = {
    core: "#19a7e0",
    knowledge: "#56c8d8",
    risk: "#ff7a59",
    extreame: "#f4c542",
    geo: "#62c98b",
    forecasting: "#b58cff",
    owlThing: "#ffd43b",
  };
  if (colors[group]) return colors[group];

  let hash = 0;
  for (let i = 0; i < group.length; i += 1) {
    hash = (hash * 31 + group.charCodeAt(i)) >>> 0;
  }
  return `hsl(${hash % 360}, 70%, 58%)`;
}
function makeGraph(data) {
  const nodes = new Map();
  const links = new Map();

  const bindings =
    data?.results?.bindings || [];

  for (const row of bindings) {
    const subject =
      getBinding(row.s);

    const predicate =
      getBinding(row.p);

    const object =
      getBinding(row.o);

    if (
      !subject ||
      !predicate ||
      !object
    ) {
      continue;
    }

    const source =
      termId(subject);

    const target =
      termId(object);

    if (!source || !target) {
      continue;
    }

    if (!nodes.has(source)) {
      nodes.set(source, {
        id: source,
        name: termLabel(subject),
        fullValue: subject.value,
        termType: subject.type,
        datatype: subject.datatype,
        lang: subject.lang,
        group: subject.type === "literal" ? "literal" : getOntologyGroup(subject.value),
      });
    }

    if (!nodes.has(target)) {
      nodes.set(target, {
        id: target,
        name: termLabel(object),
        fullValue: object.value,
        termType: object.type,
        datatype: object.datatype,
        lang: object.lang,
        group: object.type === "literal" ? "literal" : getOntologyGroup(object.value),
      });
    }

    const linkId =
      `${source}|${predicate.value}|${target}`;

    if (!links.has(linkId)) {
      links.set(linkId, {
        id: linkId,
        source,
        target,
        label: shortenUri(
          predicate.value
        ),
        predicate:
          predicate.value,
      });
    }
  }

  const graphNodes = Array.from(nodes.values());
  const labelCounts = new Map();

  for (const node of graphNodes) {
    const label = node.name.trim().toLowerCase();
    labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
  }

  for (const node of graphNodes) {
    const label = node.name.trim().toLowerCase();
    if (node.termType !== "uri" || labelCounts.get(label) < 2) {
      continue;
    }

    const splitAt = Math.max(
      node.fullValue.lastIndexOf("#"),
      node.fullValue.lastIndexOf("/")
    );
    const namespace = node.group && node.group !== "resource" && node.group !== "owlThing"
      ? `meteo_${node.group}`
      : node.fullValue.slice(0, splitAt).replace(/^https?:\/\//i, "");

    node.name = `${namespace}: ${node.name}`;
  }

  return {
    nodes: graphNodes,
    links: Array.from(links.values()).filter((link) => nodes.has(link.source) && nodes.has(link.target)),
  };
}

export default function LODGraph({
  selectedLocation,
}) {
  const graphRef =
    useRef(null);

  const containerRef =
    useRef(null);

  const [mode, setMode] =
    useState("observations");

  const [data, setData] =
    useState({
      nodes: [],
      links: [],
    });

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState("");

  const [selectedNode, setSelectedNode] =
    useState(null);

  const [selectedLink, setSelectedLink] =
    useState(null);

  const [search, setSearch] =
    useState("");

  const [size, setSize] =
    useState({
      width: 500,
      height: 400,
    });

  const loadData =
    useCallback(async () => {
      setLoading(true);
      setError("");

      try {
        const result =
          await queryFuseki(mode);

        const graph =
          makeGraph(result);

        setData(graph);

        setSelectedNode(null);
      } catch (err) {
        console.error(
          "LOD/Fuseki error:",
          err
        );

        setError(
          err?.message ||
            "Fuseki request failed."
        );

        setData({
          nodes: [],
          links: [],
        });
      } finally {
        setLoading(false);
      }
    }, [mode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const element =
      containerRef.current;

    if (!element) {
      return undefined;
    }

    const resizeObserver =
      new ResizeObserver(
        (entries) => {
          const rect =
            entries[0]?.contentRect;

          if (!rect) {
            return;
          }

          setSize({
            width: Math.max(
              300,
              Math.floor(rect.width)
            ),
            height: Math.max(
              250,
              Math.floor(rect.height)
            ),
          });
        }
      );

    resizeObserver.observe(element);

    return () => {
      resizeObserver.disconnect();
    };
  }, []);

  const matchingNodes =
    useMemo(() => {
      const value =
        search
          .trim()
          .toLowerCase();

      if (!value) {
        return new Set();
      }

      return new Set(
        data.nodes
          .filter((node) =>
            node.name
              .toLowerCase()
              .includes(value) ||
            node.fullValue
              .toLowerCase()
              .includes(value)
          )
          .map(
            (node) => node.id
          )
      );
    }, [
      search,
      data.nodes,
    ]);

  const fitGraph = () => {
    setTimeout(() => {
      graphRef.current?.zoomToFit(
        700,
        45
      );
    }, 100);
  };

  const resetGraph = () => {
    graphRef.current?.centerAt(
      0,
      0,
      500
    );

    graphRef.current?.zoom(
      1,
      500
    );

    setTimeout(
      fitGraph,
      600
    );
  };


  const ontologyGroups = useMemo(() => {
    return Array.from(new Set(
      data.nodes
        .map((node) => node.group)
        .filter((group) => group && group !== "literal" && group !== "resource")
    )).sort();
  }, [data.nodes]);
  return (
    <div
      className="lod-view"
      ref={containerRef}
    >

      {/* TOOLBAR */}

      <div className="lod-toolbar">

        <div className="lod-toolbar-left">

          <strong>
            LOD / Fuseki
          </strong>

          <span className="lod-endpoint">
            /weather
          </span>

          <button
            type="button"
            className={
              mode === "ontology"
                ? "lod-toolbar-button active"
                : "lod-toolbar-button"
            }
            onClick={() =>
              setMode("ontology")
            }
          >
            Ontology
          </button>

          <button
            type="button"
            className={
              mode === "knowledge"
                ? "lod-toolbar-button active"
                : "lod-toolbar-button"
            }
            onClick={() =>
              setMode("knowledge")
            }
          >
            Knowledge
          </button>
          <button
            type="button"
            className={
              mode === "observations"
                ? "lod-toolbar-button active"
                : "lod-toolbar-button"
            }
            onClick={() =>
              setMode("observations")
            }
          >
            Observations
          </button>

        </div>

        <div className="lod-toolbar-right">

          <input
            className="lod-search"
            placeholder="Search node..."
            value={search}
            onChange={(event) =>
              setSearch(
                event.target.value
              )
            }
          />

          <button
            type="button"
            className="lod-toolbar-button"
            onClick={fitGraph}
          >
            Fit
          </button>

          <button
            type="button"
            className="lod-toolbar-button"
            onClick={resetGraph}
          >
            Reset
          </button>

          <button
            type="button"
            className="lod-toolbar-button"
            onClick={loadData}
          >
            Reload
          </button>

        </div>

      </div>

      {/* STATUS */}

      <div className="lod-status-row">

        <span>
          {mode === "ontology" ? "Ontology Structure" : mode === "knowledge" ? "Knowledge Map · Topics, Assertions & Evidence" : "Observation Graph"}
        </span>

        <span>
          {data.nodes.length} nodes
          {" · "}
          {data.links.length} relationships
        </span>
        {mode === "ontology" && ontologyGroups.map((group) => (
          <span key={group} style={{ display: "inline-flex", alignItems: "center", gap: "7px", fontSize: "16px", fontWeight: 600, color: "#e8f4ff" }}>
            <i aria-hidden="true" style={{ width: "10px", height: "10px", borderRadius: "50%", backgroundColor: getOntologyColor(group), display: "inline-block" }} />
            {group === "owlThing" ? "owl:Thing" : `meteo_${group}`}
          </span>
        ))}

        {mode === "ontology" && selectedLink && (
          <span>Property: {selectedLink.label}</span>
        )}

        {selectedLocation && (
          <span>
            Location:{" "}
            {selectedLocation.location_name}
          </span>
        )}

      </div>

      {/* GRAPH */}

      <div className="lod-canvas-area">

        {loading && (
          <div className="lod-message">
            Loading RDF graph from Fuseki...
          </div>
        )}

        {!loading && error && (
          <div className="lod-message lod-error">

            <strong>
              Fuseki connection error
            </strong>

            <span>
              {error}
            </span>

            <button
              type="button"
              onClick={loadData}
            >
              Retry
            </button>

          </div>
        )}

        {!loading &&
          !error &&
          data.nodes.length === 0 && (
            <div className="lod-message">
              Fuseki returned no graph data.
            </div>
          )}

        {!loading &&
          !error &&
          data.nodes.length > 0 && (
            <ForceGraph2D
              ref={graphRef}

              width={size.width}
              height={size.height}

              graphData={data}

              backgroundColor="#061521"

              nodeId="id"

              nodeLabel={(node) =>
                `${node.name}\n${node.fullValue}`
              }

              nodeRelSize={7}

              nodeVal={(node) => {
                if (
                  matchingNodes.has(
                    node.id
                  )
                ) {
                  return 16;
                }

                if (
                  selectedNode?.id ===
                  node.id
                ) {
                  return 14;
                }

                return node.group ===
                  "core"
                  ? 9
                  : 6;
              }}

              nodeColor={(node) => {
                if (
                  matchingNodes.has(
                    node.id
                  )
                ) {
                  return "#ffd43b";
                }

                if (
                  selectedNode?.id ===
                  node.id
                ) {
                  return "#ffffff";
                }

                if (
                  node.group ===
                  "literal"
                ) {
                  return "#7c9daf";
                }

                if (
                  node.group ===
                  "core"
                ) {
                  return "#19a7e0";
                }

                if (node.group === "knowledge") {
                  return "#56c8d8";
                }

                return getOntologyColor(node.group);
              }}

              linkColor={(link) =>
                link.predicate === `${OWL}equivalentClass`
                  ? "#c084fc"
                  : link.predicate === `${RDFS}subClassOf`
                    ? "#62c98b"
                    : "#4e829c"
              }

              linkWidth={(link) =>
                link.predicate === `${OWL}equivalentClass` ||
                link.predicate === `${RDFS}subClassOf`
                  ? 2.6
                  : 1.4
              }

              linkDirectionalArrowLength={(link) =>
                link.predicate === `${OWL}equivalentClass`
                  ? 0
                  : 7
              }

              linkDirectionalArrowRelPos={1}

              linkLabel={(link) =>
                link.label
              }

              onLinkClick={(link) => {
                setSelectedLink(link);
              }}

              linkCurvature={0.12}

              d3VelocityDecay={0.28}

              cooldownTicks={120}

              warmupTicks={20}

              onEngineStop={fitGraph}

              onNodeClick={(node) => {
                setSelectedNode(node);
                setSelectedLink(null);
              }}

              onBackgroundClick={() => {
                setSelectedNode(null);
                setSelectedLink(null);
              }}

              onNodeDragEnd={(node) => {
                node.fx = node.x;
                node.fy = node.y;
              }}

              nodeCanvasObjectMode={() => "replace"}
              nodeCanvasObject={(
                node,
                ctx,
                globalScale
              ) => {
                if (
                  !Number.isFinite(
                    node.x
                  ) ||
                  !Number.isFinite(
                    node.y
                  )
                ) {
                  return;
                }

                const highlighted =
                  matchingNodes.has(
                    node.id
                  );

                const selected =
                  selectedNode?.id ===
                  node.id;

                let radius = 6;

                if (
                  node.group ===
                  "core"
                ) {
                  radius = 8;
                }

                if (highlighted) {
                  radius = 11;
                }

                if (selected) {
                  radius = 10;
                }

                if (node.group === "owlThing") radius = 14;

                ctx.shadowColor = "transparent";
                ctx.shadowBlur = 0;
                ctx.shadowOffsetX = 0;
                ctx.shadowOffsetY = 0;
                ctx.beginPath();

                if (node.group === "owlThing") {
                  for (let i = 0; i < 10; i += 1) {
                    const angle = -Math.PI / 2 + i * Math.PI / 5;
                    const pointRadius = i % 2 === 0 ? radius : radius * 0.46;
                    const x = node.x + Math.cos(angle) * pointRadius;
                    const y = node.y + Math.sin(angle) * pointRadius;
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                  }
                  ctx.closePath();
                } else if (node.group === "core") {
                  ctx.arc(node.x, node.y, radius, 0, Math.PI * 2);
                } else {
                  const knownSides = { risk: 4, extreame: 3, geo: 4, forecasting: 6 };
                  let shapeHash = 0;
                  for (let i = 0; i < node.group.length; i += 1) {
                    shapeHash = (shapeHash * 31 + node.group.charCodeAt(i)) >>> 0;
                  }
                  const sides = knownSides[node.group] || 5 + (shapeHash % 3);
                  const rotation = node.group === "geo" ? Math.PI / 4 : -Math.PI / 2;
                  for (let i = 0; i < sides; i += 1) {
                    const angle = rotation + (Math.PI * 2 * i) / sides;
                    const x = node.x + Math.cos(angle) * radius;
                    const y = node.y + Math.sin(angle) * radius;
                    if (i === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                  }
                  ctx.closePath();
                }

                if (highlighted) {
                  ctx.fillStyle =
                    "#ffd43b";
                } else if (selected) {
                  ctx.fillStyle =
                    "#ffffff";
                } else if (
                  node.group ===
                  "literal"
                ) {
                  ctx.fillStyle =
                    "#7c9daf";
                } else if (
                  node.group ===
                  "core"
                ) {
                  ctx.fillStyle =
                    "#19a7e0";
                } else if (node.group === "knowledge") {
                  ctx.fillStyle =
                    "#56c8d8";
                } else {
                  ctx.fillStyle =
                    getOntologyColor(node.group);
                }

                ctx.fill();

                ctx.strokeStyle =
                  "#c7ecff";

                ctx.lineWidth =
                  1 / globalScale;

                ctx.stroke();

                const fontSize =
                  Math.max(
                    8,
                    12 / globalScale
                  );

                ctx.font =
                  `${fontSize}px Arial`;

                ctx.textAlign =
                  "center";

                ctx.textBaseline =
                  "top";

                ctx.fillStyle =
                  "#d8effc";

                ctx.fillText(
                  node.name,
                  node.x,
                  node.y +
                    radius +
                    3
                );
              }}
            />
          )}

        <div className="lod-zoom-help">
          Drag nodes · Drag background to pan · Wheel to zoom
        </div>

      </div>

      {/* NODE DETAILS */}

      {selectedNode && (
        <aside className="lod-details">

          <div className="lod-details-header">

            <strong>
              Node Details
            </strong>

            <button
              type="button"
              onClick={() =>
                setSelectedNode(null)
              }
            >
              ×
            </button>

          </div>

          <div className="lod-detail-row">

            <span>
              Label
            </span>

            <strong>
              {selectedNode.name}
            </strong>

          </div>

          <div className="lod-detail-row">

            <span>
              Type
            </span>

            <strong>
              {selectedNode.termType}
            </strong>

          </div>

          <div className="lod-detail-row">

            <span>
              URI / Value
            </span>

            <code>
              {selectedNode.fullValue}
            </code>

          </div>

          {selectedNode.datatype && (
            <div className="lod-detail-row">

              <span>
                Datatype
              </span>

              <code>
                {selectedNode.datatype}
              </code>

            </div>
          )}

          {selectedNode.lang && (
            <div className="lod-detail-row">

              <span>
                Language
              </span>

              <strong>
                {selectedNode.lang}
              </strong>

            </div>
          )}

        </aside>
      )}

    </div>
  );
}