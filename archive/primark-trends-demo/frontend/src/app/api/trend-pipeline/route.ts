import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const backendUrl = process.env.BACKEND_API_URL || "http://localhost:3001";
  
  // Construct the target URL with search parameters
  const targetUrl = new URL("/api/trend-pipeline", backendUrl);
  searchParams.forEach((value, key) => {
    targetUrl.searchParams.append(key, value);
  });

  try {
    console.log(`[API Proxy] Forwarding request to backend: ${targetUrl.toString()}`);
    const response = await fetch(targetUrl.toString(), {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
      // Force Next.js to not cache this API request so it stays dynamic
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `Backend returned status code ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("[API Proxy Error] Failed to fetch from backend:", error);
    return NextResponse.json(
      { error: "Failed to connect to backend", details: error.message },
      { status: 502 }
    );
  }
}
