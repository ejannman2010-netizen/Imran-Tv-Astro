export type ChannelCategory =
  | 'Nasional'
  | 'Berita'
  | 'Hiburan'
  | 'Sukan'
  | 'Islamik'
  | 'Kanak-kanak'
  | 'Dokumentari'
  | 'Antarabangsa';

export type NavView =
  | 'home'
  | 'live'
  | 'channels'
  | 'categories'
  | 'favorites'
  | 'history'
  | 'epg'
  | 'search'
  | 'settings'
  | 'about';

export type AppLanguage = 'ms' | 'en';

export type StreamQualityPref = 'auto' | '360p' | '480p' | '720p' | '1080p';

export interface TVChannel {
  id: string;
  number: string;
  name: string;
  shortCode: string;
  category: ChannelCategory;
  country: string;
  language: string;
  streamUrl: string;
  backupUrl?: string;
  referer?: string;
  officialPortal?: string;
  logoUrl?: string;
  epgId?: string;
  description: string;
  descriptionEn: string;
  isMalaysia?: boolean;
  requiresMalaysiaIP?: boolean;
  useProxy?: boolean;
  accentFrom: string;
  accentTo: string;
  resolution?: string;
  isCustom?: boolean;
}

export interface EPGProgramme {
  channelId: string;
  title: string;
  description: string;
  category: string;
  start: number; // Unix ms
  stop: number;  // Unix ms
  icon?: string;
}

export interface ChannelHealth {
  id: string;
  status: 'online' | 'geo_blocked' | 'offline' | 'checking';
  httpStatus?: number;
  isHls?: boolean;
  checkedAt: number;
}

export interface HistoryEntry {
  channelId: string;
  watchedAt: number;
}

export interface ReminderEntry {
  id: string;
  channelId: string;
  channelName: string;
  programmeTitle: string;
  start: number;
  stop: number;
  notified?: boolean;
}

export interface AppSettings {
  language: AppLanguage;
  autoplay: boolean;
  qualityPref: StreamQualityPref;
  lowBandwidthMode: boolean;
  sleepTimerMinutes: number; // 0 = off
  parentalPin: string | null;
  lockedChannelIds: string[];
  lockedCategories: ChannelCategory[];
  autoReconnect: boolean;
  useServerProxy: boolean;
}
