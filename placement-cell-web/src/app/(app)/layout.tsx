import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell/app-shell";
import { requireSignedInPage } from "@/server/guards/page";

export default async function AuthenticatedLayout({
  children,
}: {
  children: ReactNode;
}) {
  const context = await requireSignedInPage();

  return <AppShell context={context}>{children}</AppShell>;
}
