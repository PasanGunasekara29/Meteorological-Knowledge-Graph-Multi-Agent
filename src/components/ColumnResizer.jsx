import React from "react";
function ColumnResizer({
  side,
  onResize,
  onToggleGraph,
  onToggleMap,
  graphClosed,
  mapClosed,
}) {
  const startDrag = (event) => {
    if (
      event.target.closest(
        ".splitter-toggle-button"
      )
    ) {
      return;
    }

    const startX = event.clientX;

    const handleMove = (moveEvent) => {
      const delta =
        moveEvent.clientX - startX;

      onResize(delta);
    };

    const handleUp = () => {
      window.removeEventListener(
        "pointermove",
        handleMove
      );

      window.removeEventListener(
        "pointerup",
        handleUp
      );

      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    window.addEventListener(
      "pointermove",
      handleMove
    );

    window.addEventListener(
      "pointerup",
      handleUp
    );

    document.body.style.cursor =
      "col-resize";

    document.body.style.userSelect =
      "none";
  };

  return (
    <div
      className={
        `column-resizer ${side}-resizer`
      }
      role="separator"
      onPointerDown={startDrag}
    >
      {side === "left" && (
        <>
          <button
            type="button"
            className="splitter-toggle-button graph-splitter-toggle-button"
            onClick={(event) => {
              event.stopPropagation();
              onToggleGraph();
            }}
            title={
              graphClosed
                ? "Open weather graph"
                : "Close weather graph"
            }
          >
            {graphClosed ? "›" : "‹"}
          </button>

          <button
            type="button"
            className="splitter-toggle-button map-splitter-toggle-button map-toggle-left"
            onClick={(event) => {
              event.stopPropagation();
              onToggleMap();
            }}
            title={
              mapClosed
                ? "Open map"
                : "Close map"
            }
          >
            {mapClosed ? "+" : "-"}
          </button>
        </>
      )}

      {side === "right" && (
        <button
          type="button"
          className="splitter-toggle-button map-splitter-toggle-button map-toggle-right"
          onClick={(event) => {
            event.stopPropagation();
            onToggleMap();
          }}
          title={
            mapClosed
              ? "Open map"
              : "Close map"
          }
        >
          {mapClosed ? "+" : "-"}
        </button>
      )}
    </div>
  );
}

export default ColumnResizer;
