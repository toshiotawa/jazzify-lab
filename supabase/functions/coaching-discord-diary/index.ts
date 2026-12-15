import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleDiaryRequest } from "./handler.ts";

Deno.serve(handleDiaryRequest);
