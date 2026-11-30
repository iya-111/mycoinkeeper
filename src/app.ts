import { parseAmount, type Request, type Response, type Snapshot } from "./operations.js";

const form = document.querySelector<HTMLFormElement>("#expense-form")!;
const amount = document.querySelector<HTMLInputElement>("#amount")!;
const save = document.querySelector<HTMLButtonElement>("#save")!;
const check = document.querySelector<HTMLButtonElement>("#check")!;
const apply = document.querySelector<HTMLButtonElement>("#apply")!;
const operation = document.querySelector("#operation")!;
const database = document.querySelector("#database")!;
const offline = document.querySelector("#offline")!;
const total = document.querySelector("#total")!;
const expenses = document.querySelector("#expenses")!;
const empty = document.querySelector<HTMLElement>("#empty")!;
const currency = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" });
let saving = false;

function showSnapshot(snapshot: Snapshot): void {
  database.textContent = `SQLite ${snapshot.sqliteVersion} · OPFS`;
  total.textContent = currency.format(snapshot.total / 100);
  empty.hidden = snapshot.expenses.length > 0;
  expenses.replaceChildren(...snapshot.expenses.map((expense) => {
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = `Расход №${expense.id}`;
    item.append(label, currency.format(expense.amount / 100));
    return item;
  }));
}

function startDatabase(): Worker {
  const worker = new Worker(new URL("./database-worker.js", import.meta.url), { type: "module" });

  worker.addEventListener("error", () => {
    database.textContent = "Не удалось запустить модуль SQLite.";
    amount.disabled = save.disabled = true;
  });
  worker.addEventListener("message", ({ data }: MessageEvent<Response>) => {
    if ("error" in data) {
      if (saving) {
        operation.textContent = `Не удалось записать расход. ${data.error}`;
        save.disabled = false;
      } else {
        database.textContent = `SQLite / OPFS недоступны. ${data.error}`;
      }
      saving = false;
      return;
    }

    showSnapshot(data.snapshot);
    if (saving) {
      form.reset();
      operation.textContent = "Расход записан.";
    }
    saving = false;
    amount.disabled = save.disabled = false;
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (save.disabled) return;

    const value = parseAmount(amount.value);
    if (value === undefined) {
      operation.textContent = "Введи сумму от 0,01 до 999 999,99 ₽ без пробелов.";
      amount.focus();
      return;
    }

    saving = true;
    save.disabled = true;
    const request: Request = { action: "add", amount: value };
    worker.postMessage(request);
  });
  worker.postMessage({ action: "read" } satisfies Request);
  return worker;
}

async function startOffline(databaseWorker?: Worker): Promise<void> {
  if (!("serviceWorker" in navigator)) {
    offline.textContent = "Service Worker недоступен. Открой приложение по HTTPS.";
    return;
  }

  let hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) {
      databaseWorker?.terminate();
      location.reload();
      return;
    }
    hadController = true;
    offline.textContent = "Файлы приложения готовы для запуска офлайн.";
  });

  const registration = await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
  function showWaiting(): void {
    apply.hidden = !registration.waiting;
    if (registration.waiting) offline.textContent = "Готова новая сборка.";
  }

  function trackInstallation(worker: ServiceWorker): void {
    worker.addEventListener("statechange", () => {
      if (worker.state === "installed") showWaiting();
      if (worker.state === "redundant") offline.textContent = "Не удалось сохранить файлы сборки.";
    });
  }

  if (registration.installing) trackInstallation(registration.installing);
  registration.addEventListener("updatefound", () => {
    if (registration.installing) trackInstallation(registration.installing);
  });

  if (navigator.serviceWorker.controller) offline.textContent = "Файлы приложения готовы для запуска офлайн.";
  showWaiting();
  check.disabled = false;
  check.addEventListener("click", async () => {
    check.disabled = true;
    try {
      offline.textContent = "Проверяем обновление…";
      await registration.update();
      offline.textContent = registration.installing ? "Сохраняем новую сборку…"
        : navigator.serviceWorker.controller ? "Файлы приложения готовы для запуска офлайн."
        : "Подготавливаем офлайн-режим…";
      showWaiting();
    } catch {
      offline.textContent = "Проверка обновления не удалась. Проверь доступ к HTTPS-адресу.";
    } finally {
      check.disabled = false;
    }
  });
  apply.addEventListener("click", () => {
    if (saving) {
      offline.textContent = "Дождись завершения записи перед обновлением.";
      return;
    }
    registration.waiting?.postMessage("activate-release");
  });
}

document.querySelector("#version")!.textContent = "__APP_VERSION__";
const standalone = matchMedia("(display-mode: standalone)").matches
  || (navigator as Navigator & { standalone?: boolean }).standalone === true;
document.querySelector("#mode")!.textContent = standalone
  ? "Запущено с домашнего экрана." : "Открыто в браузере.";
let databaseWorker: Worker | undefined;
try {
  databaseWorker = startDatabase();
} catch (error) {
  database.textContent = `Не удалось создать Web Worker. ${String(error)}`;
}
void startOffline(databaseWorker).catch((error: unknown) => {
  offline.textContent = `Офлайн-режим недоступен. ${String(error)}`;
});
