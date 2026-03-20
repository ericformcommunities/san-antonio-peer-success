/**
 * Form submission API route — runs as a Cloudflare Worker.
 *
 * Receives form data from ContactForm.tsx and appends it to a
 * "Submissions" tab in the Google Sheet.
 *
 * This route is NOT prerendered — it runs server-side on every request.
 */

import type { APIRoute } from "astro";
import { appendToSheet } from "../../lib/google-sheets";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  };

  try {
    const body = await request.json();
    const { form, ...fields } = body as Record<string, string>;

    if (!form) {
      return new Response(JSON.stringify({ error: "Missing form name" }), {
        status: 400,
        headers,
      });
    }

    // Build the row: timestamp, form name, then all field values
    const timestamp = new Date().toISOString();
    const row = [timestamp, form, ...Object.values(fields)];

    const success = await appendToSheet("Submissions", row);

    if (!success) {
      return new Response(JSON.stringify({ error: "Failed to save submission" }), {
        status: 500,
        headers,
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Form submission error:", message);
    return new Response(JSON.stringify({ error: "Submission failed" }), {
      status: 500,
      headers,
    });
  }
};

// Handle CORS preflight
export const OPTIONS: APIRoute = async () => {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
};
