import { Header } from "@/components/layout";
import {
  StatsCards,
  TopOpportunities,
  ScraperStatus,
  UpcomingDeadlines,
} from "@/components/dashboard";

export default function Dashboard() {
  return (
    <div className="flex flex-col h-full">
      <Header
        title="Dashboard"
        description="Monitor regulatory opportunities and scraper status"
      />
      <div className="flex-1 p-6 space-y-6">
        {/* Stats Cards */}
        <StatsCards />

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Top Opportunities */}
          <TopOpportunities />

          {/* Scraper Status */}
          <ScraperStatus />
        </div>

        {/* Upcoming Deadlines */}
        <UpcomingDeadlines />
      </div>
    </div>
  );
}
