import type { DashboardBootstrap } from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export async function fetchDashboard(): Promise<DashboardBootstrap> {
  const res = await fetch(`${API_URL}/api/v1/dashboard`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Dashboard fetch failed: ${res.status}`);
  return res.json();
}

export { API_URL };
