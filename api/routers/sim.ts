import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { simRuns } from "../../db/schema";
import { runSimulation } from "../engine/sim";
import { DEFAULT_SIM_INPUT } from "../../contracts/sim-defaults";
import type { SimResult } from "../../contracts/sim";

const simInput = z.object({
  name: z.string().min(1).max(255),
  horizonS: z.number().int().min(3600).max(7 * 24 * 3600),
  dtS: z.number().int().min(1).max(60),
  topology: z.any().optional(),
  fabric: z.any().optional(),
  sst: z.any(),
  grid: z.any(),
  bess: z.any(),
  cooling: z.any(),
  workload: z.any(),
  tokenModel: z.any(),
  scheduler: z.any(),
  powerFlow: z.any(),
  constantPolicy: z.any(),
  ppo: z.any(),
  paramGrades: z.any(),
});

export const simRouter = createRouter({
  /** 範例一預設參數 */
  defaults: publicQuery.query(() => DEFAULT_SIM_INPUT),

  /** 執行模擬（常數策略＋PPO＋操作點掃描＋BGP 檢查） */
  run: publicQuery.input(simInput).mutation(({ input }) => {
    return runSimulation(input as never);
  }),

  save: publicQuery
    .input(z.object({ name: z.string().min(1).max(255), result: z.any() }))
    .mutation(async ({ input }) => {
      const result = input.result as SimResult;
      const r = await getDb().insert(simRuns).values({
        name: input.name,
        input: JSON.stringify(result.input),
        result: JSON.stringify(result),
      });
      return { id: Number(r[0].insertId) };
    }),

  list: publicQuery.query(async () => {
    const rows = await getDb().select().from(simRuns).orderBy(desc(simRuns.createdAt)).limit(50);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      result: JSON.parse(r.result) as SimResult,
      createdAt: r.createdAt,
    }));
  }),

  get: publicQuery.input(z.object({ id: z.number() })).query(async ({ input }) => {
    const [row] = await getDb().select().from(simRuns).where(eq(simRuns.id, input.id));
    if (!row) return null;
    return { id: row.id, name: row.name, result: JSON.parse(row.result) as SimResult, createdAt: row.createdAt };
  }),

  delete: publicQuery.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    await getDb().delete(simRuns).where(eq(simRuns.id, input.id));
    return { ok: true };
  }),
});
