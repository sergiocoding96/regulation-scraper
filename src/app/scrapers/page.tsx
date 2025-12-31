import { Header } from "@/components/layout";
import { ScraperPanel, ScrapeCalendar } from "@/components/scrapers";

export default function ScrapersPage() {
  return (
    <div className="flex flex-col h-full">
      <Header
        title="Scrapers"
        description="Manage and run regulatory document scrapers"
      />
      <div className="flex-1 p-6 space-y-6">
        <ScrapeCalendar />
        <ScraperPanel />
      </div>
    </div>
  );
}
