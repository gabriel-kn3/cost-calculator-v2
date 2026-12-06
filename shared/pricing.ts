/**
 * Pricing modes: how a SALE PRICE is suggested from a product's cost.
 *
 * Deliberately separate from costMath.ts, which is frozen. Nothing here
 * changes what a product COSTS -- `totals.total` stays the real cost, so
 * profit is always measured against what was actually spent.
 *
 *   percent     -- v2's rule: sale price = total cost × (1 + profit%).
 *   multiplier  -- maker's rule: materials × M + labor × L, with tax and fees
 *                  passed through at cost. Equivalently:
 *                    total + materials × (M − 1) + labor × (L − 1)
 *                  A multiplier of 1 means "at cost" (no markup).
 *
 * Every product stores the mode and multipliers it was priced with, so
 * changing the Settings default never reprices a saved product.
 */
import { roundMoney, round2, toNumber } from "./money.js";
import type { Totals } from "./costMath.js";

export type PricingMode = "percent" | "multiplier";

export const PRICING_MODES: readonly PricingMode[] = ["percent", "multiplier"] as const;

export function isPricingMode(v: unknown): v is PricingMode {
  return v === "percent" || v === "multiplier";
}

/**
 * A multiplier as typed. Blank means 1 ("at cost"), not 0 -- toNumber("") is
 * 0, which would silently price materials at nothing mid-keystroke.
 */
export function toMultiplier(v: unknown): number {
  if (v === null || v === undefined || String(v).trim() === "") return 1;
  return toNumber(v, 1);
}

/** Suggested sale price under the multiplier rule. */
export function multiplierSalePrice(
  totals: Pick<Totals, "materials" | "labor" | "total">,
  materialMultiplier: unknown,
  laborMultiplier: unknown,
): number {
  const m = toMultiplier(materialMultiplier);
  const l = toMultiplier(laborMultiplier);
  return roundMoney(
    toNumber(totals.total, 0) +
      toNumber(totals.materials, 0) * (m - 1) +
      toNumber(totals.labor, 0) * (l - 1),
  );
}

/**
 * The markup on cost a given price represents, rounded the way the Profits
 * card rounds. Lets a multiplier-priced product still store a profit_percent,
 * so every screen that reads one keeps working.
 */
export function impliedProfitPercent(cost: unknown, salePrice: unknown): number {
  const c = toNumber(cost, 0);
  if (c <= 0) return 0;
  return round2(((toNumber(salePrice, 0) - c) / c) * 100);
}
