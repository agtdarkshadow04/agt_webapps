# How AGT Dispatch works

What each part does and what must not break, for whoever changes it. What the core and the libraries do is in their own
READMEs. The decisions behind it are in [`PLAN.md`](PLAN.md), and the API's conventions in [`API.md`](API.md).

## Roles and levels

The roles are `Reader < Reporter < Editor < Chief Editor` (`src/lib/api.ts`). What a member may read depends on their
security level (0 to 5), not on their role. For an AGT account, both come from AGT IAM at every sign-in. A member's display
name is their byline. Deleting a member keeps their articles, with the name as text.

`src/lib/articleRules.ts` has the only rules of who may do what: `canSeeArticle()` and `allowedArticleActions()`. The
server enforces them, and the pages use them to offer only what is allowed. `writing.test.ts` and `articleRules.test.ts`
change with them.

## Reading

`server/articleRoutes.ts`, `ArticlePage.tsx`, `ArticleTable.tsx`

- Readers find an article only through `READABLE` in `server/repository.ts`: published, not deleted, and at most their
  level (visitors 0). Every query that returns or counts articles for readers uses it: lists, search, author pages,
  statistics and the feed. An unreadable article answers `404`, and never a shortened text.
- The routes read `request.viewer` through `readerLevel()`, never a cookie.
- The article page is the core's `Reader`; its chips, facts and buttons are Dispatch's.
- Chief Editors manage the categories in a dialog (`CategoriesPanel.tsx`), also the civilizations added by hand.

## Discovery

`server/discoveryRoutes.ts`, `src/lib/articleSearch.ts`

- `ftsQuery()` puts every searched word in quotes, so the syntax of SQLite's search never reaches the index. Every write of
  an article keeps the index `articles_fts` in step.
- An author's page is `404` for a deleted member, and when the reader may read none of their articles.
- The Atom feed holds level 0 only, in the order of publishing, so that a backdated article still appears. It needs
  `site.publicUrl`. Share links are offered for level 0 only.

## The article list

`ArticlesPane.tsx`, `src/lib/articleList.ts`, `src/lib/articleSort.ts`

- One list, which is also the front page, narrowed by `ListFilters`. `statusesFor()` and `allowedFilters()` say what each
  role may filter by. The pages of 1.2 and earlier (`?page=review` and others) are links to its filters
  (`legacyPageFilters()`).
- Members get `GET /api/member/articles?scope=list`, with checkboxes and actions. Visitors get the search's results.
- An action on several articles does one step per article (`bulkTargets()`), after a confirmation, and says how many
  worked.
- Sorting goes through a fixed list of keys on the server (`SORT_KEYS`), and a cursor is only good for its own order.
- Categories and Statistics open as dialogs over the list (`dialogOfView()` in `src/lib/pages.ts`).

## Writing and review

`server/articleWorkflow.ts`, `server/articleWriteRoutes.ts`, `WritePage.tsx`, `ArticleLists.tsx`

- `ArticleService` has every step: drafts, submitting and withdrawing, approving with an optional later date, asking for
  changes, rejecting, publishing, unpublishing, pinning, editing, deleting and restoring. Each one takes the article's
  `version` and adds a row to `article_events`; only an author's own edits before approval do not.
- Nobody sets a level above their own. Before approval, the level that counts for who may see an article is the suggested
  one, afterwards the final one.
- The Admin moderates articles of every level, but never edits a text or decides on a proposed edit.
- Editors edit a published article directly, unless a submitted edit waits for a decision (`409 revision_open`). A
  Reporter's edit is a proposal: a draft that only they know about, until they submit it. A draft never keeps an Editor
  from editing.
- What saves itself goes straight into the article while nobody else has it: a new article, one in the status `draft`, and a
  proposed edit that was not submitted (`isOwnDraft()` in `src/lib/articleForm.ts`). Every other change waits for **Save** as
  a private draft of the core (`server/drafts.ts`), which the write ends in the same transaction. One member has both only
  after taking an article back to a draft with a private draft left: then that one is saved or discarded first.
