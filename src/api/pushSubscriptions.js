import { supabase } from "./supabase";

export async function saveSubscription(userId, subscription, { hour, lang, tz }) {
  if (!supabase) throw new Error("Supabase is not configured");
  const json = subscription.toJSON();
  const { error } = await supabase.from("push_subscriptions").upsert(
    { user_id: userId, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, tz, lang, remind_hour: hour, enabled: true },
    { onConflict: "endpoint" }
  );
  if (error) throw error;
}

export async function removeSubscription(endpoint) {
  if (!supabase) return;
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) throw error;
}