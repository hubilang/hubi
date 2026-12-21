# Hubi for VS Code

Shows the Hubi logo on `.hubi` files and registers `.hubi` as the Hubi language
(comments, brackets, auto-closing).

Colours for the syntax come later.

## Try it

From the repo root:

```
code --extensionDevelopmentPath=vscode-extension examples
```

Open `notes.hubi`. The Hubi file icon shows on the tab and in the language picker.

To show it in the Explorer too, pick **Hubi file icons** under
File > Preferences > File Icon Theme. That theme only knows `.hubi` files, so
other files lose their icons while it is selected. A full icon theme that keeps
the usual icons comes later.
