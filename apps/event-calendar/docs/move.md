# Moving the Event Calendar into the suite

What [AGT Event Calendar 3.1](https://github.com/agtdarkshadow04/agt_event_calendar) does, and whether it is here yet. The
current app keeps running, untouched, until the maintainer switches. This file goes away with the last step.

## Steps

| Step | What it brings | State |
| --- | --- | --- |
| 1 | The month view with search and filters, an event's page, accounts, and the upgrade of 3.x's data | Done |
| 2 | Bookmarks with import and export, national holidays, the change log, the anthem | Done |
| 3 | The public form with its captcha and cover images, My submissions, Moderation | Done |
| 4 | The dashboard's Events, National holidays and Change log tabs | Done |
| 5 | Comparing old and new on a copy of the data, then the first beta | The maintainer compares |

## What it does today

| Feature | Details | Here |
| --- | --- | --- |
| Month view | Every published event on each day it touches, previous, next and any month, and today | Yes. The month is in the address too |
| Search and filters | Words, event type, host, galaxy, upcoming events and the next 30 days | Yes, in the search field and the Filters dialog that every app has |
| An event | Cover, local and UTC time, host, place, portal glyphs, glyph tool, description, related links, sharing | Yes, as a page of its own |
| Old links | `?event_id=` with an event's ID, or with the four digits from before version 1 | Yes. They lead to the event's new address |
| Time zones | Days and times at the UTC offset chosen in Settings | Yes |
| Bookmarks | Kept in the browser, with an own list, import and export | Yes. Bookmarks and files of version 3 still work |
| National holidays | A list through the year | Yes |
| Change log | What changed in the calendar | Yes, from the footer |
| Anthem | Plays once a visitor turns it on | Yes, in Settings |
| Submitting | Visitors with an AGT username and a captcha, members without; a limit per hour; one cover image | Yes, as a page with the editor of the other apps |
| My submissions | Members edit and withdraw their pending events | Yes, from the account window |
| Moderation | Moderators edit, publish, reject and unpublish | Yes, from the search field's row and on the event's page |
| Members | Editors and Moderators, with local and AGT accounts | Yes, with Remember me and signing out everywhere |
| Dashboard | Events, National holidays, Change log, Members, Settings, Server log, Audit log, Migrate from Amplify, Backup & restore, Account | Yes, and an Images tab. The Events tab has the moderation queue as a filter. Migrate from Amplify does not move in |

## The comparison

With test data, version 3.1.0 and this one gave the same answers after restoring its backup: every event with all its fields, covers and
old links, holidays, the change log, members, settings and the events of each member. With the live data, in
[a trial](../README.md#a-trial-beside-the-live-site):

| Look at | It should be |
| --- | --- |
| A few months, with events of several days | The same events on the same days |
| Events with a cover, a long description, links or several days | The same text, image, times, place, portal glyphs and links |
| An old link, with the trial's address before `?event_id=…` | The same event |
| Search and filters | The same events |
| **National holidays** in the header, and **Change log** in the footer | The same entries |
| **Bookmarks**: export them on the live site and import the file here | The same bookmarks |
| **My submissions** and **Moderation**, as a local Editor and a local Moderator | The same events |
| The dashboard's Events, National holidays, Change log, Members, Images and Settings tabs | The same. A member has a display name as well |
| Writing: submit an event as a visitor and as a member, edit, reject, publish and delete | It works. Nothing here reaches the live site |

Anything that differs and is not in the next list is a mistake: please report it before you switch.

## What changes on purpose

- An event opens as a page instead of a dialog, as articles and logs do. Submitting, My submissions and Moderation become
  pages as well.
- On a phone, or with large text, a month is the list of its days with events instead of a table to scroll sideways.
- Host and the other filters are in the Filters dialog. The label "Database live" is gone, and the change log moves to the footer.
- The Admin still creates and edits events in the dashboard, so that the calendar works without members.
- Migrate from Amplify is gone: the live data has been moved long since, and a backup brings it here.
- An image that no event uses is deleted after a day, as in every app.
- Members get a display name, at most 42 characters and unique, as in every AGT app. The upgrade numbers names where it must.
- The installation without Docker is gone. The names of the variables, the service and the files are those of every AGT app, so the
  data comes in with a backup.
