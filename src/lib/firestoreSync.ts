import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  CommunityPost,
  EmergencyAlert,
  VoiceSettings,
} from '../types/dispatch';
import { AudioCueSettings } from '../utils/audioCues';
import { OperationType, db, handleFirestoreError } from './firebase';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || `id-${Date.now()}`;
}

export async function syncUserProfileToCloud(
  user: User,
  voiceSettings: VoiceSettings,
  audioSettings: AudioCueSettings
): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const nowIso = new Date().toISOString();

  try {
    const snap = await getDoc(ref);
    const basePayload = {
      displayName: (user.displayName || 'Operator').slice(0, 120),
      email: (user.email || '').slice(0, 254),
      voiceLanguage: voiceSettings.language,
      voiceRate: Math.max(0.7, Math.min(1.5, Number(voiceSettings.rate || 1.0))),
      audioEnabled: Boolean(audioSettings.enabled),
      audioVolume: Math.max(0, Math.min(1, Number(audioSettings.volume || 0.4))),
      updatedAt: nowIso,
    };

    if (snap.exists()) {
      await updateDoc(ref, basePayload);
    } else {
      await setDoc(ref, {
        uid,
        ...basePayload,
        createdAt: nowIso,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function publishCommunityPostToCloud(
  user: User,
  post: CommunityPost
): Promise<void> {
  if (!user.emailVerified) return;
  const postId = sanitizeId(post.id);
  const path = `community_posts/${postId}`;
  try {
    await setDoc(doc(db, 'community_posts', postId), {
      id: postId,
      authorId: user.uid,
      authorName: (user.displayName || 'Neighborhood Member').slice(0, 80),
      category: (post.category || 'General').slice(0, 48),
      text: (post.text || '').slice(0, 600),
      area: (post.area || 'Active Sector').slice(0, 120),
      createdAt: (post.createdAt || new Date().toISOString()).slice(0, 64),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadCommunityPostsFromCloud(user: User): Promise<CommunityPost[]> {
  if (!user.emailVerified) return [];
  const path = 'community_posts';
  try {
    const q = query(collection(db, path), where('area', '!=', ''), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        category: String(data.category || 'General'),
        text: String(data.text || ''),
        area: String(data.area || ''),
        lat: null,
        lon: null,
        createdAt: String(data.createdAt || new Date().toISOString()),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function publishEmergencyAlertToCloud(
  user: User,
  alert: EmergencyAlert
): Promise<void> {
  if (!user.emailVerified) return;
  const alertId = sanitizeId(alert.id);
  const path = `emergency_alerts/${alertId}`;
  const nowIso = new Date().toISOString();
  try {
    await setDoc(doc(db, 'emergency_alerts', alertId), {
      id: alertId,
      senderId: user.uid,
      sender: (alert.sender || user.displayName || 'Operator').slice(0, 80),
      severity: alert.severity,
      category: (alert.category || 'Safety').slice(0, 48),
      title: (alert.title || '').slice(0, 90),
      message: (alert.message || '').slice(0, 400),
      area: (alert.area || 'Active Sector').slice(0, 120),
      status: 'active',
      createdAt: (alert.createdAt || nowIso).slice(0, 64),
      updatedAt: nowIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveEmergencyAlertInCloud(
  user: User,
  alertId: string
): Promise<void> {
  if (!user.emailVerified) return;
  const cleanId = sanitizeId(alertId);
  const path = `emergency_alerts/${cleanId}`;
  try {
    const ref = doc(db, 'emergency_alerts', cleanId);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status !== 'active') return;
    await updateDoc(ref, {
      status: 'resolved',
      resolvedBy: user.uid,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCommunityPostFromCloud(
  user: User,
  postId: string
): Promise<void> {
  if (!user.emailVerified) return;
  const cleanId = sanitizeId(postId);
  const path = `community_posts/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'community_posts', cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
