[Version française](README.md)

# ChatGPT Archive

Browser extension to archive your ChatGPT conversations and export them.

## Features

The project is split into modules, one per file:

- `collector.js`: collects conversations.
- `history.js`: handles history.
- `media.js`: handles media attached to conversations.
- `export.js`: exports archived conversations (the delivery folder is named `ChatGPT-Archive-PDF`, so the export targets the PDF format).
- `background.js`: the extension's background script.
- `popup.html` and `popup.js`: the interface shown when clicking the extension icon.
- `vendor/marked.umd.js`: the [marked](https://github.com/markedjs/marked) library (license in `vendor/marked-LICENSE.md`), used to process Markdown.
- `tests/`: automated tests for the collection, history and media modules.

## Installation

The repository contains a browser extension (a `manifest.json` is present). No build step is needed.

1. Download or clone the repository.
2. Open the browser's extensions page (for example `chrome://extensions` in a Chromium-based browser).
3. Enable developer mode.
4. Choose "Load unpacked" and select the `chatgpt-archive` folder.

The `ChatGPT-Archive-PDF-v1.5.4` folder contains a copy of `chatgpt-archive` as delivered for version 1.5.4.

## Usage

1. Click the extension icon in the browser toolbar to open its popup.
2. Use the actions offered there to collect conversations and then export them.

More details are available in `chatgpt-archive/LISEZ-MOI.txt` (in French).

To run the tests with Node.js, from the `chatgpt-archive` folder:

```
node tests/collector.test.cjs
node tests/history.test.cjs
node tests/history-v15.test.cjs
node tests/media.test.cjs
```

## Configuration

One value must be replaced by the user:

| Value | Purpose |
|---|---|
| `VOTRE_ACCESSTOKEN` | Replace with your own access token |

This token is personal: do not publish or share it.

## Project structure

```
chatgpt-archive/
  manifest.json      extension declaration
  background.js      background script
  collector.js       collection
  history.js         history
  media.js           media
  export.js          export
  popup.html         interface
  popup.js           interface logic
  vendor/            marked library
  tests/             Node.js tests
  LISEZ-MOI.txt      notice (French)
```

## License

MIT.

## Author

Yann PHILIPPE - FLOWIM
