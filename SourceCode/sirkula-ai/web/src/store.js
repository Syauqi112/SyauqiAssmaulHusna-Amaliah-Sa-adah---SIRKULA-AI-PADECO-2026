import { DEMO_PASSWORD, ROLES, BATCH_STATES, createInitialState, demoActors } from "./data.js";
import { demoMode, api, setApiSession, getApiSession } from "./api.js";
import { initSocket, isSocketConnected } from "./socket.js";

const liveApi = Boolean(globalThis.window?.__SIRKULA_ENV__?.API_BASE_URL);
const STORAGE_KEY = liveApi ? "sirkula.server.v1" : "sirkula.food-rescue.live.v5";
const USERS_STORAGE_KEY = "sirkula.registered_users.v2";
const QR_TOKENS_STORAGE_KEY = "sirkula.qr_tokens.v1";
let stateWarning = "";

const inMemoryQrTokens = new Map();

function saveQrTokenCache(key, token) {
  if (!key || !token) return;
  inMemoryQrTokens.set(String(key), token);
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function" && typeof localStorage.setItem === "function") {
      const existing = JSON.parse(localStorage.getItem(QR_TOKENS_STORAGE_KEY) || "{}");
      existing[String(key)] = token;
      const entries = Object.entries(existing).slice(-50);
      localStorage.setItem(QR_TOKENS_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
    }
  } catch {
    // silent fallback
  }
}

function getQrTokenCache(key) {
  if (!key) return "";
  const mem = inMemoryQrTokens.get(String(key));
  if (mem) return mem;
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
      const parsed = JSON.parse(localStorage.getItem(QR_TOKENS_STORAGE_KEY) || "{}");
      return parsed[String(key)] || "";
    }
  } catch {
    // silent fallback
  }
  return "";
}

const inMemoryRegisteredUsers = new Map();

export function loadRegisteredUsers() {
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
      const raw = localStorage.getItem(USERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const u of parsed) {
            if (u?.email) inMemoryRegisteredUsers.set(u.email.toLowerCase(), u);
          }
          return parsed;
        }
      }
    }
  } catch {
    // silent fallback
  }
  return Array.from(inMemoryRegisteredUsers.values());
}

export function saveRegisteredUser(user) {
  if (!user || !user.email) return;
  inMemoryRegisteredUsers.set(user.email.toLowerCase(), user);
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.setItem === "function") {
      const existing = loadRegisteredUsers();
      const users = existing.filter((u) => u.email.toLowerCase() !== user.email.toLowerCase());
      users.unshift(user);
      localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    }
  } catch {
    // silent fallback
  }
}

let state = loadInitialState();

export function normalizeBatch(b) {
  if (!b) return null;
  const isAc = b.is_ac_room === true || b.is_ac_room === "true";
  return {
    ...b,
    id: String(b.id),
    donorId: b.donor_id || b.donorId || "a0000000-0000-0000-0000-000000000001",
    donor: b.donor_name || b.donor || "Sabuga ITB Catering",
    needsReview: b.batch_summary === "Prasmanan Gulai Cincang Sapi, Nasi Putih & Ayam Goreng" && !b.photo_review,
    title: b.photo_review?.batch_summary || (b.batch_summary === "Prasmanan Gulai Cincang Sapi, Nasi Putih & Ayam Goreng" ? "Foto belum dianalisis" : b.batch_summary) || b.title || "Paket Makanan Donasi Prasmanan",
    category: b.highest_risk_category || b.category || "MOIST_PROTEIN_CARB",
    portions: Number(b.total_portions ?? b.portions ?? 30),
    weightKg: Number(b.total_weight_kg ?? b.weightKg ?? 7.5),
    area: b.address_full || b.area || "Tamansari, Coblong, Kota Bandung",
    address_full: b.address_full || b.area || "Tamansari, Coblong, Kota Bandung",
    handover_point_notes: b.handover_point_notes || "Loading Dock Utama",
    state: b.current_state || b.state || "TIER_1_HUMAN_ACTIVE",
    scene: "food",
    photoData: b.image_url || b.photoData || "/assets/food-rescue-scenes.png",
    preparedAt: b.created_at || b.preparedAt || new Date().toISOString(),
    exposedMinutes: Number(b.exposed_minutes_prior ?? b.exposedMinutes ?? 0),
    storageCondition: isAc ? "Ruangan ber-AC (22°C)" : (b.storageCondition || "Tertutup, suhu ruang tropis"),
    allergenNotes: b.recommended_container ? `Wadah: ${b.recommended_container}` : (b.allergenNotes || "Periksa saat serah-terima"),
    claimDeadline: b.tier1_expires_at || b.claimDeadline || new Date(Date.now() + 3 * 3600000).toISOString(),
    tier1ExpiresAt: b.tier1_expires_at || b.tier1ExpiresAt || new Date(Date.now() + 3 * 3600000).toISOString(),
    tier2ExpiresAt: b.tier2_expires_at || b.tier2ExpiresAt || new Date(Date.now() + 12 * 3600000).toISOString(),
    tier2Reviewed: true,
    tier3Reviewed: true,
    donorReviewed: true,
    completedTier: b.final_rescued_tier || b.active_claim?.claimed_for_tier || b.completedTier || null,
    temperatureC: Number(b.ambient_temp_c ?? b.temperatureC ?? 29),
    safeWindowMinutes: b.safe_window_human_min ?? b.safeWindowMinutes ?? 180,
    distanceMeters: b.distance_meters,
    rippleRadiusM: Number(b.current_ripple_radius_m || 1500),
    detectedItems: b.items || b.detectedItems || [],
    recommendedContainer: b.recommended_container || b.recommendedContainer || "Box Kontainer Bertutup",
    obfuscatedLocation: {
      latitude: b.obfuscated_latitude ?? b.obfuscated_lat ?? b.latitude ?? -6.8863,
      longitude: b.obfuscated_longitude ?? b.obfuscated_lng ?? b.longitude ?? 107.6080
    },
    exactPickupLocation: b.exact_pickup_location ? {
      latitude: b.exact_pickup_location.latitude,
      longitude: b.exact_pickup_location.longitude
    } : null,
    claim: (() => {
      if (b.claim) return b.claim;
      const ac = b.active_claim;
      if (ac && ac.status !== "EXPIRED_AUTO_REVOKED") {
        const cached = ac.qr_token || getQrTokenCache(ac.id) || getQrTokenCache(String(b.id));
        return {
          claimId: ac.id,
          actorId: ac.receiver_id,
          role: ac.claimed_for_tier || "TIER_1_HUMAN",
          token: cached || "",
          qrExpiresAt: ac.qr_expires_at || null,
          waiverCertificateNo: b.waiver_certificate_no || null,
          waiverHash: ac.waiver_signature_hash || null,
          claimedAt: ac.claimed_at || new Date().toISOString()
        };
      }
      if (b.claim_id) {
        const cached = b.qr_token || getQrTokenCache(b.claim_id) || getQrTokenCache(String(b.id));
        return {
          claimId: b.claim_id,
          actorId: b.receiver_id || null,
          token: cached || "HM-PENDING",
          role: b.claimed_for_tier || "TIER_1_HUMAN",
          waiverCertificateNo: b.waiver_certificate_no || null,
          claimedAt: b.claimed_at || new Date().toISOString()
        };
      }
      return null;
    })()
  };
}

