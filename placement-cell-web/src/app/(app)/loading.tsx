import { LoadingScreen } from "@/components/ui/loading-screen";

export default function Loading() {
  return (
    <LoadingScreen
      badge="Loading workspace"
      title="Updating your dashboard"
      description="Pulling the latest tenant data, reports, and activity before rendering the next screen."
    />
  );
}
