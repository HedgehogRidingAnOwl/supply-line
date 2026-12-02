// Online features (sign-in, cloud runs, public replays, leaderboards) switch on when both values below are filled in.
// Both are safe to publish: the public key can only do what the database's row-level security rules allow.
// Leave them empty and the game runs in guest mode only.
window.SL_CONFIG = {
  supabaseUrl: "",       // Supabase: Project Settings > API (or Data API) > Project URL, e.g. "https://abcdefghijklmnop.supabase.co"
  supabaseAnonKey: "",   // Supabase: Project Settings > API Keys > the "anon public" key (newer projects call it the "publishable" key, sb_publishable_...)
  providers: ["discord"],// sign-in buttons to show; add "github" and/or "google" after enabling them in Supabase > Authentication > Providers
  publicByDefault: true  // whether replays of new runs start out public (players can change it in My runs)
};
// whether replays of new runs start out public (players can change it in My runs)
};
