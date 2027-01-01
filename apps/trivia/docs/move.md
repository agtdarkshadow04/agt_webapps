# Moving Galactic Trivia into the suite

What [AGT Galactic Trivia](https://github.com/agtdarkshadow04/agt_trivia) does, with the unreleased 3.0.0 and its ranked seasons,
and whether it is here yet. The current app keeps running, untouched, until the maintainer switches. This file goes away with the
last step.

## Steps

| Step | What it brings | State |
| --- | --- | --- |
| 1 | Categories, practice quizzes with every type of question, accounts, and the upgrade of the data | Done |
| 2 | The home page, the Daily Challenge with streaks, the score history | Done |
| 3 | Ranked mode with its board, seasons and Hall of Fame | Done |
| 4 | Writing and reviewing questions, reports, managing categories | Done |
| 5 | The dashboard's settings for ranked, daily and seasons, and the sheet import | Done |
| 6 | Comparing old and new on a copy of the data, then the first beta | Compared with test data. The trial with the live data is next |

## What it does today

| Feature | Details | Here |
| --- | --- | --- |
| Categories | Cards with a cover and the number of questions, and a search | Yes. The search is in the address too |
| Practice quizzes | Short, long or all questions, with images, explanations, keyboard shortcuts, the result with its rank, sharing and the review of the answers | Yes |
| Types of questions | Multiple choice, true or false, number, short answer, fill in the blank, put in order, match the pairs | Yes |
| Category links | `?category=` with the short name | Yes |
| Home page | Featured category, the archive's numbers, the newest questions, the top of the ranked board | Yes. The list of categories is at `?page=play` |
| Daily Challenge | The same questions for everyone each day, one attempt for members, streaks, a grid to share | Yes, with the same questions as before. A question that is unpublished during the day is left out of open attempts. The Admin chooses its categories |
| My scores | Saved results, numbers for each category, clearing them | Yes |
| Ranked mode | Timed runs, rating, board, seasons, Hall of Fame | Yes, on one page, with the same rules. The Admin chooses its categories and plans the seasons |
| Writing questions | Drafts, review, notes, images, a preview | Yes, for Editors and Moderators, each question on a page of its own. Saved with the button, as before |
| Reports | Members report a question, and Moderators resolve it | Yes. The questions with open reports are a filter of the questions, and a report is closed on the page of its question |
| Managing categories | Create, change, cover, move the questions, feature, delete | Yes, in a dialog on the page of the categories |
| Members | Players, Editors and Moderators, with local and AGT accounts | Yes, with Remember me and signing out everywhere. The last sign-in is not shown |
| Dashboard | Members, Settings, Import, Server log, Audit log, Backup & restore, Account | Yes, and Images. The categories of ranked and daily and the seasons are in a tab of their own. The import stays until the sheet's data is in, and then goes |

## The comparison

With test data, backups of 2.0.0, of 2.2.1 and of the unreleased 3.0.0 gave the same here as in the old app: every row of the categories,
questions with their answers, members, results, reports, ranked runs, seasons and settings, and the cover images, today's Daily
Challenge, the ratings and the Hall of Fame. Only the display names that are too long or taken twice differ. With the live data, in
[a trial](../README.md#a-trial-beside-the-live-site):

| Look at | It should be |
| --- | --- |
| **Browse every category** on the home page | The same categories, in the same order, with as many questions |
| A quiz of each category | The same questions, answers and credits |
| An old link to a category, with the trial's address before `?category=…` | The same category |
| **My scores**, and **Ranked** where ranked mode is on, as a local member. The Admin can set a password for one in the **Members** tab of the trial | The same results, rating and runs |
| **Questions**, as a local Moderator | The same questions in each status, with their notes |
| **Reported questions** in the list of questions | The same open reports |
| The dashboard's Members and Settings tabs | The same |
| **Ranked and daily** in the dashboard | The categories that were chosen for ranked runs |
| **Import** in the dashboard, with the sheet's two files | A preview without problems that finds what is there already |
| Writing: a question, its review, a report, a category | It works. Nothing here reaches the live site |

Anything that differs and is not in the next list is a mistake: please report it before you switch.

## What changes on purpose

- The header has Ranked, My scores and writing a question. Reviewing becomes a filter of the questions, and the Moderators' tools
  become dialogs.
- Each question gets a page of its own for writing and reviewing, with the history of its decisions.
- Ranked mode is one page with the rules, the member's numbers, the board and the Hall of Fame. The choice to be on the board is
  there too, and no longer in the account dialog.
- Images belong to the members who upload them, as in every app, and one that nothing uses is deleted after a day.
- Members' display names have at most 42 characters and are unique, as in every AGT app. The upgrade shortens and numbers names
  where it must.
- The installation without Docker is gone. The names of the variables, the service and the files are those of every AGT app, so the
  data comes in with a backup.
- The sheet import moves in, and goes once the sheet's questions are in the app
  ([#63](https://github.com/agtdarkshadow04/agt_webapps/issues/63)).
