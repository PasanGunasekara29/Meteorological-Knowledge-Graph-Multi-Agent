export function apiUrl(path) {
  const root = localStorage.getItem("meteo-api") || "";
  if (!root) throw new Error("Backend not configured. Set an approved HTTPS API address in Connection settings.");
  return root.replace(/\/$/, "") + path;
}
export async function request(path, body) {
  const response = await fetch(apiUrl(path), body === undefined ? {} : {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  if (!response.ok) throw new Error("API returned HTTP " + response.status);
  return response.json();
}
