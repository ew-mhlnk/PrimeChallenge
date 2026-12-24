interface TelegramWebApp {
  initData: string;
  initDataUnsafe: {
    user?: {
      id: number;
      first_name: string;
      username?: string;
      photo_url?: string;
      language_code?: string;
    };
    start_param?: string;
  };
  openTelegramLink?: (url: string) => void;
  openLink?: (url: string) => void;
  platform?: string;
  isVersionAtLeast?: (version: string) => boolean;
  shareToStory?: (mediaUrl: string, params?: { text?: string }) => void;
  shareMessage?: (id: string, callback?: (sent: boolean) => void) => void;
  onEvent?: (event: 'shareMessageFailed', cb: (e: { error?: string }) => void) => void;
  offEvent?: (event: 'shareMessageFailed', cb: (e: { error?: string }) => void) => void;
  downloadFile?: (params: { url: string; file_name: string }) => void;
  ready: () => void;
  // --- ДОБАВЛЯЕМ ЭТО ---
  HapticFeedback: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  // ---------------------
}

interface Window {
  Telegram?: {
    WebApp: TelegramWebApp;
  };
}