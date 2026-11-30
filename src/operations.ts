export interface Expense {
  id: number;
  amount: number;
}

export interface Snapshot {
  expenses: Expense[];
  total: number;
  sqliteVersion: string;
}

export type Request = { action: "read" } | { action: "add"; amount: number };
export type Response = { snapshot: Snapshot } | { error: string };

export const createExpenses = `
  CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY,
    amount INTEGER NOT NULL CHECK (amount BETWEEN 1 AND 99999999)
  ) STRICT
`;
export const insertExpense = "INSERT INTO expenses (amount) VALUES (?)";
export const listExpenses = "SELECT id, amount FROM expenses ORDER BY id DESC LIMIT 10";
export const totalExpenses = "SELECT COALESCE(SUM(amount), 0) FROM expenses";

export function parseAmount(value: string): number | undefined {
  const match = /^(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return undefined;

  const amount = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return amount > 0 ? amount : undefined;
}
