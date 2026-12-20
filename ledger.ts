import { Prisma } from '@prisma/client';
import { prisma } from './db';
import { HttpError } from './http';

export const D = (v: any) => new Prisma.Decimal(v ?? 0);
export const money = (v: any) => D(v).toFixed(4);
const r4 = (v: any) => D(v).toDecimalPlaces(4);

// ---------- Derived balances (ledger is the source of truth) ----------
export async function accountBalances(workspaceId: string) {
  const accounts = await prisma.financialAccount.findMany({ where: { workspaceId }, orderBy: { createdAt: 'asc' } });
  const sums = await prisma.journalLine.groupBy({
    by: ['accountId'],
    where: { workspaceId, accountId: { not: null } },
    _sum: { debit: true, credit: true },
  });
  const m = new Map<string, any>(sums.map((s) => [s.accountId as string, s._sum]));
  return accounts.map((a) => {
    const s = m.get(a.id);
    const balance = D(a.openingBalance).plus(D(s?.debit)).minus(D(s?.credit));
    return { ...a, openingBalance: money(a.openingBalance), balance: money(balance) };
  });
}

export async function budgetStats(workspaceId: string) {
  const alloc = await prisma.budgetAllocation.groupBy({
    by: ['budgetId'], where: { workspaceId }, _sum: { amount: true },
  });
  const spent: any[] = await prisma.$queryRaw`
    SELECT e."budgetId" AS id, COALESCE(SUM(l."debit" - l."credit"), 0) AS spent
    FROM "JournalLine" l JOIN "JournalEntry" e ON e."id" = l."entryId"
    WHERE l."workspaceId" = ${workspaceId} AND l."accountId" IS NULL AND e."budgetId" IS NOT NULL
    GROUP BY e."budgetId"`;
  const a = new Map(alloc.map((x) => [x.budgetId, D(x._sum.amount)]));
  const s = new Map(spent.map((x) => [x.id, D(x.spent)]));
  return (budgetId: string) => {
    const allocated = a.get(budgetId) ?? D(0);
    const sp = s.get(budgetId) ?? D(0);
    const remaining = allocated.minus(sp);
    return {
      allocated: money(allocated), spent: money(sp), remaining: money(remaining),
      reserved: money(remaining.greaterThan(0) ? remaining : 0), // still-earmarked cash
      utilization: allocated.greaterThan(0) ? Number(sp.div(allocated).times(100).toFixed(1)) : 0,
      overspent: remaining.lessThan(0),
    };
  };
}

export async function summary(ws: any) {
  const accounts = await accountBalances(ws.id);
  const total = accounts.filter((a) => a.currency === ws.baseCurrency && a.isActive)
    .reduce((t, a) => t.plus(a.balance), D(0));
  const budgets = await prisma.budget.findMany({ where: { workspaceId: ws.id, isActive: true } });
  const stat = await budgetStats(ws.id);
  const allocated = budgets.reduce((t, b) => t.plus(stat(b.id).reserved), D(0));
  return {
    currency: ws.baseCurrency,
    totalBalance: money(total),
    allocatedBalance: money(allocated),
    availableBalance: money(total.minus(allocated)), // Available = Total - Allocated
    accounts, stat, budgets,
  };
}

// ---------- Posting engine ----------
type LineIn = { accountId?: string | null; categoryId?: string | null; debit?: any; credit?: any; currency: string; fxRate?: any };

export async function postEntry(workspaceId: string, userId: string, meta: any, lines: LineIn[], pre?: (tx: any) => Promise<void>) {
  return prisma.$transaction(async (tx: any) => {
    await tx.$queryRaw`SELECT "id" FROM "Workspace" WHERE "id" = ${workspaceId} FOR UPDATE`;
    if (meta.idempotencyKey) {
      const ex = await tx.journalEntry.findUnique({
        where: { workspaceId_idempotencyKey: { workspaceId, idempotencyKey: meta.idempotencyKey } },
        include: { lines: true },
      });
      if (ex) return ex;
    }
    if (pre) await pre(tx);
    let d = D(0), c = D(0);
    for (const l of lines) {
      const fx = D(l.fxRate ?? 1);
      d = d.plus(r4(D(l.debit).times(fx)));
      c = c.plus(r4(D(l.credit).times(fx)));
    }
    if (!d.equals(c)) throw new HttpError(500, 'UNBALANCED_ENTRY', 'Journal entry does not balance');
    const entry = await tx.journalEntry.create({
      data: {
        workspaceId, createdById: userId, ...meta, postedAt: meta.postedAt ?? new Date(),
        lines: { create: lines.map((l) => ({
          workspaceId, accountId: l.accountId ?? null, categoryId: l.categoryId ?? null,
          debit: D(l.debit), credit: D(l.credit), currency: l.currency, fxRate: D(l.fxRate ?? 1),
        })) },
      },
      include: { lines: true },
    });
    await tx.auditLog.create({ data: { workspaceId, userId, action: `post.${meta.eventType}`, entity: 'JournalEntry', entityId: entry.id } });
    return entry;
  });
}

