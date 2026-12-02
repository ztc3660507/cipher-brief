import express from 'express';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { accountStatus, telemetry, verifyTransaction } from '../src/chain/testnet.ts';
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (
    !['127.0.0.1', 'localhost'].includes(req.hostname ?? '') ||
    (req.headers.origin && !['http://127.0.0.1:4188', 'http://localhost:4188'].includes(req.headers.origin))
  ) {
    res.sendStatus(403);
    return;
  }
  res.set({
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
  next();
});
app.use('/api', (_, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
app.get('/api/chain', async (_, res) => res.json(await telemetry()));
app.get('/api/account/:address', async (req, res) => res.json(await accountStatus(req.params.address)));
app.get('/api/tx/:hash', async (req, res) => res.json(await verifyTransaction(req.params.hash)));
app.get('/api/proofs', async (_, res) =>
  res.json(JSON.parse(await readFile(new URL('../docs-ref/testnet-proofs.json', import.meta.url), 'utf8'))),
);
app.get('/api/registered-cards', async (_, res) => {
  const base = new URL('../docs-ref/', import.meta.url);
  const records = JSON.parse(await readFile(new URL('testnet-proofs.json', base), 'utf8'));
  const list: { name: string; address: string }[] = records.at(-1)?.recipients ?? [];
  res.json(
    await Promise.all(
      list.map(async (item) => {
        if (!/^qor1[a-z0-9]{38}$/.test(item.address)) throw new Error('Invalid stored address');
        return {
          name: item.name,
          card: JSON.parse(await readFile(new URL(`${item.address}.card.json`, base), 'utf8')),
        };
      }),
    ),
  );
});
app.use(express.static(fileURLToPath(new URL('../web/dist/', import.meta.url))));
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) =>
  res.status(502).json({ error: err.message }),
);
const server = app.listen(4188, '127.0.0.1', () => console.log('CipherBrief · http://127.0.0.1:4188'));
for (const signal of ['SIGTERM', 'SIGINT'])
  process.once(signal, () => {
    server.close();
    server.closeAllConnections();
  });
