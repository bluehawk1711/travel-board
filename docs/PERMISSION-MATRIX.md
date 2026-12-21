# Board permission matrix

My Boards and Saved apply current board visibility. Owners and current members retain access to their boards. A public bookmark only appears while its board is public and unarchived.

Status: the live database stores `OWNER`, `EDITOR` and `VIEWER`. The interface labels these Admin, Member and Viewer. The first per-member capability, `editBoardContent`, shared/private checklists, announcements and shared/private board notes are enforced in the service layer and exposed in web and Expo source; physical-device acceptance is still owner-run. The remaining roadmap rows are extension plans.

| Capability | Owner / Admin | Editor / Member | Viewer |
|---|---|---|---|
| Read board, map, place detail and shared plan | Yes | Yes | Yes |
| View board overview | Yes | Yes | Public boards only |
| Manage own board push mute preference | Yes | Yes | Yes |
| Add/edit/reorder places, days, itinerary, layout and shared expenses | Yes | Yes by default; Admin may override | No by default; Admin may override |
| Search and add a place to a day from the Scoutboard map | Yes | Yes by default; Admin may override | No by default; Admin may override |
| Change board lifecycle, visibility, invitations or member permissions | Yes | No | No |
| Complete or delete the board | Yes | No | No |
| Send chat messages and vote in polls | Yes | Yes | Existing chat policy |
| Manage shared checklist groups and tasks | Effective content-edit permission | Effective content-edit permission | No |
| Complete an assigned shared checklist task | Yes | Yes | Yes, only when assigned to self |
| Create/manage a private checklist | Own private lists | Own private lists | Own private lists |
| Read shared checklist groups | Yes | Yes | Yes |
| Read private checklist groups | Only groups created by self | Only groups created by self | Only groups created by self |
| Read and mark board announcements read | Yes | Yes | Yes |
| Post, edit, pin or delete board announcements | Effective content-edit permission | Effective content-edit permission | No |
| Read shared board notes | Yes | Yes | Yes |
| Read private notes | Own notes only | Own notes only | Own notes only |
| Create/edit/delete shared board notes | Effective content-edit permission | Effective content-edit permission | No |
| Create/edit/delete personal notes | Own notes while board is editable | Own notes while board is editable | Own notes while board is editable |
| Change profile visibility | Account owner | No | No |
| View private profile content and follower/following lists | Account owner; approved followers | No unless approved | No unless approved |
| Send/cancel a follow request | Any signed-in user; public profiles follow immediately | Same | Same |
| Review, accept or decline requests | Profile owner | No | No |
| Remove a follower | Profile owner | No | No |
| Block users, report profiles/boards | Any signed-in user (account-level) | Same | Same |
| Manage saved places | Own private collection | Own private collection | Own private collection |
| Report a board they can view | Any signed-in user; public boards only | Same | Same |
| Copy a public board | Any signed-in user unless a block exists with the owner | Same | Same |

`editBoardContent` applies to existing Editor-gated writes, including place/day edits, canvas layout, itinerary, budget settings and shared expenses. The Scoutboard map search/add-day flow uses the existing item-create guard; place detail read views and nearby search remain public read access. `null` means inherit the stored role default; `true` grants these content writes to a Viewer or preserves them for an Editor; `false` restricts an Editor. The override never grants lifecycle or member-management authority. A role change clears the override. A completed board remains read-only regardless of permission.

Admins change the override through `PATCH /boards/:id/members/:userId/permissions` and can reset it by sending `{ "editBoardContent": null }`. The member list and board detail include effective permission state. The API transaction locks the board, verifies the caller is an Admin and confirms the target is a current non-Admin member. `BoardsService.requireWorkspaceMember` enforces the effective capability for the existing write routes; interface state is not authorization.

Migration `0025` adds the override table with a constrained permission key and membership foreign key. Migration `0026` makes the optional audit actor nullable on account deletion so removing an Admin does not accidentally remove the grant. Existing memberships receive no override and retain their previous role defaults.

This is one broad content-edit capability, not the complete granular matrix. Shared checklist authoring, announcement management and shared-note management use this existing capability; completion by an assigned member is a separate narrow operation. Independent controls for expenses, polls, sharing and social privacy still need their own data, API guards and tests.

Checklist privacy is enforced server-side: `GET /boards/:boardId/checklists` returns shared groups plus groups created by the current member. The service also filters private rows after its database query as defense in depth. Realtime checklist events intentionally omit group and task IDs; clients refetch instead of receiving other members' private metadata.

Announcements are member-readable. Read receipts are per announcement and member, while the API returns only the current member's timestamp and aggregate read count. Editors with effective content-edit access can manage announcements; a completed board is read-only. A create-time notification is optional and respects the recipient's Announcements push preference.

Board notes are separate from canvas NOTE blocks and day-section notes. The list endpoint returns shared notes plus only the caller's private notes; the client cache also includes the viewer ID. Members can create and manage their personal notes, including Viewers, while the board is editable. Shared-note writes require effective content-edit access. Both scopes become read-only when the board is completed. References to a place instance or day are validated against the current board. Note content and IDs are not sent in realtime events or included in public presentation/board-copy responses.
