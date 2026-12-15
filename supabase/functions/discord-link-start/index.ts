import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { handleDiscordLinkStart } from "./handler.ts";

Deno.serve(handleDiscordLinkStart);
