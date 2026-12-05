/**
 * Outscout — shared brand & design tokens.
 *
 * Single source of truth for values that must stay in sync across the
 * NestJS API, the Next.js web app, and the Expo mobile app: app identity,
 * version, and the Outscout design language (`docs/BRAND_IDENTITY.md`).
 *
 * Platform-specific token *implementations* (CSS variables in
 * `web/app/globals.css`, React Native objects in `mobile/src/constants/theme.ts`)
 * are derived from these values — update here first.
 */

export const APP = {
  name: 'Outscout',
  /** Plural form used in marketing copy, headers and SEO titles. */
  namePlural: 'Outscout',
  tagline: 'Discover · Plan · Go Together',
  description:
    'Outscout is a social travel planner: discover boards, plan trips together, and keep every place, reservation and day in one shareable itinerary.',
  /** Semantic version, mirrored in mobile/app.json and web/package.json. */
  version: '1.0.0',
  companyName: 'Outscout',
  supportEmail: 'support@outscout.app',
  urls: {
    web: 'https://outscout.app',
    privacy: 'https://outscout.app/privacy',
    terms: 'https://outscout.app/terms',
  },
} as const;

export * from './driving';
export * from './journal';
export * from './trip';
export * from './travel-workspace';
export * from './trip-itinerary';
export * from './trip-budget';
export * from './travel-workspace-client';

export interface BoardPlaceMetadata {
  kind: 'PLACE_DETAILS';
  address: string | null;
  tags: string[];
}

export function boardPlaceMetadata(address: string, tags: string): BoardPlaceMetadata {
  return {
    kind: 'PLACE_DETAILS',
    address: address.trim().slice(0, 500) || null,
    tags: [...new Set(tags.split(',').map((tag) => tag.trim().slice(0, 30)).filter(Boolean))].slice(0, 8),
  };
}

export const DISCOVERY_BANNER_ICONS = ['winter', 'desert', 'coast', 'adventure'] as const;

export interface DiscoveryBanner {
  id: string;
  title: string;
  description: string;
  imageUrl: string;
  badge: string;
  icon: (typeof DISCOVERY_BANNER_ICONS)[number];
  citySlug: string;
  position: number;
  active: boolean;
}

/**
 * Outscout core palette (`docs/BRAND_IDENTITY.md` §2).
 *
 * Four brand colours, in the order the identity sheet presents them:
 * Charcoal (ink + logo), Sage (nature/confirmed), Sand (surfaces),
 * Terracotta (accent + primary actions). Anything not in this list is a
 * derived tint, never a new brand colour.
 */
export const BRAND_COLORS = {
  /** Ink, logo mark and body text. */
  charcoal: '#111111',
  /** Secondary nature tone — success, presence, map accents. */
  sage: '#7A8F7A',
  /** Warm paper surface for cards, sheets and empty states. */
  sand: '#EDE6D9',
  /** Brand accent — primary actions, active tabs, highlights. */
  terracotta: '#E58B68',
  /** Canvas — warm parchment page background. */
  background: '#FAF8F3',
  /** Primary text — charcoal. */
  text: '#111111',
  /** Primary action colour. */
  primary: '#E58B68',
  primaryDark: '#C9714F',
  primaryContainer: '#F9E4DA',
  /** Confirmed/success green (trip status, live presence). */
  tertiary: '#5F7A62',
  /** Destructive / error red. */
  danger: '#BA1A1A',
} as const;

/**
 * Semantic design tokens — the single source of truth for both web (Tailwind 4
 * CSS variables) and mobile (React Native theme objects). Both clients derive
 * their concrete values from this dictionary, so changing a token here updates
 * every surface across all three apps.
 *
 * Dark-mode variants are per-token; platforms pick light or dark based on the
 * user's `themeMode` setting (`user_settings.theme_mode`: SYSTEM | LIGHT | DARK).
 */
