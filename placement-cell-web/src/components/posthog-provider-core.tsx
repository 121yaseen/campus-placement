"use client";

import posthog from "posthog-js";
import { PostHogProvider } from "posthog-js/react";
import { type ReactNode, useEffect } from "react";
import { publicEnv } from "@/lib/env/public";

type PostHogProviderCoreProps = {
  children: ReactNode;
};

export function PostHogProviderCore({
  children,
}: PostHogProviderCoreProps) {
  useEffect(() => {
    if (!publicEnv.NEXT_PUBLIC_POSTHOG_KEY) {
      return;
    }

    posthog.init(publicEnv.NEXT_PUBLIC_POSTHOG_KEY, {
      api_host: "/ingest",
      ui_host: publicEnv.NEXT_PUBLIC_POSTHOG_HOST,
      capture_pageview: false,
      capture_pageleave: true,
      defaults: "2025-05-24",
    });
  }, []);

  return <PostHogProvider client={posthog}>{children}</PostHogProvider>;
}