function loadInitialState() {
  const initial = createInitialState();
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.getItem === "function") {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.version === initial.version && Array.isArray(parsed.batches)) {
          const storedToken = localStorage.getItem("sirkula.token") || "";
          const storedActorId = localStorage.getItem("sirkula.actorId") || parsed.activeActorId;
          const storedRole = localStorage.getItem("sirkula.role") || parsed.activeRole;
          setApiSession(storedToken, storedActorId, storedRole);
          return {
            ...initial,
            ...parsed,
            activeActorId: storedActorId,
            activeRole: storedRole,
            actors: liveApi && parsed.profile?.id === storedActorId ? [parsed.profile, ...initial.actors.filter(a => a.id !== storedActorId)] : initial.actors
          };
        }
      }
    }
  } catch {
    stateWarning = "Penyimpanan browser tidak aktif. Data berjalan dalam memori sesi.";
  }
  return initial;
}

function stripLargeImageForStorage(value) {
  if (typeof value !== "string") return value;
  if (value.startsWith("data:") || value.startsWith("blob:") || value.length > 2048) {
    return "/assets/food-rescue-scenes.png";
  }
  return value;
}

function buildStorageSnapshot(limit = 40) {
  return {
    version: state.version,
    profile: liveApi ? state.actors.find(a => a.id === state.activeActorId) : undefined,
    activeActorId: state.activeActorId,
    activeRole: state.activeRole,
    batches: (state.batches || []).slice(0, limit).map((b) => ({
      ...b,
      image_url: stripLargeImageForStorage(b.image_url),
      photoData: stripLargeImageForStorage(b.photoData),
    })),
    auditLog: (state.auditLog || []).slice(0, 40),
    notifications: (state.notifications || []).slice(0, 30),
    esgSummary: state.esgSummary || null,
  };
}

export function saveState() {
  try {
    if (typeof localStorage !== "undefined" && typeof localStorage.setItem === "function") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(buildStorageSnapshot(40)));
      } catch {
        localStorage.removeItem?.(STORAGE_KEY);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(buildStorageSnapshot(10)));
      }
      stateWarning = "";
    }
  } catch {
    stateWarning = "Gagal menyimpan state ke browser storage.";
  }
}

export const UUID_ALIAS_MAP = {
  "actor-donor": "a0000000-0000-0000-0000-000000000001",
  "actor-hub": "b0000000-0000-0000-0000-000000000001",
  "actor-farmer": "c0000000-0000-0000-0000-000000000001",
  "actor-compost": "d0000000-0000-0000-0000-000000000001",
  "actor-auditor": "e0000000-0000-0000-0000-000000000001",
  "actor-admin": "f0000000-0000-0000-0000-000000000001"
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function generateUuid() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-" + Math.random().toString(16).slice(2, 14).padStart(12, "0");
}

function id(prefix) {
  const value = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
  return prefix + "-" + value;
}

export function getState() { return state; }
export function getStateWarning() { return stateWarning; }
export function getCurrentActor() {
  let actor = state.actors.find((a) => a.id === state.activeActorId);
  if (!actor && state.activeActorId) {
    const registered = loadRegisteredUsers();
    const reg = registered.find((item) => item.id === state.activeActorId);
    if (reg) {
      const { password: _p, ...actorWithoutPass } = reg;
      if (!state.actors.some((a) => a.id === actorWithoutPass.id)) {
        state.actors.unshift(actorWithoutPass);
      }
      actor = actorWithoutPass;
    }
  }
  return actor || null;
}

export function setSession(actorId, role, skipTokenRequest = false) {
  const resolvedId = (UUID_ALIAS_MAP && UUID_ALIAS_MAP[actorId]) || actorId;
  let actor = state.actors.find((item) => item.id === actorId || item.id === resolvedId || item.email?.toLowerCase() === String(actorId).toLowerCase());
  if (!actor) {
    const registered = loadRegisteredUsers();
    const reg = registered.find((item) => item.id === actorId || item.email?.toLowerCase() === String(actorId).toLowerCase());
    if (reg) {
      const { password: _p, ...actorWithoutPass } = reg;
      if (!state.actors.some((a) => a.id === actorWithoutPass.id)) {
        state.actors.unshift(actorWithoutPass);
      }
      actor = actorWithoutPass;
    }
  }
  if (!actor) return false;
  const targetRole = role || actor.roles[0];
  if (!actor.roles.includes(targetRole)) return false;

  const success = update((next) => {
    next.activeActorId = actor.id;
    next.activeRole = targetRole;
    return true;
  });

  if (liveApi) return success;
  if (demoMode || skipTokenRequest) {
    setApiSession("", actor.id, targetRole);
    return success;
  }

  if (typeof fetch === "function") {
    const targetId = UUID_ALIAS_MAP[actor.id] || actor.id;
    if (UUID_REGEX.test(targetId)) {
      api.createToken(targetId)
        .then((authData) => {
          const token = authData.access_token || "";
          setApiSession(token, actor.id, targetRole);
          initSocket(token, targetRole);
          update((next) => {
            next.wsConnected = true;
            return true;
          });
          syncBackendData();
        })
        .catch(() => {
          setApiSession("", actor.id, targetRole);
          initSocket("", targetRole);
          api.checkHealth().then((ok) => {
            update((next) => {
              next.wsConnected = ok;
              return true;
            });
          });
        });
    } else {
      setApiSession("", actor.id, targetRole);
      initSocket("", targetRole);
    }
  }

  return success;
}

