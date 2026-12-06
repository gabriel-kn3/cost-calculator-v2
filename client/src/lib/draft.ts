/**
 * The calculator draft.
 *
 * A tiny external store rather than a context, because two screens need it
 * (Products loads into it; Calculator edits it) and it is genuinely global.
 *
 * Editable numeric fields are held as STRINGS, exactly as v2 did: they come
 * from text inputs and are coerced by the frozen toNumber() at calculation
 * time, which is what makes "1,000" work. Coercing on every keystroke would
 * fight the user mid-typing.
 *
 * Unlike v2, the draft survives a refresh (localStorage autosave).
 */
import { useSyncExternalStore } from "react";
import { totalCost, type Fee, type Totals } from "@shared/costMath";
import type { WireProduct } from "@shared/types";
import { toNumber } from "@shared/money";
import {
  impliedProfitPercent,
  multiplierSalePrice,
  toMultiplier,
  type PricingMode,
} from "@shared/pricing";

export interface DraftRow {
  rowId: string;
  materialId: string | null;
  name: string;
  base_cost: string;
  base_qty: string;
  used_qty: string;
  /** Snapshot of the material's supplier, so saving records where it came from. */
  supplier?: string | null;
}

export interface DraftState {
  /** Binds the draft to a saved product so re-saving updates rather than duplicating. */
  activeProductId: string | null;
  name: string;
  notes: string;
  workedHours: string;
  laborRate: string;
  taxPercent: string;
  salePrice: string;
  profitPercent: string;
  fees: Fee[];
  /** How the sale price is suggested -- see shared/pricing.ts. */
  pricingMode: PricingMode;
  materialMultiplier: string;
  laborMultiplier: string;
  rowsById: Record<string, DraftRow>;
  rowOrder: string[];
  /**
   * Fingerprint of the draft as it was last saved or loaded. When the current
   * fingerprint matches, there is nothing to save -- so Save does not resend
   * an unchanged product.
   */
  savedSignature: string | null;
}

const STORAGE_KEY = "costcalc.draft.v1";

/** Matches v2's initialState. Overridden by server settings once they load. */
export const INITIAL: DraftState = {
  activeProductId: null,
  name: "Untitled Product",
  notes: "",
  workedHours: "0",
  laborRate: "12",
  taxPercent: "7.5",
  salePrice: "0",
  profitPercent: "20",
  fees: [
    { serviceName: "Shopify", percentage: 2.9 },
    { serviceName: "Credit Card", percentage: 2.9 },
  ],
  // "percent", NOT the new default: this is also the fallback for drafts
  // autosaved before pricing modes existed, and for products saved before
  // them. Those must keep v2 pricing. Settings switch a pristine draft over.
  pricingMode: "percent",
  materialMultiplier: "1",
  laborMultiplier: "1",
  rowsById: {},
  rowOrder: [],
  savedSignature: null,
};

/** The frozen cost math over a draft. Shared by the screen and Save. */
export function draftTotals(s: DraftState): Totals {
  const rows = s.rowOrder.map((id) => s.rowsById[id]).filter(Boolean) as DraftRow[];
  return totalCost(
    { rows, workedHours: s.workedHours, laborRate: s.laborRate, additionalFees: s.fees },
    { taxPercent: s.taxPercent, taxBasis: "subtotal", salePrice: s.salePrice },
  );
}

/**
 * Sale price and profit % as they will be stored. In multiplier mode both
 * are derived from the formula every time, so the price always follows the
 * materials -- there is no stale typed-in price to forget about.
 */
export function effectivePricing(s: DraftState): { salePrice: number; profitPercent: number } {
  if (s.pricingMode !== "multiplier") {
    return { salePrice: toNumber(s.salePrice), profitPercent: toNumber(s.profitPercent) };
  }
  const totals = draftTotals(s);
  const salePrice = multiplierSalePrice(totals, s.materialMultiplier, s.laborMultiplier);
  return { salePrice, profitPercent: impliedProfitPercent(totals.total, salePrice) };
}

/**
 * The exact payload Save sends. Shared by the Save button and the change
 * fingerprint, so "unchanged" means unchanged in what would be persisted --
 * not merely unchanged in what is on screen.
 */
