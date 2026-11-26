import { NextRequest, NextResponse } from "next/server";
import {
  AiServiceError,
  analyzeQrContentWithAi,
  validateAnalyzeInput,
} from "@/lib/ai-analyzer";

export const runtime = "nodejs";

// Basic in-memory sliding-window rate limiter per client IP
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateLimitStore = new Map<string, number[]>();

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim() || "unknown";
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }
  return "local";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  // Periodic cleanup to keep memory bounded
  if (rateLimitStore.size > 500) {
    for (const [key, timestamps] of rateLimitStore.entries()) {
      const fresh = timestamps.filter((t) => t > windowStart);
      if (fresh.length === 0) {
        rateLimitStore.delete(key);
      } else {
        rateLimitStore.set(key, fresh);
      }
    }
  }

  const existing = rateLimitStore.get(ip) || [];
  const recent = existing.filter((t) => t > windowStart);

  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    rateLimitStore.set(ip, recent);
    return true;
  }

  recent.push(now);
  rateLimitStore.set(ip, recent);
  return false;
}

export async function POST(req: NextRequest) {
  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return NextResponse.json(
      {
        success: false,
        code: "RATE_LIMITED",
        error: "Too many analysis requests. Please wait a minute before trying again.",
      },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        code: "INVALID_JSON",
        error: "Request body must be valid JSON.",
      },
      { status: 400 }
    );
  }

  const validation = validateAnalyzeInput(body);
  if (!validation.valid || !validation.content) {
    return NextResponse.json(
      {
        success: false,
        code: "INVALID_INPUT",
        error: validation.error || "Invalid QR analysis request.",
      },
      { status: 400 }
    );
  }

  try {
    const analysis = await analyzeQrContentWithAi(validation.content, validation.type);
    return NextResponse.json({
      success: true,
      analysis,
    });
  } catch (err: unknown) {
    if (err instanceof AiServiceError) {
      return NextResponse.json(
        {
          success: false,
          code: err.code,
          error: err.message,
        },
        { status: err.status }
      );
    }

    return NextResponse.json(
      {
        success: false,
        code: "AI_UNAVAILABLE",
        error: "AI analysis is temporarily unavailable.",
      },
      { status: 500 }
    );
  }
}
