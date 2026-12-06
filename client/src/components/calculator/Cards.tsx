/**
 * Labor, Totals and Profits.
 *
 * All copy is carried over VERBATIM from v2 -- including the Spanish subtitle
 * "Costos del producto sin profit**" and the em-dash in the Profits subtitle.
 * The operator set this wording; it is data to migrate, not text to rewrite.
 *
 * The Profits two-way sync reproduces v2's ProfitsCard exactly, round2 and
 * all: typing a percent derives the price, typing a price derives the percent,
 * and while the stored sale price is 0 the displayed price is derived but not
 * persisted.
 */
import { Card } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { draft, sameFees, type DraftState } from "@/lib/draft";
import { money, round2, toNumber } from "@shared/money";
import { formatDuration } from "@shared/duration";
import { laborCost } from "@shared/costMath";
import { DurationInput } from "./DurationInput";
import type { Totals, PricingMode, Fee } from "@shared/types";
import { impliedProfitPercent, multiplierSalePrice, toMultiplier } from "@shared/pricing";
import { cn } from "@/lib/utils";

export function LaborCard({ state }: { state: DraftState }) {
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold">Labor</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">Optional: worked hours and labor rate</p>
      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="worked-hours">Worked Hours</Label>
          <DurationInput
            id="worked-hours"
            value={state.workedHours}
            onChange={(v) => draft.setField("workedHours", v)}
          />
          {toNumber(state.workedHours) > 0 ? (
            <p className="text-xs text-muted-foreground tabular">
              {formatDuration(state.workedHours)} × {money(state.laborRate)}/hr ={" "}
              {money(laborCost(state.workedHours, state.laborRate))}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="labor-rate">Labor Rate (per hour)</Label>
          <NumericInput
            id="labor-rate"
            value={state.laborRate}
            onChange={(e) => draft.setField("laborRate", e.target.value)}
          />
        </div>
      </div>
    </Card>
  );
}

function Line({
  label,
  value,
  strong,
  underline,
}: {
  label: string;
  value: string;
  strong?: boolean;
  underline?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className={cn("text-sm", strong ? "font-semibold" : "text-muted-foreground")}>
        {label}
      </span>
      <span className={cn("text-sm tabular", strong && "font-semibold", underline && "underline")}>
        {value}
      </span>
    </div>
  );
}

const feePercent = (fees: Fee[]) =>
  round2(fees.reduce((a, f) => a + toNumber(f.percentage), 0));

/** "11.5% tax, no fees" -- for the saved-vs-current notice. */
const describeTaxAndFees = (tax: unknown, fees: Fee[]) =>
  `${toNumber(tax)}% tax, ${fees.length ? `${feePercent(fees)}% fees` : "no fees"}`;

export function TotalsCard({
  state,
  totals,
  current,
}: {
  state: DraftState;
  totals: Totals;
  /** Current Settings tax and fees; null while Settings load. */
  current: { taxPercent: number; fees: Fee[] } | null;
}) {
  const feePct = feePercent(state.fees);
  // A saved product keeps the tax and fees it was priced with. Say so when
  // they differ from Settings, rather than silently showing an old rate.
  const outdated =
    !!state.activeProductId &&
    !!current &&
    (toNumber(state.taxPercent) !== toNumber(current.taxPercent) ||
      !sameFees(state.fees, current.fees));

  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold">Totals</h3>
      {/* Verbatim from v2. Do not translate or "fix" the trailing asterisks. */}
      <p className="mt-0.5 text-xs text-muted-foreground">Costos del producto sin profit**</p>
      <div className="mt-4 flex flex-col gap-2">
        <Line label="Materials" value={money(totals.materials)} />
        <Line label="Labor" value={money(totals.labor)} />
        <div className="mt-1 border-t border-card-border pt-2">
          <Line label="Sub-Total" value={money(totals.subTotal)} strong />
        </div>
        {state.fees.length > 0 ? (
          <Line label={`Product Fees (${feePct}%)`} value={money(totals.productFees)} strong />
        ) : null}
        <Line label={`Tax (${toNumber(state.taxPercent)}%)`} value={money(totals.tax)} strong />
        <Line label="Total" value={money(totals.total)} strong underline />
      </div>
      {outdated && current ? (
        <div className="mt-4 rounded-md border border-warning-border bg-warning-muted px-3 py-2 text-xs">
          <p>
            Saved with {describeTaxAndFees(state.taxPercent, state.fees)}. Settings now:{" "}
            {describeTaxAndFees(current.taxPercent, current.fees)}.
          </p>
          <button
            type="button"
            className="mt-1.5 font-medium underline underline-offset-2"
            onClick={() => draft.useCurrentTaxAndFees(current)}
          >
            Use current settings
          </button>
        </div>
      ) : null}
    </Card>
  );
}