export async function checkConnectionStatus() {
  const isHealthy = await api.checkHealth();
  update((next) => {
    next.wsConnected = isHealthy || isSocketConnected();
    return true;
  });
  return isHealthy;
}

export async function registerAccount(formData) {
  const email = (formData.email || "").trim().toLowerCase();
  const password = formData.password || "";
  if (!email || !password) {
    return { success: false, message: "Email dan password wajib diisi." };
  }

  // Check local collision first
  const registered = liveApi ? [] : loadRegisteredUsers();
  if (registered.some((u) => u.email.toLowerCase() === email) || state.actors.some((a) => a.email?.toLowerCase() === email)) {
    return { success: false, message: "Email sudah terdaftar. Silakan masuk." };
  }

  let actorId = generateUuid();
  const activeRole = formData.activeRole || "DONOR";
  const roles = formData.roles || [activeRole];
  const displayName = (formData.businessName || formData.name || "Usaha Kuliner").trim();
  const phone = (formData.phone || "+6281200000000").trim();
  const area = (formData.area || "Kota Bandung").trim();
  let accessToken = "";

  // Call backend registration first so DB UUID & JWT token are authoritative
  if (!demoMode && typeof fetch === "function") {
    try {
      const res = await api.register({
        password,
        name: displayName,
        role: activeRole,
        phone_whatsapp: phone,
        email,
        longitude: 107.6080,
        latitude: -6.8863,
        address_full: area,
        handover_point_notes: "Loading Dock Utama",
        daily_capacity_kg: 100.0,
        priority_score: 50
      });
      if (res?.actor?.id) {
        actorId = res.actor.id;
      }
      accessToken = res?.access_token || res?.token || "";
    } catch (err) {
      if (err?.status === 409) {
        return { success: false, message: err.data?.message || "Email atau nomor WhatsApp sudah terdaftar. Silakan masuk." };
      }
      if (liveApi) return {success:false, message:err.data?.message || "Pendaftaran gagal. Silakan coba lagi."};
      console.warn("Backend register error (local fallback active):", err.message);
    }
  }

  const newUser = {
    id: actorId,
    name: formData.name || displayName,
    businessName: displayName,
    email,
    password,
    phone,
    area,
    address_full: area,
    handover_point_notes: "Loading Dock Utama",
    roles,
    verified: true,
    latitude: -6.8863,
    longitude: 107.6080
  };

  if (!liveApi) saveRegisteredUser(newUser);

  const { password: _p, ...actorWithoutPass } = newUser;
  update((next) => {
    next.actors = next.actors.filter((a) => a.id !== actorId);
    next.actors.unshift(actorWithoutPass);
    return true;
  });

  if (accessToken) {
    setApiSession(accessToken, actorId, activeRole);
    initSocket(accessToken, activeRole);
    const ok = setSession(actorId, activeRole, true);
    void syncBackendData();
    return { success: ok, role: activeRole, actor: actorWithoutPass };
  }

  const ok = setSession(actorId, activeRole);
  return { success: ok, role: activeRole, actor: actorWithoutPass };
}

export async function registerDemo(formData) {
  return registerAccount(formData);
}

export async function loginAccount(email, password) {
  const trimmedEmail = (email || '').trim().toLowerCase();
  const trimmedPass = (password || '').trim();

  if (!trimmedEmail) {
    return { success: false, message: 'Email atau nomor WhatsApp wajib diisi.' };
  }
  if (!trimmedPass || trimmedPass.length < 6) {
    return { success: false, message: 'Password minimal 6 karakter.' };
  }

  // 1. Primary: Direct PostgreSQL Backend Login (Single Source of Truth)
  if (!demoMode && typeof fetch === 'function') {
    try {
      const res = await api.login({ identifier: trimmedEmail, password });
      if (res && res.actor) {
        const backendActor = {
          id: res.actor.id,
          name: res.actor.name,
          businessName: res.actor.name,
          email: res.actor.email || trimmedEmail,
          phone: res.actor.phone_whatsapp || '+6281200000000',
          area: res.actor.address_full || 'Kota Bandung',
          address_full: res.actor.address_full || 'Kota Bandung',
          handover_point_notes: res.actor.handover_point_notes || 'Loading Dock Utama',
          roles: [res.actor.role],
          verified: Boolean(res.actor.is_verified ?? true),
          latitude: Number(res.actor.latitude ?? -6.8863),
          longitude: Number(res.actor.longitude ?? 107.6080),
        };
        update((next) => {
          const idx = next.actors.findIndex((a) => a.id === backendActor.id);
          if (idx !== -1) next.actors[idx] = backendActor;
          else next.actors.unshift(backendActor);
          return true;
        });
        if (res.access_token) {
          setApiSession(res.access_token, backendActor.id, res.actor.role);
          initSocket(res.access_token, res.actor.role);
        }
        const ok = setSession(backendActor.id, res.actor.role);
        void syncBackendData();
        return { success: ok, role: res.actor.role, actor: backendActor };
      }
    } catch (err) {
      if (err.status === 404) {
        return { success: false, message: 'Akun dengan email ini belum terdaftar di sistem.' };
      }
      if (err.data?.message) {
        return { success: false, message: err.data.message };
      }
      if (liveApi) return {success:false,message:'Login gagal. Periksa email dan password atau coba lagi.'};
      console.warn('Backend auth failed, trying offline fallback:', err.message);
    }
  }

  if (liveApi) return {success:false,message:"Server tidak merespons."};
  // 2. Offline fallback: local registered users or seed actors
  const registered = loadRegisteredUsers();
  const user = registered.find((u) => u.email.toLowerCase() === trimmedEmail);
  if (user) {
    if (user.password !== password) {
      return { success: false, message: 'Password yang Anda masukkan salah.' };
    }
    const { password: _p, ...actorWithoutPass } = user;
    if (!state.actors.some((a) => a.id === actorWithoutPass.id)) {
      state.actors.unshift(actorWithoutPass);
    }
    const role = actorWithoutPass.roles[0];
    const ok = setSession(actorWithoutPass.id, role);
    return { success: ok, role, actor: actorWithoutPass };
  }

  const actor = demoActors.find((a) => a.email?.toLowerCase() === trimmedEmail);
  if (actor && ![DEMO_PASSWORD, "Sirkula2026!"].includes(password)) {
    return { success: false, message: "Password yang Anda masukkan salah." };
  }
  if (actor) {
    const role = actor.roles[0];
    const ok = setSession(actor.id, role);
    return { success: ok, role, actor };
  }

  return { success: false, message: 'Akun dengan email ini belum terdaftar. Silakan daftar terlebih dahulu.' };
}

