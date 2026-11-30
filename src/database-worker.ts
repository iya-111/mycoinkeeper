import {
  createExpenses, insertExpense, listExpenses, totalExpenses,
  type Request, type Response, type Snapshot,
} from "./operations.js";

const worker = self as unknown as DedicatedWorkerGlobalScope;
const directory = ".mycoinkeeper-pwa-test";

async function loadSQLite() {
  const moduleUrl = new URL("./sqlite/index.mjs", import.meta.url);
  const { default: initialize }: typeof import("@sqlite.org/sqlite-wasm") =
    await import(moduleUrl.href);
  return initialize();
}

const sqliteReady = loadSQLite();
void sqliteReady.catch(() => {
  // Об ошибке загрузки сообщаем интерфейсу в ответ на запрос.
});

async function acquirePool(sqlite: Awaited<typeof sqliteReady>) {
  for (let attempt = 0; ; attempt++) {
    try {
      const options = {
        directory,
        // Не удаляем файлы, если предыдущая версия ещё удерживает OPFS.
        preserveOnInitFailure: true,
        // Параметр поддерживается SQLite WASM 3.54.1, но отсутствует в его типах.
        forceReinitIfPreviouslyFailed: true,
      };
      const pool = await sqlite.installOpfsSAHPoolVfs(options);
      return await pool.unpauseVfs();
    } catch (error) {
      if (!(error instanceof Error) || !/createSyncAccessHandle|Access Handles/i.test(error.message)) {
        throw error;
      }
      if (attempt === 5) {
        throw new Error("База занята. Закрой другие вкладки MyCoinKeeper и перезагрузи эту.");
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

async function execute(request: Request): Promise<Snapshot> {
  const sqlite = await sqliteReady;
  const pool = await acquirePool(sqlite);
  try {
    const database = new pool.OpfsSAHPoolDb("/smoke-test.sqlite3");
    try {
      database.exec(createExpenses);
      if (request.action === "add") database.exec(insertExpense, { bind: [request.amount] });
      return {
        expenses: database.selectObjects(listExpenses).map(({ id, amount }) => ({
          id: Number(id),
          amount: Number(amount),
        })),
        total: Number(database.selectValue(totalExpenses)),
        sqliteVersion: sqlite.version.libVersion,
      };
    } finally {
      database.close();
    }
  } finally {
    pool.pauseVfs();
  }
}

worker.addEventListener("message", async ({ data }: MessageEvent<Request>) => {
  let response: Response;
  try {
    // SAH Pool открывается эксклюзивно. Вкладки одного адреса работают по очереди.
    const snapshot = await worker.navigator.locks.request(directory, () => execute(data));
    response = { snapshot };
  } catch (error) {
    response = { error: error instanceof Error ? error.message : String(error) };
  }
  worker.postMessage(response);
});
