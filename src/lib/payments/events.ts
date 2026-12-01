import { z } from "zod";

// Never acknowledge a transaction unless the RPC actually returned its result.
// A null result or transport error is not an idempotent replay.
export const paymentEventResultSchema = z.object({
  idempotent_replay: z.boolean(),
  outcome: z.enum(["applied", "ignored"]),
  payment_status: z.enum([
    "created", "authorized", "captured", "failed", "refund_pending", "refunded",
  ]),
});
