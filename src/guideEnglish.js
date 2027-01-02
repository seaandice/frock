// Localize the text only. The shared catalog owns topic IDs, navigation and command IDs.
export const guideNames={
  '全部':'All','入门':'Getting started','写作':'Writing','画布':'Canvas','AI 助手':'AI assistant',
  '写作外观':'Writing & Appearance','编辑与保存':'Editing & Saving','无限画布':'Canvas',
  '绘图标准':'Drawing Standards','快捷键':'Shortcuts'
}

export const englishTopics={
  tools:{
    title:'Where are the tools and language settings?',
    summary:'Change the interface language and make room for your notes.',
    figure:'Open More tools at the top for split view. In Writing & Appearance, turn on the compact toolbar.',
    keywords:'language Chinese English switch simple full collapse hide menu sidebar',
    steps:[
      'Open Settings and use Language at the bottom left to switch between Simplified Chinese and English. The interface changes immediately. Your notes stay as written.',
      'Click the sidebar button at the top left to show or hide the file tree. With a project open, choose More tools (…) at the top to open split view.',
      'In a note, click Insert (+) to add images or tables. On a whiteboard, open More canvas tools (…) on the left to select an area or group cards.',
      'To show all the tools again, turn off the compact toolbar in Writing & Appearance.'
    ]
  },
  phone:{
    title:'Send photos and notes from your phone to your Mac',
    summary:'Pair your phone, save photos, or add notes directly to a project.',
    figure:'Choose New → Phone inbox in the file tree. Set permissions, start receiving, then scan the code on Android.',
    keywords:'Android QR LAN inbox camera upload queue USB debugging ADB remote launch TickFlow',
    steps:[
      'Connect your phone and Mac to the same Wi-Fi network. Open a project on your Mac and choose New → Phone inbox in the file tree.',
      'Keep the default permissions to receive photos only. To let your phone save notes to a project, allow it to choose folders and create notes. To read existing notes as well, allow browsing and creating notes.',
      'Start receiving and allow local network access. Scan the QR code with frock Camera on Android. Receiving stops after 30 minutes. When sharing a project, scan a new code each time.',
      'Open the inbox to review and save photos. Archive them when finished. You can find them again under Archived.',
      'To save directly to the project, turn a photo into Markdown or a diagram on your phone. Preview it, tap Save to Mac and choose a folder.',
      'For an Android phone with USB debugging already authorized, connect it by USB and launch frock Camera from the inbox. The Phone menu on your Mac can also launch TickFlow.'
    ]
  },
  project:{
    title:'Create a project and your first note',
    summary:'Find the project bar, the file tree and the New menu.',
    figure:'Choose New → Markdown file. After naming the file, find it in the Lab notes folder.',
    keywords:'open folder sidebar toolbar .md .canvas',
    steps:[
      'Choose New project to pick a location, or Open project to use an existing folder. If a project is already open, look under More tools at the top.',
      'The folder and its subfolders form one project. Use New in the file tree to create a note or board. Edits save automatically to each file.',
      'Click a file on the left to open it. Select a file to rename it, or use its menu to create another document in the same folder.',
      'Clicking a legacy .frock.html file in the tree reveals it in Finder.'
    ]
  },
  modes:{
    title:'Choose a Markdown editing mode',
    summary:'See formatting as you type, check the source or embed a web page or video.',
    figure:'Open More document options and choose Source. Two hash signs and a space create a heading. A dash and a space start a list.',
    keywords:'Typora Moge syntax .md rendering preview switch',
    steps:[
      'Open an .md file and choose Live editing under More document options. See headings and lists as you type. Select text and click Aa to format it.',
      'Switch to Source to check list indentation, link paths or code fences. Return to Live editing when finished.',
      'To add a web page or video, choose Enhanced, then open More document options to pick what to insert.'
    ]
  },
  cards:{
    title:'Connect and group cards',
    summary:'Build your first diagram on the main canvas.',
    figure:'Choose Connect on the left, link Trial to Idea and Check, then draw a group around all three.',
    keywords:'infinite canvas whiteboard drag draw links mind map',
    steps:[
      'Double-click an empty area or click Card on the left. Double-click the title to name a card. Drag the title to move it. Hold Option while dragging to skip snapping.',
      'Choose Connect and click two cards in order. Double-click a connection to label it or right-click it to change its style.',
      'Open More canvas tools on the left and draw a group around related cards. You can also select several cards first and group the selection.'
    ]
  },
  ai:{
    title:'Connect the AI assistant and choose a model',
    summary:'Set up a provider and use AI on a selection or note.',
    figure:'Choose a provider and mark favorite models under Settings → AI Models. Once saved, switch models below the message box.',
    keywords:'API key OpenAI Gemini Anthropic address connection failed chat voice search favorite reference tools summary tasks replace selection',
    steps:[
      'Open Settings → AI Models. Pick an existing provider or add a custom provider with the API type, address and key. On Mac, frock stores the key in Keychain.',
      'Fetch models to search and star favorites, or enter a model ID manually. Test the connection and save the settings. Switch models below the message box.',
      'Select text in your note, open the AI assistant and choose to summarize key points or extract tasks. Check the references before sending. Copy the response or preview it before appending it to the note or replacing your selection.'
    ]
  },
  'ai-draw':{
    title:'Draw a circuit or extend a whiteboard with AI',
    summary:'Set drawing standards and use templates for circuits, whiteboards and flowcharts.',
    figure:'Click the round AI button on the right, preview the new nodes and connections, then add them to the diagram.',
    keywords:'draw canvas plan complete logic undo half subtractor multiplexer node spacing wire labels',
    steps:[
      'Click AI on the right of your diagram. Try the half adder or study map, or describe what you want. Switch or manage models at the bottom left.',
      'Choose a reference template such as a half adder or full adder. Preview the template locally and add an editable diagram without calling the model.',
      'In Settings → Drawing Standards, choose automatic matching, a fixed template or no template for each kind of diagram. Set spacing and describe how to name nodes, write formulas and label branches. Choosing a template in the drawing panel applies to the current request only.',
      'Generating a diagram sends your instructions, the matching standards and the chosen template to the model. Referencing or completing the current diagram also sends a text summary of up to 40 nodes and 80 connections.',
      'Generate a preview and zoom in to check the details. For explicit requests for a half adder, full adder, half subtractor or 2-to-1 multiplexer, frock tries to check the actual wiring against a truth table. Checks may be unavailable for unrecognized modules or pins, or when extending an existing diagram.',
      'If checks find a discrepancy, compare with the local template. Asking AI to fix it sends the request, original references, draft diagram and check results to the model. You can return to the previous draft. Adding the result centers it on the canvas. Undo removes the whole addition. Closing the preview leaves the diagram unchanged.',
      'You can also use Draw canvas in the AI assistant. Check your references before sending. This option includes them alongside recent conversation and your request.'
    ]
  },
  split:{
    title:'Read and write in split view',
    summary:'Keep a PDF open beside your Markdown notes.',
    figure:'Shift-click a second file, then drag the divider to resize the two panes.',
    keywords:'side by side columns right pane multiple windows',
    steps:[
      'Open the reference file first. Shift-click another note in the file tree or choose Open on right from its menu.',
      'Click the pane you want to use before opening a file. Use More document options to move a document to the left or right pane.',
      'Drag the divider to resize the panes. Double-click it for equal widths.'
    ]
  },
  markdown:{
    title:'Write lists, tasks, formulas and code blocks',
    summary:'Enter math and check automatic list continuation and code fences.',
    figure:'Choose Insert → Code block. A labeled code area appears below the list and task.',
    keywords:'Markdown .md Mermaid flowchart collapse select all code LaTeX math formula inline display cards auto indent line break backticks quote syntax - Python',
    steps:[
      'In Live editing, start a line with a dash and a space to make a list. Start tasks with “- [ ] ”. With automatic continuation on, press Return for another item or Return on an empty item to end the list.',
      'In Live editing or a card, type $x^2$ for inline math. For a display equation, type $$ on a separate line, press Return, enter \\frac{a}{b} and press ⌘Enter. Click a formula to edit it. You can also use Insert in a note.',
      'In Live editing, start a line with three backticks to insert a closing line automatically. Add a language such as python if needed, then press Return. Press ⌘Enter or click Write below to resume writing. At the end of a note, you can also click the blank space below the code. To repair an unfinished block in an older note, place the cursor on the last line of code and click “End code here”.',
      'Use ⌘A inside a code block to select its contents. Click Collapse code to keep just the language and line count. Click Expand code to continue editing.',
      'Choose Insert → Mermaid diagram or set the language to mermaid. The preview updates as you edit. Collapse code to see just the diagram, or collapse the diagram to see just the code.',
      'Use − and + above the diagram to zoom. Click the percentage to reset to 100%. Drag a large diagram to see more of it. Each diagram remembers its own zoom level.',
      'If completion fails, check continuous editing, automatic list and quote continuation, and code fence completion in Editing & Saving.'
    ],
    example:'- Read the first section\n- [ ] Repeat the trial\n\n```python\nprint(42)\n```'
  },
  callouts:{
    title:'Connect a passage to a note box or another passage',
    summary:'Frame a passage, connect frames with curved arrows, or add an explanation.',
    figure:'A wavy line marks XOR. An arrow points to the sum formula in a colored box.',
    keywords:'callout marker box border arrow fill highlight link annotation underline question line canvas text frame align snap dashed solid color direction reverse',
    steps:[
      'Select a passage in Markdown and use the text frame shortcut. The frame follows the text as it wraps. For a free frame, press the shortcut first, then move and click or drag with the left button. Drag an edge to move a frame or a corner to resize it. Either adjustment makes it a free frame.',
      'Guides appear near other frames. When a dot lights up near an edge, click to snap the start or end of a connector to it. Hold ⌥ while clicking to bypass snapping for that endpoint. Deleting a frame keeps its text and arrows.',
      'Click a frame border or arrow to pick a color and a solid or dashed stroke. Use the multicolor button to enter a HEX value. Arrows can point forward, backward, both ways or neither without moving either endpoint. Press Esc or click outside to close. Canvas question connectors use the same controls.',
      'In a note or on a canvas, use the question line shortcut. Click once to set the start, move the pointer to preview the curve, and click again to set the end. Press Esc to cancel. Click a line to drag its endpoints or press Delete to remove it. Other Markdown modes switch to Live for annotations.',
      'Use the underline shortcut and drag across text, or select text first and use the shortcut. Double-click an underline to change its color or remove it. On a canvas, drag below the text to draw a horizontal line fixed to the canvas.',
      'On Mac, ⌘Q draws a line and ⌥⌘Q quits frock by default. You can change both in shortcut settings.',
      'Select text in Live, then right-click and choose Callout or use Insert → Callout. Choose Box or Wavy line. Pick a preset or set the border and fill separately.',
      'For a new note, type an explanation in Note box, choose its alignment and click Add callout. For a second passage, choose Existing text → Select target text. Select the passage and click Connect.',
      'Click a note box or double-click a mark to edit or remove the callout. Removing it keeps the original text. ⌘-click a linked passage to jump to the other end.',
      'Callouts travel with your .md file. Keep the data at the end of the file and open it in frock Live to see the arrows.'
    ]
  },
  images:{
    title:'Insert images and keep attachments together',
    summary:'Paste, choose a file or drag an image into a note.',
    figure:'Insert an image and keep the assets folder with the note when moving it.',
    keywords:'assets missing image path screenshot paste Markdown',
    steps:[
      'On Mac, press ⌃⇧⌘4 to copy a screenshot, or copy images in Finder. Click in your note and press ⌘V or right-click and choose Paste. You can also drag images in or choose Insert → Image.',
      'Local images are stored in an assets folder next to the note. Keep the images and their relative paths intact when copying or moving the note.',
      'If an image is missing, switch to Source and compare the link with the actual filename.'
    ]
  },
  tables:{
    title:'Edit a table and link cells to notes',
    summary:'Expand a table cell into a separate Markdown note.',
    figure:'Open the three-dot menu in a body cell to convert it to a Markdown document or import a Markdown file.',
    keywords:'more menu import rows columns header .md delete table trash undo',
    steps:[
      'In Live editing, choose Insert → Table and set the rows and columns. Use the shortcuts below to move between cells.',
      'Press ↑ in the header or ↓ in the last row to move outside the table. To continue below it, click the blank area or Write below, or press ⌘Enter in any cell.',
      'Open the menu in a body cell to convert it to a Markdown document or import a Markdown file. These actions only appear in body cells.',
      'For a linked cell, open its document in the other pane or unlink it using the menu. The same menu lets you insert rows and columns.',
      'Click the trash icon at the top right of a table to delete it. Linked notes stay in their own files. In Enhanced mode, hover over the table or click a cell to show the button. Press ⌘Z immediately to undo.'
    ]
  },
  selection:{
    title:'Delete across paragraphs or replace multiple matches',
    summary:'Select matching text and edit it all at once.',
    figure:'Find Raw data, check both highlighted matches, then replace them with Trial data.',
    keywords:'select all multiple cursors multi selection find replace undo cannot delete Markdown',
    steps:[
      'Finish typing and turn on continuous editing in Editing & Saving. In Live editing, drag across paragraphs and press Delete.',
      'Select one occurrence and add the next match, or select all matches. Check the selection before typing replacement text or deleting it.',
      'Open Find and replace to check matches individually. Undo accidental deletions. If the file has already been closed, check Local versions & copies.'
    ]
  },
  appearance:{
    title:'Adjust paper, fonts and focus mode',
    summary:'Set the reading width and reduce distractions while writing.',
    figure:'In Writing & Appearance, try ivory paper and Songti. Adjust the font size and check the preview.',
    keywords:'line height theme light dark font size background outline zen typewriter',
    steps:[
      'In Writing & Appearance, open Note font and search your Mac’s fonts by name. Pick a font to preview it, then click Note font to close the list. Body text, headings and tables use the chosen font. Code keeps its monospace font. You can also adjust the font size, line height, page width, code size and paper.',
      'In Live editing, enable Focus mode or Typewriter mode under More document options. Open the outline to navigate headings.',
      'Use Zen writing to hide the interface. Press Esc to leave.'
    ]
  },
  navigate:{
    title:'Find your cards on a large canvas',
    summary:'Use the minimap, pan, zoom and focus controls.',
    figure:'Click Fit to view next to the zoom controls to bring all cards back into view.',
    keywords:'infinite canvas whiteboard wheel lost blank search trackpad snapping',
    steps:[
      'Click Fit to view beside the zoom controls, or open the minimap. As you zoom out, cards show summaries, titles or color blocks depending on the space available. Hover for a preview or double-click to zoom in.',
      'Search cards and connections, then focus on the selection. Hold the temporary pan key and drag to look around.',
      'In Canvas settings, choose whether the scroll wheel pans or zooms. Adjust zoom sensitivity, the overview threshold and the background. The threshold also applies to embedded canvases.'
    ]
  },
  logic:{
    title:'Diagrams, circuits and whiteboards',
    summary:'Build digital circuits with gates or organize cards on a whiteboard.',
    figure:'Under Insert, choose Whiteboard or Circuit Diagram. Switch the canvas type between Infinite Canvas and Circuit Diagram.',
    keywords:'study review half adder circuit free layout curves orthogonal wiring multiple inputs same side input side logic gates Mermaid .logic.canvas',
    steps:[
      'Click in the note and choose a diagram type under Insert. You can also use New in the file tree or create a standalone diagram from More tools at the top.',
      'Choose Circuit Diagram and try the half adder template. Pick gates such as AND or XOR. Drag from the plus sign beside a node to connect it. Wires run horizontally and vertically with 90° bends. Double-click a wire to label a signal or formula.',
      'Drag the plus signs from A and B to the left edge of AND. The arrows spread out in order. Drop in the center for automatic routing, or click an existing wire and choose its input side.',
      'Click Mermaid and paste flowchart or graph code, or load the half adder example. Editing the imported diagram leaves the original code unchanged.',
      'Choose Whiteboard to create an infinite canvas. Double-click empty space to add a Markdown card. Select a card, click Connect and click another card. Older freeform canvases keep their nodes and tools and are available under Source.',
      'New and copied diagrams live in the project’s whiteboard folder under the relative document path. Whiteboards use .canvas and circuits use .logic.canvas. The note stores only the path. Embedded changes save automatically. Referencing the original file edits that file directly.',
      'Standalone diagrams in your project save automatically. Inside Markdown, use the expand button at the top right to enlarge the diagram or the adjacent arrow to open its file.',
      'Click the trash icon at the far right of the embedded title bar to remove that card. The file and other references remain intact. Press ⌘Z to restore it.'
    ]
  },
  embed:{
    title:'Draw in a note and read documents on cards',
    summary:'Connect Markdown, PDF files and an infinite canvas.',
    figure:'Choose Insert → Whiteboard to draw cards and connections inside the note.',
    keywords:'embed insert whiteboard link files preview delete remove rendered card unlink',
    steps:[
      'Enable continuous editing. In Live editing, click in the note and choose Insert → Whiteboard.',
      'Choose Infinite Canvas and enter a name, or pick an existing board under Source. Click Insert. To draw a circuit, choose Circuit Diagram.',
      'The trash icon at the top right of the embedded card removes only that reference. Press ⌘Z to restore it.',
      'On the main project canvas, right-click a card and link a Markdown or PDF file. Update the link in the card menu if the file moves.'
    ]
  },
  save:{
    title:'Recover a version after a failed save or deletion',
    summary:'Check autosave and save a copy from local history.',
    figure:'Open Local versions & copies under More document options. Preview a version and save a copy.',
    keywords:'recover backup overwrite rollback lost unsaved history Markdown save failed',
    steps:[
      'Markdown notes, boards and circuits save automatically throughout your project folder. Set the delay in Editing & Saving. The first edit in an empty project creates a canvas. Duplicate names get a number. A recovered draft stays local until you edit it or click Recovered draft.',
      'If saving fails, retry first. If it still fails, save a copy to keep your edits. Check the copy before reloading.',
      'Open More document options → Local versions & copies. Pick a version by time, preview it and save a copy. History stays on this computer.'
    ]
  },
  shortcuts:{
    title:'Change shortcuts and resolve conflicts',
    summary:'Search by command or key and restore defaults at any time.',
    figure:'Search for Open settings, click the shortcut and press a new combination. Esc cancels.',
    keywords:'custom hotkeys keyboard keys shortcuts settings conflict',
    steps:[
      'Open Settings → Shortcuts and find text frames, question connectors and underlines at the top. Search by command or key, choose a category, or filter for customized or unassigned commands.',
      'Click a shortcut and press a new key combination. Press Esc to cancel. If the shortcut is already in use, Replace removes it from the original command.',
      'Use the restore button on a row to reset one command, or restore all defaults. The shortcuts shown in this guide follow your settings.'
    ]
  }
}
