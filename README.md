# theyapapa

Turns feed text into one clean, readable list.

**Use it: https://theyapapa.github.io**

- Reads RSS 0.9x, 1.0 and 2.0, Atom and JSON Feed, from pasted text or files
- Combines several feeds and merges posts that share a link
- Searches titles, authors, text and feed names
- Sorts by date or title
- Exports the current list to Markdown or JSON Feed 1.1, which can be opened here again

## Why there is no box for a feed address

Browsers block a page from reading another site unless that site allows it, and most feeds do not. This page has no server to fetch feeds for you, so it works from text and files you provide.

## Safety

- Post content is reduced to plain text and never inserted as HTML.
- Only `http` and `https` links are kept.
- The XML reader in `core.js` never expands entities defined in the file and never loads outside files.

## Limits

- 5 million characters and 5,000 posts per feed.
- Text over 20,000 characters in one post is cut.
- Pictures, audio and formatting are left out.
- Broken XML gives an error with a line number. It is not repaired.
- Dates with no time zone are read as UTC.
- Feeds are not saved. They go when you close the tab.

## Develop

```sh
npm test     # needs Node 20 or later
npm start    # http://localhost:8000
```

## License

MIT
