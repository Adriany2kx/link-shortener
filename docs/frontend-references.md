# Frontend reference research

Research date: 11 October 2026. Figma is connected. The initial references were found through Mobbin's public website. Mobbin MCP subsequently became available, and banking flow previews were visually reviewed. UIDiscovery MCP was also registered and authenticated; its tools were not exposed in the active session at that time.

## Mobbin onboarding references

- [Revolut: account creation and identity verification](https://mobbin.com/explore/flows/835f959d-7928-45a7-a4f7-fdec964e7270). Public flow description covers account creation, identity verification, permission requests, and terms.
- [Wise: registration and getting started](https://mobbin.com/explore/flows/1daa0279-a2ce-44dc-a2f0-667380b64294). Public flow description covers registration and the transition into product options.
- [Revolut: verification, profile setup, and plan selection](https://mobbin.com/explore/flows/7291bae9-7b5a-4b40-a911-316447f4437c). Public flow description covers phone verification, profile setup, and a trial offer.

## Proposed application to the shortener

Additional inspected references: [ANZ Plus onboarding](https://mobbin.com/flows/e04eea97-7105-4190-a19b-698adc29b1e4) and [bunq onboarding](https://mobbin.com/flows/badf67c4-dd45-4d34-816f-4f6284302278). Their previews show focused form steps and prominent primary actions. Use those interaction patterns in original shortener layouts; account onboarding is outside the revised frontend scope.

Confirmed first flow: open the single-user workspace, create a short link, copy it, and inspect its analytics. Provide honest empty states and real local API data. No sample-data frontend mode is included. No welcome gate, login page, registration, verification journey, account switching, or administrator interface.

Proposed implementation remains React, TypeScript, and Vite under apps/web. The creator cancelled Figma usage. Design and implement the workspace, link creation form, link management, and analytics directly in code. Desktop and narrow-screen layouts, keyboard use, loading/error states, and the distinction between redirect counts and browser estimates must be represented. Use the confirmed monochrome, restrained direction in ../.impeccable.md.

The audience is the creator and prospective employers reviewing a portfolio project. Auth0 and administrator endpoints were removed from the backend too. The workspace binds to loopback and protects writes against cross-origin requests. Public deployment requires a separate access decision.

The frontend is implemented in apps/web. Research references informed focused forms and feedback, not copied assets or banking signup flows.
