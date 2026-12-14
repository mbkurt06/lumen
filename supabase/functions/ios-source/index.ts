// SideStore kaynağı: Lumen iPhone uygulamasının en son IPA'sı (GitHub derler, app-updates/ios'a yükler).
// SideStore oturum gönderemediği için herkese açık; IPA zaten açık kaynak koddan derleniyor.
import { createClient } from "jsr:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const B = "app-updates";
const sign = async (p: string) => (await sb.storage.from(B).createSignedUrl(p, 7 * 86400)).data?.signedUrl ?? "";

Deno.serve(async (req) => {
  const { data } = await sb.storage.from(B).download("ios/latest.json");
  const rel = data ? JSON.parse(await data.text()) : null;
  // ?ipa: en son IPA'yı doğrudan indir (Mac'te iloader "Import IPA" için)
  if (new URL(req.url).searchParams.has("ipa")) {
    if (!rel) return new Response("Henüz IPA yok", { status: 404 });
    return Response.redirect(await sign(rel.file), 302);
  }
  const icon = await sign("ios/icon.png");
  const versions = rel ? [{
    version: rel.versionName, buildVersion: String(rel.versionCode), date: rel.builtAt,
    downloadURL: await sign(rel.file), minOSVersion: "15.0",
    localizedDescription: `Derleme ${rel.versionCode} (${rel.commit})`,
    ...(rel.size ? { size: rel.size } : {}),
  }] : [];
  const src = {
    name: "Lumen", identifier: "app.lumen.source", subtitle: "Lumen iPhone uygulaması", iconURL: icon, tintColor: "#4FC3A1",
    apps: [{
      name: "Lumen", bundleIdentifier: "app.lumen.mobile", developerName: "Lumen",
      subtitle: "Görevler, kütüphane, ezber, dua", localizedDescription: "Görevler, kütüphane, ezber, dua takibi.",
      iconURL: icon, tintColor: "#4FC3A1", versions,
      appPermissions: { entitlements: [], privacy: { NSLocationWhenInUseUsageDescription: "Namaz vakitleri için konum" } },
    }],
    news: [],
  };
  return new Response(JSON.stringify(src), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=60" } });
});
