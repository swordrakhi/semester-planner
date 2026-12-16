import { Dashboard } from "@/components/dashboard/Dashboard";
import { Gate } from "@/components/Gate";

export default function Home() {
  return (
    <Gate>
      <Dashboard />
    </Gate>
  );
}
