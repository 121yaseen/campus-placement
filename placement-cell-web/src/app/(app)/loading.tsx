export default function Loading() {
  return (
    <div className="space-y-6 animate-pulse">
      <div>
        <div className="h-6 w-32 rounded-full bg-[var(--line)]/50" />
        <div className="mt-3 h-10 w-3/4 max-w-md rounded-xl bg-[var(--line)]/50" />
        <div className="mt-2 h-4 w-1/2 max-w-sm rounded-lg bg-[var(--line)]/30" />
      </div>
      <div className="grid gap-6 md:grid-cols-3">
        <div className="h-32 rounded-[24px] bg-[var(--line)]/30" />
        <div className="h-32 rounded-[24px] bg-[var(--line)]/30" />
        <div className="h-32 rounded-[24px] bg-[var(--line)]/30" />
      </div>
      <div className="h-64 rounded-[28px] bg-[var(--line)]/30" />
      <div className="grid gap-6 md:grid-cols-2">
        <div className="h-48 rounded-[28px] bg-[var(--line)]/30" />
        <div className="h-48 rounded-[28px] bg-[var(--line)]/30" />
      </div>
    </div>
  );
}
