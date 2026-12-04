export function apiUrl(path) {
  const vpnMode = new URLSearchParams(location.search).get("mode") === "vpn";
  const root = vpnMode ? "http://127.0.0.1:9000" : (localStorage.getItem("meteo-api") || "");
  if (!root) throw new Error("Backend not configured. Set an approved HTTPS API address in Connection settings.");
  return root.replace(/\/$/, "") + path;
}
const apiRequest = async (path, options = {}) => {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: {
      ...(options.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...(options.headers || {}),
      ...(new URLSearchParams(location.search).get("mode") === "vpn" ? {"X-Meteo-Local-Bridge":"1"} : {}),
    },
  });

  if (!response.ok) {
    let message = `Request failed: ${response.status}`;

    try {
      const errorBody = await response.json();

      if (errorBody?.message) {
        message = errorBody.message;
      }
    } catch {
      // Keep the HTTP status message.
    }

    throw new Error(message);
  }

  return response.json();
};

export const getHealth = () =>
  apiRequest("/api/health");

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
}) => {
  const formData = new FormData();

  formData.append("message", message);

  files.forEach((file) => {
    formData.append("files", file);
  });

  return apiRequest("/api/chat", {
    method: "POST",
    body: formData,
  });
};