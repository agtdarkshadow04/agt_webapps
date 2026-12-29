# Moving the HTF Operations Log into the suite

What [HTF Operations Log 1.2](https://github.com/agtdarkshadow04/agt_htf_operations_log) does, and whether it is here yet. The
current app keeps running, untouched, until the maintainer switches. This file goes away with the last step.

## Steps

| Step | What it brings | State |
| --- | --- | --- |
| 1 | The archive and a log's page, the published CSV, and the upgrade of 1.x's data | Done |
| 2 | Search and filters, the pages of travellers and civilizations, timeline, statistics, Atom feed | Done |
| 3 | Writing with images, review, proposed changes, history, and the Managers' page | Done |
| 4 | Discord announcements, and the dashboard's Operations logs tab | Done |
| 5 | [Comparing old and new](#the-comparison) on a copy of the data, then the first beta | The maintainer compares |

## What it does today

| Feature | Details | Here |
| --- | --- | --- |
| Archive | Every published log as a card, the newest start date first | Yes |
| A log's page | Dates with the AGT stardate, places, coordinates, portal glyphs, names, links, and up to three images with caption and credit | Yes |
| Published CSV | Byte for byte what the HTF's sheet published, for the AGT History App. Uploaded images have absolute addresses | Yes |
| AGT History App | Links in the header, the archive and every log | In the header and on every log |
| Footer | CSV, HTF website, who maintains the archive | Yes |
| Search and filters | Words, dates, significance, event type, places, names, in the address | Yes, in a Filters dialog as in every app |
| Travellers and civilizations | A page for each name, with its record | Yes |
| Timeline and statistics | By year, significance, event type, region and traveller | Yes. The statistics are a dialog |
| Atom feed | The most recently published logs | Yes |
| Roles | Travellers write. Archivists also review and publish. Managers also edit published logs directly | Yes |
| Writing | A form with a preview, a character counter, drafts that save themselves, and a notice about similar logs | Yes. The preview is the draft's own page |
| Review | Submit, withdraw, publish, request changes, reject, unpublish, delete, each in the log's history | Yes, on the log's page |
| Proposed changes | One open change for each published log, shown beside the current text | Yes |
| Managers' page | Every log, with search and a status filter | Yes: the archive, filtered by status |
| Images | PNG, JPEG, WebP and GIF up to 10 MB. Until a log is published, only its author, Archivists and the Admin see its images | Yes, with My images and the dashboard's Images tab |
| Discord | Announces a log when it is first published | Yes. What 1.x announced is kept, so nothing is announced twice |
| Members | Local and AGT accounts | Yes, with Remember me and signing out everywhere |
| Dashboard | Operations logs, Members, Settings, Server log, Audit log, Import, Backup & restore, Account | Yes, with an Images and a Discord tab. Import does not move in |

## The comparison

Start [a trial beside the live site](../README.md#a-trial-beside-the-live-site) with a backup of it. Open both side by side, and
look as a visitor, a Traveller, an Archivist and a Manager. Before the first beta there is no tag to check out: stay on `main`.
AGT members cannot sign in to the trial, so create a local member for each role in its **Members** tab.

First the CSV, which the AGT History App reads. With the live site's address in place of `logs.example.org`, this prints nothing
if both are the same:

```bash
cmp <(curl -fsS https://logs.example.org/api/published-logs.csv) <(curl -fsS http://localhost:8183/api/published-logs.csv)
```

| Look at | It should be |
| --- | --- |
| The archive as a visitor | The same logs in the same order, with the same number of them |
| Your longest logs, and those with images, coordinates or many names | The same text, images, portal glyphs, names and links |
| Search, filters, a traveller's page, the timeline and the statistics | The same logs and numbers |
| **Filters** with the author **Me** as a Traveller, in place of My logs | The same logs with the same status, note and history |
| **Moderation** as an Archivist, in place of Review | The same logs and proposed changes |
| **Filters** with **All statuses** as a Manager, in place of Manage | The same logs |
| The dashboard's Operations logs, Members, Images and Settings tabs | The same. A member's name of more than 42 characters is shorter |
| Writing: write a log with an image, submit, send back, publish, propose a change, delete | It works. Nothing here reaches the live site |

Anything that differs and is not in the next list is a mistake: please report it before you switch.

## What changes on purpose

- Members' names have at most 42 characters, and each exists once, as in every AGT app. The upgrade shortens and numbers
  names where it must.
- A log's text stays plain text, without the suite's Markdown editor: the CSV gives it to the AGT History App as it is.
- The installation without Docker is gone, as in every app of the suite.
- The import of the HTF's sheet is gone: the archive has been imported, and members write logs in the app.
- The AGT History App has a button in the header, without the panel above the archive.
- The HTF keeps its logo, name and teal colours. Everything else looks like the other AGT apps, without 1.x's magenta details.
- My logs, Review and Manage are one list: the archive, with filters for status and author that only members have. **Moderation**
  above it shows what waits for review. The former addresses lead there. Archivists also see every log this way, except other
  members' drafts; editing a published one directly is still for Managers.
- The steps of the review are on the log's page only, where the reviewer reads what they decide on. The dashboard's Operations
  logs tab opens a log the same way, unpublished ones too, which the Admin could not read in 1.x.
- **Notify Discord** is in a question that the first publication asks while announcements are on.
- The webhook's variable and setting have the names that every app uses. The upgrade notes list them.
- A log's form has the title, the text and the images on the page, and everything else in a Details dialog, as in AGT Dispatch.
- Withdrawing a proposed change asks first: its text is lost.
- The API refuses a field that it does not know, as in every app of the suite. A proposed change is at `/api/member/logs/{id}/proposal`.
