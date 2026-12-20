import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServerApp } from '../server';

export const config = {
  api: {
    bodyParser: false,
  },
};

type ExpressRequestHandler = (req: IncomingMessage, res: ServerResponse) => void;

let cachedHandlerPromise: Promise<ExpressRequestHandler> | null = null;

function getExpressHandler(): Promise<ExpressRequestHandler> {
  if (!cachedHandlerPromise) {
    cachedHandlerPromise = createServerApp({ attachFrontend: false }).then(
      ({ app }) => app as unknown as ExpressRequestHandler
    );
  }
  return cachedHandlerPromise;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  try {
    const appHandler = await getExpressHandler();
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(err);
      };

      res.once('finish', done);
      res.once('close', done);
      res.once('error', fail);

      try {
        appHandler(req, res);
      } catch (syncErr) {
        fail(syncErr);
      }
    });
  } catch (err) {
    cachedHandlerPromise = null;
    console.error('Vercel API route invocation failed:', err);
    if (!res.headersSent && !res.writableEnded) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || 'SERVERLESS_INIT_FAILED')
          : 'SERVERLESS_INIT_FAILED';
      const detail = err instanceof Error ? err.message : 'Store server API initialization failed.';
      res.end(
        JSON.stringify({
          success: false,
          code,
          error: detail,
        })
      );
    }
  }
}
