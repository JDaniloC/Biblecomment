"use client";

import axios from "axios";
import {
  updateProfileAction,
  updateUsernameAction,
  deleteSelfAction,
  setModeratorAction,
  markTutorialCompletedAction,
} from "@/app/actions/users";
import {
  requestPasswordResetAction,
  completePasswordResetAction,
} from "@/app/actions/password-recovery";
import { actionError } from "./_action-error";

export interface RegisterInput {
  email: string;
  /** Free-form display name shown on cards. */
  displayName: string;
  /** Optional canonical slug. When omitted, server derives one from displayName. */
  username?: string;
  password: string;
  acceptedTerms: true;
}

export interface UserProfile {
  email: string;
  username: string;
  displayName?: string;
  belief?: string;
  /**
   * Opt-in flag — when true, `belief` is exposed on the public `/u/[username]` page.
   * Always `false` for legacy users until they toggle it.
   */
  showBelief?: boolean;
  stateName?: string;
  createdAt?: string;
  booksCount: number;
  chaptersCount: number;
  commentsCount: number;
  followersCount?: number;
  followingCount?: number;
  emailVerified?: boolean;
  pendingEmail?: string | null;
}

export interface UserListItem {
  username: string;
  email?: string;
  belief?: string;
  stateName?: string;
  total_comments: number;
}

export interface ProfileUpdateInput {
  belief?: string;
  state?: string;
  displayName?: string;
  showBelief?: boolean;
}

export const usersService = {
  // Register stays on axios — anonymous flow, no session, never a Server Action target.
  async register(input: RegisterInput): Promise<{ email: string; username: string; displayName?: string }> {
    const res = await axios.post<{ email: string; username: string; displayName?: string }>(
      "/api/users",
      input,
    );
    return res.data;
  },

  async list(page: number = 1): Promise<UserListItem[]> {
    const res = await axios.get<UserListItem[]>(`/api/users?pages=${page}`);
    return res.data;
  },

  async getMe(): Promise<UserProfile> {
    const res = await axios.get<UserProfile>("/api/users/me");
    return res.data;
  },

  async listMyComments(page: number = 1): Promise<unknown[]> {
    const res = await axios.get<{ comments: unknown[] } | unknown[]>(
      `/api/users/comments?pages=${page}`,
    );
    return Array.isArray(res.data) ? res.data : (res.data as { comments: unknown[] }).comments;
  },

  async listMyFavorites(page: number = 1): Promise<unknown[]> {
    const res = await axios.get<{ favorites: unknown[] } | unknown[]>(
      `/api/users/favorites?pages=${page}`,
    );
    return Array.isArray(res.data) ? res.data : (res.data as { favorites: unknown[] }).favorites;
  },

  async updateProfile(updates: ProfileUpdateInput): Promise<void> {
    const result = await updateProfileAction(updates);
    if (!result.ok) actionError(result.error);
  },

  async updateUsername(newUsername: string): Promise<{ username: string }> {
    const result = await updateUsernameAction(newUsername);
    if (!result.ok) actionError(result.error);
    return result.data;
  },

  async deleteSelf(email: string): Promise<void> {
    const result = await deleteSelfAction(email);
    if (!result.ok) actionError(result.error);
  },

  async setModerator(email: string, moderator: boolean): Promise<{ email: string; username: string; moderator: boolean }> {
    const result = await setModeratorAction(email, moderator);
    if (!result.ok) actionError(result.error);
    return result.data;
  },

  /**
   * Other devices are always signed out. `sessionKept: false` means this one
   * couldn't be signed in again either, so the caller should send the user
   * to /login. A POST, not a Server Action: see the route (the page would be
   * sent to /login).
   */
  async changePassword(currentPassword: string, newPassword: string): Promise<{ sessionKept: boolean }> {
    const res = await axios.post<{ sessionKept: boolean }>("/api/users/me/password", {
      currentPassword,
      newPassword,
    });
    return { sessionKept: res.data.sessionKept };
  },

  async markTutorialCompleted(name: string): Promise<void> {
    const result = await markTutorialCompletedAction(name);
    if (!result.ok) actionError(result.error);
  },

  async requestPasswordReset(email: string): Promise<void> {
    const result = await requestPasswordResetAction(email);
    if (!result.ok) actionError(result.error);
  },

  async completePasswordReset(token: string, newPassword: string): Promise<void> {
    const result = await completePasswordResetAction(token, newPassword);
    if (!result.ok) actionError(result.error);
  },

  async importMyComments(payload: unknown): Promise<{ imported: number; skipped: number; failed: number }> {
    const res = await axios.post<{ imported: number; skipped: number; failed: number }>(
      "/api/users/me/import",
      payload,
    );
    return res.data;
  },
};