async function loadAccount(ws: any, id: string) {
  const a = await prisma.financialAccount.findFirst({ where: { id, workspaceId: ws.id, isActive: true } });
  if (!a) throw new HttpError(404, 'ACCOUNT_NOT_FOUND', 'Account not found in this workspace');
  return a;
}
function fxFor(ws: any, acct: any, fxRate: any) {
  if (acct.currency === ws.baseCurrency) return D(1);
  const fx = D(fxRate);
  if (fx.lessThanOrEqualTo(0)) throw new HttpError(400, 'FX_REQUIRED', `fxRate to ${ws.baseCurrency} is required for ${acct.currency} accounts`);
  return fx;
}

export async function postIncome(ws: any, userId: string, i: any) {
  const acct = await loadAccount(ws, i.accountId);
  const cat = await prisma.category.findFirst({ where: { id: i.categoryId, workspaceId: ws.id, type: 'income' } });
  if (!cat) throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Income category not found');
  if (i.incomeSourceId) {
    const s = await prisma.incomeSource.findFirst({ where: { id: i.incomeSourceId, workspaceId: ws.id } });
    if (!s) throw new HttpError(404, 'SOURCE_NOT_FOUND', 'Income source not found');
  }
  const fx = fxFor(ws, acct, i.fxRate);
  const base = r4(D(i.amount).times(fx));
  return postEntry(ws.id, userId, {
    eventType: 'income', postedAt: i.postedAt, description: i.description, reference: i.reference,
    incomeSourceId: i.incomeSourceId ?? null, idempotencyKey: i.idempotencyKey ?? null,
  }, [
    { accountId: acct.id, debit: i.amount, currency: acct.currency, fxRate: fx },
    { categoryId: cat.id, credit: base, currency: ws.baseCurrency },
  ]);
}

export async function postExpense(ws: any, userId: string, i: any) {
  const acct = await loadAccount(ws, i.accountId);
  const cat = await prisma.category.findFirst({ where: { id: i.categoryId, workspaceId: ws.id, type: 'expense' } });
  if (!cat) throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Expense category not found');
  if (i.budgetId) {
    const b = await prisma.budget.findFirst({ where: { id: i.budgetId, workspaceId: ws.id } });
    if (!b) throw new HttpError(404, 'BUDGET_NOT_FOUND', 'Budget not found');
  }
  const fx = fxFor(ws, acct, i.fxRate);
  const base = r4(D(i.amount).times(fx));
  return postEntry(ws.id, userId, {
    eventType: 'expense', postedAt: i.postedAt, description: i.description, reference: i.reference,
    payee: i.payee, budgetId: i.budgetId ?? null, idempotencyKey: i.idempotencyKey ?? null,
  }, [
    { categoryId: cat.id, debit: base, currency: ws.baseCurrency },
    { accountId: acct.id, credit: i.amount, currency: acct.currency, fxRate: fx },
  ]);
}

export async function postTransfer(ws: any, userId: string, i: any) {
  if (i.fromAccountId === i.toAccountId) throw new HttpError(400, 'SAME_ACCOUNT', 'Choose two different accounts');
  const from = await loadAccount(ws, i.fromAccountId);
  const to = await loadAccount(ws, i.toAccountId);
  if (from.currency !== to.currency) throw new HttpError(400, 'CURRENCY_MISMATCH', 'Cross-currency transfers are not supported in this release');
  return postEntry(ws.id, userId, {
    eventType: 'transfer', postedAt: i.postedAt, description: i.description, idempotencyKey: i.idempotencyKey ?? null,
  }, [
    { accountId: to.id, debit: i.amount, currency: to.currency },
    { accountId: from.id, credit: i.amount, currency: from.currency },
  ]);
}

// Posted entries are never deleted: a reversal mirrors every line.
export async function reverseEntry(ws: any, userId: string, id: string, reason?: string) {
  const orig = await prisma.journalEntry.findFirst({ where: { id, workspaceId: ws.id }, include: { lines: true } });
  if (!orig) throw new HttpError(404, 'NOT_FOUND', 'Transaction not found');
  if (orig.eventType === 'reversal') throw new HttpError(400, 'ALREADY_REVERSAL', 'A reversal cannot be reversed');
  const done = await prisma.journalEntry.findFirst({ where: { workspaceId: ws.id, reversalOfId: id } });
  if (done) throw new HttpError(409, 'ALREADY_REVERSED', 'Transaction already reversed');
  return postEntry(ws.id, userId, {
    eventType: 'reversal', reversalOfId: id, description: reason ?? `Reversal of ${id}`,
    budgetId: orig.budgetId, incomeSourceId: orig.incomeSourceId,
  }, orig.lines.map((l) => ({
    accountId: l.accountId, categoryId: l.categoryId, debit: l.credit, credit: l.debit, currency: l.currency, fxRate: l.fxRate,
  })));
}
