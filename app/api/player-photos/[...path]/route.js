import { createServerSupabaseClient } from "../../../../src/lib/supabase/serverClient.js";
import { supabaseAdmin } from "../../../../src/server/api/supabaseAdmin.js";
import { createPhotoHandler } from "../../../../src/server/api/playerPhotos.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const handler = createPhotoHandler({ createClient: createServerSupabaseClient, admin: supabaseAdmin });
export { handler as GET, handler as POST, handler as DELETE };
