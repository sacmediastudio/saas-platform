// Cuentas del cierre de caja, sin base de datos. Todo se suma en centavos y se
// expresa en la moneda principal del negocio.

export type CashLine = { method: "CASH" | "CARD" | "TRANSFER"; amount: number };
export type CashMove = { direction: "IN" | "OUT"; amount: number; currency: string };

const toCents = (n: number) => Math.round(n * 100);
const sumCents = (rows: { amount: number }[]) => rows.reduce((total, r) => total + toCents(r.amount), 0);

/** Pasa a la moneda principal un monto en cada moneda. `rate`: unidades de la segunda por una principal. */
export function inMainCurrency(main: number, secondary: number, rate: number | null): number {
  return (toCents(main) + (rate ? Math.round((secondary * 100) / rate) : 0)) / 100;
}

export function cashTotals(input: {
  openingMain: number;
  openingSecondary: number;
  currency: string;
  rate: number | null;
  payments: CashLine[];
  refunds: CashLine[];
  movements: CashMove[];
}) {
  const { openingMain, openingSecondary, currency, rate, payments, refunds, movements } = input;
  const by = (rows: CashLine[], method: CashLine["method"]) => sumCents(rows.filter((r) => r.method === method));
  // Los movimientos se juntan por moneda antes de convertir, para no acumular redondeos.
  const moved = (direction: CashMove["direction"]) => {
    const rows = movements.filter((m) => m.direction === direction);
    return toCents(inMainCurrency(sumCents(rows.filter((m) => m.currency === currency)) / 100, sumCents(rows.filter((m) => m.currency !== currency)) / 100, rate));
  };

  const opening = toCents(inMainCurrency(openingMain, openingSecondary, rate));
  const cashSales = by(payments, "CASH");
  const cashRefunds = by(refunds, "CASH");
  const paidIn = moved("IN");
  const paidOut = moved("OUT");

  return {
    opening: opening / 100,
    cashSales: cashSales / 100,
    cardSales: by(payments, "CARD") / 100,
    cashRefunds: cashRefunds / 100,
    cardRefunds: by(refunds, "CARD") / 100,
    transferSales: by(payments, "TRANSFER") / 100,
    transferRefunds: by(refunds, "TRANSFER") / 100,
    paidIn: paidIn / 100,
    paidOut: paidOut / 100,
    expected: (opening + cashSales - cashRefunds + paidIn - paidOut) / 100,
  };
}

export type CashTotals = ReturnType<typeof cashTotals>;
