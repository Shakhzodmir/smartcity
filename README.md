# AION Smart Bus Stop

A clickable demo of **AION**, a vertical kiosk interface for a smart bus stop, built from the author's Figma design.
It is a design prototype, not a production system.

- Demo: https://shakhzodmir.github.io/smartcity/
- UI Kit: https://shakhzodmir.github.io/smartcity/ui-kit.html
- Figma design: https://www.figma.com/design/peiZQa6PwfqnA52K5l0ojY/SMART-CITY

<p align="center">
  <img src="docs/screens/transit.jpg" width="31%" alt="Transit tab: bus routes and metro lines" />
  <img src="docs/screens/weather.jpg" width="31%" alt="Weather tab: current weather and forecast" />
  <img src="docs/screens/culture.jpg" width="31%" alt="Culture tab: places, tips and food nearby" />
</p>

## What is inside

- Four tabs: transit, weather, news, culture.
- Three windows: search, emergency information, settings.
- A voice journey-planner screen (opened by the button under the flag).
- Gesture control: an emulated hand (`G` key or the presenter panel) and an optional camera mode.
- Sky effects, day and night, Korean and English.
- A UI Kit page with the components of the demo.

The panel next to the kiosk (desktop only) switches weather, day or night, language and gestures.

## Run it

Open `index.html` by double click, or use the links above. There is no build step and no dependency.
The design is a fixed 1920 x 3414 stage that is scaled to the window. It was tested in Chrome and Edge only.

Useful URL parameters: `?lang=ko|en`, `?tab=transit|weather|news|culture`, `?wx=clear|snow|overcast|rain|storm`,
`?day=day|night`, `?kiosk=1` (hides the panel).

## Real and simulated

- Weather comes live from [Open-Meteo](https://open-meteo.com) (data licensed CC BY 4.0). Without a connection a sample is shown.
- Buses, metro, news, places, routes and phone numbers are **simulated** and labelled "Demo". Only the public emergency numbers are real.
- Voice input uses the browser's speech recognition where it exists; text input works without a microphone.
- The camera gesture mode loads MediaPipe from jsDelivr only after you turn it on.

## Differences from the design

Agency FB is replaced by Barlow Condensed (SIL OFL); Korean text uses the system font. Rain and storm skies, gesture emulation,
the voice entry button, search results and the UI Kit page are additions of this demo.

## Status

Work in progress: not every control and not every screen has been compared with the design yet.

## Development

```
node tools/build-index.mjs        # regenerate index.html and ui-kit.html after adding a file
node --test tests/unit            # unit tests
node tools/qa/run.mjs tests/e2e/shell.mjs --viewport kiosk,laptop,phone --browser both
```

`docs/ARCHITECTURE.md` describes the structure. Font licences are in `assets/fonts/LICENSES.md`.