- A private draft stays while its article can be restored, and goes with it for good.
- Raising an article above level 0 also cancels its announcement and unpins it, in the same write.
- Once approved, an article is deleted only by a Chief Editor or the Admin; its author can ask for it. It can be restored
  for 30 days.
- `scheduleArticleJob()` runs every five minutes: it publishes what is due, and deletes for good what was deleted 30 days
  ago.
- `ManagedArticles` shows articles with their actions in the dashboard. An `ArticleSource` (`src/lib/writingApi.ts`) says
  whether it calls the members' routes or the Admin's.

## Images

`server/images.ts`

- An article uses the images that its text and its cover address name, however the address is written, its cover image, and
  those of an undecided proposed edit. The server finds them, never the browser, and records them with every write.
- A writer may add only images they uploaded (`checkReferences()`). Every write of content needs this check, or a member
  could show an image they were never allowed to see.
- `readable` says who may see an image: those who may see an article that shows it.

## Export and import

`server/articleExport.ts`, `src/lib/articleMarkdown.ts`, `src/lib/articleImport.ts`, `ImportDialog.tsx`

- An exported article is a Markdown file with a YAML header; several come as a ZIP. Members export their own articles, and
  published ones they can read. The Admin exports every article but drafts and deleted ones. The audit log gets the number
  only.
- The import reads the files in the browser and saves each as a draft through the normal route. The server never receives
  a file: do not add a route for it. A changed value, such as an unknown category, is shown before importing.

## Civilizations

`server/civilizations.ts`, `server/listFetch.ts`, `src/lib/civilizations.ts`, `CivilizationsPanel.tsx`

- The list comes from the AGT directory, a CSV at `civilizations.sourceUrl`. The Admin syncs it by hand or on a schedule,
  and selects which civilizations writers can choose.
- `ListFetcher` sends one `GET`, without credentials or redirects, with a time and size limit, and takes only the
  expected type. The request runs outside the data write, one at a time.
- `applyDirectory()` adds new entries unselected, marks those that are gone, and deletes nothing. A failed sync changes
  nothing and says why. Entries added by hand are never touched, and can be deleted while no article names them.
- `docs/civilizations-seed.csv` is what a new installation starts with. A migration was made from it: never edit either.

## Discord

`server/discord.ts`

- Two webhooks (`DISCORD_WEBHOOKS` in `server/config.ts`): announcements of level-0 articles that an Editor chose to
  announce, and messages to staff about what waits for them.
- Messages are queued in the event's own write, and checked again before sending: one about an article that is no longer
  public, or that nobody has to handle any more, is not sent.
- A message holds only what readers of its channel may know. The README lists every message.

## Embed

`server/embed.ts`, `src/embed/`, `src/lib/embed.ts`, `EmbedDialog.tsx`

- `/embed` shows the headlines of level-0 articles to the sites in `embed.allowedOrigins`. It is served at that address
  only, reads no cookie, keeps nothing in the browser, and works from 280 px.
- Its options are in its address, and an invalid one means its default. The dialog in the footer writes the code.
- Dispatch never shows the embed in a frame of its own: opening the preview uses a new tab.

## Data and upgrades

`server/db.ts`

- `MIGRATIONS` is Dispatch's own list. `BEFORE_THE_CORE` is the single list of 1.x and is never edited. `MOVE_TO_CORE` hands
  the members, images, AGT accounts and Discord messages of a 1.x database to the core and the libraries, once, after a
  backup that 1.x can restore.
- `server/test/articles-schema.test.ts` checks the seeded categories and civilizations.

## Tests

- `server/test/helpers.ts` has `seedArticle()` beside the core's helpers. The core and the libraries test their own rules,
  so Dispatch's tests cover its roles, levels and wiring.
- The browser tests write articles straight into the database (`tests/e2e/seed.ts`), with their rows in `articles_fts`.
- They use three fake services on this machine: AGT IAM (port 4182), Discord (4183), and the civilization directory
  (4184, `fake-directory.ts`). `tests/fixtures/civilizations/civilizations.csv` is a part of the real directory, kept byte
  for byte.
