import { createServer } from 'node:net';

/**
 * A loopback port free when this answers. It is closed again before the host
 * binds it, so another process can take it in between; a host handed a taken
 * port refuses it and the start fails, rather than passing wrongly. A host that
 * picks its own port and announces it has no such window.
 */
export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address instanceof Object) resolve(address.port);
        else reject(new Error('The loopback listener reported no port'));
      });
    });
  });
