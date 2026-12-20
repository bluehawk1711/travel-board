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

/** First-run signup choices are stored with the account for onboarding analytics. */
export const ONBOARDING_PLAN_LABELS = {
  VACATION_TRIP: 'Vacation Trip',
  CITY_EXPLORATION: 'City Exploration',
  GROUP_ADVENTURE: 'Group Adventure',
  JUST_EXPLORING: 'Just Exploring',
} as const;

export type OnboardingPlan = keyof typeof ONBOARDING_PLAN_LABELS;

export const ONBOARDING_PLAN_DESCRIPTIONS = {
  VACATION_TRIP: 'Short trips & quick getaways',
  CITY_EXPLORATION: 'Cafes, culture & local gems',
  GROUP_ADVENTURE: 'Multi-day routes & shared itineraries',
  JUST_EXPLORING: 'Saving cool spots for later',
} as const satisfies Record<OnboardingPlan, string>;

export const ONBOARDING_INTEREST_LABELS = {
  CAFE_HIDDEN_GEMS: 'Cafe & Hidden gems',
  OUTDOOR_TRAILS: 'Outdoor Trails',
  SCENIC_VIEWPOINTS: 'Scenic Viewpoints',
  ART_DESIGN: 'Art & Design',
  ICONIC_LANDMARKS: 'Iconic Landmarks',
  LOCAL_STREET_FOOD: 'Local Street Food',
} as const;

export type OnboardingInterest = keyof typeof ONBOARDING_INTEREST_LABELS;

export interface OnboardingProfileInput {
  onboardingPlan?: OnboardingPlan | null;
  onboardingInterests?: OnboardingInterest[];
}

/** Usernames are lowercase handles: 3–20 letters, numbers or underscores. */
export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

/** Maximum interests selectable from the profile editor. */
export const PROFILE_INTERESTS_MAX = 5;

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
  charcoal: '#191919',
  /** Secondary nature tone — success, presence, map accents. */
  sage: '#7A8F7A',
  /** Warm neutral surface for cards, sheets and empty states. */
  sand: '#F1F0EC',
  /** Brand accent — primary confirmation, active states, highlights. */
  terracotta: '#ED5E39',
  /** Canvas — soft off-white page background. */
  background: '#FAF9F6',
  /** Primary text — charcoal. */
  text: '#191919',
  /** Primary action colour. */
  primary: '#ED5E39',
  primaryDark: '#D94E2C',
  primaryContainer: '#FDE7E0',
  /** Confirmed/success green (trip status, live presence). */
  tertiary: '#237A4B',
  /** Destructive / error red. */
  danger: '#C62828',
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
        /** Page/screen background — warm off-white. */
    background: { light: '#FAF9F6', dark: '#121212' },
    /** Primary foreground text — Charcoal. */
    foreground: { light: '#191919', dark: '#F5F5F5' },
    /** Card/popover surface. */
    surface: { light: '#FFFFFF', dark: '#1C1C1E' },
    /** Slightly elevated surface (nested cards, inputs). */
    surfaceElevated: { light: '#F1F0EC', dark: '#252527' },
    /** Primary actions are monochrome; reserve #ED5E39 for rare brand moments. */
    primary: { light: '#191919', dark: '#F5F5F5' },
    primaryDark: { light: '#000000', dark: '#FFFFFF' },
    primaryForeground: { light: '#FFFFFF', dark: '#121212' },
    /** Primary container (neutral selected surface). */
    primaryContainer: { light: '#ECECEC', dark: '#2B2B2D' },
    /** Secondary/muted surface — warm neutral. */
    secondary: { light: '#F1F0EC', dark: '#252527' },
    secondaryForeground: { light: '#191919', dark: '#F5F5F5' },
    /** Muted text / placeholder. */
    muted: { light: '#F1F0EC', dark: '#252527' },
    mutedForeground: { light: '#717171', dark: '#A3A3A3' },
    /** Accent (neutral selected surface). */
    accent: { light: '#ECECEC', dark: '#2B2B2D' },
    accentForeground: { light: '#191919', dark: '#F5F5F5' },
    /** Destructive/red. */
    destructive: { light: '#C62828', dark: '#FFB4AB' }
