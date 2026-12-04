import React from "react";
import { apiUrl } from "../services/api.js";
import {

  useEffect,

  useRef,

  useState,

} from "react";



import L from "leaflet";



import "leaflet-draw";





import {

  findNearestPoint,

  analyzeArea,

} from "../services/spatialApi.js";



// Himawari validtime strings look like "20260928013000"
// (YYYYMMDDHHMMSS, UTC). Shared by the fetch effect and the
// timeline UI so both agree on what a given frame's time is.
function parseHimawariTimestamp(value) {
  const text = String(value ?? "");

  if (text.length < 14) {
    return NaN;
  }

  return Date.UTC(
    Number(text.slice(0, 4)),
    Number(text.slice(4, 6)) - 1,
    Number(text.slice(6, 8)),
    Number(text.slice(8, 10)),
    Number(text.slice(10, 12)),
    Number(text.slice(12, 14))
  );
}

function formatHimawariTimestamp(value) {
  const ms = parseHimawariTimestamp(value);

  if (!Number.isFinite(ms)) {
    return "unknown time";
  }

  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const MAP_BOUNDS = L.latLngBounds(

  [5.0, 78.0],

  [22.0, 98.0]

);



const MAP_CENTER = [13.0, 88.0];



const DEFAULT_SPATIAL_START =

  "2026-08-06T17:00:00+05:30";



const DEFAULT_SPATIAL_END =

  "2026-08-06T18:15:00+05:30";



function MapPanel({

  onSpatialSelectionChange,

  spatialStart = DEFAULT_SPATIAL_START,

  spatialEnd = DEFAULT_SPATIAL_END,

}) {

  const mapElementRef = useRef(null);

  const mapRef = useRef(null);



  const layersRef = useRef({});

  const spatialLayerRef = useRef(null);

  const countryBoundaryLayerRef = useRef(null);



  const spatialModeRef = useRef(null);



  const aoiPointsRef = useRef([]);

  const aoiMarkersRef = useRef([]);

  const aoiPreviewLineRef = useRef(null);

  const aoiPreviewPolygonRef = useRef(null);



  const [baseLayer, setBaseLayer] =

    useState("osm");



  const [sentinelInfo, setSentinelInfo] =

    useState(null);



  const [sentinelLoading, setSentinelLoading] =

    useState(false);



  const [sentinelError, setSentinelError] =

    useState("");

  const [himawariFrames, setHimawariFrames] = useState([]);

  const [himawariTime, setHimawariTime] = useState(null);

  const [himawariLoading, setHimawariLoading] = useState(false);

  const [himawariError, setHimawariError] = useState("");

  // Index of the frame currently shown on the map, plus a
  // play/pause flag - both driven by the slider UI and read by
  // the animation loop below.
  const [himawariIndex, setHimawariIndex] = useState(0);

  const [himawariPlaying, setHimawariPlaying] = useState(true);

  const himawariFramesRef = useRef([]);

  useEffect(() => {
    himawariFramesRef.current = himawariFrames;
  }, [himawariFrames]);

  const himawariIndexRef = useRef(0);

  useEffect(() => {
    himawariIndexRef.current = himawariIndex;
  }, [himawariIndex]);

  const himawariPlayingRef = useRef(true);

  useEffect(() => {
    himawariPlayingRef.current = himawariPlaying;
  }, [himawariPlaying]);

  // Set by the slider when the user scrubs; the animation loop
  // picks it up on its next check and jumps straight there
  // instead of advancing normally.
  const himawariSeekRef = useRef(null);



  const [spatialMode, setSpatialMode] =

    useState(null);



  const [spatialLoading, setSpatialLoading] =

    useState(false);



  const [spatialError, setSpatialError] =

    useState("");



  const [spatialResult, setSpatialResult] =

    useState(null);



  const [toolsPanel, setToolsPanel] =

    useState({

      left: 12,

      top: 12,

    });



  const [layersPanel, setLayersPanel] =

    useState({

      left: 18,

      top: 155,

    });



  const dragRef = useRef(null);



  /*

   * =========================================================

   * MAP INITIALIZATION

   * =========================================================

   */



  useEffect(() => {

    if (

      !mapElementRef.current ||

      mapRef.current

    ) {

      return;

    }



    const map = L.map(

      mapElementRef.current,

      {

        center: MAP_CENTER,

        zoom: 6,

        minZoom: 5,

        maxZoom: 18,



        zoomControl: true,

        scrollWheelZoom: true,

        dragging: true,

        touchZoom: true,

        doubleClickZoom: true,

        boxZoom: true,

        keyboard: true,



        worldCopyJump: false,

        inertia: false,

        bounceAtZoomLimits: false,



        maxBounds: MAP_BOUNDS,

        maxBoundsViscosity: 1.0,

      }

    );



    const osm = L.tileLayer(

      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",

      {

        maxZoom: 19,

        attribution:

          "© OpenStreetMap contributors",

      }

    );



    const osmStandard = L.tileLayer(

      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",

      {

        maxZoom: 19,

        attribution:

          "© OpenStreetMap contributors",

      }

    );



    const esriSatellite = L.tileLayer(

      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",

      {

        maxZoom: 18,

        attribution: "© Esri",

      }

    );

    const googleSatellite = L.tileLayer(
      "https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}",
      {
        maxZoom: 20,
        maxNativeZoom: 20,
        attribution: "© Google",
      }
    );

    const googleRoadmap = L.tileLayer(
      "https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
      {
        maxZoom: 20,
        maxNativeZoom: 20,
        attribution: "© Google",
      }
    );

    const googleHybrid = L.tileLayer(
      "https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
      {
        maxZoom: 20,
        maxNativeZoom: 20,
        attribution: "© Google",
      }
    );

    const googleTerrain = L.tileLayer(
      "https://mt1.google.com/vt/lyrs=p&x={x}&y={y}&z={z}",
      {
        maxZoom: 20,
        maxNativeZoom: 20,
        attribution: "© Google",
      }
    );




    layersRef.current = {
      osm,
      osmStandard,
      esriSatellite,
      googleSatellite,
      googleRoadmap,
      googleHybrid,
      googleTerrain,
    };



    osm.addTo(map);



    spatialLayerRef.current =

      L.featureGroup().addTo(map);



    map.fitBounds(MAP_BOUNDS);



    mapRef.current = map;



    /*

     * MAP CLICK

     */



    map.on("click", async (event) => {

      const mode =

        spatialModeRef.current;



      if (mode === "pin") {

        await handlePinClick(

          event.latlng.lat,

          event.latlng.lng

        );



        return;

      }



      if (mode === "aoi") {

        handleAOIClick(

          event.latlng

        );

      }

    });



    /*

     * RESIZE

     */



    const refreshMapSize = () => {

      requestAnimationFrame(() => {

        if (!mapRef.current) {

          return;

        }



        mapRef.current.invalidateSize({

          pan: false,

          animate: false,

          debounceMoveend: true,

        });

      });

    };



    const resizeObserver =

      new ResizeObserver(

        refreshMapSize

      );



    resizeObserver.observe(

      mapElementRef.current

    );



    window.addEventListener(

      "resize",

      refreshMapSize

    );



    requestAnimationFrame(

      refreshMapSize

    );



    const timers = [

      setTimeout(refreshMapSize, 100),

      setTimeout(refreshMapSize, 300),

      setTimeout(refreshMapSize, 600),

    ];



    return () => {

      timers.forEach(clearTimeout);



      resizeObserver.disconnect();



      window.removeEventListener(

        "resize",

        refreshMapSize

      );



      map.off();

      map.remove();



      mapRef.current = null;

      spatialLayerRef.current = null;

      layersRef.current = {};

    };

  }, []);



  /*
   * =========================================================
   * HIMAWARI-9 INFRARED
   * =========================================================
   */

  useEffect(() => {
    if (baseLayer !== "himawari") {
      return;
    }

    let cancelled = false;

    async function loadHimawariFrames() {
      setHimawariLoading(true);
      setHimawariError("");

      try {
        const response = await fetch(
          "https://www.jma.go.jp/bosai/himawari/data/satimg/targetTimes_fd.json",
          { cache: "no-store" }
        );

        if (!response.ok) {
          throw new Error(
            `Himawari service returned HTTP ${response.status}`
          );
        }

        const data = await response.json();

        const rawEntries = Array.isArray(data)
          ? data.filter(
              (item) =>
                item?.basetime &&
                item?.validtime
            )
          : [];

        // JMA occasionally reprocesses a validtime under a newer
        // basetime, which can produce duplicate entries for the
        // same observation. Keep one per validtime (the last one
        // in the feed, which is the most recently processed) so
        // we don't show the same moment twice or leave a gap.
        const byValidtime = new Map();

        for (const item of rawEntries) {
          byValidtime.set(item.validtime, item);
        }

        const entries = [...byValidtime.values()].sort(
          (a, b) =>
            parseHimawariTimestamp(a.validtime) -
            parseHimawariTimestamp(b.validtime)
        );

        const latest = entries.at(-1);

        if (!latest) {
          throw new Error(
            "No Himawari observation times were returned."
          );
        }

        const latestMs = parseHimawariTimestamp(
          latest.validtime
        );

        // Himawari full-disk scans are published every 10
        // minutes. Use every real observation in the last 6
        // hours, oldest to newest, instead of snapping onto an
        // arbitrary grid - that snapping was silently dropping
        // roughly a third of the true frames whenever a target
        // didn't line up with an actual scan time.
        const recentEntries = entries.filter((item) => {
          const timeMs = parseHimawariTimestamp(
            item.validtime
          );

          return (
            Number.isFinite(timeMs) &&
            timeMs <= latestMs &&
            latestMs - timeMs <= 6 * 60 * 60 * 1000
          );
        });

        const frames = recentEntries.map((item) => ({
          time: item.validtime,
          url: `https://www.jma.go.jp/bosai/himawari/data/satimg/${item.basetime}/fd/${item.validtime}/B13/TBB/{z}/{x}/{y}.jpg`,
        }));

        if (!frames.length) {
          throw new Error(
            "No Himawari frames found for the last 6 hours."
          );
        }

        if (!cancelled) {
          setHimawariFrames(frames);
          setHimawariTime(latest.validtime);
          setHimawariError("");
        }
      } catch (error) {
        if (!cancelled) {
          setHimawariFrames([]);
          setHimawariTime(null);
          setHimawariError(
            error instanceof Error
              ? error.message
              : "Unable to load Himawari imagery."
          );
        }
      } finally {
        if (!cancelled) {
          setHimawariLoading(false);
        }
      }
    }

    loadHimawariFrames();

    const timer = setInterval(
      loadHimawariFrames,
      10 * 60 * 1000
    );

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [baseLayer]);
  /*

   * =========================================================

   * SENTINEL

   * =========================================================

   */



  useEffect(() => {

    if (baseLayer !== "sentinel") {

      return;

    }



    if (sentinelInfo) {

      return;

    }



    let cancelled = false;



    async function loadSentinel() {

      setSentinelLoading(true);

      setSentinelError("");



      try {

        const response = await fetch(

          apiUrl("/sentinel2/monthly")

        );



        if (!response.ok) {

          throw new Error(

            `Sentinel service returned HTTP ${response.status}`

          );

        }



        const data =

          await response.json();



        if (!data.tile_url) {

          throw new Error(

            "No Sentinel tile URL returned."

          );

        }



        if (!cancelled) {

          setSentinelInfo(data);

        }

      } catch (error) {

        if (!cancelled) {

          setSentinelError(

            error instanceof Error

              ? error.message

              : "Unable to load Sentinel-2."

          );

        }

      } finally {

        if (!cancelled) {

          setSentinelLoading(false);

        }

      }

    }



    loadSentinel();



    return () => {

      cancelled = true;

    };

  }, [

    baseLayer,

    sentinelInfo,

  ]);



  /*

   * =========================================================

   * BASE MAP

   * =========================================================

   */



  useEffect(() => {

    const map = mapRef.current;



    if (!map) {

      return;

    }



    Object.values(

      layersRef.current

    ).forEach((layer) => {

      if (

        layer &&

        map.hasLayer(layer)

      ) {

        map.removeLayer(layer);

      }

    });



    if (

      layersRef.current[baseLayer]

    ) {

      layersRef.current[

        baseLayer

      ].addTo(map);

    }



    if (

      baseLayer === "sentinel" &&

      sentinelInfo?.tile_url

    ) {

      const sentinel =

        L.tileLayer(

          sentinelInfo.tile_url,

          {

            maxZoom: 18,

            opacity: 1,

            attribution:

              "© Google Earth Engine / Copernicus Sentinel-2",

          }

        );



      layersRef.current.sentinel =

        sentinel;



      sentinel.addTo(map);

    }



    requestAnimationFrame(() => {

      map.invalidateSize({

        pan: false,

        animate: false,

        debounceMoveend: true,

      });

    });

  }, [

    baseLayer,

    sentinelInfo,

  ]);



  useEffect(() => {
    if (baseLayer !== "himawari") {
      return;
    }

    const map = mapRef.current;

    if (!map) {
      return;
    }

    let cancelled = false;
    let timerId = null;
    let rafId = null;

    let visibleLayer = null;
    let hiddenLayer = null;
    // We track the frame we're showing by its JMA validtime
    // rather than a raw array index. The frame list refetches
    // every 10 minutes and shifts (oldest frame drops, newest
    // appended), so a plain index would silently start pointing
    // at a different moment in time after every refetch - this
    // way we always know exactly where we are and can re-locate
    // it if the list changes under us.
    let currentTime = null;
    let direction = 1;
    let retryCount = 0;
    let started = false;

    // Frame swaps are paused while the map is actively zooming
    // and for a short settle window right after - otherwise the
    // zoom-triggered tile reload on both layers and our own
    // frame-triggered reload can land at the same time and step
    // on each other.
    let isZooming = false;
    let zoomSettleTimer = null;

    // Incremented on every zoomstart so tick() can tell whether
    // a zoom happened while it was waiting on a frame to load.
    let zoomStamp = 0;

    const handleZoomStart = () => {
      isZooming = true;
      zoomStamp += 1;

      if (zoomSettleTimer) {
        clearTimeout(zoomSettleTimer);
        zoomSettleTimer = null;
      }
    };

    const handleZoomEnd = () => {
      if (zoomSettleTimer) {
        clearTimeout(zoomSettleTimer);
      }

      zoomSettleTimer = setTimeout(() => {
        isZooming = false;
      }, 250);
    };

    map.on("zoomstart", handleZoomStart);
    map.on("zoomend", handleZoomEnd);

    const mapEl = mapElementRef.current;
    const previousBackground =
      mapEl?.style.background || "";

    if (mapEl) {
      mapEl.style.background = "#05070c";
    }

    const tileOptions = {
      // Match the map's own maxZoom (18) rather than capping the
      // layer at 10. GridLayer stops rendering entirely once the
      // map is zoomed past a layer's own maxZoom, so at 10 the
      // whole Himawari overlay used to vanish - revealing the
      // dark background underneath - the instant someone zoomed
      // in past that level. maxNativeZoom stays at 6 so we still
      // only ever fetch JMA's actual resolution and just let
      // Leaflet upscale it for closer zooms.
      maxZoom: 18,
      maxNativeZoom: 6,
      keepBuffer: 4,
      updateWhenZooming: false,
      updateWhenIdle: false,
    };

    // Permanent backdrop: always uses the coarse zoom-5 tiles
    // (min == max native zoom), so zooming never triggers a tile
    // reload on it. It sits under both frame layers (zIndex 0) and
    // means the dark map background can never show through while
    // the sharper layers above are reloading.
    let backdropLayer = null;
    let pendingBackdrop = null;

    const refreshBackdrop = (url) => {
      if (cancelled) {
        return;
      }

      if (pendingBackdrop && map.hasLayer(pendingBackdrop)) {
        map.removeLayer(pendingBackdrop);
      }

      const next = L.tileLayer(url, {
        ...tileOptions,
        minNativeZoom: 5,
        maxNativeZoom: 5,
        zIndex: 0,
        opacity: 1,
      });

      pendingBackdrop = next;

      let done = false;

      const finish = () => {
        if (done) {
          return;
        }

        done = true;
        clearTimeout(backdropTimeout);
        next.off("load", finish);

        if (cancelled || pendingBackdrop !== next) {
          if (map.hasLayer(next)) {
            map.removeLayer(next);
          }
          return;
        }

        const old = backdropLayer;
        backdropLayer = next;
        pendingBackdrop = null;

        // Only drop the old backdrop once the new one has
        // loaded, so there is never an empty moment.
        if (old && map.hasLayer(old)) {
          map.removeLayer(old);
        }
      };

      const backdropTimeout = setTimeout(finish, 5000);

      next.once("load", finish);
      next.addTo(map);
    };

    const waitWhileZooming = async () => {
      while (isZooming && !cancelled) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    };

    const waitForFrame = (layer, timeoutMs = 5000) =>
      new Promise((resolve) => {
        let finished = false;

        const finish = (loaded) => {
          if (finished) {
            return;
          }

          finished = true;
          clearTimeout(timeout);
          layer.off("load", onLoad);
          resolve(loaded);
        };

        const onLoad = () => {
          finish(true);
        };

        const timeout = setTimeout(() => {
          finish(false);
        }, timeoutMs);

        layer.once("load", onLoad);
      });

    const fadeToNext = (nextLayer) =>
      new Promise((resolve) => {
        // Put the incoming frame on top of the stack first. The
        // layer underneath is left at full opacity for the whole
        // transition - we only ever ramp the TOP layer 0 -> 1.
        //
        // The old version ramped both layers at once (new: 0->1,
        // old: 1->0). With two independently-animating, stacked,
        // semi-transparent layers, the map's dark background
        // shows through at the midpoint of every transition
        // (classic double-alpha compositing dip) - that's the
        // blink/flicker. Animating a single fully-opaque top
        // layer over a static, fully-opaque bottom layer is a
        // true linear crossfade with no dip.
        nextLayer.bringToFront();

        const startTime = performance.now();
        const duration = 450;

        const step = (now) => {
          if (cancelled) {
            resolve();
            return;
          }

          const progress = Math.min(
            1,
            (now - startTime) / duration
          );

          nextLayer.setOpacity(progress);

          if (progress < 1) {
            rafId =
              requestAnimationFrame(step);
          } else {
            nextLayer.setOpacity(1);
            resolve();
          }
        };

        rafId =
          requestAnimationFrame(step);
      });

    const loadBoundaries = async () => {
      try {
        const response = await fetch(
          "https://raw.githubusercontent.com/datasets/geo-countries/master/data/countries.geojson",
          {
            cache: "force-cache",
          }
        );

        if (!response.ok || cancelled) {
          return;
        }

        const data = await response.json();

        if (cancelled) {
          return;
        }

        countryBoundaryLayerRef.current =
          L.geoJSON(data, {
            style: {
              color: "#39ff88",
              weight: 1.8,
              opacity: 1,
              fillOpacity: 0,
            },
            interactive: false,
          }).addTo(map);

        countryBoundaryLayerRef.current.bringToFront();
      } catch (error) {
        console.error(
          "Himawari country boundaries failed:",
          error
        );
      }
    };

    const scheduleNext = (delay) => {
      if (!cancelled) {
        timerId = setTimeout(
          tick,
          delay
        );
      }
    };

    const tick = async () => {
      if (cancelled) {
        return;
      }

      if (isZooming) {
        scheduleNext(200);
        return;
      }

      const frames =
        himawariFramesRef.current;

      if (frames.length === 0) {
        scheduleNext(500);
        return;
      }

      if (!started) {
        // Honor a seek that was requested before the first
        // frame even loaded; otherwise start at the oldest
        // frame in the 6-hour window.
        let bootPos = himawariSeekRef.current;

        if (bootPos === null || bootPos === undefined) {
          bootPos = 0;
        }

        bootPos = Math.max(
          0,
          Math.min(frames.length - 1, bootPos)
        );
        himawariSeekRef.current = null;

        const bootFrame = frames[bootPos];

        visibleLayer = L.tileLayer(
          bootFrame.url,
          {
            ...tileOptions,
            opacity: 1,
          }
        );

        hiddenLayer = L.tileLayer(
          bootFrame.url,
          {
            ...tileOptions,
            opacity: 0,
          }
        );

        visibleLayer.addTo(map);
        hiddenLayer.addTo(map);
        refreshBackdrop(bootFrame.url);

        started = true;
        currentTime = bootFrame.time;
        setHimawariIndex(bootPos);

        await waitForFrame(
          visibleLayer
        );

        if (countryBoundaryLayerRef.current) {
          countryBoundaryLayerRef.current.bringToFront();
        } else {
          loadBoundaries();
        }

        scheduleNext(1200);
        return;
      }

      if (frames.length < 2) {
        scheduleNext(2000);
        return;
      }

      // Find where the frame we're currently showing now sits
      // in the (possibly just-refetched) list. If it fell out
      // of the 6-hour window, land on whichever frame is
      // closest in time instead of snapping to an arbitrary
      // index - that's what used to cause a jump every time the
      // list refreshed.
      let curPos = frames.findIndex(
        (frame) => frame.time === currentTime
      );

      if (curPos === -1) {
        const curMs = parseHimawariTimestamp(currentTime);
        let bestDistance = Infinity;

        frames.forEach((frame, index) => {
          const distance = Math.abs(
            parseHimawariTimestamp(frame.time) - curMs
          );

          if (distance < bestDistance) {
            bestDistance = distance;
            curPos = index;
          }
        });

        if (curPos === -1) {
          curPos = 0;
        }
      }

      let targetPos;
      const seekTo = himawariSeekRef.current;

      if (seekTo !== null && seekTo !== undefined) {
        targetPos = Math.max(
          0,
          Math.min(frames.length - 1, seekTo)
        );
        himawariSeekRef.current = null;
      } else if (!himawariPlayingRef.current) {
        // Paused, nothing to seek to - just keep checking back
        // for a play/seek without advancing the animation.
        scheduleNext(200);
        return;
      } else {
        // Bounce between the oldest and newest frame instead of
        // wrapping straight from "now" back to six hours ago -
        // that wrap was a full scene change every loop, which is
        // the other big source of the blinking.
        if (direction === 1 && curPos >= frames.length - 1) {
          direction = -1;
        } else if (direction === -1 && curPos <= 0) {
          direction = 1;
        }

        targetPos = Math.max(
          0,
          Math.min(frames.length - 1, curPos + direction)
        );
      }

      if (targetPos === curPos) {
        scheduleNext(1000);
        return;
      }

      const targetFrame = frames[targetPos];

      hiddenLayer.setOpacity(0);
      hiddenLayer.setUrl(
        targetFrame.url
      );

      const stampAtStart = zoomStamp;

      const loaded =
        await waitForFrame(
          hiddenLayer
        );

      if (cancelled) {
        return;
      }

      if (!loaded) {
        retryCount += 1;

        if (retryCount < 3) {
          scheduleNext(400);
          return;
        }

        // This particular frame's tiles genuinely aren't
        // available - move past it rather than stalling the
        // whole loop on one missing image.
        retryCount = 0;
        console.warn(
          "Himawari frame failed to load, skipping:",
          targetFrame.time
        );
        currentTime = targetFrame.time;
        setHimawariIndex(targetPos);
        scheduleNext(50);
        return;
      }

      retryCount = 0;

      // If the user zoomed while this frame was loading, wait
      // for the zoom to settle and for the hidden layer to pick
      // up its new-zoom tiles before revealing it.
      if (zoomStamp !== stampAtStart || isZooming) {
        await waitWhileZooming();

        if (cancelled) {
          return;
        }

        await waitForFrame(hiddenLayer, 1500);

        if (cancelled) {
          return;
        }
      }

      await fadeToNext(
        hiddenLayer
      );

      if (cancelled) {
        return;
      }

      // hiddenLayer is now fully opaque and on top, completely
      // covering the old frame - safe to snap the old one to 0
      // here with no visible change. It becomes the silent
      // buffer for the next frame.
      visibleLayer.setOpacity(0);

      const swap = visibleLayer;
      visibleLayer = hiddenLayer;
      hiddenLayer = swap;

      currentTime = targetFrame.time;
      setHimawariIndex(targetPos);
      refreshBackdrop(targetFrame.url);

      if (countryBoundaryLayerRef.current) {
        countryBoundaryLayerRef.current.bringToFront();
      }

      scheduleNext(1000);
    };

    loadBoundaries();
    tick();

    return () => {
      cancelled = true;

      map.off("zoomstart", handleZoomStart);
      map.off("zoomend", handleZoomEnd);

      if (zoomSettleTimer) {
        clearTimeout(zoomSettleTimer);
      }

      if (timerId) {
        clearTimeout(timerId);
      }

      if (rafId) {
        cancelAnimationFrame(rafId);
      }

      [visibleLayer, hiddenLayer, backdropLayer, pendingBackdrop].forEach(
        (layer) => {
          if (
            layer &&
            map.hasLayer(layer)
          ) {
            map.removeLayer(layer);
          }
        }
      );

      if (
        countryBoundaryLayerRef.current &&
        map.hasLayer(
          countryBoundaryLayerRef.current
        )
      ) {
        map.removeLayer(
          countryBoundaryLayerRef.current
        );
      }

      countryBoundaryLayerRef.current = null;

      himawariSeekRef.current = null;

      if (mapEl) {
        mapEl.style.background =
          previousBackground;
      }
    };
  }, [baseLayer]);


  /*

   * =========================================================

   * SPATIAL TOOL SELECTOR

   * =========================================================

   */



  const setSpatialTool = (mode) => {

    const map = mapRef.current;



    if (!map) {

      return;

    }



    clearSpatialDrawing();



    spatialModeRef.current = mode;



    setSpatialMode(mode);

    setSpatialError("");



    map.getContainer().style.cursor =

      "crosshair";



    if (mode === "aoi") {

      aoiPointsRef.current = [];

    }

  };



  /*

   * =========================================================

   * PIN

   * =========================================================

   */




  const handlePinClick =
    async (
      latitude,
      longitude
    ) => {
      const map = mapRef.current;

      if (!map) {
        return;
      }

      const clickedLatitude =
        Number(latitude);

      const clickedLongitude =
        Number(longitude);

      if (
        !Number.isFinite(
          clickedLatitude
        ) ||
        !Number.isFinite(
          clickedLongitude
        )
      ) {
        setSpatialError(
          "Invalid map coordinates."
        );

        return;
      }

      setSpatialLoading(true);
      setSpatialError("");

      clearSpatialDrawing();

      /*
       * These are declared here (not with const inside the
       * try block below) so that buildClickedPopup, which is
       * defined in this same outer scope, can actually see
       * their values once they are assigned.
       */
      let point = null;
      let result = null;
      let googleMapsUrl = "";

      /*
       * Build the popup from one consistent template.
       * The visual marker remains at the exact click.
       */
      const buildClickedPopup = ({
        placeName,
        address,
      }) => {
        const safePlace =
          String(
            placeName ||
              "Selected point"
          );

        const safeAddress =
          String(
            address ||
              "Address unavailable"
          );

        return `
          <div class="clicked-location-popup">

            <div class="clicked-popup-header">

              <div class="clicked-popup-title">
                <span class="clicked-popup-icon">
                  &#128205;
                </span>

                <span>
                  Clicked Location
                </span>
              </div>

            </div>

            <div class="clicked-popup-body">

              <div class="clicked-popup-section">

                <div class="clicked-popup-label">
                  COORDINATES
                </div>

                <div class="clicked-popup-coordinates">

                  <div class="coordinate-box">

                    <span class="coordinate-label">
                      LATITUDE
                    </span>

                    <span class="coordinate-value">
                      ${clickedLatitude.toFixed(6)}°
                    </span>

                  </div>

                  <div class="coordinate-box">

                    <span class="coordinate-label">
                      LONGITUDE
                    </span>

                    <span class="coordinate-value">
                      ${clickedLongitude.toFixed(6)}°
                    </span>

                  </div>

                </div>

              </div>


              <div class="clicked-popup-section">

                <div class="clicked-popup-label">
                  LOCATION
                </div>

                <div class="clicked-popup-main-value">
                  ${safePlace}
                </div>

              </div>


              <div class="clicked-popup-section">

                <div class="clicked-popup-label">
                  ADDRESS
                </div>

                <div class="clicked-popup-address">
                  ${safeAddress}
                </div>

              </div>


              <div class="clicked-popup-divider"></div>


              <div class="clicked-popup-section">

                <div class="clicked-popup-label">
                  NEAREST WEATHER STATION
                </div>

                <div class="clicked-popup-station">
                  ${point.location_name || "Unknown"}
                </div>

              </div>


              <div class="clicked-popup-distance-row">

                <div>

                  <div class="clicked-popup-label">
                    DISTANCE
                  </div>

                </div>

                <div class="clicked-popup-distance">
                  ${Number(
                    result.distance_km ?? 0
                  ).toFixed(3)} km
                </div>

              </div>


              <a
                class="clicked-popup-google-button"
                href="${googleMapsUrl}"
                target="_blank"
                rel="noopener noreferrer"
              >

                <span>
                  Open exact point in Google Maps
                </span>

                <span class="clicked-popup-arrow">
                  ↗
                </span>

              </a>

            </div>

          </div>
        `;
      };

      try {

        /*
         * PostgreSQL nearest-point lookup.
         *
         * This is ONLY used to determine the
         * weather station/location.
         */
        result =
          await findNearestPoint(
            clickedLatitude,
            clickedLongitude
          );

        if (
          !result?.found ||
          !result?.point
        ) {
          throw new Error(
            "No database location was found near the clicked point."
          );
        }

        point =
          result.point;

        /*
         * IMPORTANT:
         * The visual marker is EXACTLY where
         * the user clicked.
         *
         * It is NOT snapped to the DB point.
         */
        const marker =
          L.marker([
            clickedLatitude,
            clickedLongitude,
          ]);

        marker.addTo(
          spatialLayerRef.current
        );

        googleMapsUrl = `https://www.google.com/maps?q=${clickedLatitude},${clickedLongitude}`;

        marker.bindPopup(
          buildClickedPopup({
            placeName:
              point.location_name ||
              "Selected point",

            address:
              "Loading address...",
          })
        );

        marker.openPopup();

        /*
         * Reverse geocode the EXACT clicked
         * coordinates.
         */
        fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(clickedLatitude)}&lon=${encodeURIComponent(clickedLongitude)}&zoom=18&addressdetails=1&extratags=1&namedetails=1`,
          {
            headers: {
              Accept:
                "application/json",
            },
          }
        )
          .then(
            (response) => {
              if (!response.ok) {
                throw new Error(
                  `Reverse geocoding failed: HTTP ${response.status}`
                );
              }

              return response.json();
            }
          )
          .then(
            (data) => {

              const address =
                data?.display_name ||
                [
                  data?.address
                    ?.house_number &&
                  data?.address?.road
                    ? `${data.address.house_number} ${data.address.road}`
                    : data?.address?.road,

                  data?.address?.suburb ||
                    data?.address
                      ?.neighbourhood,

                  data?.address?.city ||
                    data?.address?.town ||
                    data?.address?.village ||
                    data?.address?.county,

                  data?.address?.state ||
                    data?.address
                      ?.province,

                  data?.address?.country,

                  data?.address?.postcode,
                ]
                  .filter(Boolean)
                  .join(", ");

              const placeName =
                data?.name ||
                data?.address?.village ||
                data?.address?.town ||
                data?.address?.city ||
                point.location_name ||
                "Selected point";

              marker.bindTooltip(
                address ||
                  `${clickedLatitude.toFixed(6)}, ${clickedLongitude.toFixed(6)}`,
                {
                  direction:
                    "top",

                  offset:
                    [0, -10],
                }
              );

              marker.setPopupContent(
                buildClickedPopup({
                  placeName,

                  address:
                    address ||
                    "Address unavailable",
                })
              );

              marker.openPopup();
            }
          )
          .catch(
            () => {
              marker.setPopupContent(
                buildClickedPopup({
                  placeName:
                    point.location_name ||
                    "Selected point",

                  address:
                    "Address lookup unavailable",
                })
              );

              marker.openPopup();
            }
          );

        /*
         * Shared spatial selection.
         *
         * Exact clicked point is preserved.
         * PostgreSQL nearest location remains the
         * authoritative weather selection.
         */
        const selection = {
          type: "pin",

          clickedPoint: {
            latitude:
              clickedLatitude,

            longitude:
              clickedLongitude,
          },

          points: [
            {
              lat:
                clickedLatitude,

              lon:
                clickedLongitude,
            },
          ],

          selectedLocations: [
            {
              locationCode:
                point.location_code,

              locationName:
                point.location_name,

              latitude:
                point.latitude,

              longitude:
                point.longitude,

              records:
                point.records,

              distance_km:
                result.distance_km,
            },
          ],

          records:
            point.records ?? 0,

          locations: 1,

          variables: [],

          backendResult:
            result,
        };

        setSpatialResult(
          selection
        );

        if (
          onSpatialSelectionChange
        ) {
          onSpatialSelectionChange(
            selection
          );
        }

        spatialModeRef.current =
          null;

        setSpatialMode(null);

        map
          .getContainer()
          .style.cursor = "";

      } catch (error) {

        console.error(
          "Pin selection failed:",
          error
        );

        setSpatialError(
          error instanceof Error
            ? error.message
            : "Nearest-point search failed."
        );

      } finally {

        setSpatialLoading(false);

      }
    };


/*

   * =========================================================

   * SQUARE

   * =========================================================

   */



  const startSquare =

    () => {

      const map = mapRef.current;



      if (!map) {

        return;

      }



      clearSpatialDrawing();



      spatialModeRef.current =

        "square";



      setSpatialMode("square");



      const rectangle =

        new L.Draw.Rectangle(

          map,

          {

            shapeOptions: {

              color: "#1565C0",

              weight: 2,



              opacity: 1,



              fillColor:

                "#2196F3",



              fillOpacity: 0.22,



              dashArray:

                "6 4",

            },



            showArea: false,

          }

        );



      map.once(

        L.Draw.Event.CREATED,

        async (event) => {

          const layer =

            event.layer;



          if (

            spatialLayerRef.current

          ) {

            spatialLayerRef.current.clearLayers();



            spatialLayerRef.current.addLayer(

              layer

            );

          }



          const bounds =

            layer.getBounds();



          const points = [

            {

              lat:

                bounds.getNorthWest()

                  .lat,

              lon:

                bounds.getNorthWest()

                  .lng,

            },



            {

              lat:

                bounds.getNorthEast()

                  .lat,

              lon:

                bounds.getNorthEast()

                  .lng,

            },



            {

              lat:

                bounds.getSouthEast()

                  .lat,

              lon:

                bounds.getSouthEast()

                  .lng,

            },



            {

              lat:

                bounds.getSouthWest()

                  .lat,

              lon:

                bounds.getSouthWest()

                  .lng,

            },

          ];



          await analyzeSelectedArea(

            "square",

            points

          );

        }

      );



      rectangle.enable();

    };



  /*

   * =========================================================

   * AOI

   * =========================================================

   */



  const startAOI =

    () => {

      clearSpatialDrawing();



      spatialModeRef.current =

        "aoi";



      setSpatialMode("aoi");



      aoiPointsRef.current = [];

    };



  const handleAOIClick =

    (latlng) => {

      const map = mapRef.current;



      if (!map) {

        return;

      }



      const points =

        aoiPointsRef.current;



      /*

       * FIRST POINT

       */



      if (points.length === 0) {

        points.push({

          lat: latlng.lat,

          lon: latlng.lng,

        });



        addAOIMarker(

          latlng,

          true

        );



        updateAOIPreview();



        return;

      }



      /*

       * CHECK WHETHER USER CLICKED

       * THE FIRST POINT.

       */



      const first =

        points[0];



      const firstLatLng =

        L.latLng(

          first.lat,

          first.lon

        );



      const firstPixel =

        map.latLngToContainerPoint(

          firstLatLng

        );



      const clickedPixel =

        map.latLngToContainerPoint(

          latlng

        );



      const screenDistance =

        firstPixel.distanceTo(

          clickedPixel

        );



      /*

       * 14px closing radius.

       */



      if (

        points.length >= 3 &&

        screenDistance <= 14

      ) {

        finishAOI();

        return;

      }



      /*

       * ADD ANOTHER POINT.

       */



      points.push({

        lat: latlng.lat,

        lon: latlng.lng,

      });



      addAOIMarker(

        latlng,

        false

      );



      updateAOIPreview();

    };



  const addAOIMarker =

    (

      latlng,

      first

    ) => {

      const marker =

        L.circleMarker(

          latlng,

          {

            radius:

              first ? 8 : 5,



            color: "#ffffff",



            weight:

              first ? 3 : 2,



            fillColor:

              first

                ? "#D32F2F"

                : "#1565C0",



            fillOpacity: 1,

          }

        );



      marker.addTo(

        spatialLayerRef.current

      );



      aoiMarkersRef.current.push(

        marker

      );

    };



  const updateAOIPreview =

    () => {

      const map = mapRef.current;



      if (!map) {

        return;

      }



      const points =

        aoiPointsRef.current;



      const latLngs =

        points.map((point) =>

          L.latLng(

            point.lat,

            point.lon

          )

        );



      /*

       * REMOVE OLD PREVIEW LINE.

       */



      if (

        aoiPreviewLineRef.current

      ) {

        map.removeLayer(

          aoiPreviewLineRef.current

        );



        aoiPreviewLineRef.current =

          null;

      }



      /*

       * REMOVE OLD PREVIEW POLYGON.

       */



      if (

        aoiPreviewPolygonRef.current

      ) {

        map.removeLayer(

          aoiPreviewPolygonRef.current

        );



        aoiPreviewPolygonRef.current =

          null;

      }



      /*

       * DRAW LINE.

       */



      if (latLngs.length >= 2) {

        aoiPreviewLineRef.current =

          L.polyline(

            latLngs,

            {

              color: "#1565C0",

              weight: 2,

              opacity: 0.9,

              dashArray:

                "6 5",

            }

          ).addTo(map);

      }



      /*

       * DRAW TRANSPARENT AREA.

       */



      if (latLngs.length >= 3) {

        aoiPreviewPolygonRef.current =

          L.polygon(

            latLngs,

            {

              color: "#1565C0",



              weight: 2,



              opacity: 1,



              fillColor:

                "#2196F3",



              fillOpacity: 0.20,



              dashArray:

                "6 4",

            }

          ).addTo(map);



        aoiPreviewPolygonRef.current

          .bringToBack();

      }

    };



  const finishAOI =

    async () => {

      const points =

        aoiPointsRef.current;



      if (points.length < 3) {

        setSpatialError(

          "AOI needs at least 3 points."

        );



        return;

      }



      const map = mapRef.current;



      /*

       * REMOVE PREVIEW.

       */



      if (

        aoiPreviewLineRef.current &&

        map

      ) {

        map.removeLayer(

          aoiPreviewLineRef.current

        );

      }



      if (

        aoiPreviewPolygonRef.current &&

        map

      ) {

        map.removeLayer(

          aoiPreviewPolygonRef.current

        );

      }



      aoiPreviewLineRef.current =

        null;



      aoiPreviewPolygonRef.current =

        null;



      /*

       * FINAL POLYGON.

       */



      const finalPolygon =

        L.polygon(

          points.map((point) => [

            point.lat,

            point.lon,

          ]),

          {

            color: "#1565C0",



            weight: 2.5,



            opacity: 1,



            fillColor:

              "#2196F3",



            fillOpacity: 0.25,



            dashArray:

              "6 4",

          }

        );



      finalPolygon.addTo(

        spatialLayerRef.current

      );



      finalPolygon.bringToBack();



      await analyzeSelectedArea(

        "aoi",

        points

      );

    };



  /*
   * =========================================================
   * REVERSE GEOCODING (SQUARE / AOI CENTER)
   * =========================================================
   */

  const reverseGeocodeAddress = async (lat, lon) => {
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1&extratags=1&namedetails=1`,
        {
          headers: {
            Accept: "application/json",
          },
        }
      );

      if (!response.ok) {
        throw new Error(`Reverse geocoding failed: HTTP ${response.status}`);
      }

      const data = await response.json();
      const addr = data?.address || {};

      const addressParts = [
        addr.house_number && addr.road
          ? `${addr.house_number} ${addr.road}`
          : addr.road,
        addr.suburb || addr.neighbourhood,
        addr.city || addr.town || addr.village || addr.county,
        addr.state || addr.province,
        addr.country,
        addr.postcode,
      ].filter(Boolean);

      return addressParts.length > 0
        ? addressParts.join(", ")
        : data?.display_name || "Address unavailable";
    } catch (error) {
      console.error("Reverse geocoding failed:", error);
      return "Address unavailable";
    }
  };



  /*

   * =========================================================

   * AREA ANALYSIS

   * =========================================================

   */



  const analyzeSelectedArea =

    async (

      mode,

      points

    ) => {

      setSpatialLoading(true);

      setSpatialError("");



      try {

        const result =

          await analyzeArea({

            mode,

            points,

            start:

              spatialStart,

            end:

              spatialEnd,

          });



        const selectedLocations =

          Array.isArray(

            result.points

          )

            ? result.points.map(

                (point) => ({

                  locationCode:

                    point.locationCode,



                  locationName:

                    point.locationName,



                  latitude:

                    point.latitude,



                  longitude:

                    point.longitude,

                })

              )

            : [];

        /*
         * Representative center of the drawn shape.
         *
         * SQUARE -> average of the 4 corner points.
         * AOI    -> average of all polygon points.
         *
         * This is ONLY used for the address lookup and
         * the Google Maps link. The existing backend
         * spatial analysis (above) is unchanged.
         */
        const centerLatitude =
          points.reduce((sum, point) => sum + point.lat, 0) /
          points.length;

        const centerLongitude =
          points.reduce((sum, point) => sum + point.lon, 0) /
          points.length;

        const centerAddress = await reverseGeocodeAddress(
          centerLatitude,
          centerLongitude
        );

        const centerGoogleMapsUrl = `https://www.google.com/maps?q=${centerLatitude},${centerLongitude}`;



        /*

         * THIS OBJECT IS THE SINGLE

         * SOURCE OF TRUTH FOR:

         *

         * - Time-Series

         * - LOD

         */



        const selection = {

          type: mode,



          points,



          center: {
            latitude: centerLatitude,
            longitude: centerLongitude,
          },

          address: centerAddress,

          googleMapsUrl: centerGoogleMapsUrl,



          selectedLocations,



          records:

            result.records ?? 0,



          locations:

            result.locations ?? 0,



          variables:

            result.variables ?? [],



          backendResult:

            result,

        };



        setSpatialResult(

          selection

        );



        if (

          onSpatialSelectionChange

        ) {

          onSpatialSelectionChange(

            selection

          );

        }



        spatialModeRef.current =

          null;



        setSpatialMode(null);



        if (mapRef.current) {

          mapRef.current

            .getContainer()

            .style.cursor = "";

        }

      } catch (error) {

        setSpatialError(

          error instanceof Error

            ? error.message

            : "Spatial analysis failed."

        );

      } finally {

        setSpatialLoading(false);

      }

    };



  /*

   * =========================================================

   * CLEAR

   * =========================================================

   */



  const clearSpatialDrawing =

    () => {

      const map = mapRef.current;



      if (

        spatialLayerRef.current

      ) {

        spatialLayerRef.current.clearLayers();

      }



      aoiPointsRef.current = [];



      aoiMarkersRef.current = [];



      if (

        aoiPreviewLineRef.current &&

        map

      ) {

        map.removeLayer(

          aoiPreviewLineRef.current

        );

      }



      if (

        aoiPreviewPolygonRef.current &&

        map

      ) {

        map.removeLayer(

          aoiPreviewPolygonRef.current

        );

      }



      aoiPreviewLineRef.current =

        null;



      aoiPreviewPolygonRef.current =

        null;

    };



  const clearSpatialSelection =

    () => {

      clearSpatialDrawing();



      spatialModeRef.current =

        null;



      setSpatialMode(null);

      setSpatialResult(null);

      setSpatialError("");



      if (mapRef.current) {

        mapRef.current

          .getContainer()

          .style.cursor = "";

      }



      if (

        onSpatialSelectionChange

      ) {

        onSpatialSelectionChange(

          null

        );

      }

    };



  /*

   * =========================================================

   * DRAGGABLE PANELS

   * =========================================================

   */



  const startPanelDrag =

    (

      event,

      panelType

    ) => {

      event.preventDefault();

      event.stopPropagation();



      const panel =

        event.currentTarget

          .parentElement;



      const parent =

        panel.parentElement;



      const panelRect =

        panel.getBoundingClientRect();



      const parentRect =

        parent.getBoundingClientRect();



      const current =

        panelType === "tools"

          ? toolsPanel

          : layersPanel;



      dragRef.current = {

        panelType,



        startX:

          event.clientX,



        startY:

          event.clientY,



        startLeft:

          current.left,



        startTop:

          current.top,



        parentWidth:

          parentRect.width,



        parentHeight:

          parentRect.height,



        panelWidth:

          panelRect.width,



        panelHeight:

          panelRect.height,

      };



      document.body.style.userSelect =

        "none";



      document.addEventListener(

        "pointermove",

        movePanel,

        {

          passive: false,

        }

      );



      document.addEventListener(

        "pointerup",

        stopPanelDrag

      );



      document.addEventListener(

        "pointercancel",

        stopPanelDrag

      );

    };



  const movePanel =

    (event) => {

      if (!dragRef.current) {

        return;

      }



      event.preventDefault();



      const drag =

        dragRef.current;



      const deltaX =

        event.clientX -

        drag.startX;



      const deltaY =

        event.clientY -

        drag.startY;



      const nextLeft =

        Math.max(

          0,

          Math.min(

            drag.parentWidth -

              drag.panelWidth,

            drag.startLeft +

              deltaX

          )

        );



      const nextTop =

        Math.max(

          0,

          Math.min(

            drag.parentHeight -

              drag.panelHeight,

            drag.startTop +

              deltaY

          )

        );



      if (

        drag.panelType ===

        "tools"

      ) {

        setToolsPanel({

          left: nextLeft,

          top: nextTop,

        });

      } else {

        setLayersPanel({

          left: nextLeft,

          top: nextTop,

        });

      }

    };



  const stopPanelDrag =

    () => {

      dragRef.current = null;



      document.body.style.userSelect =

        "";



      document.removeEventListener(

        "pointermove",

        movePanel

      );



      document.removeEventListener(

        "pointerup",

        stopPanelDrag

      );



      document.removeEventListener(

        "pointercancel",

        stopPanelDrag

      );

    };



  /*

   * =========================================================

   * LAYERS

   * =========================================================

   */



  const baseOptions = [

    {

      id: "osm",

      label: "OpenStreetMap",

    },



    {

      id: "osmStandard",

      label: "OSM Standard",

    },



    {

      id: "esriSatellite",

      label: "Esri Satellite",

    },



        {
      id: "googleSatellite",
      label: "Google Satellite",
    },

    {
      id: "googleRoadmap",
      label: "Google Roadmap",
    },

    {
      id: "googleHybrid",
      label: "Google Hybrid",
    },

    {
      id: "googleTerrain",
      label: "Google Terrain",
    },

{

      id: "sentinel",

      label:

        "Sentinel-2 Monthly Mean",

    },

    {

      id: "himawari",

      label: "Himawari-9 Infrared",

    },

  ];



  /*

   * =========================================================

   * RENDER

   * =========================================================

   */



  return (

    <div

      className="map-panel"

      style={{

        position: "relative",

        width: "100%",

        height: "100%",

        minWidth: 0,

        minHeight: 0,

        overflow: "hidden",

      }}

    >

      <div

        ref={mapElementRef}

        id="map"

        style={{

          position: "absolute",

          inset: 0,

          width: "100%",

          height: "100%",

        }}

      />



      {/* ===================================================

          SPATIAL TOOLS

          =================================================== */}



      <div

        style={{

          position: "absolute",



          left:

            `${toolsPanel.left}px`,



          top:

            `${toolsPanel.top}px`,



          zIndex: 6000,



          width: "330px",



          background:

            "rgba(7,42,61,0.96)",



          border:

            "1px solid rgba(80,80,80,0.35)",



          borderRadius: "9px",



          boxShadow:

            "0 4px 18px rgba(0,0,0,0.30)",



          fontFamily:

            "Arial, Helvetica, sans-serif",



          fontSize: "14px",



          userSelect: "none",

        }}

      >

        <div

          onPointerDown={(event) =>

            startPanelDrag(

              event,

              "tools"

            )

          }

          style={{

            padding:

              "7px 9px",



            background:

              "linear-gradient(110deg,#103b58,#0093b5)",



            color: "#fff",



            borderRadius:

              "8px 8px 0 0",



            cursor: "grab",



            touchAction: "none",



            fontWeight: 700,



            display: "flex",



            alignItems:

              "center",



            justifyContent:

              "space-between",

          }}

        >

          <span>

            Spatial Selection

          </span>



          <span

            style={{

              opacity: 0.7,

            }}

          >

            &#8942;

          </span>

        </div>



        <div

          style={{

            padding: "9px",

          }}

        >

          <div

            style={{

              display: "grid",



              gridTemplateColumns:

                "repeat(4, 1fr)",



              gap: "5px",

            }}

          >

            <button

              type="button"

              onClick={() => {

                clearSpatialDrawing();

                setSpatialTool("pin");

              }}

              style={{

                padding:

                  "7px 4px",



                cursor:

                  "pointer",



                borderRadius:

                  "5px",



                border:

                  spatialMode ===

                  "pin"

                    ? "2px solid #1565C0"

                    : "1px solid #bbb",



                background:

                  spatialMode ===

                  "pin"

                    ? "#E3F2FD"

                    : "#fff",

              }}

            >

              &#128205;

              <br />

              Pin

            </button>



            <button

              type="button"

              onClick={() => {

                clearSpatialDrawing();

                startSquare();

              }}

              style={{

                padding:

                  "7px 4px",



                cursor:

                  "pointer",



                borderRadius:

                  "5px",



                border:

                  spatialMode ===

                  "square"

                    ? "2px solid #1565C0"

                    : "1px solid #bbb",



                background:

                  spatialMode ===

                  "square"

                    ? "#E3F2FD"

                    : "#fff",

              }}

            >

              &#9633;

              <br />

              Square

            </button>



            <button

              type="button"

              onClick={() => {

                clearSpatialDrawing();

                startAOI();

              }}

              style={{

                padding:

                  "7px 4px",



                cursor:

                  "pointer",



                borderRadius:

                  "5px",



                border:

                  spatialMode ===

                  "aoi"

                    ? "2px solid #1565C0"

                    : "1px solid #bbb",



                background:

                  spatialMode ===

                  "aoi"

                    ? "#E3F2FD"

                    : "#fff",

              }}

            >

              &#11041;

              <br />

              AOI

            </button>



            <button

              type="button"

              onClick={

                clearSpatialSelection

              }

              style={{

                padding:

                  "7px 4px",



                cursor:

                  "pointer",



                borderRadius:

                  "5px",



                border:

                  "1px solid #bbb",



                background:

                  "#fff",

              }}

            >

              &#10005;

              <br />

              Clear

            </button>

          </div>



          {spatialMode ===

            "pin" && (

            <div

              style={{

                marginTop: "8px",

                color: "#1565C0",

              }}

            >

              Click the map to find

              the nearest database

              location.

            </div>

          )}



          {spatialMode ===

            "square" && (

            <div

              style={{

                marginTop: "8px",

                color: "#1565C0",

              }}

            >

              Drag a rectangle on

              the map.

            </div>

          )}



          {spatialMode ===

            "aoi" && (

            <div

              style={{

                marginTop: "8px",

                color: "#1565C0",

                lineHeight: 1.4,

              }}

            >

              Click any number of

              points.

              <br />

              Click the{" "}

              <strong>

                first red point

              </strong>{" "}

              to finish.

            </div>

          )}



          {spatialLoading && (

            <div

              style={{

                marginTop: "8px",

                color: "#1565C0",

                fontWeight: 700,

              }}

            >

              Analyzing selection...

            </div>

          )}



          {spatialError && (

            <div

              style={{

                marginTop: "8px",

                color: "#b71c1c",

                lineHeight: 1.4,

              }}

            >

              {spatialError}

            </div>

          )}



          {spatialResult && (

            <div

              style={{

                marginTop: "8px",

                paddingTop: "8px",

                borderTop:

                  "1px solid #ddd",

                lineHeight: 1.45,

              }}

            >

              <strong>

                Selected area

              </strong>



              <br />



              Type:{" "}
              {spatialResult.type}

              <br />

              {(spatialResult.type === "square" ||
                spatialResult.type === "aoi") &&
                spatialResult.center && (
                  <>
                    Address:{" "}
                    {spatialResult.address ||
                      "Address unavailable"}

                    <br />

                    Center:{" "}
                    {spatialResult.center.latitude.toFixed(6)},{" "}
                    {spatialResult.center.longitude.toFixed(6)}

                    <br />

                    <a
                      href={spatialResult.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "#1565C0" }}
                    >
                      Open in Google Maps &#8599;
                    </a>

                    <br />
                    <br />
                  </>
                )}

              Locations:{" "}

              {

                spatialResult

                  .selectedLocations

                  ?.length ??

                spatialResult.locations ??

                0

              }



              <br />



              Records:{" "}

              {

                spatialResult.records ??

                0

              }

            </div>

          )}

        </div>

      </div>



      {/* ===================================================

          LAYERS

          =================================================== */}



      <div

        style={{

          position: "absolute",



          left:

            `${layersPanel.left}px`,



          top:

            `${layersPanel.top}px`,



          zIndex: 5000,



          width: "280px",



          background:

            "rgba(7,42,61,0.96)",



          border:

            "1px solid rgba(80,80,80,0.35)",



          borderRadius: "9px",



          boxShadow:

            "0 4px 18px rgba(0,0,0,0.30)",



          fontFamily:

            "Arial, Helvetica, sans-serif",



          fontSize: "14px",



          userSelect: "none",

        }}

      >

        <div

          onPointerDown={(event) =>

            startPanelDrag(

              event,

              "layers"

            )

          }

          style={{

            padding:

              "7px 9px",



            background:

              "#1565C0",



            color: "#fff",



            borderRadius:

              "8px 8px 0 0",



            cursor: "grab",



            touchAction: "none",



            fontWeight: 700,



            display: "flex",



            alignItems:

              "center",



            justifyContent:

              "space-between",

          }}

        >

          <span>

            Layers

          </span>



          <span>&#8942;</span>

        </div>



        <div

          style={{

            padding:

              "9px 10px",

          }}

        >

          {baseOptions.map(

            (option) => (

              <label

                key={option.id}

                style={{

                  display:

                    "flex",



                  alignItems:

                    "center",



                  gap: "7px",



                  marginBottom:

                    "8px",



                  cursor:

                    "pointer",

                }}

              >

                <input

                  type="radio"

                  name="map-base-layer"

                  checked={

                    baseLayer ===

                    option.id

                  }

                  onChange={() =>

                    setBaseLayer(

                      option.id

                    )

                  }

                />



                <span>

                  {option.label}

                </span>

              </label>

            )

          )}



          {sentinelLoading && (

            <div

              style={{

                marginTop: "8px",

                color: "#1565C0",

              }}

            >

              Loading Sentinel-2...

            </div>

          )}



          {sentinelError && (

            <div

              style={{

                marginTop: "8px",

                color: "#b71c1c",

                lineHeight: 1.4,

              }}

            >

              {sentinelError}

            </div>

          )}



          {sentinelInfo &&

            baseLayer ===

              "sentinel" && (

              <div

                style={{

                  marginTop: "8px",

                  paddingTop:

                    "7px",

                  borderTop:

                    "1px solid #ddd",

                  color: "#555",

                  lineHeight: 1.45,

                }}

              >

                <strong>

                  Monthly mean

                </strong>



                <br />



                {

                  sentinelInfo.start_date

                }



                {" \u2192 "}



                {

                  sentinelInfo.end_date

                }



                <br />



                {

                  sentinelInfo.image_count

                }{" "}

                scenes

              </div>

            )}

        </div>

      </div>



      {/* ===================================================

          MAP STATUS

          =================================================== */}



      <div

        style={{

          position:

            "absolute",



          bottom: "12px",



          left: "12px",



          zIndex: 4000,



          padding:

            "6px 9px",



          color: "#fff",



          background:

            "rgba(8,20,34,0.78)",



          border:

            "1px solid rgba(255,255,255,0.16)",



          borderRadius: "5px",



          fontSize: "10px",



          pointerEvents:

            "none",

        }}

      >

        {baseLayer ===

          "osm" &&

          "Base layer: OpenStreetMap"}



        {baseLayer ===

          "osmStandard" &&

          "Base layer: OSM Standard"}



        {baseLayer ===

          "esriSatellite" &&

          "Base layer: Esri Satellite"}



        {baseLayer ===

          "sentinel" &&

          "Base layer: Sentinel-2 Monthly Mean"}

        {baseLayer === "himawari" &&
          "Base layer: Himawari-9 Infrared"}

      </div>

      {/* ===================================================
          HIMAWARI TIMELINE
          =================================================== */}

      {baseLayer === "himawari" && (
        <div
          style={{
            position: "absolute",
            left: "50%",
            bottom: "12px",
            transform: "translateX(-50%)",
            zIndex: 4000,
            width: "min(520px, calc(100% - 24px))",
            padding: "8px 12px",
            background: "rgba(8,20,34,0.82)",
            border: "1px solid rgba(255,255,255,0.16)",
            borderRadius: "8px",
            boxShadow: "0 4px 18px rgba(0,0,0,0.30)",
            color: "#fff",
            fontFamily: "Arial, Helvetica, sans-serif",
            fontSize: "14px",
            userSelect: "none",
          }}
        >
          {himawariLoading && himawariFrames.length === 0 && (
            <div style={{ color: "#8ec9ff" }}>
              Loading Himawari-9 imagery...
            </div>
          )}

          {himawariError && (
            <div style={{ color: "#ff8a80", lineHeight: 1.4 }}>
              {himawariError}
            </div>
          )}

          {himawariFrames.length > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <button
                type="button"
                onClick={() =>
                  setHimawariPlaying((playing) => !playing)
                }
                style={{
                  flex: "0 0 auto",
                  width: "24px",
                  height: "24px",
                  borderRadius: "50%",
                  border: "1px solid rgba(255,255,255,0.35)",
                  background: "#1565C0",
                  color: "#fff",
                  cursor: "pointer",
                  fontSize: "10px",
                  lineHeight: 1,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
                title={
                  himawariPlaying ? "Pause" : "Play"
                }
              >
                {himawariPlaying ? "\u275A\u275A" : "\u25B6"}
              </button>

              <input
                type="range"
                min={0}
                max={Math.max(
                  0,
                  himawariFrames.length - 1
                )}
                step={1}
                value={Math.min(
                  himawariIndex,
                  himawariFrames.length - 1
                )}
                onPointerDown={() =>
                  setHimawariPlaying(false)
                }
                onChange={(event) => {
                  const nextIndex = Number(
                    event.target.value
                  );

                  setHimawariIndex(nextIndex);
                  himawariSeekRef.current = nextIndex;
                }}
                style={{
                  flex: "1 1 auto",
                  minWidth: 0,
                  cursor: "pointer",
                }}
              />

              <div
                style={{
                  flex: "0 0 auto",
                  minWidth: "128px",
                  textAlign: "right",
                  lineHeight: 1.3,
                }}
              >
                <div>
                  Frame{" "}
                  {Math.min(
                    himawariIndex + 1,
                    himawariFrames.length
                  )}{" "}
                  / {himawariFrames.length}
                </div>

                <div style={{ color: "#8ec9ff" }}>
                  {formatHimawariTimestamp(
                    himawariFrames[
                      Math.min(
                        himawariIndex,
                        himawariFrames.length - 1
                      )
                    ]?.time
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

    </div>

  );

}



export default MapPanel;