import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { HttpError } from './lib/http';
import { requireAuth, workspaceContext } from './lib/auth';
import { authRouter } from './modules/auth';
import { workspacesRouter } from './modules/workspaces';
import { financeRouter } from './modules/finance';
import { budgetsRouter } from './modules/budgets';
import { reportsRouter } from './modules/reports';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true }));
app.use(express.json({ limit: '1mb' }));
app.use((req: any, res, next) => { req.id = crypto.randomUUID(); next(); });

app.get('/health', (_q, r) => r.json({ ok: true }));

const v1 = express.Router();
v1.use('/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }), authRouter);
v1.use(requireAuth);
v1.use('/workspaces', workspacesRouter);
v1.use(workspaceContext);           // every route below is workspace-scoped + membership-checked
v1.use(financeRouter);
v1.use(budgetsRouter);
v1.use(reportsRouter);
app.use('/api/v1', v1);

// Serve the React build (single service, same origin)
const webDist = path.resolve(__dirname, '../../web/dist');
if (fs.existsSync(webDist)) {
  app.use(express.static(webDist));
  app.get(/^\/(?!api\/).*/, (_q, r) => r.sendFile(path.join(webDist, 'index.html')));
}

app.use((err: any, req: any, res: any, _next: any) => {
  if (err instanceof ZodError)
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: err.issues[0]?.message || 'Invalid input', details: err.issues }, request_id: req.id });
  if (err instanceof HttpError)
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details }, request_id: req.id });
  console.error(req.id, err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' }, request_id: req.id });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`API listening on ${port}`));
