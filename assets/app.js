/* ============================================================================
   NSA — National Sports Association
   Version connectée à Supabase.
   Le design et les fonctionnalités sont ceux du prototype ; la seule différence
   est que tout est lu et écrit dans une vraie base de données, donc les
   modifications de l'admin restent visibles par tous les visiteurs.
============================================================================ */

/* ---------------- CLIENT SUPABASE ---------------- */
const CFG = window.NSA_CONFIG || {};
const CONFIGURED = CFG.SUPABASE_URL && !CFG.SUPABASE_URL.includes("VOTRE-PROJET");
const sb = CONFIGURED
  ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : null;

/* ---------------- CONSTANTES (identiques au prototype) ---------------- */
const POSITIONS = ["Goalkeeper", "Defender", "Midfielder", "Forward"];
const FIRST_NAMES = ["Malik","Owen","Diego","Jayden","Lucas","Amir","Noah","Ethan","Kwame","Rafael","Tyler","Adam","Marco","Elias","Samir","Caleb"];
const LAST_NAMES = ["Carter","Nguyen","Silva","Brooks","Martinez","Osei","Turner","Kovac","Reyes","Dubois","Hayes","Novak","Ferreira","Adeyemi","Klein","Moreau"];
const HS_TEAM_NAMES = ["Lincoln Wolves","Jefferson Hawks","Roosevelt Titans","Kennedy Eagles","Madison Lions","Franklin Sharks","Washington Panthers","Adams Falcons","Monroe Vipers","Hamilton Comets","Douglass Storm","Wright Rangers","Carver Bulldogs","Bell Raptors","Parker Knights","Ellison Cobras"];
const HS_SCHOOLS = HS_TEAM_NAMES.map(n => n.split(" ")[0] + " High School");
const UNI_TEAM_NAMES = ["Riverbend University","Cascade State","Northfield Institute","Ashworth College","Blackwood University","Sterling State","Ironvale Tech","Thornfield College","Meridian University","Oakhaven State","Vantage Institute","Graystone College","Brightwell University","Corvus State","Fenwick Institute","Aldergate College"];
/* Compétitions et catégories : chargées depuis la base (supabase/15_competitions.sql).
   COMPS = codes des catégories (HIGH_SCHOOL, UNIVERSITY, puis celles créées par les cadres).
   Les valeurs ci-dessous ne servent que tant que le script n'a pas été lancé. */
const DEFAULT_COMPETITIONS = [{ id: "kin-premier-cup-2026", name: "Kin Premier Cup", season: "2026", status: "en_cours", imageUrl: "", description: "", featured: true, sortOrder: 10 }];
const DEFAULT_CATEGORIES = [
  { id: "HIGH_SCHOOL", competitionId: "kin-premier-cup-2026", name: "High School", format: "elimination", theme: "violet", editionLabel: "", trophyUrl: "", qualifiers: 2, sortOrder: 10 },
  { id: "UNIVERSITY",  competitionId: "kin-premier-cup-2026", name: "University",  format: "elimination", theme: "bleu",   editionLabel: "", trophyUrl: "", qualifiers: 2, sortOrder: 20 },
];
let COMPS = DEFAULT_CATEGORIES.map(c => c.id);
const COMP_STATUS = { a_venir: ["À venir", "Upcoming"], en_cours: ["En cours", "Ongoing"], terminee: ["Terminée", "Finished"] };
const CAT_FORMATS = { elimination: "Élimination directe", championnat: "Championnat (tout le monde se rencontre)", groupes: "Groupes, puis élimination directe" };
const CAT_THEMES = { violet: "Violet et rose", bleu: "Bleu" };
/* Préfixe des identifiants (équipes, dossiers d'images) : inchangé pour les deux catégories d'origine. */
function prefixOf(catId) { return ({ HIGH_SCHOOL: "hs", UNIVERSITY: "uni" })[catId] || catId; }

function seededRandom(seed) {
  let s = seed;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}
function makePlayers(teamId, seed) {
  const rnd = seededRandom(seed);
  const players = [];
  const used = new Set();
  for (let i = 0; i < 16; i++) {
    let num;
    do { num = Math.floor(rnd() * 30) + 1; } while (used.has(num));
    used.add(num);
    players.push({
      id: teamId + "-p" + (i+1),
      firstName: FIRST_NAMES[Math.floor(rnd() * FIRST_NAMES.length)],
      lastName: LAST_NAMES[Math.floor(rnd() * LAST_NAMES.length)],
      number: num,
      position: i === 0 ? "Goalkeeper" : POSITIONS[1 + Math.floor(rnd() * 3)],
      goals: Math.floor(rnd() * 12),
      sortOrder: i,
    });
  }
  return players;
}

/* ---------------- ÉTAT LOCAL (miroir de la base) ---------------- */
const state = {
  competition: "HIGH_SCHOOL",
  isAdmin: false,      /* vrai si le cadre connecté peut modifier le contenu sportif */
  staff: null,         /* fiche du cadre connecté : { poste, fullName, email } */
  tab: "home",
  selectedTeamId: null,
  editingPlayerId: null,
  editingTeamName: false,
  editingTeamAbbr: false,
  ballIcon: null,
  orgLogo: null,
  editions: { HIGH_SCHOOL: "2026 Championship", UNIVERSITY: "2026 Championship" },
  competitions: DEFAULT_COMPETITIONS.slice(),   /* éditions (Kin Premier Cup 2026…) */
  categories: DEFAULT_CATEGORIES.slice(),       /* catégories à l'intérieur (High School…) */
  compsReady: false,
  events: [],          /* buts et cartons des feuilles de match */
  unavail: [],         /* indisponibilités (motif visible par les cadres seulement) */
  adjust: [],          /* ajustements de suspension décidés par le Directeur */
  disciplineReady: false,                            /* vrai si les tables des compétitions existent */
  footer: { address: "", social: {} },
  managePlayersTeamId: null,
  partners: [],          /* partenaires affichés sur le site */
  saving: false,
  data: {
    HIGH_SCHOOL: { teams: [], bracket: emptyBracket(), sliders: [], trophyLogo: null, matches: [] },
    UNIVERSITY:  { teams: [], bracket: emptyBracket(), sliders: [], trophyLogo: null, matches: [] },
  },
};
function emptyBracket() { return { round16: [], qf: [], sf: [], final: [] }; }
function emptyCatData() { return { teams: [], bracket: emptyBracket(), sliders: [], trophyLogo: null, matches: [] }; }
function cur() { return state.data[state.competition] || (state.data[state.competition] = emptyCatData()); }
function catById(id) { return state.categories.find(c => c.id === id) || null; }
function compById(id) { return state.competitions.find(c => c.id === id) || null; }
function curCat() { return catById(state.competition) || state.categories[0] || DEFAULT_CATEGORIES[0]; }
function curComp() { return compById(curCat().competitionId) || state.competitions[0] || DEFAULT_COMPETITIONS[0]; }
function catsOf(compId) { return state.categories.filter(c => c.competitionId === compId).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)); }
function compName(comp) { return comp ? comp.name + (comp.season ? " " + comp.season : "") : ""; }
/* Nom court : la catégorie si la compétition en a plusieurs, sinon la compétition. */
function compLabel(catId) {
  const c = catId ? catById(catId) : curCat();
  if (!c) return catId || "";
  return catsOf(c.competitionId).length > 1 ? c.name : compName(compById(c.competitionId));
}
/* Nom complet : « Kin Premier Cup 2026 · High School ». */
function compFullLabel(catId) {
  const c = catId ? catById(catId) : curCat();
  if (!c) return catId || "";
  const comp = compById(c.competitionId);
  return catsOf(c.competitionId).length > 1 ? compName(comp) + " \u00b7 " + c.name : compName(comp);
}
function catFormat(catId) { const c = catId ? catById(catId) : curCat(); return c ? c.format : "elimination"; }
function hasBracket(catId) { return catFormat(catId) !== "championnat"; }
function compStatusLabel(st) { return (COMP_STATUS[st] || [st, st])[LANG === "en" ? 1 : 0]; }
/* Portées des partenaires, actualités et finances : « ALL » ou une catégorie. */
function scopeLabel(scope) { return scope === "ALL" || !scope ? "Toutes les compétitions" : compFullLabel(scope); }
function scopeOptionsHtml(selected) {
  return '<option value="ALL"'+(selected === "ALL" || !selected ? ' selected' : '')+'>Toutes les compétitions</option>' +
    state.competitions.slice().sort(compSort).map(comp => {
      const cats = catsOf(comp.id);
      if (!cats.length) return "";
      return '<optgroup label="'+esc(compName(comp))+(comp.status === "terminee" ? ' (archive)' : '')+'">' +
        cats.map(c => '<option value="'+esc(c.id)+'"'+(c.id === selected ? ' selected' : '')+'>'+esc(cats.length > 1 ? c.name : compName(comp))+'</option>').join("") + '</optgroup>';
    }).join("");
}
/* Ordre d'affichage : en cours, à venir, puis archives (les plus récentes d'abord). */
function compSort(a, b) {
  const rank = { en_cours: 0, a_venir: 1, terminee: 2 };
  return (rank[a.status] - rank[b.status]) || (b.featured - a.featured) || (a.sortOrder - b.sortOrder) || String(b.season).localeCompare(String(a.season));
}
function selectCategory(catId) {
  state.competition = catId;
  try { localStorage.setItem("nsa_cat", catId); } catch (e) {}
  state.selectedTeamId = null; state.managePlayersTeamId = null;
}
/* Catégorie affichée en arrivant : la dernière choisie, sinon la compétition mise en avant. */
function pickDefaultCategory() {
  let saved = null;
  try { saved = localStorage.getItem("nsa_cat"); } catch (e) {}
  if (saved && catById(saved)) { state.competition = saved; return; }
  if (catById(state.competition)) return;
  const comps = state.competitions.slice().sort(compSort);
  for (const comp of comps) { const cats = catsOf(comp.id); if (cats.length) { state.competition = cats[0].id; return; } }
  if (state.categories[0]) state.competition = state.categories[0].id;
}

/* ---------------- OUTILS ---------------- */
function esc(str) {
  const d = document.createElement("div"); d.textContent = str == null ? "" : String(str); return d.innerHTML;
}
function initials(name) { return String(name || "?").split(" ").map(w=>w[0]).join("").slice(0,2).toUpperCase(); }
function num(v) { return v === "" || v === null || v === undefined ? null : Number(v); }

function toast(message, kind) {
  const root = document.getElementById("toast-root");
  const el = document.createElement("div");
  el.className = "toast" + (kind ? " " + kind : "");
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), kind === "error" ? 6000 : 2600);
}

let lastLocalWrite = 0;
async function run(promise, errorLabel) {
  state.saving = true; updateSaveState();
  lastLocalWrite = Date.now();
  try {
    const { error } = await promise;
    if (error) throw error;
    return true;
  } catch (e) {
    console.error(errorLabel, e);
    toast((errorLabel || "Enregistrement impossible") + " : " + (e.message || e), "error");
    return false;
  } finally {
    lastLocalWrite = Date.now();
    state.saving = false; updateSaveState();
  }
}
function updateSaveState() {
  const el = document.getElementById("save-state");
  if (!el) return;
  el.textContent = state.saving ? "Enregistrement…" : "Enregistré";
  el.className = "save-state" + (state.saving ? " saving" : "");
}

/* ---------------- LANGUE DU SITE (FR / EN) ----------------
   Le site public existe en français et en anglais ; le choix du visiteur est
   retenu dans son navigateur. L'espace cadres reste en français. */
const I18N = {
  tab_home: ["Accueil", "Home"], tab_news: ["Actualités", "News"], tab_calendar: ["Calendrier", "Calendar"],
  tab_teams: ["Équipes", "Teams"], tab_scorers: ["Buteurs", "Top Scorers"], tab_assists: ["Passeurs", "Top Assists"],
  tab_partners: ["Partenaires", "Partners"], tab_contact: ["Contact", "Contact"],
  staff_area: ["Espace cadres", "Staff area"],
  competition: ["COMPÉTITION", "COMPETITION"],
  hero_empty: ["Bienvenue sur le site officiel de la National Sports Association.", "Welcome to the official website of the National Sports Association."],
  st_teams: ["équipes en compétition", "teams competing"], st_played: ["matchs joués", "matches played"],
  st_goals: ["buts marqués", "goals scored"], st_upcoming: ["matchs à venir", "upcoming matches"],
  last_results: ["Derniers résultats", "Latest results"], see_all: ["Tout voir →", "See all →"],
  next_matches: ["Prochains matchs", "Upcoming matches"], calendar_link: ["Calendrier →", "Calendar →"],
  no_results: ["Les premiers résultats apparaîtront ici.", "The first results will appear here."],
  no_calendar: ["Le calendrier sera bientôt publié.", "The schedule will be published soon."],
  news: ["Actualités", "News"], all_news: ["Toutes les actualités →", "All news →"],
  no_news_home: ["Les actualités de la NSA arrivent bientôt.", "NSA news is coming soon."],
  our_partners: ["Nos partenaires", "Our partners"], see_all_partners: ["Voir tous →", "See all →"],
  cta_title: ["Inscrire une équipe à la prochaine saison", "Register a team for next season"],
  cta_text: ["Écoles et universités : contactez la NSA pour participer à nos championnats.", "Schools and universities: contact the NSA to take part in our championships."],
  contact_us: ["Nous contacter", "Contact us"],
  tbd: ["À désigner", "TBD"], postponed: ["reporté", "postponed"],
  leg1: ["aller", "1st leg"], leg2: ["retour", "2nd leg"],
  r_round16: ["Huitième", "Round of 16"], r_qf: ["Quart", "Quarter-final"], r_sf: ["Demie", "Semi-final"], r_final: ["Finale", "Final"],
  teams: ["Équipes", "Teams"], all_teams: ["Toutes les équipes", "All teams"], goals_lc: ["buts", "goals"],
  no_teams: ["Aucune équipe enregistrée pour cette compétition.", "No teams registered for this competition yet."],
  top_scorers: ["Meilleurs buteurs", "Top Scorers"], top_assists: ["Meilleurs passeurs", "Top Assists"],
  goals_uc: ["BUTS", "GOALS"], assists_uc: ["PASSES", "ASSISTS"],
  bracket: ["Tableau du tournoi", "Tournament Bracket"],
  bracket_sub: ["Les scores font avancer les équipes automatiquement.", "Scores propagate automatically through the bracket."],
  bracket_scroll: ["Faites défiler pour voir tout le tableau", "Scroll to explore the full bracket"],
  vb_r16: ["HUITIÈMES", "ROUND OF 16"], vb_qf: ["QUARTS", "QUARTER-FINALS"], vb_sf: ["DEMI-FINALES", "SEMI-FINALS"], vb_final: ["FINALE", "FINAL"],
  vb_match: ["MATCH", "MATCH"], vb_leg1: ["ALLER", "1ST LEG"], vb_leg2: ["RETOUR", "2ND LEG"], vb_pens: ["TAB", "PENS"],
  wins: ["gagne", "wins"], qualifies: ["qualifié", "qualifies"],
  calendar: ["Calendrier", "Calendar"], no_match: ["Aucun match programmé pour le moment.", "No matches scheduled yet."],
  past_matches: ["Matchs passés", "Past matches"],
  s_reporte: ["Reporté", "Postponed"], s_annule: ["Annulé", "Cancelled"], s_termine: ["Terminé", "Played"], s_prevu: ["Prévu", "Scheduled"],
  back_news: ["Toutes les actualités", "All news"], featured: ["À la une", "Featured"],
  no_news: ["Aucune actualité pour le moment.", "No news yet."], more_news: ["Voir plus d’actualités", "More news"],
  partners: ["Partenaires", "Partners"], no_partners: ["Nos partenaires seront bientôt présentés ici.", "Our partners will be presented here soon."],
  tier_principal: ["Partenaire principal", "Main partner"], tier_officiel: ["Partenaire officiel", "Official partner"],
  tier_soutien: ["Soutien", "Supporter"], tier_media: ["Partenaire média", "Media partner"],
  write_nsa: ["Écrire à la NSA", "Write to the NSA"], find_us: ["Nous trouver", "Find us"],
  f_name: ["Nom complet", "Full name"], f_email: ["E-mail", "Email"], f_phone: ["Téléphone (facultatif)", "Phone (optional)"],
  f_message: ["Votre message", "Your message"], f_send: ["Envoyer le message", "Send message"], f_sending: ["Envoi…", "Sending…"],
  f_thanks: ["Merci, votre message est bien envoyé.", "Thank you, your message has been sent."],
  f_thanks2: ["L’équipe de la NSA vous répondra par e-mail.", "The NSA team will reply by email."],
  f_short: ["Votre message est trop court", "Your message is too short"],
  f_error: ["Envoi impossible pour le moment. Réessayez plus tard.", "Unable to send right now. Please try again later."],
  sub_general: ["Question générale", "General question"], sub_inscription: ["Inscrire une équipe", "Register a team"],
  sub_partenariat: ["Devenir partenaire", "Become a partner"], sub_presse: ["Presse et médias", "Press and media"],
  sub_benevolat: ["Bénévolat", "Volunteering"], sub_autre: ["Autre", "Other"],
  loading: ["Chargement…", "Loading…"],
  ts_played: ["Matchs joués", "Played"], ts_wdl: ["V - N - D", "W - D - L"], ts_gf: ["Buts marqués", "Goals scored"],
  ts_ga: ["Buts encaissés", "Goals conceded"], ts_diff: ["Différence de buts", "Goal difference"], ts_avg: ["Buts par match", "Goals per match"],
  ts_results: ["Résultats", "Results"], ts_next: ["Prochain match", "Next match"], ts_best: ["Meilleur buteur", "Top scorer"],
  ts_school: ["Établissement", "School"], ts_squad: ["Effectif", "Squad"],
  tc_lineup: ["Composition", "Line-up"], tc_subs: ["Remplaçants", "Substitutes"], tc_no_subs: ["Aucun remplaçant", "No substitutes"],
  tc_auto: ["Composition proposée automatiquement. Cochez « Titulaire » sur les joueurs de l’effectif pour choisir le onze.", "Suggested line-up. Tick “Starter” on squad players to pick the eleven."],
  tc_empty: ["Aucun joueur dans l’effectif pour le moment.", "No players in the squad yet."],
  tc_rank: ["Classement des joueurs", "Player ranking"], tc_player: ["Joueur", "Player"], tc_pos: ["Poste", "Position"],
  tc_goals: ["Buts", "Goals"], tc_assists: ["Passes", "Assists"], tc_total: ["B + P", "G + A"],
  tc_no_stats: ["Aucun but ni passe décisive enregistré pour le moment.", "No goals or assists recorded yet."],
  tc_starter: ["Titulaire", "Starter"],
  tab_standings: ["Classement", "Standings"], see_standings: ["Classement complet", "Full standings"],
  competitions: ["Compétitions", "Competitions"], archives: ["Archives", "Archives"], archive: ["Archive", "Archive"],
  no_competition: ["Aucune compétition pour le moment.", "No competition yet."],
  archive_note: ["Cette édition est terminée : vous consultez les archives.", "This edition is over: you are viewing the archives."],
  group: ["Groupe", "Group"], no_group: ["Sans groupe", "No group"], team: ["Équipe", "Team"],
  sh_p: ["J", "P"], sh_w: ["V", "W"], sh_d: ["N", "D"], sh_l: ["D", "L"], sh_gf: ["BP", "GF"], sh_ga: ["BC", "GA"], sh_gd: ["Diff", "GD"], sh_pts: ["Pts", "Pts"],
  st_no_team: ["Aucune équipe inscrite pour le moment.", "No teams registered yet."],
  st_no_result: ["Le classement se remplira avec les premiers résultats.", "The table will fill up with the first results."],
  st_legend: ["Victoire 3 pts, nul 1 pt, défaite 0. À égalité : différence de buts, puis buts marqués.", "Win 3 pts, draw 1, loss 0. Tie-break: goal difference, then goals scored."],
  st_legend_q: ["Les {n} premiers de chaque groupe (en vert) sont qualifiés.", "The top {n} of each group (in green) qualify."],
  st_legend_ko: ["Compétition à élimination directe : classement général calculé sur tous les matchs joués.", "Knockout competition: overall table based on every match played."],
  ts_league: ["Championnat", "League"],
  tab_discipline: ["Discipline", "Discipline"], dc_suspended: ["Joueurs suspendus", "Suspended players"], dc_unavailable: ["Joueurs indisponibles", "Unavailable players"],
  dc_fairplay: ["Classement fair-play", "Fair-play table"], dc_points: ["Points", "Points"], dc_match: ["match", "match"], dc_matches: ["matchs", "matches"],
  dc_red: ["carton rouge", "red card"], dc_2y: ["2 jaunes dans un match", "2 yellows in one match"], dc_yellows: ["cumul de jaunes", "yellow card accumulation"], dc_decision: ["décision de la commission", "disciplinary decision"],
  dc_back: ["retour prévu le", "expected back"], dc_unavail1: ["indisponible", "unavailable"],
  dc_no_susp: ["Aucun joueur suspendu.", "No suspended players."], dc_no_unavail: ["Aucun joueur indisponible.", "No unavailable players."],
  dc_no_fp: ["Le classement fair-play se remplira avec les feuilles de match.", "The fair-play table will fill up with the match sheets."],
  dc_legend: ["Fair-play : jaune = 1 point, rouge = 3 points ; l\u2019équipe la plus disciplinée (le moins de points) est en tête. Suspensions : {yl} jaunes = {yb} match(s), rouge ou 2 jaunes dans un match = {rb} match(s).", "Fair play: yellow = 1 point, red = 3 points; the most disciplined team (fewest points) is on top. Suspensions: {yl} yellows = {yb} match(es), red or 2 yellows in a match = {rb} match(es)."],
  ev_details: ["Détails", "Details"], ev_pen: ["penalty", "penalty"], ev_assist: ["passe", "assist"],
  tc_partial: ["Titulaires choisis : {n}/11. Les places restantes sont complétées automatiquement.", "Starters picked: {n}/11. Remaining spots are filled automatically."], tc_formation: ["Formation", "Formation"], ts_pens: ["Tirs au but", "Penalties"],
  ts_no_match: ["Aucun match joué pour le moment.", "No matches played yet."], ts_no_next: ["Pas encore programmé.", "Not scheduled yet."],
  ts_form: ["Forme (5 derniers matchs)", "Form (last 5 matches)"], ts_w1: ["V", "W"], ts_d1: ["N", "D"], ts_l1: ["D", "L"],
  ts_not_in: ["Pas encore dans le tableau", "Not in the bracket yet"], ts_champion: ["Champion", "Champion"],
  ts_out: ["Éliminé en", "Eliminated in the"], ts_qualified: ["Qualifié après les", "Qualified from the"], ts_running: ["En course", "Still in"],
  ts_r_round16: ["huitièmes", "round of 16"], ts_r_qf: ["quarts de finale", "quarter-finals"], ts_r_sf: ["demi-finales", "semi-finals"], ts_r_final: ["finale", "final"],
  footer_desc: ["NSA, unie par le sport, animée par la passion.", "NSA, united by sport, driven by passion."],
  ft_comp: ["Compétitions", "Competitions"], ft_org: ["L’organisation", "The organisation"], ft_contact: ["Nous trouver", "Find us"],
  pos_Goalkeeper: ["Gardien", "Goalkeeper"], pos_Defender: ["Défenseur", "Defender"],
  pos_Midfielder: ["Milieu", "Midfielder"], pos_Forward: ["Attaquant", "Forward"],
};
let LANG = "fr";
try { const saved = localStorage.getItem("nsa_lang"); if (saved === "fr" || saved === "en") LANG = saved; } catch (e) {}
function t(key) { const v = I18N[key]; return v ? v[LANG === "en" ? 1 : 0] : key; }
function loc() { return LANG === "en" ? "en-GB" : "fr-FR"; }
function setLang(l) {
  LANG = l;
  try { localStorage.setItem("nsa_lang", l); } catch (e) {}
  document.documentElement.lang = l;
  renderAll();
}
function roundLabel(r) { return t("r_" + r); }
/* Le poste reste enregistré en anglais dans la base ; seul l'affichage est traduit. */
function posLabel(p) { return I18N["pos_" + p] ? t("pos_" + p) : (p || ""); }
function langSwitchHtml() {
  return '<div class="lang-switch" role="group" aria-label="Langue / Language">' +
    '<button type="button" data-lang="fr" class="'+(LANG === "fr" ? "on" : "")+'">FR</button>' +
    '<button type="button" data-lang="en" class="'+(LANG === "en" ? "on" : "")+'">EN</button></div>';
}

/* ---------------- POSTES DES CADRES ----------------
   Les règles de sécurité de la base (supabase/02_postes.sql) décident de ce
   que chaque poste peut écrire. Ici on n'affiche que les onglets utiles. */
const POSTES = {
  president:       "Président",
  informatique:    "Réseau informatique",
  coordination:    "Coordination",
  drh:             "DRH",
  dir_sport:       "Directeur des opérations sportives",
  chef_sport:      "Chef des opérations sportives",
  dir_logistique:  "Directeur de la logistique",
  dir_partenariat: "Directeur de partenariat",
  ambassadrice:    "Ambassadrice",
  comptable:       "Comptable",
};
/* Postes qui ont accès à tout. */
const POSTES_TOTAL = ["president", "informatique"];
/* Nom de la fonction Supabase qui crée les comptes des cadres. */
const STAFF_FUNCTION = "smart-service";
/* Postes que la DRH ne peut pas attribuer. */
const POSTES_RESERVES = ["president", "informatique"];

function posteLabel(code) { return POSTES[code] || code || ""; }
function isStaff() { return !!(state.staff && state.staff.poste); }
/* Vrai si le cadre connecté a l'un des postes donnés (le Président et le
   Réseau informatique ont toujours accès). */
function can() {
  if (!isStaff()) return false;
  const p = state.staff.poste;
  return POSTES_TOTAL.includes(p) || Array.prototype.slice.call(arguments).includes(p);
}
/* Onglets de l'espace cadres et postes qui les voient. */
const STAFF_TABS = [
  ["dashboard",     "Tableau de bord", () => isStaff()],
  ["competitions-admin", "Compétitions", () => can("dir_sport")],
  ["bracket",       "Tableau et scores", () => can("dir_sport", "chef_sport") && hasBracket()],
  ["manage-teams",  "Équipes et joueurs",    () => can("dir_sport", "chef_sport")],
  ["sliders-admin", "Slider de l'accueil",         () => can("ambassadrice", "coordination")],
  ["calendar-admin","Calendrier",      () => can("dir_sport", "chef_sport")],
  ["equipment",     "Équipements",     () => can("dir_logistique", "coordination", "chef_sport")],
  ["partners-admin","Partenaires",     () => can("dir_partenariat", "comptable", "coordination")],
  ["news-admin",    "Actualités",      () => can("ambassadrice", "coordination")],
  ["finance",       "Finances",        () => can("comptable", "coordination")],
  ["messages",      "Messages",        () => isStaff()],
  ["announcements", "Annonces",        () => can("coordination")],
  ["journal",       "Journal",         () => isStaff() && state.staff.poste === "informatique"],
  ["settings",      "Réglages",        () => can("coordination")],
  ["staff",         "Cadres",          () => can("drh", "coordination")],
];
function canTab(key) {
  const t = STAFF_TABS.find(x => x[0] === key);
  return t ? t[2]() : true;
}
/* Le Directeur sportif gère les équipes, le tableau et valide les scores ;
   le Chef saisit les scores, les joueurs, les buteurs et les passeurs. */
function canManageTeams() { return can("dir_sport"); }
/* Met à jour les droits après connexion / déconnexion. */
function applyStaff(profile) {
  state.staff = profile;
  state.isAdmin = can("dir_sport", "chef_sport");
  if (!canTab(state.tab)) state.tab = isStaff() ? "dashboard" : "home";
}

/* ---------------- COUCHE BASE DE DONNÉES ---------------- */
const db = {
  /* --- lecture --- */
  async loadAll() {
    await this.loadCompetitions();
    const [teamsRes, playersRes, tiesRes, slidersRes, settingsRes] = await Promise.all([
      sb.from("teams").select("*").order("sort_order", { ascending: true }),
      sb.from("players").select("*").order("sort_order", { ascending: true }),
      sb.from("ties").select("*").order("idx", { ascending: true }),
      sb.from("sliders").select("*").order("sort_order", { ascending: true }),
      sb.from("settings").select("*"),
    ]);
    for (const r of [teamsRes, playersRes, tiesRes, slidersRes, settingsRes]) {
      if (r.error) throw r.error;
    }

    state.data = {};
    COMPS.forEach(c => { state.data[c] = emptyCatData(); });

    const byTeam = {};
    teamsRes.data.forEach(r => {
      const team = {
        id: r.id, name: r.name, institution: r.institution || "",
        abbreviation: r.abbreviation || "", logo: r.logo_url || null,
        sortOrder: r.sort_order, competition: r.competition, players: [],
      };
      team.group = r.group_label || "";
      byTeam[r.id] = team;
      if (state.data[r.competition]) state.data[r.competition].teams.push(team);
    });
    playersRes.data.forEach(r => {
      const team = byTeam[r.team_id];
      if (!team) return;
      team.players.push({
        id: r.id, teamId: r.team_id, firstName: r.first_name, lastName: r.last_name,
        number: r.number, position: r.position, goals: r.goals, sortOrder: r.sort_order,
        isScorer: r.is_scorer || false, photoUrl: r.photo_url || null,
        isAssister: r.is_assister || false, assists: r.assists || 0,
        starter: r.starter === true,
      });
    });
    tiesRes.data.forEach(r => {
      if (!state.data[r.competition]) return;
      state.data[r.competition].bracket[r.round].push({
        id: r.id, round: r.round, idx: r.idx,
        teamAId: r.team_a_id, teamBId: r.team_b_id,
        leg1: { scoreA: r.leg1_a, scoreB: r.leg1_b },
        leg2: { scoreA: r.leg2_a, scoreB: r.leg2_b },
        penalties: { scoreA: r.pen_a, scoreB: r.pen_b },
        isSingleMatch: r.is_single_match,
        validated: r.validated !== false,
      });
    });
    COMPS.forEach(c => {
      const b = state.data[c].bracket;
      Object.keys(b).forEach(k => b[k].sort((a, z) => a.idx - z.idx));
    });
    slidersRes.data.forEach(r => {
      if (state.data[r.competition]) state.data[r.competition].sliders.push({ id: r.id, url: r.url, caption: r.caption || "" });
    });

    /* Partenaires : chargés à part, comme le calendrier. */
    const partnersRes = await sb.from("partners").select("*").order("sort_order").order("name");
    if (partnersRes.error) console.warn("partenaires indisponibles", partnersRes.error.message);
    else state.partners = partnersRes.data.filter(p => p.visible);

    /* Calendrier : chargé à part, pour que le site marche même si la table
       n'existe pas encore (script supabase/05_calendrier.sql pas lancé). */
    const matchesRes = await sb.from("matches").select("*").order("starts_at", { ascending: true });
    if (matchesRes.error) console.warn("calendrier indisponible", matchesRes.error.message);
    else matchesRes.data.forEach(r => {
      if (!state.data[r.competition]) return;
      state.data[r.competition].matches.push({
        id: r.id, tieId: r.tie_id, leg: r.leg, teamAId: r.team_a_id, teamBId: r.team_b_id,
        startsAt: r.starts_at, venue: r.venue || "", status: r.status || "prevu", notes: r.notes || "",
        scoreA: r.score_a == null ? null : r.score_a, scoreB: r.score_b == null ? null : r.score_b,
        sheetValidated: r.sheet_validated === true,
      });
    });

    await this.loadDiscipline();

    const S = {};
    settingsRes.data.forEach(r => { S[r.key] = r.value || ""; });
    state.orgLogo = S.org_logo || null;
    state.ballIcon = S.ball_icon || null;
    /* Sous-titre et trophée : fiche de la catégorie, sinon anciens réglages. */
    COMPS.forEach(c => {
      const cat = catById(c);
      state.editions[c] = (cat && cat.editionLabel) || S["edition_" + c] || "";
      state.data[c].trophyLogo = (cat && cat.trophyUrl) || S["trophy_" + c] || null;
    });
    state.footer.address = S.footer_address || "";
    SOCIALS.forEach(([k]) => { state.footer.social[k] = S["social_" + k] || ""; });
  },

  /* --- compétitions et catégories (archives comprises) --- */
  async loadCompetitions() {
    const [compRes, catRes] = await Promise.all([
      sb.from("competitions").select("*").order("sort_order"),
      sb.from("competition_categories").select("*").order("sort_order"),
    ]);
    if (compRes.error || catRes.error) {
      /* Script 15 pas encore lancé : on garde Kin Premier Cup 2026 (High School, University). */
      console.warn("compétitions indisponibles", (compRes.error || catRes.error).message);
      state.compsReady = false;
      state.competitions = DEFAULT_COMPETITIONS.slice();
      state.categories = DEFAULT_CATEGORIES.slice();
    } else if (!catRes.data.length) {
      state.compsReady = true;
      state.competitions = compRes.data.length ? compRes.data.map(r => ({ id: r.id, name: r.name, season: r.season || "", status: r.status || "en_cours", imageUrl: r.image_url || "", description: r.description || "", featured: !!r.featured, sortOrder: r.sort_order || 0 })) : DEFAULT_COMPETITIONS.slice();
      state.categories = DEFAULT_CATEGORIES.slice();
    } else {
      state.compsReady = true;
      state.competitions = compRes.data.map(r => ({
        id: r.id, name: r.name, season: r.season || "", status: r.status || "en_cours",
        imageUrl: r.image_url || "", description: r.description || "", featured: !!r.featured, sortOrder: r.sort_order || 0,
      }));
      state.categories = catRes.data.map(r => ({
        id: r.id, competitionId: r.competition_id, name: r.name, format: r.format || "elimination",
        theme: r.theme || "violet", editionLabel: r.edition_label || "", trophyUrl: r.trophy_url || "",
        qualifiers: r.qualifiers || 2, sortOrder: r.sort_order || 0,
        yellowLimit: r.yellow_limit || 2, yellowBan: r.yellow_ban == null ? 1 : r.yellow_ban, redBan: r.red_ban == null ? 1 : r.red_ban,
      }));
    }
    COMPS = state.categories.map(c => c.id);
    pickDefaultCategory();
  },
  /* --- feuilles de match, indisponibilités, suspensions (supabase/16_discipline.sql) --- */
  async loadDiscipline() {
    const [ev, adj, un] = await Promise.all([
      sb.from("match_events").select("*").order("minute", { ascending: true }),
      sb.from("suspension_adjustments").select("*").order("created_at", { ascending: true }),
      /* Le public lit la vue sans motif ; les cadres lisent la table complète. */
      sb.from(isStaff() ? "player_unavailability" : "player_unavailability_public").select("*").order("start_date", { ascending: false }),
    ]);
    if (ev.error || adj.error || un.error) {
      console.warn("discipline indisponible", (ev.error || adj.error || un.error).message);
      state.disciplineReady = false; state.events = []; state.adjust = []; state.unavail = [];
      return;
    }
    state.disciplineReady = true;
    state.events = ev.data.map(r => ({
      id: r.id, matchId: r.match_id, kind: r.kind, minute: r.minute, teamId: r.team_id,
      playerId: r.player_id, playerName: r.player_name || "", assistId: r.assist_player_id, assistName: r.assist_name || "",
      penalty: !!r.penalty,
    }));
    state.adjust = adj.data.map(r => ({ id: r.id, playerId: r.player_id, matches: r.matches, reason: r.reason || "", at: r.created_at }));
    state.unavail = un.data.map(r => ({ id: r.id, playerId: r.player_id, reason: r.reason || "", start: r.start_date, end: r.end_date || null, note: r.note || "" }));
  },
  insertEvent(row) { return sb.from("match_events").insert(row); },
  deleteEvent(id) { return sb.from("match_events").delete().eq("id", id); },
  insertUnavail(row) { return sb.from("player_unavailability").insert(row); },
  updateUnavail(id, patch) { return sb.from("player_unavailability").update(patch).eq("id", id); },
  deleteUnavail(id) { return sb.from("player_unavailability").delete().eq("id", id); },
  insertAdjust(row) { return sb.from("suspension_adjustments").insert(row); },
  deleteAdjust(id) { return sb.from("suspension_adjustments").delete().eq("id", id); },

  insertCompetition(row) { return sb.from("competitions").insert(row); },
  updateCompetition(id, patch) { return sb.from("competitions").update(patch).eq("id", id); },
  deleteCompetition(id) { return sb.from("competitions").delete().eq("id", id); },
  insertCategory2(row) { return sb.from("competition_categories").insert(row); },
  updateCategory2(id, patch) { return sb.from("competition_categories").update(patch).eq("id", id); },
  deleteCategory2(id) { return sb.from("competition_categories").delete().eq("id", id); },

  /* --- équipes --- */
  insertTeam(team, competition) {
    return sb.from("teams").insert({
      id: team.id, competition, name: team.name, institution: team.institution,
      abbreviation: team.abbreviation || null, logo_url: team.logo || null,
      sort_order: team.sortOrder || 0,
    });
  },
  updateTeam(id, patch) { return sb.from("teams").update(patch).eq("id", id); },
  deleteTeam(id) { return sb.from("teams").delete().eq("id", id); },

  /* --- joueurs --- */
  insertPlayers(players, teamId) {
    return sb.from("players").insert(players.map(p => ({
      id: p.id, team_id: teamId, first_name: p.firstName, last_name: p.lastName,
      number: p.number, position: p.position, goals: p.goals, sort_order: p.sortOrder || 0,
      is_scorer: p.isScorer || false, photo_url: p.photoUrl || null,
      is_assister: p.isAssister || false, assists: p.assists || 0,
    })));
  },
  updatePlayer(id, patch) { return sb.from("players").update(patch).eq("id", id); },
  deletePlayer(id) { return sb.from("players").delete().eq("id", id); },

  /* --- tableau final : on réécrit les 15 confrontations d'un coup,
         ce qui garde la propagation automatique des vainqueurs cohérente --- */
  saveBracket(competition) {
    const b = state.data[competition].bracket;
    const rows = [];
    ["round16","qf","sf","final"].forEach(round => {
      b[round].forEach(tie => rows.push({
        id: tie.id, competition, round, idx: tie.idx,
        team_a_id: tie.teamAId || null, team_b_id: tie.teamBId || null,
        leg1_a: num(tie.leg1.scoreA), leg1_b: num(tie.leg1.scoreB),
        leg2_a: num(tie.leg2.scoreA), leg2_b: num(tie.leg2.scoreB),
        pen_a: num(tie.penalties.scoreA), pen_b: num(tie.penalties.scoreB),
        is_single_match: !!tie.isSingleMatch, updated_at: new Date().toISOString(),
      }));
    });
    return sb.from("ties").upsert(rows);
  },

  /* --- calendrier --- */
  insertMatch(m, competition) {
    return sb.from("matches").insert({
      id: m.id, competition, tie_id: m.tieId || null, leg: m.leg || null,
      team_a_id: m.teamAId || null, team_b_id: m.teamBId || null,
      starts_at: m.startsAt, venue: m.venue, status: m.status, notes: m.notes,
    });
  },
  updateMatch(id, patch) { return sb.from("matches").update(patch).eq("id", id); },
  deleteMatch(id) { return sb.from("matches").delete().eq("id", id); },

  /* --- équipements (données internes, chargées à l'ouverture de l'onglet) --- */
  async loadEquipment() {
    const [cats, items] = await Promise.all([
      sb.from("equipment_categories").select("*").order("sort_order").order("name"),
      sb.from("equipment").select("*").order("inventory_code").order("name"),
    ]);
    for (const r of [cats, items]) if (r.error) throw r.error;
    /* Tout l'historique, par paquets de 1000 (limite d'une requête Supabase) :
       aucun mouvement n'est jamais laissé de côté. */
    const moves = [];
    for (let from = 0; ; from += 1000) {
      const r = await sb.from("equipment_moves").select("*")
        .order("moved_at", { ascending: false }).order("id", { ascending: false })
        .range(from, from + 999);
      if (r.error) throw r.error;
      moves.push(...r.data);
      if (r.data.length < 1000) break;
    }
    return { categories: cats.data, items: items.data, moves };
  },
  insertCategory(row) { return sb.from("equipment_categories").insert(row); },
  deleteCategory(id) { return sb.from("equipment_categories").delete().eq("id", id); },
  insertEquipment(row) { return sb.from("equipment").insert(row); },
  updateEquipment(id, patch) { return sb.from("equipment").update(patch).eq("id", id); },
  deleteEquipment(id) { return sb.from("equipment").delete().eq("id", id); },
  insertMove(row) { return sb.from("equipment_moves").insert(row); },

  /* --- partenaires --- */
  async loadPartnersAdmin() {
    const [p, d, k] = await Promise.all([
      sb.from("partners").select("*").order("sort_order").order("name"),
      sb.from("partner_details").select("*"),
      sb.from("partner_contracts").select("*").order("start_date", { ascending: false }),
    ]);
    if (p.error) throw p.error;
    /* Dossier et contrats : réservés à certains postes ; vides sinon. */
    return { partners: p.data, details: d.error ? [] : d.data, contracts: k.error ? [] : k.data };
  },
  insertPartner(row) { return sb.from("partners").insert(row); },
  updatePartner(id, patch) { return sb.from("partners").update(patch).eq("id", id); },
  deletePartner(id) { return sb.from("partners").delete().eq("id", id); },
  savePartnerDetails(row) { return sb.from("partner_details").upsert(row); },
  insertContract(row) { return sb.from("partner_contracts").insert(row); },
  updateContract(id, patch) { return sb.from("partner_contracts").update(patch).eq("id", id); },
  deleteContract(id) { return sb.from("partner_contracts").delete().eq("id", id); },

  /* --- finances (tout l'historique, par paquets de 1000) --- */
  async loadFinance() {
    const [cats, partners] = await Promise.all([
      sb.from("finance_categories").select("*").order("sort_order").order("name"),
      sb.from("partners").select("id, name").order("name"),
    ]);
    if (cats.error) throw cats.error;
    const entries = [];
    for (let from = 0; ; from += 1000) {
      const r = await sb.from("finance_entries").select("*")
        .order("entry_date", { ascending: false }).order("created_at", { ascending: false }).range(from, from + 999);
      if (r.error) throw r.error;
      entries.push(...r.data);
      if (r.data.length < 1000) break;
    }
    return { categories: cats.data, entries, partners: partners.error ? [] : partners.data };
  },
  insertFinance(row) { return sb.from("finance_entries").insert(row); },
  updateFinance(id, patch) { return sb.from("finance_entries").update(patch).eq("id", id); },
  deleteFinance(id) { return sb.from("finance_entries").delete().eq("id", id); },
  insertFinanceCategory(row) { return sb.from("finance_categories").insert(row); },
  deleteFinanceCategory(id) { return sb.from("finance_categories").delete().eq("id", id); },

  /* --- messages et annonces --- */
  listMessages() { return sb.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(2000); },
  updateMessage(id, patch) { return sb.from("contact_messages").update(Object.assign({ updated_at: new Date().toISOString() }, patch)).eq("id", id); },
  deleteMessage(id) { return sb.from("contact_messages").delete().eq("id", id); },
  listAnnouncements() { return sb.from("announcements").select("*").order("pinned", { ascending: false }).order("created_at", { ascending: false }); },
  insertAnnouncement(row) { return sb.from("announcements").insert(row); },
  deleteAnnouncement(id) { return sb.from("announcements").delete().eq("id", id); },

  /* --- actualités --- */
  listNewsAdmin() { return sb.from("news").select("*").order("published_at", { ascending: false }); },
  insertNews(row) { return sb.from("news").insert(row); },
  updateNews(id, patch) { return sb.from("news").update(patch).eq("id", id); },
  deleteNews(id) { return sb.from("news").delete().eq("id", id); },

  validateTie(id) { return sb.from("ties").update({ validated: true }).eq("id", id); },

  /* --- carrousel --- */
  insertSlider(slide, competition, sortOrder) {
    return sb.from("sliders").insert({
      id: slide.id, competition, url: slide.url, caption: slide.caption || "", sort_order: sortOrder,
    });
  },
  deleteSlider(id) { return sb.from("sliders").delete().eq("id", id); },

  /* --- réglages --- */
  setSetting(key, value) {
    return sb.from("settings").upsert({ key, value: value == null ? "" : String(value), updated_at: new Date().toISOString() });
  },

  /* --- cadres --- */
  async loadMyProfile(userId, email) {
    const { data, error } = await sb.from("staff")
      .select("poste, full_name, active").eq("user_id", userId).maybeSingle();
    if (error) throw error;
    if (!data || !data.active) return null;
    return { poste: data.poste, fullName: data.full_name || "", email: email || "" };
  },
  listStaff() {
    return sb.from("staff").select("user_id, email, full_name, poste, active, created_at")
      .order("created_at", { ascending: true });
  },
  updateStaff(userId, patch) { return sb.from("staff").update(patch).eq("user_id", userId); },
  /* La création d'un compte passe par la fonction serveur
     (code : supabase/functions/create-staff/index.ts), seule à pouvoir créer
     un utilisateur. Dans Supabase, elle est déployée sous le nom STAFF_FUNCTION. */
  async callStaffFunction(payload) {
    const { data, error } = await sb.functions.invoke(STAFF_FUNCTION, { body: payload });
    if (error) {
      let msg = error.message;
      try { const body = await error.context.json(); if (body && body.error) msg = body.error; } catch (e) {}
      return { error: { message: msg } };
    }
    if (data && data.error) return { error: { message: data.error } };
    return { error: null };
  },
  createStaff(payload) { return db.callStaffFunction(payload); },
  /* DRH, Président, Réseau informatique : nouveau mot de passe pour un cadre. */
  resetStaffPassword(userId, password) { return db.callStaffFunction({ action: "reset_password", user_id: userId, password }); },
  /* Chaque cadre : changer son propre mot de passe. */
  changeMyPassword(password) { return sb.auth.updateUser({ password }); },
  /* Connexion et mot de passe : notés dans le journal (sans jamais bloquer). */
  async logSelf(action, label) {
    try {
      const u = (await sb.auth.getUser()).data.user;
      if (u) await sb.from("activity_log").insert({ actor_id: u.id, action, table_name: action === "connexion" ? "auth" : "staff", record_id: u.id, record_label: label || "" });
    } catch (e) { /* journal indisponible : sans conséquence */ }
  },

  /* --- images --- */
  async uploadImage(file, folder) {
    const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
    const path = folder + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
    const { error } = await sb.storage.from(CFG.STORAGE_BUCKET || "media")
      .upload(path, file, { cacheControl: "31536000", upsert: false });
    if (error) throw error;
    const { data } = sb.storage.from(CFG.STORAGE_BUCKET || "media").getPublicUrl(path);
    return data.publicUrl;
  },
};

/* Téléverse une image et rend son URL publique, avec message d'erreur lisible. */
async function uploadImageOrNull(file, folder) {
  state.saving = true; updateSaveState();
  try {
    const url = await db.uploadImage(file, folder);
    lastLocalWrite = Date.now();
    return url;
  } catch (e) {
    console.error("upload", e);
    toast("Téléversement de l'image impossible : " + (e.message || e), "error");
    return null;
  } finally {
    state.saving = false; updateSaveState();
  }
}

/* Recadre une image au format 16:9 avant l'envoi, pour que tous les sliders
   (High School et University) gardent exactement la même taille partout. */
function cropImageTo16x9(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const targetRatio = 16 / 9;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      const srcRatio = sw / sh;
      if (srcRatio > targetRatio) {
        sw = sh * targetRatio;
        sx = (img.width - sw) / 2;
      } else if (srcRatio < targetRatio) {
        sh = sw / targetRatio;
        sy = (img.height - sh) / 2;
      }
      const canvas = document.createElement("canvas");
      canvas.width = 1920; canvas.height = 1080;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => {
        URL.revokeObjectURL(objectUrl);
        if (!blob) { reject(new Error("Recadrage impossible")); return; }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }));
      }, "image/jpeg", 0.92);
    };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error("Image invalide")); };
    img.src = objectUrl;
  });
}

/* Recadre une image au format 16:9 avant l'envoi, pour que tous les sliders
   (High School et University) gardent exactement la même taille partout. */
function cropImageTo16x9(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const targetRatio = 16 / 9;
      let sx = 0, sy = 0, sw = img.width, sh = img.height;
      const srcRatio = sw / sh;
      if (srcRatio > targetRatio) {
        sw = sh * targetRatio;
        sx = (img.width - sw) / 2;
      } else if (srcRatio < targetRatio) {
        sh = sw / targetRatio;
        sy = (img.height - sh) / 2;
      }
      const canvas = document.createElement("canvas");
      canvas.width = 1920; canvas.height = 1080;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => {
        URL.revokeObjectURL(objectUrl);
        if (!blob) { reject(new Error("Recadrage impossible")); return; }
        resolve(new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }));
      }, "image/jpeg", 0.92);
    };
    img.onerror = () => { URL.revokeObjectURL(objectUrl); reject(new Error("Image invalide")); };
    img.src = objectUrl;
  });
}

/* ---------------- ICÔNES (SVG inline, sans dépendance) ---------------- */
const ICONS = {
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m21 15-5-5L5 21"/><circle cx="9" cy="9" r="2"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  swords: '<path d="m14.5 17.5 3-3"/><path d="M3 21l7-7"/><path d="m18 13 3 3-3 3-3-3Z"/><path d="M6 3 3 6l9.5 9.5 3-3Z"/><path d="M14 6l3-3 3 3-3 3Z"/><path d="M6 21l-3-3 3-3Z"/>',
  chevLeft: '<path d="m15 18-6-6 6-6"/>',
  chevRight: '<path d="m9 18 6-6-6-6"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z"/><circle cx="12" cy="13" r="3"/>',
  instagram: '<rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37Z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>',
  youtube: '<path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33Z"/><polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02"/>',
  tiktok: '<path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/>',
  facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
  x: '<path d="M4 4l16 16"/><path d="M20 4 4 20"/>',
  linkedin: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>',
  whatsapp: '<path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/>',
  mapPin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  crown: '<path d="m2 20 2-10 5 4 3-7 3 7 5-4 2 10Z"/><path d="M2 20h20"/>',
};
function icon(name, size, color) {
  size = size || 16; color = color || "currentColor";
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="'+color+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+ICONS[name]+'</svg>';
}
function soccerBallIcon(size) {
  size = size || 26;
  if (state.ballIcon) {
    return '<img src="'+state.ballIcon+'" style="width:'+size+'px;height:'+size+'px;object-fit:contain;border-radius:50%" alt="goals"/>';
  }
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24">' +
    '<circle cx="12" cy="12" r="10" fill="#ffffff" stroke="#8b2fd6" stroke-width="1.2"/>' +
    '<path d="M12 6.5 15.8 9.2 14.3 13.7H9.7L8.2 9.2Z" fill="#8b2fd6"/>' +
    '<path d="M12 6.5 8.2 9.2M12 6.5 15.8 9.2M9.7 13.7 6.5 16.2M14.3 13.7 17.5 16.2M9.7 13.7 5.2 12.4M14.3 13.7 18.8 12.4" stroke="#ff2d6a" stroke-width="1" stroke-linecap="round"/>' +
    '</svg>';
}

/* ---------------- LOGIQUE DES CONFRONTATIONS ---------------- */
function legComplete(leg) { return leg.scoreA !== null && leg.scoreA !== "" && leg.scoreB !== null && leg.scoreB !== ""; }
function tieAggregate(tie) {
  if (tie.isSingleMatch) {
    if (!legComplete(tie.leg1)) return null;
    return { aggA: Number(tie.leg1.scoreA), aggB: Number(tie.leg1.scoreB) };
  }
  if (!legComplete(tie.leg1) || !legComplete(tie.leg2)) return null;
  return { aggA: Number(tie.leg1.scoreA) + Number(tie.leg2.scoreA), aggB: Number(tie.leg1.scoreB) + Number(tie.leg2.scoreB) };
}
function tieNeedsPenalties(tie) { const agg = tieAggregate(tie); return agg ? agg.aggA === agg.aggB : false; }
function tieWinnerId(tie) {
  const agg = tieAggregate(tie); if (!agg) return null;
  if (agg.aggA > agg.aggB) return tie.teamAId;
  if (agg.aggB > agg.aggA) return tie.teamBId;
  const pA = tie.penalties.scoreA, pB = tie.penalties.scoreB;
  if (pA !== null && pA !== "" && pB !== null && pB !== "") {
    if (Number(pA) > Number(pB)) return tie.teamAId;
    if (Number(pB) > Number(pA)) return tie.teamBId;
  }
  return null;
}
function nextSlotFor(roundKey, index) {
  if (roundKey === "round16") return { round: "qf", index: Math.floor(index / 2), slot: index % 2 === 0 ? "teamAId" : "teamBId" };
  if (roundKey === "qf") return { round: "sf", index: Math.floor(index / 2), slot: index % 2 === 0 ? "teamAId" : "teamBId" };
  if (roundKey === "sf") return { round: "final", index: 0, slot: index % 2 === 0 ? "teamAId" : "teamBId" };
  return null;
}
/* Propage les vainqueurs vers le tour suivant. Renvoie true si quelque chose a changé. */
function advanceWinners() {
  const b = cur().bracket;
  let changed = false;
  ["round16", "qf", "sf"].forEach(roundKey => {
    b[roundKey].forEach((tie, index) => {
      const winner = tieWinnerId(tie);
      const dest = nextSlotFor(roundKey, index);
      if (!dest) return;
      const destTie = b[dest.round][dest.index];
      if (!destTie) return;
      const next = winner || null;
      if (destTie[dest.slot] !== next) { destTie[dest.slot] = next; changed = true; }
    });
  });
  return changed;
}
function findTeam(id) { return cur().teams.find(t => t.id === id); }
function findTieAnywhere(tieId) {
  const b = cur().bracket;
  for (const key of ["round16","qf","sf","final"]) {
    const t = b[key].find(x => x.id === tieId);
    if (t) return t;
  }
  return null;
}
/* Buteurs et passeurs : listes saisies à la main + feuilles de match validées
   (réunies par équipe et par nom : une personne = une ligne). */
function sheetTops(teams, field) {
  const normName = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  const flag = field === "goals" ? "isScorer" : "isAssister";
  const all = [], byKey = new Map();
  teams.forEach(team => team.players.forEach(p => {
    if (!p[flag]) return;
    const e = Object.assign({}, p, { teamName: team.name, institution: team.institution, teamId: team.id, manual: p[field] || 0, fromSheets: 0 });
    all.push(e); byKey.set(team.id + "|" + normName(playerLabel(p)), e);
  }));
  const teamIds = new Set(teams.map(t => t.id));
  const cat = teams[0] ? teams[0].competition : state.competition;
  validatedEvents(cat).filter(e => e.kind === "but").forEach(ev => {
    const pid = field === "goals" ? ev.playerId : ev.assistId;
    const name = field === "goals" ? ev.playerName : ev.assistName;
    if (!pid && !name) return;
    if (!teamIds.has(ev.teamId)) return;
    const team = teams.find(t => t.id === ev.teamId);
    const found = pid ? findPlayerAny(pid) : null;
    const label = found ? playerLabel(found.player) : name;
    const key = ev.teamId + "|" + normName(label);
    let e = byKey.get(key);
    if (!e) {
      const pl = found ? found.player : { firstName: label, lastName: "", number: 0, position: "" };
      e = { id: "auto-" + key, auto: true, firstName: pl.firstName, lastName: pl.lastName, number: pl.number, position: pl.position, photoUrl: null,
            teamName: team.name, institution: team.institution, teamId: team.id, manual: 0, fromSheets: 0 };
      all.push(e); byKey.set(key, e);
    }
    e.fromSheets++;
  });
  all.forEach(e => { e[field] = e.manual + e.fromSheets; });
  return all.filter(e => e[field] > 0 || !e.auto).sort((a, b) => b[field] - a[field]).slice(0, 10);
}
function computeTopScorers(teams) { return sheetTops(teams, "goals"); }
function computeTopAssists(teams) { return sheetTops(teams, "assists"); }

/* Enregistrement différé du tableau final : l'admin peut taper plusieurs
   scores d'affilée, on n'écrit en base qu'une fois la frappe terminée. */
let bracketSaveTimer = null;
function queueBracketSave(competition) {
  clearTimeout(bracketSaveTimer);
  state.saving = true; updateSaveState();
  bracketSaveTimer = setTimeout(() => {
    run(db.saveBracket(competition), "Scores non enregistrés");
  }, 450);
}

/* Conserve le champ actif (et la position du curseur) lors d'un re-rendu. */
function captureFocus() {
  const el = document.activeElement;
  if (!el || !el.matches || !el.matches("input, select")) return null;
  const key = el.getAttribute("data-vb") || el.getAttribute("data-id") || el.id || null;
  if (!key) return null;
  const card = el.closest("[data-tie]");
  return { key, tie: card ? card.getAttribute("data-tie") : null, start: el.selectionStart };
}
function restoreFocus(f) {
  if (!f) return;
  const scope = f.tie ? document.querySelector('[data-tie="'+f.tie+'"]') : document;
  if (!scope) return;
  const el = scope.querySelector('[data-vb="'+f.key+'"], [data-id="'+f.key+'"], #'+CSS.escape(f.key));
  if (!el) return;
  el.focus();
  if (f.start != null && el.setSelectionRange && el.type !== "number") {
    try { el.setSelectionRange(f.start, f.start); } catch (e) {}
  }
}

/* ---------------- SÉLECTEUR DE COMPÉTITION ----------------
   Bouton de la compétition (ouvre la liste avec les images), puis les
   catégories de la compétition, seulement s'il y en a plusieurs. */
let compMenuOpen = false;
function compImageHtml(comp, size) {
  return comp && comp.imageUrl
    ? '<img src="'+esc(comp.imageUrl)+'" alt="" style="width:'+size+'px;height:'+size+'px"/>'
    : '<span class="comp-img-ph" style="width:'+size+'px;height:'+size+'px">'+icon("trophy", Math.round(size * 0.5))+'</span>';
}
function afterCategoryChange() {
  if (!canTab(state.tab)) state.tab = isStaff() ? "dashboard" : "home";
  renderAll();
}
function renderSwitcher() {
  const el = document.getElementById("switcher");
  const comp = curComp(), cats = catsOf(comp.id);
  el.innerHTML =
    '<button type="button" class="comp-pick" id="comp-pick" aria-haspopup="true" aria-expanded="'+compMenuOpen+'">' +
      compImageHtml(comp, 24) + '<span class="comp-pick-name">'+esc(compName(comp))+'</span>' +
      (comp.status === "terminee" ? '<span class="comp-arch">'+t("archive")+'</span>' : '') +
      '<span class="comp-caret">\u25BE</span></button>' +
    (cats.length > 1 ? cats.map(c => '<button type="button" class="cat-btn'+(c.id === state.competition ? ' active' : '')+'" data-cat="'+esc(c.id)+'">'+esc(c.name)+'</button>').join("") : '');
  el.querySelectorAll(".cat-btn").forEach(b => b.onclick = () => { selectCategory(b.dataset.cat); afterCategoryChange(); });
  document.getElementById("comp-pick").onclick = (e) => { e.stopPropagation(); compMenuOpen = !compMenuOpen; renderCompMenu(); };
  renderCompMenu();
}
function renderCompMenu() {
  let menu = document.getElementById("comp-menu");
  if (!compMenuOpen) { if (menu) menu.remove(); document.removeEventListener("click", closeCompMenuOutside); return; }
  if (!menu) {
    menu = document.createElement("div");
    menu.id = "comp-menu"; menu.className = "comp-menu";
    document.getElementById("switcher").appendChild(menu);
  }
  const list = state.competitions.filter(c => catsOf(c.id).length).sort(compSort);
  const live = list.filter(c => c.status !== "terminee"), arch = list.filter(c => c.status === "terminee");
  const card = comp => {
    const cats = catsOf(comp.id);
    return '<button type="button" class="comp-card'+(comp.id === curComp().id ? ' active' : '')+'" data-comp="'+esc(comp.id)+'">' +
      '<span class="comp-card-img">'+compImageHtml(comp, 56)+'</span>' +
      '<span class="comp-card-txt"><b>'+esc(compName(comp))+'</b>' +
        '<small><span class="comp-st '+comp.status+'">'+esc(compStatusLabel(comp.status))+'</span>' +
        (cats.length > 1 ? ' \u00b7 '+cats.map(c => esc(c.name)).join(", ") : '')+'</small></span></button>';
  };
  menu.innerHTML =
    '<div class="comp-menu-title">'+t("competitions")+'</div>' + live.map(card).join("") +
    (arch.length ? '<div class="comp-menu-title">'+t("archives")+'</div>' + arch.map(card).join("") : '') +
    (!list.length ? '<p class="empty-note">'+t("no_competition")+'</p>' : '');
  menu.querySelectorAll("[data-comp]").forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    const cats = catsOf(b.dataset.comp);
    const keep = cats.find(c => c.id === state.competition);
    selectCategory((keep || cats[0]).id);
    compMenuOpen = false;
    state.tab = isStaff() && state.tab !== "home" && canTab(state.tab) ? state.tab : "home";
    afterCategoryChange();
    window.scrollTo(0, 0);
  });
  document.removeEventListener("click", closeCompMenuOutside);
  setTimeout(() => document.addEventListener("click", closeCompMenuOutside), 0);
}
function closeCompMenuOutside(e) {
  const menu = document.getElementById("comp-menu");
  if (menu && !menu.contains(e.target)) { compMenuOpen = false; renderCompMenu(); const b = document.getElementById("comp-pick"); if (b) b.setAttribute("aria-expanded", "false"); }
}

/* ---------------- RENDU : EN-TÊTE ---------------- */
function renderHeader() {
  document.body.className = curCat().theme === "bleu" ? "uni" : "hs";
  renderSwitcher();

  const tabsEl = document.getElementById("tabs");
  tabsEl.innerHTML = "";
  const pub = ["home","news","calendar","standings"].concat(state.disciplineReady ? ["discipline"] : []).concat(["teams","scorers","assists","partners","contact"]).map(k => [k, t("tab_" + k)]);
  const adm = STAFF_TABS.filter(t => t[2]()).map(t => [t[0], t[1]]);
  const list = isStaff() ? adm.concat(pub) : pub;
  list.forEach(([key,label]) => {
    const b = document.createElement("button");
    b.textContent = label;
    b.className = state.tab === key ? "active" : "";
    b.onclick = () => { state.tab = key; state.selectedTeamId = null; editingScorerId = null; editingAssisterId = null; closeMenu(); renderAll(); window.scrollTo(0, 0); };
    tabsEl.appendChild(b);
  });

  const actionEl = document.getElementById("header-action");
  actionEl.innerHTML = langSwitchHtml();
  actionEl.querySelectorAll("[data-lang]").forEach(b => b.onclick = () => setLang(b.dataset.lang));
  if (isStaff()) {
    const b = document.createElement("button");
    b.className = "btn btn-ghost";
    b.innerHTML = icon("logout",14) + " Déconnexion";
    b.onclick = async () => {
      await sb.auth.signOut();
      applyStaff(null); state.tab = "home"; renderAll();
    };
    actionEl.appendChild(b);
  }

  renderBrandHeader();
  renderSiteFooter();
}

/* Tableaux lisibles sur téléphone : chaque cellule reçoit le titre de sa colonne
   (data-label) ; sous 760 px, le CSS affiche chaque ligne comme une fiche.
   Fonctionne tout seul pour tous les tableaux, présents et futurs. */
function labelTables(root) {
  (root || document).querySelectorAll("table.staff-table").forEach(tbl => {
    const heads = Array.from(tbl.querySelectorAll("thead th")).map(th => th.textContent.trim());
    if (!heads.length) return;
    tbl.querySelectorAll("tbody tr").forEach(tr => {
      let col = 0;
      Array.from(tr.children).forEach(td => {
        if (!td.hasAttribute("data-label") && !td.hasAttribute("colspan") && heads[col]) td.setAttribute("data-label", heads[col]);
        col += Number(td.getAttribute("colspan") || 1);
      });
    });
  });
}
let labelQueued = false;
new MutationObserver(() => {
  if (labelQueued) return;
  labelQueued = true;
  requestAnimationFrame(() => { labelQueued = false; labelTables(document.getElementById("main")); });
}).observe(document.documentElement, { childList: true, subtree: true });

/* Menu sur téléphone : les onglets se replient derrière un bouton. */
function closeMenu() {
  const h = document.querySelector("header"), b = document.getElementById("menu-toggle");
  if (h) h.classList.remove("open");
  if (b) b.setAttribute("aria-expanded", "false");
}
document.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("menu-toggle");
  if (b) b.onclick = () => {
    const h = document.querySelector("header");
    const open = !h.classList.contains("open");
    h.classList.toggle("open", open);
    b.setAttribute("aria-expanded", open ? "true" : "false");
  };
});

function renderBrandHeader() {
  const el = document.getElementById("brand-header");
  if (state.orgLogo) { const fav = document.getElementById("favicon"); if (fav && fav.href !== state.orgLogo) fav.href = state.orgLogo; }
  const logoInner = state.orgLogo
    ? '<img src="'+state.orgLogo+'"/>'
    : icon("shield", 30, "var(--textDim)");
  el.innerHTML =
    '<div class="brand-logo-upload'+(can("coordination")?" editable":"")+'" id="org-logo-upload" title="'+(can("coordination")?"Changer le logo de la NSA":"")+'">'+logoInner+
    (can("coordination") ? '<input type="file" id="org-logo-input" accept="image/*" style="display:none"/>' : '') +
    '</div>' +
    '<h1 class="brand-title">National Sports Association</h1>' +
    '<div class="brand-edition">'+esc(state.editions[state.competition] || compFullLabel())+'</div>';
  if (can("coordination")) {
    const upload = document.getElementById("org-logo-upload");
    const input = document.getElementById("org-logo-input");
    upload.onclick = () => input.click();
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const url = await uploadImageOrNull(file, "org");
      if (!url) return;
      state.orgLogo = url;
      await run(db.setSetting("org_logo", url), "Logo non enregistré");
      renderAll();
    };
  }
}

function renderSiteFooter() {
  const el = document.getElementById("site-footer");
  if (isStaff()) { el.style.display = "none"; return; }
  el.style.display = "block";
  const socials = SOCIALS.map(([k]) => [k, state.footer.social[k]]).filter(([,url]) => url);
  const link = (tab, key) => '<li><button type="button" data-go="'+tab+'">'+esc(t(key))+'</button></li>';
  el.innerHTML =
    '<div class="ft-inner"><div class="ft-cols">' +
      '<div class="ft-brand"><div class="ft-logo">'+(state.orgLogo ? '<img src="'+state.orgLogo+'" alt="NSA"/>' : '<span>NSA</span>')+'</div>' +
        '<div><b>National Sports Association</b><p>'+esc(t("footer_desc"))+'</p></div></div>' +
      '<div><h4>'+esc(t("ft_comp"))+'</h4><ul>'+link("calendar","tab_calendar")+link("teams","tab_teams")+link("scorers","tab_scorers")+link("assists","tab_assists")+'</ul></div>' +
      '<div><h4>'+esc(t("ft_org"))+'</h4><ul>'+link("news","tab_news")+link("partners","tab_partners")+link("contact","tab_contact")+'</ul></div>' +
      '<div><h4>'+esc(t("ft_contact"))+'</h4>' +
        (state.footer.address ? '<p class="address">'+icon("mapPin",14)+' '+esc(state.footer.address)+'</p>' : '') +
        (socials.length ? '<div class="social-row">'+socials.map(([name,url]) =>
          '<a class="social-circle" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(name)+'">'+icon(name,17)+'</a>').join("")+'</div>' : '') +
      '</div>' +
    '</div>' +
    '<div class="ft-bottom"><span>\u00a9 '+new Date().getFullYear()+' National Sports Association</span><a href="#admin" class="staff-link">'+t("staff_area")+'</a></div></div>';
  el.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { state.tab = b.dataset.go; state.selectedTeamId = null; renderAll(); window.scrollTo(0, 0); });
}

/* ---------------- RENDU : ACCUEIL ---------------- */
let sliderIndex = 0, sliderTimer = null;
function renderHero(container) {
  const slides = cur().sliders;
  clearInterval(sliderTimer);
  if (sliderIndex >= slides.length) sliderIndex = 0;

  if (slides.length === 0) {
    container.innerHTML =
      '<div class="hero"><div class="hero-empty">' +
      '<span class="eyebrow">' + esc(compFullLabel().toUpperCase()) + '</span>' +
      '<h1>National Sports Association</h1>' +
      '<p>'+t("hero_empty")+'</p>' +
      '</div></div>';
    return;
  }
  const slide = slides[sliderIndex];
  container.innerHTML =
    '<div class="hero has-image">' +
    '<img src="' + slide.url + '" alt="' + esc(slide.caption||"") + '"/>' +
    '<div class="hero-overlay"></div>' +
    (slide.caption ? '<div class="hero-caption"><span class="tag">'+esc(compLabel().toUpperCase())+'</span><p>'+esc(slide.caption)+'</p></div>' : '') +
    (slides.length > 1 ? (
      '<button class="hero-arrow left" id="hero-prev">'+icon("chevLeft",20,"#fff")+'</button>' +
      '<button class="hero-arrow right" id="hero-next">'+icon("chevRight",20,"#fff")+'</button>' +
      '<div class="hero-dots" id="hero-dots"></div>'
    ) : "") +
    '</div>';

  if (slides.length > 1) {
    document.getElementById("hero-prev").onclick = () => { sliderIndex = (sliderIndex - 1 + slides.length) % slides.length; renderHero(container); };
    document.getElementById("hero-next").onclick = () => { sliderIndex = (sliderIndex + 1) % slides.length; renderHero(container); };
    const dotsEl = document.getElementById("hero-dots");
    slides.forEach((_, i) => {
      const d = document.createElement("span");
      d.className = i === sliderIndex ? "active" : "";
      d.onclick = () => { sliderIndex = i; renderHero(container); };
      dotsEl.appendChild(d);
    });
    sliderTimer = setInterval(() => { sliderIndex = (sliderIndex + 1) % slides.length; renderHero(container); }, 5000);
  }
}

function crestHtml(team, size) {
  size = size || 40;
  if (typeof team === "string") team = { name: team, logo: null };
  if (team.logo) {
    return '<div class="crest" style="width:'+size+'px;height:'+size+'px;background:var(--surfaceAlt);padding:2px"><img src="'+team.logo+'" style="width:100%;height:100%;object-fit:contain;border-radius:6px"/></div>';
  }
  return '<div class="crest" style="width:'+size+'px;height:'+size+'px;font-size:'+(size*0.36)+'px">'+esc(initials(team.name))+'</div>';
}

function renderTeamsGrid(teams, container, limit) {
  const list = limit ? teams.slice(0, limit) : teams;
  container.innerHTML = "";
  container.className = "teams-grid";
  list.forEach(team => {
    const card = document.createElement("button");
    card.className = "team-card";
    card.innerHTML = crestHtml(team, 46) + '<div class="team-info"><div class="team-name">'+esc(team.name)+'</div><div class="team-sub">'+esc(team.abbreviation || team.institution)+'</div></div>';
    card.onclick = () => { state.selectedTeamId = team.id; state.tab = "teams"; renderAll(); };
    container.appendChild(card);
  });
}

/* ---------------- RENDU : MEILLEURS BUTEURS ---------------- */
let editingScorerId = null;
let editingAssisterId = null;
function scorerAvatarHtml(p) {
  if (p.photoUrl) return '<div class="scorer-avatar" style="overflow:hidden;padding:0"><img src="'+p.photoUrl+'" style="width:100%;height:100%;object-fit:cover;border-radius:50%"/></div>';
  return '<div class="scorer-avatar">'+icon("user",20,"var(--textDim)")+'</div>';
}
function renderTopScorers(teams, container, editable) {
  const scorers = computeTopScorers(teams);
  container.innerHTML = "";

  if (editable) {
    const addPanel = document.createElement("div");
    addPanel.className = "panel";
    addPanel.style.marginBottom = "16px";
    addPanel.innerHTML =
      '<h3 style="margin-bottom:10px">Ajouter un joueur</h3>' +
      '<div class="field-row">' +
        '<select id="ts-team" style="flex:1 1 180px">' + cur().teams.map(t => '<option value="'+t.id+'">'+esc(t.name)+'</option>').join("") + '</select>' +
        '<input type="text" id="ts-first" placeholder="Prénom" style="flex:1 1 130px"/>' +
        '<input type="text" id="ts-last" placeholder="Nom" style="flex:1 1 130px"/>' +
        '<input type="number" id="ts-number" placeholder="N° maillot" style="flex:0 0 90px"/>' +
        '<select id="ts-position" style="flex:0 0 150px">' + POSITIONS.map(p => '<option value="'+p+'">'+esc(posLabel(p))+'</option>').join("") + '</select>' +
        '<input type="number" id="ts-goals" placeholder="Buts" style="flex:0 0 90px"/>' +
        '<input type="file" id="ts-photo" accept="image/*" style="flex:0 0 170px;font-size:12px"/>' +
        '<button class="btn btn-primary" id="ts-add-btn">'+icon("plus",15)+' Ajouter le joueur</button>' +
      '</div>';
    container.appendChild(addPanel);
    document.getElementById("ts-add-btn").onclick = async () => {
      const teamId = document.getElementById("ts-team").value;
      const team = findTeam(teamId);
      if (!team) return;
      const firstName = document.getElementById("ts-first").value.trim();
      const lastName = document.getElementById("ts-last").value.trim();
      const number = Number(document.getElementById("ts-number").value) || 0;
      const position = document.getElementById("ts-position").value;
      const goals = Number(document.getElementById("ts-goals").value) || 0;
      if (!firstName) return;
      const photoFile = document.getElementById("ts-photo").files[0];
      const photoUrl = photoFile ? await uploadImageOrNull(photoFile, "scorers") : null;
      const player = { id: team.id+"-sc"+Date.now(), firstName, lastName, number, position, goals, sortOrder: team.players.length, isScorer: true, photoUrl };
      const ok = await run(db.insertPlayers([player], team.id), "Joueur non ajouté");
      if (!ok) return;
      team.players.push(player);
      renderAll();
    };
  }

  scorers.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "scorer-row" + (i === 0 ? " top" : "");
    if (editable && !p.auto && editingScorerId === p.id) {
      row.innerHTML =
        '<div class="scorer-rank">'+(i+1)+'</div>' +
        scorerAvatarHtml(p) +
        '<div class="scorer-info" style="display:flex;flex-direction:column;gap:6px">' +
          '<div style="display:flex;gap:6px"><input type="text" id="sc-fn" value="'+esc(p.firstName)+'" style="flex:1;font-size:13px;padding:6px 8px"/><input type="text" id="sc-ln" value="'+esc(p.lastName)+'" style="flex:1;font-size:13px;padding:6px 8px"/></div>' +
          '<select id="sc-team" style="font-size:12.5px;padding:6px 8px">' + cur().teams.map(t => '<option value="'+t.id+'"'+(String(t.id)===String(p.teamId)?" selected":"")+'>'+esc(t.name)+'</option>').join("") + '</select>' +
          '<select id="sc-position" style="font-size:12.5px;padding:6px 8px">' + POSITIONS.map(pos => '<option value="'+pos+'"'+(pos===p.position?" selected":"")+'>'+esc(posLabel(pos))+'</option>').join("") + '</select>' +
          '<input type="file" id="sc-photo" accept="image/*" style="font-size:11.5px"/>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px">' +
          '<input type="number" id="sc-goals" value="'+p.manual+'" title="Buts saisis à la main" style="width:52px;padding:6px 8px;font-size:13px;text-align:center"/>' +
          (p.fromSheets ? '<span class="sheet-hint">+'+p.fromSheets+' feuilles</span>' : '') +
          '<button class="btn btn-primary btn-sm" id="sc-save">'+icon("check",14)+'</button>' +
        '</div>';
      container.appendChild(row);
      row.querySelector("#sc-save").onclick = async () => {
        const newTeamId = row.querySelector("#sc-team").value;
        const oldTeam = findTeam(p.teamId);
        const player = oldTeam.players.find(pl => pl.id === p.id);
        const photoFile = row.querySelector("#sc-photo").files[0];
        const photoUrl = photoFile ? await uploadImageOrNull(photoFile, "scorers") : p.photoUrl;
        const patch = {
          first_name: row.querySelector("#sc-fn").value,
          last_name: row.querySelector("#sc-ln").value,
          goals: Number(row.querySelector("#sc-goals").value) || 0,
          position: row.querySelector("#sc-position").value,
          team_id: newTeamId,
          photo_url: photoUrl,
        };
        const ok = await run(db.updatePlayer(p.id, patch), "Buteur non enregistré");
        if (!ok) return;
        player.firstName = patch.first_name;
        player.lastName = patch.last_name;
        player.goals = patch.goals;
        player.position = patch.position;
        player.photoUrl = photoUrl;
        if (String(newTeamId) !== String(p.teamId)) {
          oldTeam.players = oldTeam.players.filter(pl => pl.id !== p.id);
          player.teamId = newTeamId;
          findTeam(newTeamId).players.push(player);
        }
        editingScorerId = null;
        renderAll();
      };
    } else {
      row.innerHTML =
        '<div class="scorer-rank">'+(i+1)+'</div>' +
        scorerAvatarHtml(p) +
        '<div class="scorer-info"><div style="font-weight:700;font-size:15px">'+esc(p.firstName)+' '+esc(p.lastName)+'</div><div style="color:var(--textDim);font-size:12.5px">'+esc(p.teamName)+(editable && p.fromSheets ? ' · <span class="sheet-hint">'+(p.manual ? p.manual+' à la main + ' : '')+p.fromSheets+' via les feuilles de match</span>' : '')+'</div></div>' +
        '<div class="scorer-goals"><div class="n" style="display:flex;align-items:center;gap:8px;justify-content:flex-end">'+soccerBallIcon(28)+p.goals+'</div><div class="label">'+t("goals_uc")+'</div></div>' +
        (editable && !p.auto ? (
          '<span class="icon-btn" id="edit-sc-'+p.id+'" style="cursor:pointer;margin-left:8px">'+icon("edit",14)+'</span>' +
          (canManageTeams() ? '<span class="icon-btn danger" id="del-sc-'+p.id+'" style="cursor:pointer;margin-left:6px">'+icon("trash",14)+'</span>' : '')
        ) : "");
      container.appendChild(row);
      if (editable && !p.auto) {
        row.querySelector("#edit-sc-"+p.id).onclick = () => { editingScorerId = p.id; renderTopScorers(teams, container, editable); };
        const delsc = row.querySelector("#del-sc-"+p.id);
        if (delsc) delsc.onclick = async () => {
          const team = findTeam(p.teamId);
          const ok = await run(db.deletePlayer(p.id), "Joueur non supprimé");
          if (!ok) return;
          if (team) team.players = team.players.filter(pl => pl.id !== p.id);
          renderAll();
        };
      }
    }
  });
}

function renderHome(main) {
  const comp = cur();
  /* Chiffres de la compétition affichée. */
  let played = 0, goals = 0;
  categoryResults().forEach(r => { played++; goals += r.sa + r.sb; });
  const now = Date.now() - 3 * 3600 * 1000;
  const matches = comp.matches.slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const upcoming = matches.filter(m => new Date(m.startsAt).getTime() >= now && m.status !== "termine" && m.status !== "annule");

  /* Derniers résultats : matchs du calendrier avec score, sinon scores du tableau. */
  let results = matches.filter(m => !upcoming.includes(m)).reverse()
    .map(m => { const mt = matchTeams(m); return { a: mt.a, b: mt.b, score: matchScore(m, mt.tie), label: mt.tie ? roundLabel(mt.tie.round) + (m.leg ? (m.leg === 1 ? " · " + t("leg1") : " · " + t("leg2")) : "") : "", date: m.startsAt }; })
    .filter(r => r.score);
  if (!results.length) {
    ["final","sf","qf","round16"].forEach(r => comp.bracket[r].forEach(tie => {
      [[tie.leg2, "retour"], [tie.leg1, tie.isSingleMatch ? "" : "aller"]].forEach(([leg, lbl]) => {
        if (leg && legComplete(leg) && !(tie.isSingleMatch && lbl === "retour"))
          results.push({ a: findTeam(tie.teamAId), b: findTeam(tie.teamBId), score: leg.scoreA + " - " + leg.scoreB, label: roundLabel(tie.round) + (lbl ? " · " + t(lbl === "aller" ? "leg1" : "leg2") : ""), date: null });
      });
    }));
  }
  results = results.slice(0, 4);

  const teamCell = (team, right) => '<div class="hm-team'+(right ? ' right' : '')+'">'+(right ? '<span>'+esc(team ? team.name : t("tbd"))+'</span>'+crestHtml(team || "?", 30) : crestHtml(team || "?", 30)+'<span>'+esc(team ? team.name : t("tbd"))+'</span>')+'</div>';
  const partners = state.partners.filter(p => p.scope === "ALL" || p.scope === state.competition);

  main.innerHTML =
    '<div class="home">' +
    '<div id="hero-container"></div>' +
    compIntroHtml() +

    '<div class="hm-stats">' +
      '<div class="hm-stat"><b>'+comp.teams.length+'</b><span>'+t("st_teams")+'</span></div>' +
      '<div class="hm-stat"><b>'+played+'</b><span>'+t("st_played")+'</span></div>' +
      '<div class="hm-stat"><b>'+goals+'</b><span>'+t("st_goals")+'</span></div>' +
      '<div class="hm-stat"><b>'+upcoming.length+'</b><span>'+t("st_upcoming")+'</span></div>' +
    '</div>' +

    '<div class="hm-two">' +
      '<section><div class="hm-head"><h2>'+t("last_results")+'</h2><button class="hm-link" data-go="calendar">'+t("see_all")+'</button></div>' +
        '<div class="hm-card">' + (results.length ? results.map(r =>
          '<div class="hm-match">'+teamCell(r.a)+'<div class="hm-mid"><b class="hm-score">'+esc(r.score)+'</b>'+(r.label ? '<small>'+esc(r.label)+'</small>' : '')+'</div>'+teamCell(r.b, true)+'</div>').join("")
          : '<p class="empty-note">'+t("no_results")+'</p>') + '</div></section>' +
      '<section><div class="hm-head"><h2>'+t("next_matches")+'</h2><button class="hm-link" data-go="calendar">'+t("calendar_link")+'</button></div>' +
        '<div class="hm-card">' + (upcoming.length ? upcoming.slice(0, 4).map(m => {
          const mt = matchTeams(m);
          return '<div class="hm-match">'+teamCell(mt.a)+'<div class="hm-mid hm-when"><b>'+esc(new Date(m.startsAt).toLocaleDateString(loc(), { weekday: "short", day: "numeric", month: "short" }))+' · '+fmtTime(m.startsAt)+'</b><small>'+esc(m.venue || (mt.tie ? roundLabel(mt.tie.round) : ""))+(m.status === "reporte" ? ' · '+t("postponed") : '')+'</small></div>'+teamCell(mt.b, true)+'</div>';
        }).join("") : '<p class="empty-note">'+t("no_calendar")+'</p>') + '</div></section>' +
    '</div>' +

    homeStandingsHtml() +

    '<section><div class="hm-head"><h2>'+t("news")+'</h2><button class="hm-link" data-go="news">'+t("all_news")+'</button></div><div id="hm-news" class="news-grid hm-news"></div></section>' +

    (hasBracket() ? '<div id="visual-bracket-container"></div>' : '') +

    (partners.length ? '<section><div class="hm-head"><h2>'+t("our_partners")+'</h2><button class="hm-link" data-go="partners">'+t("see_all_partners")+'</button></div>' +
      '<div class="hm-partners">' + partners.slice(0, 12).map(p => {
        const inner = partnerLogoHtml(p, 56) + '<span>'+esc(p.name)+'</span>';
        return p.website ? '<a class="hm-partner" href="'+esc(p.website)+'" target="_blank" rel="noopener noreferrer" title="'+esc(p.name)+'">'+inner+'</a>' : '<div class="hm-partner" title="'+esc(p.name)+'">'+inner+'</div>';
      }).join("") + '</div></section>' : '') +

    '<div class="hm-cta"><div><h2>'+t("cta_title")+'</h2><p>'+t("cta_text")+'</p></div>' +
      '<button class="btn hm-cta-btn" data-go="contact">'+t("contact_us")+'</button></div>' +
    '</div>';

  renderHero(document.getElementById("hero-container"));
  if (hasBracket()) renderVisualBracket(document.getElementById("visual-bracket-container"));
  main.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { state.tab = b.dataset.go; state.selectedTeamId = null; renderAll(); window.scrollTo(0, 0); });
  fillHomeNews();
}

/* Présentation de la compétition (image, saison, statut, description), si elle est renseignée. */
function compIntroHtml() {
  const comp = curComp(), cats = catsOf(comp.id);
  if (!comp.imageUrl && !comp.description && comp.status !== "terminee") return "";
  return '<div class="comp-intro">' +
    (comp.imageUrl ? '<img class="comp-intro-img" src="'+esc(comp.imageUrl)+'" alt=""/>' : '') +
    '<div class="comp-intro-txt"><span class="comp-st '+comp.status+'">'+esc(compStatusLabel(comp.status))+'</span>' +
      '<h2>'+esc(compName(comp))+'</h2>' +
      (cats.length > 1 ? '<p class="comp-intro-cats">'+cats.map(c => esc(c.name)).join(" \u00b7 ")+'</p>' : '') +
      (comp.description ? '<p>'+esc(comp.description)+'</p>' : '') +
      (comp.status === "terminee" ? '<p class="comp-intro-arch">'+t("archive_note")+'</p>' : '') +
    '</div></div>';
}
/* Encart « Top 5 » du classement sur l'accueil. */
function homeStandingsHtml() {
  const tables = computeStandings();
  if (!tables.some(tbl => tbl.rows.some(r => r.p))) return "";
  const many = tables.length > 1;
  return '<section><div class="hm-head"><h2>'+t("tab_standings")+'</h2><button class="hm-link" data-go="standings">'+t("see_standings")+'</button></div>' +
    '<div class="hm-standings'+(many ? ' many' : '')+'">' + tables.slice(0, 4).map(tbl =>
      '<div class="hm-card">'+(many ? '<h4 class="hm-st-group">'+(tbl.group ? t("group")+' '+esc(tbl.group) : t("no_group"))+'</h4>' : '') +
        tbl.rows.slice(0, many ? 4 : 5).map(r => '<div class="hm-st-row"><span class="hm-st-rk">'+r.rank+'</span>'+crestHtml(r.team, 24)+'<span class="hm-st-name">'+esc(r.team.name)+'</span><span class="hm-st-p">'+r.p+' '+t("sh_p")+'</span><b>'+r.pts+'</b></div>').join("") +
      '</div>').join("") + '</div></section>';
}

/* Les 3 dernières actualités, chargées après l'affichage de l'accueil. */
async function fillHomeNews() {
  if (!newsPublic.loaded) await loadMorePublicNews();
  const box = document.getElementById("hm-news");
  if (!box) return;
  const list = newsPublic.items.filter(newsScopeOk).slice(0, 3);
  box.innerHTML = list.length ? list.map(n =>
    '<button class="news-card'+(n.pinned ? ' pinned' : '')+'" data-id="'+n.id+'">' +
      (n.cover_url ? '<img src="'+n.cover_url+'" alt=""/>' : '<div class="news-noimg">NSA</div>') +
      '<div class="news-card-body"><div class="news-date">'+newsDate(n.published_at)+'</div><h3>'+esc(n.title)+'</h3>'+(n.summary ? '<p>'+esc(n.summary)+'</p>' : '')+'</div></button>'
  ).join("") : '<p class="empty-note">'+t("no_news_home")+'</p>';
  box.querySelectorAll(".news-card").forEach(c => c.onclick = () => { newsPublic.openId = c.dataset.id; state.tab = "news"; renderAll(); window.scrollTo(0, 0); });
}

/* ---------------- RENDU : ÉQUIPES / FICHE ÉQUIPE ---------------- */
function renderTeamDetail(main, team) {
  const wrap = document.createElement("div");
  const back = document.createElement("button");
  back.className = "back-btn";
  back.innerHTML = icon("chevLeft",16) + " " + t("all_teams");
  back.onclick = () => { state.selectedTeamId = null; renderAll(); };
  wrap.appendChild(back);

  const head = document.createElement("div");
  head.className = "team-detail-head";
  const nameHtml = state.editingTeamName
    ? '<div style="display:flex;gap:8px"><input type="text" id="team-name-input" value="'+esc(team.name)+'"/><button class="btn btn-primary btn-sm" id="save-team-name">'+icon("check",15)+'</button></div>'
    : '<h2>'+esc(team.name)+' '+(canManageTeams() ? '<span class="icon-btn" id="edit-team-name" style="cursor:pointer">'+icon("edit",15)+'</span>' : '')+'</h2>';
  const crestBlock = canManageTeams()
    ? '<div style="position:relative;cursor:pointer" id="team-logo-upload" title="Changer le logo de l\u2019équipe">'+crestHtml(team,64)+'<div style="position:absolute;bottom:-4px;right:-4px;width:22px;height:22px;border-radius:50%;background:var(--primary);display:flex;align-items:center;justify-content:center;border:2px solid var(--bg)">'+icon("camera",11,"#fff")+'</div><input type="file" id="team-logo-input" accept="image/*" style="display:none"/></div>'
    : crestHtml(team,64);
  const abbrHtml = canManageTeams()
    ? (state.editingTeamAbbr
        ? '<div style="display:flex;gap:6px;margin-top:6px"><input type="text" id="team-abbr-input" value="'+esc(team.abbreviation||'')+'" maxlength="12" style="width:140px;padding:5px 8px;font-size:12.5px"/><button class="btn btn-primary btn-sm" id="save-team-abbr">'+icon("check",13)+'</button></div>'
        : '<p style="color:var(--textDim);margin:4px 0 0;display:flex;align-items:center;gap:6px">'+esc(team.abbreviation||"Pas d\u2019abréviation")+' <span class="icon-btn" id="edit-team-abbr" style="cursor:pointer">'+icon("edit",12)+'</span></p>')
    : '';
  head.innerHTML = crestBlock +
    '<div style="flex:1;min-width:200px">'+nameHtml+abbrHtml+'</div>' +
    (canManageTeams() ? '<button class="btn btn-danger" id="delete-team">'+icon("trash",15)+' Supprimer l\u2019équipe</button>' : '');
  wrap.appendChild(head);


  const grid = document.createElement("div");
  grid.className = "players-grid";
  team.players.filter(p => !p.isScorer && !p.isAssister).forEach(p => {
    const row = document.createElement("div");
    row.className = "player-row";
    if (state.editingPlayerId === p.id) {
      row.innerHTML =
        '<div class="player-num">'+p.number+'</div>' +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px">' +
        '<div style="display:flex;gap:6px"><input type="text" id="edit-fn" value="'+esc(p.firstName)+'" style="flex:1;font-size:13px;padding:6px 8px"/><input type="text" id="edit-ln" value="'+esc(p.lastName)+'" style="flex:1;font-size:13px;padding:6px 8px"/></div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">' +
        '<select id="edit-pos" style="font-size:12px;padding:6px 8px">'+POSITIONS.map(pos=>'<option value="'+pos+'"'+(pos===p.position?' selected':'')+'>'+esc(posLabel(pos))+'</option>').join("")+'</select>' +
        '<input type="number" id="edit-num" value="'+p.number+'" style="width:56px;font-size:12px;padding:6px 8px"/>' +
        '<input type="number" id="edit-goals" value="'+p.goals+'" style="width:56px;font-size:12px;padding:6px 8px" title="Buts"/>' +
        '<button class="btn btn-primary btn-sm" id="save-player">'+icon("check",14)+'</button>' +
        '</div></div>';
      grid.appendChild(row);
      row.querySelector("#save-player").onclick = async () => {
        const patch = {
          first_name: row.querySelector("#edit-fn").value,
          last_name: row.querySelector("#edit-ln").value,
          position: row.querySelector("#edit-pos").value,
          number: Number(row.querySelector("#edit-num").value) || 0,
          goals: Number(row.querySelector("#edit-goals").value) || 0,
        };
        const ok = await run(db.updatePlayer(p.id, patch), "Joueur non enregistré");
        if (!ok) return;
        p.firstName = patch.first_name; p.lastName = patch.last_name;
        p.position = patch.position; p.number = patch.number; p.goals = patch.goals;
        state.editingPlayerId = null;
        renderAll();
      };
    } else {
      row.innerHTML =
        '<div class="player-num">'+p.number+'</div>' +
        '<div style="flex:1;min-width:0;display:flex;align-items:center;justify-content:space-between;gap:8px">' +
        '<div style="min-width:0"><div class="player-name">'+esc(p.firstName)+' '+esc(p.lastName)+'</div><div class="player-sub">'+esc(posLabel(p.position))+'</div></div>' +
        (state.isAdmin ? '<span class="icon-btn" id="edit-p-'+p.id+'" style="cursor:pointer;flex-shrink:0">'+icon("edit",14)+'</span>' : '') +
        '</div>';
      grid.appendChild(row);
      if (state.isAdmin) {
        row.querySelector("#edit-p-"+p.id).onclick = () => { state.editingPlayerId = p.id; renderAll(); };
      }
    }
  });
  wrap.appendChild(grid);
  main.innerHTML = "";
  main.appendChild(wrap);

  if (state.editingTeamName) {
    document.getElementById("save-team-name").onclick = async () => {
      const name = document.getElementById("team-name-input").value;
      const ok = await run(db.updateTeam(team.id, { name }), "Nom d'équipe non enregistré");
      if (!ok) return;
      team.name = name;
      state.editingTeamName = false;
      renderAll();
    };
  } else if (canManageTeams()) {
    const editBtn = document.getElementById("edit-team-name");
    if (editBtn) editBtn.onclick = () => { state.editingTeamName = true; renderAll(); };
  }
  if (canManageTeams()) {
    if (state.editingTeamAbbr) {
      const saveAbbrBtn = document.getElementById("save-team-abbr");
      if (saveAbbrBtn) saveAbbrBtn.onclick = async () => {
        const abbreviation = document.getElementById("team-abbr-input").value.trim().toUpperCase();
        const ok = await run(db.updateTeam(team.id, { abbreviation }), "Abréviation non enregistrée");
        if (!ok) return;
        team.abbreviation = abbreviation;
        state.editingTeamAbbr = false;
        renderAll();
      };
    } else {
      const editAbbrBtn = document.getElementById("edit-team-abbr");
      if (editAbbrBtn) editAbbrBtn.onclick = () => { state.editingTeamAbbr = true; renderAll(); };
    }
  }
  if (canManageTeams()) {
    const delBtn = document.getElementById("delete-team");
    if (delBtn) delBtn.onclick = async () => {
      if (!confirm("Supprimer définitivement " + team.name + " et tous ses joueurs ?")) return;
      const ok = await run(db.deleteTeam(team.id), "Équipe non supprimée");
      if (!ok) return;
      cur().teams = cur().teams.filter(t => t.id !== team.id);
      clearTeamFromBracket(team.id);
      state.selectedTeamId = null;
      renderAll();
    };
    const logoUpload = document.getElementById("team-logo-upload");
    const logoInput = document.getElementById("team-logo-input");
    if (logoUpload && logoInput) {
      logoUpload.onclick = () => logoInput.click();
      logoInput.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const url = await uploadImageOrNull(file, "teams");
        if (!url) return;
        const ok = await run(db.updateTeam(team.id, { logo_url: url }), "Logo non enregistré");
        if (!ok) return;
        team.logo = url;
        renderAll();
      };
    }
  }
}

/* Une équipe supprimée disparaît aussi des confrontations (la base met les
   références à NULL via ON DELETE SET NULL ; on aligne l'état local). */
function clearTeamFromBracket(teamId) {
  const b = cur().bracket;
  ["round16","qf","sf","final"].forEach(round => b[round].forEach(tie => {
    if (tie.teamAId === teamId) tie.teamAId = null;
    if (tie.teamBId === teamId) tie.teamBId = null;
  }));
}

function renderTeamsTab(main) {
  if (state.selectedTeamId) {
    const team = findTeam(state.selectedTeamId);
    if (team) { renderTeamDetail(main, team); return; }
  }
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("users",16)+'</span>'+esc(compLabel())+' \u00b7 '+t("teams")+'</div><div id="teams-tab-grid"></div>';
  if (cur().teams.length === 0) {
    document.getElementById("teams-tab-grid").innerHTML =
      '<p class="empty-note">'+t("no_teams")+'</p>';
    return;
  }
  renderTeamsGrid(cur().teams, document.getElementById("teams-tab-grid"));
}

function renderScorersTab(main) {
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("crown",16,"#f5c542")+'</span>'+esc(compLabel())+' \u00b7 '+t("top_scorers")+'</div><div id="scorers-tab-list"></div>';
  renderTopScorers(cur().teams, document.getElementById("scorers-tab-list"), state.isAdmin);
}

function renderAssistsTab(main) {
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("crown",16,"#60a5fa")+'</span>'+esc(compLabel())+' \u00b7 '+t("top_assists")+'</div><div id="assists-tab-list"></div>';
  renderTopAssists(cur().teams, document.getElementById("assists-tab-list"), state.isAdmin);
}

function renderTopAssists(teams, container, editable) {
  const assisters = computeTopAssists(teams);
  container.innerHTML = "";

  if (editable) {
    const addPanel = document.createElement("div");
    addPanel.className = "panel";
    addPanel.style.marginBottom = "16px";
    addPanel.innerHTML =
      '<h3 style="margin-bottom:10px">Ajouter un joueur</h3>' +
      '<div class="field-row">' +
        '<select id="ta-team" style="flex:1 1 180px">' + cur().teams.map(t => '<option value="'+t.id+'">'+esc(t.name)+'</option>').join("") + '</select>' +
        '<input type="text" id="ta-first" placeholder="Prénom" style="flex:1 1 130px"/>' +
        '<input type="text" id="ta-last" placeholder="Nom" style="flex:1 1 130px"/>' +
        '<input type="number" id="ta-number" placeholder="N° maillot" style="flex:0 0 90px"/>' +
        '<select id="ta-position" style="flex:0 0 150px">' + POSITIONS.map(p => '<option value="'+p+'">'+esc(posLabel(p))+'</option>').join("") + '</select>' +
        '<input type="number" id="ta-assists" placeholder="Passes" style="flex:0 0 90px"/>' +
        '<input type="file" id="ta-photo" accept="image/*" style="flex:0 0 170px;font-size:12px"/>' +
        '<button class="btn btn-primary" id="ta-add-btn">'+icon("plus",15)+' Ajouter le joueur</button>' +
      '</div>';
    container.appendChild(addPanel);
    document.getElementById("ta-add-btn").onclick = async () => {
      const teamId = document.getElementById("ta-team").value;
      const team = findTeam(teamId);
      if (!team) return;
      const firstName = document.getElementById("ta-first").value.trim();
      const lastName = document.getElementById("ta-last").value.trim();
      const number = Number(document.getElementById("ta-number").value) || 0;
      const position = document.getElementById("ta-position").value;
      const assists = Number(document.getElementById("ta-assists").value) || 0;
      if (!firstName) return;
      const photoFile = document.getElementById("ta-photo").files[0];
      const photoUrl = photoFile ? await uploadImageOrNull(photoFile, "assisters") : null;
      const player = { id: team.id+"-as"+Date.now(), firstName, lastName, number, position, goals: 0, assists, sortOrder: team.players.length, isAssister: true, photoUrl };
      const ok = await run(db.insertPlayers([player], team.id), "Joueur non ajouté");
      if (!ok) return;
      team.players.push(player);
      renderAll();
    };
  }

  assisters.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "scorer-row" + (i === 0 ? " top" : "");
    if (editable && !p.auto && editingAssisterId === p.id) {
      row.innerHTML =
        '<div class="scorer-rank">'+(i+1)+'</div>' +
        scorerAvatarHtml(p) +
        '<div class="scorer-info" style="display:flex;flex-direction:column;gap:6px">' +
          '<div style="display:flex;gap:6px"><input type="text" id="as-fn" value="'+esc(p.firstName)+'" style="flex:1;font-size:13px;padding:6px 8px"/><input type="text" id="as-ln" value="'+esc(p.lastName)+'" style="flex:1;font-size:13px;padding:6px 8px"/></div>' +
          '<select id="as-team" style="font-size:12.5px;padding:6px 8px">' + cur().teams.map(t => '<option value="'+t.id+'"'+(String(t.id)===String(p.teamId)?" selected":"")+'>'+esc(t.name)+'</option>').join("") + '</select>' +
          '<select id="as-position" style="font-size:12.5px;padding:6px 8px">' + POSITIONS.map(pos => '<option value="'+pos+'"'+(pos===p.position?" selected":"")+'>'+esc(posLabel(pos))+'</option>').join("") + '</select>' +
          '<input type="file" id="as-photo" accept="image/*" style="font-size:11.5px"/>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px">' +
          '<input type="number" id="as-assists" value="'+p.manual+'" title="Passes saisies à la main" style="width:52px;padding:6px 8px;font-size:13px;text-align:center"/>' +
          (p.fromSheets ? '<span class="sheet-hint">+'+p.fromSheets+' feuilles</span>' : '') +
          '<button class="btn btn-primary btn-sm" id="as-save">'+icon("check",14)+'</button>' +
        '</div>';
      container.appendChild(row);
      row.querySelector("#as-save").onclick = async () => {
        const newTeamId = row.querySelector("#as-team").value;
        const oldTeam = findTeam(p.teamId);
        const player = oldTeam.players.find(pl => pl.id === p.id);
        const photoFile = row.querySelector("#as-photo").files[0];
        const photoUrl = photoFile ? await uploadImageOrNull(photoFile, "assisters") : p.photoUrl;
        const patch = {
          first_name: row.querySelector("#as-fn").value,
          last_name: row.querySelector("#as-ln").value,
          assists: Number(row.querySelector("#as-assists").value) || 0,
          position: row.querySelector("#as-position").value,
          team_id: newTeamId,
          photo_url: photoUrl,
        };
        const ok = await run(db.updatePlayer(p.id, patch), "Passeur non enregistré");
        if (!ok) return;
        player.firstName = patch.first_name;
        player.lastName = patch.last_name;
        player.assists = patch.assists;
        player.position = patch.position;
        player.photoUrl = photoUrl;
        if (String(newTeamId) !== String(p.teamId)) {
          oldTeam.players = oldTeam.players.filter(pl => pl.id !== p.id);
          player.teamId = newTeamId;
          findTeam(newTeamId).players.push(player);
        }
        editingAssisterId = null;
        renderAll();
      };
    } else {
      row.innerHTML =
        '<div class="scorer-rank">'+(i+1)+'</div>' +
        scorerAvatarHtml(p) +
        '<div class="scorer-info"><div style="font-weight:700;font-size:15px">'+esc(p.firstName)+' '+esc(p.lastName)+'</div><div style="color:var(--textDim);font-size:12.5px">'+esc(p.teamName)+(editable && p.fromSheets ? ' · <span class="sheet-hint">'+(p.manual ? p.manual+' à la main + ' : '')+p.fromSheets+' via les feuilles de match</span>' : '')+'</div></div>' +
        '<div class="scorer-goals"><div class="n" style="display:flex;align-items:center;gap:8px;justify-content:flex-end">'+soccerBallIcon(28)+p.assists+'</div><div class="label">'+t("assists_uc")+'</div></div>' +
        (editable && !p.auto ? (
          '<span class="icon-btn" id="edit-as-'+p.id+'" style="cursor:pointer;margin-left:8px">'+icon("edit",14)+'</span>' +
          (canManageTeams() ? '<span class="icon-btn danger" id="del-as-'+p.id+'" style="cursor:pointer;margin-left:6px">'+icon("trash",14)+'</span>' : '')
        ) : "");
      container.appendChild(row);
      if (editable && !p.auto) {
        row.querySelector("#edit-as-"+p.id).onclick = () => { editingAssisterId = p.id; renderTopAssists(teams, container, editable); };
        const delas = row.querySelector("#del-as-"+p.id);
        if (delas) delas.onclick = async () => {
          const team = findTeam(p.teamId);
          const ok = await run(db.deletePlayer(p.id), "Joueur non supprimé");
          if (!ok) return;
          if (team) team.players = team.players.filter(pl => pl.id !== p.id);
          renderAll();
        };
      }
    }
  });
}

/* ---------------- RENDU : TABLEAU (onglet admin) ---------------- */
function scoreInputHtml(id, value, disabled) {
  return '<input type="number" min="0" class="score-input" data-id="'+id+'" value="'+(value===null||value===undefined?"":value)+'" placeholder="\u2013" '+(disabled?"disabled":"")+'/>';
}
function teamOptionsHtml(selectedId) {
  return '<option value="">Choisir une équipe</option>' + cur().teams.map(t => '<option value="'+t.id+'"'+(t.id===selectedId?" selected":"")+'>'+esc(t.name)+'</option>').join("");
}
function renderTieCard(tie, roundLabel) {
  const teamA = findTeam(tie.teamAId), teamB = findTeam(tie.teamBId);
  const needsPen = tieNeedsPenalties(tie);
  const winnerId = tieWinnerId(tie);
  const agg = tieAggregate(tie);
  const isAdmin = state.isAdmin;

  const div = document.createElement("div");
  div.className = "tie-card";
  div.setAttribute("data-tie", tie.id);
  const legsBlockHtml = tie.isSingleMatch
    ? ('<div style="margin-bottom:'+(needsPen?"10px":"4px")+'"><div class="leg-label first">MATCH</div>' +
      '<div class="leg-row">' +
        '<div class="leg-team">'+crestHtml(teamA||"?",26)+'<span>'+esc(teamA?teamA.name:"À désigner")+'</span></div>' +
        scoreInputHtml("leg1-scoreA", tie.leg1.scoreA, !isAdmin) +
        '<span class="v-label">V</span>' +
        scoreInputHtml("leg1-scoreB", tie.leg1.scoreB, !isAdmin) +
        '<div class="leg-team right"><span>'+esc(teamB?teamB.name:"À désigner")+'</span>'+crestHtml(teamB||"?",26)+'</div>' +
      '</div></div>')
    : ('<div style="margin-bottom:10px"><div class="leg-label first">ALLER</div>' +
      '<div class="leg-row">' +
        '<div class="leg-team">'+crestHtml(teamA||"?",26)+'<span>'+esc(teamA?teamA.name:"À désigner")+'</span></div>' +
        scoreInputHtml("leg1-scoreA", tie.leg1.scoreA, !isAdmin) +
        '<span class="v-label">V</span>' +
        scoreInputHtml("leg1-scoreB", tie.leg1.scoreB, !isAdmin) +
        '<div class="leg-team right"><span>'+esc(teamB?teamB.name:"À désigner")+'</span>'+crestHtml(teamB||"?",26)+'</div>' +
      '</div></div>' +
      '<div style="margin-bottom:'+(needsPen?"10px":"4px")+'"><div class="leg-label second">RETOUR</div>' +
      '<div class="leg-row">' +
        '<div class="leg-team">'+crestHtml(teamA||"?",26)+'<span>'+esc(teamA?teamA.name:"À désigner")+'</span></div>' +
        scoreInputHtml("leg2-scoreA", tie.leg2.scoreA, !isAdmin) +
        '<span class="v-label">V</span>' +
        scoreInputHtml("leg2-scoreB", tie.leg2.scoreB, !isAdmin) +
        '<div class="leg-team right"><span>'+esc(teamB?teamB.name:"À désigner")+'</span>'+crestHtml(teamB||"?",26)+'</div>' +
      '</div></div>');
  div.innerHTML =
    '<div class="tie-round-label">'+esc(roundLabel)+'</div>' +
    (canManageTeams() ? (
      '<select class="tie-select" data-role="teamA">'+teamOptionsHtml(tie.teamAId)+'</select>' +
      '<select class="tie-select" data-role="teamB">'+teamOptionsHtml(tie.teamBId)+'</select>'
    ) : "") +
    (isAdmin && !tie.validated ? (
      '<div class="tie-pending">'+icon("check",13)+' Score à valider' +
      (canManageTeams() ? ' <button class="btn btn-primary btn-sm" data-role="validate">Valider</button>' : ' par le Directeur') + '</div>'
    ) : "") +
    legsBlockHtml +
    (needsPen ? (
      '<div class="pen-block"><div class="pen-label">TIRS AU BUT</div>' +
      '<div class="pen-row">' + scoreInputHtml("pen-scoreA", tie.penalties.scoreA, !isAdmin) + '<span class="v-label">TAB</span>' + scoreInputHtml("pen-scoreB", tie.penalties.scoreB, !isAdmin) + '</div></div>'
    ) : "") +
    (agg ? (
      '<div class="tie-agg">'+(tie.isSingleMatch ? "Score" : "Cumul")+': <b>'+agg.aggA+' \u2013 '+agg.aggB+'</b>' +
      (winnerId && findTeam(winnerId) ? '<div class="tie-winner">'+esc(findTeam(winnerId).name)+(roundLabel === "Finale" ? ' gagne la finale' : ' qualifié')+'</div>' : '') +
      '</div>'
    ) : "");

  if (isAdmin) {
    const setAndSave = (fn) => {
      fn();
      if (!canManageTeams()) tie.validated = false;  /* score du Chef : à valider */
      advanceWinners(); queueBracketSave(state.competition); rerenderBracket();
    };
    const selA = div.querySelector('[data-role="teamA"]');
    const selB = div.querySelector('[data-role="teamB"]');
    if (selA) selA.onchange = (e) => setAndSave(() => { tie.teamAId = e.target.value || null; });
    if (selB) selB.onchange = (e) => setAndSave(() => { tie.teamBId = e.target.value || null; });
    const valBtn = div.querySelector('[data-role="validate"]');
    if (valBtn) valBtn.onclick = async () => {
      const ok = await run(db.validateTie(tie.id), "Score non validé");
      if (!ok) return;
      tie.validated = true;
      toast("Score validé", "success");
      rerenderBracket();
    };
    div.querySelector('[data-id="leg1-scoreA"]').oninput = (e) => setAndSave(() => { tie.leg1.scoreA = num(e.target.value); });
    div.querySelector('[data-id="leg1-scoreB"]').oninput = (e) => setAndSave(() => { tie.leg1.scoreB = num(e.target.value); });
    const leg2A = div.querySelector('[data-id="leg2-scoreA"]');
    const leg2B = div.querySelector('[data-id="leg2-scoreB"]');
    if (leg2A) leg2A.oninput = (e) => setAndSave(() => { tie.leg2.scoreA = num(e.target.value); });
    if (leg2B) leg2B.oninput = (e) => setAndSave(() => { tie.leg2.scoreB = num(e.target.value); });
    const penA = div.querySelector('[data-id="pen-scoreA"]');
    const penB = div.querySelector('[data-id="pen-scoreB"]');
    if (penA) penA.oninput = (e) => setAndSave(() => { tie.penalties.scoreA = num(e.target.value); });
    if (penB) penB.oninput = (e) => setAndSave(() => { tie.penalties.scoreB = num(e.target.value); });
  }
  return div;
}
function rerenderBracket() {
  if (state.tab !== "bracket") return;
  const f = captureFocus();
  renderBracketTab(document.getElementById("tab-content"));
  restoreFocus(f);
}
function renderBracketTab(main) {
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("swords",16)+'</span>Tableau et scores \u00b7 '+esc(compLabel())+'</div>' +
    '<p style="color:var(--textDim);font-size:13.5px;margin-top:-8px;margin-bottom:20px">'+(canManageTeams()
      ? 'Choisissez les équipes de chaque confrontation, puis saisissez les scores aller et retour. En cas d\u2019égalité au cumul, la séance de tirs au but s\u2019affiche automatiquement. Les scores saisis par le Chef restent marqués « Score à valider » jusqu\u2019à votre validation.'
      : 'Saisissez les scores des matchs. Ils restent marqués « Score à valider » jusqu’à la validation du Directeur des opérations sportives.')+'</p>' +
    '<div class="bracket-scroll" id="bracket-scroll"></div>';
  const scroll = document.getElementById("bracket-scroll");
  const rounds = [["round16","Huitièmes de finale"],["qf","Quarts de finale"],["sf","Demi-finales"],["final","Finale"]];
  rounds.forEach(([key,label]) => {
    const col = document.createElement("div");
    col.className = "round-col";
    col.innerHTML = "<h3>"+label+"</h3>";
    cur().bracket[key].forEach(tie => col.appendChild(renderTieCard(tie, label)));
    scroll.appendChild(col);
  });
}

/* ---------------- RENDU : TABLEAU VISUEL (page d'accueil) ---------------- */
function vbScoreInput(idAttr, value, disabled, small) {
  return '<input type="number" min="0" class="score-input" data-vb="'+idAttr+'" value="'+(value===null||value===undefined?"":value)+'" placeholder="-" '+(disabled?"disabled":"")+' style="'+(small?"width:25px;height:23px;font-size:11px":"")+'"/>';
}
function vbTeamHtml(team, align) {
  const tm = team || { name: t("tbd"), logo: null };
  const crest = '<div class="crest-sm crest" style="width:19px;height:19px;font-size:7px'+(tm.logo?';background:var(--surfaceAlt);padding:2px':'')+'">'+(tm.logo ? '<img src="'+tm.logo+'" style="width:100%;height:100%;object-fit:contain;border-radius:4px"/>' : esc(initials(tm.name)))+'</div>';
  return '<div class="vb-team'+(align==="right"?" right":"")+'">'+crest+'<span>'+esc(tm.name)+'</span></div>';
}
function vbCardHtml(tie, isFinal, x, y) {
  const teamA = findTeam(tie.teamAId), teamB = findTeam(tie.teamBId);
  const needsPen = tieNeedsPenalties(tie);
  const winnerId = tieWinnerId(tie);
  const legsHtml = tie.isSingleMatch
    ? '<div class="vb-leg-line"><span class="leg-tag">'+t("vb_match")+'</span>' + vbScoreInput(tie.id+"|leg1|scoreA", tie.leg1.scoreA, !state.isAdmin) + '<span class="colon">:</span>' + vbScoreInput(tie.id+"|leg1|scoreB", tie.leg1.scoreB, !state.isAdmin) + '</div>'
    : '<div class="vb-leg-line"><span class="leg-tag">'+t("vb_leg1")+'</span>' + vbScoreInput(tie.id+"|leg1|scoreA", tie.leg1.scoreA, !state.isAdmin) + '<span class="colon">:</span>' + vbScoreInput(tie.id+"|leg1|scoreB", tie.leg1.scoreB, !state.isAdmin) + '</div>' +
      '<div class="vb-leg-line"><span class="leg-tag">'+t("vb_leg2")+'</span>' + vbScoreInput(tie.id+"|leg2|scoreA", tie.leg2.scoreA, !state.isAdmin) + '<span class="colon">:</span>' + vbScoreInput(tie.id+"|leg2|scoreB", tie.leg2.scoreB, !state.isAdmin) + '</div>';
  return (
    '<div class="vb-card'+(isFinal?" final":"")+'" data-tie="'+tie.id+'" style="left:'+x+'px;top:'+y+'px">' +
    '<div class="vb-teams-row">' + vbTeamHtml(teamA, "left") + '<span class="vb-vs">VS</span>' + vbTeamHtml(teamB, "right") + '</div>' +
    legsHtml +
    (needsPen ? '<div class="vb-pens-line">'+t("vb_pens")+' ' + vbScoreInput(tie.id+"|pen|scoreA", tie.penalties.scoreA, !state.isAdmin, true) + '<span class="colon">:</span>' + vbScoreInput(tie.id+"|pen|scoreB", tie.penalties.scoreB, !state.isAdmin, true) + '</div>' : '') +
    (winnerId && findTeam(winnerId) ? '<div class="vb-qualified-tag">'+esc(findTeam(winnerId).name)+(isFinal ? ' '+t("wins") : ' '+t("qualifies"))+'</div>' : '') +
    '</div>'
  );
}
function bindVbInputs(container) {
  if (!state.isAdmin) return;
  container.querySelectorAll('input[data-vb]').forEach(inp => {
    inp.oninput = (e) => {
      const [tieId, legKey, side] = e.target.getAttribute("data-vb").split("|");
      const tie = findTieAnywhere(tieId);
      if (!tie) return;
      const val = num(e.target.value);
      if (legKey === "pen") tie.penalties[side] = val;
      else tie[legKey][side] = val;
      if (!canManageTeams()) tie.validated = false;  /* score du Chef : à valider */
      advanceWinners();
      queueBracketSave(state.competition);
      const f = captureFocus();
      renderVisualBracket(document.getElementById("visual-bracket-container"));
      restoreFocus(f);
    };
  });
}
function trophySlotHtml(x, y) {
  const trophy = cur().trophyLogo;
  const inner = trophy ? '<img src="'+trophy+'"/>' : icon("trophy", 26, "var(--textDim)");
  return '<div class="vb-trophy-slot'+(canManageTeams()?" editable":"")+'" id="trophy-upload-slot" style="left:'+x+'px;top:'+y+'px" title="'+(canManageTeams()?"Changer l'image du trophée "+compLabel():"")+'">'+inner+
    (canManageTeams() ? '<input type="file" id="trophy-upload-input" accept="image/*" style="display:none"/>' : '') +
    '</div>';
}

const VB_CARD_W = 208, VB_CARD_H = 110;
function vbBuildLayout() {
  const colX = { r16L: 20, qfL: 300, sfL: 580, final: 860, sfR: 1140, qfR: 1420, r16R: 1700 };
  const r16Ys = [40, 220, 480, 660];
  const qfYs = [130, 570];
  const sfY = 350;
  const finalY = 350;
  return { colX, r16Ys, qfYs, sfY, finalY };
}
function vbElbow(x1, y1, x2, y2, color) {
  const midX = (x1 + x2) / 2;
  return '<path d="M '+x1+' '+y1+' H '+midX+' V '+y2+' H '+x2+'" fill="none" stroke="'+color+'" stroke-width="2"/>';
}
function renderVisualBracket(container) {
  const b = cur().bracket;
  const r16 = b.round16, qf = b.qf, sf = b.sf, final = b.final[0];
  if (!final || r16.length < 8) {
    container.innerHTML =
      '<div class="vb-title-row">'+icon("trophy",22,"var(--primary)")+'<h2 class="vb-title">'+t("bracket")+'</h2></div>' +
      '<p class="empty-note">Le tableau n\u2019est pas encore initialisé dans la base de données. Exécutez le script supabase/schema.sql, puis rechargez la page.</p>';
    return;
  }
  const L = vbBuildLayout();
  const lineColor = "var(--border)";
  const cardCenterY = VB_CARD_H / 2;

  let cardsHtml = "";
  let linesHtml = "";
  let labelsHtml = "";

  const r16LeftX = L.colX.r16L, r16RightX = L.colX.r16R;
  r16.slice(0,4).forEach((tie,i) => { cardsHtml += vbCardHtml(tie, false, r16LeftX, L.r16Ys[i]); });
  r16.slice(4,8).forEach((tie,i) => { cardsHtml += vbCardHtml(tie, false, r16RightX, L.r16Ys[i]); });
  labelsHtml += '<div class="vb-round-label" style="left:'+r16LeftX+'px;top:10px;width:'+VB_CARD_W+'px">'+t("vb_r16")+'</div>';
  labelsHtml += '<div class="vb-round-label" style="left:'+r16RightX+'px;top:10px;width:'+VB_CARD_W+'px">'+t("vb_r16")+'</div>';

  const qfLeftX = L.colX.qfL, qfRightX = L.colX.qfR;
  qf.slice(0,2).forEach((tie,i) => { cardsHtml += vbCardHtml(tie, false, qfLeftX, L.qfYs[i]); });
  qf.slice(2,4).forEach((tie,i) => { cardsHtml += vbCardHtml(tie, false, qfRightX, L.qfYs[i]); });
  labelsHtml += '<div class="vb-round-label" style="left:'+qfLeftX+'px;top:100px;width:'+VB_CARD_W+'px">'+t("vb_qf")+'</div>';
  labelsHtml += '<div class="vb-round-label" style="left:'+qfRightX+'px;top:100px;width:'+VB_CARD_W+'px">'+t("vb_qf")+'</div>';

  const sfLeftX = L.colX.sfL, sfRightX = L.colX.sfR;
  cardsHtml += vbCardHtml(sf[0], false, sfLeftX, L.sfY);
  cardsHtml += vbCardHtml(sf[1], false, sfRightX, L.sfY);
  labelsHtml += '<div class="vb-round-label" style="left:'+sfLeftX+'px;top:'+(L.sfY-24)+'px;width:'+VB_CARD_W+'px">'+t("vb_sf")+'</div>';
  labelsHtml += '<div class="vb-round-label" style="left:'+sfRightX+'px;top:'+(L.sfY-24)+'px;width:'+VB_CARD_W+'px">'+t("vb_sf")+'</div>';

  const finalX = L.colX.final;
  cardsHtml += vbCardHtml(final, true, finalX, L.finalY);
  const trophyX = finalX + VB_CARD_W/2 - 36;
  cardsHtml += trophySlotHtml(trophyX, L.finalY - 100);
  labelsHtml += '<div class="vb-final-label" style="left:'+finalX+'px;top:'+(L.finalY-22)+'px;width:'+VB_CARD_W+'px">'+t("vb_final")+'</div>';

  for (let pair = 0; pair < 2; pair++) {
    const y1 = L.r16Ys[pair*2] + cardCenterY, y2 = L.r16Ys[pair*2+1] + cardCenterY;
    const qfY = L.qfYs[pair] + cardCenterY;
    const x1 = r16LeftX + VB_CARD_W, x2 = qfLeftX;
    linesHtml += vbElbow(x1, y1, x2, qfY, lineColor);
    linesHtml += vbElbow(x1, y2, x2, qfY, lineColor);
  }
  for (let pair = 0; pair < 2; pair++) {
    const y1 = L.r16Ys[pair*2] + cardCenterY, y2 = L.r16Ys[pair*2+1] + cardCenterY;
    const qfY = L.qfYs[pair] + cardCenterY;
    const x1 = r16RightX, x2 = qfRightX + VB_CARD_W;
    linesHtml += vbElbow(x1, y1, x2, qfY, lineColor);
    linesHtml += vbElbow(x1, y2, x2, qfY, lineColor);
  }
  {
    const y1 = L.qfYs[0] + cardCenterY, y2 = L.qfYs[1] + cardCenterY;
    const sfYc = L.sfY + cardCenterY;
    const x1 = qfLeftX + VB_CARD_W, x2 = sfLeftX;
    linesHtml += vbElbow(x1, y1, x2, sfYc, lineColor);
    linesHtml += vbElbow(x1, y2, x2, sfYc, lineColor);
  }
  {
    const y1 = L.qfYs[0] + cardCenterY, y2 = L.qfYs[1] + cardCenterY;
    const sfYc = L.sfY + cardCenterY;
    const x1 = qfRightX, x2 = sfRightX + VB_CARD_W;
    linesHtml += vbElbow(x1, y1, x2, sfYc, lineColor);
    linesHtml += vbElbow(x1, y2, x2, sfYc, lineColor);
  }
  {
    const sfYc = L.sfY + cardCenterY;
    const finYc = L.finalY + cardCenterY;
    linesHtml += vbElbow(sfLeftX + VB_CARD_W, sfYc, finalX, finYc, "var(--primary)");
    linesHtml += vbElbow(sfRightX, sfYc, finalX + VB_CARD_W, finYc, "var(--primary)");
  }

  const canvasWidth = L.colX.r16R + VB_CARD_W + 20;
  const canvasHeight = 820;

  container.innerHTML =
    '<div class="vb-title-row">'+icon("trophy",22,"var(--primary)")+'<h2 class="vb-title">'+t("bracket")+'</h2></div>' +
    '<p class="vb-subtitle">'+t("bracket_sub")+'</p>' +
    '<p class="vb-scroll-hint">'+icon("chevLeft",13)+' '+t("bracket_scroll")+' '+icon("chevRight",13)+'</p>' +
    '<div class="vb-outer"><div class="vb-canvas" style="width:'+canvasWidth+'px;height:'+canvasHeight+'px">' +
      '<svg class="vb-lines" width="'+canvasWidth+'" height="'+canvasHeight+'">' + linesHtml + '</svg>' +
      labelsHtml + cardsHtml +
    '</div></div>';

  bindVbInputs(container);
  if (canManageTeams()) {
    const slot = document.getElementById("trophy-upload-slot");
    const input = document.getElementById("trophy-upload-input");
    if (slot && input) {
      slot.onclick = () => input.click();
      input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const url = await uploadImageOrNull(file, "trophies");
        if (!url) return;
        const ok = state.compsReady
          ? await run(db.updateCategory2(state.competition, { trophy_url: url }), "Trophée non enregistré")
          : await run(db.setSetting("trophy_" + state.competition, url), "Trophée non enregistré");
        if (!ok) return;
        cur().trophyLogo = url;
        renderVisualBracket(container);
      };
    }
  }
}

/* ---------------- RENDU : GESTION DES ÉQUIPES (admin) ---------------- */
function renderManageTeamsTab(main) {
  if (!state.managePlayersTeamId && cur().teams.length) state.managePlayersTeamId = cur().teams[0].id;
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("users",16)+'</span>Équipes et joueurs \u00b7 '+esc(compLabel())+'</div>' +
    (cur().teams.length === 0 && canManageTeams() ? (
      '<div class="setup-panel">' +
      '<h3>Aucune équipe pour le moment</h3>' +
      '<p class="desc">Ajoutez vos équipes une par une ci-dessous, ou partez des 16 équipes de démonstration du prototype (vous pourrez les renommer ou les supprimer ensuite).</p>' +
      '<button class="btn btn-primary" id="seed-demo-btn">'+icon("plus",15)+' Générer 16 équipes de démonstration</button>' +
      '</div>'
    ) : "") +
    (canManageTeams() ? '<div class="panel">' +
    '<h3>Ajouter ou retirer des équipes</h3>' +
    '<p class="desc">Actuellement '+cur().teams.length+' équipe(s) enregistrée(s). Une nouvelle équipe est créée avec 16 places de joueurs à compléter. L\u2019abréviation (5 caractères minimum) s\u2019affiche sous le nom de l\u2019équipe.</p>' +
    '<div class="field-row"><input type="text" id="new-team-name" placeholder="Nom de l\u2019équipe"/><input type="text" id="new-team-inst" placeholder="Établissement (facultatif)"/><input type="text" id="new-team-abbr" placeholder="Abréviation (5 caractères min.)" maxlength="12"/><button class="btn btn-primary" id="add-team-btn">'+icon("plus",15)+' Ajouter l\u2019équipe</button></div>' +
    '<div class="manage-list" id="manage-list"></div>' +
    '</div>' : '') +
    '<div class="panel">' +
    '<h3>Gérer les joueurs</h3>' +
    '<p class="desc">Choisissez une équipe, puis ajoutez ses joueurs : nom, numéro de maillot et poste.</p>' +
    '<div class="field-row"><select id="mp-team-select" style="flex:1 1 220px"></select></div>' +
    '<div class="field-row">' +
      '<input type="text" id="mp-first" placeholder="Prénom"/>' +
      '<input type="text" id="mp-last" placeholder="Nom"/>' +
      '<input type="number" id="mp-number" placeholder="N° maillot" style="flex:0 0 90px"/>' +
      '<select id="mp-position" style="flex:0 0 150px">' + POSITIONS.map(p => '<option value="'+p+'">'+esc(posLabel(p))+'</option>').join("") + '</select>' +
      '<button class="btn btn-primary" id="mp-add-btn">'+icon("plus",15)+' Ajouter le joueur</button>' +
    '</div>' +
    '<div class="manage-list" id="mp-player-list" style="max-height:320px"></div>' +
    '</div>' +
    '<div id="dispo-root"></div>';

  const seedBtn = document.getElementById("seed-demo-btn");
  if (seedBtn) seedBtn.onclick = () => seedDemoTeams();

  const list = document.getElementById("manage-list");
  if (list) cur().teams.forEach(t => {
    const row = document.createElement("div");
    row.className = "manage-row";
    const groupSel = catFormat() === "groupes"
      ? '<select class="mt-group" title="Groupe"><option value="">Groupe ?</option>'+"ABCDEFGH".split("").map(g => '<option value="'+g+'"'+(t.group === g ? ' selected' : '')+'>Groupe '+g+'</option>').join("")+'</select>'
      : '';
    row.innerHTML = '<div class="left">'+crestHtml(t,28)+'<span>'+esc(t.name)+(t.abbreviation ? ' <span style="color:var(--textDim);font-weight:600">('+esc(t.abbreviation)+')</span>' : '')+'</span></div>' +
      '<div class="mt-actions">'+groupSel+'<button class="icon-btn danger mt-del" data-id="'+t.id+'">'+icon("trash",15)+'</button></div>';
    const gs = row.querySelector(".mt-group");
    if (gs) gs.onchange = async () => {
      const ok = await run(db.updateTeam(t.id, { group_label: gs.value }), "Groupe non enregistré");
      if (ok) { t.group = gs.value; toast(t.name + (gs.value ? " : groupe " + gs.value : " : sans groupe"), "success"); }
    };
    row.querySelector(".mt-del").onclick = async () => {
      if (!confirm("Supprimer " + t.name + " et tous ses joueurs ?")) return;
      const ok = await run(db.deleteTeam(t.id), "Équipe non supprimée");
      if (!ok) return;
      cur().teams = cur().teams.filter(x=>x.id!==t.id);
      clearTeamFromBracket(t.id);
      if (state.managePlayersTeamId === t.id) state.managePlayersTeamId = null;
      renderAll();
    };
    list.appendChild(row);
  });

  const addTeamBtn = document.getElementById("add-team-btn");
  if (addTeamBtn) addTeamBtn.onclick = async () => {
    const name = document.getElementById("new-team-name").value.trim();
    const inst = document.getElementById("new-team-inst").value.trim();
    const abbr = document.getElementById("new-team-abbr").value.trim().toUpperCase();
    if (!name) return;
    const id = prefixOf(state.competition) + "-t" + Date.now();
    const team = {
      id, name, institution: inst || name,
      abbreviation: abbr || name.slice(0,5).toUpperCase(),
      logo: null, sortOrder: cur().teams.length,
      players: makePlayers(id, Date.now()%1000),
    };
    const ok = await run(db.insertTeam(team, state.competition), "Équipe non ajoutée");
    if (!ok) return;
    await run(db.insertPlayers(team.players, team.id), "Effectif non enregistré");
    cur().teams.push(team);
    renderAll();
  };

  const teamSelect = document.getElementById("mp-team-select");
  teamSelect.innerHTML = cur().teams.map(t => '<option value="'+t.id+'"'+(t.id===state.managePlayersTeamId?" selected":"")+'>'+esc(t.name)+'</option>').join("");
  teamSelect.onchange = (e) => { state.managePlayersTeamId = e.target.value; renderManageTeamsTab(main); };

  const selectedTeam = findTeam(state.managePlayersTeamId);
  const playerList = document.getElementById("mp-player-list");
  if (selectedTeam) {
    if (selectedTeam.players.length === 0) playerList.innerHTML = '<p style="color:var(--textDim);font-size:13px">Aucun joueur pour '+esc(selectedTeam.name)+'.</p>';
    selectedTeam.players.forEach(p => {
      const row = document.createElement("div");
      row.className = "manage-row";
      row.innerHTML = '<div class="left"><div class="player-num" style="width:28px;height:28px;font-size:11px">'+p.number+'</div><span>'+esc(p.firstName)+' '+esc(p.lastName)+' <span style="color:var(--textDim);font-weight:600">('+esc(posLabel(p.position))+')</span></span></div>'+(canManageTeams() ? '<button class="icon-btn danger" data-id="'+p.id+'">'+icon("trash",15)+'</button>' : '');
      const delP = row.querySelector("button");
      if (delP) delP.onclick = async () => {
        const ok = await run(db.deletePlayer(p.id), "Joueur non supprimé");
        if (!ok) return;
        selectedTeam.players = selectedTeam.players.filter(x => x.id !== p.id);
        renderManageTeamsTab(main);
      };
      playerList.appendChild(row);
    });
  }
  document.getElementById("mp-add-btn").onclick = async () => {
    if (!selectedTeam) return;
    const firstName = document.getElementById("mp-first").value.trim();
    const lastName = document.getElementById("mp-last").value.trim();
    const number = Number(document.getElementById("mp-number").value) || 0;
    const position = document.getElementById("mp-position").value;
    if (!firstName) return;
    const player = { id: selectedTeam.id+"-p"+Date.now(), firstName, lastName, number, position, goals: 0, sortOrder: selectedTeam.players.length };
    const ok = await run(db.insertPlayers([player], selectedTeam.id), "Joueur non ajouté");
    if (!ok) return;
    selectedTeam.players.push(player);
    renderManageTeamsTab(main);
  };
  renderAvailabilityPanel(main, selectedTeam);
}

/* Disponibilité des joueurs de l'équipe choisie : indisponibilités (motif privé),
   suspensions en cours et décisions du Directeur. */
function renderAvailabilityPanel(main, team) {
  const root = document.getElementById("dispo-root");
  if (!root || !team || !canEditSheets()) return;
  if (!state.disciplineReady) {
    root.innerHTML = '<div class="panel"><h3>Disponibilité des joueurs</h3><p class="empty-note" style="margin:0">Lancez d’abord le script <b>supabase/16_discipline.sql</b> dans Supabase.</p></div>';
    return;
  }
  const squad = team.players.filter(p => !p.isScorer && !p.isAssister);
  const ids = new Set(squad.map(p => p.id));
  const today = todayStr();
  const list = state.unavail.filter(u => ids.has(u.playerId)).sort((a, b) => (b.start || "").localeCompare(a.start || ""));
  const disc = computeDiscipline();
  const susp = squad.map(p => ({ p, r: disc.players.get(p.id) })).filter(x => x.r && (x.r.remaining > 0 || x.r.yellows || x.r.reds));
  const adj = state.adjust.filter(a => ids.has(a.playerId));
  const director = can("dir_sport");
  const pname = id => { const p = squad.find(x => x.id === id); return p ? playerLabel(p) : "?"; };
  const opts = squad.map(p => '<option value="'+esc(p.id)+'">'+(p.number ? p.number + ' · ' : '')+esc(playerLabel(p))+'</option>').join("");
  const cat = curCat();
  root.innerHTML =
    '<div class="panel"><h3>Disponibilité des joueurs · '+esc(team.name)+'</h3>' +
      '<p class="desc">Le public voit seulement « indisponible » et la date de retour. Le motif et la note restent visibles par les cadres.</p>' +
      '<div class="field-row"><select class="dp-player" style="flex:1 1 200px">'+opts+'</select>' +
        '<select class="dp-reason" style="flex:0 0 170px">'+Object.keys(UNAVAIL_REASONS).map(k => '<option value="'+k+'">'+UNAVAIL_REASONS[k]+'</option>').join("")+'</select>' +
        '<input type="date" class="dp-start" value="'+today+'" title="Depuis le" style="flex:0 0 165px"/>' +
        '<input type="date" class="dp-end" title="Retour prévu (facultatif)" style="flex:0 0 165px"/></div>' +
      '<div class="field-row"><input type="text" class="dp-note" placeholder="Note privée (facultatif)"/>' +
        '<button class="btn btn-primary dp-add">'+icon("plus",15)+' Déclarer indisponible</button></div>' +
      (list.length ? '<table class="staff-table"><thead><tr><th>Joueur</th><th>Motif</th><th>Depuis</th><th>Retour prévu</th><th>Note</th><th></th></tr></thead><tbody>' +
        list.map(u => {
          const active = u.start <= today && (!u.end || u.end >= today);
          return '<tr data-u="'+esc(u.id)+'"><td><b>'+esc(pname(u.playerId))+'</b>'+(active ? ' <span class="st-badge warn">indisponible</span>' : ' <span class="st-badge on">disponible</span>')+'</td>' +
            '<td>'+esc(UNAVAIL_REASONS[u.reason] || u.reason)+'</td><td>'+fmtShortDate(u.start)+'</td><td>'+(u.end ? fmtShortDate(u.end) : '—')+'</td><td>'+esc(u.note)+'</td>' +
            '<td class="eq-actions">'+(active ? '<button class="btn btn-subtle btn-sm dp-back">De retour</button>' : '')+'<button class="icon-btn danger dp-del" title="Supprimer">'+icon("trash",14)+'</button></td></tr>';
        }).join("") + '</tbody></table>' : '<p class="empty-note" style="margin:0">Aucune indisponibilité déclarée.</p>') +
    '</div>' +
    '<div class="panel"><h3>Cartons et suspensions · '+esc(team.name)+'</h3>' +
      '<p class="desc">Calculés à partir des feuilles de match validées. Règle de '+esc(compLabel())+' : '+cat.yellowLimit+' jaunes = '+cat.yellowBan+' match(s), rouge (ou 2 jaunes dans un match) = '+cat.redBan+' match(s).</p>' +
      (susp.length ? '<table class="staff-table"><thead><tr><th>Joueur</th><th>Jaunes</th><th>Rouges</th><th>Suspension restante</th></tr></thead><tbody>' +
        susp.map(x => '<tr><td><b>'+esc(playerLabel(x.p))+'</b></td><td>'+x.r.yellows+'</td><td>'+x.r.reds+'</td><td>'+(x.r.remaining > 0 ? '<span class="st-badge">'+x.r.remaining+' match(s)</span>' : '—')+'</td></tr>').join("") +
        '</tbody></table>' : '<p class="empty-note" style="margin:0">Aucun carton pour le moment.</p>') +
      (director ?
        '<h4 class="cp-sub">Décision du Directeur</h4>' +
        '<div class="field-row"><select class="ad-player" style="flex:1 1 200px">'+opts+'</select>' +
          '<input type="number" class="ad-n" min="-20" max="20" placeholder="+/- matchs" style="flex:0 0 120px" title="Positif : ajoute des matchs de suspension. Négatif : en retire."/>' +
          '<input type="text" class="ad-reason" placeholder="Motif (ex. décision de la commission)"/>' +
          '<button class="btn btn-primary ad-add">Enregistrer</button></div>' +
        (adj.length ? adj.map(a => '<div class="manage-row" data-a="'+esc(a.id)+'"><div class="left"><span><b>'+esc(pname(a.playerId))+'</b> : '+(a.matches > 0 ? '+' : '')+a.matches+' match(s)'+(a.reason ? ' · '+esc(a.reason) : '')+' <span class="eq-sub" style="display:inline">('+fmtShortDate(a.at.slice(0, 10))+')</span></span></div><button class="icon-btn danger ad-del" title="Annuler">'+icon("trash",14)+'</button></div>').join("") : '')
      : '') +
    '</div>';

  const v = c => root.querySelector(c).value;
  root.querySelector(".dp-add").onclick = async () => {
    if (!v(".dp-player")) { toast("Choisissez le joueur", "error"); return; }
    const end = v(".dp-end") || null, start = v(".dp-start") || today;
    if (end && end < start) { toast("La date de retour doit être après la date de début", "error"); return; }
    const row = { id: "un-" + Date.now(), player_id: v(".dp-player"), reason: v(".dp-reason"), start_date: start, end_date: end, note: v(".dp-note").trim() };
    if (!(await run(db.insertUnavail(row), "Indisponibilité non enregistrée"))) return;
    state.unavail.push({ id: row.id, playerId: row.player_id, reason: row.reason, start, end, note: row.note });
    toast("Indisponibilité enregistrée", "success");
    renderManageTeamsTab(main);
  };
  root.querySelectorAll("tr[data-u]").forEach(tr => {
    const u = state.unavail.find(x => x.id === tr.dataset.u);
    const back = tr.querySelector(".dp-back");
    if (back) back.onclick = async () => {
      const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const end = y < u.start ? u.start : y;
      if (!(await run(db.updateUnavail(u.id, { end_date: end }), "Retour non enregistré"))) return;
      u.end = end; renderManageTeamsTab(main);
    };
    tr.querySelector(".dp-del").onclick = async () => {
      if (!confirm("Supprimer cette indisponibilité ?")) return;
      if (!(await run(db.deleteUnavail(u.id), "Indisponibilité non supprimée"))) return;
      state.unavail = state.unavail.filter(x => x.id !== u.id); renderManageTeamsTab(main);
    };
  });
  const adAdd = root.querySelector(".ad-add");
  if (adAdd) adAdd.onclick = async () => {
    const n = Math.trunc(Number(v(".ad-n")));
    if (!n || Math.abs(n) > 20) { toast("Indiquez un nombre de matchs (ex. 2, ou -1 pour en retirer)", "error"); return; }
    const row = { id: "sa-" + Date.now(), player_id: v(".ad-player"), matches: n, reason: v(".ad-reason").trim() };
    if (!(await run(db.insertAdjust(row), "Décision non enregistrée"))) return;
    state.adjust.push({ id: row.id, playerId: row.player_id, matches: n, reason: row.reason, at: new Date().toISOString() });
    toast("Décision enregistrée", "success"); renderManageTeamsTab(main);
  };
  root.querySelectorAll("[data-a]").forEach(r => r.querySelector(".ad-del").onclick = async () => {
    if (!confirm("Annuler cette décision ?")) return;
    if (!(await run(db.deleteAdjust(r.dataset.a), "Décision non annulée"))) return;
    state.adjust = state.adjust.filter(a => a.id !== r.dataset.a); renderManageTeamsTab(main);
  });
}

/* Crée les 16 équipes du prototype pour la compétition courante. */
async function seedDemoTeams() {
  const comp = state.competition;
  const names = comp === "UNIVERSITY" ? UNI_TEAM_NAMES : HS_TEAM_NAMES;
  const schools = comp === "UNIVERSITY" ? null : HS_SCHOOLS;
  const prefix = prefixOf(comp);
  const teams = names.map((name, i) => {
    const id = prefix + "-t" + (i+1);
    return {
      id, name, institution: schools ? schools[i] : name,
      abbreviation: name.slice(0,5).toUpperCase(), logo: null, sortOrder: i,
      players: makePlayers(id, i*17+3),
    };
  });

  state.saving = true; updateSaveState();
  const teamRows = teams.map(t => ({
    id: t.id, competition: comp, name: t.name, institution: t.institution,
    abbreviation: t.abbreviation, logo_url: null, sort_order: t.sortOrder,
  }));
  const playerRows = [];
  teams.forEach(t => t.players.forEach(p => playerRows.push({
    id: p.id, team_id: t.id, first_name: p.firstName, last_name: p.lastName,
    number: p.number, position: p.position, goals: p.goals, sort_order: p.sortOrder,
  })));

  const okTeams = await run(sb.from("teams").insert(teamRows), "Équipes de démonstration non créées");
  if (!okTeams) return;
  await run(sb.from("players").insert(playerRows), "Joueurs de démonstration non créés");

  const b = state.data[comp].bracket;
  b.round16.forEach((tie, i) => {
    tie.teamAId = teams[i*2] ? teams[i*2].id : null;
    tie.teamBId = teams[i*2+1] ? teams[i*2+1].id : null;
  });
  await run(db.saveBracket(comp), "Tableau non enregistré");

  state.data[comp].teams = teams;
  toast("16 équipes créées", "success");
  renderAll();
}

/* ---------------- RENDU : CARROUSEL (admin) ---------------- */
function renderSlidersTab(main) {
  const atLimit = cur().sliders.length >= 5;
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("image",16)+'</span>Slider de l\u2019accueil \u00b7 '+esc(compLabel())+'</div>' +
    '<div class="panel">' +
    '<h3>Images du slider de l\u2019accueil</h3>' +
    '<p class="desc">Jusqu\u2019à 5 images (format 16:9 conseillé, recadrage automatique) pour le slider de l\u2019accueil '+esc(compLabel())+'. ('+cur().sliders.length+'/5 utilisées)</p>' +
    '<div class="field-row"><input type="text" id="slide-caption" placeholder="Légende (facultatif)" '+(atLimit?"disabled":"")+'/><button class="btn btn-primary" id="upload-btn" '+(atLimit?"disabled":"")+'>'+icon("image",15)+' Ajouter une image</button><input type="file" id="slide-file" accept="image/*" style="display:none"/></div>' +
    (atLimit ? '<p style="color:var(--accent);font-size:12.5px;margin:-8px 0 14px">Limite atteinte \u2014 retirez une image pour en ajouter une nouvelle.</p>' : '') +
    '<div class="slider-grid" id="slider-grid"></div>' +
    '</div>';
  const grid = document.getElementById("slider-grid");
  if (cur().sliders.length === 0) grid.innerHTML = '<p style="color:var(--textDim);font-size:13px;grid-column:1/-1">Aucune image pour le moment.</p>';
  cur().sliders.forEach(s => {
    const div = document.createElement("div");
    div.className = "slider-thumb";
    div.innerHTML = '<img src="'+s.url+'" alt="'+esc(s.caption||"")+'"/><button class="remove" data-id="'+s.id+'">'+icon("x",13)+'</button>' + (s.caption ? '<div class="cap">'+esc(s.caption)+'</div>' : '');
    div.querySelector(".remove").onclick = async () => {
      const ok = await run(db.deleteSlider(s.id), "Image non supprimée");
      if (!ok) return;
      cur().sliders = cur().sliders.filter(x=>x.id!==s.id);
      renderAll();
    };
    grid.appendChild(div);
  });
  if (!atLimit) {
    document.getElementById("upload-btn").onclick = () => document.getElementById("slide-file").click();
    document.getElementById("slide-file").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (cur().sliders.length >= 5) return;
      const caption = document.getElementById("slide-caption").value;
      let fileToUpload = file;
      try { fileToUpload = await cropImageTo16x9(file); } catch (err) { console.error("crop", err); }
      const url = await uploadImageOrNull(fileToUpload, "sliders/" + prefixOf(state.competition));
      if (!url) return;
      const slide = { id: "slide-"+Date.now(), url, caption };
      const ok = await run(db.insertSlider(slide, state.competition, cur().sliders.length), "Image non enregistrée");
      if (!ok) return;
      cur().sliders.push(slide);
      renderAll();
    };
  }
}

/* ---------------- RENDU : RÉGLAGES (admin) ---------------- */
/* Réseaux sociaux du pied de page (clés « social_… » dans les réglages). */
const SOCIALS = [["facebook","Facebook"],["instagram","Instagram"],["tiktok","TikTok"],["youtube","YouTube"],["x","X (Twitter)"],["linkedin","LinkedIn"],["whatsapp","WhatsApp (lien wa.me)"]];
function bindSocialFields() {
  SOCIALS.forEach(([name]) => {
    const saveBtn = document.getElementById("save-social-"+name);
    if (saveBtn) saveBtn.onclick = async () => {
      const value = document.getElementById("social-input-"+name).value.trim();
      const ok = await run(db.setSetting("social_"+name, value), "Lien non enregistré");
      if (!ok) return;
      state.footer.social[name] = value;
      toast("Lien enregistré", "success");
    };
  });
}
function socialFieldHtml(key, label, value) {
  return '<div class="field-row" style="align-items:center">' +
    '<div class="social-circle" style="flex-shrink:0">'+icon(key,17)+'</div>' +
    '<input type="text" id="social-input-'+key+'" placeholder="Lien '+label+'" value="'+esc(value)+'" style="flex:1"/>' +
    '<button class="btn btn-subtle btn-sm" id="save-social-'+key+'">'+icon("check",14)+'</button>' +
    '</div>';
}
function renderSettingsTab(main) {
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("settings",16)+'</span>Réglages</div>' +

    '<div class="panel">' +
    '<h3>Identité de la NSA</h3>' +
    '<p class="desc">Le logo et le titre « National Sports Association » sont communs aux deux compétitions.</p>' +
    '<div style="display:flex;align-items:center;gap:14px">' +
      '<div class="brand-logo-upload editable" id="settings-logo-upload" style="margin:0">' + (state.orgLogo ? '<img src="'+state.orgLogo+'"/>' : icon("shield",26,"var(--textDim)")) + '</div>' +
      '<input type="file" id="settings-logo-input" accept="image/*" style="display:none"/>' +
      '<button class="btn btn-subtle" id="settings-logo-btn">'+icon("camera",14)+' Changer le logo</button>' +
    '</div>' +
    '</div>' +

    '<div class="panel">' +
    '<h3>Icône des buts</h3>' +
    '<p class="desc">Affichée à côté du nombre de buts sur la page des buteurs, pour les deux compétitions.</p>' +
    '<div style="display:flex;align-items:center;gap:14px">' +
      '<div class="brand-logo-upload editable" id="settings-ball-upload" style="margin:0;border-radius:50%">' + (state.ballIcon ? '<img src="'+state.ballIcon+'"/>' : soccerBallIcon(36)) + '</div>' +
      '<input type="file" id="settings-ball-input" accept="image/*" style="display:none"/>' +
      '<button class="btn btn-subtle" id="settings-ball-btn">'+icon("camera",14)+' Changer l\u2019icône</button>' +
    '</div>' +
    '</div>' +

    '<div class="panel">' +
    '<h3>Compétitions et éditions</h3>' +
    '<p class="desc" style="margin:0">Le nom des compétitions, leurs catégories, leur image et le sous-titre affiché sous « National Sports Association » se gèrent dans l\u2019onglet <b>Compétitions</b> (Directeur des opérations sportives).</p>' +
    '</div>' +

    '<div class="panel">' +
    '<h3>Adresse</h3>' +
    '<p class="desc">Affichée en bas du site et sur la page Contact.</p>' +
    '<div class="field-row"><input type="text" id="settings-address" value="'+esc(state.footer.address)+'" style="flex:1"/><button class="btn btn-primary btn-sm" id="save-address">'+icon("check",14)+' Enregistrer</button></div>' +
    '</div>' +

    '<div class="panel">' +
    '<h3>Réseaux sociaux</h3>' +
    '<p class="desc">Collez l\u2019adresse de chaque page officielle. L\u2019icône apparaît en bas du site dès qu\u2019un lien est renseigné.</p>' +
    SOCIALS.map(sn => socialFieldHtml(sn[0], sn[1], state.footer.social[sn[0]] || "")).join("") +
    '</div>' +

    '<div class="panel">' +
    '<h3>Compte administrateur</h3>' +
    '<p class="desc">Vous êtes connecté en tant que <b>'+esc(adminEmail || "")+'</b>. Le mot de passe se change depuis le tableau de bord Supabase (Authentication &gt; Users).</p>' +
    '<button class="btn btn-danger btn-sm" id="settings-signout">'+icon("logout",14)+' Se déconnecter</button>' +
    '</div>';

  document.getElementById("settings-logo-btn").onclick = () => document.getElementById("settings-logo-input").click();
  document.getElementById("settings-logo-upload").onclick = () => document.getElementById("settings-logo-input").click();
  document.getElementById("settings-logo-input").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const url = await uploadImageOrNull(file, "org");
    if (!url) return;
    const ok = await run(db.setSetting("org_logo", url), "Logo non enregistré");
    if (!ok) return;
    state.orgLogo = url;
    renderAll();
  };
  document.getElementById("settings-ball-btn").onclick = () => document.getElementById("settings-ball-input").click();
  document.getElementById("settings-ball-upload").onclick = () => document.getElementById("settings-ball-input").click();
  document.getElementById("settings-ball-input").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const url = await uploadImageOrNull(file, "icons");
    if (!url) return;
    const ok = await run(db.setSetting("ball_icon", url), "Icône non enregistrée");
    if (!ok) return;
    state.ballIcon = url;
    renderAll();
  };
  document.getElementById("save-address").onclick = async () => {
    const address = document.getElementById("settings-address").value;
    const ok = await run(db.setSetting("footer_address", address), "Adresse non enregistrée");
    if (!ok) return;
    state.footer.address = address;
    toast("Adresse enregistrée", "success");
    renderAll();
  };
  bindSocialFields();
  document.getElementById("settings-signout").onclick = async () => {
    await sb.auth.signOut();
    applyStaff(null); state.tab = "home"; renderAll();
  };
}

/* ---------------- CALENDRIER DES MATCHS ---------------- */
const MATCH_STATUS = { prevu: "Prévu", reporte: "Reporté", annule: "Annulé", termine: "Terminé" };
const ROUND_LABELS = { round16: "Huitième", qf: "Quart", sf: "Demie", final: "Finale" };
function tieLabel(tie) {
  const a = findTeam(tie.teamAId), b = findTeam(tie.teamBId);
  return roundLabel(tie.round) + (tie.round === "final" ? "" : " " + (tie.idx + 1)) +
    " · " + (a ? a.name : t("tbd")) + " – " + (b ? b.name : t("tbd"));
}
/* Équipes d'un match : celles de la confrontation liée si elle existe
   (les tours suivants se remplissent avec les vainqueurs), sinon celles saisies. */
function matchTeams(m) {
  const tie = m.tieId ? findTieAnywhere(m.tieId) : null;
  return {
    tie,
    a: findTeam(tie && tie.teamAId ? tie.teamAId : m.teamAId),
    b: findTeam(tie && tie.teamBId ? tie.teamBId : m.teamBId),
  };
}
function matchScore(m, tie) {
  if (!tie) return m.scoreA != null && m.scoreB != null ? m.scoreA + " - " + m.scoreB : null;
  const leg = m.leg === 2 ? tie.leg2 : tie.leg1;
  return legComplete(leg) ? leg.scoreA + " - " + leg.scoreB : null;
}
function fmtDay(iso) {
  return new Date(iso).toLocaleDateString(loc(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString(loc(), { hour: "2-digit", minute: "2-digit" });
}
function matchRowHtml(m, admin) {
  const mt = matchTeams(m);
  const score = matchScore(m, mt.tie);
  const stage = mt.tie ? roundLabel(mt.tie.round) + (m.leg ? (m.leg === 1 ? " · " + t("leg1") : " · " + t("leg2")) : "")
    : (catFormat() === "groupes" && mt.a && mt.b && mt.a.group && mt.a.group === mt.b.group ? t("group") + " " + mt.a.group : "");
  const hasEv = m.sheetValidated && eventsOf(m.id).length;
  return '<div class="cal-row'+(m.status === "annule" ? " cancelled" : "")+(!admin && hasEv ? " has-ev" : "")+'" data-id="'+m.id+'">' +
    '<div class="cal-time"><b>'+fmtTime(m.startsAt)+'</b>'+(m.venue ? '<span>'+esc(m.venue)+'</span>' : '')+'</div>' +
    '<div class="cal-teams">' +
      '<div class="cal-team">'+crestHtml(mt.a || "?", 30)+'<span>'+esc(mt.a ? mt.a.name : t("tbd"))+'</span></div>' +
      '<div class="cal-mid">'+(score ? '<b class="cal-score">'+score+'</b>' : '<span class="cal-vs">VS</span>')+(stage ? '<small>'+esc(stage)+'</small>' : '')+'</div>' +
      '<div class="cal-team right"><span>'+esc(mt.b ? mt.b.name : t("tbd"))+'</span>'+crestHtml(mt.b || "?", 30)+'</div>' +
    '</div>' +
    (admin
      ? '<div class="cal-admin">' +
        (state.disciplineReady && canEditSheets() ? '<button class="btn btn-subtle btn-sm cal-sheet'+(state.sheetOpenId === m.id ? ' active' : '')+'">'+icon("edit",13)+' Feuille'+(m.sheetValidated ? ' \u2713' : (eventsOf(m.id).length ? ' ('+eventsOf(m.id).length+')' : ''))+'</button>' : '') +
        (!mt.tie && !m.sheetValidated ? '<span class="cal-score-edit" title="Score (match hors tableau)"><input type="number" min="0" class="cal-sa" value="'+(m.scoreA == null ? '' : m.scoreA)+'" placeholder="-"/><span>-</span><input type="number" min="0" class="cal-sb" value="'+(m.scoreB == null ? '' : m.scoreB)+'" placeholder="-"/><button class="btn btn-subtle btn-sm cal-score-save">Score</button></span>' : '') +
        '<select class="cal-status">'+Object.keys(MATCH_STATUS).map(k => '<option value="'+k+'"'+(k === m.status ? ' selected' : '')+'>'+MATCH_STATUS[k]+'</option>').join("")+'</select>' +
        '<button class="icon-btn danger cal-del" title="Supprimer">'+icon("trash",15)+'</button></div>'
      : (m.status !== "prevu" ? '<span class="cal-badge '+m.status+'">'+t("s_" + m.status)+'</span>' : '') + (hasEv ? '<span class="cal-more">'+t("ev_details")+' \u25BE</span>' : '')) +
    (m.notes ? '<div class="cal-notes">'+esc(m.notes)+'</div>' : '') +
    '</div>';
}
function matchListHtml(list, admin) {
  if (!list.length) return '';
  let html = '', day = '';
  list.forEach(m => {
    const d = fmtDay(m.startsAt);
    if (d !== day) { day = d; html += '<div class="cal-day">'+esc(d)+'</div>'; }
    html += matchRowHtml(m, admin);
  });
  return html;
}
/* ---------------- FEUILLE DE MATCH (Chef et Directeur des opérations sportives) ---------------- */
function renderSheet(main, m) {
  const el = document.getElementById("sheet-panel");
  if (!el) return;
  const A = findTeam(m.teamAId), B = findTeam(m.teamBId);
  if (!A || !B) { el.innerHTML = '<p class="empty-note" style="margin:0">Les deux équipes de ce match ne sont pas encore connues : la feuille s\u2019ouvrira dès qu\u2019elles seront choisies.</p>'; return; }
  const director = can("dir_sport");
  const locked = m.sheetValidated && !director;
  const sc = sheetScore(m);
  const ev = eventsOf(m.id);
  const squad = tm => tm.players.filter(p => !p.isScorer && !p.isAssister).sort((a, b) => (a.number || 0) - (b.number || 0));
  const opts = (tm, withEmpty) => (withEmpty ? '<option value="">'+withEmpty+'</option>' : '') + squad(tm).map(p => '<option value="'+esc(p.id)+'">'+(p.number ? p.number + ' · ' : '')+esc(playerLabel(p))+'</option>').join("");
  /* Joueurs à ne pas aligner : suspendus et indisponibles des deux équipes. */
  const disc = computeDiscipline();
  const today = todayStr();
  const warn = [];
  [A, B].forEach(tm => squad(tm).forEach(p => {
    const r = disc.players.get(p.id);
    if (r && r.remaining > 0) warn.push(esc(playerLabel(p)) + ' ('+esc(tm.name)+') : suspendu, ' + r.remaining + ' match(s)');
    const u = state.unavail.find(x => x.playerId === p.id && x.start <= today && (!x.end || x.end >= today));
    if (u) warn.push(esc(playerLabel(p)) + ' ('+esc(tm.name)+') : ' + esc((UNAVAIL_REASONS[u.reason] || "indisponible").toLowerCase()) + (u.end ? ', retour prévu le ' + fmtShortDate(u.end) : ''));
  }));
  const evLine = e => {
    const ic = e.kind === "but" ? '<span class="ev-ball"></span>' : '<span class="ev-card '+(e.kind === "jaune" ? "y" : "r")+'"></span>';
    return '<div class="ev-line" data-ev="'+esc(e.id)+'"><span class="ev-min">'+(e.minute != null ? e.minute + "'" : "")+'</span>'+ic+'<span class="ev-who">'+esc(e.playerName || "?")+
      (e.kind === "but" && e.penalty ? ' <small>(penalty)</small>' : '')+(e.kind === "but" && e.assistName ? ' <small>(passe '+esc(e.assistName)+')</small>' : '')+'</span>' +
      (!locked ? '<button class="icon-btn danger ev-del" title="Retirer">'+icon("x",13)+'</button>' : '')+'</div>';
  };
  el.innerHTML =
    '<div class="sheet-head"><span>'+esc(A.name)+'</span><b class="sheet-score">'+sc.a+' - '+sc.b+'</b><span>'+esc(B.name)+'</span></div>' +
    '<div class="sheet-state">'+(m.sheetValidated ? '<span class="st-badge on">Feuille validée</span> Le public voit les buteurs et les cartons de ce match.' : '<span class="st-badge warn">Brouillon</span> Le public ne voit rien tant que le Directeur n\u2019a pas validé.')+'</div>' +
    (warn.length ? '<div class="sheet-warn">'+icon("shield",14)+' <span><b>À ne pas aligner :</b> '+warn.join(" · ")+'</span></div>' : '') +
    '<div class="ev-cols sheet-cols"><div>'+(ev.filter(e => e.teamId === A.id).map(evLine).join("") || '<p class="empty-note">Rien pour '+esc(A.name)+'</p>')+'</div>' +
      '<div>'+(ev.filter(e => e.teamId === B.id).map(evLine).join("") || '<p class="empty-note">Rien pour '+esc(B.name)+'</p>')+'</div></div>' +
    (!locked ?
      '<div class="field-row sheet-add">' +
        '<select class="sh-kind" style="flex:0 0 150px"><option value="but">But</option><option value="jaune">Carton jaune</option><option value="rouge">Carton rouge</option></select>' +
        '<select class="sh-team" style="flex:1 1 160px"><option value="'+esc(A.id)+'">'+esc(A.name)+'</option><option value="'+esc(B.id)+'">'+esc(B.name)+'</option></select>' +
        '<select class="sh-player" style="flex:1 1 180px"></select>' +
        '<input type="number" class="sh-min" min="0" max="150" placeholder="Minute" style="flex:0 0 90px"/>' +
        '<select class="sh-assist" style="flex:1 1 180px"></select>' +
        '<label class="eq-check sh-pen-l"><input type="checkbox" class="sh-pen"/> Penalty</label>' +
        '<button class="btn btn-primary btn-sm sh-add">'+icon("plus",14)+' Ajouter</button></div>' +
      '<p class="desc" style="margin:0 0 10px">Deux cartons jaunes pour le même joueur dans ce match comptent comme un rouge : inutile d\u2019ajouter un rouge en plus.</p>' : '') +
    '<div class="sheet-actions">' +
      (director && !m.sheetValidated ? '<button class="btn btn-primary btn-sm sh-validate">'+icon("check",14)+' Valider la feuille ('+sc.a+' - '+sc.b+')</button>' : '') +
      (director && m.sheetValidated ? '<button class="btn btn-subtle btn-sm sh-reopen">Rouvrir la feuille</button>' : '') +
      (!director && !m.sheetValidated ? '<span class="desc">Le Directeur des opérations sportives validera la feuille.</span>' : '') +
    '</div>';

  const teamSel = el.querySelector(".sh-team"), kindSel = el.querySelector(".sh-kind");
  const sync = () => {
    if (!teamSel) return;
    const tm = teamSel.value === A.id ? A : B;
    el.querySelector(".sh-player").innerHTML = opts(tm, "Joueur");
    el.querySelector(".sh-assist").innerHTML = opts(tm, "Passeur (facultatif)");
    const goal = kindSel.value === "but";
    el.querySelector(".sh-assist").style.display = goal ? "" : "none";
    el.querySelector(".sh-pen-l").style.display = goal ? "" : "none";
  };
  if (teamSel) { teamSel.onchange = sync; kindSel.onchange = sync; sync(); }
  const addBtn = el.querySelector(".sh-add");
  if (addBtn) addBtn.onclick = async () => {
    const pid = el.querySelector(".sh-player").value, aid = el.querySelector(".sh-assist").value;
    if (!pid) { toast("Choisissez le joueur", "error"); return; }
    if (aid && aid === pid) { toast("Le passeur ne peut pas être le buteur", "error"); return; }
    const minRaw = el.querySelector(".sh-min").value;
    const kind = kindSel.value;
    const pl = findPlayerAny(pid), as = aid ? findPlayerAny(aid) : null;
    const row = {
      id: "ev-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6), match_id: m.id, kind, team_id: teamSel.value,
      minute: minRaw === "" ? null : Math.min(150, Math.max(0, Number(minRaw))),
      player_id: pid, player_name: pl ? playerLabel(pl.player) : "",
      assist_player_id: kind === "but" && aid ? aid : null, assist_name: kind === "but" && as ? playerLabel(as.player) : "",
      penalty: kind === "but" && el.querySelector(".sh-pen").checked,
    };
    if (!(await run(db.insertEvent(row), "Événement non enregistré"))) return;
    state.events.push({ id: row.id, matchId: m.id, kind, minute: row.minute, teamId: row.team_id, playerId: pid, playerName: row.player_name,
      assistId: row.assist_player_id, assistName: row.assist_name, penalty: row.penalty });
    toast(kind === "but" ? "But ajouté" : "Carton ajouté", "success");
    renderCalendarAdminTab(main);
  };
  el.querySelectorAll(".ev-del").forEach(b => b.onclick = async () => {
    const id = b.closest("[data-ev]").dataset.ev;
    if (!(await run(db.deleteEvent(id), "Événement non retiré"))) return;
    state.events = state.events.filter(e => e.id !== id);
    renderCalendarAdminTab(main);
  });
  const val = el.querySelector(".sh-validate");
  if (val) val.onclick = async () => {
    if (!confirm("Valider la feuille ? Le score " + sc.a + " - " + sc.b + " sera reporté sur le match et le public verra les buteurs et les cartons.")) return;
    const tie = m.tieId ? findTieAnywhere(m.tieId) : null;
    if (tie) {
      /* Score reporté sur la manche du tableau, dans le sens de la confrontation. */
      const leg = (m.leg === 2 && !tie.isSingleMatch) ? tie.leg2 : tie.leg1;
      const aIsTieA = tie.teamAId === m.teamAId;
      leg.scoreA = aIsTieA ? sc.a : sc.b; leg.scoreB = aIsTieA ? sc.b : sc.a;
      advanceWinners();
      if (!(await run(db.saveBracket(state.competition), "Score du tableau non enregistré"))) return;
    }
    const patch = { sheet_validated: true, status: "termine" };
    if (!tie) { patch.score_a = sc.a; patch.score_b = sc.b; }
    if (!(await run(db.updateMatch(m.id, patch), "Feuille non validée"))) return;
    m.sheetValidated = true; m.status = "termine"; if (!tie) { m.scoreA = sc.a; m.scoreB = sc.b; }
    toast("Feuille validée : score, buteurs, passeurs et cartons sont à jour", "success");
    renderCalendarAdminTab(main);
  };
  const reo = el.querySelector(".sh-reopen");
  if (reo) reo.onclick = async () => {
    if (!(await run(db.updateMatch(m.id, { sheet_validated: false }), "Feuille non rouverte"))) return;
    m.sheetValidated = false;
    renderCalendarAdminTab(main);
  };
}

function renderCalendarTab(main) {
  const now = Date.now() - 3 * 3600 * 1000;  /* un match reste « à venir » 3 h après le coup d'envoi */
  const all = cur().matches.slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const upcoming = all.filter(m => new Date(m.startsAt).getTime() >= now && m.status !== "termine");
  const past = all.filter(m => !upcoming.includes(m)).reverse().slice(0, 12);
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("swords",16)+'</span>'+esc(compLabel())+' \u00b7 '+t("calendar")+'</div>' +
    '<div class="panel"><h3>'+t("next_matches")+'</h3>' + (upcoming.length ? matchListHtml(upcoming, false) : '<p class="empty-note">'+t("no_match")+'</p>') + '</div>' +
    (past.length ? '<div class="panel"><h3>'+t("past_matches")+'</h3>' + matchListHtml(past, false) + '</div>' : '');
  main.querySelectorAll(".cal-row.has-ev").forEach(row => row.onclick = () => {
    const nx = row.nextElementSibling;
    if (nx && nx.classList.contains("cal-detail")) { nx.remove(); return; }
    const m = cur().matches.find(x => x.id === row.dataset.id);
    row.insertAdjacentHTML("afterend", '<div class="cal-detail">'+matchEventsHtml(m)+'</div>');
  });
}
function renderCalendarAdminTab(main) {
  const ties = [];
  ["round16","qf","sf","final"].forEach(r => cur().bracket[r].forEach(t => ties.push(t)));
  const teamOpts = '<option value="">Équipe</option>' + cur().teams.map(t => '<option value="'+t.id+'">'+esc(t.name)+'</option>').join("");
  const list = cur().matches.slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const planner = can("dir_sport");   /* la Chef saisit seulement les scores */
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("swords",16)+'</span>Calendrier '+esc(compLabel())+'</div>' +
    (!planner ? '<div class="eq-note-info">'+icon("shield",15)+'<span>Vous saisissez les <b>scores</b> des matchs hors tableau. La programmation (dates, équipes, terrains) est gérée par le Directeur des opérations sportives.</span></div>' : '') +
    (planner ? '<div class="panel"><h3>Programmer un match</h3>' +
    '<p class="desc">'+(hasBracket() ? 'Choisissez une confrontation du tableau : ses équipes et son score s’affichent tout seuls. Ou choisissez deux équipes pour un match hors tableau' + (catFormat() === "groupes" ? ' (match de groupe)' : '') + ' : son score se saisit ensuite dans la liste et compte pour le classement.' : 'Choisissez les deux équipes. Le score se saisit ensuite dans la liste des matchs et met le classement à jour.')+'</p>' +
    '<div class="field-row"><select id="cm-tie" style="flex:2 1 320px"><option value="">Hors tableau (choisir les équipes)</option>' +
      ties.map(t => '<option value="'+t.id+'">'+esc(tieLabel(t))+'</option>').join("") + '</select>' +
      '<select id="cm-leg" style="flex:0 0 130px"><option value="1">Aller</option><option value="2">Retour</option></select></div>' +
    '<div class="field-row" id="cm-teams"><select id="cm-a">'+teamOpts+'</select><select id="cm-b">'+teamOpts+'</select></div>' +
    '<div class="field-row"><input type="date" id="cm-date" required style="flex:0 0 170px"/><input type="time" id="cm-time" value="15:00" style="flex:0 0 120px"/>' +
      '<input type="text" id="cm-venue" placeholder="Terrain / lieu"/></div>' +
    '<div class="field-row"><input type="text" id="cm-notes" placeholder="Note (facultatif)"/>' +
      '<button class="btn btn-primary" id="cm-add">'+icon("plus",15)+' Ajouter au calendrier</button></div>' +
    '</div>' : '') +
    '<div class="panel"><h3>Matchs programmés ('+list.length+')</h3>' + (list.length ? matchListHtml(list, true) : '<p class="empty-note">Aucun match programmé.</p>') + '</div>';

  if (planner) bindCalendarPlanner(main, ties);
  bindCalendarRows(main, planner);
}
function bindCalendarPlanner(main, ties) {
  const tieSel = document.getElementById("cm-tie"), legSel = document.getElementById("cm-leg"), teamsRow = document.getElementById("cm-teams");
  const syncForm = () => {
    const tie = findTieAnywhere(tieSel.value);
    teamsRow.style.display = tie ? "none" : "flex";
    legSel.style.display = tie && !tie.isSingleMatch ? "" : "none";
  };
  tieSel.onchange = syncForm; syncForm();

  document.getElementById("cm-add").onclick = async () => {
    const date = document.getElementById("cm-date").value, time = document.getElementById("cm-time").value || "00:00";
    if (!date) { toast("Choisissez une date", "error"); return; }
    const tie = findTieAnywhere(tieSel.value);
    const m = {
      id: "m-" + Date.now(),
      tieId: tie ? tie.id : null,
      leg: tie ? (tie.isSingleMatch ? 1 : Number(legSel.value)) : null,
      teamAId: tie ? tie.teamAId : (document.getElementById("cm-a").value || null),
      teamBId: tie ? tie.teamBId : (document.getElementById("cm-b").value || null),
      startsAt: new Date(date + "T" + time).toISOString(),
      venue: document.getElementById("cm-venue").value.trim(),
      status: "prevu",
      notes: document.getElementById("cm-notes").value.trim(),
    };
    if (!tie && (!m.teamAId || !m.teamBId)) { toast("Choisissez les deux équipes", "error"); return; }
    const ok = await run(db.insertMatch(m, state.competition), "Match non ajouté");
    if (!ok) return;
    cur().matches.push(m);
    toast("Match ajouté au calendrier", "success");
    renderCalendarAdminTab(main);
  };
}
function bindCalendarRows(main, planner) {
  main.querySelectorAll(".cal-row").forEach(row => {
    const m = cur().matches.find(x => x.id === row.dataset.id);
    if (!m) return;
    const sheetBtn = row.querySelector(".cal-sheet");
    if (sheetBtn) sheetBtn.onclick = () => { state.sheetOpenId = state.sheetOpenId === m.id ? null : m.id; renderCalendarAdminTab(main); };
    if (state.sheetOpenId === m.id) { row.insertAdjacentHTML("afterend", '<div class="sheet-panel" id="sheet-panel"></div>'); renderSheet(main, m); }
    if (!planner) { const st = row.querySelector(".cal-status"); if (st) st.disabled = true; const dl = row.querySelector(".cal-del"); if (dl) dl.remove(); }
    row.querySelector(".cal-status").onchange = async (e) => {
      const ok = await run(db.updateMatch(m.id, { status: e.target.value }), "Statut non modifié");
      if (ok) m.status = e.target.value;
      renderCalendarAdminTab(main);
    };
    const saveScore = row.querySelector(".cal-score-save");
    if (saveScore) saveScore.onclick = async () => {
      const va = row.querySelector(".cal-sa").value, vb = row.querySelector(".cal-sb").value;
      if ((va === "") !== (vb === "")) { toast("Indiquez les deux scores, ou aucun", "error"); return; }
      const patch = { score_a: va === "" ? null : Math.max(0, Number(va)), score_b: vb === "" ? null : Math.max(0, Number(vb)) };
      if (va !== "") patch.status = "termine";
      const ok = await run(db.updateMatch(m.id, patch), "Score non enregistré");
      if (!ok) return;
      m.scoreA = patch.score_a; m.scoreB = patch.score_b; if (patch.status) m.status = patch.status;
      toast(va === "" ? "Score retiré" : "Score enregistré : le classement est à jour", "success");
      renderCalendarAdminTab(main);
    };
    const delBtn = row.querySelector(".cal-del");
    if (delBtn) delBtn.onclick = async () => {
      if (!confirm("Retirer ce match du calendrier ?")) return;
      const ok = await run(db.deleteMatch(m.id), "Match non supprimé");
      if (!ok) return;
      cur().matches = cur().matches.filter(x => x.id !== m.id);
      renderCalendarAdminTab(main);
    };
  });
}

/* ---------------- COMPÉTITIONS (Directeur des opérations sportives) ----------------
   Une compétition = une édition (nom + saison), avec une ou plusieurs catégories.
   Une édition « terminée » passe dans les archives : elle reste consultable. */
async function refreshCompetitions(main) {
  await reloadFromDb();
  renderAll();
}
function compFormHtml(prefix, c) {
  c = c || { name: "", season: String(new Date().getFullYear()), status: "en_cours", description: "" };
  return '<div class="field-row"><input type="text" class="'+prefix+'-name" placeholder="Nom (ex. Kin Premier Cup)" value="'+esc(c.name)+'" style="flex:2 1 240px"/>' +
      '<input type="text" class="'+prefix+'-season" placeholder="Saison (ex. 2027)" value="'+esc(c.season)+'" style="flex:0 0 140px"/>' +
      '<select class="'+prefix+'-status" style="flex:0 0 160px">'+Object.keys(COMP_STATUS).map(k => '<option value="'+k+'"'+(k === c.status ? ' selected' : '')+'>'+COMP_STATUS[k][0]+'</option>').join("")+'</select></div>' +
    '<textarea class="'+prefix+'-desc" rows="2" placeholder="Présentation affichée sur l’accueil (facultatif)">'+esc(c.description)+'</textarea>';
}
function catFields(prefix, c) {
  c = c || { name: "", format: "elimination", theme: "violet", qualifiers: 2, editionLabel: "" };
  return '<input type="text" class="'+prefix+'-name" placeholder="Catégorie (ex. High School)" value="'+esc(c.name)+'" style="flex:2 1 180px"/>' +
    '<select class="'+prefix+'-format" style="flex:1 1 230px">'+Object.keys(CAT_FORMATS).map(k => '<option value="'+k+'"'+(k === c.format ? ' selected' : '')+'>'+CAT_FORMATS[k]+'</option>').join("")+'</select>' +
    '<select class="'+prefix+'-theme" style="flex:0 0 140px" title="Couleurs du site">'+Object.keys(CAT_THEMES).map(k => '<option value="'+k+'"'+(k === c.theme ? ' selected' : '')+'>'+CAT_THEMES[k]+'</option>').join("")+'</select>' +
    '<label class="cp-q" title="Qualifiés par groupe"'+(c.format === "groupes" ? '' : ' style="display:none"')+'>Qualifiés <input type="number" min="1" max="8" class="'+prefix+'-q" value="'+(c.qualifiers || 2)+'"/></label>';
}
function bindFormatToggle(scope, prefix) {
  const f = scope.querySelector("."+prefix+"-format"), q = scope.querySelector(".cp-q");
  if (f && q) f.onchange = () => { q.style.display = f.value === "groupes" ? "" : "none"; };
}
function uniqueId(base, exists) {
  let id = slugify(base) || ("c-" + Date.now().toString(36)), n = 2;
  while (exists(id)) id = slugify(base) + "-" + (n++);
  return id;
}

function renderCompetitionsAdminTab(main) {
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("trophy",16)+'</span>Compétitions</div>';
  if (!state.compsReady) {
    main.innerHTML += '<div class="panel"><p class="empty-note" style="margin:0">Lancez d’abord le script <b>supabase/15_competitions.sql</b> dans Supabase (SQL Editor). En attendant, le site affiche Kin Premier Cup 2026 avec High School et University.</p></div>';
    return;
  }
  const comps = state.competitions.slice().sort(compSort);
  main.innerHTML +=
    '<p class="desc" style="color:var(--textDim);font-size:13.5px;margin:-8px 0 18px">Chaque saison est une nouvelle compétition. Quand une édition est terminée, passez-la en « Terminée » : elle reste consultable dans les <b>Archives</b> du site.</p>' +
    '<details class="panel cp-new"'+(comps.length ? '' : ' open')+'><summary><h3 style="display:inline">'+icon("plus",15)+' Nouvelle compétition</h3></summary>' +
      '<div style="margin-top:14px">' + compFormHtml("nc") +
      '<p class="desc" style="margin:12px 0 8px">Première catégorie. S’il n’y en a qu’une, son nom n’apparaît pas sur le site ; vous pourrez en ajouter d’autres ensuite.</p>' +
      '<div class="field-row">'+catFields("ncc")+'</div>' +
      '<div class="field-row" style="margin-bottom:0"><label class="btn btn-subtle eq-photo-pick">'+icon("image",15)+' <span id="nc-img-name">Image de la compétition</span><input type="file" id="nc-img" accept="image/*" hidden/></label>' +
        '<button class="btn btn-primary" id="nc-add">'+icon("plus",15)+' Créer la compétition</button></div></div>' +
    '</details>' +
    comps.map(c => {
      const cats = catsOf(c.id);
      return '<div class="panel cp-card" data-comp="'+esc(c.id)+'">' +
        '<div class="cp-head"><button type="button" class="cp-img" title="Changer l’image">'+compImageHtml(c, 64)+'<input type="file" class="cp-img-in" accept="image/*" hidden/></button>' +
          '<div class="cp-title"><b>'+esc(compName(c))+'</b><span class="comp-st '+c.status+'">'+esc(COMP_STATUS[c.status][0])+'</span>' +
          (c.featured ? '<span class="cp-feat">'+icon("check",12)+' Affichée en arrivant sur le site</span>' : '') + '</div></div>' +
        compFormHtml("ec", c) +
        '<div class="field-row" style="margin-top:10px">' +
          '<label class="eq-check"><input type="checkbox" class="ec-feat"'+(c.featured ? ' checked' : '')+'/> Afficher en arrivant sur le site</label>' +
          (c.imageUrl ? '<label class="eq-check"><input type="checkbox" class="ec-img-del"/> Retirer l’image</label>' : '') +
          '<span style="flex:1"></span>' +
          (!cats.length ? '<button class="btn btn-ghost btn-sm ec-del">'+icon("trash",14)+' Supprimer</button>' : '') +
          '<button class="btn btn-primary btn-sm ec-save">'+icon("check",14)+' Enregistrer</button></div>' +
        '<h4 class="cp-sub">Catégories ('+cats.length+')</h4>' +
        cats.map(k => {
          const d = state.data[k.id] || emptyCatData();
          const nTeams = d.teams.length, nMatches = d.matches.length;
          return '<div class="cp-cat" data-cat="'+esc(k.id)+'"><div class="field-row">'+catFields("kc", k)+'</div>' +
            '<div class="field-row cp-rule">Suspension : <input type="number" min="1" max="10" class="kc-yl" value="'+(k.yellowLimit || 2)+'"/> jaunes = <input type="number" min="0" max="10" class="kc-yb" value="'+(k.yellowBan == null ? 1 : k.yellowBan)+'"/> match(s), rouge = <input type="number" min="0" max="20" class="kc-rb" value="'+(k.redBan == null ? 1 : k.redBan)+'"/> match(s)</div>' +
            '<div class="field-row" style="margin-bottom:0"><input type="text" class="kc-ed" placeholder="Sous-titre sous « National Sports Association » (vide = nom de la compétition)" value="'+esc(k.editionLabel)+'" style="flex:2 1 300px"/>' +
              '<span class="cp-count">'+nTeams+' équipe(s) · '+nMatches+' match(s)</span>' +
              '<button class="btn btn-subtle btn-sm kc-open">Ouvrir</button>' +
              (!nTeams && !nMatches ? '<button class="icon-btn danger kc-del" title="Supprimer la catégorie">'+icon("trash",15)+'</button>' : '') +
              '<button class="btn btn-primary btn-sm kc-save">'+icon("check",14)+' Enregistrer</button></div></div>';
        }).join("") +
        '<div class="cp-cat cp-cat-new"><div class="field-row" style="margin-bottom:0">'+catFields("ak")+'<button class="btn btn-subtle btn-sm ak-add">'+icon("plus",14)+' Ajouter la catégorie</button></div></div>' +
      '</div>';
    }).join("");

  /* ----- création ----- */
  const nc = main.querySelector(".cp-new");
  bindFormatToggle(nc, "ncc");
  document.getElementById("nc-img").onchange = (e) => { const f = e.target.files[0]; document.getElementById("nc-img-name").textContent = f ? f.name.slice(0, 22) : "Image de la compétition"; };
  document.getElementById("nc-add").onclick = async () => {
    const v = cls => nc.querySelector(cls).value.trim();
    const name = v(".nc-name"), season = v(".nc-season");
    if (!name) { toast("Indiquez le nom de la compétition", "error"); return; }
    const id = uniqueId(name + " " + season, x => !!compById(x));
    let image = "";
    const f = document.getElementById("nc-img").files[0];
    if (f) { image = await uploadImageOrNull(f, "competitions"); if (!image) return; }
    const ok = await run(db.insertCompetition({
      id, name, season, status: nc.querySelector(".nc-status").value, description: v(".nc-desc"), image_url: image,
      featured: !state.competitions.length, sort_order: (state.competitions.length + 1) * 10,
    }), "Compétition non créée");
    if (!ok) return;
    const catName = v(".ncc-name") || name;
    const catId = uniqueId(id + "-" + (v(".ncc-name") || "principale"), x => !!catById(x));
    const ok2 = await run(db.insertCategory2({
      id: catId, competition_id: id, name: catName, format: nc.querySelector(".ncc-format").value,
      theme: nc.querySelector(".ncc-theme").value, qualifiers: Number(nc.querySelector(".ncc-q").value) || 2, sort_order: 10,
    }), "Catégorie non créée");
    toast(ok2 ? "Compétition créée" : "Compétition créée, mais pas sa catégorie", ok2 ? "success" : "error");
    if (ok2) selectCategory(catId);
    refreshCompetitions(main);
  };

  /* ----- chaque compétition ----- */
  main.querySelectorAll(".cp-card").forEach(card => {
    const c = compById(card.dataset.comp);
    const v = cls => card.querySelector(cls).value.trim();
    const imgIn = card.querySelector(".cp-img-in");
    card.querySelector(".cp-img").onclick = (e) => { if (e.target !== imgIn) imgIn.click(); };
    imgIn.onchange = async () => {
      const f = imgIn.files[0]; if (!f) return;
      const url = await uploadImageOrNull(f, "competitions"); if (!url) return;
      if (await run(db.updateCompetition(c.id, { image_url: url }), "Image non enregistrée")) { toast("Image enregistrée", "success"); refreshCompetitions(main); }
    };
    card.querySelector(".ec-save").onclick = async () => {
      const name = v(".ec-name");
      if (!name) { toast("Le nom est obligatoire", "error"); return; }
      const featured = card.querySelector(".ec-feat").checked;
      const patch = { name, season: v(".ec-season"), status: card.querySelector(".ec-status").value, description: v(".ec-desc"), featured };
      const del = card.querySelector(".ec-img-del");
      if (del && del.checked) patch.image_url = "";
      if (featured) for (const o of state.competitions.filter(o => o.id !== c.id && o.featured)) await run(db.updateCompetition(o.id, { featured: false }), "Mise en avant non modifiée");
      if (await run(db.updateCompetition(c.id, patch), "Compétition non enregistrée")) {
        toast(patch.status === "terminee" && c.status !== "terminee" ? "Compétition archivée : elle reste consultable dans les Archives" : "Compétition enregistrée", "success");
        refreshCompetitions(main);
      }
    };
    const delBtn = card.querySelector(".ec-del");
    if (delBtn) delBtn.onclick = async () => {
      if (!confirm("Supprimer la compétition « " + compName(c) + " » ?")) return;
      if (await run(db.deleteCompetition(c.id), "Compétition non supprimée")) refreshCompetitions(main);
    };

    card.querySelectorAll(".cp-cat[data-cat]").forEach(row => {
      const k = catById(row.dataset.cat);
      bindFormatToggle(row, "kc");
      row.querySelector(".kc-open").onclick = () => { selectCategory(k.id); state.tab = "manage-teams"; renderAll(); window.scrollTo(0, 0); };
      row.querySelector(".kc-save").onclick = async () => {
        const name = row.querySelector(".kc-name").value.trim();
        if (!name) { toast("Le nom de la catégorie est obligatoire", "error"); return; }
        const format = row.querySelector(".kc-format").value;
        if (format !== k.format && (state.data[k.id] || emptyCatData()).matches.length &&
            !confirm("Changer le format d’une catégorie qui a déjà des matchs ? Le classement sera recalculé.")) return;
        const ok = await run(db.updateCategory2(k.id, {
          name, format, theme: row.querySelector(".kc-theme").value,
          qualifiers: Math.min(8, Math.max(1, Number(row.querySelector(".kc-q").value) || 2)),
          edition_label: row.querySelector(".kc-ed").value.trim(),
          ...(state.disciplineReady ? {
            yellow_limit: Math.min(10, Math.max(1, Number(row.querySelector(".kc-yl").value) || 2)),
            yellow_ban: Math.min(10, Math.max(0, Number(row.querySelector(".kc-yb").value) || 0)),
            red_ban: Math.min(20, Math.max(0, Number(row.querySelector(".kc-rb").value) || 0)),
          } : {}),
        }), "Catégorie non enregistrée");
        if (ok) { toast("Catégorie enregistrée", "success"); refreshCompetitions(main); }
      };
      const kd = row.querySelector(".kc-del");
      if (kd) kd.onclick = async () => {
        if (!confirm("Supprimer la catégorie « " + k.name + " » ?")) return;
        if (await run(db.deleteCategory2(k.id), "Catégorie non supprimée")) {
          if (state.competition === k.id) { try { localStorage.removeItem("nsa_cat"); } catch (e) {} }
          refreshCompetitions(main);
        }
      };
    });
    const nr = card.querySelector(".cp-cat-new");
    bindFormatToggle(nr, "ak");
    nr.querySelector(".ak-add").onclick = async () => {
      const name = nr.querySelector(".ak-name").value.trim();
      if (!name) { toast("Indiquez le nom de la catégorie", "error"); return; }
      const id = uniqueId(c.id + "-" + name, x => !!catById(x));
      const ok = await run(db.insertCategory2({
        id, competition_id: c.id, name, format: nr.querySelector(".ak-format").value, theme: nr.querySelector(".ak-theme").value,
        qualifiers: Number(nr.querySelector(".ak-q").value) || 2, sort_order: (catsOf(c.id).length + 1) * 10,
      }), "Catégorie non créée");
      if (ok) { toast("Catégorie ajoutée", "success"); refreshCompetitions(main); }
    };
  });
}

/* ---------------- ÉQUIPEMENTS (Directeur de la logistique) ----------------
   Catégories gérées dans la base. Chaque catégorie se suit :
   - « à l'unité » : un appareil = une fiche (marque, modèle, n° de série, code) ;
   - « par quantité » : un total, des sorties et des retours. */
const EQUIP_CONDITION = { bon: "Bon état", use: "Usé", hs: "Hors service" };
const EQUIP_TRACKING = { unite: "À l'unité (n° de série)", lot: "Par quantité" };
let eqView = { cat: "", q: "", show: "all", movesLimit: 50 };

function slugify(str) {
  return String(str || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || ("cat-" + Date.now());
}
function todayIso() { return new Date().toISOString().slice(0, 10); }
function fmtShortDate(d) { return d ? new Date(d + (d.length === 10 ? "T12:00:00" : "")).toLocaleDateString(loc(), { day: "2-digit", month: "2-digit", year: "numeric" }) : ""; }
/* État d'un équipement à partir de ses mouvements. */
function equipStock(item, moves) {
  let out = 0, lastOut = null;
  moves.filter(m => m.equipment_id === item.id).slice().reverse().forEach(m => {
    out += m.kind === "sortie" ? m.quantity : -m.quantity;
    if (out < 0) out = 0;
    if (m.kind === "sortie") lastOut = m;
  });
  const available = Math.max(0, item.quantity - out);
  const late = out > 0 && lastOut && lastOut.due_at && lastOut.due_at < todayIso();
  return { out, available, holder: out > 0 && lastOut ? lastOut : null, late };
}
/* Prochain code d'inventaire libre pour un préfixe (CAM-001, CAM-002…). */
function nextInventoryCode(prefix, items, offset) {
  if (!prefix) return "";
  let max = 0;
  const re = new RegExp("^" + prefix.replace(/[^A-Za-z0-9]/g, "") + "-(\\d+)$", "i");
  items.forEach(it => { const m = re.exec(it.inventory_code || ""); if (m) max = Math.max(max, Number(m[1])); });
  return prefix.toUpperCase() + "-" + String(max + 1 + (offset || 0)).padStart(3, "0");
}

/* Affiche une photo en grand (clic ou Échap pour fermer). */
function openPhotoViewer(url, caption) {
  const ov = document.createElement("div");
  ov.className = "photo-viewer";
  ov.innerHTML = '<figure><img src="'+esc(url)+'" alt=""/>'+(caption ? '<figcaption>'+esc(caption)+'</figcaption>' : '')+'</figure>' +
    '<button type="button" class="photo-viewer-close" aria-label="Fermer">×</button>';
  const close = () => { ov.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  ov.onclick = (e) => { if (e.target === ov || e.target.classList.contains("photo-viewer-close")) close(); };
  document.addEventListener("keydown", onKey);
  document.body.appendChild(ov);
}

async function renderEquipmentTab(main) {
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("settings",16)+'</span>Équipements</div>' +
    '<p class="desc" style="color:var(--textDim);font-size:13.5px;margin:-8px 0 18px">Inventaire commun à toutes les compétitions. Seuls les cadres le voient.</p>' +
    '<div id="eq-root"><p class="empty-note">Chargement…</p></div>';
  let data;
  try { data = await db.loadEquipment(); }
  catch (e) {
    const msg = /does not exist|relation|schema cache|column/i.test(e.message || "")
      ? "Lancez d’abord les scripts supabase/06_equipements.sql puis supabase/07_equipements_v2.sql dans Supabase."
      : e.message;
    document.getElementById("eq-root").innerHTML = '<div class="panel"><p class="empty-note" style="margin:0">Inventaire indisponible : '+esc(msg)+'</p></div>';
    return;
  }
  const root = document.getElementById("eq-root");
  if (!root) return;
  const { categories, items, moves } = data;
  const catOf = id => categories.find(c => c.id === id) || { id, name: id, tracking: "lot", code_prefix: "" };
  const editable = can("dir_logistique");
  /* Chef des opérations sportives et Coordination : sorties et retours seulement. */
  const canMove = can("dir_logistique", "chef_sport", "coordination");

  /* ----- résumé ----- */
  let unitsOut = 0, late = 0;
  items.forEach(it => { const st = equipStock(it, moves); if (st.out) unitsOut++; if (st.late) late++; });

  /* ----- filtres et recherche ----- */
  const q = eqView.q.trim().toLowerCase();
  const visible = items.filter(it => {
    if (eqView.cat && it.category !== eqView.cat) return false;
    const st = equipStock(it, moves);
    if (eqView.show === "available" && st.available === 0) return false;
    if (eqView.show === "out" && st.out === 0) return false;
    if (eqView.show === "late" && !st.late) return false;
    if (q) {
      const hay = [it.name, it.brand, it.model, it.serial_number, it.inventory_code, it.location, st.holder ? st.holder.who : ""].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const catOptions = (sel, withAll) => (withAll ? '<option value="">Toutes les catégories</option>' : '') +
    categories.map(c => '<option value="'+c.id+'"'+(c.id === sel ? ' selected' : '')+'>'+esc(c.name)+'</option>').join("");

  root.innerHTML =
    '<div class="dash-stats">' +
      '<div class="dash-stat"><b>'+items.length+'</b><span>fiches d’équipement</span></div>' +
      '<div class="dash-stat"><b>'+categories.length+'</b><span>catégories</span></div>' +
      '<div class="dash-stat"><b>'+unitsOut+'</b><span>équipements sortis</span></div>' +
      '<div class="dash-stat'+(late ? ' alert' : '')+'"><b>'+late+'</b><span>retours en retard</span></div>' +
    '</div>' +

    (!editable && canMove ? '<div class="eq-note-info">'+icon("shield",15)+'<span>Vous pouvez enregistrer les <b>sorties</b> et les <b>retours</b> du matériel. Les fiches (ajout, modification, photo, suppression) sont gérées par la Direction de la logistique.</span></div>' : '') +
    (editable ?
    '<div class="panel"><h3>Ajouter un équipement</h3>' +
      '<div class="field-row"><select id="eq-cat" style="flex:1 1 260px">'+catOptions(eqView.cat || (categories[0] && categories[0].id), false)+'</select>' +
        '<input type="text" id="eq-name" placeholder="Désignation (ex. Caméra, Ballon taille 5)" style="flex:2 1 260px"/></div>' +
      '<div class="field-row eq-unit-only"><input type="text" id="eq-brand" placeholder="Marque (ex. Sony)"/><input type="text" id="eq-model" placeholder="Modèle (ex. A7 III)"/>' +
        '<input type="text" id="eq-serial" placeholder="N° de série"/><input type="text" id="eq-code" placeholder="Code inventaire (auto si vide)"/></div>' +
      '<div class="field-row"><input type="number" id="eq-qty" min="1" value="1" style="flex:0 0 150px" title="Quantité"/>' +
        '<input type="text" id="eq-loc" placeholder="Lieu de stockage"/>' +
        '<input type="date" id="eq-date" title="Date d’achat" style="flex:0 0 170px"/>' +
        '<select id="eq-cond" style="flex:0 0 150px">'+Object.keys(EQUIP_CONDITION).map(k => '<option value="'+k+'">'+EQUIP_CONDITION[k]+'</option>').join("")+'</select>' +
        '<label class="btn btn-subtle eq-photo-pick" title="Photo (facultatif)">'+icon("image",15)+' <span id="eq-photo-name">Photo</span><input type="file" id="eq-photo" accept="image/*" hidden/></label>' +
        '<button class="btn btn-primary" id="eq-add">'+icon("plus",15)+' Ajouter</button></div>' +
      '<p class="desc" id="eq-help" style="margin:0"></p>' +
    '</div>' : '') +

    '<div class="panel"><h3>Inventaire</h3>' +
      '<div class="field-row"><input type="text" id="eq-search" placeholder="Rechercher : nom, marque, n° de série, code, personne…" value="'+esc(eqView.q)+'" style="flex:2 1 300px"/>' +
        '<select id="eq-filter-cat">'+catOptions(eqView.cat, true)+'</select>' +
        '<select id="eq-filter-show" style="flex:0 0 190px">' +
          [["all","Tout"],["available","Disponibles"],["out","Sortis"],["late","Retours en retard"]].map(o => '<option value="'+o[0]+'"'+(o[0] === eqView.show ? ' selected' : '')+'>'+o[1]+'</option>').join("") +
        '</select></div>' +
      '<div id="eq-list"></div>' +
    '</div>' +

    '<div class="panel"><div class="eq-hist-head"><h3>Historique des mouvements</h3><button class="btn btn-subtle btn-sm" id="eq-export">Exporter (CSV)</button></div><div id="eq-moves"></div></div>' +

    (editable ?
    '<details class="panel eq-cats"><summary><h3 style="display:inline">Catégories ('+categories.length+')</h3></summary>' +
      '<p class="desc" style="margin-top:12px">« À l’unité » : chaque appareil a sa fiche (caméras, ordinateurs…). « Par quantité » : un stock global (ballons, chasubles…).</p>' +
      '<div class="eq-cat-list">' + categories.map(c => {
        const n = items.filter(it => it.category === c.id).length;
        return '<div class="manage-row" data-cat="'+c.id+'"><div class="left"><b>'+esc(c.name)+'</b><span class="eq-sub">'+esc(EQUIP_TRACKING[c.tracking])+(c.code_prefix ? ' · codes '+esc(c.code_prefix)+'-001' : '')+' · '+n+' fiche(s)</span></div>' +
          (n === 0 ? '<button class="icon-btn danger eq-cat-del" title="Supprimer">'+icon("trash",15)+'</button>' : '') + '</div>';
      }).join("") + '</div>' +
      '<div class="field-row" style="margin-top:12px;margin-bottom:0"><input type="text" id="cat-name" placeholder="Nouvelle catégorie (ex. Drones)" style="flex:2 1 220px"/>' +
        '<select id="cat-tracking" style="flex:1 1 200px">'+Object.keys(EQUIP_TRACKING).map(k => '<option value="'+k+'">'+EQUIP_TRACKING[k]+'</option>').join("")+'</select>' +
        '<input type="text" id="cat-prefix" placeholder="Préfixe (ex. DRO)" maxlength="5" style="flex:0 0 140px"/>' +
        '<button class="btn btn-primary" id="cat-add">'+icon("plus",15)+' Créer</button></div>' +
    '</details>' : '');

  /* ----- formulaire d'ajout : s'adapte au type de catégorie ----- */
  if (editable) {
    const catSel = document.getElementById("eq-cat");
    const syncAdd = () => {
      const c = catOf(catSel.value);
      const unit = c.tracking === "unite";
      root.querySelectorAll(".eq-unit-only").forEach(el => el.style.display = unit ? "flex" : "none");
      const qty = document.getElementById("eq-qty");
      qty.placeholder = unit ? "Nombre d’appareils" : "Quantité";
      qty.title = qty.placeholder;
      document.getElementById("eq-code").placeholder = "Code (auto : " + (nextInventoryCode(c.code_prefix, items) || "aucun") + ")";
      document.getElementById("eq-help").textContent = unit
        ? "Une fiche par appareil. Avec un n° de série, mettez 1. Sans n° de série, vous pouvez créer plusieurs appareils identiques d’un coup : chacun reçoit son code."
        : "Indiquez la quantité totale possédée. Les sorties et retours mettront à jour le disponible.";
    };
    catSel.onchange = syncAdd; syncAdd();
    document.getElementById("eq-photo").onchange = (e) => {
      const f = e.target.files[0];
      document.getElementById("eq-photo-name").textContent = f ? f.name.slice(0, 18) : "Photo";
    };

    document.getElementById("eq-add").onclick = async () => {
      const c = catOf(catSel.value);
      const unit = c.tracking === "unite";
      const name = document.getElementById("eq-name").value.trim();
      if (!name) { toast("Indiquez la désignation", "error"); return; }
      const qty = Math.max(1, Number(document.getElementById("eq-qty").value) || 1);
      const serial = unit ? document.getElementById("eq-serial").value.trim() : "";
      const code = unit ? document.getElementById("eq-code").value.trim().toUpperCase() : "";
      if (unit && (serial || code) && qty > 1) { toast("Avec un n° de série ou un code, créez les appareils un par un", "error"); return; }
      if (unit && qty > 50) { toast("50 appareils au maximum à la fois", "error"); return; }
      const base = {
        name, category: c.id,
        brand: document.getElementById("eq-brand").value.trim(),
        model: unit ? document.getElementById("eq-model").value.trim() : "",
        condition: document.getElementById("eq-cond").value,
        location: document.getElementById("eq-loc").value.trim(),
        purchase_date: document.getElementById("eq-date").value || null,
      };
      const photoFile = document.getElementById("eq-photo").files[0];
      if (photoFile) {
        const url = await uploadImageOrNull(photoFile, "equipment");
        if (!url) return;
        base.photo_url = url;
      }
      const rows = unit
        ? Array.from({ length: qty }, (_, i) => Object.assign({}, base, {
            id: "eq-" + Date.now() + "-" + i, quantity: 1, serial_number: serial,
            inventory_code: code || nextInventoryCode(c.code_prefix, items, i),
          }))
        : [Object.assign({}, base, { id: "eq-" + Date.now(), quantity: qty, serial_number: "", inventory_code: "" })];
      const ok = await run(db.insertEquipment(rows), "Équipement non ajouté");
      if (!ok) return;
      toast(rows.length > 1 ? rows.length + " appareils ajoutés" : "Équipement ajouté", "success");
      eqView.cat = c.id;
      renderEquipmentTab(main);
    };

    document.getElementById("cat-add").onclick = async () => {
      const name = document.getElementById("cat-name").value.trim();
      if (!name) { toast("Indiquez le nom de la catégorie", "error"); return; }
      const prefix = document.getElementById("cat-prefix").value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") ||
        slugify(name).replace(/-/g, "").slice(0, 3).toUpperCase();
      let id = slugify(name);
      if (categories.some(c => c.id === id)) id += "-" + Date.now().toString(36);
      const ok = await run(db.insertCategory({ id, name, tracking: document.getElementById("cat-tracking").value, code_prefix: prefix, sort_order: (categories.length + 1) * 10 }), "Catégorie non créée");
      if (!ok) return;
      toast("Catégorie créée", "success");
      renderEquipmentTab(main);
    };
    root.querySelectorAll(".eq-cat-del").forEach(btn => {
      btn.onclick = async () => {
        const id = btn.closest("[data-cat]").dataset.cat;
        if (!confirm("Supprimer la catégorie « " + catOf(id).name + " » ?")) return;
        const ok = await run(db.deleteCategory(id), "Catégorie non supprimée");
        if (ok) renderEquipmentTab(main);
      };
    });
  }

  /* ----- filtres ----- */
  let searchTimer = null;
  document.getElementById("eq-search").oninput = (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      eqView.q = e.target.value;
      renderEquipmentTab(main).then(() => { const s = document.getElementById("eq-search"); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } });
    }, 350);
  };
  document.getElementById("eq-filter-cat").onchange = (e) => { eqView.cat = e.target.value; eqView.movesLimit = 50; renderEquipmentTab(main); };
  document.getElementById("eq-filter-show").onchange = (e) => { eqView.show = e.target.value; renderEquipmentTab(main); };

  /* ----- inventaire groupé par catégorie ----- */
  const listEl = document.getElementById("eq-list");
  if (!items.length) listEl.innerHTML = '<p class="empty-note">Aucun équipement enregistré.</p>';
  else if (!visible.length) listEl.innerHTML = '<p class="empty-note">Aucun équipement ne correspond à la recherche.</p>';
  else {
    let html = "";
    categories.forEach(c => {
      const group = visible.filter(it => it.category === c.id);
      if (!group.length) return;
      const unit = c.tracking === "unite";
      const outCount = group.filter(it => equipStock(it, moves).out > 0).length;
      html += '<div class="eq-group"><div class="eq-group-head"><b>'+esc(c.name)+'</b><span>'+group.length+' fiche(s)'+(unit && outCount ? ' · '+outCount+' sortie(s)' : '')+'</span></div>' +
        '<table class="staff-table eq-table"><thead><tr>' +
        (unit ? '<th>Code</th><th>Appareil</th><th>N° de série</th><th>Statut</th>' : '<th>Équipement</th><th>Total</th><th>Sortis</th><th>Disponibles</th>') +
        '<th>État</th>'+(canMove ? '<th></th>' : '')+'</tr></thead><tbody>' +
        group.map(it => {
          const st = equipStock(it, moves);
          const status = st.out > 0
            ? '<span class="st-badge'+(st.late ? '' : ' warn')+'">'+(st.late ? 'En retard' : 'Sorti')+'</span><div class="eq-sub">'+esc(st.holder && st.holder.who ? st.holder.who : "")+(st.holder && st.holder.due_at ? ' · retour '+fmtShortDate(st.holder.due_at) : '')+'</div>'
            : '<span class="st-badge on">Disponible</span>';
          const cond = editable
            ? '<select class="eq-cond">'+Object.keys(EQUIP_CONDITION).map(k => '<option value="'+k+'"'+(k === it.condition ? ' selected' : '')+'>'+EQUIP_CONDITION[k]+'</option>').join("")+'</select>'
            : esc(EQUIP_CONDITION[it.condition] || it.condition);
          const actions = canMove
            ? '<td class="eq-actions">' +
                ((unit ? st.out === 0 : st.available > 0) ? '<button class="btn btn-subtle btn-sm eq-out">Sortie</button>' : '') +
                (st.out > 0 ? '<button class="btn btn-subtle btn-sm eq-in">Retour</button>' : '') +
                (editable ? '<button class="icon-btn eq-edit" title="Modifier">'+icon("edit",15)+'</button>' +
                '<button class="icon-btn danger eq-del" title="Supprimer">'+icon("trash",15)+'</button>' : '') + '</td>'
            : '';
          const thumb = it.photo_url
            ? '<button type="button" class="eq-thumb" data-photo="'+esc(it.photo_url)+'" title="Voir la photo"><img src="'+esc(it.photo_url)+'" alt="" loading="lazy"/></button>'
            : '<span class="eq-thumb empty">'+icon("camera",16)+'</span>';
          const desc = '<div class="eq-item">'+thumb+'<div><b>'+esc(it.name)+'</b>' + ((it.brand || it.model) ? '<div class="eq-sub">'+esc([it.brand, it.model].filter(Boolean).join(" "))+'</div>' : '') + (it.location ? '<div class="eq-sub">'+esc(it.location)+'</div>' : '') + '</div></div>';
          return '<tr data-id="'+it.id+'">' +
            (unit
              ? '<td><code class="eq-code">'+esc(it.inventory_code || "—")+'</code></td><td>'+desc+'</td><td>'+esc(it.serial_number || "—")+'</td><td>'+status+'</td>'
              : '<td>'+desc+'</td><td>'+(editable ? '<input type="number" min="0" class="eq-total" value="'+it.quantity+'"/>' : it.quantity)+'</td><td>'+st.out+(st.late ? ' <span class="st-badge">retard</span>' : '')+'</td><td><span class="st-badge'+(st.available > 0 ? ' on' : '')+'">'+st.available+'</span></td>') +
            '<td>'+cond+'</td>' + actions + '</tr>' +
            (canMove ? '<tr class="eq-form-row" data-for="'+it.id+'" style="display:none"><td colspan="6"><div class="field-row" style="margin:0">' +
              (unit ? '' : '<input type="number" min="1" class="eq-mq" placeholder="Quantité" style="flex:0 0 110px"/>') +
              '<input type="text" class="eq-who" placeholder="À qui / pour quel match"/>' +
              '<input type="date" class="eq-due" title="Retour prévu" style="flex:0 0 170px"/>' +
              '<input type="text" class="eq-note" placeholder="Note (facultatif)"/>' +
              '<button class="btn btn-primary btn-sm eq-save">Enregistrer</button></div></td></tr>' : '') +
            (editable ? '<tr class="eq-edit-row" data-edit="'+it.id+'" style="display:none"><td colspan="6">' +
                '<div class="field-row"><input type="text" class="ed-name" value="'+esc(it.name)+'" placeholder="Désignation" style="flex:2 1 220px"/>' +
                  '<input type="text" class="ed-brand" value="'+esc(it.brand || "")+'" placeholder="Marque"/>' +
                  (unit ? '<input type="text" class="ed-model" value="'+esc(it.model || "")+'" placeholder="Modèle"/>' : '') +
                  '<select class="ed-cat">'+categories.filter(c2 => c2.tracking === c.tracking).map(c2 => '<option value="'+c2.id+'"'+(c2.id === it.category ? ' selected' : '')+'>'+esc(c2.name)+'</option>').join("")+'</select></div>' +
                '<div class="field-row" style="margin:0">' +
                  (unit ? '<input type="text" class="ed-serial" value="'+esc(it.serial_number || "")+'" placeholder="N° de série"/>' +
                          '<input type="text" class="ed-code" value="'+esc(it.inventory_code || "")+'" placeholder="Code inventaire"/>' : '') +
                  '<input type="text" class="ed-loc" value="'+esc(it.location || "")+'" placeholder="Lieu de stockage"/>' +
                  '<input type="date" class="ed-date" value="'+(it.purchase_date || "")+'" title="Date d\u2019achat" style="flex:0 0 170px"/>' +
                  '<label class="btn btn-subtle btn-sm eq-photo-pick">'+icon("image",14)+' <span class="ed-photo-name">'+(it.photo_url ? 'Changer la photo' : 'Ajouter une photo')+'</span><input type="file" class="ed-photo" accept="image/*" hidden/></label>' +
                  (it.photo_url ? '<label class="eq-check"><input type="checkbox" class="ed-photo-del"/> Retirer la photo</label>' : '') +
                  '<button class="btn btn-primary btn-sm ed-save">'+icon("check",14)+' Enregistrer</button>' +
                  '<button class="btn btn-ghost btn-sm ed-cancel">Annuler</button></div>' +
              '</td></tr>' : '');
        }).join("") + '</tbody></table></div>';
    });
    listEl.innerHTML = html;
  }

  /* ----- actions sur chaque ligne ----- */
  /* Agrandir une photo */
  listEl.querySelectorAll(".eq-thumb[data-photo]").forEach(b => {
    b.onclick = () => openPhotoViewer(b.dataset.photo, b.closest("tr").querySelector("b").textContent);
  });

  if (canMove) listEl.querySelectorAll("tr[data-id]").forEach(tr => {
    const it = items.find(x => x.id === tr.dataset.id);
    const unit = catOf(it.category).tracking === "unite";
    const st = equipStock(it, moves);
    const formRow = listEl.querySelector('tr[data-for="'+it.id+'"]');
    let kind = null;
    const openForm = (k) => {
      kind = k; formRow.style.display = "";
      const er = listEl.querySelector('tr[data-edit="'+it.id+'"]'); if (er) er.style.display = "none";
      formRow.querySelector(".eq-due").style.display = k === "sortie" ? "" : "none";
      formRow.querySelector(".eq-who").placeholder = k === "sortie" ? "À qui / pour quel match" : "Rendu par";
      formRow.querySelector(".eq-save").textContent = k === "sortie" ? "Enregistrer la sortie" : "Enregistrer le retour";
      const first = formRow.querySelector(".eq-mq") || formRow.querySelector(".eq-who");
      first.focus();
    };
    const outBtn = tr.querySelector(".eq-out"), inBtn = tr.querySelector(".eq-in");
    if (outBtn) outBtn.onclick = () => openForm("sortie");
    if (inBtn) inBtn.onclick = () => openForm("retour");
    formRow.querySelector(".eq-save").onclick = async () => {
      const mq = formRow.querySelector(".eq-mq");
      const qn = unit ? 1 : (Number(mq.value) || 0);
      if (qn <= 0) { toast("Indiquez une quantité", "error"); return; }
      if (kind === "sortie" && qn > st.available) { toast("Seulement " + st.available + " disponible(s)", "error"); return; }
      if (kind === "retour" && qn > st.out) { toast("Seulement " + st.out + " sorti(s)", "error"); return; }
      const who = formRow.querySelector(".eq-who").value.trim();
      if (kind === "sortie" && !who) { toast("Indiquez à qui le matériel est confié", "error"); return; }
      const ok = await run(db.insertMove({
        id: "mv-" + Date.now(), equipment_id: it.id, kind, quantity: qn, who,
        due_at: kind === "sortie" ? (formRow.querySelector(".eq-due").value || null) : null,
        notes: formRow.querySelector(".eq-note").value.trim(),
      }), "Mouvement non enregistré");
      if (!ok) return;
      toast(kind === "sortie" ? "Sortie enregistrée" : "Retour enregistré", "success");
      renderEquipmentTab(main);
    };
    if (!editable) return;
    const totalIn = tr.querySelector(".eq-total");
    if (totalIn) totalIn.onchange = async (e) => {
      const v = Math.max(0, Number(e.target.value) || 0);
      if (v < st.out) { toast(st.out + " sont sortis : le total ne peut pas être plus petit", "error"); e.target.value = it.quantity; return; }
      const ok = await run(db.updateEquipment(it.id, { quantity: v }), "Quantité non modifiée");
      if (ok) renderEquipmentTab(main);
    };
    tr.querySelector(".eq-cond").onchange = async (e) => {
      await run(db.updateEquipment(it.id, { condition: e.target.value }), "État non modifié");
    };
    const editRow = listEl.querySelector('tr[data-edit="'+it.id+'"]');
    tr.querySelector(".eq-edit").onclick = () => {
      formRow.style.display = "none";
      editRow.style.display = editRow.style.display === "none" ? "" : "none";
    };
    editRow.querySelector(".ed-cancel").onclick = () => { editRow.style.display = "none"; };
    const edPhoto = editRow.querySelector(".ed-photo");
    edPhoto.onchange = () => { const f = edPhoto.files[0]; if (f) editRow.querySelector(".ed-photo-name").textContent = f.name.slice(0, 18); };
    editRow.querySelector(".ed-save").onclick = async () => {
      const val = cls => { const el = editRow.querySelector(cls); return el ? el.value.trim() : undefined; };
      const patch = {
        name: val(".ed-name"), brand: val(".ed-brand"), category: val(".ed-cat"),
        location: val(".ed-loc"), purchase_date: val(".ed-date") || null,
      };
      if (!patch.name) { toast("La désignation est obligatoire", "error"); return; }
      if (unit) {
        patch.model = val(".ed-model");
        patch.serial_number = val(".ed-serial");
        patch.inventory_code = (val(".ed-code") || "").toUpperCase();
        const clash = (field, label) => patch[field] && items.some(o => o.id !== it.id && (o[field] || "").toLowerCase() === patch[field].toLowerCase())
          ? label : null;
        const dup = clash("serial_number", "Ce n° de série") || clash("inventory_code", "Ce code d\u2019inventaire");
        if (dup) { toast(dup + " est déjà utilisé par un autre équipement", "error"); return; }
      }
      const delPhoto = editRow.querySelector(".ed-photo-del");
      if (edPhoto.files[0]) {
        const url = await uploadImageOrNull(edPhoto.files[0], "equipment");
        if (!url) return;
        patch.photo_url = url;
      } else if (delPhoto && delPhoto.checked) patch.photo_url = "";
      const ok = await run(db.updateEquipment(it.id, patch), "Équipement non modifié");
      if (!ok) return;
      toast("Équipement modifié", "success");
      renderEquipmentTab(main);
    };
    tr.querySelector(".eq-del").onclick = async () => {
      if (st.out > 0) { toast("Enregistrez d’abord le retour de ce matériel", "error"); return; }
      if (!confirm("Supprimer « " + it.name + (it.inventory_code ? " " + it.inventory_code : "") + " » et son historique ?")) return;
      const ok = await run(db.deleteEquipment(it.id), "Équipement non supprimé");
      if (ok) renderEquipmentTab(main);
    };
  });

  /* ----- historique complet : rien n'est effacé ; il suit les filtres ci-dessus ----- */
  const itemOf = id => items.find(x => x.id === id);
  const filtered = !!(eqView.cat || q);
  const visibleIds = new Set(visible.map(it => it.id));
  const histAll = filtered
    ? moves.filter(m => visibleIds.has(m.equipment_id) || (q && (m.who || "").toLowerCase().includes(q)))
    : moves;
  const shown = histAll.slice(0, eqView.movesLimit);
  const movesEl = document.getElementById("eq-moves");
  movesEl.innerHTML = histAll.length
    ? '<p class="desc">'+histAll.length+' mouvement(s)'+(filtered ? ' pour ce filtre (sur '+moves.length+' au total)' : ' au total')+(shown.length < histAll.length ? ' · '+shown.length+' affichés' : '')+'</p>' +
      '<table class="staff-table"><thead><tr><th>Date</th><th>Mouvement</th><th>Équipement</th><th>Qté</th><th>Personne / match</th><th>Retour prévu</th><th>Note</th></tr></thead><tbody>' +
      shown.map(m => {
        const it = itemOf(m.equipment_id);
        return '<tr><td>'+new Date(m.moved_at).toLocaleString(loc(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })+'</td>' +
          '<td><span class="st-badge'+(m.kind === "retour" ? ' on' : ' warn')+'">'+(m.kind === "sortie" ? "Sortie" : "Retour")+'</span></td>' +
          '<td>'+esc(it ? it.name + (it.inventory_code ? " · " + it.inventory_code : "") : "?")+'</td><td>'+m.quantity+'</td>' +
          '<td>'+esc(m.who || "—")+'</td><td>'+(m.due_at ? fmtShortDate(m.due_at) : "")+'</td><td>'+esc(m.notes || "")+'</td></tr>';
      }).join("") + '</tbody></table>' +
      (shown.length < histAll.length
        ? '<div class="eq-more"><button class="btn btn-subtle btn-sm" id="eq-more">Afficher 50 de plus</button><button class="btn btn-ghost btn-sm" id="eq-all">Tout afficher ('+histAll.length+')</button></div>'
        : '')
    : '<p class="empty-note">Aucun mouvement'+(filtered ? ' pour ce filtre.' : ' pour le moment.')+'</p>';
  const moreBtn = document.getElementById("eq-more"), allBtn = document.getElementById("eq-all");
  if (moreBtn) moreBtn.onclick = () => { eqView.movesLimit += 50; renderEquipmentTab(main); };
  if (allBtn) allBtn.onclick = () => { eqView.movesLimit = histAll.length; renderEquipmentTab(main); };

  /* Export de tout l'historique filtré, pour l'archiver ou l'ouvrir dans Excel. */
  document.getElementById("eq-export").onclick = () => {
    const cell = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const lines = [["Date","Mouvement","Équipement","Code","N° de série","Catégorie","Quantité","Personne / match","Retour prévu","Note"].map(cell).join(";")];
    histAll.forEach(m => {
      const it = itemOf(m.equipment_id) || {};
      lines.push([new Date(m.moved_at).toLocaleString(loc()), m.kind === "sortie" ? "Sortie" : "Retour", it.name || "?", it.inventory_code || "", it.serial_number || "",
        it.category ? catOf(it.category).name : "", m.quantity, m.who || "", m.due_at || "", m.notes || ""].map(cell).join(";"));
    });
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "NSA-mouvements-equipements-" + todayIso() + ".csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}

/* ---------------- PARTENAIRES (Directeur de partenariat) ----------------
   partners : vitrine publique. partner_details et partner_contracts : interne
   (partenariat, comptable, coordination, président, informatique). */
const PARTNER_TIERS = { principal: "Partenaire principal", officiel: "Partenaire officiel", soutien: "Soutien", media: "Partenaire média" };
/* Portées : « toutes les compétitions » ou une catégorie précise (voir scopeLabel). */
const CONTRACT_STATUS = { negociation: "En négociation", signe: "Signé", termine: "Terminé", annule: "Annulé" };
let ptView = { q: "", tier: "", open: null };

function partnerLogoHtml(p, size) {
  return p.logo_url
    ? '<div class="pt-logo" style="width:'+size+'px;height:'+size+'px"><img src="'+p.logo_url+'" alt="'+esc(p.name)+'"/></div>'
    : '<div class="pt-logo empty" style="width:'+size+'px;height:'+size+'px">'+esc(initials(p.name))+'</div>';
}
function daysUntil(d) { return d ? Math.ceil((new Date(d + "T23:59:59") - Date.now()) / 86400000) : null; }
function fmtMoney(n, cur) { return n == null ? "" : Number(n).toLocaleString(loc(), { maximumFractionDigits: 2 }) + " " + cur; }

/* Vitrine publique. */
function renderPartnersTab(main) {
  const list = state.partners.filter(p => p.scope === "ALL" || p.scope === state.competition);
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("users",16)+'</span>'+t("partners")+'</div>' +
    (list.length ? Object.keys(PARTNER_TIERS).map(tier => {
      const g = list.filter(p => p.tier === tier);
      if (!g.length) return "";
      return '<div class="panel"><h3>'+esc(t("tier_" + tier))+'</h3><div class="pt-public-grid'+(tier === "principal" ? " big" : "")+'">' +
        g.map(p => {
          const inner = partnerLogoHtml(p, tier === "principal" ? 96 : 64) + '<div><b>'+esc(p.name)+'</b>'+(p.description ? '<p>'+esc(p.description)+'</p>' : '')+'</div>';
          return p.website ? '<a class="pt-card" href="'+esc(p.website)+'" target="_blank" rel="noopener noreferrer">'+inner+'</a>' : '<div class="pt-card">'+inner+'</div>';
        }).join("") + '</div></div>';
    }).join("") : '<div class="panel"><p class="empty-note" style="margin:0">'+t("no_partners")+'</p></div>');
}

async function renderPartnersAdminTab(main) {
  const editable = can("dir_partenariat");
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("users",16)+'</span>Partenaires</div>' +
    '<div id="pt-root"><p class="empty-note">Chargement…</p></div>';
  let data;
  try { data = await db.loadPartnersAdmin(); }
  catch (e) {
    const msg = /does not exist|relation|schema cache/i.test(e.message || "") ? "Lancez d’abord le script supabase/08_partenaires.sql dans Supabase." : e.message;
    document.getElementById("pt-root").innerHTML = '<div class="panel"><p class="empty-note" style="margin:0">Partenaires indisponibles : '+esc(msg)+'</p></div>';
    return;
  }
  const root = document.getElementById("pt-root");
  if (!root) return;
  const { partners, details, contracts } = data;
  const detOf = id => details.find(d => d.partner_id === id) || { partner_id: id, contact_name: "", contact_role: "", contact_email: "", contact_phone: "", notes: "" };
  const conOf = id => contracts.filter(k => k.partner_id === id);

  /* Résumé : contrats signés en cours, montants par devise, échéances proches. */
  const active = contracts.filter(k => k.status === "signe" && (!k.end_date || daysUntil(k.end_date) >= 0));
  const totals = {};
  active.forEach(k => { if (k.amount != null) totals[k.currency] = (totals[k.currency] || 0) + Number(k.amount); });
  const soon = active.filter(k => k.end_date && daysUntil(k.end_date) <= 30);
  const q = ptView.q.trim().toLowerCase();
  const visibleList = partners.filter(p => (!ptView.tier || p.tier === ptView.tier) &&
    (!q || [p.name, p.description, p.website, detOf(p.id).contact_name].join(" ").toLowerCase().includes(q)));

  root.innerHTML =
    '<div class="dash-stats">' +
      '<div class="dash-stat"><b>'+partners.length+'</b><span>partenaires ('+partners.filter(p => p.visible).length+' affichés sur le site)</span></div>' +
      '<div class="dash-stat"><b>'+active.length+'</b><span>contrats signés en cours</span></div>' +
      '<div class="dash-stat"><b>'+(Object.keys(totals).map(c => fmtMoney(totals[c], c)).join(" + ") || "0")+'</b><span>montant des contrats en cours</span></div>' +
      '<div class="dash-stat'+(soon.length ? ' alert' : '')+'"><b>'+soon.length+'</b><span>contrats qui finissent dans 30 jours</span></div>' +
    '</div>' +
    (editable ?
    '<div class="panel"><h3>Ajouter un partenaire</h3>' +
      '<div class="field-row"><input type="text" id="pt-name" placeholder="Nom du partenaire" style="flex:2 1 240px"/>' +
        '<select id="pt-tier">'+Object.keys(PARTNER_TIERS).map(k => '<option value="'+k+'"'+(k === "officiel" ? " selected" : "")+'>'+PARTNER_TIERS[k]+'</option>').join("")+'</select>' +
        '<select id="pt-scope">'+scopeOptionsHtml("ALL")+'</select></div>' +
      '<div class="field-row"><input type="text" id="pt-site" placeholder="Site web (https://…)"/><input type="text" id="pt-desc" placeholder="Phrase de présentation (facultatif)" style="flex:2 1 260px"/></div>' +
      '<div class="field-row" style="margin:0;align-items:center"><label class="pt-file">Logo <input type="file" id="pt-logo" accept="image/*"/></label>' +
        '<label class="pt-check"><input type="checkbox" id="pt-visible" checked/> Afficher sur le site public</label>' +
        '<button class="btn btn-primary" id="pt-add" style="margin-left:auto">'+icon("plus",15)+' Ajouter</button></div>' +
    '</div>' : '') +
    '<div class="panel"><h3>Liste des partenaires</h3>' +
      '<div class="field-row"><input type="text" id="pt-search" placeholder="Rechercher un partenaire ou un contact…" value="'+esc(ptView.q)+'" style="flex:2 1 300px"/>' +
        '<select id="pt-filter"><option value="">Tous les niveaux</option>'+Object.keys(PARTNER_TIERS).map(k => '<option value="'+k+'"'+(k === ptView.tier ? " selected" : "")+'>'+PARTNER_TIERS[k]+'</option>').join("")+'</select></div>' +
      '<div id="pt-list"></div></div>';

  /* ----- ajout ----- */
  if (editable) document.getElementById("pt-add").onclick = async () => {
    const name = document.getElementById("pt-name").value.trim();
    if (!name) { toast("Indiquez le nom du partenaire", "error"); return; }
    const file = document.getElementById("pt-logo").files[0];
    const logo = file ? await uploadImageOrNull(file, "partners") : null;
    const row = {
      id: "pt-" + Date.now(), name, logo_url: logo,
      tier: document.getElementById("pt-tier").value, scope: document.getElementById("pt-scope").value,
      website: normalizeUrl(document.getElementById("pt-site").value), description: document.getElementById("pt-desc").value.trim(),
      visible: document.getElementById("pt-visible").checked, sort_order: partners.length,
    };
    const ok = await run(db.insertPartner(row), "Partenaire non ajouté");
    if (!ok) return;
    toast("Partenaire ajouté", "success");
    ptView.open = row.id;
    await reloadFromDb();
    renderPartnersAdminTab(main);
  };
  let st = null;
  document.getElementById("pt-search").oninput = (e) => { clearTimeout(st); st = setTimeout(() => { ptView.q = e.target.value; renderPartnersAdminTab(main).then(() => { const s = document.getElementById("pt-search"); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }); }, 350); };
  document.getElementById("pt-filter").onchange = (e) => { ptView.tier = e.target.value; renderPartnersAdminTab(main); };

  /* ----- liste ----- */
  const listEl = document.getElementById("pt-list");
  if (!partners.length) { listEl.innerHTML = '<p class="empty-note">Aucun partenaire enregistré.</p>'; return; }
  if (!visibleList.length) { listEl.innerHTML = '<p class="empty-note">Aucun partenaire ne correspond.</p>'; return; }
  listEl.innerHTML = visibleList.map(p => {
    const ks = conOf(p.id), d = detOf(p.id), open = ptView.open === p.id;
    const next = ks.filter(k => k.status === "signe" && k.end_date).sort((a, b) => a.end_date < b.end_date ? -1 : 1)[0];
    const left = next ? daysUntil(next.end_date) : null;
    return '<div class="pt-row'+(open ? ' open' : '')+'" data-id="'+p.id+'">' +
      '<div class="pt-head">' + partnerLogoHtml(p, 44) +
        '<div class="pt-info"><b>'+esc(p.name)+'</b><span>'+esc(PARTNER_TIERS[p.tier])+' · '+esc(scopeLabel(p.scope))+' · '+ks.length+' contrat(s)' +
          (left != null ? (left < 0 ? ' · <em class="pt-late">contrat terminé</em>' : left <= 30 ? ' · <em class="pt-late">fin dans '+left+' j</em>' : ' · fin le '+fmtShortDate(next.end_date)) : '') + '</span></div>' +
        '<span class="st-badge'+(p.visible ? ' on' : '')+'">'+(p.visible ? 'Sur le site' : 'Masqué')+'</span>' +
        '<button class="btn btn-subtle btn-sm pt-toggle">'+(open ? 'Fermer' : 'Dossier')+'</button>' +
      '</div>' +
      (open ? '<div class="pt-body">' +
        /* fiche publique */
        (editable ?
          '<h4>Fiche publique</h4>' +
          '<div class="field-row"><input type="text" class="f-name" value="'+esc(p.name)+'" style="flex:2 1 220px"/>' +
            '<select class="f-tier">'+Object.keys(PARTNER_TIERS).map(k => '<option value="'+k+'"'+(k === p.tier ? " selected" : "")+'>'+PARTNER_TIERS[k]+'</option>').join("")+'</select>' +
            '<select class="f-scope">'+scopeOptionsHtml(p.scope)+'</select></div>' +
          '<div class="field-row"><input type="text" class="f-site" value="'+esc(p.website)+'" placeholder="Site web"/><input type="text" class="f-desc" value="'+esc(p.description)+'" placeholder="Présentation" style="flex:2 1 260px"/></div>' +
          '<div class="field-row" style="align-items:center"><label class="pt-file">Changer le logo <input type="file" class="f-logo" accept="image/*"/></label>' +
            '<label class="pt-check"><input type="checkbox" class="f-visible"'+(p.visible ? " checked" : "")+'/> Afficher sur le site public</label>' +
            '<button class="btn btn-primary btn-sm f-save" style="margin-left:auto">'+icon("check",14)+' Enregistrer</button>' +
            '<button class="btn btn-danger btn-sm f-del">'+icon("trash",14)+' Supprimer</button></div>'
          : (p.website ? '<p class="desc">Site : '+esc(p.website)+'</p>' : '')) +
        /* contact */
        '<h4>Contact</h4>' +
        (editable
          ? '<div class="field-row"><input type="text" class="c-name" value="'+esc(d.contact_name)+'" placeholder="Nom du contact"/><input type="text" class="c-role" value="'+esc(d.contact_role)+'" placeholder="Fonction"/>' +
              '<input type="email" class="c-email" value="'+esc(d.contact_email)+'" placeholder="E-mail"/><input type="text" class="c-phone" value="'+esc(d.contact_phone)+'" placeholder="Téléphone"/></div>' +
            '<div class="field-row"><input type="text" class="c-notes" value="'+esc(d.notes)+'" placeholder="Notes internes" style="flex:3 1 300px"/><button class="btn btn-subtle btn-sm c-save">Enregistrer le contact</button></div>'
          : '<p class="desc">'+(d.contact_name ? esc(d.contact_name)+(d.contact_role ? ' ('+esc(d.contact_role)+')' : '')+(d.contact_email ? ' · '+esc(d.contact_email) : '')+(d.contact_phone ? ' · '+esc(d.contact_phone) : '') : 'Aucun contact enregistré.')+(d.notes ? '<br/>'+esc(d.notes) : '')+'</p>') +
        /* contrats */
        '<h4>Contrats</h4>' +
        (ks.length ? '<table class="staff-table"><thead><tr><th>Intitulé</th><th>Période</th><th>Montant</th><th>En nature</th><th>Statut</th>'+(editable ? '<th></th>' : '')+'</tr></thead><tbody>' +
          ks.map(k => '<tr data-k="'+k.id+'"><td><b>'+esc(k.title)+'</b>'+(k.notes ? '<div class="eq-sub">'+esc(k.notes)+'</div>' : '')+'</td>' +
            '<td>'+(k.start_date ? fmtShortDate(k.start_date) : '?')+' → '+(k.end_date ? fmtShortDate(k.end_date) : '?')+'</td>' +
            '<td>'+(k.amount != null ? fmtMoney(k.amount, k.currency) : '—')+'</td><td>'+esc(k.in_kind || '—')+'</td>' +
            '<td>'+(editable ? '<select class="k-status">'+Object.keys(CONTRACT_STATUS).map(s2 => '<option value="'+s2+'"'+(s2 === k.status ? " selected" : "")+'>'+CONTRACT_STATUS[s2]+'</option>').join("")+'</select>' : esc(CONTRACT_STATUS[k.status]))+'</td>' +
            (editable ? '<td><button class="icon-btn danger k-del" title="Supprimer">'+icon("trash",15)+'</button></td>' : '')+'</tr>').join("") +
          '</tbody></table>' : '<p class="empty-note">Aucun contrat.</p>') +
        (editable ?
          '<div class="field-row" style="margin-top:12px"><input type="text" class="k-title" placeholder="Intitulé (ex. Sponsoring saison 2026)" style="flex:2 1 240px"/>' +
            '<input type="date" class="k-start" title="Début" style="flex:0 0 165px"/><input type="date" class="k-end" title="Fin" style="flex:0 0 165px"/></div>' +
          '<div class="field-row" style="margin:0"><input type="number" class="k-amount" placeholder="Montant" min="0" step="0.01" style="flex:0 0 140px"/>' +
            '<select class="k-cur" style="flex:0 0 90px"><option>USD</option><option>CDF</option><option>EUR</option></select>' +
            '<input type="text" class="k-kind" placeholder="Apport en nature (facultatif)"/>' +
            '<select class="k-st" style="flex:0 0 160px">'+Object.keys(CONTRACT_STATUS).map(s2 => '<option value="'+s2+'">'+CONTRACT_STATUS[s2]+'</option>').join("")+'</select>' +
            '<input type="text" class="k-notes" placeholder="Note"/>' +
            '<button class="btn btn-primary btn-sm k-add">'+icon("plus",14)+' Ajouter le contrat</button></div>' : '') +
      '</div>' : '') +
    '</div>';
  }).join("");

  listEl.querySelectorAll(".pt-row").forEach(row => {
    const p = partners.find(x => x.id === row.dataset.id);
    row.querySelector(".pt-toggle").onclick = () => { ptView.open = ptView.open === p.id ? null : p.id; renderPartnersAdminTab(main); };
    if (!editable || ptView.open !== p.id) return;
    const v = cls => row.querySelector(cls).value.trim();
    row.querySelector(".f-save").onclick = async () => {
      const patch = { name: v(".f-name"), tier: v(".f-tier"), scope: v(".f-scope"), website: normalizeUrl(v(".f-site")), description: v(".f-desc"), visible: row.querySelector(".f-visible").checked };
      if (!patch.name) { toast("Le nom est obligatoire", "error"); return; }
      const file = row.querySelector(".f-logo").files[0];
      if (file) { const url = await uploadImageOrNull(file, "partners"); if (url) patch.logo_url = url; }
      const ok = await run(db.updatePartner(p.id, patch), "Partenaire non modifié");
      if (!ok) return;
      toast("Fiche enregistrée", "success");
      await reloadFromDb();
      renderPartnersAdminTab(main);
    };
    row.querySelector(".f-del").onclick = async () => {
      if (!confirm("Supprimer " + p.name + ", son contact et ses contrats ?")) return;
      const ok = await run(db.deletePartner(p.id), "Partenaire non supprimé");
      if (!ok) return;
      ptView.open = null;
      await reloadFromDb();
      renderPartnersAdminTab(main);
    };
    row.querySelector(".c-save").onclick = async () => {
      const ok = await run(db.savePartnerDetails({ partner_id: p.id, contact_name: v(".c-name"), contact_role: v(".c-role"), contact_email: v(".c-email"), contact_phone: v(".c-phone"), notes: v(".c-notes") }), "Contact non enregistré");
      if (ok) toast("Contact enregistré", "success");
    };
    row.querySelectorAll("tr[data-k]").forEach(tr => {
      const id = tr.dataset.k;
      tr.querySelector(".k-status").onchange = async (e) => { await run(db.updateContract(id, { status: e.target.value }), "Statut non modifié"); renderPartnersAdminTab(main); };
      tr.querySelector(".k-del").onclick = async () => {
        if (!confirm("Supprimer ce contrat ?")) return;
        const ok = await run(db.deleteContract(id), "Contrat non supprimé");
        if (ok) renderPartnersAdminTab(main);
      };
    });
    row.querySelector(".k-add").onclick = async () => {
      const title = v(".k-title");
      if (!title) { toast("Indiquez l’intitulé du contrat", "error"); return; }
      const start = v(".k-start") || null, end = v(".k-end") || null;
      if (start && end && end < start) { toast("La fin est avant le début", "error"); return; }
      const amount = v(".k-amount");
      const ok = await run(db.insertContract({
        id: "k-" + Date.now(), partner_id: p.id, title, start_date: start, end_date: end,
        amount: amount === "" ? null : Number(amount), currency: v(".k-cur"), in_kind: v(".k-kind"), status: v(".k-st"), notes: v(".k-notes"),
      }), "Contrat non ajouté");
      if (!ok) return;
      toast("Contrat ajouté", "success");
      renderPartnersAdminTab(main);
    };
  });
}
function normalizeUrl(u) {
  u = String(u || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : "https://" + u;
}

/* ---------------- ACTUALITÉS (Ambassadrice) ----------------
   Texte simple (pas de HTML) : les paragraphes sont séparés par une ligne vide.
   Un article peut rester en brouillon, être publié tout de suite ou programmé. */
const NEWS_PAGE = 12;
let newsPublic = { items: [], done: false, loaded: false, openId: null };
let newsAdmin = { q: "", status: "", editId: null };

function newsScopeOk(n) { return n.scope === "ALL" || n.scope === state.competition; }
function newsBodyHtml(text) {
  return String(text || "").split(/\n\s*\n/).map(par => par.trim()).filter(Boolean)
    .map(par => '<p>' + esc(par).replace(/\n/g, "<br/>") + '</p>').join("");
}
function newsDate(iso) { return new Date(iso).toLocaleDateString(loc(), { day: "numeric", month: "long", year: "numeric" }); }

async function loadMorePublicNews() {
  const from = newsPublic.items.length;
  const { data, error } = await sb.from("news").select("*")
    .eq("status", "publie").lte("published_at", new Date().toISOString())
    .order("pinned", { ascending: false }).order("published_at", { ascending: false })
    .range(from, from + NEWS_PAGE * 3 - 1);
  if (error) { console.warn("actualités", error.message); newsPublic.done = true; newsPublic.loaded = true; return; }
  newsPublic.items = newsPublic.items.concat(data);
  newsPublic.done = data.length < NEWS_PAGE * 3;
  newsPublic.loaded = true;
}

async function renderNewsTab(main) {
  if (!newsPublic.loaded) { main.innerHTML = '<p class="empty-note">'+t("loading")+'</p>'; await loadMorePublicNews(); }
  if (state.tab !== "news") return;
  const list = newsPublic.items.filter(newsScopeOk);
  const open = newsPublic.openId && newsPublic.items.find(n => n.id === newsPublic.openId);
  if (open) {
    main.innerHTML =
      '<button class="back-btn" id="news-back">'+icon("chevLeft",16)+' '+t("back_news")+'</button>' +
      '<article class="news-article">' +
        (open.cover_url ? '<img class="news-cover" src="'+open.cover_url+'" alt=""/>' : '') +
        '<div class="news-date">'+newsDate(open.published_at)+'</div>' +
        '<h1>'+esc(open.title)+'</h1>' +
        (open.summary ? '<p class="news-lead">'+esc(open.summary)+'</p>' : '') +
        '<div class="news-body">'+newsBodyHtml(open.body)+'</div>' +
      '</article>';
    document.getElementById("news-back").onclick = () => { newsPublic.openId = null; renderAll(); };
    return;
  }
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("image",16)+'</span>'+t("news")+'</div>' +
    (list.length ? '<div class="news-grid">' + list.map(n =>
      '<button class="news-card'+(n.pinned ? ' pinned' : '')+'" data-id="'+n.id+'">' +
        (n.cover_url ? '<img src="'+n.cover_url+'" alt=""/>' : '<div class="news-noimg">NSA</div>') +
        '<div class="news-card-body"><div class="news-date">'+(n.pinned ? 'À la une · ' : '')+newsDate(n.published_at)+'</div>' +
        '<h3>'+esc(n.title)+'</h3>'+(n.summary ? '<p>'+esc(n.summary)+'</p>' : '')+'</div></button>'
    ).join("") + '</div>' : '<div class="panel"><p class="empty-note" style="margin:0">'+t("no_news")+'</p></div>') +
    (!newsPublic.done ? '<div class="eq-more"><button class="btn btn-subtle" id="news-more">'+t("more_news")+'</button></div>' : '');
  main.querySelectorAll(".news-card").forEach(c => c.onclick = () => { newsPublic.openId = c.dataset.id; renderAll(); window.scrollTo(0, 0); });
  const more = document.getElementById("news-more");
  if (more) more.onclick = async () => { more.disabled = true; await loadMorePublicNews(); renderNewsTab(main); };
}

async function renderNewsAdminTab(main) {
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("image",16)+'</span>Actualités et réseaux</div><div id="na-root"><p class="empty-note">Chargement…</p></div>';
  const { data, error } = await db.listNewsAdmin();
  const root = document.getElementById("na-root");
  if (!root) return;
  if (error) {
    const msg = /does not exist|relation|schema cache/i.test(error.message || "") ? "Lancez d’abord le script supabase/09_actualites.sql dans Supabase." : error.message;
    root.innerHTML = '<div class="panel"><p class="empty-note" style="margin:0">Actualités indisponibles : '+esc(msg)+'</p></div>';
    return;
  }
  const now = new Date().toISOString();
  const stateOf = n => n.status === "brouillon" ? ["Brouillon", ""] : n.published_at > now ? ["Programmé", " warn"] : ["Publié", " on"];
  const editing = newsAdmin.editId ? data.find(n => n.id === newsAdmin.editId) : null;
  const e = editing || { title: "", summary: "", body: "", cover_url: null, scope: "ALL", status: "publie", pinned: false, published_at: null };
  const localDT = iso => { if (!iso) return ""; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const q = newsAdmin.q.trim().toLowerCase();
  const list = data.filter(n => (!newsAdmin.status || stateOf(n)[0] === newsAdmin.status) && (!q || (n.title + " " + n.summary + " " + n.body).toLowerCase().includes(q)));

  root.innerHTML =
    '<div class="dash-stats">' +
      '<div class="dash-stat"><b>'+data.filter(n => stateOf(n)[0] === "Publié").length+'</b><span>articles publiés</span></div>' +
      '<div class="dash-stat"><b>'+data.filter(n => stateOf(n)[0] === "Programmé").length+'</b><span>programmés</span></div>' +
      '<div class="dash-stat"><b>'+data.filter(n => n.status === "brouillon").length+'</b><span>brouillons</span></div>' +
    '</div>' +
    '<div class="panel" id="na-editor"><h3>'+(editing ? 'Modifier l’article' : 'Écrire un article')+'</h3>' +
      '<div class="field-row"><input type="text" id="na-title" placeholder="Titre" value="'+esc(e.title)+'" style="flex:3 1 300px"/>' +
        '<select id="na-scope">'+scopeOptionsHtml(e.scope)+'</select></div>' +
      '<div class="field-row"><input type="text" id="na-summary" placeholder="Résumé en une phrase (affiché sur la carte)" value="'+esc(e.summary)+'" style="flex:1"/></div>' +
      '<textarea id="na-body" rows="9" placeholder="Texte de l’article. Laissez une ligne vide entre deux paragraphes.">'+esc(e.body)+'</textarea>' +
      '<div class="field-row" style="margin-top:12px;align-items:center">' +
        '<label class="pt-file">Image de couverture (16:9) <input type="file" id="na-cover" accept="image/*"/></label>' +
        (e.cover_url ? '<img class="na-thumb" src="'+e.cover_url+'" alt=""/><label class="pt-check"><input type="checkbox" id="na-nocover"/> Retirer l’image</label>' : '') +
      '</div>' +
      '<div class="field-row" style="margin:0;align-items:center">' +
        '<select id="na-status" style="flex:0 0 170px"><option value="publie"'+(e.status === "publie" ? " selected" : "")+'>Publier</option><option value="brouillon"'+(e.status === "brouillon" ? " selected" : "")+'>Brouillon</option></select>' +
        '<input type="datetime-local" id="na-date" value="'+localDT(e.published_at)+'" title="Date de publication (vide = maintenant)" style="flex:0 0 230px"/>' +
        '<label class="pt-check"><input type="checkbox" id="na-pinned"'+(e.pinned ? " checked" : "")+'/> Mettre à la une</label>' +
        '<button class="btn btn-primary" id="na-save" style="margin-left:auto">'+icon("check",15)+' '+(editing ? 'Enregistrer' : 'Enregistrer l’article')+'</button>' +
        (editing ? '<button class="btn btn-ghost" id="na-cancel">Annuler</button>' : '') +
      '</div>' +
      '<p class="desc" style="margin:10px 0 0">Date de publication dans le futur = article programmé : il apparaîtra tout seul à cette date.</p>' +
    '</div>' +
    '<div class="panel"><h3>Articles ('+data.length+')</h3>' +
      '<div class="field-row"><input type="text" id="na-search" placeholder="Rechercher un article…" value="'+esc(newsAdmin.q)+'" style="flex:2 1 300px"/>' +
        '<select id="na-filter"><option value="">Tous</option>'+["Publié","Programmé","Brouillon"].map(s2 => '<option'+(s2 === newsAdmin.status ? " selected" : "")+'>'+s2+'</option>').join("")+'</select></div>' +
      (list.length ? '<div class="na-list">' + list.map(n => {
        const st = stateOf(n);
        return '<div class="manage-row" data-id="'+n.id+'"><div class="left">' +
          (n.cover_url ? '<img class="na-thumb" src="'+n.cover_url+'" alt=""/>' : '<div class="na-thumb empty">NSA</div>') +
          '<div style="min-width:0"><b>'+(n.pinned ? '★ ' : '')+esc(n.title)+'</b><div class="eq-sub">'+newsDate(n.published_at)+' · '+esc(scopeLabel(n.scope))+(n.author_name ? ' · '+esc(n.author_name) : '')+'</div></div></div>' +
          '<div class="eq-actions"><span class="st-badge'+st[1]+'">'+st[0]+'</span><button class="icon-btn na-edit" title="Modifier">'+icon("edit",15)+'</button><button class="icon-btn danger na-del" title="Supprimer">'+icon("trash",15)+'</button></div></div>';
      }).join("") + '</div>' : '<p class="empty-note">Aucun article.</p>') +
    '</div>' +
    '<div class="panel"><h3>Réseaux sociaux</h3><p class="desc">Les icônes apparaissent en bas du site public dès qu’un lien est renseigné.</p>' +
      SOCIALS.map(sn => socialFieldHtml(sn[0], sn[1], state.footer.social[sn[0]] || "")).join("") + '</div>';

  bindSocialFields();
  let st2 = null;
  document.getElementById("na-search").oninput = (ev) => { clearTimeout(st2); st2 = setTimeout(() => { newsAdmin.q = ev.target.value; renderNewsAdminTab(main).then(() => { const s = document.getElementById("na-search"); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }); }, 350); };
  document.getElementById("na-filter").onchange = (ev) => { newsAdmin.status = ev.target.value; renderNewsAdminTab(main); };
  const cancel = document.getElementById("na-cancel");
  if (cancel) cancel.onclick = () => { newsAdmin.editId = null; renderNewsAdminTab(main); };

  document.getElementById("na-save").onclick = async () => {
    const title = document.getElementById("na-title").value.trim();
    if (!title) { toast("Le titre est obligatoire", "error"); return; }
    const btn = document.getElementById("na-save"); btn.disabled = true;
    let cover = e.cover_url || null;
    const noCover = document.getElementById("na-nocover");
    if (noCover && noCover.checked) cover = null;
    const file = document.getElementById("na-cover").files[0];
    if (file) {
      let f = file; try { f = await cropImageTo16x9(file); } catch (err) { console.error("crop", err); }
      const url = await uploadImageOrNull(f, "news");
      if (url) cover = url;
    }
    const dateVal = document.getElementById("na-date").value;
    const row = {
      title, summary: document.getElementById("na-summary").value.trim(), body: document.getElementById("na-body").value,
      cover_url: cover, scope: document.getElementById("na-scope").value, status: document.getElementById("na-status").value,
      pinned: document.getElementById("na-pinned").checked,
      published_at: dateVal ? new Date(dateVal).toISOString() : (editing ? editing.published_at : new Date().toISOString()),
      updated_at: new Date().toISOString(),
    };
    const ok = editing
      ? await run(db.updateNews(editing.id, row), "Article non enregistré")
      : await run(db.insertNews(Object.assign({ id: "n-" + Date.now(), author_name: state.staff.fullName || "" }, row)), "Article non enregistré");
    btn.disabled = false;
    if (!ok) return;
    toast(row.status === "brouillon" ? "Brouillon enregistré" : "Article enregistré", "success");
    newsAdmin.editId = null; newsPublic = { items: [], done: false, loaded: false, openId: null };
    renderNewsAdminTab(main);
  };
  root.querySelectorAll(".na-list .manage-row").forEach(r => {
    const n = data.find(x => x.id === r.dataset.id);
    r.querySelector(".na-edit").onclick = () => { newsAdmin.editId = n.id; renderNewsAdminTab(main).then(() => document.getElementById("na-editor").scrollIntoView({ behavior: "smooth" })); };
    r.querySelector(".na-del").onclick = async () => {
      if (!confirm("Supprimer l’article « " + n.title + " » ?")) return;
      const ok = await run(db.deleteNews(n.id), "Article non supprimé");
      if (!ok) return;
      newsPublic = { items: [], done: false, loaded: false, openId: null };
      renderNewsAdminTab(main);
    };
  });
}

/* ---------------- FINANCES (Comptable) ----------------
   Les montants restent dans leur devise (USD, CDF, EUR) : aucun taux de change
   n'est inventé, chaque total est donné par devise. */
const PAY_METHODS = { especes: "Espèces", mobile_money: "Mobile money", banque: "Banque", autre: "Autre" };
const CURRENCIES = ["USD", "CDF", "EUR"];
let finView = { period: "year", from: "", to: "", kind: "", cat: "", status: "", q: "", limit: 50, editId: null };

function finRange() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (finView.period === "month") return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
  if (finView.period === "year") return [iso(new Date(y, 0, 1)), iso(new Date(y, 11, 31))];
  if (finView.period === "custom") return [finView.from || "0000-01-01", finView.to || "9999-12-31"];
  return ["0000-01-01", "9999-12-31"];
}
function sumByCurrency(list) {
  const t = {}; list.forEach(e => { t[e.currency] = (t[e.currency] || 0) + Number(e.amount); }); return t;
}
function moneyList(t, empty) {
  const keys = CURRENCIES.filter(c => t[c]);
  return keys.length ? keys.map(c => fmtMoney(t[c], c)).join("<br/>") : (empty || "0");
}

async function renderFinanceTab(main) {
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("settings",16)+'</span>Finances</div><div id="fin-root"><p class="empty-note">Chargement…</p></div>';
  let data;
  try { data = await db.loadFinance(); }
  catch (e) {
    const msg = /does not exist|relation|schema cache/i.test(e.message || "") ? "Lancez d’abord le script supabase/10_finances.sql dans Supabase." : e.message;
    document.getElementById("fin-root").innerHTML = '<div class="panel"><p class="empty-note" style="margin:0">Finances indisponibles : '+esc(msg)+'</p></div>';
    return;
  }
  const root = document.getElementById("fin-root");
  if (!root) return;
  const { categories, entries, partners } = data;
  const editable = can("comptable");
  const catOf = id => categories.find(c => c.id === id) || { id, name: id, kind: "depense" };
  const allTeams = COMPS.reduce((a, c) => a.concat(state.data[c].teams.map(t => Object.assign({ comp: c }, t))), []);
  const teamName = id => { const t = allTeams.find(x => x.id === id); return t ? t.name : ""; };
  const partnerName = id => { const p = partners.find(x => x.id === id); return p ? p.name : ""; };

  /* ----- période et filtres ----- */
  const [from, to] = finRange();
  const inPeriod = entries.filter(e => e.entry_date >= from && e.entry_date <= to);
  const paid = inPeriod.filter(e => e.status === "paye");
  const rec = sumByCurrency(paid.filter(e => e.kind === "recette")), dep = sumByCurrency(paid.filter(e => e.kind === "depense"));
  const bal = {}; CURRENCIES.forEach(c => { if (rec[c] || dep[c]) bal[c] = (rec[c] || 0) - (dep[c] || 0); });
  const toReceive = sumByCurrency(entries.filter(e => e.status === "attendu" && e.kind === "recette"));
  const toPay = sumByCurrency(entries.filter(e => e.status === "attendu" && e.kind === "depense"));
  const q = finView.q.trim().toLowerCase();
  const list = inPeriod.filter(e => (!finView.kind || e.kind === finView.kind) && (!finView.cat || e.category_id === finView.cat) &&
    (!finView.status || e.status === finView.status) &&
    (!q || [e.label, e.reference, e.notes, catOf(e.category_id).name, teamName(e.team_id), partnerName(e.partner_id)].join(" ").toLowerCase().includes(q)));
  const shown = list.slice(0, finView.limit);
  const editing = finView.editId ? entries.find(e => e.id === finView.editId) : null;
  const f = editing || { kind: "recette", category_id: "inscriptions", label: "", amount: "", currency: "USD", entry_date: new Date().toISOString().slice(0, 10), status: "paye", payment_method: "especes", reference: "", scope: "ALL", team_id: null, partner_id: null, notes: "" };

  const catOpts = (kind, sel) => categories.filter(c => c.kind === kind).map(c => '<option value="'+c.id+'"'+(c.id === sel ? " selected" : "")+'>'+esc(c.name)+'</option>').join("");
  const periodLabel = { month: "ce mois-ci", year: "cette année", all: "depuis le début", custom: "sur la période choisie" }[finView.period];

  /* Frais d'inscription par équipe (toutes périodes). */
  const insc = {};
  entries.filter(e => e.category_id === "inscriptions" && e.team_id).forEach(e => {
    insc[e.team_id] = insc[e.team_id] || { paid: {}, due: {} };
    const box = e.status === "paye" ? insc[e.team_id].paid : insc[e.team_id].due;
    box[e.currency] = (box[e.currency] || 0) + Number(e.amount);
  });
  const compTeams = cur().teams;

  root.innerHTML =
    '<div class="field-row fin-period"><select id="fin-period" style="flex:0 0 200px">' +
      [["month","Ce mois-ci"],["year","Cette année"],["all","Depuis le début"],["custom","Période choisie"]].map(o => '<option value="'+o[0]+'"'+(o[0] === finView.period ? " selected" : "")+'>'+o[1]+'</option>').join("") + '</select>' +
      (finView.period === "custom" ? '<input type="date" id="fin-from" value="'+esc(finView.from)+'" style="flex:0 0 170px"/><input type="date" id="fin-to" value="'+esc(finView.to)+'" style="flex:0 0 170px"/>' : '') +
      '<span class="desc" style="margin:0;align-self:center">Montants payés '+periodLabel+'. Chaque devise est comptée à part.</span></div>' +
    '<div class="dash-stats">' +
      '<div class="dash-stat"><b class="fin-in">'+moneyList(rec)+'</b><span>recettes encaissées</span></div>' +
      '<div class="dash-stat"><b class="fin-out">'+moneyList(dep)+'</b><span>dépenses payées</span></div>' +
      '<div class="dash-stat"><b>'+moneyList(bal)+'</b><span>solde</span></div>' +
      '<div class="dash-stat'+(Object.keys(toReceive).length || Object.keys(toPay).length ? ' alert' : '')+'"><b>'+moneyList(toReceive)+'</b><span>à recevoir'+(Object.keys(toPay).length ? ' · à payer : '+moneyList(toPay).replace(/<br\/>/g, " + ") : '')+'</span></div>' +
    '</div>' +

    (editable ?
    '<div class="panel" id="fin-editor"><h3>'+(editing ? 'Modifier l’opération' : 'Nouvelle opération')+'</h3>' +
      '<div class="field-row"><select id="fe-kind" style="flex:0 0 150px"><option value="recette"'+(f.kind === "recette" ? " selected" : "")+'>Recette</option><option value="depense"'+(f.kind === "depense" ? " selected" : "")+'>Dépense</option></select>' +
        '<select id="fe-cat" style="flex:1 1 230px">'+catOpts(f.kind, f.category_id)+'</select>' +
        '<input type="text" id="fe-label" placeholder="Libellé (ex. Inscription saison 2026)" value="'+esc(f.label)+'" style="flex:2 1 260px"/></div>' +
      '<div class="field-row"><input type="number" id="fe-amount" min="0" step="0.01" placeholder="Montant" value="'+esc(f.amount)+'" style="flex:0 0 150px"/>' +
        '<select id="fe-cur" style="flex:0 0 90px">'+CURRENCIES.map(c => '<option'+(c === f.currency ? " selected" : "")+'>'+c+'</option>').join("")+'</select>' +
        '<input type="date" id="fe-date" value="'+esc(f.entry_date)+'" style="flex:0 0 170px"/>' +
        '<select id="fe-status" style="flex:0 0 170px"><option value="paye"'+(f.status === "paye" ? " selected" : "")+'>Payé / encaissé</option><option value="attendu"'+(f.status === "attendu" ? " selected" : "")+'>Attendu (pas encore payé)</option></select>' +
        '<select id="fe-method" style="flex:0 0 160px">'+Object.keys(PAY_METHODS).map(k => '<option value="'+k+'"'+(k === f.payment_method ? " selected" : "")+'>'+PAY_METHODS[k]+'</option>').join("")+'</select>' +
        '<input type="text" id="fe-ref" placeholder="N° reçu / facture" value="'+esc(f.reference)+'"/></div>' +
      '<div class="field-row" style="margin:0"><select id="fe-team"><option value="">Équipe (facultatif)</option>' +
          COMPS.filter(c => state.data[c] && state.data[c].teams.length).map(c => '<optgroup label="'+esc(compFullLabel(c))+'">'+state.data[c].teams.map(t => '<option value="'+t.id+'"'+(t.id === f.team_id ? " selected" : "")+'>'+esc(t.name)+'</option>').join("")+'</optgroup>').join("") + '</select>' +
        '<select id="fe-partner"><option value="">Partenaire (facultatif)</option>'+partners.map(p => '<option value="'+p.id+'"'+(p.id === f.partner_id ? " selected" : "")+'>'+esc(p.name)+'</option>').join("")+'</select>' +
        '<select id="fe-scope">'+scopeOptionsHtml(f.scope)+'</select>' +
        '<input type="text" id="fe-notes" placeholder="Note" value="'+esc(f.notes)+'"/>' +
        '<button class="btn btn-primary" id="fe-save">'+icon("check",15)+' Enregistrer</button>' +
        (editing ? '<button class="btn btn-ghost" id="fe-cancel">Annuler</button>' : '') + '</div>' +
    '</div>' : '') +

    '<div class="panel"><div class="eq-hist-head"><h3>Opérations ('+list.length+')</h3><button class="btn btn-subtle btn-sm" id="fin-export">Exporter (CSV)</button></div>' +
      '<div class="field-row"><input type="text" id="fin-q" placeholder="Rechercher : libellé, n° de reçu, équipe, partenaire…" value="'+esc(finView.q)+'" style="flex:2 1 280px"/>' +
        '<select id="fin-kind"><option value="">Recettes et dépenses</option><option value="recette"'+(finView.kind === "recette" ? " selected" : "")+'>Recettes</option><option value="depense"'+(finView.kind === "depense" ? " selected" : "")+'>Dépenses</option></select>' +
        '<select id="fin-cat"><option value="">Toutes les catégories</option>'+categories.map(c => '<option value="'+c.id+'"'+(c.id === finView.cat ? " selected" : "")+'>'+esc(c.name)+'</option>').join("")+'</select>' +
        '<select id="fin-status"><option value="">Tous les statuts</option><option value="paye"'+(finView.status === "paye" ? " selected" : "")+'>Payé</option><option value="attendu"'+(finView.status === "attendu" ? " selected" : "")+'>Attendu</option></select></div>' +
      (shown.length ? '<table class="staff-table fin-table"><thead><tr><th>Date</th><th>Opération</th><th>Catégorie</th><th>Lié à</th><th>Paiement</th><th style="text-align:right">Montant</th><th>Statut</th>'+(editable ? '<th></th>' : '')+'</tr></thead><tbody>' +
        shown.map(e => '<tr data-id="'+e.id+'"><td>'+fmtShortDate(e.entry_date)+'</td>' +
          '<td><b>'+esc(e.label || catOf(e.category_id).name)+'</b>'+(e.notes ? '<div class="eq-sub">'+esc(e.notes)+'</div>' : '')+'</td>' +
          '<td>'+esc(catOf(e.category_id).name)+'</td>' +
          '<td>'+esc([teamName(e.team_id), partnerName(e.partner_id)].filter(Boolean).join(" · ") || "—")+'</td>' +
          '<td>'+esc(PAY_METHODS[e.payment_method])+(e.reference ? '<div class="eq-sub">'+esc(e.reference)+'</div>' : '')+'</td>' +
          '<td style="text-align:right" class="'+(e.kind === "recette" ? "fin-in" : "fin-out")+'"><b>'+(e.kind === "recette" ? "+ " : "− ")+fmtMoney(e.amount, e.currency)+'</b></td>' +
          '<td>'+(e.status === "paye" ? '<span class="st-badge on">Payé</span>' : '<span class="st-badge warn">Attendu</span>'+(editable ? ' <button class="btn btn-subtle btn-sm fe-paid">Marquer payé</button>' : ''))+'</td>' +
          (editable ? '<td class="eq-actions"><button class="icon-btn fe-edit" title="Modifier">'+icon("edit",15)+'</button><button class="icon-btn danger fe-del" title="Supprimer">'+icon("trash",15)+'</button></td>' : '') + '</tr>').join("") +
        '</tbody></table>' +
        (shown.length < list.length ? '<div class="eq-more"><button class="btn btn-subtle btn-sm" id="fin-more">Afficher 50 de plus</button><button class="btn btn-ghost btn-sm" id="fin-all">Tout afficher ('+list.length+')</button></div>' : '')
        : '<p class="empty-note">Aucune opération '+periodLabel+'.</p>') +
    '</div>' +

    '<div class="fin-two">' +
      '<div class="panel"><h3>Par catégorie ('+periodLabel+')</h3>' +
        (paid.length ? '<table class="staff-table"><tbody>' + categories.map(c => {
          const t = sumByCurrency(paid.filter(e => e.category_id === c.id));
          return Object.keys(t).length ? '<tr><td>'+esc(c.name)+'</td><td style="text-align:right" class="'+(c.kind === "recette" ? "fin-in" : "fin-out")+'">'+moneyList(t)+'</td></tr>' : '';
        }).join("") + '</tbody></table>' : '<p class="empty-note">Rien à afficher.</p>') + '</div>' +
      '<div class="panel"><h3>Frais d’inscription · '+esc(compLabel())+'</h3>' +
        (compTeams.length ? '<table class="staff-table"><tbody>' + compTeams.map(t => {
          const s2 = insc[t.id];
          return '<tr><td>'+esc(t.name)+'</td><td style="text-align:right">' +
            (s2 && Object.keys(s2.paid).length ? '<span class="st-badge on">'+moneyList(s2.paid).replace(/<br\/>/g, " + ")+'</span>' : '<span class="st-badge">Non payé</span>') +
            (s2 && Object.keys(s2.due).length ? ' <span class="st-badge warn">attendu '+moneyList(s2.due).replace(/<br\/>/g, " + ")+'</span>' : '') + '</td></tr>';
        }).join("") + '</tbody></table>' : '<p class="empty-note">Aucune équipe.</p>') +
      '</div>' +
    '</div>' +

    (editable ?
    '<details class="panel eq-cats"><summary><h3 style="display:inline">Catégories ('+categories.length+')</h3></summary>' +
      '<div class="eq-cat-list" style="margin-top:12px">' + categories.map(c => {
        const n = entries.filter(e => e.category_id === c.id).length;
        return '<div class="manage-row" data-cat="'+c.id+'"><div class="left"><b>'+esc(c.name)+'</b><span class="eq-sub">'+(c.kind === "recette" ? "Recette" : "Dépense")+' · '+n+' opération(s)</span></div>' +
          (n === 0 ? '<button class="icon-btn danger fc-del" title="Supprimer">'+icon("trash",15)+'</button>' : '') + '</div>';
      }).join("") + '</div>' +
      '<div class="field-row" style="margin:12px 0 0"><input type="text" id="fc-name" placeholder="Nouvelle catégorie" style="flex:2 1 240px"/>' +
        '<select id="fc-kind" style="flex:0 0 150px"><option value="recette">Recette</option><option value="depense">Dépense</option></select>' +
        '<button class="btn btn-primary" id="fc-add">'+icon("plus",15)+' Créer</button></div>' +
    '</details>' : '');

  /* ----- filtres ----- */
  const rerender = () => renderFinanceTab(main);
  document.getElementById("fin-period").onchange = (e) => { finView.period = e.target.value; finView.limit = 50; rerender(); };
  const fFrom = document.getElementById("fin-from"), fTo = document.getElementById("fin-to");
  if (fFrom) fFrom.onchange = (e) => { finView.from = e.target.value; rerender(); };
  if (fTo) fTo.onchange = (e) => { finView.to = e.target.value; rerender(); };
  ["kind","cat","status"].forEach(k => { document.getElementById("fin-" + k).onchange = (e) => { finView[k] = e.target.value; finView.limit = 50; rerender(); }; });
  let tq = null;
  document.getElementById("fin-q").oninput = (e) => { clearTimeout(tq); tq = setTimeout(() => { finView.q = e.target.value; rerender().then(() => { const s = document.getElementById("fin-q"); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }); }, 350); };
  const more = document.getElementById("fin-more"), all = document.getElementById("fin-all");
  if (more) more.onclick = () => { finView.limit += 50; rerender(); };
  if (all) all.onclick = () => { finView.limit = list.length; rerender(); };

  document.getElementById("fin-export").onclick = () => {
    const cell = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const lines = [["Date","Type","Catégorie","Libellé","Montant","Devise","Statut","Paiement","Référence","Équipe","Partenaire","Compétition","Note"].map(cell).join(";")];
    list.forEach(e => lines.push([e.entry_date, e.kind === "recette" ? "Recette" : "Dépense", catOf(e.category_id).name, e.label,
      String(e.amount).replace(".", ","), e.currency, e.status === "paye" ? "Payé" : "Attendu", PAY_METHODS[e.payment_method], e.reference,
      teamName(e.team_id), partnerName(e.partner_id), scopeLabel(e.scope), e.notes].map(cell).join(";")));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = "NSA-finances-" + from.replace("0000-01-01", "debut") + "-" + to.replace("9999-12-31", "fin") + ".csv";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  if (!editable) return;

  /* ----- saisie ----- */
  document.getElementById("fe-kind").onchange = (e) => { document.getElementById("fe-cat").innerHTML = catOpts(e.target.value, null); };
  const cancel = document.getElementById("fe-cancel");
  if (cancel) cancel.onclick = () => { finView.editId = null; rerender(); };
  document.getElementById("fe-save").onclick = async () => {
    const v = id => document.getElementById(id).value.trim();
    const amount = Number(v("fe-amount"));
    if (!(amount > 0)) { toast("Indiquez un montant supérieur à 0", "error"); return; }
    if (!v("fe-date")) { toast("Indiquez la date", "error"); return; }
    const row = {
      kind: v("fe-kind"), category_id: v("fe-cat"), label: v("fe-label"), amount, currency: v("fe-cur"), entry_date: v("fe-date"),
      status: v("fe-status"), payment_method: v("fe-method"), reference: v("fe-ref"), scope: v("fe-scope"),
      team_id: v("fe-team") || null, partner_id: v("fe-partner") || null, notes: v("fe-notes"),
    };
    const ok = editing
      ? await run(db.updateFinance(editing.id, row), "Opération non enregistrée")
      : await run(db.insertFinance(Object.assign({ id: "fe-" + Date.now() }, row)), "Opération non enregistrée");
    if (!ok) return;
    toast("Opération enregistrée", "success");
    finView.editId = null;
    rerender();
  };
  root.querySelectorAll(".fin-table tr[data-id]").forEach(tr => {
    const e = entries.find(x => x.id === tr.dataset.id);
    const paidBtn = tr.querySelector(".fe-paid");
    if (paidBtn) paidBtn.onclick = async () => { const ok = await run(db.updateFinance(e.id, { status: "paye" }), "Statut non modifié"); if (ok) rerender(); };
    tr.querySelector(".fe-edit").onclick = () => { finView.editId = e.id; rerender().then(() => document.getElementById("fin-editor").scrollIntoView({ behavior: "smooth" })); };
    tr.querySelector(".fe-del").onclick = async () => {
      if (!confirm("Supprimer cette opération de " + fmtMoney(e.amount, e.currency) + " ?")) return;
      const ok = await run(db.deleteFinance(e.id), "Opération non supprimée");
      if (ok) rerender();
    };
  });
  document.getElementById("fc-add").onclick = async () => {
    const name = document.getElementById("fc-name").value.trim();
    if (!name) { toast("Indiquez le nom de la catégorie", "error"); return; }
    let id = slugify(name); if (categories.some(c => c.id === id)) id += "-" + Date.now().toString(36);
    const ok = await run(db.insertFinanceCategory({ id, name, kind: document.getElementById("fc-kind").value, sort_order: 500 + categories.length }), "Catégorie non créée");
    if (ok) rerender();
  };
  root.querySelectorAll(".fc-del").forEach(b => b.onclick = async () => {
    const id = b.closest("[data-cat]").dataset.cat;
    if (!confirm("Supprimer la catégorie « " + catOf(id).name + " » ?")) return;
    const ok = await run(db.deleteFinanceCategory(id), "Catégorie non supprimée");
    if (ok) rerender();
  });
}

/* ---------------- CONTACT ET COORDINATION ----------------
   contact_messages : formulaire public, traité par la Coordination qui peut
   transmettre un message à un poste. announcements : annonces internes. */
const CONTACT_SUBJECTS = { general: "Question générale", inscription: "Inscrire une équipe", partenariat: "Devenir partenaire", presse: "Presse et médias", benevolat: "Bénévolat", autre: "Autre" };
const MSG_STATUS = { nouveau: "Nouveau", en_cours: "En cours", traite: "Traité", archive: "Archivé" };
let msgView = { status: "actifs", subject: "", q: "", open: null, limit: 50 };

/* Formulaire public. */
function renderContactTab(main) {
  const socials = SOCIALS.filter(([k]) => state.footer.social[k]);
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("mapPin",16)+'</span>Contact</div>' +
    '<div class="contact-wrap">' +
      '<div class="panel"><h3>'+t("write_nsa")+'</h3>' +
        '<form id="ct-form">' +
          '<div class="field-row"><input type="text" id="ct-name" placeholder="'+t("f_name")+'" maxlength="120" required/><input type="email" id="ct-email" placeholder="'+t("f_email")+'" maxlength="200" required/></div>' +
          '<div class="field-row"><input type="text" id="ct-phone" placeholder="'+t("f_phone")+'" maxlength="40"/>' +
            '<select id="ct-subject">'+Object.keys(CONTACT_SUBJECTS).map(k => '<option value="'+k+'">'+t("sub_" + k)+'</option>').join("")+'</select></div>' +
          '<textarea id="ct-message" rows="7" maxlength="5000" placeholder="'+t("f_message")+'" required></textarea>' +
          '<input type="text" id="ct-website" tabindex="-1" autocomplete="off" class="ct-hp" aria-hidden="true"/>' +
          '<button type="submit" class="btn btn-primary" id="ct-send" style="margin-top:12px">'+t("f_send")+'</button>' +
        '</form><div id="ct-done" style="display:none"><h3>'+t("f_thanks")+'</h3><p class="desc">'+t("f_thanks2")+'</p></div>' +
      '</div>' +
      '<div class="panel"><h3>'+t("find_us")+'</h3>' +
        (state.footer.address ? '<p class="contact-line">'+icon("mapPin",15)+' '+esc(state.footer.address)+'</p>' : '') +
        (socials.length ? '<div class="social-row" style="justify-content:flex-start;margin-top:14px">'+socials.map(([k]) => '<a class="social-circle" href="'+esc(state.footer.social[k])+'" target="_blank" rel="noopener noreferrer">'+icon(k,17)+'</a>').join("")+'</div>' : '') +
      '</div>' +
    '</div>';
  document.getElementById("ct-form").onsubmit = async (e) => {
    e.preventDefault();
    if (document.getElementById("ct-website").value) return;  /* piège à robots */
    const row = {
      name: document.getElementById("ct-name").value.trim(), email: document.getElementById("ct-email").value.trim(),
      phone: document.getElementById("ct-phone").value.trim(), subject: document.getElementById("ct-subject").value,
      message: document.getElementById("ct-message").value.trim(),
    };
    if (row.message.length < 5) { toast(t("f_short"), "error"); return; }
    const btn = document.getElementById("ct-send"); btn.disabled = true; btn.textContent = t("f_sending");
    const { error } = await sb.from("contact_messages").insert(row);
    btn.disabled = false; btn.textContent = t("f_send");
    if (error) { toast(t("f_error"), "error"); console.error(error); return; }
    document.getElementById("ct-form").style.display = "none";
    document.getElementById("ct-done").style.display = "";
  };
}

/* Messages reçus (Coordination : tous ; autres postes : ceux qui leur sont transmis). */
async function renderMessagesTab(main) {
  const coord = can("coordination");
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("mapPin",16)+'</span>Messages</div><div id="msg-root"><p class="empty-note">Chargement…</p></div>';
  const { data, error } = await db.listMessages();
  const root = document.getElementById("msg-root");
  if (!root) return;
  if (error) {
    const msg = /does not exist|relation|schema cache/i.test(error.message || "") ? "Lancez d’abord le script supabase/11_coordination.sql dans Supabase." : error.message;
    root.innerHTML = '<div class="panel"><p class="empty-note" style="margin:0">Messages indisponibles : '+esc(msg)+'</p></div>'; return;
  }
  const q = msgView.q.trim().toLowerCase();
  const list = data.filter(m => (msgView.status === "actifs" ? (m.status === "nouveau" || m.status === "en_cours") : (!msgView.status || m.status === msgView.status)) &&
    (!msgView.subject || m.subject === msgView.subject) && (!q || [m.name, m.email, m.phone, m.message].join(" ").toLowerCase().includes(q)));
  const shown = list.slice(0, msgView.limit);
  const count = s2 => data.filter(m => m.status === s2).length;
  root.innerHTML =
    '<div class="dash-stats">' +
      '<div class="dash-stat'+(count("nouveau") ? ' alert' : '')+'"><b>'+count("nouveau")+'</b><span>nouveaux</span></div>' +
      '<div class="dash-stat"><b>'+count("en_cours")+'</b><span>en cours</span></div>' +
      '<div class="dash-stat"><b>'+count("traite")+'</b><span>traités</span></div>' +
    '</div>' +
    (!coord ? '<div class="panel"><p class="desc" style="margin:0">Vous voyez les messages que la Coordination a transmis à votre poste.</p></div>' : '') +
    '<div class="panel"><div class="field-row"><input type="text" id="msg-q" placeholder="Rechercher : nom, e-mail, texte…" value="'+esc(msgView.q)+'" style="flex:2 1 260px"/>' +
      '<select id="msg-status">'+[["actifs","À traiter (nouveaux et en cours)"],["","Tous"]].concat(Object.keys(MSG_STATUS).map(k => [k, MSG_STATUS[k]])).map(o => '<option value="'+o[0]+'"'+(o[0] === msgView.status ? " selected" : "")+'>'+o[1]+'</option>').join("")+'</select>' +
      '<select id="msg-subject"><option value="">Tous les sujets</option>'+Object.keys(CONTACT_SUBJECTS).map(k => '<option value="'+k+'"'+(k === msgView.subject ? " selected" : "")+'>'+CONTACT_SUBJECTS[k]+'</option>').join("")+'</select></div>' +
    (shown.length ? shown.map(m => {
      const open = msgView.open === m.id;
      const badge = { nouveau: "", en_cours: " warn", traite: " on", archive: "" }[m.status];
      return '<div class="pt-row'+(open ? ' open' : '')+'" data-id="'+m.id+'"><div class="pt-head msg-head">' +
        '<div class="pt-info"><b>'+esc(m.name)+' <span class="eq-sub" style="display:inline">· '+esc(CONTACT_SUBJECTS[m.subject])+'</span></b>' +
        '<span>'+new Date(m.created_at).toLocaleString(loc(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })+(m.assigned_poste ? ' · transmis à '+esc(posteLabel(m.assigned_poste)) : '')+'</span>' +
        (open ? '' : '<span class="msg-preview">'+esc(m.message.slice(0, 140))+(m.message.length > 140 ? '…' : '')+'</span>') + '</div>' +
        '<span class="st-badge'+badge+'">'+MSG_STATUS[m.status]+'</span></div>' +
        (open ? '<div class="pt-body">' +
          '<p class="msg-text">'+esc(m.message).replace(/\n/g, "<br/>")+'</p>' +
          '<p class="desc">'+esc(m.email)+(m.phone ? ' · '+esc(m.phone) : '')+'</p>' +
          '<div class="field-row"><a class="btn btn-primary btn-sm" href="mailto:'+encodeURIComponent(m.email)+'?subject='+encodeURIComponent("NSA – " + CONTACT_SUBJECTS[m.subject])+'">Répondre par e-mail</a>' +
            '<select class="m-status" style="flex:0 0 160px">'+Object.keys(MSG_STATUS).map(k => '<option value="'+k+'"'+(k === m.status ? " selected" : "")+'>'+MSG_STATUS[k]+'</option>').join("")+'</select>' +
            (coord ? '<select class="m-assign"><option value="">Garder à la Coordination</option>'+Object.keys(POSTES).filter(k => k !== "coordination").map(k => '<option value="'+k+'"'+(k === m.assigned_poste ? " selected" : "")+'>Transmettre : '+esc(POSTES[k])+'</option>').join("")+'</select>' : '') +
          '</div>' +
          '<div class="field-row" style="margin:0"><input type="text" class="m-note" value="'+esc(m.internal_note)+'" placeholder="Note interne (visible par les cadres)" style="flex:3 1 300px"/>' +
            '<button class="btn btn-subtle btn-sm m-save">Enregistrer</button>' +
            (coord ? '<button class="icon-btn danger m-del" title="Supprimer">'+icon("trash",15)+'</button>' : '') + '</div>' +
          (m.handled_by ? '<p class="desc" style="margin:8px 0 0">Dernière action : '+esc(m.handled_by)+'</p>' : '') +
        '</div>' : '') + '</div>';
    }).join("") + (shown.length < list.length ? '<div class="eq-more"><button class="btn btn-subtle btn-sm" id="msg-more">Afficher 50 de plus</button></div>' : '')
    : '<p class="empty-note">Aucun message.</p>') + '</div>';

  const rerender = () => renderMessagesTab(main);
  let tq = null;
  document.getElementById("msg-q").oninput = (e) => { clearTimeout(tq); tq = setTimeout(() => { msgView.q = e.target.value; rerender().then(() => { const s = document.getElementById("msg-q"); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }); }, 350); };
  document.getElementById("msg-status").onchange = (e) => { msgView.status = e.target.value; rerender(); };
  document.getElementById("msg-subject").onchange = (e) => { msgView.subject = e.target.value; rerender(); };
  const more = document.getElementById("msg-more"); if (more) more.onclick = () => { msgView.limit += 50; rerender(); };
  root.querySelectorAll(".pt-row").forEach(r => {
    const m = data.find(x => x.id === r.dataset.id);
    r.querySelector(".pt-head").onclick = async () => {
      msgView.open = msgView.open === m.id ? null : m.id;
      if (msgView.open && m.status === "nouveau") await run(db.updateMessage(m.id, { status: "en_cours", handled_by: handledStamp("ouvert") }), "Statut non modifié");
      rerender();
    };
    if (msgView.open !== m.id) return;
    r.querySelector(".m-save").onclick = async () => {
      const patch = { status: r.querySelector(".m-status").value, internal_note: r.querySelector(".m-note").value.trim(), handled_by: handledStamp("modifié") };
      const assign = r.querySelector(".m-assign");
      if (assign) patch.assigned_poste = assign.value || null;
      const ok = await run(db.updateMessage(m.id, patch), "Message non enregistré");
      if (ok) { toast(patch.assigned_poste && patch.assigned_poste !== m.assigned_poste ? "Message transmis à : " + posteLabel(patch.assigned_poste) : "Message enregistré", "success"); rerender(); }
    };
    const del = r.querySelector(".m-del");
    if (del) del.onclick = async () => {
      if (!confirm("Supprimer définitivement ce message ?")) return;
      const ok = await run(db.deleteMessage(m.id), "Message non supprimé");
      if (ok) { msgView.open = null; rerender(); }
    };
  });
}
function handledStamp(action) {
  return (state.staff.fullName || posteLabel(state.staff.poste)) + " (" + posteLabel(state.staff.poste) + "), " + action + " le " + new Date().toLocaleString(loc(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/* Annonces internes : la Coordination écrit, chaque cadre les voit sur son tableau de bord. */
async function renderAnnouncementsTab(main) {
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("settings",16)+'</span>Annonces aux cadres</div><div id="ann-root"><p class="empty-note">Chargement…</p></div>';
  const { data, error } = await db.listAnnouncements();
  const root = document.getElementById("ann-root");
  if (!root) return;
  if (error) { root.innerHTML = '<div class="panel"><p class="empty-note" style="margin:0">Annonces indisponibles : '+esc(/does not exist|relation|schema cache/i.test(error.message || "") ? "lancez d’abord le script supabase/11_coordination.sql." : error.message)+'</p></div>'; return; }
  root.innerHTML =
    '<div class="panel"><h3>Nouvelle annonce</h3>' +
      '<div class="field-row"><input type="text" id="an-title" placeholder="Titre (ex. Réunion des cadres vendredi 10h)" style="flex:1"/></div>' +
      '<textarea id="an-body" rows="4" placeholder="Détails"></textarea>' +
      '<p class="desc" style="margin:12px 0 6px">Destinataires : ne rien cocher = tous les cadres.</p>' +
      '<div class="an-aud">'+Object.keys(POSTES).map(k => '<label class="pt-check"><input type="checkbox" value="'+k+'"/> '+esc(POSTES[k])+'</label>').join("")+'</div>' +
      '<div class="field-row" style="margin:12px 0 0;align-items:center"><label class="pt-check"><input type="checkbox" id="an-pin"/> Épingler en haut</label>' +
        '<label class="pt-check">Visible jusqu’au <input type="date" id="an-exp"/></label>' +
        '<button class="btn btn-primary" id="an-add" style="margin-left:auto">'+icon("plus",15)+' Publier l’annonce</button></div>' +
    '</div>' +
    '<div class="panel"><h3>Annonces ('+data.length+')</h3>' +
      (data.length ? data.map(a => '<div class="manage-row" data-id="'+a.id+'"><div class="left" style="flex-direction:column;align-items:flex-start;gap:2px"><b>'+(a.pinned ? '★ ' : '')+esc(a.title)+'</b>' +
        '<span class="eq-sub">'+new Date(a.created_at).toLocaleDateString(loc())+(a.author_name ? ' · '+esc(a.author_name) : '')+' · '+(a.audience.length ? a.audience.map(posteLabel).map(esc).join(", ") : 'Tous les cadres')+(a.expires_at ? ' · jusqu’au '+fmtShortDate(a.expires_at) : '')+'</span></div>' +
        '<button class="icon-btn danger an-del" title="Supprimer">'+icon("trash",15)+'</button></div>').join("") : '<p class="empty-note">Aucune annonce.</p>') +
    '</div>';
  document.getElementById("an-add").onclick = async () => {
    const title = document.getElementById("an-title").value.trim();
    if (!title) { toast("Indiquez un titre", "error"); return; }
    const row = {
      id: "an-" + Date.now(), title, body: document.getElementById("an-body").value.trim(),
      audience: Array.from(root.querySelectorAll(".an-aud input:checked")).map(i => i.value),
      pinned: document.getElementById("an-pin").checked, expires_at: document.getElementById("an-exp").value || null,
      author_name: state.staff.fullName || posteLabel(state.staff.poste),
    };
    const ok = await run(db.insertAnnouncement(row), "Annonce non publiée");
    if (ok) { toast("Annonce publiée", "success"); renderAnnouncementsTab(main); }
  };
  root.querySelectorAll(".an-del").forEach(b => b.onclick = async () => {
    if (!confirm("Supprimer cette annonce ?")) return;
    const ok = await run(db.deleteAnnouncement(b.closest("[data-id]").dataset.id), "Annonce non supprimée");
    if (ok) renderAnnouncementsTab(main);
  });
}

/* Bloc « Annonces » et messages en attente, sur le tableau de bord de chaque cadre. */
async function fillDashboardInbox() {
  const box = document.getElementById("dash-inbox");
  if (!box) return;
  const [ann, msgs] = await Promise.all([db.listAnnouncements(), db.listMessages()]);
  if (!document.getElementById("dash-inbox")) return;
  const today = new Date().toISOString().slice(0, 10);
  const anns = ann.error ? [] : ann.data.filter(a => !a.expires_at || a.expires_at >= today).slice(0, 6);
  const pending = msgs.error ? [] : msgs.data.filter(m => m.status === "nouveau" || m.status === "en_cours");
  box.innerHTML =
    (pending.length ? '<button class="dash-card dash-alert" data-tab="messages"><b>'+pending.length+' message(s) à traiter</b><span>'+(can("coordination") ? 'Formulaire de contact du site' : 'Transmis à votre poste par la Coordination')+'</span></button>' : '') +
    (anns.length ? '<h3 class="dash-sub">Annonces</h3><div class="panel dash-ann">' + anns.map(a =>
      '<div class="dash-ann-item"><b>'+(a.pinned ? '★ ' : '')+esc(a.title)+'</b>'+(a.body ? '<p>'+esc(a.body).replace(/\n/g, "<br/>")+'</p>' : '')+'<span class="eq-sub">'+new Date(a.created_at).toLocaleDateString(loc())+(a.author_name ? ' · '+esc(a.author_name) : '')+'</span></div>').join("") + '</div>' : '');
  const btn = box.querySelector(".dash-alert");
  if (btn) btn.onclick = () => { state.tab = "messages"; renderAll(); };
}

/* ---------------- JOURNAL D'ACTIVITÉ (Réseau informatique uniquement) ----------------
   Rempli automatiquement par la base (script 12_journal.sql). */
const LOG_TABLES = {
  teams: "Équipes", players: "Joueurs", ties: "Tableau et scores", sliders: "Slider", settings: "Réglages",
  staff: "Cadres", comptes: "Comptes", auth: "Connexion", matches: "Calendrier", equipment: "Équipements",
  equipment_moves: "Sorties et retours", competitions: "Compétitions", competition_categories: "Catégories de compétition", match_events: "Feuilles de match", player_unavailability: "Indisponibilités", suspension_adjustments: "Décisions de suspension", equipment_categories: "Catégories d'équipement", partners: "Partenaires",
  partner_details: "Contacts partenaires", partner_contracts: "Contrats", news: "Actualités",
  finance_entries: "Finances", finance_categories: "Catégories financières", contact_messages: "Messages", announcements: "Annonces",
};
const LOG_ACTIONS = { ajout: ["Ajout", " on"], modification: ["Modification", " warn"], suppression: ["Suppression", ""], connexion: ["Connexion", " info"], mot_de_passe: ["Mot de passe", " info"] };
const LOG_PAGE = 100;
let logView = { actor: "", table: "", action: "", period: "7", q: "", rows: [], done: false, open: null };

function logSince() {
  if (logView.period === "all") return null;
  return new Date(Date.now() - Number(logView.period) * 86400000).toISOString();
}
function logQuery(from) {
  let q = sb.from("activity_log").select("*").order("at", { ascending: false }).order("id", { ascending: false }).range(from, from + LOG_PAGE - 1);
  const since = logSince();
  if (since) q = q.gte("at", since);
  if (logView.actor) q = q.eq("actor_id", logView.actor);
  if (logView.table) q = q.eq("table_name", logView.table);
  if (logView.action) q = q.eq("action", logView.action);
  if (logView.q.trim()) q = q.ilike("record_label", "%" + logView.q.trim().replace(/[%_]/g, "") + "%");
  return q;
}
function logValue(v) {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
function logChangesHtml(r) {
  const c = r.changes || {};
  const keys = Object.keys(c);
  if (!keys.length) return '<p class="desc" style="margin:0">Aucun détail.</p>';
  if (r.action === "modification") {
    return '<table class="log-diff"><tbody>' + keys.map(k =>
      '<tr><td><code>'+esc(k)+'</code></td><td class="log-old">'+esc(logValue(c[k] && c[k].avant))+'</td><td>→</td><td class="log-new">'+esc(logValue(c[k] && c[k].apres))+'</td></tr>').join("") + '</tbody></table>';
  }
  return '<table class="log-diff"><tbody>' + keys.filter(k => c[k] !== null && c[k] !== "").map(k =>
    '<tr><td><code>'+esc(k)+'</code></td><td colspan="3">'+esc(logValue(c[k]))+'</td></tr>').join("") + '</tbody></table>';
}

async function renderJournalTab(main, keepRows) {
  main.innerHTML = '<div class="section-title"><span class="dot">'+icon("settings",16)+'</span>Journal d’activité</div><div id="log-root"><p class="empty-note">Chargement…</p></div>';
  const staffRes = await db.listStaff();
  if (!keepRows) {
    const r = await logQuery(0);
    if (r.error) {
      const root0 = document.getElementById("log-root");
      if (root0) root0.innerHTML = '<div class="panel"><p class="empty-note" style="margin:0">Journal indisponible : '+esc(/does not exist|relation|schema cache/i.test(r.error.message || "") ? "lancez d’abord le script supabase/12_journal.sql dans Supabase." : r.error.message)+'</p></div>';
      return;
    }
    logView.rows = r.data; logView.done = r.data.length < LOG_PAGE;
  }
  const root = document.getElementById("log-root");
  if (!root) return;
  const staff = staffRes.error ? [] : staffRes.data;
  const rows = logView.rows;
  root.innerHTML =
    '<div class="panel"><p class="desc" style="margin-top:0">Tout ce qui est ajouté, modifié ou supprimé sur le site est noté automatiquement par la base, avec l’auteur et les valeurs avant / après. Personne ne peut modifier ni effacer ce journal. Vous seul (Réseau informatique) le voyez.</p>' +
      '<div class="field-row" style="margin:0">' +
        '<select id="log-period" style="flex:0 0 170px">'+[["1","Aujourd’hui"],["7","7 derniers jours"],["30","30 derniers jours"],["365","12 derniers mois"],["all","Depuis le début"]].map(o => '<option value="'+o[0]+'"'+(o[0] === logView.period ? " selected" : "")+'>'+o[1]+'</option>').join("")+'</select>' +
        '<select id="log-actor"><option value="">Tous les cadres</option>'+staff.map(s2 => '<option value="'+s2.user_id+'"'+(s2.user_id === logView.actor ? " selected" : "")+'>'+esc((s2.full_name || s2.email) + " · " + posteLabel(s2.poste))+'</option>').join("")+'</select>' +
        '<select id="log-table"><option value="">Toutes les sections</option>'+Object.keys(LOG_TABLES).map(k => '<option value="'+k+'"'+(k === logView.table ? " selected" : "")+'>'+esc(LOG_TABLES[k])+'</option>').join("")+'</select>' +
        '<select id="log-action" style="flex:0 0 170px"><option value="">Toutes les actions</option>'+Object.keys(LOG_ACTIONS).map(k => '<option value="'+k+'"'+(k === logView.action ? " selected" : "")+'>'+LOG_ACTIONS[k][0]+'</option>').join("")+'</select>' +
        '<input type="text" id="log-q" placeholder="Élément (nom, titre…)" value="'+esc(logView.q)+'"/>' +
      '</div></div>' +
    '<div class="panel"><div class="eq-hist-head"><h3>'+rows.length+(logView.done ? '' : '+')+' entrée(s)</h3><button class="btn btn-subtle btn-sm" id="log-export">Exporter (CSV)</button></div>' +
      (rows.length ? '<div class="log-list">' + rows.map(r => {
        const a = LOG_ACTIONS[r.action] || [r.action, ""];
        const open = logView.open === r.id;
        return '<div class="log-row'+(open ? ' open' : '')+'" data-id="'+r.id+'"><div class="log-head">' +
          '<span class="log-time">'+new Date(r.at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })+'</span>' +
          '<span class="st-badge'+a[1]+'">'+a[0]+'</span>' +
          '<span class="log-what"><b>'+esc(LOG_TABLES[r.table_name] || r.table_name)+'</b>'+(r.record_label ? ' · '+esc(r.record_label) : (r.record_id ? ' · <code>'+esc(r.record_id)+'</code>' : ''))+'</span>' +
          '<span class="log-who">'+esc(r.actor_name || "Inconnu")+(r.actor_poste ? ' <span class="eq-sub" style="display:inline">('+esc(posteLabel(r.actor_poste))+')</span>' : '')+'</span>' +
        '</div>' + (open ? '<div class="log-body">'+logChangesHtml(r)+'</div>' : '') + '</div>';
      }).join("") + '</div>' : '<p class="empty-note">Aucune activité pour ce filtre.</p>') +
      (!logView.done && rows.length ? '<div class="eq-more"><button class="btn btn-subtle btn-sm" id="log-more">Charger 100 de plus</button></div>' : '') +
    '</div>';

  const reload = () => { logView.open = null; renderJournalTab(main); };
  ["period","actor","table","action"].forEach(k => { document.getElementById("log-" + k).onchange = (e) => { logView[k] = e.target.value; reload(); }; });
  let tq = null;
  document.getElementById("log-q").oninput = (e) => { clearTimeout(tq); tq = setTimeout(() => { logView.q = e.target.value; renderJournalTab(main).then(() => { const s3 = document.getElementById("log-q"); if (s3) { s3.focus(); s3.setSelectionRange(s3.value.length, s3.value.length); } }); }, 400); };
  const more = document.getElementById("log-more");
  if (more) more.onclick = async () => {
    more.disabled = true;
    const r = await logQuery(logView.rows.length);
    if (!r.error) { logView.rows = logView.rows.concat(r.data); logView.done = r.data.length < LOG_PAGE; }
    renderJournalTab(main, true);
  };
  root.querySelectorAll(".log-row .log-head").forEach(h => h.onclick = () => {
    const id = Number(h.parentNode.dataset.id);
    logView.open = logView.open === id ? null : id;
    renderJournalTab(main, true);
  });
  document.getElementById("log-export").onclick = () => {
    const cell = v => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
    const lines = [["Date","Action","Section","Élément","Auteur","Poste","Détails"].map(cell).join(";")];
    rows.forEach(r => lines.push([new Date(r.at).toLocaleString("fr-FR"), (LOG_ACTIONS[r.action] || [r.action])[0], LOG_TABLES[r.table_name] || r.table_name,
      r.record_label || r.record_id, r.actor_name, posteLabel(r.actor_poste), JSON.stringify(r.changes || {})].map(cell).join(";")));
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = "NSA-journal-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}

/* ---------------- FICHE D'ÉQUIPE : BILAN ----------------
   Calculé à partir des scores du tableau : rien à saisir en plus. */
/* ---------------- DISCIPLINE : feuilles de match, cartons, suspensions ----------------
   Seules les feuilles VALIDÉES comptent (buteurs, passeurs, cartons, suspensions). */
const UNAVAIL_REASONS = { blessure: "Blessure", maladie: "Maladie", personnel: "Raison personnelle", autre: "Autre" };
function canEditSheets() { return can("dir_sport", "chef_sport"); }
function findPlayerAny(id) {
  for (const c of COMPS) { const d = state.data[c]; if (!d) continue; for (const tm of d.teams) { const p = tm.players.find(x => x.id === id); if (p) return { player: p, team: tm, cat: c }; } }
  return null;
}
function playerLabel(p) { return p ? ((p.firstName || "") + " " + (p.lastName || "")).trim() : ""; }
function eventsOf(matchId) { return state.events.filter(e => e.matchId === matchId).sort((a, b) => (a.minute == null ? 999 : a.minute) - (b.minute == null ? 999 : b.minute)); }
function validatedEvents(catId) {
  const d = state.data[catId || state.competition];
  if (!d) return [];
  const ok = new Map(d.matches.filter(m => m.sheetValidated).map(m => [m.id, m]));
  return state.events.filter(e => ok.has(e.matchId)).map(e => Object.assign({ match: ok.get(e.matchId) }, e));
}
function sheetScore(m) {
  const ev = eventsOf(m.id).filter(e => e.kind === "but");
  return { a: ev.filter(e => e.teamId === m.teamAId).length, b: ev.filter(e => e.teamId === m.teamBId).length };
}
function matchPlayed(m) { return m.status === "termine" || m.sheetValidated || (m.scoreA != null && m.scoreB != null); }
function todayStr() { return new Date().toISOString().slice(0, 10); }
function unavailableNow(catId) {
  const d = state.data[catId || state.competition];
  if (!d) return [];
  const ids = new Set(); d.teams.forEach(tm => tm.players.forEach(p => ids.add(p.id)));
  const today = todayStr();
  return state.unavail.filter(u => ids.has(u.playerId) && u.start <= today && (!u.end || u.end >= today));
}
/* Suspensions : chaque carton rouge (ou 2 jaunes dans le même match) et chaque
   palier de jaunes cumulés donne des matchs de suspension ; les ajustements du
   Directeur s'ajoutent ou se retranchent. Un match est purgé à chaque match joué
   par l'équipe après la sanction. */
function computeDiscipline(catId) {
  catId = catId || state.competition;
  const d = state.data[catId], cat = catById(catId) || {};
  const out = { players: new Map(), teams: new Map() };
  if (!d) return out;
  const limit = cat.yellowLimit || 2, yBan = cat.yellowBan == null ? 1 : cat.yellowBan, rBan = cat.redBan == null ? 1 : cat.redBan;
  const teamOf = new Map(); d.teams.forEach(tm => tm.players.forEach(p => teamOf.set(p.id, tm)));
  const rec = (pid, tm) => {
    if (!out.players.has(pid)) out.players.set(pid, { playerId: pid, team: tm, yellows: 0, reds: 0, incidents: [], remaining: 0, lastReason: "" });
    return out.players.get(pid);
  };
  const matches = d.matches.filter(m => m.sheetValidated).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  matches.forEach(m => {
    const byPlayer = new Map();
    eventsOf(m.id).forEach(e => {
      if (e.kind === "but") return;
      const t = d.teams.find(x => x.id === e.teamId);
      if (t) { const ft = out.teams.get(t.id) || { team: t, yellows: 0, reds: 0 }; ft[e.kind === "jaune" ? "yellows" : "reds"]++; out.teams.set(t.id, ft); }
      if (!e.playerId) return;
      const x = byPlayer.get(e.playerId) || { y: 0, r: 0 }; if (e.kind === "jaune") x.y++; else x.r++; byPlayer.set(e.playerId, x);
    });
    byPlayer.forEach((x, pid) => {
      const r = rec(pid, teamOf.get(pid) || null);
      r.yellows += x.y; r.reds += x.r;
      if (x.r > 0 || x.y >= 2) { r.incidents.push({ at: m.startsAt, len: rBan, reason: x.r > 0 ? "rouge" : "2jaunes" }); }
      else if (x.y === 1) { r.accY = (r.accY || 0) + 1; if (r.accY % limit === 0 && yBan > 0) r.incidents.push({ at: m.startsAt, len: yBan, reason: "jaunes" }); }
    });
  });
  state.adjust.forEach(a => {
    const tm = teamOf.get(a.playerId); if (!tm) return;
    rec(a.playerId, tm).incidents.push({ at: a.at, len: a.matches, reason: "decision", adjust: a });
  });
  out.players.forEach(r => {
    if (!r.team) return;
    const played = d.matches.filter(m => matchPlayed(m) && (m.teamAId === r.team.id || m.teamBId === r.team.id)).map(m => new Date(m.startsAt).getTime()).sort((a, b) => a - b);
    const inc = r.incidents.slice().sort((a, b) => new Date(a.at) - new Date(b.at));
    let pending = 0, i = 0;
    played.forEach(t => {
      while (i < inc.length && new Date(inc[i].at).getTime() < t) { pending = Math.max(0, pending + inc[i].len); if (inc[i].len > 0) r.lastReason = inc[i].reason; i++; }
      if (pending > 0) pending--;
    });
    while (i < inc.length) { pending = Math.max(0, pending + inc[i].len); if (inc[i].len > 0) r.lastReason = inc[i].reason; i++; }
    r.remaining = pending;
  });
  return out;
}
function suspendedNow(catId) { return Array.from(computeDiscipline(catId).players.values()).filter(r => r.remaining > 0); }
function fairPlay(catId) {
  const d = state.data[catId || state.competition]; if (!d) return [];
  const disc = computeDiscipline(catId);
  return d.teams.map(tm => { const f = disc.teams.get(tm.id) || { yellows: 0, reds: 0 }; return { team: tm, yellows: f.yellows, reds: f.reds, pts: f.yellows + 3 * f.reds }; })
    .filter(r => r.yellows || r.reds || validatedEvents(catId).length)
    .sort((a, b) => a.pts - b.pts || a.reds - b.reds || a.team.name.localeCompare(b.team.name));
}
/* Détail public d'un match : buts et cartons de la feuille validée. */
function matchEventsHtml(m) {
  const ev = eventsOf(m.id);
  if (!ev.length) return "";
  const line = e => {
    const ic = e.kind === "but" ? '<span class="ev-ball"></span>' : '<span class="ev-card '+(e.kind === "jaune" ? "y" : "r")+'"></span>';
    const who = e.playerName || (findPlayerAny(e.playerId) ? playerLabel(findPlayerAny(e.playerId).player) : "?");
    return '<div class="ev-line"><span class="ev-min">'+(e.minute != null ? e.minute + "'" : "")+'</span>'+ic+'<span>'+esc(who)+
      (e.kind === "but" && e.penalty ? ' <small>('+t("ev_pen")+')</small>' : '') +
      (e.kind === "but" && e.assistName ? ' <small>('+t("ev_assist")+' '+esc(e.assistName)+')</small>' : '')+'</span></div>';
  };
  return '<div class="ev-cols"><div>'+ev.filter(e => e.teamId === m.teamAId).map(line).join("")+'</div><div>'+ev.filter(e => e.teamId === m.teamBId).map(line).join("")+'</div></div>';
}

/* Tous les résultats d'une catégorie : manches jouées du tableau, puis matchs
   hors tableau (championnat, groupes, amicaux) dont le score est saisi. */
function categoryResults(catId) {
  const d = state.data[catId || state.competition];
  const out = [];
  if (!d) return out;
  ["round16", "qf", "sf", "final"].forEach(r => d.bracket[r].forEach(tie => {
    const legs = tie.isSingleMatch ? [[tie.leg1, ""]] : [[tie.leg1, "leg1"], [tie.leg2, "leg2"]];
    legs.forEach(([leg, lbl]) => {
      if (legComplete(leg) && tie.teamAId && tie.teamBId)
        out.push({ kind: "tie", round: r, leg: lbl, aId: tie.teamAId, bId: tie.teamBId, sa: Number(leg.scoreA), sb: Number(leg.scoreB) });
    });
  }));
  d.matches.filter(m => !m.tieId && m.scoreA != null && m.scoreB != null && m.status !== "annule" && m.teamAId && m.teamBId)
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .forEach(m => out.push({ kind: "match", match: m, aId: m.teamAId, bId: m.teamBId, sa: Number(m.scoreA), sb: Number(m.scoreB), date: m.startsAt }));
  return out;
}
/* Classement : victoire 3 pts, nul 1, défaite 0 ; à égalité, différence de buts,
   puis buts marqués. Format « groupes » : un classement par groupe, avec les
   matchs hors tableau seulement (le tableau final vient après). */
function computeStandings(catId) {
  catId = catId || state.competition;
  const d = state.data[catId], cat = catById(catId) || {};
  if (!d) return [];
  const fmt = cat.format || "elimination";
  const res = categoryResults(catId).filter(r => fmt !== "groupes" || r.kind === "match");
  const build = teams => {
    const rows = teams.map(tm => ({ team: tm, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] }));
    const by = new Map(rows.map(r => [r.team.id, r]));
    res.forEach(r => {
      const A = by.get(r.aId), B = by.get(r.bId);
      if (!A || !B) return;
      [[A, r.sa, r.sb], [B, r.sb, r.sa]].forEach(([row, f, a]) => {
        row.p++; row.gf += f; row.ga += a;
        if (f > a) { row.w++; row.pts += 3; row.form.push("W"); }
        else if (f === a) { row.d++; row.pts += 1; row.form.push("D"); }
        else { row.l++; row.form.push("L"); }
      });
    });
    rows.sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || x.team.name.localeCompare(y.team.name));
    let rank = 0, prev = null;
    rows.forEach((r, i) => { const k = r.pts + "/" + (r.gf - r.ga) + "/" + r.gf; if (k !== prev) rank = i + 1; prev = k; r.rank = rank; });
    return rows;
  };
  if (fmt === "groupes") {
    const groups = Array.from(new Set(d.teams.map(tm => tm.group || ""))).sort((a, b) => (a === "") - (b === "") || a.localeCompare(b));
    return groups.map(g => ({ group: g, rows: build(d.teams.filter(tm => (tm.group || "") === g)) }));
  }
  return [{ group: null, rows: build(d.teams) }];
}
function teamRank(team) {
  for (const tbl of computeStandings()) {
    const r = tbl.rows.find(x => x.team.id === team.id);
    if (r) return { rank: r.rank, pts: r.pts, played: r.p, group: tbl.group };
  }
  return null;
}
function standingsTableHtml(tbl, qualifiers, compact) {
  const formLetter = { W: t("ts_w1"), D: t("ts_d1"), L: t("ts_l1") }, formCls = { W: "win", D: "draw", L: "loss" };
  return '<table class="st-table'+(compact ? ' compact' : '')+'"><thead><tr><th>#</th><th class="l">'+t("team")+'</th>' +
    '<th title="'+esc(t("ts_played"))+'">'+t("sh_p")+'</th><th>'+t("sh_w")+'</th><th>'+t("sh_d")+'</th><th>'+t("sh_l")+'</th>' +
    '<th class="st-hide-sm">'+t("sh_gf")+'</th><th class="st-hide-sm">'+t("sh_ga")+'</th><th>'+t("sh_gd")+'</th><th>'+t("sh_pts")+'</th>' +
    '<th class="st-hide-sm l">'+t("ts_form")+'</th></tr></thead><tbody>' +
    tbl.rows.map(r => {
      const gd = r.gf - r.ga;
      return '<tr class="'+(qualifiers && r.rank <= qualifiers && r.p ? 'st-q' : '')+'" data-team="'+esc(r.team.id)+'"><td class="st-rk">'+r.rank+'</td>' +
        '<td class="l"><span class="st-team">'+crestHtml(r.team, 26)+'<span>'+esc(r.team.name)+'</span></span></td>' +
        '<td>'+r.p+'</td><td>'+r.w+'</td><td>'+r.d+'</td><td>'+r.l+'</td>' +
        '<td class="st-hide-sm">'+r.gf+'</td><td class="st-hide-sm">'+r.ga+'</td><td>'+(gd > 0 ? '+' : '')+gd+'</td><td class="st-pts">'+r.pts+'</td>' +
        '<td class="st-hide-sm l"><span class="ts-form">'+r.form.slice(-5).map(f => '<i class="'+formCls[f]+'">'+formLetter[f]+'</i>').join("")+'</span></td></tr>';
    }).join("") + '</tbody></table>';
}
function renderStandingsTab(main) {
  const cat = curCat(), tables = computeStandings();
  const any = tables.some(tbl => tbl.rows.some(r => r.p));
  const q = cat.format === "groupes" ? cat.qualifiers : 0;
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("trophy",16)+'</span>'+esc(compLabel())+' \u00b7 '+t("tab_standings")+'</div>' +
    (!tables.length || !tables.some(tbl => tbl.rows.length) ? '<div class="panel"><p class="empty-note" style="margin:0">'+t("st_no_team")+'</p></div>' :
      tables.map(tbl => '<div class="panel st-panel">' +
        (tbl.group !== null ? '<h3>'+(tbl.group ? t("group")+' '+esc(tbl.group) : t("no_group"))+'</h3>' : '') +
        '<div class="st-scroll">'+standingsTableHtml(tbl, q && tbl.group ? q : 0)+'</div></div>').join("")) +
    (!any && tables.length ? '<p class="desc" style="margin-top:-6px">'+t("st_no_result")+'</p>' : '') +
    '<p class="st-legend">'+t("st_legend")+(q ? ' '+t("st_legend_q").replace("{n}", q) : '')+
      (cat.format === "elimination" ? ' '+t("st_legend_ko") : '')+'</p>';
  main.querySelectorAll("tr[data-team]").forEach(tr => tr.onclick = () => { state.tab = "teams"; state.selectedTeamId = tr.dataset.team; renderAll(); window.scrollTo(0, 0); });
}

function renderDisciplineTab(main) {
  const susp = suspendedNow().sort((a, b) => b.remaining - a.remaining);
  const un = unavailableNow();
  const fp = fairPlay();
  const who = pid => { const f = findPlayerAny(pid); return f ? { name: playerLabel(f.player), team: f.team } : { name: "?", team: null }; };
  const reasonTxt = r => r === "rouge" ? t("dc_red") : r === "2jaunes" ? t("dc_2y") : r === "jaunes" ? t("dc_yellows") : t("dc_decision");
  const cat = curCat();
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("shield",16)+'</span>'+esc(compLabel())+' · '+t("tab_discipline")+'</div>' +
    '<div class="dc-grid">' +
      '<div class="panel"><h3>'+t("dc_suspended")+'</h3>' +
        (susp.length ? susp.map(r => { const w = who(r.playerId); return '<div class="dc-row">'+
            (r.reds ? '<span class="ev-card r"></span>' : '<span class="ev-card y"></span><span class="ev-card y"></span>') +
            '<span class="dc-name"><b>'+esc(w.name)+'</b><small>'+esc(w.team ? w.team.name : "")+' · '+esc(reasonTxt(r.lastReason))+'</small></span>' +
            '<span class="dc-tag red">'+r.remaining+' '+t(r.remaining > 1 ? "dc_matches" : "dc_match")+'</span></div>'; }).join("")
          : '<p class="empty-note" style="margin:0">'+t("dc_no_susp")+'</p>') +
      '</div>' +
      '<div class="panel"><h3>'+t("dc_unavailable")+'</h3>' +
        (un.length ? un.map(u => { const w = who(u.playerId); return '<div class="dc-row"><span class="dc-name"><b>'+esc(w.name)+'</b><small>'+esc(w.team ? w.team.name : "")+'</small></span>' +
            '<span class="dc-tag amber">'+(u.end ? t("dc_back") + ' ' + fmtShortDate(u.end) : t("dc_unavail1"))+'</span></div>'; }).join("")
          : '<p class="empty-note" style="margin:0">'+t("dc_no_unavail")+'</p>') +
      '</div>' +
    '</div>' +
    '<div class="panel"><h3>'+t("dc_fairplay")+'</h3>' +
      (fp.length ? '<table class="st-table"><thead><tr><th>#</th><th class="l">'+t("team")+'</th><th><span class="ev-card y"></span></th><th><span class="ev-card r"></span></th><th>'+t("dc_points")+'</th></tr></thead><tbody>' +
        fp.map((r, i) => '<tr data-team="'+esc(r.team.id)+'"><td class="st-rk">'+(i + 1)+'</td><td class="l"><span class="st-team">'+crestHtml(r.team, 26)+'<span>'+esc(r.team.name)+'</span></span></td><td>'+r.yellows+'</td><td>'+r.reds+'</td><td class="st-pts">'+r.pts+'</td></tr>').join("") +
        '</tbody></table>' : '<p class="empty-note" style="margin:0">'+t("dc_no_fp")+'</p>') +
    '</div>' +
    '<p class="st-legend">'+t("dc_legend").replace("{yl}", cat.yellowLimit || 2).replace("{yb}", cat.yellowBan == null ? 1 : cat.yellowBan).replace("{rb}", cat.redBan == null ? 1 : cat.redBan)+'</p>';
  main.querySelectorAll("tr[data-team]").forEach(tr => tr.onclick = () => { state.tab = "teams"; state.selectedTeamId = tr.dataset.team; renderAll(); window.scrollTo(0, 0); });
}

/* Effectif réel (sans les fiches séparées de la liste des buteurs/passeurs). */
function squadOf(team) { return team.players.filter(p => !p.isScorer && !p.isAssister); }

/* Onze de départ : les titulaires cochés, sinon une proposition automatique
   (le premier gardien puis les joueurs dans l'ordre de l'effectif). */
function teamLineup(team) {
  const squad = squadOf(team).slice().sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  /* Titulaires cochés ; s'il en manque, on complète : un gardien d'abord,
     puis les joueurs de champ dans l'ordre de l'effectif. */
  const chosen = squad.filter(p => p.starter).slice(0, 11);
  let starters = chosen.slice();
  if (starters.length < 11) {
    const rest = squad.filter(p => !starters.includes(p));
    const hasGk = starters.some(p => p.position === "Goalkeeper");
    const gk = hasGk ? null : rest.find(p => p.position === "Goalkeeper");
    if (gk) starters.push(gk);
    starters = starters.concat(rest.filter(p => p !== gk && p.position !== "Goalkeeper")).slice(0, 11);
    if (starters.length < 11) starters = starters.concat(squad.filter(p => !starters.includes(p))).slice(0, 11);
  }
  const auto = chosen.length < starters.length;
  const lines = {};
  POSITIONS.forEach(pos => { lines[pos] = starters.filter(p => p.position === pos); });
  const formation = ["Defender", "Midfielder", "Forward"].map(pos => lines[pos].length).filter(n => n > 0).join("-");
  return { starters, subs: squad.filter(p => !starters.includes(p)), lines, formation, auto, chosen: chosen.length };
}
function teamLineupHtml(team) {
  const lu = teamLineup(team);
  const shortName = p => (p.lastName || p.firstName || "").trim();
  const dot = p => '<div class="tc-player"><span class="tc-shirt">'+esc(String(p.number || ""))+'</span><span class="tc-name">'+esc(shortName(p))+'</span></div>';
  const pitch = !lu.starters.length
    ? '<p class="empty-note" style="margin:0">'+t("tc_empty")+'</p>'
    : '<div class="tc-pitch"><div class="tc-lines"><span class="tc-mid"></span><span class="tc-circle"></span><span class="tc-box top"></span><span class="tc-box bottom"></span></div>' +
        ["Forward", "Midfielder", "Defender", "Goalkeeper"].map(pos =>
          lu.lines[pos].length ? '<div class="tc-row">'+lu.lines[pos].map(dot).join("")+'</div>' : '').join("") +
      '</div>';
  return '<div class="tc-wrap"><div class="ts-box tc-pitch-box">' +
      '<div class="tc-head"><h4>'+t("tc_lineup")+'</h4>'+(lu.formation ? '<span class="tc-formation">'+esc(lu.formation)+'</span>' : '')+'</div>' +
      pitch +
      (lu.auto && state.isAdmin ? '<p class="tc-auto">'+(lu.chosen ? t("tc_partial").replace("{n}", lu.chosen) : t("tc_auto"))+'</p>' : '') +
    '</div>' +
    '<div class="ts-box"><h4>'+t("tc_subs")+'</h4>' +
      (lu.subs.length ? lu.subs.map(p => '<div class="tc-sub"><span class="player-num">'+esc(String(p.number || ""))+'</span><span class="tc-sub-name">'+esc(p.firstName+' '+p.lastName)+'</span><span class="tc-sub-pos">'+esc(posLabel(p.position))+'</span></div>').join("")
        : '<p class="empty-note" style="margin:0">'+t("tc_no_subs")+'</p>') +
    '</div></div>';
}

/* Classement des joueurs de l'équipe : effectif + listes officielles des
   buteurs et passeurs, réunis par nom (une personne = une ligne). */
function teamPlayerRanking(team) {
  const norm = p => ((p.firstName || "") + " " + (p.lastName || "")).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const map = new Map();
  const get = p => {
    const k = norm(p) || p.id;
    if (!map.has(k)) map.set(k, { name: (p.firstName + " " + p.lastName).trim(), number: p.number, position: p.position, goals: 0, assists: 0 });
    return map.get(k);
  };
  squadOf(team).forEach(p => { const e = get(p); e.goals = Math.max(e.goals, p.goals || 0); });
  team.players.filter(p => p.isScorer).forEach(p => { const e = get(p); e.goals = Math.max(e.goals, p.goals || 0); });
  team.players.filter(p => p.isAssister).forEach(p => { const e = get(p); e.assists = Math.max(e.assists, p.assists || 0); });
  const rows = Array.from(map.values()).sort((a, b) => b.goals - a.goals || b.assists - a.assists || a.name.localeCompare(b.name));
  let rank = 0, prev = null;
  rows.forEach((r, i) => { const key = r.goals + "/" + r.assists; if (key !== prev) rank = i + 1; prev = key; r.rank = rank; });
  return rows;
}
function teamRankingHtml(team) {
  const rows = teamPlayerRanking(team);
  if (!rows.length) return "";
  const any = rows.some(r => r.goals || r.assists);
  const maxG = Math.max(0, ...rows.map(r => r.goals)), maxA = Math.max(0, ...rows.map(r => r.assists));
  return '<div class="ts-box tc-rank"><h4>'+t("tc_rank")+'</h4>' +
    (!any ? '<p class="empty-note" style="margin:0 0 10px">'+t("tc_no_stats")+'</p>' : '') +
    '<table class="tc-table"><thead><tr><th>#</th><th class="l">'+t("tc_player")+'</th><th class="l tc-hide-sm">'+t("tc_pos")+'</th><th>'+t("tc_goals")+'</th><th>'+t("tc_assists")+'</th><th>'+t("tc_total")+'</th></tr></thead><tbody>' +
    rows.map(r => '<tr><td class="tc-rk">'+r.rank+'</td>' +
      '<td class="l"><span class="tc-num">'+esc(String(r.number || ""))+'</span>'+esc(r.name)+'</td>' +
      '<td class="l tc-hide-sm">'+esc(posLabel(r.position))+'</td>' +
      '<td'+(r.goals && r.goals === maxG ? ' class="tc-top"' : '')+'>'+r.goals+'</td>' +
      '<td'+(r.assists && r.assists === maxA ? ' class="tc-top"' : '')+'>'+r.assists+'</td>' +
      '<td><b>'+(r.goals + r.assists)+'</b></td></tr>').join("") +
    '</tbody></table></div>';
}

function teamStats(team) {
  const st = { played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, results: [], stage: null, status: "none", pens: [] };
  const order = ["round16", "qf", "sf", "final"];
  order.forEach(r => cur().bracket[r].forEach(tie => {
    const side = tie.teamAId === team.id ? "A" : tie.teamBId === team.id ? "B" : null;
    if (!side) return;
    st.stage = r;
    const opp = findTeam(side === "A" ? tie.teamBId : tie.teamAId);
    const legs = tie.isSingleMatch ? [[tie.leg1, ""]] : [[tie.leg1, "leg1"], [tie.leg2, "leg2"]];
    legs.forEach(([leg, lbl]) => {
      if (!legComplete(leg)) return;
      const f = Number(side === "A" ? leg.scoreA : leg.scoreB), a = Number(side === "A" ? leg.scoreB : leg.scoreA);
      st.played++; st.gf += f; st.ga += a;
      if (f > a) st.w++; else if (f === a) st.d++; else st.l++;
      st.results.push({ round: r, leg: lbl, opp, f, a });
    });
    const pA = tie.penalties.scoreA, pB = tie.penalties.scoreB;
    if (tieNeedsPenalties(tie) && pA !== null && pA !== "" && pB !== null && pB !== "") {
      st.pens.push({ round: r, f: Number(side === "A" ? pA : pB), a: Number(side === "A" ? pB : pA), opp });
    }
    const winner = tieWinnerId(tie);
    if (winner && winner !== team.id) st.status = "out";
    else if (winner === team.id) st.status = r === "final" ? "champion" : "qualified";
    else st.status = "running";
  }));
  /* Matchs hors tableau (championnat, groupes) avec score. */
  cur().matches.filter(m => !m.tieId && m.scoreA != null && m.scoreB != null && m.status !== "annule" && (m.teamAId === team.id || m.teamBId === team.id))
    .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .forEach(m => {
      const isA = m.teamAId === team.id;
      const f = Number(isA ? m.scoreA : m.scoreB), a = Number(isA ? m.scoreB : m.scoreA);
      st.played++; st.gf += f; st.ga += a;
      if (f > a) st.w++; else if (f === a) st.d++; else st.l++;
      st.results.push({ round: null, leg: "", label: (team.group && catFormat() === "groupes" ? t("group") + " " + team.group : fmtShortDate(m.startsAt.slice(0, 10))), opp: findTeam(isA ? m.teamBId : m.teamAId), f, a, date: m.startsAt });
    });
  return st;
}
function teamStageLabel(st) {
  if (!st.stage) return hasBracket() ? t("ts_not_in") : t("ts_league");
  const r = t("ts_r_" + st.stage);
  if (st.status === "champion") return t("ts_champion");
  if (st.status === "out") return t("ts_out") + " " + r;
  if (st.status === "qualified") return t("ts_qualified") + " " + r;
  return t("ts_running") + " · " + r;
}
function rankOrd(n) { return LANG === "en" ? n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th","st","nd","rd"][n % 10] || "th") : n + (n === 1 ? "er" : "e"); }
function teamSummaryHtml(team) {
  const st = teamStats(team);
  const rk = teamRank(team);
  const diff = st.gf - st.ga;
  /* Meilleur buteur : liste officielle des buteurs, sinon effectif. */
  const pool = team.players.filter(p => p.isScorer).length ? team.players.filter(p => p.isScorer) : team.players;
  const best = pool.slice().sort((a, b) => (b.goals || 0) - (a.goals || 0))[0];
  const next = cur().matches.filter(m => {
    const mt = matchTeams(m);
    return ((mt.a && mt.a.id === team.id) || (mt.b && mt.b.id === team.id)) && new Date(m.startsAt).getTime() >= Date.now() - 3 * 3600 * 1000 && m.status !== "annule" && m.status !== "termine";
  }).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0];
  const nextMt = next ? matchTeams(next) : null;
  const nextOpp = nextMt ? (nextMt.a && nextMt.a.id === team.id ? nextMt.b : nextMt.a) : null;
  const form = st.results.slice(-5).map(r => r.f > r.a ? ["W", "win"] : r.f === r.a ? ["D", "draw"] : ["L", "loss"]);
  const formLetter = { W: t("ts_w1"), D: t("ts_d1"), L: t("ts_l1") };

  return '<div class="team-summary">' +
    '<div class="ts-badges">' +
      '<span class="ts-stage ts-'+st.status+'">'+esc(teamStageLabel(st))+'</span>' +
      (rk && rk.played ? '<span class="ts-rank">'+(rk.group ? t("group")+' '+esc(rk.group)+' \u00b7 ' : '')+rankOrd(rk.rank)+' \u00b7 '+rk.pts+' '+t("sh_pts").toLowerCase()+'</span>' : '') +
      (form.length ? '<span class="ts-form" title="'+esc(t("ts_form"))+'">'+form.map(f => '<i class="'+f[1]+'">'+formLetter[f[0]]+'</i>').join("")+'</span>' : '') +
    '</div>' +
    '<div class="ts-grid">' +
      '<div class="ts-stat"><b>'+st.played+'</b><span>'+t("ts_played")+'</span></div>' +
      '<div class="ts-stat"><b>'+st.w+'<em>-</em>'+st.d+'<em>-</em>'+st.l+'</b><span>'+t("ts_wdl")+'</span></div>' +
      '<div class="ts-stat"><b class="fin-in">'+st.gf+'</b><span>'+t("ts_gf")+'</span></div>' +
      '<div class="ts-stat"><b class="fin-out">'+st.ga+'</b><span>'+t("ts_ga")+'</span></div>' +
      '<div class="ts-stat"><b>'+(diff > 0 ? "+" : "")+diff+'</b><span>'+t("ts_diff")+'</span></div>' +
      '<div class="ts-stat"><b>'+(st.played ? (st.gf / st.played).toFixed(1).replace(".", LANG === "en" ? "." : ",") : "0")+'</b><span>'+t("ts_avg")+'</span></div>' +
    '</div>' +
    '<div class="ts-cols">' +
      '<div class="ts-box"><h4>'+t("ts_results")+'</h4>' +
        (st.results.length ? st.results.slice().reverse().map(r =>
          '<div class="ts-res"><span class="ts-dot '+(r.f > r.a ? "win" : r.f === r.a ? "draw" : "loss")+'"></span>' +
          '<span class="ts-res-txt">'+esc(r.label || roundLabel(r.round))+(r.leg ? ' · '+t(r.leg) : '')+' · '+esc(r.opp ? r.opp.name : t("tbd"))+'</span><b>'+r.f+' - '+r.a+'</b></div>').join("") +
          st.pens.map(p => '<div class="ts-res"><span class="ts-dot '+(p.f > p.a ? "win" : "loss")+'"></span><span class="ts-res-txt">'+t("ts_pens")+' · '+esc(roundLabel(p.round))+'</span><b>'+p.f+' - '+p.a+'</b></div>').join("")
          : '<p class="empty-note" style="margin:0">'+t("ts_no_match")+'</p>') +
      '</div>' +
      '<div class="ts-box">' +
        '<h4>'+t("ts_next")+'</h4>' +
        (next ? '<p class="ts-next"><b>'+esc(nextOpp ? nextOpp.name : t("tbd"))+'</b><br/>'+esc(new Date(next.startsAt).toLocaleDateString(loc(), { weekday: "long", day: "numeric", month: "long" }))+' · '+fmtTime(next.startsAt)+(next.venue ? ' · '+esc(next.venue) : '')+'</p>'
              : '<p class="empty-note" style="margin:0 0 12px">'+t("ts_no_next")+'</p>') +
        '<h4>'+t("ts_best")+'</h4>' +
        (best && (best.goals || 0) > 0 ? '<p class="ts-next"><b>'+esc(best.firstName+' '+best.lastName)+'</b> · '+best.goals+' '+t("goals_lc")+'</p>' : '<p class="empty-note" style="margin:0">—</p>') +
        (team.institution ? '<h4>'+t("ts_school")+'</h4><p class="ts-next">'+esc(team.institution)+'</p>' : '') +
      '</div>' +
    '</div>' +
  '</div>';
}

/* ---------------- ESPACE CADRES : TABLEAU DE BORD ---------------- */
const TAB_HELP = {
  "competitions-admin": "Créer les compétitions, leurs catégories et leur format ; archiver les éditions terminées.",
  "bracket":       "Saisir les scores et suivre le tableau final.",
  "manage-teams":  "Équipes, joueurs, indisponibilités et suspensions.",
  "sliders-admin": "Photos et messages du slider de l'accueil.",
  "settings":      "Logo, adresse, réseaux sociaux, noms d'édition.",
  "calendar-admin":"Dates, terrains et feuilles de match (buts, passes, cartons).",
  "equipment":     "Inventaire, sorties et retours du matériel.",
  "partners-admin":"Partenaires, contacts et contrats.",
  "news-admin":    "Articles du site et réseaux sociaux.",
  "finance":       "Recettes, dépenses, inscriptions et solde.",
  "messages":      "Formulaire de contact : lire, transmettre, traiter.",
  "announcements": "Annonces internes aux cadres.",
  "journal":       "Qui a fait quoi, et quand, sur tout le site.",
  "staff":         "Comptes des cadres et leurs postes.",
};
/* Outils prévus dans les prochaines étapes, par poste. */
const COMING_SOON = {
  drh:             ["Page publique « Notre équipe »"],
};
function renderDashboardTab(main) {
  const st = state.staff;
  const tabs = STAFF_TABS.filter(t => t[0] !== "dashboard" && t[2]());
  const teams = COMPS.reduce((n, c) => n + state.data[c].teams.length, 0);
  const players = COMPS.reduce((n, c) => n + state.data[c].teams.reduce((m, t) => m + t.players.length, 0), 0);
  let played = 0, total = 0, pending = 0;
  COMPS.forEach(c => ["round16","qf","sf","final"].forEach(r => state.data[c].bracket[r].forEach(tie => {
    total++; if (tieWinnerId(tie)) played++; if (!tie.validated) pending++;
  })));
  const showPending = can("dir_sport", "chef_sport");
  const coming = POSTES_TOTAL.includes(st.poste)
    ? Object.values(COMING_SOON).reduce((a, b) => a.concat(b), [])
    : (COMING_SOON[st.poste] || []);

  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("settings",16)+'</span>Tableau de bord</div>' +
    '<div class="panel dash-hello"><div class="dash-hello-row"><div><h3>Bonjour'+(st.fullName ? ' '+esc(st.fullName) : '')+'</h3>' +
      '<p class="desc">Poste : <b>'+esc(posteLabel(st.poste))+'</b>'+(adminEmail ? ' · '+esc(adminEmail) : '')+'</p></div>' +
      '<button class="btn btn-subtle btn-sm" id="my-pass-btn" type="button">Changer mon mot de passe</button></div>' +
      '<form id="my-pass-form" style="display:none;margin-top:14px">' +
        '<div class="field-row" style="margin:0;align-items:center">' +
          '<input type="password" id="my-pass-1" placeholder="Nouveau mot de passe (8 caractères min.)" autocomplete="new-password" minlength="8" required/>' +
          '<input type="password" id="my-pass-2" placeholder="Confirmer le mot de passe" autocomplete="new-password" minlength="8" required/>' +
          '<button class="btn btn-primary btn-sm" type="submit" id="my-pass-save">Enregistrer</button></div></form></div>' +
    '<div id="dash-inbox"></div>' +
    '<div class="dash-stats">' +
      '<div class="dash-stat"><b>'+teams+'</b><span>équipes</span></div>' +
      '<div class="dash-stat"><b>'+players+'</b><span>joueurs</span></div>' +
      '<div class="dash-stat"><b>'+played+' / '+total+'</b><span>confrontations terminées</span></div>' +
      (showPending ? '<div class="dash-stat'+(pending ? ' alert' : '')+'"><b>'+pending+'</b><span>scores à valider</span></div>' : '') +
    '</div>' +
    (tabs.length ? '<h3 class="dash-sub">Vos espaces</h3><div class="dash-grid">' + tabs.map(t =>
      '<button class="dash-card" data-tab="'+t[0]+'"><b>'+esc(t[1])+'</b><span>'+esc(TAB_HELP[t[0]] || "")+'</span></button>'
    ).join("") + '</div>' : '') +
    (coming.length ? '<h3 class="dash-sub">Bientôt dans votre espace</h3><div class="panel"><ul class="dash-soon">' +
      coming.map(x => '<li>'+esc(x)+'</li>').join("") + '</ul></div>' : '');

  main.querySelectorAll(".dash-card").forEach(b => {
    b.onclick = () => { state.tab = b.dataset.tab; renderAll(); };
  });
  const passForm = document.getElementById("my-pass-form");
  document.getElementById("my-pass-btn").onclick = () => {
    passForm.style.display = passForm.style.display === "none" ? "" : "none";
    if (passForm.style.display === "") document.getElementById("my-pass-1").focus();
  };
  passForm.onsubmit = async (e) => {
    e.preventDefault();
    const p1 = document.getElementById("my-pass-1").value, p2 = document.getElementById("my-pass-2").value;
    if (p1.length < 8) { toast("8 caractères minimum", "error"); return; }
    if (p1 !== p2) { toast("Les deux mots de passe ne sont pas identiques", "error"); return; }
    const btn = document.getElementById("my-pass-save"); btn.disabled = true;
    const ok = await run(db.changeMyPassword(p1), "Mot de passe non modifié");
    btn.disabled = false;
    if (!ok) return;
    passForm.reset(); passForm.style.display = "none";
    db.logSelf("mot_de_passe", (state.staff.fullName || adminEmail || "") + " (changé par lui-même)");
    toast("Votre mot de passe est modifié. Utilisez-le à la prochaine connexion.", "success");
  };
  fillDashboardInbox();
}

/* ---------------- ESPACE CADRES : GESTION DES CADRES ---------------- */
function canManageStaff() { return can("drh"); }
/* Mot de passe provisoire lisible (sans caractères ambigus comme 0/O ou 1/l). */
function generatePassword() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(10);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  return Array.from(bytes, b => chars[b % chars.length]).join("");
}
/* Postes que le cadre connecté a le droit d'attribuer. */
function assignablePostes() {
  return Object.keys(POSTES).filter(code => POSTES_TOTAL.includes(state.staff.poste) || !POSTES_RESERVES.includes(code));
}
function posteOptionsHtml(selected) {
  return assignablePostes().map(code =>
    '<option value="'+code+'"'+(code === selected ? ' selected' : '')+'>'+esc(posteLabel(code))+'</option>'
  ).join("");
}
async function renderStaffTab(main) {
  const manage = canManageStaff();
  main.innerHTML =
    '<div class="section-title"><span class="dot">'+icon("settings",16)+'</span>Cadres</div>' +
    (manage ?
      '<div class="panel"><h3>Ajouter un cadre</h3>' +
      '<p class="desc">Le compte est créé tout de suite. Donnez au cadre son e-mail et ce mot de passe provisoire.</p>' +
      '<form id="staff-form">' +
        '<div class="field-row"><input type="text" id="sf-name" placeholder="Nom complet" required/>' +
        '<input type="email" id="sf-email" placeholder="E-mail" required/></div>' +
        '<div class="field-row"><select id="sf-poste">'+posteOptionsHtml("chef_sport")+'</select>' +
        '<input type="text" id="sf-password" placeholder="Mot de passe provisoire (8 caractères minimum)" minlength="8" required/></div>' +
        '<button type="submit" class="btn btn-primary btn-sm" id="sf-submit">'+icon("plus",14)+' Créer le compte</button>' +
      '</form></div>'
    : '<div class="panel"><p class="desc" style="margin:0">Consultation seulement : seuls la DRH, le Président et le Réseau informatique gèrent les comptes.</p></div>') +
    '<div class="panel"><h3>Liste des cadres</h3><div id="staff-list"><p class="empty-note">Chargement…</p></div></div>';

  if (manage) {
    document.getElementById("staff-form").onsubmit = async (e) => {
      e.preventDefault();
      const btn = document.getElementById("sf-submit");
      const payload = {
        full_name: document.getElementById("sf-name").value.trim(),
        email: document.getElementById("sf-email").value.trim().toLowerCase(),
        poste: document.getElementById("sf-poste").value,
        password: document.getElementById("sf-password").value,
      };
      if (payload.password.length < 8) { toast("Mot de passe trop court (8 caractères minimum)", "error"); return; }
      btn.disabled = true;
      const ok = await run(db.createStaff(payload), "Compte non créé");
      btn.disabled = false;
      if (!ok) return;
      toast("Compte créé pour " + payload.full_name, "success");
      renderStaffTab(main);
    };
  }

  const { data, error } = await db.listStaff();
  const listEl = document.getElementById("staff-list");
  if (!listEl) return;
  if (error) { listEl.innerHTML = '<p class="empty-note">Liste indisponible : '+esc(error.message)+'</p>'; return; }
  const myId = (await sb.auth.getUser()).data.user.id;
  listEl.innerHTML =
    '<table class="staff-table"><thead><tr><th>Nom</th><th>E-mail</th><th>Poste</th><th>Statut</th>'+(manage ? '<th></th>' : '')+'</tr></thead><tbody>' +
    data.map(r => {
      const editable = manage && r.user_id !== myId && assignablePostes().includes(r.poste);
      return '<tr data-id="'+r.user_id+'">' +
        '<td>'+esc(r.full_name || "—")+'</td>' +
        '<td>'+esc(r.email || "—")+'</td>' +
        '<td>'+(editable ? '<select class="st-poste">'+posteOptionsHtml(r.poste)+'</select>' : esc(posteLabel(r.poste)))+'</td>' +
        '<td><span class="st-badge'+(r.active ? ' on' : '')+'">'+(r.active ? 'Actif' : 'Désactivé')+'</span></td>' +
        (manage ? '<td class="eq-actions">'+(editable ? '<button class="btn btn-subtle btn-sm st-pass">Mot de passe</button><button class="btn btn-subtle btn-sm st-toggle">'+(r.active ? 'Désactiver' : 'Réactiver')+'</button>' : (r.user_id === myId ? '<span class="empty-note">vous</span>' : ''))+'</td>' : '') +
        '</tr>' +
        (editable ? '<tr class="st-pass-row" data-for="'+r.user_id+'" style="display:none"><td colspan="5"><div class="field-row" style="margin:0;align-items:center">' +
          '<span class="desc" style="margin:0">Nouveau mot de passe pour <b>'+esc(r.full_name || r.email)+'</b> :</span>' +
          '<input type="text" class="st-pass-input" placeholder="8 caractères minimum" autocomplete="new-password" style="flex:1 1 220px"/>' +
          '<button class="btn btn-subtle btn-sm st-pass-gen" type="button">Générer</button>' +
          '<button class="btn btn-primary btn-sm st-pass-save" type="button">Enregistrer</button></div></td></tr>' : '');
    }).join("") +
    '</tbody></table>';

  listEl.querySelectorAll("tr[data-id]").forEach(tr => {
    const id = tr.dataset.id;
    const row = data.find(r => r.user_id === id);
    const sel = tr.querySelector(".st-poste");
    if (sel) sel.onchange = async () => {
      const ok = await run(db.updateStaff(id, { poste: sel.value }), "Poste non modifié");
      if (ok) toast("Poste modifié", "success");
      renderStaffTab(main);
    };
    const passBtn = tr.querySelector(".st-pass");
    const passRow = listEl.querySelector('tr[data-for="'+id+'"]');
    if (passBtn && passRow) {
      passBtn.onclick = () => { passRow.style.display = passRow.style.display === "none" ? "" : "none"; passRow.querySelector(".st-pass-input").focus(); };
      passRow.querySelector(".st-pass-gen").onclick = () => { passRow.querySelector(".st-pass-input").value = generatePassword(); };
      passRow.querySelector(".st-pass-save").onclick = async (e) => {
        const pwd = passRow.querySelector(".st-pass-input").value.trim();
        if (pwd.length < 8) { toast("Mot de passe trop court (8 caractères minimum)", "error"); return; }
        e.target.disabled = true;
        const ok = await run(db.resetStaffPassword(id, pwd), "Mot de passe non modifié");
        e.target.disabled = false;
        if (!ok) return;
        toast("Nouveau mot de passe enregistré pour " + (row.full_name || row.email) + ". Transmettez-le-lui.", "success");
        passRow.style.display = "none";
      };
    }
    const tog = tr.querySelector(".st-toggle");
    if (tog) tog.onclick = async () => {
      const ok = await run(db.updateStaff(id, { active: !row.active }), "Statut non modifié");
      if (ok) toast(row.active ? "Compte désactivé" : "Compte réactivé", "success");
      renderStaffTab(main);
    };
  });
}

/* ---------------- CONNEXION ADMINISTRATEUR (Supabase Auth) ---------------- */
let adminEmail = null;

function openAdminGate() {
  const root = document.getElementById("admin-gate-root");
  if (root.innerHTML) return;
  root.innerHTML =
    '<div class="admin-gate"><div class="admin-gate-glow"></div><div class="admin-gate-box">' +
    '<div class="admin-gate-head"><div class="admin-gate-icon">'+icon("shield",24)+'</div><div class="admin-gate-eyebrow">NSA · ESPACE CADRES</div><div class="admin-gate-title">Connexion des cadres</div></div>' +
    '<form class="admin-gate-form" id="admin-form">' +
    '<div><label>Email</label><input type="email" id="admin-email" placeholder="you@nsa.org" required autofocus/></div>' +
    '<div><label>Mot de passe</label><input type="password" id="admin-password" placeholder="\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" required/></div>' +
    '<p class="admin-gate-error" id="admin-error" style="display:none"></p>' +
    '<button type="submit" id="admin-submit">Se connecter</button>' +
    '</form>' +
    '<button class="admin-gate-back" id="admin-back">\u2190 Retour au site</button>' +
    '<p class="admin-gate-hint">Votre compte est créé par la <b>DRH</b> ou le <b>Réseau informatique</b>.<br/>Mot de passe oublié : contactez-les.</p>' +
    '</div></div>';
  document.getElementById("admin-back").onclick = () => {
    root.innerHTML = "";
    if (location.hash === "#admin") history.replaceState(null, "", location.pathname);
  };
  document.getElementById("admin-form").onsubmit = async (e) => {
    e.preventDefault();
    const err = document.getElementById("admin-error");
    const btn = document.getElementById("admin-submit");
    const email = document.getElementById("admin-email").value.trim().toLowerCase();
    const password = document.getElementById("admin-password").value;
    btn.disabled = true; btn.textContent = "Connexion…";
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      btn.disabled = false; btn.textContent = "Se connecter";
      err.textContent = "Identifiants incorrects.";
      err.style.display = "block";
      return;
    }
    let profile = null;
    try { profile = await db.loadMyProfile(data.user.id, data.user.email); }
    catch (e2) { console.error("profil", e2); }
    btn.disabled = false; btn.textContent = "Se connecter";
    if (!profile) {
      await sb.auth.signOut();
      err.textContent = "Ce compte n\u2019a pas de poste actif. Contactez la DRH.";
      err.style.display = "block";
      return;
    }
    adminEmail = data.user.email;
    applyStaff(profile);
    db.logSelf("connexion", profile.fullName || data.user.email);
    state.tab = "dashboard";
    root.innerHTML = "";
    if (location.hash === "#admin") history.replaceState(null, "", location.pathname);
    await reloadFromDb();
    renderAll();
  };
}

/* Entrée cachée : taper "nsaadmin" n'importe où sur le site public. */
let keyBuffer = "";
window.addEventListener("keydown", (e) => {
  if (e.key.length === 1) {
    keyBuffer = (keyBuffer + e.key).slice(-10);
    if (keyBuffer.toLowerCase().includes("nsaadmin")) { openAdminGate(); keyBuffer = ""; }
  }
});
/* Entrée cachée mobile : toucher le pied de page plusieurs fois. */
let footerTaps = 0, footerTapTimer = null;
document.addEventListener("DOMContentLoaded", () => {
  const footer = document.getElementById("site-footer");
  footer.addEventListener("click", () => {
    footerTaps++;
    clearTimeout(footerTapTimer);
    footerTapTimer = setTimeout(() => { footerTaps = 0; }, 3000);
    if (footerTaps >= 15) { footerTaps = 0; openAdminGate(); }
  });
});
/* Entrée directe : /#admin */
function checkAdminHash() { if (location.hash === "#admin" && !isStaff()) openAdminGate(); }
window.addEventListener("hashchange", checkAdminHash);

/* ---------------- RENDU PRINCIPAL ---------------- */
function renderAll() {
  renderHeader();
  const main = document.getElementById("main");

  const bannerHtml = isStaff()
    ? '<div class="admin-banner">'+icon("settings",15)+' Espace cadres \u2014 <b>'+esc(posteLabel(state.staff.poste))+'</b>'+(state.staff.fullName ? ' \u00b7 '+esc(state.staff.fullName) : '')+' \u2014 compétition <b>'+esc(compFullLabel())+'</b>'+(curComp().status === "terminee" ? ' (archive)' : '')+'. Les visiteurs ne voient pas ces outils.<span class="save-state" id="save-state">Enregistré</span></div>'
    : "";

  main.innerHTML = bannerHtml + '<div id="tab-content"></div>';
  const content = document.getElementById("tab-content");
  updateSaveState();

  if (state.tab === "home") renderHome(content);
  else if (state.tab === "teams") renderTeamsTab(content);
  else if (state.tab === "calendar") renderCalendarTab(content);
  else if (state.tab === "standings") renderStandingsTab(content);
  else if (state.tab === "discipline") renderDisciplineTab(content);
  else if (state.tab === "competitions-admin" && canTab("competitions-admin")) renderCompetitionsAdminTab(content);
  else if (state.tab === "calendar-admin" && canTab("calendar-admin")) renderCalendarAdminTab(content);
  else if (state.tab === "equipment" && canTab("equipment")) renderEquipmentTab(content);
  else if (state.tab === "partners-admin" && canTab("partners-admin")) renderPartnersAdminTab(content);
  else if (state.tab === "partners") renderPartnersTab(content);
  else if (state.tab === "news") renderNewsTab(content);
  else if (state.tab === "news-admin" && canTab("news-admin")) renderNewsAdminTab(content);
  else if (state.tab === "finance" && canTab("finance")) renderFinanceTab(content);
  else if (state.tab === "messages" && canTab("messages")) renderMessagesTab(content);
  else if (state.tab === "announcements" && canTab("announcements")) renderAnnouncementsTab(content);
  else if (state.tab === "journal" && canTab("journal")) renderJournalTab(content);
  else if (state.tab === "contact") renderContactTab(content);
  else if (state.tab === "scorers") renderScorersTab(content);
  else if (state.tab === "assists") renderAssistsTab(content);
  else if (state.tab === "dashboard" && canTab("dashboard")) renderDashboardTab(content);
  else if (state.tab === "bracket" && canTab("bracket")) renderBracketTab(content);
  else if (state.tab === "manage-teams" && canTab("manage-teams")) renderManageTeamsTab(content);
  else if (state.tab === "sliders-admin" && canTab("sliders-admin")) renderSlidersTab(content);
  else if (state.tab === "settings" && canTab("settings")) renderSettingsTab(content);
  else if (state.tab === "staff" && canTab("staff")) renderStaffTab(content);
  else renderHome(content);
}

/* ---------------- SYNCHRONISATION TEMPS RÉEL ---------------- */
let reloadTimer = null;
async function reloadFromDb() {
  try { await db.loadAll(); }
  catch (e) { console.error("load", e); toast("Chargement des données impossible : " + (e.message || e), "error"); }
}
function scheduleReload() {
  /* On ignore les événements provoqués par nos propres écritures, et on attend
     que l'admin ait fini de taper avant de rafraîchir son écran. */
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(async () => {
    if (Date.now() - lastLocalWrite < 2000) { scheduleReload(); return; }
    const el = document.activeElement;
    if (el && el.matches && el.matches("input, select")) { scheduleReload(); return; }
    await reloadFromDb();
    renderAll();
  }, 800);
}
function subscribeRealtime() {
  sb.channel("nsa-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "teams" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "players" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "ties" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "sliders" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "settings" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "competitions" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "match_events" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "suspension_adjustments" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "competition_categories" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "partners" }, scheduleReload)
    .on("postgres_changes", { event: "*", schema: "public", table: "news" }, () => { newsPublic = { items: [], done: false, loaded: false, openId: newsPublic.openId }; scheduleReload(); })
    .subscribe();
}

/* ---------------- DÉMARRAGE ---------------- */
function hideBoot() {
  const boot = document.getElementById("boot-screen");
  boot.classList.add("hidden");
  setTimeout(() => boot.remove(), 350);
}
function bootError(message) {
  document.getElementById("boot-message").innerHTML = message;
}

async function boot() {
  if (!CONFIGURED) {
    bootError('Configuration Supabase manquante.<br/>Renseignez <b>SUPABASE_URL</b> et <b>SUPABASE_ANON_KEY</b> dans <b>assets/config.js</b>.');
    return;
  }
  const { data: sessionData } = await sb.auth.getSession();
  if (sessionData && sessionData.session) {
    const u = sessionData.session.user;
    let profile = null;
    try { profile = await db.loadMyProfile(u.id, u.email); } catch (e) { console.error("profil", e); }
    if (profile) { adminEmail = u.email; applyStaff(profile); state.tab = "dashboard"; }
    else { await sb.auth.signOut(); }
  }
  await reloadFromDb();
  renderAll();
  hideBoot();
  checkAdminHash();
  subscribeRealtime();

  /* Déconnexion venue d'ailleurs (autre onglet, session expirée). La connexion,
     elle, est gérée par le formulaire, qui vérifie d'abord le poste. */
  sb.auth.onAuthStateChange((event, session) => {
    if (!session && isStaff()) {
      adminEmail = null;
      applyStaff(null); state.tab = "home";
      renderAll();
    }
  });
}

boot();
