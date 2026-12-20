import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/db';
import { wrap, ok } from '../lib/http';
import { seedWorkspace } from '../lib/seed';

export const workspacesRouter = Router();

workspacesRouter.get('/', wrap(async (req: any, res: any) => {
  const ms = await prisma.workspaceMember.findMany({ where: { userId: req.user.id, status: 'active' }, include: { workspace: true } });
  ok(res, ms.map((m) => ({ ...m.workspace, role: m.role })));
}));

// Business workspaces are fully separate from personal records.
workspacesRouter.post('/', wrap(async (req: any, res: any) => {
  const b = z.object({
    name: z.string().min(1).max(100),
    type: z.enum(['personal', 'business']).default('business'),
    baseCurrency: z.string().length(3).toUpperCase().default('TZS'),
  }).parse(req.body);
  const ws = await prisma.workspace.create({ data: { ...b, createdById: req.user.id } });
  await prisma.workspaceMember.create({ data: { workspaceId: ws.id, userId: req.user.id, role: 'owner' } });
  await seedWorkspace(ws.id);
  ok(res, { ...ws, role: 'owner' });
}));
