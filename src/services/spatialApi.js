import { request } from "./api.js";
export const findNearestPoint = (lat,lon) => request("/api/spatial/nearest", {lat,lon});
export const analyzeArea = (selection) => request("/api/spatial/analyze",selection);
