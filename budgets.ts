import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/db';
import { HttpError, wrap, ok } from '../lib/http';
import { need } from '../lib/auth';
import { D, money, summary, budgetStats, postEntry } from '../lib/ledger';

export const budgetsRouter = Router();

const num = z.union([z.string(), z.number()]).transform(String).refine((v) => /^\d+(\.\d{1,4})?$/.test(v), 'Invalid amount');
const dt = z.string().transform((s) => new Date(s)).refine((d) => !isNaN(d.getTime()), 'Invalid date');

budgetsRouter.get('/plans', wrap(async (req: any, res: any) =>
  ok(res, await prisma.plan.findMany({ where: { workspaceId: req.ws.id }, orderBy: { createdAt: 'desc' } }))));

budgetsRouter.post('/plans', need('finance_manager'), wrap(async (req: any, res: any) => {
  const b = z.object({
    name: z.string().min(1).max(100), description: z.string().max(500).optional(), targetAmount: num.optional(),
    startDate: dt.optional(), endDate: dt.optional(), status: z.enum(['planned', 'active', 'paused', 'completed', 'cancelled']).default('active'),
  }).parse(req.body);
  ok(res, await prisma.plan.create({ data: { ...b, workspaceId: req.ws.id } }));
}));

budgetsRouter.get('/budgets', wrap(async (req: any, res: any) => {
  const budgets = await prisma.budget.findMany({ where: { workspaceId: req.ws.id }, orderBy: { periodStart: 'desc' } });
  const stat = await budgetStats(req.ws.id);
  ok(res, budgets.map((b) => ({ ...b, limitAmount: money(b.limitAmount), ...stat(b.id) })));
}));

budgetsRouter.post('/budgets', need('finance_manager'), wrap(async (req: any, res: any) => {
  const b = z.object({
    name: z.string().min(1).max(100), planId: z.string().optional(), categoryId: z.string().optional(),
    periodStart: dt, periodEnd: dt, limitAmount: num.default('0'),
  }).parse(req.body);
  if (b.planId && !(await prisma.plan.findFirst({ where: { id: b.planId, workspaceId: req.ws.id } }))) throw new HttpError(404, 'PLAN_NOT_FOUND', 'Plan not found');
  if (b.categoryId && !(await prisma.category.findFirst({ where: { id: b.categoryId, workspaceId: req.ws.id } }))) throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Category not found');
  ok(res, await prisma.budget.create({ data: { ...b, workspaceId: req.ws.id } }));
}));

// Allocation = reservation. Positive adds, negative returns money to available. Total balance is never touched.
budgetsRouter.post('/budgets/:id/allocations', need('finance_manager'), wrap(async (req: any, res: any) => {
  const b = z.object({
    amount: z.union([z.string(), z.number()]).transform(String).refine((v) => /^-?\d+(\.\d{1,4})?$/.test(v) && Number(v) !== 0, 'Invalid amount'),
    note: z.string().max(300).optional(),
  }).parse(req.body);
  const budget = await prisma.budget.findFirst({ where: { id: req.params.id, workspaceId: req.ws.id } });
  if (!budget) throw new HttpError(404, 'NOT_FOUND', 'Budget not found');
  const amt = D(b.amount);
  // Serialize with the same workspace row lock the ledger uses, then validate inside the lock.
  const row = await prisma.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT "id" FROM "Workspace" WHERE "id" = ${req.ws.id} FOR UPDATE`;
    const s = await summary(req.ws);
    const st = s.stat(budget.id);
    if (amt.greaterThan(0) && amt.greaterThan(D(s.availableBalance)))
      throw new HttpError(400, 'OVER_ALLOCATION', 'Allocation exceeds available balance', { available: s.availableBalance });
    if (amt.lessThan(0) && amt.abs().greaterThan(D(st.reserved)))
      throw new HttpError(400, 'OVER_RETURN', 'Cannot return more than the remaining allocation', { remaining: st.reserved });
    const a = await tx.budgetAllocation.create({ data: { workspaceId: req.ws.id, budgetId: budget.id, amount: amt, note: b.note, createdById: req.user.id } });
    await tx.auditLog.create({ data: { workspaceId: req.ws.id, userId: req.user.id, action: 'budget.allocate', entity: 'Budget', entityId: budget.id, meta: { amount: b.amount } } });
    return a;
  });
  ok(res, row);
}));

budgetsRouter.get('/budgets/:id/allocations', wrap(async (req: any, res: any) =>
  ok(res, await prisma.budgetAllocation.findMany({ where: { workspaceId: req.ws.id, budgetId: req.params.id }, orderBy: { createdAt: 'desc' } }))));
