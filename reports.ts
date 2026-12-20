import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/db';
import { wrap, ok } from '../lib/http';
import { D, money, summary } from '../lib/ledger';

export const reportsRouter = Router();

const range = (q: any) => {
  const p = z.object({ from: z.string().optional(), to: z.string().optional() }).parse(q);
  const now = new Date();
  const from = p.from ? new Date(p.from) : new Date(now.getFullYear(), now.getMonth(), 1);
  const to = p.to ? new Date(p.to) : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  return { from, to };
};

async function byCategory(ws: string, from: Date, to: Date) {
  const rows: any[] = await prisma.$queryRaw`
    SELECT c."id", c."name", c."type",
      COALESCE(SUM(CASE WHEN c."type" = 'income' THEN l."credit" - l."debit" ELSE l."debit" - l."credit" END), 0) AS total
    FROM "JournalLine" l
    JOIN "JournalEntry" e ON e."id" = l."entryId"
    JOIN "Category" c ON c."id" = l."categoryId"
    WHERE l."workspaceId" = ${ws} AND e."postedAt" >= ${from} AND e."postedAt" <= ${to}
    GROUP BY c."id", c."name", c."type" ORDER BY total DESC`;
  return rows.map((r) => ({ id: r.id, name: r.name, type: r.type, total: money(r.total) }));
}

reportsRouter.get('/reports/cash-flow', wrap(async (req: any, res: any) => {
  const { from, to } = range(req.query);
  const rows = await byCategory(req.ws.id, from, to);
  const income = rows.filter((r) => r.type === 'income').reduce((t, r) => t.plus(r.total), D(0));
  const expense = rows.filter((r) => r.type === 'expense').reduce((t, r) => t.plus(r.total), D(0));
  const net = income.minus(expense);
  ok(res, {
    from, to, currency: req.ws.baseCurrency, income: money(income), expense: money(expense), netCashFlow: money(net),
    savingsRate: income.greaterThan(0) ? Number(net.div(income).times(100).toFixed(1)) : 0,
    incomeByCategory: rows.filter((r) => r.type === 'income'), expenseByCategory: rows.filter((r) => r.type === 'expense'),
  });
}));

reportsRouter.get('/reports/category-spending', wrap(async (req: any, res: any) => {
  const { from, to } = range(req.query);
  ok(res, (await byCategory(req.ws.id, from, to)).filter((r) => r.type === 'expense'));
}));

reportsRouter.get('/reports/income-by-source', wrap(async (req: any, res: any) => {
  const { from, to } = range(req.query);
  const rows: any[] = await prisma.$queryRaw`
    SELECT s."name", COALESCE(SUM(l."credit" - l."debit"), 0) AS total
    FROM "JournalLine" l JOIN "JournalEntry" e ON e."id" = l."entryId"
    JOIN "IncomeSource" s ON s."id" = e."incomeSourceId"
    WHERE l."workspaceId" = ${req.ws.id} AND l."accountId" IS NULL AND e."postedAt" >= ${from} AND e."postedAt" <= ${to}
    GROUP BY s."name" ORDER BY total DESC`;
  ok(res, rows.map((r) => ({ name: r.name, total: money(r.total) })));
}));

// Dashboard is derived from the ledger on every call, so it always reconciles.
reportsRouter.get('/dashboard', wrap(async (req: any, res: any) => {
  const s = await summary(req.ws);
  const { from, to } = range({});
  const rows = await byCategory(req.ws.id, from, to);
  const sum = (t: string) => rows.filter((r) => r.type === t).reduce((a, r) => a.plus(r.total), D(0));
  const budgets = s.budgets.map((b: any) => ({ id: b.id, name: b.name, periodEnd: b.periodEnd, ...s.stat(b.id) }));
  const alerts = budgets.filter((b: any) => b.overspent || b.utilization >= 80)
    .map((b: any) => ({ budgetId: b.id, name: b.name, level: b.overspent ? 'over' : 'near', utilization: b.utilization }));
  ok(res, {
    currency: s.currency, totalBalance: s.totalBalance, allocatedBalance: s.allocatedBalance, availableBalance: s.availableBalance,
    monthIncome: money(sum('income')), monthExpense: money(sum('expense')),
    accounts: s.accounts.map((a: any) => ({ id: a.id, name: a.name, currency: a.currency, balance: a.balance, type: a.type })),
    budgets, alerts,
  });
}));
