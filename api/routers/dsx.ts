import { z } from "zod";
import { asc, desc, eq } from "drizzle-orm";
import { createRouter, publicQuery } from "../middleware";
import { getDb } from "../queries/connection";
import { dsxDesigns, equipment } from "../../db/schema";
import { getParameterMap } from "../queries/dcgen";
import { computeDsxFactory, type DsxEngineEquipment } from "../engine/dsx";
import { DSX_PLATFORM_SPECS } from "../../contracts/dsx";
import type { DsxGenerateResult } from "../../contracts/dsx";

// ---------------- zod schema ----------------
const flexInput = z.object({
  bessMinutes: z.number().min(0).max(240),
  shedRatio: z.number().min(0).max(0.5),
  gridEventHours: z.number().min(0.25).max(24),
  gridEventDepth: z.number().min(0).max(0.5),
});

const scaleInput = z.discriminatedUnion("target", [
  z.object({ target: z.literal("gpu_count"), gpus: z.number().int().min(72).max(10_000_000) }),
  z.object({ target: z.literal("it_power_mw"), powerMw: z.number().min(1).max(10_000) }),
  z.object({ target: z.literal("pods"), pods: z.number().int().min(1).max(20_000) }),
]);

const dsxGenerateInput = z.object({
  platform: z.enum(["gb300_nvl72", "vr_nvl72"]),
  scale: scaleInput,
  powerMode: z.enum(["max_q", "max_p"]),
  maxlpsHeadroom: z.number().min(0).max(0.4),
  deployment: z.enum(["stick_built", "hybrid", "dsx_pod"]),
  powerArch: z.enum(["legacy_415vac", "hvdc_800vdc"]),
  ambientC: z.number().min(-20).max(55),
  safetyMargin: z.number().min(0).max(0.5),
  redundancy: z.object({
    cdus: z.string(),
    dryCoolers: z.string(),
    powerChain: z.string(),
  }),
  flex: flexInput,
});

async function listDsxEquipment(): Promise<DsxEngineEquipment[]> {
  const rows = await getDb().select().from(equipment).where(eq(equipment.engineEligible, true));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    vendorName: r.vendorName,
    category: r.category,
    capacityKw: r.capacityKw,
    peakPowerConsumptionKw: r.peakPowerConsumptionKw,
    efficiency: r.efficiency,
    dsxReady: r.dsxReady,
  }));
}

export const dsxRouter = createRouter({
  /** DSX IT 平台定義（GB300 NVL72 / Vera Rubin NVL72） */
  platforms: publicQuery.query(() => Object.values(DSX_PLATFORM_SPECS)),

  /** DSX AI Factory 配置產生 */
  run: publicQuery.input(dsxGenerateInput).mutation(async ({ input }) => {
    const [equipmentList, params] = await Promise.all([listDsxEquipment(), getParameterMap()]);
    return computeDsxFactory(input, equipmentList, params);
  }),

  // ---------------- 情境儲存 ----------------
  saveDesign: publicQuery
    .input(z.object({ name: z.string().min(1).max(255), result: z.any() }))
    .mutation(async ({ input }) => {
      const result = input.result as DsxGenerateResult;
      const db = getDb();
      const r = await db.insert(dsxDesigns).values({
        name: input.name,
        input: JSON.stringify(result.input),
        result: JSON.stringify(result),
      });
      return { id: Number(r[0].insertId) };
    }),

  listDesigns: publicQuery.query(async () => {
    const rows = await getDb().select().from(dsxDesigns).orderBy(desc(dsxDesigns.createdAt)).limit(50);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      input: JSON.parse(r.input) as DsxGenerateResult["input"],
      result: JSON.parse(r.result) as DsxGenerateResult,
      createdAt: r.createdAt,
    }));
  }),

  deleteDesign: publicQuery.input(z.object({ id: z.number() })).mutation(async ({ input }) => {
    await getDb().delete(dsxDesigns).where(eq(dsxDesigns.id, input.id));
    return { ok: true };
  }),

  /** DSX Ready 設備清單（型錄瀏覽） */
  readyEquipment: publicQuery.query(async () => {
    const rows = await getDb()
      .select()
      .from(equipment)
      .where(eq(equipment.dsxReady, true))
      .orderBy(asc(equipment.category), asc(equipment.vendorName));
    return rows;
  }),
});
