import { Suspense } from "react";
import { DashboardContent } from "@/components/DashboardContent";

export default function HomePage() {
  return (
    <Suspense>
      <DashboardContent />
    </Suspense>
  );
}