export async function loginDemo(email, password) {
  const res = await loginAccount(email, password);
  return Boolean(res?.success);
}

export function setActiveRole(role) {
  const actor = getCurrentActor();
  if (!actor || !actor.roles.includes(role)) return false;
  return setSession(actor.id, role);
}

export function logoutDemo() {
  setApiSession('', '', '');
  initSocket('', '');
  return update((next) => {
    next.activeRole = null;
    next.activeActorId = null;
    return true;
  });
}

export async function syncBackendData() {
  if (demoMode) return;
  const actor = getCurrentActor();
  const lat = actor?.latitude || -6.8863;
  const lng = actor?.longitude || 107.6080;

  // 1. Sync live verified actors from backend PostgreSQL
  try {
    const actorsRes = await api.getActors();
    if (actorsRes && Array.isArray(actorsRes.actors) && actorsRes.actors.length) {
      update((next) => {
        next.actors = actorsRes.actors.map((a) => a.id === actor?.id ? actor : ({
          id: a.id,
          name: a.name,
          businessName: a.name,
          email: a.email,
          phone: a.phone_whatsapp,
          area: a.address_full,
          address_full: a.address_full,
          handover_point_notes: a.handover_point_notes,
          roles: [a.role],
          verified: Boolean(a.is_verified),
          latitude: Number(a.location?.coordinates?.[1] ?? a.latitude ?? -6.8863),
          longitude: Number(a.location?.coordinates?.[0] ?? a.longitude ?? 107.6080)
        }));
        return true;
      });
    }
  } catch (err) {
    console.warn('Sync actors error:', err.message);
  }

  // 2. Sync live food batches from PostgreSQL (1:1 with mobile)
  try {
    const nearbyRes = await api.getNearbyBatches({ latitude: lat, longitude: lng, radius_m: 50000 });
    if (nearbyRes && Array.isArray(nearbyRes.batches)) {
      update((next) => {
        // Reuse only image analysis for byte-identical photos, never timing or ownership.
        const reviews = new Map();
        for (const batch of nearbyRes.batches) {
          if (batch.photo_review && batch.image_url?.startsWith("data:image/")) reviews.set(batch.image_url, batch.photo_review);
        }
        next.batches = nearbyRes.batches.map(batch => {
          const item = normalizeBatch(batch);
          const review = item.needsReview && reviews.get(batch.image_url);
          return review ? normalizeBatch({ ...batch, photo_review: review }) : item;
        });
        if (isSocketConnected()) next.wsConnected = true;
        return true;
      });
    }
  } catch (err) {
    console.warn('Sync nearby batches error:', err.message);
  }

  // 3. Sync live ESG telemetry summary & audit trail from backend
  try {
    const esg = await api.getEsgSummary();
    if (esg) {
      update((next) => {
        next.esgSummary = esg;
        if (Array.isArray(esg.recent_audit_logs)) {
          const mapped = esg.recent_audit_logs.map((row) => ({
            id: row.id,
            batchId: row.batch_id,
            batchName: row.batch_name || "Batch Pangan",
            previousState: row.previous_state,
            newState: row.new_state,
            actor: row.trigger_source === "GOD_MODE_SIMULATOR" ? "Simulator Admin" : row.trigger_source === "BULLMQ_BIO_TIMER" ? "Automated Triage Worker" : "SIRKULA Engine",
            source: row.trigger_source,
            note: row.notes || "",
            createdAt: row.transitioned_at
          }));
          const seen = new Set(mapped.map((m) => m.id));
          const localOnly = (next.auditLog || []).filter((l) => l.id && !seen.has(l.id) && String(l.id).startsWith("audit-"));
          next.auditLog = [...mapped, ...localOnly].slice(0, 40);
        }
        return true;
      });
    }
  } catch (err) {
    console.warn('Sync ESG summary error:', err.message);
  }
}

export async function createBatch(values, fileBlob) {
  const actor = getCurrentActor();
  if (!actor || state.activeRole !== "DONOR") return false;
  if (!fileBlob) throw new Error("Pilih foto makanan sebelum membuat batch.");

  const lat = actor.latitude || -6.8863;
  const lng = actor.longitude || 107.6080;
  const exposed = Number(values.exposedMinutes || 0);
  const isAc = values.isAcRoom === "yes" || values.isAcRoom === true || values.is_ac_room === true;
  const formData = new FormData();
  formData.append("image", fileBlob, fileBlob.name || "batch-photo.jpg");
  formData.append("latitude", String(lat));
  formData.append("longitude", String(lng));
  formData.append("exposed_minutes", String(exposed));
  formData.append("is_ac_room", String(isAc));

  const result = await api.createBatch(formData);
  if (!result?.batch_id) throw new Error("Backend tidak mengembalikan ID batch. Coba lagi.");

  const timing = result.bio_thermal_timings || {};
  const item = normalizeBatch({
    ...result,
    id: result.batch_id,
    donor_id: actor.id,
    donor_name: actor.businessName || actor.name,
    image_url: URL.createObjectURL(fileBlob),
    items: result.detected_items || [],
    ambient_temp_c: result.ambient_temp_c ?? result.environmental_metrics?.ambient_temp_c,
    safe_window_human_min: timing.safe_window_human_min,
    tier1_expires_at: timing.tier1_expires_at,
    tier2_expires_at: timing.tier2_expires_at,
  });
  if (!item) throw new Error("Respons pembuatan batch tidak dapat diproses.");
  item.tier2Reviewed = false;
  item.tier3Reviewed = false;

  update((next) => {
    next.batches.unshift(item);
    next.auditLog.unshift({
      id: id("audit"),
      batchId: item.id,
      batchName: item.title,
      previousState: null,
      newState: item.state,
      actor: actor.businessName || actor.name,
      source: "INITIAL_INGESTION",
      note: `Zero-Click Vision AI: Terdeteksi ${item.portions} porsi (${item.weightKg} kg). Arrhenius Q₁₀: ${item.safeWindowMinutes}m aman.`,
      createdAt: new Date().toISOString()
    });
    return true;
  });

  return item;
}

