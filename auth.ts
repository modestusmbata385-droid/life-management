import jwt from 'jsonwebtoken';
import { prisma } from './db';
import { HttpError, wrap } from './http';

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');

export const signToken = (userId: string) => jwt.sign({ sub: userId }, SECRET, { expiresIn: '7d' });

export const requireAuth = wrap(async (req: any, _res: any, next: any) => {
  const h = req.header('authorization') || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) throw new HttpError(401, 'UNAUTHENTICATED', 'Login required');
  let payload: any;
  try { payload = jwt.verify(token, SECRET); } catch { throw new HttpError(401, 'UNAUTHENTICATED', 'Invalid or expired session'); }
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || user.status !== 'active') throw new HttpError(401, 'UNAUTHENTICATED', 'Account not available');
  req.user = user;
  next();
});

const RANK: any = { viewer: 1, editor: 2, finance_manager: 3, admin: 4, owner: 5 };

// Every request must name a workspace; non-members get 404 (no enumeration).
export const workspaceContext = wrap(async (req: any, _res: any, next: any) => {
  const id = req.header('x-workspace-id');
  if (!id) throw new HttpError(400, 'WORKSPACE_REQUIRED', 'x-workspace-id header is required');
  const m = await prisma.workspaceMember.findFirst({
    where: { workspaceId: id, userId: req.user.id, status: 'active' },
    include: { workspace: true },
  });
  if (!m) throw new HttpError(404, 'NOT_FOUND', 'Workspace not found');
  req.ws = m.workspace;
  req.role = m.role;
  next();
});

export const need = (min: string) => (req: any, _res: any, next: any) =>
  RANK[req.role] >= RANK[min] ? next() : next(new HttpError(403, 'FORBIDDEN', 'Insufficient permissions'));
