/** Stand-in for pages built in later tasks (queue, detail, rules, ...). Each later task replaces its route element. */
export function Placeholder({ title }: { title: string }) {
  return (
    <div className="page">
      <h2>{title}</h2>
      <p className="sub">Coming soon.</p>
    </div>
  );
}
