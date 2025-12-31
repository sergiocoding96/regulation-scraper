import { Header } from "@/components/layout";
import { DocumentList } from "@/components/documents";

export default function DocumentsPage() {
  return (
    <div className="flex flex-col h-full">
      <Header
        title="Documents"
        description="Browse and classify scraped regulatory documents"
      />
      <div className="flex-1 p-6">
        <DocumentList />
      </div>
    </div>
  );
}
