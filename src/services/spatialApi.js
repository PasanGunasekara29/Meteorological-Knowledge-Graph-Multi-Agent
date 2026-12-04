import { apiUrl } from "./api.js";
const API_BASE = "/api/spatial";

export async function findNearestPoint(
  latitude,
  longitude
) {
  const response =
    await fetch(
      apiUrl(`${API_BASE}/nearest?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}`)
    );

  if (!response.ok) {
    throw new Error(
      `Nearest-point request failed: HTTP ${response.status}`
    );
  }

  return response.json();
}

export async function analyzeArea({
  mode,
  points,
  start,
  end,
}) {
  const response =
    await fetch(
      apiUrl(`${API_BASE}/area`),
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          mode,
          points,
          start,
          end,
        }),
      }
    );

  if (!response.ok) {
    const message =
      await response.text();

    throw new Error(
      message ||
        `Area analysis failed: HTTP ${response.status}`
    );
  }

  return response.json();
}