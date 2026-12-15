// On-device waiting list for the purchase check. Labels and ready dates only. Never prices.

const KEY = "money-waiting-list";

function storeOf(storage) {
  return storage || (typeof localStorage !== "undefined" ? localStorage : null);
}

export function readWaiting(storage) {
  const store = storeOf(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.label === "string" && typeof item.readyOn === "string")
      .map((item) => ({ id: String(item.id || ""), label: item.label, readyOn: item.readyOn }));
  } catch (_) {
    return [];
  }
}

export function writeWaiting(items, storage) {
  const store = storeOf(storage);
  if (!store) return;
  const safe = items.map((item) => ({ id: item.id, label: item.label, readyOn: item.readyOn }));
  store.setItem(KEY, JSON.stringify(safe));
}

export function addWaiting(item, storage) {
  const items = readWaiting(storage);
  items.unshift({ id: item.id, label: item.label, readyOn: item.readyOn });
  writeWaiting(items, storage);
  return items;
}

export function removeWaiting(id, storage) {
  const items = readWaiting(storage).filter((item) => item.id !== id);
  writeWaiting(items, storage);
  return items;
}
