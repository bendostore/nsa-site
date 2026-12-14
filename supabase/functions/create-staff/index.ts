// ============================================================================
// NSA — fonction serveur « create-staff »
// 1. Crée le compte d'un nouveau cadre (Authentication) et sa fiche dans `staff`.
// 2. action « reset_password » : donne un nouveau mot de passe à un cadre.
// Seuls le Président, le Réseau informatique et la DRH peuvent l'appeler ;
// la DRH ne peut ni créer ni modifier un Président ou un Réseau informatique.
// Déployée dans Supabase sous le nom « smart-service ».
// La clé service_role reste côté serveur : elle n'est jamais dans le site.
// ============================================================================
import { createClient } from "jsr:@supabase/supabase-js@2";

const POSTES = [
  "president", "informatique", "coordination", "drh",
  "dir_sport", "chef_sport", "dir_logistique", "dir_partenariat",
  "ambassadrice", "comptable",
];
const RESERVES = ["president", "informatique"];
const GESTIONNAIRES = ["president", "informatique", "drh"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  try {
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );

    // 1. Qui appelle ?
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: who, error: whoErr } = await admin.auth.getUser(token);
    if (whoErr || !who?.user) return json({ error: "Vous n'êtes pas connecté." }, 401);

    const { data: me } = await admin.from("staff")
      .select("poste, active, full_name, email").eq("user_id", who.user.id).maybeSingle();
    if (!me || !me.active || !GESTIONNAIRES.includes(me.poste)) {
      return json({ error: "Seuls la DRH, le Président et le Réseau informatique créent des comptes." }, 403);
    }

    // Note une action dans le journal (table activity_log, script 12_journal.sql).
    const journal = async (action: string, table: string, recordId: string, label: string, changes: Record<string, unknown>) => {
      await admin.from("activity_log").insert({
        actor_id: who.user.id, actor_name: me.full_name || me.email || "", actor_poste: me.poste,
        action, table_name: table, record_id: recordId, record_label: label, changes,
      }).then(() => {}, () => {});   // le journal ne doit jamais bloquer l'action
    };

    // 2. Ce qui est demandé
    const body = await req.json().catch(() => ({}));

    // 2 bis. Nouveau mot de passe pour un cadre existant
    if (body.action === "reset_password") {
      const userId = String(body.user_id || "");
      const newPassword = String(body.password || "");
      if (!userId) return json({ error: "Cadre inconnu." }, 400);
      if (userId === who.user.id) return json({ error: "Changez votre propre mot de passe depuis votre tableau de bord." }, 400);
      if (newPassword.length < 8) return json({ error: "Mot de passe trop court (8 caractères minimum)." }, 400);
      const { data: target } = await admin.from("staff").select("poste, full_name, email").eq("user_id", userId).maybeSingle();
      if (!target) return json({ error: "Ce compte n'est pas un compte cadre." }, 404);
      if (me.poste === "drh" && RESERVES.includes(target.poste)) {
        return json({ error: "La DRH ne peut pas modifier ce compte." }, 403);
      }
      const { error: upErr } = await admin.auth.admin.updateUserById(userId, { password: newPassword });
      if (upErr) return json({ error: upErr.message }, 400);
      await journal("mot_de_passe", "staff", userId, target.full_name || target.email || "", { info: "Nouveau mot de passe défini" });
      return json({ ok: true });
    }

    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const full_name = String(body.full_name || "").trim();
    const poste = String(body.poste || "");

    if (!email || !email.includes("@")) return json({ error: "E-mail invalide." }, 400);
    if (password.length < 8) return json({ error: "Mot de passe trop court (8 caractères minimum)." }, 400);
    if (!full_name) return json({ error: "Le nom est obligatoire." }, 400);
    if (!POSTES.includes(poste)) return json({ error: "Poste inconnu." }, 400);
    if (me.poste === "drh" && RESERVES.includes(poste)) {
      return json({ error: "La DRH ne peut pas attribuer ce poste." }, 403);
    }

    // 3. Création du compte, puis de la fiche
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { full_name },
    });
    if (createErr || !created?.user) {
      const msg = /already|registered|exists/i.test(createErr?.message || "")
        ? "Un compte existe déjà avec cet e-mail."
        : (createErr?.message || "Création impossible.");
      return json({ error: msg }, 400);
    }

    const { error: staffErr } = await admin.from("staff").insert({
      user_id: created.user.id, email, full_name, poste, active: true,
    });
    if (staffErr) {
      await admin.auth.admin.deleteUser(created.user.id);
      return json({ error: staffErr.message }, 400);
    }

    await journal("ajout", "comptes", created.user.id, full_name, { email, poste, info: "Compte cadre créé" });
    return json({ ok: true, user_id: created.user.id });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
