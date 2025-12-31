import { Header } from "@/components/layout";
import { OpportunityList } from "@/components/opportunities";

export default function OpportunitiesPage() {
  return (
    <div className="flex flex-col h-full">
      <Header
        title="Opportunities"
        description="AI-classified product mandate opportunities"
      />
      <div className="flex-1 p-6">
        <OpportunityList />
      </div>
    </div>
  );
}
