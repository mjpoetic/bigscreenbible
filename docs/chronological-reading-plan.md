# The Bible in Chronological Order

Big Screen Bible’s original 365-day schedule follows the story of Scripture in whole chapters. Each day includes three or four chapters. The plan covers all 1,189 chapters in the site’s 66-book catalog once.

The reading order groups related passages when dates are uncertain. For example, Job follows Genesis 11 as a companion to the early stories. Psalm 51 follows 2 Samuel 12. Parallel Gospel accounts stay close to each other, and readers meet several of Paul’s letters during Acts.

The schedule uses the site’s chapter references. Each reader’s selected translation supplies the text. The order and daily divisions are our own. For background on the differences between the period a book describes and its composition, see [Bible Gateway’s introduction to dating the Bible](https://www.biblegateway.com/learn/bible-101/about-the-bible/when-was-the-bible-written/). For context on the journeys and letters, see [Paul’s Letters in Context](https://www.odbm.org/en/discovery-series/understanding-the-bible-the-letters-of-paul/pauls-letters-in-context).

## Maintaining the schedule

The `chronological` plan in `assets/reading-plans/catalog.js` is shared by individual readers and groups. A journal reference includes its day and position within that day, so changing a published sequence requires preserving those references. Run `npm run test:reading-plans` for coverage, order, daily lengths and journal keys. Run `npm run test:reading-groups` to verify that database and catalog durations agree.