export function claimBatch(batchId) {
  const actor = getCurrentActor();
  const role = state.activeRole;
  if (!actor || !["TIER_1_HUB", "TIER_2_FARMER", "TIER_3_COMPOST"].includes(role)) return false;

  const target = state.batches.find((b) => b.id === batchId);
  if (!target || target.claim) return false;
  if (role === "TIER_1_HUB") {
    if (target.state !== "TIER_1_HUMAN_ACTIVE") return false;
    if (target.safeWindowMinutes != null && target.safeWindowMinutes <= 0) return false;
    if (target.simulatedElapsedMinutes && target.simulatedElapsedMinutes >= (target.initialSafeMinutes || 30)) return false;
  }
  if (role === "TIER_2_FARMER" && target.state !== "TIER_2_ANIMAL_ACTIVE") return false;
  if (role === "TIER_3_COMPOST" && target.state !== "TIER_3_COMPOST_ACTIVE") return false;

  const preferredTier = role === "TIER_1_HUB" ? "TIER_1_HUMAN" : role === "TIER_2_FARMER" ? "TIER_2_ANIMAL" : "TIER_3_COMPOST";
  const nextState = role === "TIER_1_HUB" ? "TIER_1_CLAIMED" : role === "TIER_2_FARMER" ? "TIER_2_CLAIMED" : "TIER_3_COMPOST_ACTIVE";

  if (typeof fetch === "function" && typeof window !== "undefined") {
    api.claimBatch(batchId, { claimed_for_tier: preferredTier }).catch((err) => {
      console.warn("Backend claim error:", err.message);
    });
  }

  let backendClaim = null;

  const token = backendClaim?.qr_token || Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[byte & 31]).join("");
  const pickup = backendClaim?.pickup_instructions;

  const success = update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found || (found.claim && found.claim.token !== token)) return false;
    found.state = nextState;
    found.claim = {
      claimId: backendClaim?.claim_id || id("claim"),
      actorId: actor.id,
      actorName: actor.businessName || actor.name,
      role: preferredTier,
      token,
      qrExpiresAt: backendClaim?.qr_expires_at || new Date(Date.now() + 3600000).toISOString(),
      pickupInstructions: pickup,
      claimedAt: new Date().toISOString()
    };
    if (pickup?.exact_pickup_location) {
      found.exactPickupLocation = pickup.exact_pickup_location;
      found.address_full = pickup.address_full;
      found.handover_point_notes = pickup.handover_point_notes;
    }
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState: found.state,
      newState: nextState,
      source: "USER_CLAIM_ACTION",
      actor: actor.businessName || actor.name,
      note: `Atomic Claim berhasil. Kode tiket diterbitkan untuk ${preferredTier}.`,
      createdAt: new Date().toISOString()
    });
    return true;
  });

  return success;
}

export async function claimBatchLive(batchId) {
  const actor = getCurrentActor();
  const role = state.activeRole;
  if (!actor || !["TIER_1_HUB", "TIER_2_FARMER", "TIER_3_COMPOST"].includes(role)) return false;

  const target = state.batches.find((b) => b.id === batchId);
  if (!target || target.claim) return false;
  if (target.simulation === true) {
    return claimBatch(batchId);
  }

  const preferredTier = role === "TIER_1_HUB" ? "TIER_1_HUMAN" : role === "TIER_2_FARMER" ? "TIER_2_ANIMAL" : "TIER_3_COMPOST";
  const nextState = role === "TIER_1_HUB" ? "TIER_1_CLAIMED" : role === "TIER_2_FARMER" ? "TIER_2_CLAIMED" : "TIER_3_COMPOST_ACTIVE";

  const backendClaim = await api.claimBatch(batchId, { claimed_for_tier: preferredTier });
  const token = backendClaim?.qr_token;
  if (!token) {
    throw new Error("Backend tidak mengembalikan kode tiket.");
  }

  if (backendClaim?.claim_id) saveQrTokenCache(backendClaim.claim_id, token);
  saveQrTokenCache(batchId, token);

  const pickup = backendClaim?.pickup_instructions;
  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    const prevState = found.state;
    found.state = backendClaim.new_batch_state || nextState;
    found.claim = {
      claimId: backendClaim.claim_id,
      actorId: actor.id,
      actorName: actor.businessName || actor.name,
      role: backendClaim.claimed_for_tier || preferredTier,
      token,
      qrExpiresAt: backendClaim.qr_expires_at || new Date(Date.now() + 3600000).toISOString(),
      pickupInstructions: pickup,
      claimedAt: new Date().toISOString()
    };
    if (pickup?.exact_pickup_location) {
      found.exactPickupLocation = pickup.exact_pickup_location;
      found.address_full = pickup.address_full;
      found.handover_point_notes = pickup.handover_point_notes;
    }
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState: prevState,
      newState: found.state,
      source: "USER_CLAIM_ACTION",
      actor: actor.businessName || actor.name,
      note: `Atomic Claim berhasil. Kode tiket diterbitkan untuk ${preferredTier}.`,
      createdAt: new Date().toISOString()
    });
    return true;
  });
}