export function buildSavePayload(s: DraftState): Partial<WireProduct> {
  const rows = s.rowOrder.map((id) => s.rowsById[id]).filter(Boolean) as DraftRow[];
  const pricing = effectivePricing(s);
  return {
    name: s.name.trim(),
    notes: s.notes,
    worked_hours: toNumber(s.workedHours),
    labor_rate: toNumber(s.laborRate),
    tax_percent: toNumber(s.taxPercent),
    tax_basis: "subtotal",
    profit_percent: pricing.profitPercent,
    sale_price: pricing.salePrice,
    pricing_mode: s.pricingMode,
    material_multiplier: toMultiplier(s.materialMultiplier),
    labor_multiplier: toMultiplier(s.laborMultiplier),
    fees: s.fees.map((f) => ({ serviceName: f.serviceName, percentage: toNumber(f.percentage) })),
    materials: rows.map((r) => ({
      material_id: r.materialId,
      name: r.name,
      supplier: r.supplier ?? null,
      base_cost: toNumber(r.base_cost),
      base_qty: toNumber(r.base_qty),
      used_qty: toNumber(r.used_qty),
    })),
  };
}

/** Same fees in the same order, compared by name and rate. */
export function sameFees(a: Fee[], b: Fee[]): boolean {
  const key = (fs: Fee[]) =>
    JSON.stringify(fs.map((f) => [f.serviceName ?? "", toNumber(f.percentage)]));
  return key(a) === key(b);
}

export function signatureOf(s: DraftState): string {
  return JSON.stringify(buildSavePayload(s));
}

function uid(prefix = "row") {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}

function load(): DraftState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...INITIAL };
    const parsed = JSON.parse(raw) as Partial<DraftState>;
    return { ...INITIAL, ...parsed };
  } catch {
    return { ...INITIAL };
  }
}

let state: DraftState = load();
const listeners = new Set<() => void>();

function emit() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* private mode: the draft just will not survive a refresh */
  }
  listeners.forEach((l) => l());
}

function set(patch: Partial<DraftState>) {
  state = { ...state, ...patch };
  emit();
}