,
    destructiveForeground: { light: '#FFFFFF', dark: '#690005' },
    /** Success/presence — Sage, darkened for AA contrast on cream. */
    success: { light: '#237A4B', dark: '#8BD5AE' },
    successForeground: { light: '#FFFFFF', dark: '#102A1D' },
    successContainer: { light: '#E5F4EC', dark: '#1E2A1E' },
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
    border: { light: '#E6E4DF', dark: '#333335' },
    /** Input background. */
    input: { light: '#F1F0EC', dark: '#252527' },
    /** Focus ring — high-contrast neutral. */
    ring: { light: '#191919', dark: '#F5F5F5' },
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

export const NOTIFICATION_PREFERENCE_KEYS = [
  'boardActivity',
  'boardInvitations',
  'messages',
  'mentions',
  'announcements',
  'polls',
  'checklistAssignments',
  'placeChanges',
  'itineraryUpdates',
  'tripReminders',
  'socialFollows',
] as const;
export type NotificationPreferenceKey =
  (typeof NOTIFICATION_PREFERENCE_KEYS)[number];
export type NotificationPreferences = Record<
  NotificationPreferenceKey,
  boolean
>;
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  boardActivity: true,
  boardInvitations: true,
  messages: true,
  mentions: true,
  announcements: true,
  polls: true,
  checklistAssignments: true,
  placeChanges: true,
  itineraryUpdates: true,
  tripReminders: true,
  socialFollows: true,
};

