export function QueryError({ error }: { error: Error | null | undefined; }) {
  if (!error) return null;
  return <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error.message}</div>;
}
