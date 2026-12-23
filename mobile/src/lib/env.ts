// Expo only inlines EXPO_PUBLIC_ variables when they are written out in full like this.
export const env = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
  supabasePublishableKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? '',
};
