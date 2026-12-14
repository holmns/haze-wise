// Runs once when the server starts (Next.js instrumentation). Finds where Google's PM2.5 forecast ends now, which can
// take Google 20 s when its latest run is late, so the first visitor doesn't wait for it.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { warmGoogleForecast } = await import("./lib/googleaq");
  warmGoogleForecast();
}
