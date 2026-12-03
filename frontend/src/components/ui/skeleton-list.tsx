export default function SkeletonList({ rows }: { rows: number }) {
  return (
    <ul className="sk-card" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="sk-row">
          <span className="sk-icon" />
          <span className="sk-lines">
            <span className="sk-line" style={{ width: `${72 - (index % 3) * 12}%` }} />
            <span className="sk-line thin" style={{ width: `${92 - (index % 4) * 9}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}