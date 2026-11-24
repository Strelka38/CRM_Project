/**
 * Состояние экранов на время открытой вкладки.
 * Живёт при переходах по разделам и пропадает при полном обновлении страницы.
 */
const memory = new Map<string, unknown>();

export function hasViewMemory(key: string): boolean {
  return memory.has(key);
}

export function readViewMemory<T>(key: string): T | undefined {
  return memory.has(key) ? (memory.get(key) as T) : undefined;
}

export function writeViewMemory<T>(key: string, value: T): void {
  memory.set(key, value);
}
