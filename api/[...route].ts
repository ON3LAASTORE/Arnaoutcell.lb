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
    appHandler(req, res);
  } catch (err) {
    cachedHandlerPromise = null;
    console.error('Vercel API route initialization failed:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          success: false,
          code: 'SERVERLESS_INIT_FAILED',
          error: err instanceof Error ? err.message : 'Store server API initialization failed.',
        })
      );
    }
  }
}
