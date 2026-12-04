import type { Response } from 'express';
/** Nest sends an empty body for null; the contract says `null`, so write it explicitly. */
export const sendJson = (res: Response, value: unknown) => res.status(200).type('application/json').send(JSON.stringify(value ?? null));
