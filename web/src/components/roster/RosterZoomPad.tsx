/** Крестовина зума: ↑↓ — высота строк, ←→ — ширина дней. */
export function RosterZoomPad({
  onLaneZoom,
  onDayZoom,
}: {
  onLaneZoom: (dir: 1 | -1) => void;
  onDayZoom: (dir: 1 | -1) => void;
}) {
  return (
    <div className="roster-zoom-pad" role="group" aria-label="Масштаб сроста">
      <button
        type="button"
        className="roster-zoom-btn"
        aria-label="Выше строки"
        title="Вертикальный зум +"
        onClick={() => onLaneZoom(1)}
      >
        ↑
      </button>
      <div className="roster-zoom-pad-row">
        <button
          type="button"
          className="roster-zoom-btn"
          aria-label="Больше дней"
          title="Горизонтальный зум −"
          onClick={() => onDayZoom(-1)}
        >
          ←
        </button>
        <button
          type="button"
          className="roster-zoom-btn"
          aria-label="Шире дни"
          title="Горизонтальный зум +"
          onClick={() => onDayZoom(1)}
        >
          →
        </button>
      </div>
      <button
        type="button"
        className="roster-zoom-btn"
        aria-label="Ниже строки"
        title="Вертикальный зум −"
        onClick={() => onLaneZoom(-1)}
      >
        ↓
      </button>
    </div>
  );
}
