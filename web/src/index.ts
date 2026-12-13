/**
 * Ishto on Cloudflare (D-020): serves the game as static assets (web/public, made by web/build.js).
 * The Worker itself only answers its own paths; everything else is a static file.
 */
interface Env {
  ASSETS: Fetcher;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('Ishto: running\n');
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
