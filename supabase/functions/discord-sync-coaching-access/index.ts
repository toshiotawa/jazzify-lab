import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleCoachingAccessSync } from "./handler.ts";

Deno.serve(handleCoachingAccessSync);
