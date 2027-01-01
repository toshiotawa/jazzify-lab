import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleAppleAdsAttributionRequest } from "./handler.ts";

Deno.serve((req: Request) => handleAppleAdsAttributionRequest(req));
