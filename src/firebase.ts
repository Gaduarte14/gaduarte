import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  onSnapshot,
  collection,
} from 'firebase/firestore';
import {
  getDatabase,
  ref,
  set,
  remove,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  type Database,
} from 'firebase/database';
import type { LiveTokenDragPacket } from './utils/liveTokenSync.ts';

export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyAU9eSZY-2RBqXtOsRw4ulZbzHYXlA3D1s',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'table-top-98973.firebaseapp.com',
  databaseURL:
    import.meta.env.VITE_FIREBASE_DATABASE_URL ||
    'https://table-top-98973-default-rtdb.firebaseio.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'table-top-98973',
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'table-top-98973.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '1018198607221',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:1018198607221:web:5b6034339bc4d3e3627f3c',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-H37JKBQRDT',
};

export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

// Inicializa o Firebase Realtime Database (canal efêmero de baixa latência para arrasto de tokens)
let rtdbInstance: Database | null = null;
try {
  rtdbInstance = getDatabase(app, firebaseConfig.databaseURL);
} catch {
  rtdbInstance = null;
}
export const rtdb = rtdbInstance;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.warn('Firestore Operation Notice:', JSON.stringify(errInfo));
  return errInfo;
}

/**
 * Recursively strips `undefined` properties from objects/arrays before saving to Firestore,
 * since Firestore rejects `undefined` values in document payloads.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === undefined) {
    return null as unknown as T;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)) as unknown as T;
  }
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      result[k] = sanitizeForFirestore(v);
    }
  }
  return result as T;
}

export async function signInWithGoogle(): Promise<FirebaseUser | null> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function logoutFirebase(): Promise<void> {
  await signOut(auth);
}

// ============================================================================
// ARMAZENAMENTO DE MÍDIA POR DOCUMENTO INDIVIDUAL (campaigns/__media_{hash})
// Evita o limite de 1 MiB do documento principal da sala mesmo com muitos mapas e tokens!
// ============================================================================
export const mediaMemoryCache = new Map<string, string>();
export const mediaReverseCache = new Map<string, string>();
const uploadedMediaIds = new Set<string>();
const inflightMediaFetches = new Map<string, Promise<string | null>>();

export async function saveMediaDocsToFirestore(
  extractedMedia: Record<string, string>
): Promise<void> {
  const entries = Object.entries(extractedMedia);
  if (entries.length === 0) return;

  for (const [mediaId, dataUrl] of entries) {
    mediaMemoryCache.set(mediaId, dataUrl);
    mediaReverseCache.set(dataUrl, mediaId);
  }

  const currentUser = auth.currentUser;
  if (!currentUser) return;

  await Promise.all(
    entries.map(async ([mediaId, dataUrl]) => {
      if (uploadedMediaIds.has(mediaId)) return;
      try {
        const mediaRef = doc(db, 'campaigns', mediaId);
        // Check if identical content-hashed image already exists to avoid redundant writes or ownerId conflicts
        const existing = await getDoc(mediaRef).catch(() => null);
        if (existing && existing.exists()) {
          uploadedMediaIds.add(mediaId);
          return;
        }
        await setDoc(mediaRef, {
          ownerId: currentUser.uid,
          kind: 'media',
          dataUrl,
          updatedAt: Date.now(),
        });
        uploadedMediaIds.add(mediaId);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `campaigns/${mediaId}`);
      }
    })
  );
}

export async function fetchMediaDocFromFirestore(
  mediaId: string
): Promise<string | null> {
  const cached = mediaMemoryCache.get(mediaId);
  if (cached) return cached;
  if (!auth.currentUser) return null;

  const inflight = inflightMediaFetches.get(mediaId);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'campaigns', mediaId));
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data.dataUrl === 'string' && data.dataUrl.length > 0) {
          mediaMemoryCache.set(mediaId, data.dataUrl);
          mediaReverseCache.set(data.dataUrl, mediaId);
          uploadedMediaIds.add(mediaId);
          return data.dataUrl;
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `campaigns/${mediaId}`);
    } finally {
      inflightMediaFetches.delete(mediaId);
    }
    return null;
  })();

  inflightMediaFetches.set(mediaId, promise);
  return promise;
}

// ============================================================================
// CANAL AO VIVO DE BAIXA LATÊNCIA:
// 1. Primário: Firebase Realtime Database (/live/{salaId}/{sceneId}/{tokenId})
// 2. Fallback automático em tempo real: Firestore leve (campaigns/__live_{salaId})
//    garante arrasto ao vivo entre dispositivos mesmo se o RTDB não estiver ativado!
// ============================================================================
const registeredDisconnectKeys = new Set<string>();
const localDragGeneration = new Map<string, number>();
let rtdbWriteDenied = false;
let rtdbConfirmedWorking = false;

const liveDocOwnerByRoom = new Map<string, string>();
const lastFirestoreLiveWriteTs = new Map<string, number>();
const FIRESTORE_LIVE_THROTTLE_MS = 65;

onAuthStateChanged(auth, () => {
  rtdbWriteDenied = false;
  rtdbConfirmedWorking = false;
});

function sanitizeRoomKey(raw: string): string {
  return (raw || 'default').replace(/[.#$[\]/]/g, '_');
}

function getFirestoreLiveDocId(roomCode: string): string {
  return `__live_${sanitizeRoomKey(roomCode)}`;
}

function publishFirestoreLivePacket(
  roomCode: string,
  packet: LiveTokenDragPacket,
  forceImmediate: boolean = false
): void {
  const currentUser = auth.currentUser;
  if (!currentUser || !roomCode || !packet.tokenId) return;

  const safeRoom = sanitizeRoomKey(roomCode);
  const now = performance.now();
  const lastTs = lastFirestoreLiveWriteTs.get(safeRoom) || 0;
  if (!forceImmediate && now - lastTs < FIRESTORE_LIVE_THROTTLE_MS) {
    return;
  }
  lastFirestoreLiveWriteTs.set(safeRoom, now);

  const liveDocRef = doc(db, 'campaigns', getFirestoreLiveDocId(roomCode));
  const ownerId = liveDocOwnerByRoom.get(safeRoom) || currentUser.uid;
  const payload = sanitizeForFirestore({
    ownerId,
    kind: 'live_drag',
    updatedAt: Date.now(),
    drags: {
      [packet.tokenId]: packet,
    },
  });
  setDoc(liveDocRef, payload, { merge: true }).catch(() => {
    // If another player created the live doc first and onSnapshot hasn't cached their ownerId yet, fetch and cache it once
    getDoc(liveDocRef)
      .then((snap) => {
        if (snap.exists()) {
          const existingOwner = snap.data()?.ownerId;
          if (typeof existingOwner === 'string' && existingOwner && existingOwner !== ownerId) {
            liveDocOwnerByRoom.set(safeRoom, existingOwner);
            setDoc(
              liveDocRef,
              sanitizeForFirestore({ ...payload, ownerId: existingOwner }),
              { merge: true }
            ).catch(() => {});
          }
        }
      })
      .catch(() => {});
  });
}

function clearFirestoreLivePacket(roomCode: string, tokenId: string): void {
  const currentUser = auth.currentUser;
  if (!currentUser || !roomCode || !tokenId) return;

  const safeRoom = sanitizeRoomKey(roomCode);
  const liveDocRef = doc(db, 'campaigns', getFirestoreLiveDocId(roomCode));
  const ownerId = liveDocOwnerByRoom.get(safeRoom) || currentUser.uid;
  const payload = {
    ownerId,
    kind: 'live_drag',
    updatedAt: Date.now(),
    drags: {
      [tokenId]: null,
    },
  };
  setDoc(liveDocRef, payload, { merge: true }).catch(() => {
    getDoc(liveDocRef)
      .then((snap) => {
        if (snap.exists()) {
          const existingOwner = snap.data()?.ownerId;
          if (typeof existingOwner === 'string' && existingOwner && existingOwner !== ownerId) {
            liveDocOwnerByRoom.set(safeRoom, existingOwner);
            setDoc(liveDocRef, { ...payload, ownerId: existingOwner }, { merge: true }).catch(
              () => {}
            );
          }
        }
      })
      .catch(() => {});
  });
}

export function publishLiveTokenDrag(
  roomCode: string,
  packet: LiveTokenDragPacket,
  forceImmediate: boolean = false
): void {
  if (!auth.currentUser || !roomCode || !packet.sceneId || !packet.tokenId) {
    return;
  }

  // 1. Primary ultra-low-latency channel: Firebase Realtime Database
  if (rtdb && !rtdbWriteDenied) {
    const safeRoom = sanitizeRoomKey(roomCode);
    const safeScene = sanitizeRoomKey(packet.sceneId);
    const safeToken = sanitizeRoomKey(packet.tokenId);
    const path = `live/${safeRoom}/${safeScene}/${safeToken}`;
    const tokenRef = ref(rtdb, path);

    const nextGen = (localDragGeneration.get(path) || 0) + 1;
    localDragGeneration.set(path, nextGen);

    if (!registeredDisconnectKeys.has(path)) {
      registeredDisconnectKeys.add(path);
      onDisconnect(tokenRef)
        .remove()
        .catch(() => {
          registeredDisconnectKeys.delete(path);
          rtdbWriteDenied = true;
          rtdbConfirmedWorking = false;
        });
    }

    set(tokenRef, packet)
      .then(() => {
        rtdbConfirmedWorking = true;
      })
      .catch(() => {
        rtdbWriteDenied = true;
        rtdbConfirmedWorking = false;
        publishFirestoreLivePacket(roomCode, packet, true);
      });
  }

  // 2. Automatic Firestore live-drag fallback whenever RTDB isn't confirmed active
  if (!rtdb || rtdbWriteDenied || !rtdbConfirmedWorking) {
    publishFirestoreLivePacket(roomCode, packet, forceImmediate);
  }
}

export function clearLiveTokenDrag(
  roomCode: string,
  sceneId: string,
  tokenId: string
): void {
  if (!auth.currentUser || !roomCode || !sceneId || !tokenId) {
    return;
  }

  if (rtdb && !rtdbWriteDenied) {
    const safeRoom = sanitizeRoomKey(roomCode);
    const safeScene = sanitizeRoomKey(sceneId);
    const safeToken = sanitizeRoomKey(tokenId);
    const path = `live/${safeRoom}/${safeScene}/${safeToken}`;
    const tokenRef = ref(rtdb, path);

    const clearGen = (localDragGeneration.get(path) || 0) + 1;
    localDragGeneration.set(path, clearGen);

    if (registeredDisconnectKeys.has(path)) {
      registeredDisconnectKeys.delete(path);
      onDisconnect(tokenRef)
        .cancel()
        .catch(() => {});
    }

    remove(tokenRef).catch(() => {
      rtdbWriteDenied = true;
      rtdbConfirmedWorking = false;
    });
  }

  if (!rtdb || rtdbWriteDenied || !rtdbConfirmedWorking) {
    clearFirestoreLivePacket(roomCode, tokenId);
  }
}

export function subscribeToRoomLiveTokens(
  roomCode: string,
  sceneId: string,
  onPacket: (packet: LiveTokenDragPacket) => void,
  onRemoved: (tokenId: string) => void
): () => void {
  if (!auth.currentUser || !roomCode || !sceneId) return () => {};
  const safeRoom = sanitizeRoomKey(roomCode);
  const safeScene = sanitizeRoomKey(sceneId);
  const unsubs: Array<() => void> = [];

  // 1. Subscribe to Firebase Realtime Database (/live/{room}/{scene})
  if (rtdb && !rtdbWriteDenied) {
    const sceneLiveRef = ref(rtdb, `live/${safeRoom}/${safeScene}`);

    const handleSnap = (snap: { key: string | null; val: () => unknown }) => {
      if (rtdbWriteDenied) return;
      rtdbConfirmedWorking = true;
      const data = snap.val() as LiveTokenDragPacket | null;
      if (!data || !data.active) {
        const removedId = data?.tokenId || snap.key;
        if (removedId) onRemoved(removedId);
        return;
      }
      if (data.tokenId && typeof data.x === 'number' && typeof data.y === 'number') {
        onPacket(data);
      }
    };

    const unsubAdd = onChildAdded(sceneLiveRef, handleSnap, () => {
      rtdbWriteDenied = true;
      rtdbConfirmedWorking = false;
    });
    const unsubChange = onChildChanged(sceneLiveRef, handleSnap, () => {
      rtdbWriteDenied = true;
      rtdbConfirmedWorking = false;
    });
    const unsubRemove = onChildRemoved(
      sceneLiveRef,
      (snap) => {
        if (rtdbWriteDenied) return;
        const data = snap.val() as LiveTokenDragPacket | null;
        const removedTokenId = data?.tokenId || snap.key;
        if (removedTokenId) {
          onRemoved(removedTokenId);
        }
      },
      () => {
        rtdbWriteDenied = true;
        rtdbConfirmedWorking = false;
      }
    );

    unsubs.push(unsubAdd, unsubChange, unsubRemove);
  }

  // 2. Always subscribe to the lightweight Firestore live-drag document (campaigns/__live_{roomCode})
  // so even if RTDB is disabled or blocked on either client, live token dragging works seamlessly!
  const liveDocRef = doc(db, 'campaigns', getFirestoreLiveDocId(roomCode));
  const seenFirestoreLiveIds = new Set<string>();
  const unsubFirestoreLive = onSnapshot(
    liveDocRef,
    (snap) => {
      if (!snap.exists()) return;
      if (snap.metadata.hasPendingWrites) return;
      const data = snap.data();
      if (typeof data.ownerId === 'string' && data.ownerId) {
        liveDocOwnerByRoom.set(safeRoom, data.ownerId);
      }
      const drags = (data.drags || {}) as Record<string, LiveTokenDragPacket | null>;
      const activeIdsNow = new Set<string>();
      for (const [tokId, pkt] of Object.entries(drags)) {
        if (
          pkt &&
          pkt.active &&
          pkt.sceneId === sceneId &&
          typeof pkt.x === 'number' &&
          typeof pkt.y === 'number'
        ) {
          activeIdsNow.add(tokId);
          seenFirestoreLiveIds.add(tokId);
          onPacket(pkt);
        } else if (seenFirestoreLiveIds.has(tokId)) {
          seenFirestoreLiveIds.delete(tokId);
          onRemoved(tokId);
        }
      }
      for (const prevId of Array.from(seenFirestoreLiveIds)) {
        if (!activeIdsNow.has(prevId)) {
          seenFirestoreLiveIds.delete(prevId);
          onRemoved(prevId);
        }
      }
    },
    () => {
      // Ignore transient listener errors on optional live doc
    }
  );
  unsubs.push(unsubFirestoreLive);

  return () => {
    for (const fn of unsubs) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  };
}

// ============================================================================
// PRESENÇA ONLINE DE JOGADORES NA SALA (sem expor e-mails)
// 1. Primário: Firebase Realtime Database (/presence/{salaId}/{sessionId})
// 2. Fallback automático: Firestore leve (campaigns/__presence_{salaId})
// ============================================================================
export interface RoomPresencePayload {
  sessionId: string;
  nome: string;
  papel: 'mestre' | 'jogador';
  fichaAtivaId?: string | null;
  lastSeen: number;
}

const presenceDocOwnerByRoom = new Map<string, string>();
const registeredPresenceDisconnectKeys = new Set<string>();

function getFirestorePresenceDocId(roomCode: string): string {
  return `__presence_${sanitizeRoomKey(roomCode)}`;
}

function publishFirestoreRoomPresence(
  roomCode: string,
  presence: RoomPresencePayload
): void {
  const currentUser = auth.currentUser;
  if (!currentUser || !roomCode || !presence.sessionId) return;

  const safeRoom = sanitizeRoomKey(roomCode);
  const presenceRef = doc(db, 'campaigns', getFirestorePresenceDocId(roomCode));
  const ownerId = presenceDocOwnerByRoom.get(safeRoom) || currentUser.uid;
  const payload = sanitizeForFirestore({
    ownerId,
    kind: 'room_presence',
    updatedAt: Date.now(),
    players: {
      [presence.sessionId]: presence,
    },
  });

  setDoc(presenceRef, payload, { merge: true }).catch(() => {
    getDoc(presenceRef)
      .then((snap) => {
        if (snap.exists()) {
          const existingOwner = snap.data()?.ownerId;
          if (typeof existingOwner === 'string' && existingOwner && existingOwner !== ownerId) {
            presenceDocOwnerByRoom.set(safeRoom, existingOwner);
            setDoc(
              presenceRef,
              sanitizeForFirestore({ ...payload, ownerId: existingOwner }),
              { merge: true }
            ).catch(() => {});
          }
        }
      })
      .catch(() => {});
  });
}

function clearFirestoreRoomPresence(roomCode: string, sessionId: string): void {
  const currentUser = auth.currentUser;
  if (!currentUser || !roomCode || !sessionId) return;

  const safeRoom = sanitizeRoomKey(roomCode);
  const presenceRef = doc(db, 'campaigns', getFirestorePresenceDocId(roomCode));
  const ownerId = presenceDocOwnerByRoom.get(safeRoom) || currentUser.uid;
  const payload = {
    ownerId,
    kind: 'room_presence',
    updatedAt: Date.now(),
    players: {
      [sessionId]: null,
    },
  };
  setDoc(presenceRef, payload, { merge: true }).catch(() => {});
}

export function publishRoomPresence(
  roomCode: string,
  presence: RoomPresencePayload
): void {
  if (!auth.currentUser || !roomCode || !presence.sessionId) return;

  if (rtdb && !rtdbWriteDenied) {
    const safeRoom = sanitizeRoomKey(roomCode);
    const safeSess = sanitizeRoomKey(presence.sessionId);
    const path = `presence/${safeRoom}/${safeSess}`;
    const pRef = ref(rtdb, path);

    if (!registeredPresenceDisconnectKeys.has(path)) {
      registeredPresenceDisconnectKeys.add(path);
      onDisconnect(pRef)
        .remove()
        .catch(() => {
          registeredPresenceDisconnectKeys.delete(path);
        });
    }

    set(pRef, presence).catch(() => {
      publishFirestoreRoomPresence(roomCode, presence);
    });
  }

  publishFirestoreRoomPresence(roomCode, presence);
}

export function clearRoomPresence(roomCode: string, sessionId: string): void {
  if (!auth.currentUser || !roomCode || !sessionId) return;

  if (rtdb && !rtdbWriteDenied) {
    const safeRoom = sanitizeRoomKey(roomCode);
    const safeSess = sanitizeRoomKey(sessionId);
    const path = `presence/${safeRoom}/${safeSess}`;
    const pRef = ref(rtdb, path);
    if (registeredPresenceDisconnectKeys.has(path)) {
      registeredPresenceDisconnectKeys.delete(path);
      onDisconnect(pRef)
        .cancel()
        .catch(() => {});
    }
    remove(pRef).catch(() => {});
  }

  clearFirestoreRoomPresence(roomCode, sessionId);
}

export function subscribeToRoomPresence(
  roomCode: string,
  onUpdate: (players: Record<string, RoomPresencePayload>) => void
): () => void {
  if (!auth.currentUser || !roomCode) return () => {};
  const safeRoom = sanitizeRoomKey(roomCode);
  const combined: Record<string, RoomPresencePayload> = {};
  const unsubs: Array<() => void> = [];

  const emit = () => onUpdate({ ...combined });

  if (rtdb && !rtdbWriteDenied) {
    const roomPresenceRef = ref(rtdb, `presence/${safeRoom}`);
    const handleSnap = (snap: { key: string | null; val: () => unknown }) => {
      const val = snap.val() as RoomPresencePayload | null;
      const key = val?.sessionId || snap.key;
      if (!key) return;
      if (!val) {
        delete combined[key];
      } else {
        combined[key] = val;
      }
      emit();
    };
    unsubs.push(
      onChildAdded(roomPresenceRef, handleSnap, () => {}),
      onChildChanged(roomPresenceRef, handleSnap, () => {}),
      onChildRemoved(
        roomPresenceRef,
        (snap) => {
          const val = snap.val() as RoomPresencePayload | null;
          const key = val?.sessionId || snap.key;
          if (key) {
            delete combined[key];
            emit();
          }
        },
        () => {}
      )
    );
  }

  const presenceDocRef = doc(db, 'campaigns', getFirestorePresenceDocId(roomCode));
  const unsubFs = onSnapshot(
    presenceDocRef,
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (typeof data.ownerId === 'string' && data.ownerId) {
        presenceDocOwnerByRoom.set(safeRoom, data.ownerId);
      }
      const players = (data.players || {}) as Record<string, RoomPresencePayload | null>;
      for (const [sid, p] of Object.entries(players)) {
        if (p && p.sessionId) {
          const existing = combined[sid];
          if (!existing || p.lastSeen >= existing.lastSeen) {
            combined[sid] = p;
          }
        } else {
          delete combined[sid];
        }
      }
      emit();
    },
    () => {}
  );
  unsubs.push(unsubFs);

  return () => {
    for (const fn of unsubs) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
  };
}

// Validate connection to Firestore non-destructively on boot
async function verifyFirestoreConnection() {
  try {
    await getDocFromServer(doc(db, '_connection_check', 'ping'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.warn('Firestore client is currently offline or unreachable.');
    }
  }
}
if (typeof window !== 'undefined') {
  verifyFirestoreConnection();
}

export {
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  collection,
  ref,
  set,
  remove,
  onDisconnect,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type FirebaseUser,
};
