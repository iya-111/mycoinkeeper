import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import initializeSQLite from "@sqlite.org/sqlite-wasm";
import {
  createExpenses, insertExpense, listExpenses, parseAmount, totalExpenses,
} from "../dist/operations.js";

test("ParseAmountAcceptsRublesAndKopecks", () => {
  assert.equal(parseAmount("850,9"), 85090);
  assert.equal(parseAmount(" 0.01 "), 1);
  assert.equal(parseAmount("999999.99"), 99999999);
});

test("SQLiteWasmWritesAndReadsAnExpense", async () => {
  const sqlite = await initializeSQLite();
  const database = new sqlite.oo1.DB(":memory:");
  try {
    database.exec(createExpenses);
    database.exec(insertExpense, { bind: [12345] });
    assert.equal(database.selectValue(totalExpenses), 12345);
    assert.deepEqual(database.selectObjects(listExpenses).map(({ id, amount }) => ({ id, amount })),
      [{ id: 1, amount: 12345 }]);
  } finally {
    database.close();
  }
});

test("ParseAmountRejectsInvalidAndOutOfRangeInput", () => {
  for (const value of ["", "0.00", "-1", "1.001", "1000000", "1e3", "1 000", "null"]) {
    assert.equal(parseAmount(value), undefined, value);
  }
});

test("ReopeningSQLitePreservesExpensesAndExactTotal", (context) => {
  const directory = mkdtempSync(join(tmpdir(), "mycoinkeeper-"));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "test.sqlite");
  const database = new DatabaseSync(path);
  try {
    database.exec(createExpenses);
    assert.equal(database.prepare(totalExpenses).get()["COALESCE(SUM(amount), 0)"], 0);
    const insert = database.prepare(insertExpense);
    insert.run(10);
    insert.run(20);
    assert.throws(() => insert.run(0), /CHECK constraint failed/);
  } finally {
    database.close();
  }

  const reopened = new DatabaseSync(path);
  try {
    const rows = reopened.prepare(listExpenses).all();
    assert.deepEqual(rows.map((row) => row.amount), [20, 10]);
    assert.equal(reopened.prepare(totalExpenses).get()["COALESCE(SUM(amount), 0)"], 30);
  } finally {
    reopened.close();
  }
});
