import { describe, it, expect } from "vitest";
import { totalCost } from "../shared/costMath.js";
import { multiplierSalePrice, impliedProfitPercent } from "../shared/pricing.js";

// $10 of materials, 2h at $12, 7.5% tax on the subtotal.
const rows = [{ base_cost: 20, base_qty: 2, used_qty: 1 }];

describe("multiplierSalePrice", () => {
  it("marks up materials only, passing labor and tax through at cost", () => {
    const t = totalCost(
      { rows, workedHours: 2, laborRate: 12, additionalFees: [] },
      { taxPercent: 7.5 },
    );
    expect(t).toMatchObject({ materials: 10, labor: 24, subTotal: 34, tax: 2.55, total: 36.55 });
    // 10 × 3 + 24 + 2.55
    expect(multiplierSalePrice(t, 3, 1)).toBe(56.55);
  });

  it("passes fees through at cost too", () => {
    const t = totalCost(
      { rows, workedHours: 2, laborRate: 12, additionalFees: [{ percentage: 2.9 }, { percentage: 2.9 }] },
      { taxPercent: 7.5 },
    );
    expect(t.total).toBe(38.52);
    expect(multiplierSalePrice(t, 3, 1)).toBe(58.52);
  });

  it("applies a labor multiplier when one is set", () => {
    const t = { materials: 10, labor: 24, total: 36.55 };
    expect(multiplierSalePrice(t, 3, 1.5)).toBe(68.55);
  });

  it("is the plain cost when both multipliers are 1", () => {
    expect(multiplierSalePrice({ materials: 10, labor: 24, total: 36.55 }, 1, 1)).toBe(36.55);
  });

  it("treats blank multipliers as 1 while the user is typing", () => {
    expect(multiplierSalePrice({ materials: 10, labor: 24, total: 36.55 }, "", "")).toBe(36.55);
  });
});

describe("impliedProfitPercent", () => {
  it("is markup on cost", () => {
    expect(impliedProfitPercent(36.55, 56.55)).toBe(54.72);
  });
  it("is 0 for a zero cost", () => {
    expect(impliedProfitPercent(0, 10)).toBe(0);
  });
});
