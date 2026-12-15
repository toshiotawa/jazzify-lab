import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleDiscordOAuthCallback } from "./handler.ts";

Deno.serve(handleDiscordOAuthCallback);
