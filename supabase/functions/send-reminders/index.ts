// @ts-nocheck
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { buildMessage, isReminderTime, localParts, reminderContext } from "./logic.js";

const supabase = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");

webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") ?? "", Deno.env.get("VAPID_PUBLIC_KEY") ?? "", Deno.env.get("VAPID_PRIVATE_KEY") ?? "");

Deno.serve(async (request: Request) => {
  if (request.headers.get("x-cron-secret") !== Deno.env.get("CRON_SECRET")) {
    return new Response("forbidden", { status: 403 });
  }

  const now = new Date();
  const { data: subscriptions, error } = await supabase
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth, tz, lang, remind_hour, last_sent_on")
    .eq("enabled", true);
  if (error) return new Response(error.message, { status: 500 });

  const dueNow = (subscriptions ?? []).filter((sub) => isReminderTime(now, sub));
  if (dueNow.length === 0) return Response.json({ checked: subscriptions?.length ?? 0, due: 0, sent: 0 });

  const userIds = [...new Set(dueNow.map((sub) => sub.user_id))];
  const { data: progress, error: progressError } = await supabase
    .from("user_progress")
    .select("user_id, words:state->words, streak:state->streak")
    .in("user_id", userIds);
  if (progressError) return new Response(progressError.message, { status: 500 });
  const byUser = new Map((progress ?? []).map((row) => [row.user_id, row]));

  let sent = 0;
  let skipped = 0;
  let removed = 0;
  let failed = 0;

  for (const sub of dueNow) {
    const message = buildMessage(sub.lang, reminderContext(byUser.get(sub.user_id), now, sub.tz));
    if (!message) {
      skipped += 1;
      continue;
    }
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(message),
        { TTL: 6 * 60 * 60 }
      );
      await supabase.from("push_subscriptions").update({ last_sent_on: localParts(now, sub.tz).dateKey }).eq("id", sub.id);
      sent += 1;
    } catch (cause) {
      const status = (cause as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        removed += 1;
      } else {
        failed += 1;
        console.error("push failed", status, (cause as Error).message);
      }
    }
  }

  return Response.json({ checked: subscriptions?.length ?? 0, due: dueNow.length, sent, skipped, removed, failed });
});