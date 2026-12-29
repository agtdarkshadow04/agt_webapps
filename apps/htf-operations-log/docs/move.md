# Moving the HTF Operations Log into the suite

What [HTF Operations Log 1.2](https://github.com/agtdarkshadow04/agt_htf_operations_log) does, and whether it is here yet. The
current app keeps running, untouched, until the maintainer switches. This file goes away with the last step.

## Steps

| Step | What it brings | State |
| --- | --- | --- |
| 1 | The archive and a log's page, the published CSV, and the upgrade of 1.x's data | Done |
| 2 | Search and filters, the pages of travellers and civilizations, timeline, statistics, Atom feed | |
| 3 | Writing with images, review, proposed changes, history, and the Managers' page | |
| 4 | Discord announcements, and the dashboard's Operations logs tab | |
| 5 | Comparing old and new on a copy of the data, then the first beta | |

## What it does today

| Feature | Details | Here |
| --- | --- | --- |
| Archive | Every published log as a card, the newest start date first | Yes |
| A log's page | Dates with the AGT stardate, places, coordinates, portal glyphs, names, links, and up to three images with caption and credit | Yes. The names lead to their pages in step 2 |
| Published CSV | Byte for byte what the HTF's sheet published, for the AGT History App. Uploaded images have absolute addresses | Yes |
| AGT History App | Links in the header, the archive and every log | On every log. The others: see below |
| Footer | CSV, HTF website, who maintains the archive | Yes |
| Search and filters | Words, dates, significance, event type, places, names, in the address | Step 2 |
| Travellers and civilizations | A page for each name, with its record | Step 2 |
| Timeline and statistics | By year, significance, event type, region and traveller | Step 2 |
| Atom feed | The most recently published logs | Step 2 |
| Roles | Travellers write. Archivists also review and publish. Managers also edit published logs directly | The accounts; what they can do in step 3 |
| Writing | A form with a preview, a character counter, drafts that save themselves, and a notice about similar logs | Step 3 |
| Review | Submit, withdraw, publish, request changes, reject, unpublish, delete, each in the log's history | Step 3 |
| Proposed changes | One open change for each published log, shown beside the current text | Step 3 |
| Managers' page | Every log, with search and a status filter | Step 3 |
| Images | PNG, JPEG, WebP and GIF up to 10 MB. Until a log is published, only its author, Archivists and the Admin see its images | Seeing them, My images and the dashboard's Images tab. Uploading in step 3 |
| Discord | Announces a log when it is first published | Step 4. What 1.x announced is kept, so nothing is announced twice |
| Members | Local and AGT accounts | Yes, with Remember me and signing out everywhere |
| Dashboard | Operations logs, Members, Settings, Server log, Audit log, Import, Backup & restore, Account | All but Operations logs (step 4) and Import (see below) |

## What changes on purpose

- Members' names have at most 42 characters, and each exists once, as in every AGT app. The upgrade shortens and numbers
  names where it must.
- A log's text stays plain text, without the suite's Markdown editor: the CSV gives it to the AGT History App as it is.
- The installation without Docker is gone, as in every app of the suite.

## Open questions

| Question | Recommendation | Until it is decided |
| --- | --- | --- |
| Does the app keep the HTF's teal colours and its logo? | Yes, as this app's one documented, permanent deviation. The core would let an app name its logo and accent colours, and everything else stays shared | The standard AGT look |
| Does the import of the HTF's sheet move in? | No. The archive has been imported, and members write logs in the app | Not here |
| Does the History App keep its link in the header and its panel above the archive? | A header button, but no panel: it fits the shared header, and the log's page has the link too | Only on every log |
