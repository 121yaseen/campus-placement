const defaultAppUrl = "http://localhost:3000";
const defaultPostHogHost = "https://eu.posthog.com";

export const publicEnv = {
  NEXT_PUBLIC_APP_URL:
    process.env.NEXT_PUBLIC_APP_URL?.trim() || defaultAppUrl,
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim() || "",
  NEXT_PUBLIC_POSTHOG_HOST:
    process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || defaultPostHogHost,
} as const;
