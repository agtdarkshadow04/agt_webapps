/** The public pages' calls for members (MEM-6, MEM-11). */
import { ApiError, apiRequest } from './client';
import type { MemberSession } from './members';

const sessionEnded = (error: unknown) => error instanceof ApiError && error.status === 401;

/** The signed-in member, or null when no member session is valid. */
export async function getMemberSession(signal?: AbortSignal): Promise<MemberSession | null> {
  try {
    return await apiRequest<MemberSession>('/api/member/session', { signal });
  } catch (error) {
    if (sessionEnded(error)) return null;
    throw error;
  }
}

export const memberSignIn = (username: string, password: string, rememberMe: boolean) =>
  apiRequest<MemberSession>('/api/member/login', { method: 'POST', json: { username, password, rememberMe } });

/** Signs the member out on this device. A session that had already ended is signed out all the same. */
export async function memberSignOut(): Promise<void> {
  try {
    await apiRequest<null>('/api/member/logout', { method: 'POST' });
  } catch (error) {
    if (!sessionEnded(error)) throw error;
  }
}

/** Ends every session of the member (MEM-11). False when this one had already ended, so the server ended none of the others. */
export async function memberSignOutEverywhere(): Promise<boolean> {
  try {
    await apiRequest<null>('/api/member/logout', { method: 'POST', json: { allDevices: true } });
    return true;
  } catch (error) {
    if (sessionEnded(error)) return false;
    throw error;
  }
}

export const changeMemberPassword = (currentPassword: string, password: string) =>
  apiRequest<MemberSession>('/api/member/password', { method: 'POST', json: { currentPassword, password } });