export const draft = {
  get: () => state,

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  setField<K extends keyof DraftState>(key: K, value: DraftState[K]) {
    set({ [key]: value } as Pick<DraftState, K>);
  },

  /** Rows in display order. */
  rows(): DraftRow[] {
    return state.rowOrder.map((id) => state.rowsById[id]).filter(Boolean) as DraftRow[];
  },

  addRow(partial: Partial<DraftRow> = {}) {
    const rowId = uid();
    const row: DraftRow = {
      rowId,
      materialId: null,
      name: "Material",
      base_cost: "0",
      base_qty: "1",
      // v2 defaults used_qty to 1, not 0 -- "default to 1 per user request".
      used_qty: "1",
      ...partial,
    };
    set({ rowsById: { ...state.rowsById, [rowId]: row }, rowOrder: [...state.rowOrder, rowId] });
    return rowId;
  },

  patchRow(rowId: string, patch: Partial<DraftRow>) {
    const existing = state.rowsById[rowId];
    if (!existing) return;
    set({ rowsById: { ...state.rowsById, [rowId]: { ...existing, ...patch } } });
  },

  removeRow(rowId: string) {
    const next = { ...state.rowsById };
    delete next[rowId];
    set({ rowsById: next, rowOrder: state.rowOrder.filter((id) => id !== rowId) });
  },

  /**
   * Adds every common ("*") material, SKIPPING any already present by
   * materialId -- matching v2, so pressing it twice does not duplicate.
   */
  addCommon(
    materials: Array<{ id: string; name: string; base_cost: number; base_qty: number; supplier?: string | null }>,
  ) {
    const present = new Set(draft.rows().map((r) => r.materialId).filter(Boolean));
    const toAdd = materials.filter((m) => !present.has(String(m.id)));
    if (!toAdd.length) return 0;

    const rowsById = { ...state.rowsById };
    const rowOrder = [...state.rowOrder];
    for (const m of toAdd) {
      const rowId = uid();
      rowsById[rowId] = {
        rowId,
        materialId: String(m.id),
        name: m.name,
        base_cost: String(m.base_cost),
        base_qty: String(m.base_qty),
        used_qty: "1",
        supplier: m.supplier ?? null,
      };
      rowOrder.push(rowId);
    }
    set({ rowsById, rowOrder });
    return toAdd.length;
  },

  /**
   * True when there is anything worth protecting. Same rule as v2:
   * any rows, or a name that is no longer the placeholder.
   */
  isDirty(): boolean {
    return state.rowOrder.length > 0 || (!!state.name && state.name !== INITIAL.name);
  },

  /**
   * Loads a saved product. Unlike v2 -- which reset tax, fees, profit and
   * sale price to defaults -- this restores the product's own snapshot, so
   * reopening shows what it was actually priced with. Signed off as a
   * deliberate behaviour change.
   */
  loadFromProduct(p: WireProduct) {
    const rowsById: Record<string, DraftRow> = {};
    const rowOrder: string[] = [];
    for (const m of p.materials ?? []) {
      const rowId = uid();
      rowsById[rowId] = {
        rowId,
        materialId: m.material_id != null ? String(m.material_id) : null,
        name: m.name ?? "Material",
        base_cost: String(m.base_cost ?? 0),
        base_qty: String(m.base_qty ?? 1),
        used_qty: String(m.used_qty ?? 0),
        supplier: m.supplier ?? null,
      };
      rowOrder.push(rowId);
    }
    state = {
      activeProductId: String(p.id),
      name: p.name ?? "Untitled Product",
      notes: p.notes ?? "",
      workedHours: String(p.worked_hours ?? 0),
      laborRate: String(p.labor_rate ?? INITIAL.laborRate),
      taxPercent: String(p.tax_percent ?? INITIAL.taxPercent),
      salePrice: String(p.sale_price ?? 0),
      profitPercent: String(p.profit_percent ?? INITIAL.profitPercent),
      fees: p.fees ?? INITIAL.fees,
      pricingMode: p.pricing_mode ?? "percent",
      materialMultiplier: String(p.material_multiplier ?? 1),
      laborMultiplier: String(p.labor_multiplier ?? 1),
      rowsById,
      rowOrder,
      savedSignature: null,
    };
    // A freshly loaded product is, by definition, already saved.
    state.savedSignature = signatureOf(state);
    emit();
  },

  /** True when the draft is bound to a product and matches what was saved. */
  isUnchangedSinceSave(): boolean {
    return !!state.activeProductId && state.savedSignature === signatureOf(state);
  },

  /** Record that the current draft is now what is stored. */
  markSaved(productId: string, name: string) {
    state = { ...state, activeProductId: productId, name };
    state.savedSignature = signatureOf(state);
    emit();
  },

  /** Full reset, including detaching from any saved product. */
  clear() {
    state = { ...INITIAL, rowsById: {}, rowOrder: [] };
    emit();
  },

  /** Replaces the draft wholesale (used by Import Draft). */
  replace(next: Partial<DraftState>) {
    // An imported file is never assumed to match what is stored.
    state = { ...INITIAL, ...next, savedSignature: null };
    emit();
  },

  /** Applies server defaults to a pristine draft only -- never clobbers work. */
  applyDefaults(d: {
    laborRate: number;
    taxPercent: number;
    profitPercent: number;
    fees: Fee[];
    pricingMode: PricingMode;
    materialMultiplier: number;
    laborMultiplier: number;
  }) {
    if (draft.isDirty() || state.activeProductId) return;
    set({
      laborRate: String(d.laborRate),
      taxPercent: String(d.taxPercent),
      profitPercent: String(d.profitPercent),
      fees: d.fees,
      pricingMode: d.pricingMode,
      materialMultiplier: String(d.materialMultiplier),
      laborMultiplier: String(d.laborMultiplier),
    });
  },

  /**
   * Keeps an UNSAVED draft's tax and fees equal to current Settings. Neither
   * is editable on the calculator, so there is no user work to protect --
   * and a draft started before a Settings change would otherwise keep
   * showing the old rate. A draft bound to a saved product is left alone:
   * that product keeps what it was priced with (see TotalsCard's notice).
   */
  syncTaxAndFees(current: { taxPercent: number; fees: Fee[] }) {
    if (state.activeProductId) return;
    const tax = String(current.taxPercent);
    if (tax === state.taxPercent && sameFees(current.fees, state.fees)) return;
    set({ taxPercent: tax, fees: current.fees });
  },

  /** Explicit opt-in for a saved product: reprice with today's tax and fees. */
  useCurrentTaxAndFees(current: { taxPercent: number; fees: Fee[] }) {
    set({ taxPercent: String(current.taxPercent), fees: current.fees });
  },

  /**
   * Switches pricing rule. Leaving multiplier mode carries its price over as
   * a typed price, so the number on screen does not jump. Entering it from a
   * product that never had a multiplier (stored as 1) starts at the Settings
   * default rather than "×1", which would price at cost.
   */
  setPricingMode(mode: PricingMode, defaultMaterialMultiplier = 3) {
    if (mode === state.pricingMode) return;
    if (mode === "percent") {
      const { salePrice, profitPercent } = effectivePricing(state);
      set({ pricingMode: mode, salePrice: String(salePrice), profitPercent: String(profitPercent) });
    } else {
      const start =
        toMultiplier(state.materialMultiplier) === 1
          ? String(defaultMaterialMultiplier)
          : state.materialMultiplier;
      set({ pricingMode: mode, materialMultiplier: start });
    }
  },
};

export function useDraft(): DraftState {
  return useSyncExternalStore(draft.subscribe, draft.get, draft.get);
}
