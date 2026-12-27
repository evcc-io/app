---
name: store-screenshots
description: Regenerate or restyle the App Store and Play Store screenshots in fastlane/metadata. Use when the evcc UI has changed visibly, or to change a slide's screen, caption, order or look. Also uploads the Play Store listing (texts and screenshots).
---

# Store screenshots

Two local steps, no simulator and no app build:

1. **Capture** (`npm run screenshots:capture`, ~45 s) opens the web UI of `evcc --demo` in Chrome the way the app shows it, and writes raw screens to `e2e/artifacts/store-screenshots`.
2. **Render** (`npm run screenshots:render`, ~3 s) adds background, caption and device, and overwrites the store images in `fastlane/metadata`.

Both read `scripts/store-screenshots/slides.mts`: slide order, app theme, route, captions, demo names and the pinned time. The look lives in `render.mts`.

## Steps

1. **evcc binary.** `git -C ../evcc status -sb` shows which state you capture, normally the latest release or `master`. If the binary is older than that: `make ui build` in `../evcc`. In a worktree, point `EVCC_BIN` to the binary.
2. **Change** `slides.mts` or `render.mts`. For caption or look changes, skip to render.
3. **Capture**, then open every raw screen, both languages, phone and tablet. Done when each one shows its scene fully loaded, without hover or focus marks, dialogs or English demo names in the German set.
4. **Render**, then open all five sets (iOS and Android, phone and tablet, plus the medium iPhone) in both languages. Done when no caption touches the edge and no device cuts through a line of controls.
5. **Hand over.** Show the images to the human, who commits them. F-Droid reads them from the repo, the App Store gets them by hand in App Store Connect while a new version is being prepared:
   - `phoneMediumScreenshots`: iPhone with Dynamic Island, medium display (required)
   - `phoneScreenshots`: iPhone with Dynamic Island, large display
   - `tenInchScreenshots`: iPad 13" (required)

   Apple changes the required sizes: check its [screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/).

6. **Play Store.** See below.

## Play Store upload

`fastlane supply` (`brew install fastlane`) sends the texts and screenshots of `fastlane/metadata/android`. `fastlane/Supplyfile` limits it to those: icon, feature graphic, builds, release notes and tracks stay as they are. It reads them through the links in `fastlane/play`, because English is `en-GB` on Play and `en-US` on F-Droid.

1. `fastlane supply --validate_only` uploads into a draft that Google checks and drops. Done when it ends with "Successfully validated".
2. After an explicit go from the human: `fastlane supply`. This replaces the live listing once Google has reviewed it.

- **Key**: `SUPPLY_JSON_KEY` holds the path to the JSON key of a Google service account, stored outside the repo (`~/.config/evcc/play-store.json`). The account needs "Manage store presence" for evcc in the Play Console (Users and permissions).
- "More than one release found": a staged rollout is running. Finish it first, or pass `--version_code` of one of the releases.
- One run at a time: Play drops a draft when the same account opens another one.

## Good to know

- The demo derives weather, prices, sessions and a year of history from the clock. `clock.c` shifts the clock of the evcc process, so scenes do not depend on the day or hour you run this. A new `NOW` needs a sunny moment: the car charging on solar only, the battery below 100 %, and a sunny previous month for the statistics. Check with `/api/state` before you settle on one.
- macOS removes the clock shift from anything started through a system binary (`sh`, `nohup`, `env`), so `capture.mts` starts evcc directly.
- New demo device names in evcc need a German entry in `NAMES`.
- Captions are neutral: the title names the screen in evcc's own terms (`../evcc/i18n/glossary/`), the subtitle says what it shows. One line each.
- The look is "Sun path": the sun rises over slides 1 to 3 (light app, green) and the night falls over 4 to 6 (dark app, navy). Keep the light slides first. A seventh slide needs an entry in `SUN_PATH`.
