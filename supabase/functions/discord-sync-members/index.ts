import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleDiscordMemberSync } from "./handler.ts";

Deno.serve(handleDiscordMemberSync);
