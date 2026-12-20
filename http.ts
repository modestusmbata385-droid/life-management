export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: any) {
    super(message);
  }
}
export const wrap = (fn: any) => (req: any, res: any, next: any) =>
  Promise.resolve(fn(req, res, next)).catch(next);
export const ok = (res: any, data: any, meta: any = {}) => res.json({ data, meta });
