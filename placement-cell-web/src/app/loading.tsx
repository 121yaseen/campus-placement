import { LoadingScreen } from "@/components/ui/loading-screen";

export default function Loading() {
  return (
    <LoadingScreen
      badge="Loading"
      title="Opening Placement Cell"
      description="We’re loading the next page, role context, and the latest placement data."
    />
  );
}
