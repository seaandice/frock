<div align="center">
  <h1><img src="docs/images/frock.png" width="54" align="absmiddle" alt="" /> frock</h1>
  <p><b>Write Markdown, work through the math, and draw circuits in one folder.</b></p>
  <p><a href="README.md">简体中文</a> · <b>English</b></p>
  <p><a href="https://github.com/seaandice/frock/releases/latest"><b>Download for Mac</b></a>　·　<a href="#get-started">Get started</a>　·　<a href="examples/自由逻辑图">Sample project</a>　·　<a href="docs/build.md">Build guide (中文)</a></p>
  <img src="docs/images/showcase.png" width="900" alt="A half adder with its editable circuit diagram embedded in a Markdown note" />
</div>

## frock 1.1 · Build 47

- Press ⌘ and ⇧ together and release both to open Settings. Search and preview local fonts in **Writing & Appearance → Note font**. Code stays monospaced.
- Press ⌘Q in a note or on a canvas, then click the start and end of an arrow. Click the arrow to change its color, direction or line style. Use ⌘T to frame text and ⌘L to underline it.
- Fold code blocks, zoom Mermaid diagrams and click below a table or code block to keep writing. On Mac, ⌥⌘Q quits the app.

[Download 1.1](https://github.com/seaandice/frock/releases/tag/v1.1) · [Previous release · Build 34](https://github.com/seaandice/frock/releases/tag/build-34)

## Get started

Download the Apple silicon build from [Releases](https://github.com/seaandice/frock/releases). It is signed locally and has not been notarized by Apple. To build from source, install Node.js 24, npm, Python 3 and the Xcode command line tools.

```bash
git clone https://github.com/seaandice/frock.git
cd frock
npm ci
npm run build:mac
open build/frock.app
```

Choose **File → Open Project** and select `examples/自由逻辑图`. Open `半加器.md` to trace a signal through a half adder. Drag a gate to change the routing, then reopen the note to see the saved diagram.

## Inside the project

| [Connect ideas on a canvas](docs/images/board.png) | [Write math in place](docs/images/math.png) |
| --- | --- |
| ![Four connected cards with editable math](docs/images/board.png) | ![A worked integral in a Markdown note](docs/images/math.png) |
| Create cards by double-clicking the canvas. Select a card and press **F** to focus on it. | Type `$x^2$` for inline math. Type `$$` on its own line and press Return for a display equation. Click it to edit the source. |

[Open the circuit preview](docs/images/logic.png) to see how the inputs fan out to two gates. Circuit connections turn at right angles and can share a side. A diagram can live in its own file or appear inside a note.

## Your files and settings

The desktop editor works offline and saves changes to the project folder. Markdown, whiteboards and circuits use `.md`, `.canvas` and `.logic.canvas`. Move the entire folder to preserve relative paths to diagrams and images.

AI is optional. When you use it, the configured provider receives the prompt and the context or photo you choose to include. Supply your own credentials. Android capture can add new files during a sharing session on the Mac. The separate web service hosts account-based boards and does not mirror your desktop project.

[Builds and tests](docs/build.md) · [Android capture](android/README.md) · [Report a problem](https://github.com/seaandice/frock/issues)
