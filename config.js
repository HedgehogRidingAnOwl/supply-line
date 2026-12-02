// Online features (sign-in, cloud runs, public replays, leaderboards) switch on when both values below are filled in.
// Both are safe to publish: the public key can only do what the database's row-level security rules allow.
// Leave them empty and the game runs in guest mode only.
window.SL_CONFIG = {
  supabaseUrl: "",       // Supabase: Project Settings > API (or Data API) > Project URL, e.g. "https://abcdefghijklmnop.supabase.co"
  supabaseAnonKey: "",   // Supabase: Project Settings > API Keys > the "anon public" key (newer projects call it the "publishable" key, sb_publishable_...)
  providers: ["custom:discord"], // sign-in buttons. "custom:discord" is Discord set up to share only an account ID (SETUP.md step 3).
                                 // "discord", "github" and "google" are Supabase's built-in providers, which also share the player's email.
  publicByDefault: true  // whether replays of new runs start out public (players can change it in My runs)
};
