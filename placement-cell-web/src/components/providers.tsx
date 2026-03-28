"use client";

import type { ReactNode } from "react";
import { PostHogProviderCore } from "@/components/posthog-provider-core";

type ProvidersProps = {
  children: ReactNode;
};

export function Providers({ children }: ProvidersProps) {
  return <PostHogProviderCore>{children}</PostHogProviderCore>;
}
