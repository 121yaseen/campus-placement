type LoadingScreenProps = {
  badge?: string;
  title?: string;
  description?: string;
};

export function LoadingScreen({
  badge = "Loading",
  title = "Preparing your workspace",
  description = "Fetching the latest placement data and getting the next screen ready.",
}: LoadingScreenProps) {
  return (
    <main className="mx-auto flex min-h-screen max-w-6xl items-center justify-center px-6 py-12">
      <div className="glass-panel w-full max-w-3xl rounded-[32px] border border-[var(--line)] p-8 sm:p-10">
        <div className="space-y-6">
          <div className="inline-flex rounded-full border border-[var(--line)] bg-white/75 px-4 py-2 text-xs font-semibold uppercase tracking-[0.22em] text-[var(--ink-2)]">
            {badge}
          </div>

          <div className="space-y-3">
            <div className="font-display text-4xl font-semibold tracking-tight">
              {title}
            </div>
            <p className="max-w-2xl text-sm leading-7 text-[var(--ink-2)]">
              {description}
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-[1.3fr_0.7fr]">
            <div className="rounded-[28px] border border-[var(--line)] bg-white/80 p-6">
              <div className="space-y-3 animate-pulse">
                <div className="h-4 w-32 rounded-full bg-[var(--surface-2)]" />
                <div className="h-10 w-4/5 rounded-2xl bg-[var(--surface-2)]" />
                <div className="h-4 w-full rounded-full bg-[var(--surface-2)]" />
                <div className="h-4 w-2/3 rounded-full bg-[var(--surface-2)]" />
              </div>
            </div>
            <div className="rounded-[28px] border border-[var(--line)] bg-white/80 p-6">
              <div className="space-y-3 animate-pulse">
                <div className="h-4 w-24 rounded-full bg-[var(--surface-2)]" />
                <div className="h-20 w-full rounded-[24px] bg-[var(--surface-2)]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
