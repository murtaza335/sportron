import logo from './logo.png';

/** The permanent Sportron mark. Shown on every page, for every organization. */
export function Mark({ corner }: { corner?: boolean }) {
  return (
    <span className={`mark${corner ? ' mark-corner' : ''}`} aria-label="Sportron">
      <img src={logo} alt="" />
      Sportron
    </span>
  );
}