export const THEME = {
  colors: {
    /** Page/screen background — warm parchment (Sand-adjacent). */
    background: { light: '#FAF8F3', dark: '#121110' },
    /** Primary foreground text — Charcoal. */
    foreground: { light: '#111111', dark: '#F5F1E8' },
    /** Card/popover surface. */
    surface: { light: '#FFFFFF', dark: '#1B1A18' },
    /** Slightly elevated surface (nested cards, inputs). */
    surfaceElevated: { light: '#F3EEE4', dark: '#232120' },
    /** Primary actions and links — Terracotta with charcoal ink. */
    primary: { light: '#E58B68', dark: '#F0A283' },
    /** Deeper terracotta — hover/pressed states, gradient bottoms. */
    primaryDark: { light: '#C9714F', dark: '#F5BBA3' },
    primaryForeground: { light: '#1A0F0A', dark: '#2A1209' },
    /** Primary container (tinted terracotta for hover/selected). */
    primaryContainer: { light: '#F9E4DA', dark: '#3A241B' },
    /** Secondary/muted surface — Sand. */
    secondary: { light: '#EDE6D9', dark: '#242220' },
    secondaryForeground: { light: '#111111', dark: '#F5F1E8' },
    /** Muted text / placeholder. */
    muted: { light: '#F3EEE4', dark: '#242220' },
    mutedForeground: { light: '#6B6660', dark: '#B4ADA3' },
    /** Accent (hover/selected tinted terracotta). */
    accent: { light: '#F9E4DA', dark: '#3A241B' },
    accentForeground: { light: '#A9542F', dark: '#F5BBA3' },
    /** Destructive/red. */
    destructive: { light: '#BA1A1A', dark: '#FFB4AB' },
    destructiveForeground: { light: '#FFFFFF', dark: '#690005' },
    /** Success/presence — Sage, darkened for AA contrast on cream. */
    success: { light: '#5F7A62', dark: '#9DB79B' },
    successForeground: { light: '#FFFFFF', dark: '#15240F' },
    successContainer: { light: '#E4EDE3', dark: '#1E2A1E' },
    /** Messaging surfaces: calm neutrals with a clear green send action. */
    chatAccent: { light: '#16764D', dark: '#8BD5AE' },
    chatOnAccent: { light: '#FFFFFF', dark: '#102A1D' },
    chatBackground: { light: '#F3F5F1', dark: '#101814' },
    chatSurface: { light: '#FFFFFF', dark: '#1B2420' },
    chatMuted: { light: '#F1F3F2', dark: '#28332D' },
    chatOutgoing: { light: '#DEF1E3', dark: '#234535' },
    chatBorder: { light: '#E8ECE9', dark: '#303D35' },
    /** Golden hour — ratings, bookmark saves, editor picks. */
    golden: { light: '#B98336', dark: '#E0B36B' },
    /** Deep sage-teal — maps, transit, AI assistant, info badges. */
    info: { light: '#4E7268', dark: '#8FB8AD' },
    /** Pure white for text/icons composited over photography. */
    onImage: { light: '#FFFFFF', dark: '#FFFFFF' },
    /** Hairline borders / dividers. */
    border: { light: '#E4DCCD', dark: '#302D29' },
    /** Input background. */
    input: { light: '#EFE9DD', dark: '#302D29' },
    /** Focus ring — Terracotta. */
    ring: { light: '#E58B68', dark: '#F0A283' },
    /** Overlay/scrim on top of photography. */
    scrim: { light: 'rgba(17, 17, 17, 0.55)', dark: 'rgba(0, 0, 0, 0.62)' },
  },
  /** Corner radii (px). */
  radii: {
    sm: 4,
    md: 8,
    lg: 16,
    xl: 20,
    '2xl': 24,
    full: 9999,
  } as const,
  /** Spacing scale (px). Matches mobile `Spacing` + web Tailwind spacing. */
  spacing: {
    half: 2,
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    '2xl': 64,
  } as const,
  /** Type scale (px). */
  fontSize: {
    xs: 12,
    sm: 14,
    base: 16,
    lg: 18,
    xl: 20,
    '2xl': 24,
    '3xl': 30,
    '4xl': 36,
  } as const,
  /** Font families. */
  fonts: {
    sans: 'Plus Jakarta Sans',
    mono: 'Geist Mono',
    sansStack: '"Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif',
  },
  /** Shadow presets — warm-tinted ambient elevation, never neutral gray. */
  shadows: {
    card: {
      light: '0 8px 24px -4px rgba(28, 20, 16, 0.06), 0 2px 6px -1px rgba(28, 20, 16, 0.04)',
      dark: '0 8px 24px -4px rgba(0, 0, 0, 0.4), 0 2px 6px -1px rgba(0, 0, 0, 0.3)',
    },
    nav: {
      light: '0 12px 36px -4px rgba(35, 23, 18, 0.12), 0 2px 8px 0 rgba(35, 23, 18, 0.04)',
      dark: '0 12px 36px -4px rgba(0, 0, 0, 0.5), 0 2px 8px 0 rgba(0, 0, 0, 0.3)',
    },
    fab: {
      light: '0 10px 24px -2px rgba(229, 139, 104, 0.42)',
      dark: '0 10px 24px -2px rgba(229, 139, 104, 0.5)',
    },
  },
  /**
   * Shadow *tints* (RN needs a solid shadowColor per elevation; web encodes
   * them inside the CSS strings above). Warm-tinted, never neutral gray.
   */
  shadowColors: {
    card: '#1B1613',
    nav: '#231C18',
    fab: '#E58B68',
  },
  /** Minimum touch target (dp). */
  touchTarget: 48,
  /** Bottom tab bar inset per platform (mobile only, web ignores). */
  bottomTabInset: {
    // Floating dock: 64px pill + ~16px gap + safe-area (34 iOS home
    // indicator / ~24 Android gesture nav, rounded up).
    ios: 114,
    android: 96,
    default: 0,
  },
  /** Max content width for centered layouts (px). */
  maxContentWidth: 800,
} as const;

