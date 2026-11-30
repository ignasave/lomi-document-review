export function ProgressTrack({
  completed,
  total,
}: {
  completed: number;
  total: number;
}) {
  const percentage = total ? (completed / total) * 100 : 0;
  return (
    <span className="progress-track">
      <i style={{ width: percentage + '%' }} />
    </span>
  );
}
