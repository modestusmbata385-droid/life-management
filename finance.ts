import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/db';
import { HttpError, wrap, ok } from '../lib/http';
import { need } from '../lib/auth';
import { accountBalances, postIncome, postExpense, postTransfer, reverseEntry, money } from '../lib/ledger';

export const financeRouter = Router();

const amount = z.union([z.string(), z.number()]).transform(String)
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v) && Number(v) > 0, 'Amount must be a positive number');
const fx = z.union([z.string(), z.number()]).transform(String).optional();
const date = z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).transform((s) => new Date(s)).optional();
const idem = (req: any) => req.header('idempotency-key') || undefined;

// ----- Accounts -----
financeRouter.get('/accounts', wrap(async (req: any, res: any) => ok(res, await accountBalances(req.ws.id))));

financeRouter.post('/accounts', need('finance_manager'), wrap(async (req: any, res: any) => {
  const b = z.object({
    name: z.string().min(1).max(100),
    type: z.enum(['cash', 'bank', 'mobile_money', 'savings', 'credit', 'custom']).default('cash'),
    currency: z.string().length(3).toUpperCase().default(req.ws.baseCurrency),
    openingBalance: z.union([z.string(), z.number()]).transform(String).refine((v) => /^-?\d+(\.\d{1,4})?$/.test(v)).default('0'),
  }).parse(req.body);
  const a = await prisma.financialAccount.create({ data: { ...b, workspaceId: req.ws.id } });
  ok(res, a);
}));

financeRouter.patch('/accounts/:id', need('finance_manager'), wrap(async (req: any, res: any) => {
  const b = z.object({ name: z.string().min(1).max(100).optional(), isActive: z.boolean().optional() }).parse(req.body);
  const r = await prisma.financialAccount.updateMany({ where: { id: req.params.id, workspaceId: req.ws.id }, data: b });
  if (!r.count) throw new HttpError(404, 'NOT_FOUND', 'Account not found');
  ok(res, { updated: true });
}));

// ----- Categories & income sources -----
financeRouter.get('/categories', wrap(async (req: any, res: any) =>
  ok(res, await prisma.category.findMany({ where: { workspaceId: req.ws.id, isActive: true }, orderBy: [{ type: 'asc' }, { groupName: 'asc' }, { name: 'asc' }] }))));

financeRouter.post('/categories', need('editor'), wrap(async (req: any, res: any) => {
  const b = z.object({ name: z.string().min(1).max(80), nameSw: z.string().max(80).optional(), type: z.enum(['income', 'expense']), groupName: z.string().max(80).optional() }).parse(req.body);
  ok(res, await prisma.category.create({ data: { ...b, workspaceId: req.ws.id } }));
}));

financeRouter.patch('/categories/:id', need('editor'), wrap(async (req: any, res: any) => {
  const b = z.object({ name: z.string().min(1).max(80).optional(), nameSw: z.string().max(80).optional(), isActive: z.boolean().optional() }).parse(req.body);
  const c = await prisma.category.findFirst({ where: { id: req.params.id, workspaceId: req.ws.id } });
  if (!c) throw new HttpError(404, 'NOT_FOUND', 'Category not found');
  if (c.isSystem && b.isActive === false) throw new HttpError(400, 'SYSTEM_CATEGORY', 'System categories cannot be archived');
  await prisma.category.update({ where: { id: c.id }, data: b });
  ok(res, { updated: true });
}));

financeRouter.get('/income-sources', wrap(async (req: any, res: any) =>
  ok(res, await prisma.incomeSource.findMany({ where: { workspaceId: req.ws.id, isActive: true }, orderBy: { name: 'asc' } }))));

financeRouter.post('/income-sources', need('editor'), wrap(async (req: any, res: any) => {
  const b = z.object({ name: z.string().min(1).max(80), sourceType: z.string().max(40).default('custom'), description: z.string().max(300).optional() }).parse(req.body);
  ok(res, await prisma.incomeSource.create({ data: { ...b, workspaceId: req.ws.id } }));
}));

// ----- Postings -----
financeRouter.post('/income', need('editor'), wrap(async (req: any, res: any) => {
  const b = z.object({
    accountId: z.string(), categoryId: z.string(), incomeSourceId: z.string().optional(), amount, fxRate: fx,
    postedAt: date, description: z.string().max(300).optional(), reference: z.string().max(100).optional(),
  }).parse(req.body);
  ok(res, await postIncome(req.ws, req.user.id, { ...b, idempotencyKey: idem(req) }));
}));

financeRouter.post('/expenses', need('editor'), wrap(async (req: any, res: any) => {
  const b = z.object({
    accountId: z.string(), categoryId: z.string(), budgetId: z.string().optional(), amount, fxRate: fx,
    postedAt: date, payee: z.string().max(100).optional(), description: z.string().max(300).optional(), reference: z.string().max(100).optional(),
  }).parse(req.body);
  ok(res, await postExpense(req.ws, req.user.id, { ...b, idempotencyKey: idem(req) }));
}));

financeRouter.post('/transfers', need('editor'), wrap(async (req: any, res: any) => {
  const b = z.object({ fromAccountId: z.string(), toAccountId: z.string(), amount, postedAt: date, description: z.string().max(300).optional() }).parse(req.body);
  ok(res, await postTransfer(req.ws, req.user.id, { ...b, idempotencyKey: idem(req) }));
}));

financeRouter.post('/transactions/:id/reverse', need('finance_manager'), wrap(async (req: any, res: any) => {
  const b = z.object({ reason: z.string().max(300).optional() }).parse(req.body ?? {});
  ok(res, await reverseEntry(req.ws, req.user.id, req.params.id, b.reason));
}));

financeRouter.get('/transactions', wrap(async (req: any, res: any) => {
  const q = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    type: z.enum(['income', 'expense', 'transfer', 'reversal']).optional(),
    from: z.string().optional(), to: z.string().optional(),
  }).parse(req.query);
  const where: any = { workspaceId: req.ws.id };
  if (q.type) where.eventType = q.type;
  if (q.from || q.to) where.postedAt = { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(q.to) }) };
  const [total, rows, accts, cats] = await Promise.all([
    prisma.journalEntry.count({ where }),
    prisma.journalEntry.findMany({ where, include: { lines: true }, orderBy: { postedAt: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
    prisma.financialAccount.findMany({ where: { workspaceId: req.ws.id } }),
    prisma.category.findMany({ where: { workspaceId: req.ws.id } }),
  ]);
  const an = new Map(accts.map((a) => [a.id, a.name])), cn = new Map(cats.map((c) => [c.id, c.name]));
  const data = rows.map((e) => {
    const accLines = e.lines.filter((l) => l.accountId);
    const catLine = e.lines.find((l) => l.categoryId);
    const main = accLines[0];
    return {
      id: e.id, type: e.eventType, postedAt: e.postedAt, description: e.description, payee: e.payee, reversalOfId: e.reversalOfId,
      amount: money(main ? (Number(main.debit) > 0 ? main.debit : main.credit) : catLine?.debit ?? 0),
      currency: main?.currency, accounts: accLines.map((l) => an.get(l.accountId as string)), category: catLine ? cn.get(catLine.categoryId as string) : null,
    };
  });
  ok(res, data, { page: q.page, limit: q.limit, total });
}));
