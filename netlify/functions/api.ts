import serverless from 'serverless-http';

interface NetlifyHandlerEvent {
  rawUrl?: string;
  path: string;
  httpMethod: string;
  headers: Record<string, string | undefined>;
  multiValueHeaders?: Record<string, string[] | undefined>;
  queryStringParameters?: Record<string, string | undefined> | null;
  multiValueQueryStringParameters?: Record<string, string[] | undefined> | null;
  body?: string | null;
  isBase64Encoded?: boolean;
}

interface NetlifyHandlerContext {
  callbackWaitsForEmptyEventLoop: boolean;
  [key: string]: unknown;
}

type ServerlessHandlerFn = (event: NetlifyHandlerEvent, context: NetlifyHandlerContext) => Promise<unknown>;

let cachedHandler: ServerlessHandlerFn | null = null;
let initPromise: Promise<ServerlessHandlerFn> | null = null;

async function getServerlessHandler(): Promise<ServerlessHandlerFn> {
  if (cachedHandler) return cachedHandler;
  if (!initPromise) {
    initPromise = (async () => {
      process.env.EASYFIRMS_NO_LISTEN = '1';
      if (!process.env.NODE_ENV) {
        process.env.NODE_ENV = 'production';
      }
      const serverModule = await import('../../server/app');
      await serverModule.ensureServerlessAppReady();
      const wrapped = serverless(serverModule.app, {
        binary: [
          'application/pdf',
          'application/zip',
          'application/octet-stream',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'image/*',
        ],
      });
      cachedHandler = wrapped as unknown as ServerlessHandlerFn;
      return cachedHandler;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export async function handler(event: NetlifyHandlerEvent, context: NetlifyHandlerContext) {
  context.callbackWaitsForEmptyEventLoop = false;
  const fn = await getServerlessHandler();
  const { ensureServerlessAppReady } = await import('../../server/app');
  await ensureServerlessAppReady();
  const { refreshPlatformSecretsFromCloudIfStale } = await import('../../server/cloudPersistence');
  await refreshPlatformSecretsFromCloudIfStale().catch(() => undefined);
  return fn(event, context);
}
