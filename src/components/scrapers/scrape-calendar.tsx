"use client";

import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Calendar, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  eachDayOfInterval,
  startOfYear,
  endOfYear,
  format,
  getDay,
  startOfWeek,
  addDays,
  isToday,
  isFuture,
  subYears,
} from "date-fns";

interface ScrapedDate {
  date: string;
  count: number;
  status: string;
}

interface SourceSummary {
  dates: string[];
  earliest: string | null;
  latest: string | null;
}

type SummaryData = Record<string, SourceSummary>;

const SOURCES = [
  { id: "all", name: "All Sources" },
  { id: "boe", name: "BOE" },
  { id: "eurlex", name: "EUR-Lex" },
];

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function ScrapeCalendar() {
  const [selectedSource, setSelectedSource] = useState("all");
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [scrapedDates, setScrapedDates] = useState<ScrapedDate[]>([]);
  const [summary, setSummary] = useState<SummaryData>({});
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      if (selectedSource === "all") {
        // Fetch summary for all sources
        const res = await fetch("/api/scraped-dates");
        const data = await res.json();
        if (data.success) {
          setSummary(data.summary || {});
          // Combine all dates from all sources
          const allDates: ScrapedDate[] = [];
          for (const [source, info] of Object.entries(data.summary || {}) as [string, SourceSummary][]) {
            for (const date of info.dates) {
              allDates.push({ date, count: 1, status: "success" });
            }
          }
          setScrapedDates(allDates);
        }
      } else {
        // Fetch dates for specific source
        const startDate = `${selectedYear}-01-01`;
        const endDate = `${selectedYear}-12-31`;
        const res = await fetch(
          `/api/scraped-dates?source=${selectedSource}&startDate=${startDate}&endDate=${endDate}`
        );
        const data = await res.json();
        if (data.success) {
          setScrapedDates(data.dates || []);
        }
      }
    } catch (err) {
      console.error("Failed to fetch scraped dates:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedSource, selectedYear]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Generate calendar grid for the year
  const yearStart = startOfYear(new Date(selectedYear, 0, 1));
  const yearEnd = endOfYear(new Date(selectedYear, 0, 1));
  const calendarStart = startOfWeek(yearStart);

  // Get all days from calendar start to year end
  const allDays = eachDayOfInterval({ start: calendarStart, end: yearEnd });

  // Create a Set of scraped date strings for quick lookup
  const scrapedDateSet = new Set(scrapedDates.map((d) => d.date));

  // Create a map for counts
  const dateCountMap = new Map<string, number>();
  for (const d of scrapedDates) {
    const existing = dateCountMap.get(d.date) || 0;
    dateCountMap.set(d.date, existing + d.count);
  }

  // Group days by week
  const weeks: Date[][] = [];
  let currentWeek: Date[] = [];

  for (const day of allDays) {
    currentWeek.push(day);
    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }
  if (currentWeek.length > 0) {
    // Pad the last week
    while (currentWeek.length < 7) {
      currentWeek.push(addDays(currentWeek[currentWeek.length - 1], 1));
    }
    weeks.push(currentWeek);
  }

  // Calculate stats
  const totalScraped = scrapedDateSet.size;
  const daysInYear = selectedYear === new Date().getFullYear()
    ? Math.floor((new Date().getTime() - yearStart.getTime()) / (1000 * 60 * 60 * 24)) + 1
    : 365;
  const coveragePercent = daysInYear > 0 ? Math.round((totalScraped / daysInYear) * 100) : 0;

  const getCellColor = (day: Date): string => {
    const dateStr = format(day, "yyyy-MM-dd");
    const isInYear = day.getFullYear() === selectedYear;

    if (!isInYear) return "bg-transparent";
    if (isFuture(day) && !isToday(day)) return "bg-muted/30";

    const count = dateCountMap.get(dateStr) || 0;
    if (count === 0) return "bg-muted/50 hover:bg-muted/70";
    if (count <= 5) return "bg-green-200 hover:bg-green-300";
    if (count <= 20) return "bg-green-400 hover:bg-green-500";
    if (count <= 50) return "bg-green-500 hover:bg-green-600";
    return "bg-green-600 hover:bg-green-700";
  };

  const getCellTooltip = (day: Date): string => {
    const dateStr = format(day, "yyyy-MM-dd");
    const count = dateCountMap.get(dateStr) || 0;
    const formattedDate = format(day, "MMM d, yyyy");

    if (isFuture(day) && !isToday(day)) return formattedDate;
    if (scrapedDateSet.has(dateStr)) {
      return `${formattedDate}: ${count} document${count !== 1 ? "s" : ""}`;
    }
    return `${formattedDate}: Not scraped`;
  };

  const currentYear = new Date().getFullYear();
  const yearOptions = [currentYear, currentYear - 1, currentYear - 2];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
        <CardTitle className="text-lg flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Scrape Coverage
        </CardTitle>
        <div className="flex items-center gap-2">
          <Select value={selectedSource} onValueChange={setSelectedSource}>
            <SelectTrigger className="w-[140px] h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SOURCES.map((source) => (
                <SelectItem key={source.id} value={source.id}>
                  {source.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={selectedYear.toString()}
            onValueChange={(v) => setSelectedYear(parseInt(v))}
          >
            <SelectTrigger className="w-[100px] h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {yearOptions.map((year) => (
                <SelectItem key={year} value={year.toString()}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={fetchData}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Stats */}
            <div className="flex items-center gap-4">
              <Badge variant="outline" className="text-xs">
                {totalScraped} days scraped
              </Badge>
              <Badge
                variant="outline"
                className={`text-xs ${
                  coveragePercent >= 80
                    ? "border-green-500 text-green-700"
                    : coveragePercent >= 50
                    ? "border-amber-500 text-amber-700"
                    : "border-red-500 text-red-700"
                }`}
              >
                {coveragePercent}% coverage
              </Badge>
            </div>

            {/* Calendar grid */}
            <div className="overflow-x-auto">
              <div className="min-w-[800px]">
                {/* Month labels */}
                <div className="flex mb-1">
                  <div className="w-8" /> {/* Spacer for day labels */}
                  <div className="flex flex-1">
                    {MONTHS.map((month, i) => (
                      <div
                        key={month}
                        className="flex-1 text-xs text-muted-foreground text-center"
                      >
                        {month}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Calendar rows */}
                <div className="flex gap-[2px]">
                  {/* Day labels */}
                  <div className="flex flex-col gap-[2px] pr-1">
                    {["", "Mon", "", "Wed", "", "Fri", ""].map((day, i) => (
                      <div
                        key={i}
                        className="h-[12px] text-[10px] text-muted-foreground flex items-center justify-end pr-1"
                      >
                        {day}
                      </div>
                    ))}
                  </div>

                  {/* Weeks */}
                  <div className="flex gap-[2px] flex-1">
                    {weeks.map((week, weekIndex) => (
                      <div key={weekIndex} className="flex flex-col gap-[2px]">
                        {week.map((day, dayIndex) => {
                          const isInYear = day.getFullYear() === selectedYear;
                          return (
                            <div
                              key={dayIndex}
                              className={`w-[12px] h-[12px] rounded-sm cursor-pointer transition-colors ${getCellColor(
                                day
                              )} ${isToday(day) ? "ring-1 ring-blue-500" : ""}`}
                              title={getCellTooltip(day)}
                            />
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Legend */}
                <div className="flex items-center justify-end gap-2 mt-3 text-xs text-muted-foreground">
                  <span>Less</span>
                  <div className="flex gap-[2px]">
                    <div className="w-[12px] h-[12px] rounded-sm bg-muted/50" />
                    <div className="w-[12px] h-[12px] rounded-sm bg-green-200" />
                    <div className="w-[12px] h-[12px] rounded-sm bg-green-400" />
                    <div className="w-[12px] h-[12px] rounded-sm bg-green-500" />
                    <div className="w-[12px] h-[12px] rounded-sm bg-green-600" />
                  </div>
                  <span>More</span>
                </div>
              </div>
            </div>

            {/* Source summary when viewing all */}
            {selectedSource === "all" && Object.keys(summary).length > 0 && (
              <div className="border-t pt-4 mt-4">
                <h4 className="text-sm font-medium mb-2">By Source</h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {Object.entries(summary).map(([source, info]) => (
                    <div
                      key={source}
                      className="flex items-center justify-between p-2 rounded border text-sm"
                    >
                      <span className="font-medium uppercase">{source}</span>
                      <Badge variant="secondary" className="text-xs">
                        {info.dates.length} days
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
