export interface PublicVideo {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  thumbnail_url: string;
  duration_seconds: number;
  view_count: number;
  unlock_count: number;
  has_real_file_id: boolean;
  created_at: string;
}

export interface AdminVideo extends PublicVideo {
  is_enabled: number;
  file_id: string;
  file_unique_id: string;
  file_size: number;
  mime_type: string;
  uploaded_by_telegram_id: string;
  updated_at: string;
}

export interface AdSettings {
  ad1_name: string;
  ad1_id: string;
  ad1_url: string;
  ad1_script_url: string;
  ad1_enabled: boolean;
  ad2_name: string;
  ad2_id: string;
  ad2_url: string;
  ad2_script_url: string;
  ad2_enabled: boolean;
  countdown_seconds: number;
  unlock_steps: number;
  private_group_id?: string;
  extra_ad_urls?: string;
}

export interface AdSettingsRow {
  id: number;
  ad1_name: string;
  ad1_id: string;
  ad1_url: string;
  ad1_script_url: string;
  ad1_enabled: number;
  ad2_name: string;
  ad2_id: string;
  ad2_url: string;
  ad2_script_url: string;
  ad2_enabled: number;
  countdown_seconds: number;
  unlock_steps: number;
  private_group_id: string;
  extra_ad_urls: string;
  updated_at: string;
}

export interface BotPublicInfo {
  configured: boolean;
  connected: boolean;
  username: string;
}

export interface UnlockSessionState {
  id: string;
  videoId: number;
  currentStep: number;
  requiredSteps: number;
  countdownSeconds: number;
  stepStartedAt: number;
  serverNow: number;
  status: 'in_progress' | 'completed' | 'delivered';
  readyToDeliver?: boolean;
  isPreview?: boolean;
}

export interface TelegramUserRecord {
  id: number;
  telegram_id: string;
  username: string;
  first_name: string;
  last_name: string;
  is_admin: number;
  total_unlocks: number;
  created_at: string;
  last_active_at: string;
}

export interface SessionAuditRecord {
  id: string;
  video_id: number;
  video_title: string;
  telegram_user_id: string;
  current_step: number;
  required_steps: number;
  status: string;
  delivered_at: string | null;
  created_at: string;
}

export interface AdminStats {
  totalUsers: number;
  totalUnlocks: number;
  totalViews: number;
  activeVideos: number;
  totalVideos: number;
  totalSessions: number;
  deliveredSessions: number;
  recentUsers: TelegramUserRecord[];
  recentSessions: SessionAuditRecord[];
}

export interface AdminDashboardData {
  stats: AdminStats;
  videos: AdminVideo[];
  adSettings: AdSettingsRow;
  botStatus: {
    configured: boolean;
    connected: boolean;
    username: string;
    firstName: string;
    botId: string;
    lastError: string;
  };
}
