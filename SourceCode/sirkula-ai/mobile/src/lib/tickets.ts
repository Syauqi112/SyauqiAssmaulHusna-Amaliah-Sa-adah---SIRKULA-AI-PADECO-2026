import AsyncStorage from "@react-native-async-storage/async-storage";
import { env } from "@/config/env";
import type { ActorHeaders } from "@/store/useActorStore";
import {
  computeSha256, verifyOfflineHmacToken, type HmacVerificationResult,
} from "@/utils/offlineHmacVerifier";

type Entry = { hash: string; ticket: string };
const cacheKey = (headers: ActorHeaders) =>
  "sirkula.tickets.v2." + env.apiUrl + "." + headers["x-actor-id"];

const refreshing = new Map<string, Promise<Entry[] | null>>();

async function download(headers: ActorHeaders): Promise<Entry[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(env.apiUrl + "/api/v1/batches/active-tickets", {
      method: "POST", headers: { ...headers }, signal: controller.signal,
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        await AsyncStorage.removeItem(cacheKey(headers));
        return [];
      }
      return null;
    }
    const entries: Entry[] = await response.json();
    if (!Array.isArray(entries)) return null;
    await AsyncStorage.setItem(cacheKey(headers), JSON.stringify(entries)).catch(() => {});
    return entries;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function refreshTickets(headers: ActorHeaders) {
  const key = cacheKey(headers);
  const pending = refreshing.get(key);
  if (pending) return pending;
  const request = download(headers).finally(() => refreshing.delete(key));
  refreshing.set(key, request);
  return request;
}

export async function forgetTicket(code: string, headers: ActorHeaders) {
  if (code.length !== 12) return;
  const hash = await computeSha256(code);
  const key = cacheKey(headers);
  const entries: Entry[] = JSON.parse((await AsyncStorage.getItem(key)) ?? "[]");
  await AsyncStorage.setItem(key, JSON.stringify(entries.filter(e => e.hash !== hash)));
}

export async function verifyTicket(code: string, headers: ActorHeaders): Promise<HmacVerificationResult> {
  if (!/^[A-Z0-9]{12}$/.test(code)) return verifyOfflineHmacToken(code);
  const hash = await computeSha256(code);
  const fresh = await refreshTickets(headers);
  const entries: Entry[] = fresh ?? JSON.parse((await AsyncStorage.getItem(cacheKey(headers))) ?? "[]");
  const match = entries.find(e => e.hash === hash);
  if (!match) {
    return {
      isValid: false, error: "MALFORMED_TOKEN",
      message: fresh === null
        ? "Tiket belum tersimpan. Sambungkan internet dan coba lagi."
        : "Kode salah, kedaluwarsa, sudah dipakai, atau milik donatur lain.",
    };
  }
  return verifyOfflineHmacToken(match.ticket, env.hmacSecretKey, {
    hash, donor: headers["x-actor-id"],
  });
}
