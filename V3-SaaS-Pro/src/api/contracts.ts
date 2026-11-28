import { z } from 'zod';
import { storageSchema } from '../schemas/transaction.schema';

export const historySchema = z.strictObject({
  transactions: storageSchema.shape.transactions,
  persistence: z.enum(['saved', 'temporary', 'protected', 'unreadable', 'conflict']),
});
export type History = z.infer<typeof historySchema>;

export const rawFormSchema = z.strictObject({
  type: z.string(),
  amount: z.string(),
  category: z.string(),
  description: z.string(),
  date: z.string(),
});
export type RawForm = z.infer<typeof rawFormSchema>;

export const resetSchema = z.strictObject({
  kind: z.enum(['examples', 'empty']),
  ticket: z.string().min(1),
});
export type ResetInput = z.infer<typeof resetSchema>;

export const resetTicketSchema = z.strictObject({
  mode: z.enum(['memory', 'storage']),
  ticket: z.string().min(1),
});
export type ResetTicket = z.infer<typeof resetTicketSchema>;

export const createdSchema = z
  .strictObject({ history: historySchema, id: z.uuid() })
  .refine(({ history, id }) => history.transactions.some((entry) => entry.id === id));

export const failureSchema = z.strictObject({
  ok: z.literal(false),
  writeRejected: z.literal(true).optional(),
  error: z.strictObject({ code: z.string(), message: z.string() }),
});

export const successSchema = z.strictObject({ ok: z.literal(true), data: z.unknown() });

export const endpoint = '/api/transactions';
export const simulatedModes = ['normal', 'http', 'network'] as const;
export type SimulationMode = (typeof simulatedModes)[number];
export interface Simulation {
  mode: SimulationMode;
  latency: boolean;
}
export const normalSimulation: Simulation = { mode: 'normal', latency: false };