/** Server-side settings shape shared by API, web and mobile. */
export interface UserSettings {
  themeMode: ThemeMode;
  notificationsEnabled: boolean;
  notificationPreferences: NotificationPreferences;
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
  SOCIAL: {
    BLOCK: 'Block account',
    UNBLOCK: 'Unblock account',
    BLOCK_TITLE: 'Block this account?',
    BLOCK_DESCRIPTION:
      'They will not be able to follow you, message you, or find your profile. Neither of you will see the other’s public boards.',
    BLOCKED: 'Account blocked.',
    UNBLOCKED: 'Account unblocked.',
    REPORT_USER: 'Report account',
    REPORT_USER_DESCRIPTION:
      'Tell the moderation team what should be reviewed on this account.',
    REPORT_SENT: 'Report sent for review.',
    REPORT_FAILED: 'The report could not be sent. Try again.',
  },
  REPORTS: {
    TITLE: 'Report',
    DESCRIPTION: 'Choose what the moderation team should review.',
    BOARD_TITLE: 'Report board',
    USER_TITLE: 'Report account',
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
    API_TUNNEL_OFFLINE: 'The development backend is unreachable. Start start-dev.bat on your computer, then try again. You can also update the API address in Settings > Connection.',
    API_UNAVAILABLE: 'The server is temporarily unavailable. Please try again shortly.',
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
    /** Single auth screen mode switch. */
    MODE_SIGN_IN: 'Sign in',
    MODE_REGISTER: 'Create account',
    /** Username setup shown after a new account is created. */
    USERNAME_TITLE: 'Choose a username',
    USERNAME_SUBTITLE: 'This is how other travelers will find you on Outscout.',
    USERNAME_LABEL: 'Username',
    USERNAME_PLACEHOLDER: 'your_username',
    USERNAME_HINT: '3–20 characters. Use letters, numbers or underscores.',
    USERNAME_INVALID: 'Use 3–20 letters, numbers or underscores',
    USERNAME_SAVE: 'Complete setup',
    USERNAME_TAKEN: 'That username is already taken',
    SETUP_COMPLETE_TITLE: 'Account setup complete',
    SETUP_COMPLETE_BODY: 'Your Outscout account is ready.',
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
    INVALID_TRIP_CLOCKS: 'For an overnight plan, set the end date to the next day.',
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
    API_URL_QUICK_TITLE: 'Change API URL',
    API_URL_QUICK_LABEL: 'Change API URL',
    API_URL_QUICK_SAVED: 'API URL saved',
    /** Diagnostics section — on-device error/API-failure log viewer. */
    DIAGNOSTICS: 'Diagnostics',
    VIEW_LOGS: 'View logs',
    LOGS_HINT: 'Failed API requests and app errors, kept on this device',
    /** Appearance panel copy. */
    APPEARANCE: {
      AUTO_SAVED: 'Auto-saved',
      SAVING: 'Saving…',
      THEME: 'Theme',
      THEME_SYSTEM: 'System',
      THEME_LIGHT: 'Light',
      THEME_DARK: 'Dark',
      THEME_SUMMARY_SYSTEM: 'System · Follows device',
      THEME_SUMMARY_LIGHT: 'Light · Warm Alabaster',
      THEME_SUMMARY_DARK: 'Dark · Midnight',
      DISPLAY_CURRENCY: 'Display currency',
      CURRENCY_HINT: 'Used on trip budgets',
      CURRENCY_NAMES: {
        USD: 'United States Dollar',
        EUR: 'Euro',
        GBP: 'British Pound',
        JPY: 'Japanese Yen',
        INR: 'Indian Rupee',
      },
      INTERACTION: 'Interaction',
      HAPTIC_FEEDBACK: 'Haptic feedback',
      HAPTIC_FEEDBACK_HINT: 'Subtle touch feedback when saving places or switching boards.',
      REDUCE_MOTION: 'Reduce motion',
      REDUCE_MOTION_HINT: 'Use instant transitions across experience themes.',
    },
    /** Manage profile editor copy. */
    PROFILE: {
      TITLE: 'Manage profile',
      PREVIEW: 'Preview',
      CHANGE_BANNER: 'Change banner',
      CHANGE_PHOTO: 'Change photo',
      DISPLAY_NAME: 'Display name',
      USERNAME: 'Username',
      USERNAME_AVAILABLE: 'Available',
      USERNAME_CHECKING: 'Checking…',
      USERNAME_TAKEN: 'Taken',
      HOME_BASE: 'Home base',
      HOME_BASE_PLACEHOLDER: 'City, Country',
      BIO: 'Bio',
      BIO_PLACEHOLDER: 'Tell travelers about yourself',
      BIO_COUNTER: (count: number, max: number) => `${count} / ${max}`,
      INTERESTS: 'Interests',
      INTERESTS_SELECTED: (count: number, max: number) =>
        `${count} / ${max} selected`,
      PRIVATE_PROFILE: 'Private profile',
      PRIVATE_PROFILE_HINT:
        'Only approved followers can see your profile details, follower lists, and public boards.',
      DISPLAY_NAME_PLACEHOLDER: 'Display name',
      USERNAME_PLACEHOLDER: 'username',
      DISCARD: 'Discard',
      SAVE_CHANGES: 'Save changes',
      SAVED: 'Saved!',
    },
    /** Password & security panel copy. */
    SECURITY: {
      TITLE: 'Password & security',
      PROTECTED: 'Protected',
      JUST_NOW: 'just now',
      TIME_AGO: (value: number, unit: 'minute' | 'hour' | 'day' | 'month' | 'year') =>
        `${value} ${unit}${value === 1 ? '' : 's'} ago`,
      PASSWORD_UPDATED: (relative: string) =>
        relative === 'just now' ? 'Password updated just now' : `Password updated ${relative}`,
      PASSWORD_SET: 'Password set',
      GOOGLE_ONLY: 'Signed in with Google',
      TWO_FACTOR_OFF: '2FA off',
      SIGN_IN_RECOVERY: 'Sign-in & recovery',
      RESET_TITLE: 'Reset password via email',
      RESET_TITLE_GOOGLE: 'Set a password via email',
      RESET_HINT: 'We will send a secure one-time link to your verified inbox.',
      RESET_ACTION: 'Email a password reset link',
      RESET_ACTION_GOOGLE: 'Email a link to set your password',
      RESET_SENT: 'Check your inbox for the link. It works once and expires in one hour.',
      TWO_FACTOR_TITLE: 'Two-factor authentication',
      TWO_FACTOR_HINT: 'Authenticator app sign-in is not available yet.',
      ACTIVE_DEVICES: 'Active devices',
      ACTIVE_COUNT: (count: number) => `${count} active`,
      THIS_DEVICE: 'This device',
      ACTIVE_NOW: 'Active now',
      LAST_ACTIVE: (relative: string) => `Last active ${relative}`,
      REVOKE: 'Revoke',
      DEVICES_EMPTY: 'No active devices',
      DEVICES_ERROR: 'Could not load active devices.',
      SESSION_FALLBACK: 'Signed-in session',
      SIGN_OUT: 'Sign out',
      DELETE_TITLE: 'Delete account',
      DELETE_HINT: 'Permanently erase your boards, saved places, and profile.',
      DELETE_ACTION: 'Delete',
      DELETE_SHEET_TITLE: 'Delete your account',
      DELETE_SHEET_BODY:
        'Your account and the boards you own will be permanently deleted. Enter your email and your password if you use one.',
      DELETE_EMAIL_LABEL: 'Confirm email address',
      DELETE_PASSWORD_LABEL: 'Current password (if you use one)',
      DELETE_CONFIRM_ACTION: 'Permanently delete account',
      VERSION: 'Outscout · v1.0.0',
    },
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
    GET_STARTED: 'Get started',
    INTRO_TITLE: 'Welcome, Explorer!',
    INTRO_BODY: 'Choose your kind of adventure and a few interests. We’ll use them to shape your Outscout experience.',
    PLAN_TITLE: 'What are you planning first?',
    PLAN_BODY: 'Pick what feels closest. You can change this anytime.',
    INTERESTS_TITLE: 'What do you love exploring?',
    INTERESTS_BODY: 'Choose up to 3 interests. You can update them anytime.',
    INTERESTS_LIMIT: 'Choose up to 3 interests.',
    INTEREST_COUNT: (count: number): string => `${count}/3 selected`,
    PREFERENCES_LATER: 'You can change these preferences later.',
    SKIP_FOR_NOW: 'Skip for now',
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
export * from './board-overview';
export * from './chat-mentions';
export * from './checklist-templates';

export const EXPERIENCE_TYPES = [
  'TRIP',
  'HANGOUT',
  'DATE',
  'HIKING',
  'NIGHT_OUT',
  'CUSTOM',
] as const;

export type ExperienceType = (typeof EXPERIENCE_TYPES)[number];

/**
 * Activity ideas shown in the create flow and board forms. The first entries
 * stay deliberately broad so checklist templates and legacy boards keep
 * working; the rest add the richer vocabulary from the premium UI brief.
 */
export const EXPERIENCE_ACTIVITIES: Record<ExperienceType, readonly string[]> = {
  TRIP: [
    'Sightseeing', 'Heritage', 'Beaches', 'Mountains', 'Museums', 'Road trips',
    'Shopping', 'Local food', 'Photography', 'Resorts', 'Adventure',
    'Cultural experiences',
  ],
  HANGOUT: [
    'Gaming zones', 'Bowling', 'Arcades', 'Cafes', 'Movies', 'Escape rooms',
    'Amusement parks', 'Water parks', 'Karaoke', 'Sports', 'Shopping',
    'Board game cafes', 'Go-karting', 'Trampoline parks', 'Picnics',
    'Creative workshops',
  ],
  DATE: [
    'Romantic restaurants', 'Cozy cafes', 'Rooftop dining', 'Sunset points',
    'Movies', 'Picnics', 'Scenic drives', 'Pottery workshops', 'Art galleries',
    'Bookstores', 'Dessert cafes', 'Stargazing', 'Cooking together',
    'Live music', 'Long walks',
  ],
  HIKING: [
    'Trekking', 'Camping', 'Waterfalls', 'Forest trails', 'Mountain trails',
    'Sunrise hikes', 'Photography', 'Wildlife', 'Stargazing', 'Nature walks',
    'Scenic viewpoints',
  ],
  NIGHT_OUT: [
    'Rooftop lounges', 'Live music', 'Concerts', 'Night markets',
    'Late-night cafes', 'Street food', 'Night drives', 'Comedy shows',
    'Nightlife venues', 'Late-night gaming',
  ],
  CUSTOM: [],
};

/**
 * Contextual visual language for each experience. The design system keeps the
 * component geometry, type and navigation identical; only these tokens change.
 * Clients map `image` to their local asset directory (`/experience/...` on web,
 * `assets/experience/...` on Expo).
 */
export interface ExperienceTheme {
  /** Human label used on chips and accessible names. */
  label: string;
  /** Editorial headline used on the experience card. */
  kicker: string;
  /** One-line promise shown beneath the headline. */
  description: string;
  /** Contextual title suggestion for the final step. */
  defaultTitle: string;
  /** Local image filename without a platform prefix. */
  image: string;
  /** Primary contextual accent. */
  accent: string;
  /** Secondary tint used for soft fills and selected chips. */
  soft: string;
  /** Warm page wash for the creation flow. */
  surface: string;
  /** Contextual ink for text on soft surfaces. */
  ink: string;
  /** Text/icon color on the primary accent. */
  onAccent: string;
  /** Optional supporting tint. */
  highlight: string;
  /** Night-out keeps a deep surface during the creation flow. */
  dark: boolean;
  /** Editorial serif headline moment. */
  editorial: boolean;
  /** Short success message shown after creation. */
  success: string;
}

export const EXPERIENCE_THEMES: Record<ExperienceType, ExperienceTheme> = {
  TRIP: {
    label: 'Trip', kicker: 'Somewhere new',
    description: 'A getaway, vacation or adventure.',
    defaultTitle: 'Rajasthan Escape', image: 'trip.jpg',
    accent: '#496B57', soft: '#A8B9A2', surface: '#F0E9DC', ink: '#252B26',
    onAccent: '#FFFFFF', highlight: '#F0E9DC', dark: false, editorial: false,
    success: 'Your next adventure starts here.',
  },
  HANGOUT: {
    label: 'Hangout', kicker: 'Better together',
    description: 'Plans with your favorite people.',
    defaultTitle: 'The Weekend Crew', image: 'hangout.jpg',
    accent: '#C99A4A', soft: '#E9B89A', surface: '#FFF6E8', ink: '#29241F',
    onAccent: '#191919', highlight: '#FFF6E8', dark: false, editorial: false,
    success: 'Good times are on the way.',
  },
  DATE: {
    label: 'Date', kicker: 'Just the two of us',
    description: 'Make a little time for someone special.',
    defaultTitle: 'Just Us', image: 'date.jpg',
    accent: '#713849', soft: '#C17E91', surface: '#F9E9EC', ink: '#35272B',
    onAccent: '#FFFFFF', highlight: '#F9E9EC', dark: false, editorial: true,
    success: 'Make it memorable.',
  },
  HIKING: {
    label: 'Hiking', kicker: 'Into the wild',
    description: 'Take the scenic route.',
    defaultTitle: 'Into the Mountains', image: 'hiking.jpg',
    accent: '#395746', soft: '#83936A', surface: '#DDD9CE', ink: '#252B26',
    onAccent: '#FFFFFF', highlight: '#DDD9CE', dark: false, editorial: false,
    success: 'The trail is calling.',
  },
  NIGHT_OUT: {
    label: 'Night Out', kicker: 'After hours',
    description: 'The night is still young.',
    defaultTitle: 'After Hours', image: 'night-out.jpg',
    accent: '#9272DD', soft: '#B6A4D9', surface: '#171525', ink: '#F6F3FC',
    onAccent: '#171525', highlight: '#2B2245', dark: true, editorial: false,
    success: 'Tonight has potential.',
  },
  CUSTOM: {
    label: 'Custom Outing', kicker: 'Your kind of plan',
    description: 'Whatever you have in mind.',
    defaultTitle: 'Something Worth Remembering', image: 'custom.jpg',
    accent: '#ED5E39', soft: '#F1F0EC', surface: '#FAF9F6', ink: '#191919',
    onAccent: '#262626', highlight: '#E6E4DF', dark: false, editorial: false,
    success: "Let's make it happen.",
  },
};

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

export const EXPERIENCE_AUDIENCES = ['PUBLIC', 'FOLLOWERS'] as const;
export type ExperienceAudience = (typeof EXPERIENCE_AUDIENCES)[number];

/** Suggested quick-highlight chips for an experience field note. */
export const EXPERIENCE_HIGHLIGHTS = [
  'Best at sunrise',
  'Cash only',
  'Hidden entrance',
  'Quiet morning',
  'Book ahead',
  'Go at sunset',
  'Local guide',
  'Worth the walk',
] as const;

export interface ExperiencePlaceSummary {
  placeId: string;
  name: string;
  locality: string;
  imageUrl: string | null;
  category: string | null;
  attribution: string | null;
}

export interface ExperienceMediaSummary {
  id: string;
  url: string;
  mimeType: string;
  position: number;
}

export interface ExperiencePost {
  id: string;
  authorId: string;
  author: { id: string; name: string; avatarUrl: string | null };
  place: ExperiencePlaceSummary;
  caption: string;
  highlights: string[];
  audience: ExperienceAudience;
  status: 'PUBLISHED' | 'HIDDEN' | 'REMOVED';
  isOwner: boolean;
  media: ExperienceMediaSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface ExperienceFeedPage {
  items: ExperiencePost[];
  nextCursor: string | null;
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
