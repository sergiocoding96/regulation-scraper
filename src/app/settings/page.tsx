import { Header } from "@/components/layout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Key, Database, Brain, Globe } from "lucide-react";

export default function SettingsPage() {
  return (
    <div className="flex flex-col h-full">
      <Header title="Settings" description="Configure API keys and preferences" />
      <div className="flex-1 p-6 space-y-6 max-w-3xl">
        {/* API Keys */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Key className="h-5 w-5" />
              API Keys
            </CardTitle>
            <CardDescription>
              Configure external service API keys. Keys are stored as environment
              variables.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium flex items-center gap-2">
                <Brain className="h-4 w-4" />
                Gemini API Key
              </label>
              <div className="flex gap-2">
                <Input
                  type="password"
                  placeholder="Set in GEMINI_API_KEY env variable"
                  disabled
                />
                <Badge variant="outline">Environment</Badge>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium flex items-center gap-2">
                <Globe className="h-4 w-4" />
                Scrapfly API Key
              </label>
              <div className="flex gap-2">
                <Input
                  type="password"
                  placeholder="Set in SCRAPFLY_API_KEY env variable"
                  disabled
                />
                <Badge variant="outline">Environment</Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Database Status */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <Database className="h-5 w-5" />
              Database
            </CardTitle>
            <CardDescription>Supabase PostgreSQL connection status</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Connection Status</p>
                <p className="text-xs text-muted-foreground">
                  Database tables: documents, opportunities, supplier_matches,
                  scraper_runs, classification_logs
                </p>
              </div>
              <Badge className="bg-green-100 text-green-800" variant="secondary">
                Configured
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Classification Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Classification Settings</CardTitle>
            <CardDescription>
              Configure AI classification thresholds
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  Opportunity Threshold
                </label>
                <Input type="number" defaultValue="0.7" step="0.1" min="0" max="1" />
                <p className="text-xs text-muted-foreground">
                  Minimum confidence to classify as opportunity
                </p>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Review Threshold</label>
                <Input type="number" defaultValue="0.4" step="0.1" min="0" max="1" />
                <p className="text-xs text-muted-foreground">
                  Minimum confidence for manual review
                </p>
              </div>
            </div>
            <Button className="w-full">Save Settings</Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
