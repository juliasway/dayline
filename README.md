# Dayline

Dayline is a phone-first calendar and weather app. Each hour of the day shows the temperature, the chance of rain, and how much rain is expected, right beside anything scheduled that hour.

The forecast comes from [Open-Meteo](https://open-meteo.com/) and does not need an API key. The default place is The Villages, Florida. A different city can be searched in the app.

## Add it to an iPhone

1. Open the site in Safari.
2. Tap the Share button.
3. Tap **Add to Home Screen**.
4. Tap **Add**.

After that, Dayline opens from its icon like any other app. The screen works offline with the last forecast and calendar saved on the phone.

## Connect a calendar

Websites cannot read the Calendar app directly. Dayline asks once for a read-only link and remembers it on the phone. More than one calendar can be added, for example a shared calendar; each keeps its own link.

**iCloud**

1. Open the Calendar app.
2. Tap **Calendars**.
3. Tap the info button next to the calendar.
4. Turn on **Public Calendar**.
5. Tap **Share Link**, then **Copy**.
6. In Dayline, tap **Add my calendar** and paste the link.

**Google Calendar**

1. On a computer, open Google Calendar settings for that calendar.
2. Under **Integrate calendar**, copy the public iCal address (or the secret address if the calendar is not public).
3. Paste it into Dayline.

`webcal://` links are turned into `https://` automatically. If the calendar site does not allow a website to download it, Dayline fetches it through a public helper (cors.dev, then corsproxy.net). The helper sees the link. Choosing a `.ics` file instead keeps the file on the phone and does not send it anywhere.

Until a calendar is connected, the hours stay empty.

## Develop

```bash
npm install
npm test
npm run dev
npm run build
```

The production files are written to `dist/`. Paths are relative, so the same build works at a domain root or in a project folder such as `https://juliasway.github.io/dayline/`.

## Publish on GitHub Pages

This repo includes `.github/workflows/pages.yml`. On GitHub:

1. Push the project to a repository on the juliasway account.
2. Under Settings → Pages, set the source to **GitHub Actions**.
3. Open the Actions tab and run **Publish to GitHub Pages** if it did not start on its own.

The site address will look like `https://juliasway.github.io/<repository-name>/`. Open that in Safari to add it to the Home Screen.

## Privacy

The place, text size, and calendar are stored in the browser on this phone. Weather requests go to Open-Meteo. A calendar link is requested from the calendar site and, only if that is blocked, from a public fetch helper.
