type Point = { x: number; y: number };

export function directionalNeighbor<T>(
  items: readonly T[],
  origin: Point,
  key: string,
  pointOf: (item: T) => Point,
) {
  let nearest: T | undefined;
  let distance = Infinity;
  for (const item of items) {
    const point = pointOf(item);
    const x = point.x - origin.x;
    const y = point.y - origin.y;
    const forward =
      key === "ArrowLeft"
        ? -x
        : key === "ArrowRight"
          ? x
          : key === "ArrowUp"
            ? -y
            : key === "ArrowDown"
              ? y
              : 0;
    const length = Math.hypot(x, y);
    if (forward > 0 && length < distance) {
      nearest = item;
      distance = length;
    }
  }
  return nearest;
}

export function rowNeighbor(
  row: HTMLButtonElement,
  selector: string,
  key: string,
) {
  if (key !== "ArrowUp" && key !== "ArrowDown") return;
  const list = row.closest("[data-keyboard-list]");
  const rows = Array.from(
    list?.querySelectorAll<HTMLButtonElement>(selector) ?? [],
  ).filter((button) => !button.disabled && button.getClientRects().length);
  return rows[rows.indexOf(row) + (key === "ArrowUp" ? -1 : 1)];
}
