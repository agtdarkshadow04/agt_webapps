# Moving the Knowledge Base into the suite

What [AGT Knowledge Base 3.1](https://github.com/agtdarkshadow04/agt_knowledge_base) does, and whether it is here yet. The
current app keeps running, untouched, until the maintainer switches. This file goes away with the last step.

## Steps

| Step | What it brings | State |
| --- | --- | --- |
| 1 | Articles: reading, searching, writing, security levels, and what Moderators set | Done |
| 2 | Tags with their colours, the list's filters, and rows instead of cards | Done |
| 3 | History: earlier versions, comparing and restoring them | Done |
| 4 | Thumbnails, sharing and downloads | Done |
| 5 | "Was this helpful?", the Feedback page and the dashboard's Data tab | Done |
| 6 | [Moving the data](../move/README.md) from PostgreSQL | Done |
| 7 | [Comparing old and new](../move/README.md#2-try-it-beside-the-old-one) on a copy of the data, then the release | The maintainer compares |

## What it does today

| Feature | Details | Here |
| --- | --- | --- |
| Roles | Editors write and change articles. Moderators also change protected ones, pin, protect, verify, restore, delete, and manage tags | Yes |
| Security levels | 0 to 5 decide what a member reads and which level they may give. Visitors read 0. Nothing hints at an article above the reader's level | Yes |
| Public browsing | The Admin can close the articles and their images to visitors | Yes |
| Articles | Title 3–180 characters, text 20–250,000. A change names the version it was made on | Yes |
| Versions | Every change, a pin too, keeps the whole article. A member sees only versions at or below their level | Yes |
| Front page | Title and subtitle, cards with an excerpt, 12 at a time, pinned first | Yes |
| Search and orders | Title and text, the title counting more. By update, creation, title or best match, in the address | Yes |
| Filters | Tag, level, pinned, protected, verified | Yes, in the shared Filters dialog |
| Cards or rows | A display setting | Yes |
| Tags | Up to 12 for each article, from one list with colours that Moderators manage; the picker can create one | Yes |
| History | Every version, comparing any two, and restoring one as a new version | Yes. Instead of two whole texts, the page shows what changed, line by line |
| Thumbnails | One of the article's images, or another that the browser crops to 640×360 | Yes |
| Share | The permanent link, copied or given to the browser's share menu | Yes, below the article. One that visitors may read also has links to other sites, as in Dispatch |
| Downloads | Markdown and PDF, for members who turn them on | Yes. In the Markdown file, links to images start with the site's address, so they work outside it |
| Contents pane, Back to top | Beside an article | The pane, from the core |
| "Was this helpful?" | Members answer once for each article. Moderators see the counts, never who answered | Yes |
| Images | PNG, JPEG, WebP and GIF up to 10 MB, seen by whoever may read an article or a version that shows them. My images, and the dashboard's Images tab | Yes |
| Members | Local and AGT accounts, Remember me, signing out everywhere | Yes |
| Dashboard | Data, Images, Members, Settings, Backup & restore, both logs, Account | Yes |
| Data tab | Statistics, and every article with filters | Yes. The articles are counted for each of the six levels |
| API tab | The API document as a page | No, see below |
| Languages | All 10 | Yes |

## What changes on purpose

- The visual editor is gone. Both writing apps use the suite's Markdown editor.
- HTML in an article is shown as text, as everywhere in the suite. It was refused when saving.
- Saving an article without a change makes no version. It was an error.
- Display names are up to 42 characters and unique, as in every AGT app. Moving the data shortens and numbers existing ones
  where it has to, and lists them.
- A deleted tag leaves every article at once, so there are no orphaned references to clean up. A tag whose colour is too dark
  to read is shown in a lighter shade of it, and so is the red of Top Secret.
- The old levels Public, Internal and Admin become 0, 1 and 5: the same readers, under the names every AGT app uses.
- Members have no email address, and sign in with their username.
- The dashboard's API tab is gone. The document stays at `/api/openapi.json`.
- Old server and audit logs stay with the old installation. Backups never had them.
- PDF downloads stay, as this app's own feature.
- What 3.x lists as deprecated is not moved in.
