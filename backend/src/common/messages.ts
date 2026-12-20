/**
 * Single source of truth for all API message strings (errors, success flags,
 * and human-readable labels). Change a message once here and it updates
 * everywhere. Modules import { MESSAGES } instead of inlining strings.
 */
export const MESSAGES = {
  ADMIN: {
    BANNER_NOT_FOUND: 'Discovery banner not found.',
    ACCESS_REQUIRED: 'Admin access is required',
    REPORT_NOT_FOUND: 'Board report not found',
    REPORT_ALREADY_REVIEWED: 'This report has already been reviewed',
    BOOTSTRAP_REQUIRED:
      'Only a deployment administrator can manage staff access',
    PROTECTED_ACCOUNT: 'Remove staff access before restricting this account',
    ACCOUNT_CONFIRMATION:
      'Confirm the account ID to permanently delete this account',
    MEMBER_NOT_FOUND: 'Board collaborator not found',
    SUSPENDED_ACCOUNT: 'This account is suspended',
  },
  REPORTS: {
    BOARD_UNAVAILABLE: 'This board is unavailable for reporting',
    USER_UNAVAILABLE: 'This user is unavailable for reporting',
    SELF_REPORT: 'You cannot report your own account',
    SUBMITTED: 'Report sent for review',
  },
  SAVED_PLACES: {
    NOT_FOUND: 'This place is no longer in the catalog',
    SAVED: 'Place saved',
    REMOVED: 'Place removed from saved places',
  },
  SOCIAL: {
    BLOCK_SELF: 'You cannot block your own account',
    BLOCK_NOT_FOUND: 'This blocked account was not found',
    USER_BLOCKED: 'This action is unavailable for this account',
  },
  AUTH: {
    EMAIL_EXISTS: 'An account with this email already exists',
    USERNAME_TAKEN: 'That username is already taken',
    USERNAME_INVALID: 'Use 3–20 letters, numbers or underscores',
    INVALID_CREDENTIALS: 'Invalid credentials',
    INVALID_REFRESH_TOKEN: 'Invalid or expired refresh token',
    USER_NOT_FOUND: 'User not found',
    GOOGLE_NO_EMAIL: 'Google account has no verified email',
    GOOGLE_ID_TOKEN_INVALID: 'Invalid Google sign-in token',
    GOOGLE_ID_TOKEN_EXPIRED: 'Google sign-in session expired — try again',
    LOGOUT_SUCCESS: 'Logged out successfully',
    INVALID_RESET_TOKEN: 'Invalid or expired reset token',
    PASSWORD_RESET_EMAIL_SENT:
      'If an account exists with this email, a password reset link has been sent',
    PASSWORD_RESET_SUCCESS: 'Password has been reset successfully',
    SESSION_NOT_FOUND: 'Session not found',
  },
  BOARDS: {
    FREEFORM_COMING_SOON:
      'Freeform boards are coming soon. Create a Standard plan instead.',
    WORKSPACE_CONFLICT:
      'This trip changed while you were editing. Reload the latest version and try again.',
    CANVAS_CONFLICT:
      'A collaborator moved a card. The latest layout has been restored.',
    EMPTY_CANVAS_PATCH:
      'Provide at least one position or size change per card.',
    UNSCHEDULED_SECTION:
      'Move the items into a trip day to clear this section.',
    UNSCHEDULED_TITLE: 'Unscheduled',
    TOO_MANY_TRIP_DAYS: 'A trip can contain up to 60 days.',
    INVALID_DAILY_HOURS: 'The daily end time must be after the start time.',
    ITINERARY_ENTRY_NOT_FOUND: 'This itinerary entry no longer exists.',
    ITINERARY_SHARE_PRIVATE:
      'Make the trip public before publishing an itinerary link.',
    ITINERARY_SHARE_NOT_FOUND: 'This itinerary link is unavailable.',
    INVALID_EXPENSE_RATE:
      'Provide a positive exchange rate or use the budget currency.',
    INVALID_EXPENSE_SPLIT:
      'The split amounts must add up to the expense and include only travelers on this board.',
    EXPENSE_NOT_FOUND: 'This expense no longer exists.',
    BUDGET_CURRENCY_LOCKED:
      'Choose the base currency before recording expenses.',
    TOO_MANY_EXPENSES: 'This trip has reached its expense limit.',
    NOT_FOUND: 'Board not found',
    SECTION_NOT_FOUND: 'Section not found',
    ITEM_NOT_FOUND: 'Item not found',
    NEED_EDITOR_ACCESS: 'You need Member or Admin access to edit this board',
    OWNER_ONLY: 'Only a board admin can do this',
    COMPLETED:
      'This board is complete and read-only. Duplicate it to continue planning.',
    MANAGE_ADMINS: 'Only the board creator can manage other admins',
    SECTION_NOT_IN_BOARD: 'Section does not belong to this board',
    ROUTING_NOT_CONFIGURED: 'Driving routes are unavailable on this server',
    INVALID_TRIP_DATES: 'The trip must end on or after its start date',
    INVALID_TRIP_CLOCKS:
      'Select a date for each time and use the next date for an overnight plan',
    TRIP_DAYS_MINIMUM:
      'Delete unused days individually before reducing the day count',
    INVALID_TRIP_MEMBERS:
      'One or more selected travelers are no longer available',
    ROUTING_UNAVAILABLE:
      'The driving route could not be loaded. Try again shortly.',
    ITEM_NOT_IN_BOARD: 'Item does not belong to this board',
    EMPTY_FRAME:
      'Frame needs at least one of canvasX, canvasY, canvasW or canvasH',
    INVALID_REORDER: 'orderedItemIds must contain exactly the section items',
    BATCH_EMPTY: 'Provide at least one item to move or copy',
    USER_EMAIL_NOT_FOUND: 'No user with that email',
    ALREADY_OWNER: 'You already own this board',
    ALREADY_MEMBER: 'User is already a member of this board',
    MEMBER_NOT_FOUND: 'Board collaborator not found',
    INVITATION_INVALID: 'This board invitation is invalid or has expired',
    INVITATION_DELIVERY_FAILED:
      'Could not send the board invitation. Try again later',
    CANNOT_CHANGE_OWNER_ROLE: 'Cannot change the owner role',
    CANNOT_REMOVE_OWNER: 'Cannot remove the board owner',
    DELETED: 'Board deleted',
    COPY_SOURCE_NOT_PUBLIC: 'Only public boards can be copied',
    CHECKLIST_GROUP_NOT_FOUND: 'Checklist group not found',
    CHECKLIST_TASK_NOT_FOUND: 'Checklist task not found',
    CHECKLIST_MEMBER_INVALID:
      'Assign this task to a current member of the board',
    CHECKLIST_ORDER_INVALID:
      'orderedTaskIds must contain every task in this checklist exactly once',
    CHECKLIST_GROUP_ORDER_INVALID:
      'orderedGroupIds must contain every shared checklist group exactly once',
    CHECKLIST_LIMIT_REACHED: 'This checklist has reached its task limit',
    CHECKLIST_TEMPLATE_EMPTY:
      'Choose at least one starter list that is not already on this board',
    CHECKLIST_TEMPLATE_GROUP_LIMIT:
      'Not enough room for all selected starter lists',
    ANNOUNCEMENT_NOT_FOUND: 'Announcement not found',
    ANNOUNCEMENT_LIMIT_REACHED: 'This board has reached its announcement limit',
    ANNOUNCEMENT_INVALID: 'Enter an announcement title and message',
    NOTE_NOT_FOUND: 'Board note not found',
    NOTE_LIMIT_REACHED: 'This board has reached its note limit',
    NOTE_INVALID: 'Enter a note title and content',
    NOTE_REFERENCE_INVALID: 'The selected place or day is not on this board',
  },
  BOARD_TAXONOMY: {
    NOT_FOUND: 'Board category not found',
    SLUG_EXISTS: 'A board category with that slug already exists',
    INACTIVE: 'That board category is not available',
    DELETED: 'Board category deleted',
  },
  PLACES: {
    PROVIDER_LIMIT: 'The places provider request limit has been reached',
    PROVIDER_UNAVAILABLE:
      'The selected places provider is temporarily unavailable',
    CATALOG_INVALID_QUERY: 'The catalog request contains invalid input',
    CATALOG_NOT_FOUND: 'The requested catalog record was not found',
    CATALOG_UNAVAILABLE: 'The places catalog is temporarily unavailable',
    CATALOG_CONFLICT:
      'The record conflicts with an existing record or a geographic or category relationship',
    SEARCH_FAILED: 'Places search failed',
    DETAILS_INVALID: 'Invalid place reference',
    DETAILS_FAILED: 'Could not load place details',
    PHOTO_INVALID: 'Invalid place photo reference',
    PHOTO_FAILED: 'Could not load place photo',
    WEATHER_NOT_CONFIGURED: 'Weather forecasts are currently unavailable',
    WEATHER_REQUEST_FAILED: 'Could not load the forecast. Try again shortly.',
    WEATHER_DATE_INVALID: 'Choose a valid calendar date',
  },
  COMMENTS: {
    NOT_FOUND: 'Comment not found',
    EMPTY_BODY: 'Comment cannot be empty',
    NOT_AUTHOR: 'You can only delete your own comments',
  },
  FOLLOWS: {
    SELF_FOLLOW: 'You cannot follow yourself',
    UNFOLLOW_SELF: 'You cannot unfollow yourself',
    REQUEST_NOT_FOUND: 'This follow request is no longer available',
    REQUEST_ALREADY_HANDLED: 'This follow request has already been handled',
    PROFILE_PRIVATE: 'Follow this account to view its profile',
  },
  CHAT: {
    IMAGES_DISABLED: 'New photo messages are disabled',
    IMAGE_UNAVAILABLE: 'Chat image storage is temporarily unavailable.',
    IMAGE_NOT_FOUND: 'Chat image not found.',
    IMAGE_NOTIFICATION: 'Sent a photo',
    CONVERSATION_NOT_FOUND: 'Conversation not found',
    NOT_A_MEMBER: 'You are not a member of this conversation',
    SELF_DM: 'You cannot start a conversation with yourself',
    EMPTY_MESSAGE: 'Message cannot be empty',
    INVALID_MESSAGE: 'Enter a message of at most 2,000 characters',
    INVALID_MENTION:
      'Choose people from this conversation to mention, and keep mentions to 20 people per message',
    CLIENT_ID_CONFLICT: 'This message identifier has already been used',
    INVALID_READ_POSITION: 'The read position must belong to this conversation',
    SEND_FAILED: 'The message could not be sent',
    SEND_LIMIT: 'Wait a moment before sending another message',
    GROUP_MEMBERS_REQUIRED:
      'A group conversation needs at least one other member',
    TOO_MANY_MEMBERS: 'Group conversations are limited to 50 members',
    NOT_BOARD_MEMBER: 'Only board members can access this board chat',
    USER_NOT_FOUND: 'User not found',
    DIRECT_USER_REQUIRED: 'A direct conversation needs a user to message',
    GROUP_ADMIN_ONLY: 'Only the group creator can invite members',
    GROUP_NAME: 'Group chat',
    POLLS_GROUP_ONLY: 'Polls are available in group and trip chats',
    POLL_INVALID: 'Enter a question and two to six distinct options',
    POLL_NOT_FOUND: 'This poll is unavailable',
    POLL_OPTION_INVALID: 'Choose one of the options in this poll',
  },
  INVITATIONS: {
    TARGET_REQUIRED: 'Select individual travelers or a chat group',
    NOT_FOUND: 'This invitation is unavailable or has expired',
    GROUP_UNAVAILABLE: 'Choose a group you belong to',
  },
  UPLOADS: {
    NO_FILE: 'No file was uploaded',
    INVALID_TYPE: 'Only JPEG, PNG, WebP and GIF images are allowed',
    TOO_LARGE: 'Image exceeds the 5MB limit',
    UPLOAD_UNAVAILABLE: 'Image storage is temporarily unavailable',
  },
  EXPERIENCES: {
    NOT_FOUND: 'This experience is unavailable',
    FORBIDDEN: 'You can only change your own experience',
    INVALID_CONTENT: 'Add a place and write a tip or attach at least one photo',
    CAPTION_TOO_LONG: 'Keep the tip to 1,200 characters or fewer',
    INVALID_PLACE: 'Choose a place from the catalog',
    INVALID_MEDIA: 'One or more photos are invalid or already used',
    TOO_MANY_MEDIA: 'Attach up to six photos',
    DUPLICATE_MEDIA: 'Each photo can only be used once',
    INVALID_CURSOR: 'The feed cursor is invalid',
    INVALID_AUDIENCE: 'Choose Public or Followers',
    INVALID_IDEMPOTENCY: 'Provide a valid publish key',
    PLACE_UNAVAILABLE: 'This place is not available in the catalog right now',
    PUBLISHED: 'Experience published',
    UPDATED: 'Experience updated',
    DELETED: 'Experience deleted',
  },
  SETTINGS: {
    DELETE_EMAIL_MISMATCH:
      'Enter the email address on this account to confirm deletion',
    DELETE_PASSWORD_MISMATCH:
      'Enter your current password to delete this account',
    NOT_FOUND: 'Settings not found',
    UPDATED: 'Settings updated successfully',
    INVALID_CURRENCY: 'Unsupported currency code',
  },
  PUSH: {
    TOKEN_REGISTERED: 'Push token registered',
    TOKEN_REMOVED: 'Push token removed',
  },
  NOTIFICATIONS: {
    READ: 'Notifications marked as read',
  },
  REACTIONS: {
    TARGET_NOT_FOUND: 'Reaction target not found',
    INVALID_TARGET_IDS: 'targetIds must contain between 1 and 50 ids',
    INVALID_EMOJI: 'Reaction must be a single emoji',
    NO_ACCESS: 'You cannot react to this',
  },
  COMMON: {
    UPDATED: 'Updated successfully',
    DELETED: 'Deleted successfully',
  },
} as const;

export type MessageKey = keyof typeof MESSAGES;
