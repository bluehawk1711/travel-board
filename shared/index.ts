/**
 * Travel Board — shared brand & design tokens.
 *
 * Single source of truth for values that must stay in sync across the
 * NestJS API, the Next.js web app, and the Expo mobile app: app identity,
 * version, and the Terra Nova Travel design language
 * (see `stitch_travel_board_ui/terra_nova_travel/DESIGN.md`).
 *
 * Platform-specific token *implementations* (CSS variables in
 * `web/app/globals.css`, React Native objects in `mobile/src/constants/theme.ts`)
 * are derived from these values — update here first.
 */

export const APP = {
  name: 'Travel Board',
  /** Plural form used in marketing copy, headers and SEO titles. */
  namePlural: 'Travel Boards',
  tagline: 'Discover, plan, and share trips together',
  description:
    'Travel Board is a Pinterest-style social platform where people discover, create, save, and collaboratively plan trips through shareable travel boards.',
  /** Semantic version, mirrored in mobile/app.json and web/package.json. */
  version: '1.0.0',
  companyName: 'Travel Board',
  supportEmail: 'support@travelboard.app',
  urls: {
    web: 'https://travelboard.app',
    privacy: 'https://travelboard.app/privacy',
    terms: 'https://travelboard.app/terms',
  },
} as const;

/**
 * Terra Nova Travel core palette. Hex values here are the *light mode*
 * canonical colors; dark variants live in each platform's theme
 * implementation (globals.css / theme.ts) but must map 1:1 to these keys.
 */
export const BRAND_COLORS = {
  /** Canvas — warm parchment page background. */
  background: '#FAF9F6',
  /** Primary text — warm slate. */
  text: '#191716',
  /** Terracotta — the brand accent. */
  primary: '#FA5438',
  primaryDark: '#D93D22',
  primaryContainer: '#FFECE8',
  /** Confirmed/success green (trip status, live presence). */
  tertiary: '#0E7453',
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
    /** Page/screen background. */
    background: { light: '#FAF9F6', dark: '#141210' },
    /** Primary foreground text. */
    foreground: { light: '#191716', dark: '#FAF9F6' },
    /** Card/popover surface. */
    surface: { light: '#FFFFFF', dark: '#1C1917' },
    /** Slightly elevated surface (nested cards, inputs). */
    surfaceElevated: { light: '#F4F2ED', dark: '#221F1D' },
    /** Primary action color (terracotta). Same in both modes. */
    primary: { light: '#FA5438', dark: '#FA5438' },
    /** Deeper terracotta — hover/pressed states, gradient bottoms. */
    primaryDark: { light: '#D93D22', dark: '#FF8A73' },
    /** Primary foreground on primary (white). */
    primaryForeground: { light: '#FFFFFF', dark: '#FFFFFF' },
    /** Primary container (tinted terracotta for hover/selected). */
    primaryContainer: { light: '#FFECE8', dark: '#3A1A13' },
    /** Secondary/muted surface. */
    secondary: { light: '#F4F2ED', dark: '#221F1D' },
    secondaryForeground: { light: '#191716', dark: '#FAF9F6' },
    /** Muted text / placeholder. */
    muted: { light: '#F4F2ED', dark: '#221F1D' },
    mutedForeground: { light: '#6A645D', dark: '#A8A29B' },
    /** Accent (hover/selected tinted terracotta). */
    accent: { light: '#FFECE8', dark: '#3A1A13' },
    accentForeground: { light: '#D93D22', dark: '#FFB4A6' },
    /** Destructive/red. */
    destructive: { light: '#BA1A1A', dark: '#FFB4AB' },
    destructiveForeground: { light: '#FFFFFF', dark: '#690005' },
    /** Success/green (trip status, presence). */
    success: { light: '#0E7453', dark: '#4FB98C' },
    successForeground: { light: '#FFFFFF', dark: '#002113' },
    successContainer: { light: '#E3F7EE', dark: '#12352A' },
    /** Golden hour — ratings, bookmark saves, editor picks. */
    golden: { light: '#E08722', dark: '#F0A94B' },
    /** Ocean cyan — maps, transit, AI assistant, info toasts/badges. */
    info: { light: '#1C7ED6', dark: '#5AA3E8' },
    /** Pure white for text/icons composited over photography. */
    onImage: { light: '#FFFFFF', dark: '#FFFFFF' },
    /** Hairline borders / dividers. */
    border: { light: '#ECE8E1', dark: '#2E2A27' },
    /** Input background. */
    input: { light: '#ECE8E1', dark: '#2E2A27' },
    /** Focus ring. */
    ring: { light: '#FA5438', dark: '#FA5438' },
    /** Overlay/scrim on top of photography. */
    scrim: { light: 'rgba(25, 23, 22, 0.55)', dark: 'rgba(0, 0, 0, 0.6)' },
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
      light: '0 10px 24px -2px rgba(250, 84, 56, 0.42)',
      dark: '0 10px 24px -2px rgba(250, 84, 56, 0.5)',
    },
  },
  /**
   * Shadow *tints* (RN needs a solid shadowColor per elevation; web encodes
   * them inside the CSS strings above). Warm-tinted, never neutral gray.
   */
  shadowColors: {
    card: '#1C1410',
    nav: '#231712',
    fab: '#FA5438',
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
export const UI_MESSAGES = {
  COMMON: {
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
    /** Typed blocks (EDITOR_V2_PLAN.md Phase 4.1). */
    INVALID_TIME: 'Use a 24-hour time like 09:30',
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
    MANUAL_PLACE_ACTIVE: 'Manual place — not linked to Google Places',
    /** Canvas add menu (EDITOR_V2_PLAN.md Phase 2). */
    CANVAS_ADD: 'Add to canvas',
    CANVAS_ADD_STOP: 'Add stop',
    CANVAS_ADD_DAY: 'Add day',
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
