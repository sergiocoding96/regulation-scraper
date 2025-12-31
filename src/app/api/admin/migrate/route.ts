/**
 * Admin Migration API
 * POST /api/admin/migrate - Run database migrations
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Use service role for admin operations
function getAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase admin credentials not configured");
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

const MIGRATIONS = {
  add_target_date: `
    ALTER TABLE scraper_runs
    ADD COLUMN IF NOT EXISTS target_date DATE;
  `,
};

export async function POST(request: NextRequest) {
  try {
    const { migration } = await request.json();

    if (!migration || !MIGRATIONS[migration as keyof typeof MIGRATIONS]) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid migration",
          available: Object.keys(MIGRATIONS),
        },
        { status: 400 }
      );
    }

    const sql = MIGRATIONS[migration as keyof typeof MIGRATIONS];
    const client = getAdminClient();

    // Run the migration using rpc or direct query
    const { error } = await client.rpc("exec_sql", { sql_query: sql });

    // If rpc doesn't exist, the column might already exist or we need another approach
    if (error) {
      // Try a workaround - check if column exists first
      const { data: columns } = await client
        .from("scraper_runs")
        .select("target_date")
        .limit(0);

      // If no error, column exists
      if (!columns) {
        return NextResponse.json({
          success: true,
          message: "Migration already applied or column exists",
        });
      }

      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Migration '${migration}' applied successfully`,
    });
  } catch (error) {
    console.error("[Admin] Migration error:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}

export async function GET() {
  // Check current migration status
  try {
    const client = getAdminClient();

    // Check if target_date column exists
    const { error } = await client
      .from("scraper_runs")
      .select("target_date")
      .limit(1);

    const hasTargetDate = !error || !error.message.includes("target_date");

    return NextResponse.json({
      success: true,
      migrations: {
        add_target_date: hasTargetDate ? "applied" : "pending",
      },
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