/** User-selectable appearance. Stored in `user_settings.theme_mode`. */
export const THEME_MODES = ['SYSTEM', 'LIGHT', 'DARK'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

/** Server-side settings shape shared by API, web and mobile. */
export interface UserSettings {
  themeMode: ThemeMode;
  notificationsEnabled: boolean;
  emailUpdates: boolean;
  /** Currency code used for budget display (e.g. "USD"). */
  currency: string;
}

/**
 * User-facing UI copy for the web and mobile clients (English).
 *
 * Client-rendered strings live here so both apps speak with one voice and a
 * wording change is a one-line edit. API-originated error/success strings are
 * NOT duplicated here — the NestJS API owns those and returns them in its
 * response bodies (see `backend/src/common/messages.ts`).
 */
export const REPORT_REASONS = {
  SPAM: 'Spam or scams',
  PRIVACY: 'Personal information',
  INAPPROPRIATE: 'Inappropriate content',
  OTHER: 'Something else',
} as const;

export type ReportReason = keyof typeof REPORT_REASONS;

export const UI_MESSAGES = {
  REPORTS: {
    TITLE: 'Report board',
    DESCRIPTION: 'Choose what the moderation team should review.',
    REASON: 'Reason',
    DETAILS: 'Details (optional)',
    SEND: 'Send report',
    SENT: 'Report sent for review.',
    SEND_FAILED: 'The report could not be sent. Try again.',
  },
  /** Chat composer and trip-room copy. */
  CHAT: {
    LOAD_FAILED: 'Couldn’t load your chats. Check your connection and try again.',
    MESSAGES_FAILED: 'Couldn’t load these messages. Try again.',
    SEND_FAILED: 'Message not sent. Your draft is saved below. Try again.',
    START_FAILED: 'Couldn’t start this chat. Please try again.',
    UNAVAILABLE: 'This conversation is no longer available to you.',
    MESSAGE_TOO_LONG: 'Keep the message and board attachment under 2,000 characters.',
    BOARDS_FAILED: 'Couldn’t load your boards. Try again.',
    MENTION_BOARD: 'Mention a board',
    MENTION_BOARD_TITLE: 'Mention a board',
    MENTION_EMPTY: 'You have no boards to mention yet',
    TYPE_MESSAGE: 'Type a message…',
    SEND: 'Send',
  },
  COMMON: {
    API_TUNNEL_OFFLINE: 'The backend tunnel is offline. Start start-dev.bat on your computer, then try again. You can also update the API address in Settings > Connection.',
    GENERIC_ERROR: 'Something went wrong - try again',
    NETWORK_ERROR: 'Check your connection and try again',
    /** Title for the route-level error boundary (any page load failure). */
    PAGE_ERROR_TITLE: 'This page failed to load',
    /** Hint shown under the error boundary message (dev-facing). */
    PAGE_ERROR_HINT:
      'Make sure the NestJS API is running and reachable at the URL in API_URL.',
    RETRY: 'Try again',
    CANCEL: 'Cancel',
    BACK: '← Back',
    CLOSE: 'Close',
  },
  /** In-app photo editor (EDITOR_V2_PLAN.md Phase 2.5). */
  IMAGES: {
    EDIT_TITLE: 'Edit photo',
    ROTATE_LEFT: 'Rotate left',
    ROTATE_RIGHT: 'Rotate right',
    CROP_ORIGINAL: 'Original',
    CROP_SQUARE: 'Square',
    CROP_4_3: '4:3',
    CROP_16_9: '16:9',
    USE_PHOTO: 'Use photo',
  },
  /** Bottom navigation destinations. */
  NAV: {
    HOME: 'Home',
    SEARCH: 'Search',
    CREATE: 'Create',
    CHATS: 'Chats',
    BOARDS: 'Boards',
    PROFILE: 'Profile',
  },
  AUTH: {
    PASSWORD_TOO_SHORT: 'Password must be at least 8 characters',
    INVALID_RESET_LINK: 'Invalid reset link - please request a new one',
    GOOGLE_FAILED: 'Google sign-in failed - try again',
    /** OAuth callback screen while the cookie is exchanged for a token. */
    SIGNING_IN: 'Signing you in…',
    PASSWORDS_MISMATCH: 'Passwords do not match',
    ALL_FIELDS_REQUIRED: 'All fields are required',
    EMAIL_REQUIRED: 'Enter your email',
    EMAIL_PASSWORD_REQUIRED: 'Enter your email and password',
    HAVE_ACCOUNT: 'Already have an account?',
    NEW_HERE: 'New to Travel Boards?',
    JOIN_TAGLINE: 'Join Travel Boards to create, save and share trips.',
    /** Sign-in screen hero. */
    WELCOME_BACK: 'Welcome back',
    /** Primary button labels (sign-in / sign-up forms). */
    SIGN_IN: 'Sign in',
    CREATE_ACCOUNT: 'Create account',
    /** Field labels — inputs show a persistent label, not just a placeholder. */
    EMAIL_LABEL: 'Email',
    PASSWORD_LABEL: 'Password',
    NAME_LABEL: 'Name',
    CONFIRM_PASSWORD_LABEL: 'Confirm password',
    FORGOT_PASSWORD: 'Forgot password?',
    /** Accessibility labels for the password reveal toggle. */
    SHOW_PASSWORD: 'Show password',
    HIDE_PASSWORD: 'Hide password',
    /** Divider label between the password form and the Google button. */
    OR: 'or',
    GOOGLE_CONTINUE: 'Continue with Google',
    SIGN_IN_META: 'Sign in to Travel Boards.',
    SIGN_UP_META: 'Join Travel Boards and start planning trips with friends.',
  },
  BOARDS: {
    PDF_REQUIRES_UPDATE: 'PDF export needs the latest Outscout app build. Update the app, or use Share summary for this trip.',
    LOCATION_PERMISSION_NEEDED: 'Allow location access to center the trip map on your position.',
    CANVAS_SAVING: 'Saving layout…',
    CANVAS_SYNCED: 'Layout synced',
    TITLE_REQUIRED: 'Board title is required',
    ITEM_TITLE_REQUIRED: 'Item title is required',
    SAVE_FAILED: 'Could not save changes',
    SAVE_ITEM_FAILED: 'Could not save item',
    DELETE_FAILED: 'Could not delete',
    COMMENT_FAILED: 'Could not post comment',
    COVER_UPLOAD_FAILED: 'Cover upload failed',
    IMAGE_UPLOAD_FAILED: 'Image upload failed',
    NEW_TAGLINE: 'Start a travel board - you can edit it live with collaborators.',
    /** Failure copy for POST /boards/:id/copy. */
    COPY_FAILED: 'Could not copy this board',
    /** Read-only block labels — the web shows blocks, only mobile edits them. */
    BLOCK_BOOKING: 'Booking',
    BLOCK_EXPENSE: 'Expense',
    BLOCK_CHECKLIST: 'Checklist',
    /** Shown to board members on the web, where editing is not available. */
    EDIT_ON_MOBILE: 'Editing this board happens in the mobile app.',
    /** Typed blocks (EDITOR_V2_PLAN.md Phase 4.1). */
    INVALID_TIME: 'Use a 24-hour time like 09:30',
    INVALID_COORDINATES: 'Enter a latitude from −90 to 90 and a longitude from −180 to 180.',
    INVALID_AMOUNT: 'Enter an amount like 42.50',
    CHECKLIST_ITEM_PLACEHOLDER: 'Checklist item (e.g. book airport transfer)',
    ADD_CHECKLIST_ITEM: 'Add item',
    /** Label under the owner name when the viewer has no role on the board. */
    PUBLIC_BOARD_LABEL: 'Public board',
    /** All-boards screen (bottom tab destination). */
    ALL_TITLE: 'All boards',
    FILTER_MINE: 'Mine',
    FILTER_SAVED: 'Saved',
    EMPTY_MINE: 'No boards yet - create your first trip board.',
    EMPTY_SAVED: 'Nothing saved yet - tap the bookmark on a board to save it.',
    CREATE_FIRST: 'Create a board',
    LOAD_FAILED: "Couldn't load your boards.",
    /** Manual place entry — a stop Google Places does not know about. */
    MANUAL_PLACE: 'Add manually',
    MANUAL_PLACE_ACTION: (name: string) => `Can't find it? Add "${name}" manually`,
    MANUAL_PLACE_ACTIVE: 'Manual place',
    /** Canvas add menu (EDITOR_V2_PLAN.md Phase 2). */
    CANVAS_ADD: 'Add to canvas',
    CANVAS_ADD_STOP: 'Add stop',
    CANVAS_ADD_DAY: 'Add day',
    CANVAS_ADD_PLACE: 'Place',
    CANVAS_ADD_NOTE: 'Note',
    CANVAS_ADD_IMAGE: 'Image',
    /** Legend shown under the radial menu while it is open. */
    CANVAS_ADD_HINT: 'Place · Note · Image · Day',
    /** Title of the section created on demand for a canvas insert. */
    CANVAS_FIRST_SECTION: 'Canvas',
    CANVAS_FIRST_DAY: 'Day 1',
    CANVAS_IMAGE_TITLE: 'Photo',
    CANVAS_DAY_TITLE: (day: number) => `Day ${day}`,
    CANVAS_INSERT_FAILED: 'Could not add that to the canvas',
    CANVAS_ADDED: 'Added to the canvas',
    CANVAS_IMAGE_DENIED: 'Allow photo access to add images to the canvas',
    CANVAS_HINT_EDIT:
      'Drag cards · drag a day header to move it · pinch to zoom',
    CANVAS_HINT_VIEW: 'Pinch to zoom · drag to pan',
    /** Places search came back empty — offer manual entry instead. */
    PLACES_NO_MATCH: 'No places matched that search',
    /** Multi-select of stops (EDITOR_V2_PLAN.md Phase 4.4). */
    SELECT_STOPS: 'Select stops',
    SELECTION_COUNT: (count: number) => `${count} selected`,
    MOVE_TO_DAY: 'Move to day',
    COPY_TO_DAY: 'Copy to day',
    DELETE_SELECTED: 'Delete',
    SELECT_DAY_TITLE: 'Choose a day',
    BATCH_MOVE_FAILED: 'Could not move the selected stops',
    BATCH_COPY_FAILED: 'Could not copy the selected stops',
    BATCH_DELETE_FAILED: 'Could not delete the selected stops',
    BATCH_DELETE_TITLE: 'Delete selected stops?',
    BATCH_DELETE_CONFIRM: (count: number) =>
      `This permanently removes ${count} ${count === 1 ? 'stop' : 'stops'} from the board.`,
    BATCH_SELECTION_LIMIT: 'Select up to 50 stops per operation.',
    /** Save-to-board picker (features.md §4 — inline create-new-board). */
    SAVE_TO_BOARD: 'Save to board',
    SAVE_TO_DAY: 'Save to day',
    NEW_BOARD_INLINE: 'New board',
    BOARD_TITLE_PLACEHOLDER: 'Board title',
    CREATE_AND_SAVE: 'Create and save',
    NO_BOARDS_YET: 'No boards yet — create one below.',
    SAVED_TO_BOARD: (title: string) => `Saved to ${title}`,
    BOARD_CREATE_FAILED: 'Could not create the board',
    /** Saving a single stop into one of my boards (features.md §4). */
    SAVE_STOP_TO_BOARD: 'Save to my board',
    CHOOSE_BOARD: 'Choose a board',
    STOP_SAVED: (title: string) => `Saved to ${title}`,
    SAVE_STOP_FAILED: 'Could not save the stop',
    NO_MY_BOARDS: 'You have no boards yet',
    /** Duplicating a day with all of its stops (EDITOR_V2_PLAN.md Phase 4.2). */
    DAY_DUPLICATED: 'Day duplicated',
    DUPLICATE_DAY_FAILED: 'Could not duplicate the day',
    /** Copying a day into another board (EDITOR_V2_PLAN.md Phase 4.2). */
    COPY_DAY_TITLE: 'Copy day to another board',
    DAY_COPIED: (boardTitle: string) =>
      boardTitle ? `Day copied to “${boardTitle}”` : 'Day copied',
    COPY_DAY_FAILED: 'Could not copy the day',
    NO_OTHER_BOARDS: 'You have no other boards yet',
    /** Budget roll-up (EDITOR_V2_PLAN.md Phase 4.1) — mixed currencies. */
    EXPENSE_COUNT: (count: number) => `${count} expenses`,
    /** Expenses without a category are grouped here. */
    EXPENSE_OTHER: 'Other',
    /** Budget breakdown sheet (EDITOR_V2_PLAN.md Phase 4.1). */
    BUDGET_TITLE: 'Budget',
    BUDGET_TOTAL: 'Trip total',
    /** First-run tips (EDITOR_V2_PLAN.md Phase 5). */
    TIP_FIRST_DAY: 'Add a day to start planning — every stop belongs to one.',
    TIP_FIRST_STOP:
      'Add your first stop: search a place, or write a note and drop it into a day.',
    TIP_CANVAS_ARRANGE:
      'Drag a card to move it, pinch to zoom, and drop it inside a day frame.',
    TIP_TRIP_ROOM:
      'Open the trip room to talk with the people planning this board with you.',
    /** Board map (EDITOR_V2_PLAN.md Phase 4.3 — add a place from the map). */
    MAP_SEARCH: 'Find',
    MAP_SEARCH_PLACEHOLDER: 'Search a place to add',
    MAP_PLACE_COUNT: (count: number) =>
      `${count} ${count === 1 ? 'place' : 'places'}`,
    MAP_EMPTY: 'No located places on this board yet.',
    MAP_NO_DAYS: 'This board has no days yet — add one first.',
    MAP_ADD_TO_DAY: (title: string, index: number) =>
      `Add to Day ${index} · ${title}`,
    MAP_OPEN_DAY: (title: string) => `Open ${title}`,
    MAP_PLACE_ADDED: 'Place added to the board',
    MAP_ADD_FAILED: 'Could not add the place',
    /** Grammatical role label ("You are the owner" / "an editor" / "a viewer"). */
    yourRole: (role: string): string =>
      role === 'OWNER'
        ? 'You are the owner'
        : role === 'EDITOR'
          ? 'You are an editor'
          : 'You are a viewer',
  },
  SETTINGS: {
    NAME_REQUIRED: 'Name is required',
    SAVED: 'Saved!',
    AVATAR_UPLOAD_FAILED: 'Avatar upload failed',
    BANNER_UPLOAD_FAILED: 'Profile banner upload failed',
    /** Connection section — runtime API base URL override (dev + release). */
    CONNECTION: 'Connection',
    API_URL_LABEL: 'API URL',
    API_URL_HINT:
      'Base URL of the NestJS API. Leave empty to use the value the app was built with.',
    API_URL_INVALID: 'Enter a full URL starting with http:// or https://',
    API_URL_SAVED: 'API URL saved - new requests use it now',
    API_URL_SAVE: 'Save URL',
    API_URL_RESET: 'Use build default',
    /** Diagnostics section — on-device error/API-failure log viewer. */
    DIAGNOSTICS: 'Diagnostics',
    VIEW_LOGS: 'View logs',
    LOGS_HINT: 'Failed API requests and app errors, kept on this device',
  },
  /** On-device diagnostics log viewer (mobile). */
  LOGS: {
    TITLE: 'Logs',
    DESCRIPTION:
      'Newest first. Failed API requests and app errors captured on this device.',
    EMPTY: 'No log entries yet',
    EXPORT: 'Save to device',
    EXPORT_FAILED: 'Could not save the log file',
    CLEAR: 'Clear logs',
    COUNT_LABEL: (count: number): string =>
      `${count} ${count === 1 ? 'entry' : 'entries'}`,
  },
  EXPLORE: {
    TITLE: 'Explore - Travel Boards',
    DESCRIPTION:
      'Discover travel boards from the community - itineraries and collections to save and collaborate on.',
    HEADING: 'Discover travel boards from the community',
  },
  SEARCH: {
    DESCRIPTION: 'Search public travel boards by destination or title.',
    SEARCH_FAILED: 'Search failed',
  },
  HOW_IT_WORKS: {
    HEADING: 'How Travel Boards works',
  },
  NOTIFICATIONS: {
    EMPTY: 'No notifications yet.',
    MARK_ALL_READ: 'Mark all read',
    LOAD_FAILED: 'Could not load notifications',
  },
  /** First-run onboarding carousel (mobile). */
  ONBOARDING: {
    SKIP: 'Skip',
    CONTINUE: 'Continue',
    LOG_IN: 'Log In',
    BACK: 'Go back',
    /** Slide counter shown next to the dots on the final slide ("4 / 4"). */
    STEP_LABEL: (step: number, total: number): string => `${step} / ${total}`,
    DISCOVER: {
      BADGE: 'Inspire & Roam',
      TITLE: 'Discover your next adventure',
      BODY: 'Explore curated travel boards, hidden gems, and visual guides crafted by travelers around the globe.',
    },
    COLLABORATE: {
      BADGE: 'Sync • Vote • Settle',
      TITLE: 'Plan trips together in real-time',
      BODY: 'Invite friends, vote on must-see places, split expenses, and build the ultimate itinerary without endless group chats.',
    },
    ITINERARY: {
      BADGE: 'Curate & Organize',
      TITLE: 'Save places worth visiting, build effortless itineraries',
      BODY: 'Bookmark top spots from fellow travelers, organize them by day with custom routes, and never wonder what to do next.',
      PERK_ROUTED: 'Auto-routed Days',
      PERK_OFFLINE: 'Offline Availability',
      PERK_SHARED: 'Shared Wishlists',
    },
    WELCOME: {
      EYEBROW: 'Ready for departure',
      TITLE: 'Your trips. Your people.',
      TITLE_ACCENT: 'Your memories.',
      BODY: 'Join over 250,000 travelers sharing real itineraries, insider local guides, and lifelong group adventures.',
      SOCIAL_PROOF: '4.9/5 App Rating • 1.2M+ Pins created this month',
      SIGN_UP_EMAIL: 'Sign up with Email',
      LEGAL_PREFIX: `By continuing, you agree to ${APP.name}'s`,
      TERMS: 'Terms of Service',
      PRIVACY: 'Privacy Policy',
      LEGAL_AND: '&',
    },
  },
} as const;
export * from './collaboration';

export interface PlaceForecast {
  date: string;
  highC: number;
  lowC: number;
  precipitationPercent: number;
  weatherCode: number;
}

export interface PlaceReviews {
  count: number;
  average: number | null;
  own: { rating: number; body: string | null } | null;
  items: { userId: string; name: string; avatarUrl: string | null; rating: number; body: string | null; updatedAt: string }[];
}

export function forecastCondition(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 57) return 'Drizzle';
  if (code <= 67 || (code >= 80 && code <= 82)) return 'Rain';
  if (code <= 86) return 'Snow';
  return 'Thunderstorms';
}
