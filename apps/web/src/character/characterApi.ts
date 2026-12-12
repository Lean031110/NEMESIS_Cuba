import type { ApiClient, ApiResult } from '../api/client';
import { apiClient } from '../api/defaultClient';
import {
  asRecord,
  readArray,
  readBoolean,
  readInteger,
  readNonNegativeInteger,
  readNullableString,
  readString,
} from '../api/validation';

export interface ProfileVisibility {
  readonly bio: boolean;
  readonly city: boolean;
  readonly province: boolean;
  readonly occupation: boolean;
  readonly avatar: boolean;
}

export interface ProfileView {
  readonly worldId: string;
  readonly characterId: string;
  readonly name: string;
  readonly bio: string | null;
  readonly city: string | null;
  readonly province: string | null;
  readonly occupation: string | null;
  readonly avatarKey: string | null;
  readonly visibility: ProfileVisibility;
  readonly version: number;
  readonly updatedAt: string | null;
}

export interface ProfileUpdateInput {
  readonly bio?: string | null;
  readonly city?: string | null;
  readonly province?: string | null;
  readonly occupation?: string | null;
  readonly avatarKey?: string | null;
  readonly showBio?: boolean;
  readonly showCity?: boolean;
  readonly showProvince?: boolean;
  readonly showOccupation?: boolean;
  readonly showAvatar?: boolean;
  readonly expectedVersion?: number;
}

export interface InventoryItem {
  readonly productId: string;
  readonly displayName: string;
  readonly category: string;
  readonly unit: string;
  readonly units: number;
  readonly version: number;
}

export interface InventoryView {
  readonly worldId: string;
  readonly characterId: string;
  readonly items: readonly InventoryItem[];
}

export interface ProfileApi {
  loadProfile(worldId: string, signal: AbortSignal): Promise<ApiResult<ProfileView>>;
  updateProfile(
    worldId: string,
    input: ProfileUpdateInput,
    signal: AbortSignal,
  ): Promise<ApiResult<ProfileView>>;
}

export interface InventoryApi {
  loadInventory(worldId: string, signal: AbortSignal): Promise<ApiResult<InventoryView>>;
}

function parseVisibility(value: unknown): ProfileVisibility {
  const source = asRecord(value, 'profile.visibility');
  return {
    bio: readBoolean(source, 'bio', 'profile.visibility'),
    city: readBoolean(source, 'city', 'profile.visibility'),
    province: readBoolean(source, 'province', 'profile.visibility'),
    occupation: readBoolean(source, 'occupation', 'profile.visibility'),
    avatar: readBoolean(source, 'avatar', 'profile.visibility'),
  };
}

export function parseProfile(body: unknown): ProfileView {
  const source = asRecord(body, 'profile');
  return {
    worldId: readString(source, 'worldId', 'profile'),
    characterId: readString(source, 'characterId', 'profile'),
    name: readString(source, 'name', 'profile'),
    bio: readNullableString(source, 'bio', 'profile'),
    city: readNullableString(source, 'city', 'profile'),
    province: readNullableString(source, 'province', 'profile'),
    occupation: readNullableString(source, 'occupation', 'profile'),
    avatarKey: readNullableString(source, 'avatarKey', 'profile'),
    visibility: parseVisibility(source['visibility']),
    version: readInteger(source, 'version', 'profile'),
    updatedAt: readNullableString(source, 'updatedAt', 'profile'),
  };
}

function parseInventoryItem(value: unknown, index: number): InventoryItem {
  const path = `inventory.items[${index}]`;
  const source = asRecord(value, path);
  return {
    productId: readString(source, 'productId', path),
    displayName: readString(source, 'displayName', path),
    category: readString(source, 'category', path),
    unit: readString(source, 'unit', path),
    units: readNonNegativeInteger(source, 'units', path),
    version: readInteger(source, 'version', path),
  };
}

export function parseInventory(body: unknown): InventoryView {
  const source = asRecord(body, 'inventory');
  const items = readArray(source, 'items', 'inventory').map(parseInventoryItem);
  return {
    worldId: readString(source, 'worldId', 'inventory'),
    characterId: readString(source, 'characterId', 'inventory'),
    items,
  };
}

export class HttpCharacterApi implements ProfileApi, InventoryApi {
  readonly #client: ApiClient;

  constructor(client: ApiClient = apiClient) {
    this.#client = client;
  }

  loadProfile(worldId: string, signal: AbortSignal): Promise<ApiResult<ProfileView>> {
    return this.#client.request<ProfileView>(
      `/worlds/${encodeURIComponent(worldId)}/players/me/profile`,
      { signal, parse: parseProfile },
    );
  }

  updateProfile(
    worldId: string,
    input: ProfileUpdateInput,
    signal: AbortSignal,
  ): Promise<ApiResult<ProfileView>> {
    return this.#client.request<ProfileView>(
      `/worlds/${encodeURIComponent(worldId)}/players/me/profile`,
      { method: 'PUT', body: input, signal, parse: parseProfile },
    );
  }

  loadInventory(worldId: string, signal: AbortSignal): Promise<ApiResult<InventoryView>> {
    return this.#client.request<InventoryView>(
      `/worlds/${encodeURIComponent(worldId)}/players/me/inventory`,
      { signal, parse: parseInventory },
    );
  }
}

export const characterApi = new HttpCharacterApi();
