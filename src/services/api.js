export const isVpnMode = () =>
  new URLSearchParams(location.search).get("mode") === "vpn";

export function normalizeApiBase(value, vpn = isVpnMode()) {
  const url = new URL(value.trim());
  const localHttp = vpn && url.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if ((!localHttp && url.protocol !== "https:") ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Use an HTTPS API address or an HTTP loopback address in VPN mode.");
  }
  return url.href.replace(/\/+$/, "");
}

export const backendStorageKey = () => isVpnMode() ? "meteo-vpn-api" : "meteo-api";

export function backendBase() {
  const configured = localStorage.getItem(backendStorageKey());
  if (configured) return normalizeApiBase(configured);
  if (isVpnMode()) return "http://127.0.0.1:9000";
  throw new Error("Backend not configured. Set an approved HTTPS API address in Connection settings.");
}

export function apiUrl(path) {
  return backendBase() + path;
}

const apiRequest = async (path, options = {}, base = backendBase()) => {
  let response;
  try {
    response = await fetch(base + path, {
      ...options,
      headers: {
        ...(isVpnMode() ? {"X-Meteo-Local-Bridge": "1"} : {}),
        ...(options.headers || {}),
      },
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname);
    throw new Error(local
      ? "Cannot reach " + base + ". Check Connection settings, start the bridge on this computer (or forward its port), and allow local-network access."
      : "Cannot reach " + base + ". Check the backend address, VPN, HTTPS certificate, and browser access.");
  }

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;
    let metrics;

    try {
      const errorBody = await response.json();
      metrics = errorBody?.metrics;

      if (errorBody?.message) {
        message = errorBody.message;
      }
    } catch {
      // Keep the HTTP status message.
    }

    throw Object.assign(new Error(message), {metrics});
  }

  return response.json();
};

export const getHealth = (base, signal) =>
  apiRequest("/api/health", {signal}, base);

export const getGraphOptions = () =>
  apiRequest("/api/graph-options");

export const getGraphData = (params = {}) => {
  const query = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      query.set(key, value);
    }
  });

  const suffix = query.toString()
    ? `?${query.toString()}`
    : "";

  return apiRequest(`/api/graph-data${suffix}`);
};

export const getLatestObservations = (limit = 20) =>
  apiRequest(
    `/api/observations/latest?limit=${encodeURIComponent(limit)}`
  );

export const sendChatMessage = async ({
  message,
  files = [],
  threadId,
  history = [],
}) => {
  const formData = new FormData();

  formData.append("message", message);

  // The VPN bridge accepts bounded thread history. Existing public API
  // implementations continue to receive the original form fields.
  if (isVpnMode() && threadId) {
    formData.append("thread_id", threadId);
    formData.append("history", JSON.stringify(history));
  }

  files.forEach((file) => {
    formData.append("files", file);
  });

  return apiRequest("/api/chat", {
    method: "POST",
    body: formData,
  });
};