export function confirmHandover(batchId, token) {
  const actor = getCurrentActor();
  if (!actor || state.activeRole !== "DONOR") return false;
  const target = state.batches.find((b) => b.id === batchId);
  if (!target || !target.claim) return false;
  if (target.claim.token !== String(token).trim()) return false;

  if (typeof fetch === "function" && typeof window !== "undefined") {
    api.verifyHandover(batchId, {
      qr_token: String(token).trim(),
      handover_ambient_temp_c: target.temperatureC || 29.0,
      handover_latitude: actor.latitude || -6.8863,
      handover_longitude: actor.longitude || 107.6080,
      liability_waiver_accepted: true
    }).catch((err) => console.warn("Backend verify error:", err.message));
  }

  const certificateNo = `SRK-ESG-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
  const signatureHash = "7f83b1657ff1fc53b92dc18148a1d65dfc2d4b1fa3d677284addd200126d9069";
  const completedTier = target.claim.role === "TIER_2_ANIMAL" ? "TIER_2_ANIMAL" : target.claim.role === "TIER_3_COMPOST" ? "TIER_3_COMPOST" : "TIER_1_HUMAN";

  update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    found.state = "COMPLETED";
    found.completedTier = completedTier;
    found.liabilityWaiver = {
      certificateNo,
      issuedAt: new Date().toISOString(),
      donorName: actor.businessName || actor.name,
      donorLegalStatus: "GOOD_SAMARITAN_PROTECTED",
      receiverRole: target.claim.role,
      signatureHash,
      q10VerificationPassed: true
    };
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState: found.state,
      newState: "COMPLETED",
      actor: actor.businessName || actor.name,
      source: "QR_HANDOVER",
      note: `Serah-terima terverifikasi (${completedTier}). Digital Liability Waiver: ${certificateNo}`,
      createdAt: new Date().toISOString()
    });
    return true;
  });
  return true;
}

export async function confirmHandoverLive(batchId, token) {
  const actor = getCurrentActor();
  if (!actor || state.activeRole !== "DONOR") {
    throw new Error("Hanya akun DONOR pemilik batch yang dapat memverifikasi serah-terima.");
  }
  const target = state.batches.find((b) => b.id === batchId);
  if (!target) {
    throw new Error("Batch tidak ditemukan.");
  }

  const rawToken = String(token || "").trim();
  const cleanToken = /^[a-z0-9]{12}$/i.test(rawToken) ? rawToken.toUpperCase() : rawToken;
  if (!cleanToken) {
    throw new Error("Masukkan atau pindai kode token QR terlebih dahulu.");
  }

  if (target.simulation === true) {
    const ok = confirmHandover(batchId, cleanToken);
    if (!ok) throw new Error("Token demo tidak cocok dengan klaim aktif.");
    return {
      waiver_certificate_no: target.liabilityWaiver?.certificateNo || `SRK-ESG-DEMO-${batchId.slice(0, 6)}`,
      completed_tier: target.completedTier || "TIER_1_HUMAN"
    };
  }

  const res = await api.verifyHandover(batchId, {
    qr_token: cleanToken,
    handover_ambient_temp_c: target.temperatureC || 29.0,
    handover_latitude: actor.latitude || -6.8863,
    handover_longitude: actor.longitude || 107.6080,
    liability_waiver_accepted: true
  });

  const certificateNo = res?.digital_liability_waiver?.certificate_no || res?.waiver_certificate_no || `SRK-ESG-${new Date().toISOString().slice(0, 7).replace("-", "")}-${Math.floor(1000 + Math.random() * 9000)}`;
  const signatureHash = res?.digital_liability_waiver?.waiver_signature_hash || res?.waiver_signature_hash || "";
  const completedTier = res?.final_rescued_tier || res?.completed_tier || target.claim?.role || "TIER_1_HUMAN";

  update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    const prevState = found.state;
    found.state = "COMPLETED";
    found.completedTier = completedTier;
    found.claim = {
      ...(found.claim || {}),
      waiverCertificateNo: certificateNo,
      waiverHash: signatureHash
    };
    found.liabilityWaiver = {
      certificateNo,
      issuedAt: new Date().toISOString(),
      donorName: actor.businessName || actor.name,
      donorLegalStatus: "GOOD_SAMARITAN_PROTECTED",
      receiverRole: found.claim?.role || completedTier,
      signatureHash,
      q10VerificationPassed: true
    };
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState: prevState,
      newState: "COMPLETED",
      actor: actor.businessName || actor.name,
      source: "QR_HANDOVER",
      note: `Serah-terima terverifikasi (${completedTier}). Digital Liability Waiver: ${certificateNo}`,
      createdAt: new Date().toISOString()
    });
    return true;
  });

  return res;
}


export function simulateTransition(batchId, targetState) {
  if (state.activeRole !== "SIMULATOR_ADMIN") return false;
  const target = state.batches.find((b) => b.id === batchId);
  if (!target) return false;

  if (targetState === "TIER_2_ANIMAL_ACTIVE" && !target.tier2Reviewed) return false;
  if (targetState === "TIER_3_COMPOST_ACTIVE" && !target.tier3Reviewed) return false;

  const previousState = target.state;
  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    found.state = targetState;
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState,
      newState: targetState,
      actor: "Simulator Admin",
      source: "SIMULATION_MUTATION",
      note: `Simulasi perpindahan state ke ${targetState}`,
      createdAt: new Date().toISOString()
    });
    return true;
  });
}

export async function simulateTransitionLive(batchId, targetState) {
  if (state.activeRole !== "SIMULATOR_ADMIN") {
    throw new Error("Hanya Simulator Admin yang dapat melakukan mutasi paksa.");
  }
  const target = state.batches.find((b) => b.id === batchId);
  if (!target) {
    throw new Error("Batch tidak ditemukan.");
  }

  if (target.simulation === true || !UUID_REGEX.test(String(batchId))) {
    const ok = simulateTransition(batchId, targetState);
    if (!ok) throw new Error("Mutasi simulasi gagal atau belum direview.");
    return { batch_id: batchId, new_state: targetState };
  }

  const payload = targetState === "TIER_2_ANIMAL_ACTIVE"
    ? { batch_id: batchId, force_expire_tier1: true, notes: "God-Mode Instant Spoilage to Tier 2" }
    : { batch_id: batchId, force_expire_tier2: true, notes: "God-Mode Instant Decay to Tier 3" };

  const res = await api.timeWarp(payload);
  const previousState = target.state;
  const resolvedState = res?.new_state || targetState;

  update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    found.state = resolvedState;
    if (resolvedState === "TIER_2_ANIMAL_ACTIVE" || resolvedState === "TIER_3_COMPOST_ACTIVE") {
      found.claim = null;
    }
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState,
      newState: resolvedState,
      actor: "Simulator Admin",
      source: "GOD_MODE_SIMULATOR",
      note: res?.message || `God-Mode Time-Warp ke ${resolvedState}`,
      createdAt: new Date().toISOString()
    });
    return true;
  });

  void syncBackendData();
  return res;
}

export function updateSimulationTemperature(batchId, temperature) {
  if (state.activeRole !== "SIMULATOR_ADMIN") return false;
  const temp = Number(temperature);

  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    found.temperatureC = temp;
    return true;
  });
}

export async function updateSimulationTemperatureLive(batchId, temperature) {
  if (state.activeRole !== "SIMULATOR_ADMIN") return false;
  const temp = Number(temperature);
  const target = state.batches.find((b) => b.id === batchId);

  update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    found.temperatureC = temp;
    return true;
  });

  if (target?.simulation !== true && UUID_REGEX.test(String(batchId)) && typeof fetch === "function" && typeof window !== "undefined") {
    const res = await api.timeWarp({
      batch_id: batchId,
      override_temp_c: temp,
      notes: "Simulation temperature override to " + temp + "C"
    });
    if (res && res.new_safe_window_human_min != null) {
      update((next) => {
        const found = next.batches.find((b) => b.id === batchId);
        if (found) {
          found.safeWindowMinutes = res.new_safe_window_human_min;
          if (res.tier1_expires_at) found.tier1ExpiresAt = res.tier1_expires_at;
          if (res.tier2_expires_at) found.tier2ExpiresAt = res.tier2_expires_at;
        }
        return true;
      });
    }
    void syncBackendData();
  }

  return true;
}

export function advanceSimulationClock(batchId, minutes = 60) {
  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    found.simulatedElapsedMinutes = (found.simulatedElapsedMinutes || 0) + minutes;
    found.safeWindowMinutes = Math.max(0, (found.safeWindowMinutes || 180) - minutes);
    return true;
  });
}

export function setTierReview(batchId, tier, value) {
  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    if (tier === "TIER_2") found.tier2Reviewed = value;
    if (tier === "TIER_3") found.tier3Reviewed = value;
    return true;
  });
}

export function cancelBatch(batchId) {
  const actor = getCurrentActor();
  if (!actor || state.activeRole !== "DONOR") return false;
  const target = state.batches.find((b) => b.id === batchId);
  if (!target || target.claim || target.donorId !== actor.id) return false;

  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    const prevState = found.state;
    found.state = "CANCELLED_BY_DONOR";
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState: prevState,
      newState: "CANCELLED_BY_DONOR",
      source: "DONOR_PORTAL",
      actor: actor.businessName || actor.name,
      note: "Batch dibatalkan oleh donatur.",
      createdAt: new Date().toISOString()
    });
    return true;
  });
}

export async function cancelBatchLive(batchId) {
  const actor = getCurrentActor();
  if (!actor || !["DONOR", "SIMULATOR_ADMIN"].includes(state.activeRole)) {
    throw new Error("Hanya Donatur pemilik atau Admin yang dapat membatalkan batch.");
  }
  const target = state.batches.find((b) => b.id === batchId);
  if (!target) throw new Error("Batch tidak ditemukan.");
  if (target.claim) throw new Error("Batch yang sudah diklaim tidak dapat dibatalkan.");

  if (target.simulation === true || !UUID_REGEX.test(String(batchId))) {
    return cancelBatch(batchId);
  }

  await api.cancelBatch(batchId);
  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    const prevState = found.state;
    found.state = "CANCELLED_BY_DONOR";
    next.auditLog.unshift({
      id: id("audit"),
      batchId,
      batchName: found.title,
      previousState: prevState,
      newState: "CANCELLED_BY_DONOR",
      source: "DONOR_PORTAL",
      actor: actor.businessName || actor.name,
      note: "Batch dibatalkan oleh donatur.",
      createdAt: new Date().toISOString()
    });
    return true;
  });
}

export async function deleteBatchLive(batchId) {
  const actor = getCurrentActor();
  const role = state.activeRole;
  if (!actor || !["DONOR", "SIMULATOR_ADMIN"].includes(role)) {
    throw new Error("Hanya Donatur pemilik atau Admin yang dapat menghapus batch.");
  }

  const target = state.batches.find((b) => b.id === batchId);
  if (!target) {
    throw new Error("Batch tidak ditemukan.");
  }

  const mappedActorId = UUID_ALIAS_MAP[actor.id] || actor.id;
  const mappedDonorId = UUID_ALIAS_MAP[target.donorId] || target.donorId;
  const isOwner = target.donorId === actor.id || mappedDonorId === mappedActorId;

  if (role !== "SIMULATOR_ADMIN" && !isOwner) {
    throw new Error("Anda tidak memiliki izin menghapus batch milik donatur lain.");
  }

  if (target.simulation !== true && UUID_REGEX.test(String(batchId))) {
    try {
      await api.deleteBatch(batchId);
    } catch (err) {
      if (err?.status !== 404) {
        throw err;
      }
    }
  }

  const removed = update((next) => {
    const idx = next.batches.findIndex((b) => b.id === batchId);
    if (idx === -1) return false;
    next.batches.splice(idx, 1);
    next.auditLog = (next.auditLog || []).filter((row) => row.batchId !== batchId);
    return true;
  });

  if (removed && typeof fetch === "function" && typeof window !== "undefined") {
    api.getEsgSummary().then((esg) => {
      if (esg) {
        update((next) => {
          next.esgSummary = esg;
          return true;
        });
      }
    }).catch(() => {});
  }

  return removed;
}

export function updateBatch(batchId, payload) {
  const actor = getCurrentActor();
  if (!actor || state.activeRole !== "DONOR") return false;
  const target = state.batches.find((b) => b.id === batchId);
  if (!target || target.claim || target.donorId !== actor.id) return false;

  return update((next) => {
    const found = next.batches.find((b) => b.id === batchId);
    if (!found) return false;
    Object.assign(found, payload);
    return true;
  });
}

export function updateProfile(values) {
  const actor = getCurrentActor();
  if (!actor) return false;

  const updatedName = values.businessName || values.name;
  const ok = update((next) => {
    const found = next.actors.find((a) => a.id === actor.id);
    if (!found) return false;
    if (values.name) found.name = values.name;
    if (values.businessName) found.businessName = values.businessName;
    if (values.phone) found.phone = values.phone;
    if (values.area) {
      found.area = values.area;
      found.address_full = values.area;
    }
    return true;
  });

  if (ok && actor.email) {
    const registered = loadRegisteredUsers();
    const existing = registered.find((u) => u.email.toLowerCase() === actor.email.toLowerCase());
    if (existing) {
      saveRegisteredUser({
        ...existing,
        name: values.name || existing.name,
        businessName: updatedName || existing.businessName,
        phone: values.phone || existing.phone,
        area: values.area || existing.area,
        address_full: values.area || existing.address_full
      });
    }
  }

  return ok;
}

export async function updateProfileLive(values) {
  const actor = getCurrentActor();
  if (!actor) return false;
  const targetId = UUID_ALIAS_MAP[actor.id] || actor.id;
  if (UUID_REGEX.test(targetId) && typeof fetch === "function" && typeof window !== "undefined") {
    try {
      await api.updateProfile({
        name: values.businessName || values.name,
        phone_whatsapp: values.phone,
        address_full: values.area
      });
    } catch (err) {
      console.warn("Backend profile update error:", err.message);
    }
  }
  return updateProfile(values);
}

export function markNotificationsRead() {
  update((next) => {
    for (const n of next.notifications) n.read = true;
    return true;
  });
}

export function resetDemo() {
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem("sirkula.token");
    localStorage.removeItem("sirkula.actorId");
    localStorage.removeItem("sirkula.role");
  }
  state = createInitialState();
  setApiSession("", "", "");
  initSocket("", "");
  window.dispatchEvent(new CustomEvent("sirkula:statechange"));
}

export function update(mutator) {
  try {
    const next = structuredClone(state);
    const changed = mutator(next);
    if (changed) {
      state = next;
      saveState();
      window.dispatchEvent(new CustomEvent("sirkula:statechange"));
      return true;
    }
  } catch (err) {
    console.error("State update error:", err);
  }
  return false;
}

// WebSocket Event Listeners for Real-Time State Sync
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("sirkula:ws-status", (e) => {
    const connected = Boolean(e.detail?.connected);
    if (state.wsConnected === connected) return;
    update((next) => {
      next.wsConnected = connected;
      return true;
    });
  });

  window.addEventListener("sirkula:batch-created", (e) => {
    const p = e.detail;
    if (!p || !p.batch_id) return;
    update((next) => {
      if (next.batches.some((b) => b.id === p.batch_id)) return false;
      const newB = normalizeBatch({
        id: p.batch_id,
        batch_summary: p.batch_summary,
        highest_risk_category: p.highest_risk_category,
        total_portions: p.total_portions,
        total_weight_kg: p.total_weight_kg,
        current_state: p.current_state,
        tier1_expires_at: p.tier1_expires_at,
        tier2_expires_at: p.tier2_expires_at,
        obfuscated_latitude: p.obfuscated_location?.latitude,
        obfuscated_longitude: p.obfuscated_location?.longitude,
        current_ripple_radius_m: p.current_ripple_radius_m
      });
      next.batches.unshift(newB);
      next.auditLog.unshift({
        id: id("audit"),
        batchId: p.batch_id,
        batchName: p.batch_summary,
        previousState: null,
        newState: p.current_state,
        actor: "Real-Time Gateway",
        source: "INITIAL_INGESTION",
        note: `Gateway: Batch baru ${p.batch_summary} dirilis ke radar.`,
        createdAt: new Date().toISOString()
      });
      next.notifications.unshift({
        id: id("notice"),
        title: "Batch Pangan Baru",
        body: `${p.batch_summary} (${p.total_portions} porsi) tersedia di radar.`,
        read: false,
        createdAt: new Date().toISOString()
      });
      return true;
    });
  });

  window.addEventListener("sirkula:batch-transitioned", (e) => {
    const p = e.detail;
    if (!p || !p.batch_id) return;
    update((next) => {
      const found = next.batches.find((b) => b.id === p.batch_id);
      if (!found) return false;
      found.state = p.new_state;
      if (p.next_expires_at) found.claimDeadline = p.next_expires_at;
      next.auditLog.unshift({
        id: id("audit"),
        batchId: p.batch_id,
        batchName: found.title,
        previousState: p.previous_state,
        newState: p.new_state,
        actor: "Automated Triage Worker",
        source: "BULLMQ_BIO_TIMER",
        note: `State Transition: ${p.reason}`,
        createdAt: new Date().toISOString()
      });
      return true;
    });
  });

  window.addEventListener("sirkula:batch-claimed", (e) => {
    const p = e.detail;
    if (!p || !p.batch_id) return;
    update((next) => {
      const found = next.batches.find((b) => b.id === p.batch_id);
      if (!found) return false;
      found.state = p.new_state;
      found.claim = found.claim || {
        claimId: p.claim_id || id("claim"),
        actorId: p.receiver_id || null,
        role: p.claimed_for_tier || "TIER_1_HUMAN",
        token: getQrTokenCache(p.claim_id) || getQrTokenCache(p.batch_id) || "",
        claimedAt: new Date().toISOString()
      };
      return true;
    });
  });

  window.addEventListener("sirkula:handover-completed", (e) => {
    const p = e.detail;
    if (!p || !p.batch_id) return;
    update((next) => {
      const found = next.batches.find((b) => b.id === p.batch_id);
      if (found) {
        found.state = "COMPLETED";
        found.completedTier = p.final_rescued_tier;
      }
      if (next.esgSummary) {
        next.esgSummary.total_portions_saved = (next.esgSummary.total_portions_saved || 0) + (p.portions_saved || 0);
        next.esgSummary.total_weight_saved_kg = Number(((next.esgSummary.total_weight_saved_kg || 0) + (p.weight_saved_kg || 0)).toFixed(2));
        next.esgSummary.co2e_avoided_kg = Number(((next.esgSummary.co2e_avoided_kg || 0) + (p.co2e_avoided_kg || 0)).toFixed(2));
      }
      return true;
    });
  });
}