/** Switches between the two pricing rules. Shared by the calculator and Settings. */
export function PricingModeToggle({
  value,
  onChange,
}: {
  value: PricingMode;
  onChange: (m: PricingMode) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Pricing rule" className="flex gap-1.5">
      {(
        [
          ["multiplier", "Multiplier"],
          ["percent", "% markup"],
        ] as const
      ).map(([mode, label]) => (
        <button
          key={mode}
          type="button"
          role="radio"
          aria-checked={value === mode}
          onClick={() => onChange(mode)}
          className={cn(
            "flex-1 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors",
            value === mode ? "border-primary bg-primary/10" : "border-border hover:bg-accent",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function MultiplierProfits({ state, totals }: { state: DraftState; totals: Totals }) {
  const cost = round2(toNumber(totals.total));
  const m = toMultiplier(state.materialMultiplier);
  // Labor's multiplier is hidden for now; a stored value still applies.
  const l = toMultiplier(state.laborMultiplier);
  const price = multiplierSalePrice(totals, m, l);
  const profitAmt = round2(price - cost);
  const materialsExtra = round2(totals.materials * (m - 1));
  const laborExtra = round2(totals.labor * (l - 1));

  return (
    <>
      <div className="mt-4 flex flex-col gap-1.5">
        <Label htmlFor="material-mult">Materials ×</Label>
        <NumericInput
          id="material-mult"
          value={state.materialMultiplier}
          onChange={(e) => draft.setField("materialMultiplier", e.target.value)}
          placeholder="3"
        />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-card-border pt-3">
        <div>
          <div className="section-label">Cost</div>
          <div className="mt-1 text-sm font-semibold tabular">{money(cost)}</div>
        </div>
        <div className="text-center">
          <div className="section-label">Price</div>
          <div className="mt-1 text-sm font-semibold tabular">{money(price)}</div>
        </div>
        <div className="text-right">
          <div className="section-label">Profit</div>
          <div
            className={cn(
              "mt-1 text-sm font-semibold tabular",
              profitAmt < 0 ? "text-destructive" : "text-success",
            )}
          >
            {money(profitAmt)}
          </div>
        </div>
      </div>

      {/* The formula with this product's numbers, so the price is never a
          mystery. Phrased as "cost plus the markups" rather than summing the
          Totals lines, because those are rounded separately and can be a
          cent off the Total (a frozen quirk of costMath). */}
      <p className="mt-3 text-xs text-muted-foreground tabular">
        {money(cost)} cost (tax &amp; fees included)
        {m !== 1 ? ` + ${money(materialsExtra)} for materials ×${m}` : ""}
        {l !== 1 ? ` + ${money(laborExtra)} for labor ×${l}` : ""} = {money(price)}.
        {cost > 0 && price > 0
          ? ` That is a ${impliedProfitPercent(cost, price)}% markup; you keep ${round2((profitAmt / price) * 100)}% of the sale.`
          : ""}
      </p>
    </>
  );
}

export function ProfitsCard({
  state,
  totals,
  markupEnabled,
  defaultMaterialMultiplier,
}: {
  state: DraftState;
  totals: Totals;
  /** Settings: offer % markup at all. */
  markupEnabled: boolean;
  /** Settings default, used when an older product switches to multiplier. */
  defaultMaterialMultiplier: number;
}) {
  // With markup switched off there is one rule and no switch -- except for a
  // product already priced by %, which must be able to move to multiplier.
  const showToggle = markupEnabled || state.pricingMode === "percent";
  return (
    <Card className="p-5">
      <h3 className="text-sm font-semibold">Profits</h3>
      <p className="mt-0.5 text-xs text-muted-foreground">
        {state.pricingMode === "multiplier"
          ? "Price = materials × N + labor, tax and fees at cost"
          : "Adjust margin or target price — they stay in sync"}
      </p>
      {showToggle ? (
        <div className="mt-3">
          <PricingModeToggle
            value={state.pricingMode}
            onChange={(m) => draft.setPricingMode(m, defaultMaterialMultiplier)}
          />
        </div>
      ) : null}
      {state.pricingMode === "multiplier" ? (
        <MultiplierProfits state={state} totals={totals} />
      ) : (
        <PercentProfits state={state} totals={totals} />
      )}
    </Card>
  );
}

function PercentProfits({ state, totals }: { state: DraftState; totals: Totals }) {
  // Reproduces ProfitsCard.jsx:12-23 exactly, including its use of round2
  // rather than roundMoney.
  const cost = round2(toNumber(totals.total));
  const pct = toNumber(state.profitPercent);
  const storedPrice = toNumber(state.salePrice);
  const displayPrice = storedPrice === 0 && cost > 0 ? round2(cost * (1 + pct / 100)) : storedPrice;
  const profitAmt = round2(displayPrice - cost);
  const isLoss = cost > 0 && displayPrice > 0 && profitAmt < 0;

  const onPercent = (raw: string) => {
    draft.setField("profitPercent", raw);
    const nextPct = toNumber(raw);
    const nextSale = cost > 0 ? round2(cost * (1 + nextPct / 100)) : 0;
    draft.setField("salePrice", String(nextSale));
  };

  const onPrice = (raw: string) => {
    draft.setField("salePrice", raw);
    const nextSale = toNumber(raw);
    const nextPct = cost > 0 ? round2(((nextSale - cost) / cost) * 100) : 0;
    draft.setField("profitPercent", String(nextPct));
  };

  return (
    <>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="profit-pct">Profit %</Label>
          <NumericInput
            id="profit-pct"
            value={state.profitPercent}
            onChange={(e) => onPercent(e.target.value)}
            placeholder="e.g. 25"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sale-price">Suggested Price</Label>
          <NumericInput
            id="sale-price"
            value={storedPrice === 0 ? String(displayPrice) : state.salePrice}
            onChange={(e) => onPrice(e.target.value)}
            placeholder="e.g. 149.99"
          />
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-card-border pt-3">
        <div>
          <div className="section-label">Product Cost</div>
          <div className="mt-1 text-sm font-semibold tabular">{money(cost)}</div>
        </div>
        <div className="text-right">
          <div className="section-label">Profit</div>
          <div
            className={cn(
              "mt-1 text-sm font-semibold tabular",
              isLoss ? "text-destructive" : "text-success",
            )}
          >
            {money(profitAmt)}
          </div>
        </div>
      </div>

      {/* Markup on cost, not gross margin -- worth stating, since the
          difference is the classic pricing footgun. */}
      {cost > 0 && displayPrice > 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {pct}% markup on {money(cost)} prices at {money(displayPrice)} — you keep{" "}
          {money(profitAmt)}, which is {round2((profitAmt / displayPrice) * 100)}% of the sale.
        </p>
      ) : null}
    </>
  );
}
