# Restrained interaction motion

The creator requested Magic UI MCP for polishing without additional UI flair. Registered `magicuidesign-mcp` with `npx -y @magicuidesign/mcp@latest`, then queried its `getRegistryItem` tool for `blur-fade`, including source, through an MCP stdio client.

Reference: [Magic UI Blur Fade](https://magicui.design/docs/components/blur-fade). The reference uses opacity, optional blur, movement, and a Motion dependency. This application uses only the fade concept, implemented with existing CSS rather than installing the component or adding a frontend dependency.

- Newly created-link results and open dialogs fade from 0.9 opacity to 1 over 160 ms.
- Buttons, navigation text, and input borders use 120 ms colour transitions.
- No entrance choreography, blur, translation, bouncing, animated backgrounds, or animated metric counters.
- `prefers-reduced-motion: reduce` disables animations and transitions. Focus indication remains immediate and controls remain usable throughout.

The MCP is registered globally. The active chat did not expose its tools directly, so the live reference query used the official MCP SDK and a temporary local copy of the requested server. Temporary files live under ignored `.local/magic-mcp`; they are not frontend runtime dependencies.
